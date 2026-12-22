import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Copy, GitFork, LoaderCircle, RotateCw, Star, X } from 'lucide-react'
import * as api from './bridge'
import { bytes, platformLabel, type DownloadSource, type Machine, type Transfer } from './model'
import { openRepository } from './repository'
import { RepositoryIcon } from './RepositoryIcon'

const DocumentView = lazy(() => import('./ProjectInfo').then(module => ({ default: module.DocumentView })))

export function RepositoryEntry({ repo }: { repo: string }) {
  return <>
    <div className="page-title"><h1>打开 GitHub 项目</h1></div>
    <div className="repo-entry inline">
      <RepositoryIcon repo={repo} cached/>
      <div><strong>{repo}</strong><p className="hint">按回车键或点击「查看详情」在 Jithub 中打开</p></div>
      <button className="primary" onClick={() => openRepository(repo)}>查看详情 <ArrowRight size={16}/></button>
    </div>
  </>
}

// Each section can fail or retry independently, including a cached README when offline.
function useSection<T>(repo: string, load: (repo: string) => Promise<T>, enabled = true) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!enabled || data !== undefined) return
    let active = true
    setError('')
    load(repo).then(result => { if (active) setData(result) })
      .catch(e => { if (active) setError(String(e)) })
    return () => { active = false }
  }, [repo, load, enabled, data, attempt])
  const status = error ? <div className="status-row inline" role="alert">
    <span>{error}</span><button className="secondary" onClick={() => retry(n => n+1)}><RotateCw size={14}/>重试</button>
  </div> : data === undefined && <p className="inline muted" role="status"><LoaderCircle size={16} className="spin"/>正在加载…</p>
  return { data, status }
}

type PageProps = {
  repo: string; close: () => void; machine: Machine; transfer?: Transfer
  downloads: () => void; onDownload: (transfer: Transfer) => void
}
export function RepositoryPage({ repo, close, machine, transfer, downloads, onDownload }: PageProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const article = useRef<HTMLElement>(null)
  const [notes, setNotes] = useState(false)
  const [toolbar, setToolbar] = useState<HTMLDivElement|null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const {data: info, status} = useSection(repo, api.publicRepository)
  const readme = useSection(repo, api.publicReadme)
  const release = useSection(repo, api.publicRelease)
  const id = info?.full_name ?? repo
  const title = id.split('/')[1]
  const license = info?.license?.spdx_id
  const version = release.data
  const [file, setFile] = useState('')
  const [submitting, setSubmitting] = useState<DownloadSource>()
  const chosen = version?.assets.find(a => a.name === file) ?? version?.assets[0]
  const arch = machine.platform === 'macos' ? (machine.arch === 'ARM64' ? 'Apple Silicon' : 'Intel') : machine.arch
  async function download(source: DownloadSource) {
    if (!chosen || transfer || submitting) return
    setSubmitting(source)
    setError('')
    try {
      onDownload(await api.download(repo, chosen.name, source))
      downloads()
    } catch (e) { setError(String(e)) }
    finally { setSubmitting(undefined) }
  }
  const doc = readme.data
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  function select(showNotes: boolean) {
    setNotes(showNotes)
    article.current?.scrollTo(0, 0)
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText('https://github.com/' + id)
      setCopied(true)
    } catch { setError('请手动复制地址 https://github.com/' + id) }
  }
  const github = (releases: boolean) => api.github(id, releases).catch(e => setError(String(e)))
  return <dialog ref={dialog} className="detail public-repo" aria-label={id}
    onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === dialog.current) close() }}>
    <div className="detail-inner">
      <div className="modal-top"><button className="icon-btn" aria-label="关闭详情" onClick={close}><X/></button></div>
      <div className="detail-columns">
        <div className="detail-sidebar">
          <div className="app-heading">
            <RepositoryIcon repo={id}/>
            <div className="title-group">
              <h1>{title}</h1>
              <button className="muted inline" onClick={() => github(false)}>{id}<ArrowUpRight size={15}/></button>
            </div>
          </div>
          {status}
          {info && <>
            <div className="facts">
              <span title="Star"><Star size={16}/>{info.stargazers_count.toLocaleString()}</span>
              <span title="Fork"><GitFork size={16}/>{info.forks_count.toLocaleString()}</span>
              {info.archived && <span>已归档</span>}
            </div>
            <p>{info.description || '该项目暂无简介'}</p>
          </>}
          <div className="package-panel">
            <div className="section-top"><strong>{platformLabel[machine.platform]} · {arch}</strong>
              {version && <small>{version.tag_name}</small>}
            </div>
            {transfer ? <button className="primary" onClick={downloads}>
              {transfer.status === 'paused' ? '前往继续下载' : '查看下载进度'} <ArrowRight size={16}/>
            </button> : release.status || (!version ? <p>该项目暂无公开的正式发行版。</p> :
              version.held ? <p className="alert">来源已暂停此项目的下载。</p> :
              !chosen ? <p>本次发行未找到匹配本机且带校验值的安装包。</p> : <>
                <div className="file-choice">
                  {version.assets.length > 1 ? <select aria-label="选择安装包" value={chosen.name} title={chosen.name}
                    disabled={!!submitting} onChange={e => setFile(e.target.value)}>
                    {version.assets.map(a => <option key={a.name} value={a.name}>{a.name}</option>)}
                  </select> : <span>{chosen.name}</span>}
                  <span>{bytes(chosen.size)}</span>
                </div>
                <div className="actions">
                  <button className="primary download-file" disabled={!!submitting} onClick={() => download('github')}>
                    <ArrowDownToLine size={16}/>{submitting === 'github' ? '加入队列中…' : '直接下载'}
                  </button>
                  {chosen.mirror && <button className="secondary" disabled={!!submitting} onClick={() => download('mirror')}
                    title="使用第三方镜像 gh-proxy.com">{submitting === 'mirror' ? '加入队列中…' : '镜像下载'}</button>}
                </div>
                <p className="hint">来自 GitHub Releases，下载后自动校验文件。安装前请核对发布者。</p>
              </>)}
            {error && <p role="alert" className="error">{error}</p>}
          </div>
          {info && <>
            <dl className="app-specs">
              {info.language && <><dt>主要语言</dt><dd>{info.language}</dd></>}
              {license && license !== 'NOASSERTION' && <><dt>许可证</dt><dd>{license}</dd></>}
              {info.pushed_at && <><dt>最近推送</dt><dd>{info.pushed_at.slice(0,10)}</dd></>}
            </dl>
            <div className="highlights">{info.topics.slice(0,6).map(topic => <span key={topic}>{topic}</span>)}</div>
          </>}
          <div className="actions">
            <button className="secondary" onClick={copy}><Copy size={15}/>{copied ? '已复制' : '复制仓库地址'}</button>
            <button className="link" onClick={() => github(true)}>GitHub 发行页 <ArrowUpRight size={15}/></button>
          </div>
        </div>
        <section className="project-info" ref={article}>
          <div className="doc-toolbar">
            <div className="tabs doc-switch">
              <button aria-pressed={!notes} onClick={() => select(false)}>项目介绍</button>
              <button aria-pressed={notes} onClick={() => select(true)}>最新发行版</button>
            </div>
            <div className="doc-action" ref={setToolbar}/>
          </div>
          <Suspense fallback={<p role="status">正在加载项目说明…</p>}>
            {notes ? release.status : readme.status}
            {doc && <DocumentView doc={doc} repo={id} visible={!notes} toolbar={toolbar}/>}
            {notes && version === null && <p>该项目暂无公开的正式发行版。</p>}
            {notes && version && <h2>{version.tag_name}</h2>}
            {version?.document ? <DocumentView doc={version.document} repo={id} visible={notes} toolbar={toolbar}
              notes={['GitHub Releases', version.published_at?.slice(0,10)].filter(Boolean).join(' · ')}/> :
              notes && version && <p>此版本未提供发行说明。</p>}
          </Suspense>
        </section>
      </div>
    </div>
  </dialog>
}
