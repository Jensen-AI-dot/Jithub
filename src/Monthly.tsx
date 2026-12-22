import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, BookOpen, ChevronDown, RefreshCw, SlidersHorizontal, Star, X } from 'lucide-react'
import * as api from './bridge'
import { missingIcons } from './artwork'
import { openRepository } from './repository'
import { linkIssues, type PickedProject } from './issues'
import type { Issue, Item, Monthly, MonthlyInfo, MonthlyItem, Readme } from './model'
import { Highlight, Icon, type Actions } from './ui'

const MarkdownText = lazy(() => import('./ProjectInfo').then(module => ({ default: module.Text })))
const ProjectInfo = lazy(() => import('./ProjectInfo'))

export function useMonthly(initial: Monthly, items: Item[], notice: (s: string) => void) {
  const [data, setData] = useState(initial)
  const [icons, setIcons] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [warning, setWarning] = useState('')
  const [reading, read] = useState<{ number: number; project?: PickedProject }>()
  const pending = useRef(false)
  const issues = useMemo(() => linkIssues(data.issues, items), [data, items])
  const refresh = useCallback(async (manual = false) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const next = await api.refreshMonthly()
      setData(next)
      setWarning('')
      if (manual) notice(`月刊已同步至第 ${next.issues[0].number} 期`)
    } catch (e) {
      setWarning('更新失败，正在显示本地月刊')
      if (manual) notice(`月刊同步失败，已保留本地内容。${e}`)
    } finally { pending.current = false; setBusy(false) }
  }, [notice])
  useEffect(() => {
    const check = () => {
      if (!document.hidden && Date.now() - data.checked * 1000 >= 86_400_000) void refresh()
    }
    check()
    const timer = window.setInterval(check, 3_600_000)
    document.addEventListener('visibilitychange', check)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [data.checked, refresh])
  useEffect(() => {
    // Take one snapshot per successful sync. Failed images wait for the next sync.
    const repos = missingIcons(data.issues, icons)
    let cancelled = false
    async function load() {
      for (let i = 0; i < repos.length; i += 8) {
        const batch = await api.monthlyIcons(repos.slice(i, i + 8)).catch(() => ({}))
        if (cancelled) return
        const entries = Object.entries(batch).map(([repo, image]) => [repo.toLowerCase(), image])
        if (entries.length) setIcons(prev => ({ ...prev, ...Object.fromEntries(entries) }))
      }
    }
    void load()
    return () => { cancelled = true }
  }, [data.issues])
  const issue = reading && issues.find(i => i.number === reading.number)
  const close = () => read(undefined)
  const reader = (open: Actions['open']) => issue && (reading.project ?
    <MonthlyProject issue={issue} project={reading.project} webp={icons[reading.project.repo.toLowerCase()]} items={items} open={open} close={close}/> :
    <MonthlyReader issue={issue} close={close}/>)
  return { issues, icons, busy, warning, refresh, read, reader }
}
export type MonthlyState = ReturnType<typeof useMonthly>

function MonthlyProject({ issue, project, webp, items, open, close }: {
  issue: Issue; project: PickedProject; webp?: string; items: Item[]; open: Actions['open']; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [info, setInfo] = useState<MonthlyInfo>()
  const [error, setError] = useState('')
  const [article, showArticle] = useState(false)
  const { number, repo, summary, description, category } = project
  const item: MonthlyItem = {
    fullName: repo, title: repo.split('/')[1], summary, description,
    issue: number, topics: info?.topics ?? [], info,
  }
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    let active = true
    api.monthlyInfo(number, repo).then(result => { if (active) setInfo(result) }).catch(() => {
      // Metadata is optional. The issue and cached README remain readable offline.
    })
    return () => { active = false }
  }, [number, repo])
  return <dialog ref={dialog} className="detail monthly-project" aria-label={item.title}
    onClose={e => { if (e.target === dialog.current) close() }}
    onClick={e => { if (e.target === dialog.current) dialog.current.close() }}>
    <div className="detail-inner">
      <div className="modal-top"><button className="icon-btn" aria-label="关闭" onClick={() => dialog.current?.close()}><X/></button></div>
      <div className="detail-columns">
        <div className="detail-sidebar">
          <div className="app-heading">
            <Icon item={item} webp={webp}/>
            <div className="title-group"><h1>{item.title}</h1>
              <button className="muted inline" aria-label="在 GitHub 打开" title="在 GitHub 打开"
                onClick={() => void api.openMonthly(number, repo).catch(e => setError(String(e)))}>{repo}<ArrowUpRight size={14}/></button>
            </div>
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="facts">
            {info?.stars != null && <span><Star size={15}/>{info.stars.toLocaleString('en-US')}</span>}
            <span>{category}</span>
            {info?.license && <span>{info.license}</span>}
            {info?.tag && <span>{info.tag}</span>}
          </div>
          <p className="app-summary">{summary}</p>
          <div className="package-panel">
            <strong className="inline"><BookOpen size={18}/>HelloGitHub 第 {number} 期</strong>
            <p className="muted">本期收录了 {issue.projects.length} 个开源项目。</p>
            <button className="primary" onClick={() => showArticle(true)}>阅读本期原文 <ArrowRight size={16}/></button>
          </div>
          <button className="secondary" onClick={() => { close(); openRepository(repo) }}>查看本机安装包 <ArrowRight size={16}/></button>
          <p className="hint">月刊摘录按 CC BY-NC-ND 4.0 授权。</p>
        </div>
        <Suspense fallback={<section className="project-info muted" role="status">正在加载项目介绍…</section>}>
          <ProjectInfo item={item} items={items} open={open}/>
        </Suspense>
      </div>
    </div>
    {article && <MonthlyReader issue={issue} close={() => showArticle(false)}/>}
  </dialog>
}

export function MonthlyReader({ issue, close }: { issue: Issue; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [doc, setDoc] = useState<Readme | null>()
  const [attempt, retry] = useState(0)
  const [error, setError] = useState('')
  const { number } = issue
  const title = `HelloGitHub 第 ${number} 期`
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    let active = true
    setDoc(undefined)
    api.monthlyDocument(number).then(result => {
      if (active) setDoc(result)
    }).catch(() => { if (active) setDoc(null) })
    return () => { active = false }
  }, [number, attempt])
  const loading = <p role="status" className="muted">正在读取月刊原文…</p>
  return <dialog ref={dialog} className="detail monthly-reader" aria-label={title} onClose={close}
    onClick={e => { if (e.target === dialog.current) dialog.current.close() }}>
    <header className="inline">
      <BookOpen size={26}/>
      <div><h2>{title}</h2><span className="muted">{issue.projects.length} 个项目</span></div>
      <button className="link" onClick={() => void api.openMonthly(number).catch(e => setError(String(e)))}>在 GitHub 打开 <ArrowUpRight size={15}/></button>
      <button className="icon-btn" aria-label="关闭" autoFocus onClick={() => dialog.current?.close()}><X/></button>
    </header>
    <div className="monthly-body">
      {error && <p role="alert">{error}</p>}
      {doc === undefined ? loading : doc ? <>
        <div className="doc-source">月刊原文{doc.stale && ' · 离线缓存'}{doc.truncated && ' · 仅显示部分内容'}</div>
        <Suspense fallback={loading}><MarkdownText text={doc.text} repo="521xueweihan/HelloGitHub" path={doc.path}/></Suspense>
      </> : <>
        <div className="inline muted" role="status">暂时无法读取月刊原文，已显示本地摘录。
          <button className="link" onClick={() => retry(attempt + 1)}><RefreshCw size={14}/>重试</button>
        </div>
        {issue.projects.map(p => <p key={p.repo}><strong>{p.repo}</strong> · {p.category}<br/>{p.summary}</p>)}
      </>}
      <p className="hint">月刊内容来自《HelloGitHub》第 {number} 期，按 CC BY-NC-ND 4.0 授权。</p>
    </div>
  </dialog>
}

type Props = { monthly: MonthlyState; actions: Actions }
export function Projects({ projects, actions, monthly, showIssue, text }: Props & { text?: string; projects: PickedProject[]; showIssue?: boolean }) {
  const terms = text?.toLowerCase().split(/\s+/) ?? []
  return <div className="rank-grid projects">{projects.map(project => {
    const { number, category, repo, description, item } = project
    const [owner, name] = repo.split('/')
    const label = item ? `查看应用 ${item.title}` : `查看项目 ${repo}`
    return <article className="tile" key={repo}>
      <button className="app-info" aria-label={label} aria-description={description} title={`${repo}\n${description}`}
        onClick={() => item ? actions.open(item) : monthly.read({number, project})}>
        <Icon item={item ?? { fullName: repo, title: name }} webp={monthly.icons[repo.toLowerCase()]}/>
        <span className="info">
          <strong><Highlight text={item?.title ?? name} terms={terms}/></strong>
          <span className="meta">{showIssue && <>第 {number} 期<i/></>}<Highlight text={category} terms={terms}/><i/><span><Highlight text={owner} terms={terms}/></span></span>
          <span className="desc"><Highlight text={description} terms={terms}/></span>
        </span>
        <span className="get" aria-hidden="true"><span>详情</span><ArrowRight size={15}/></span>
      </button>
    </article>
  })}</div>
}

export function MonthlyPage({ monthly, actions }: Props) {
  const [selected, select] = useState<number>()
  const [group, setGroup] = useState('')
  const { issues, read, refresh, busy, warning } = monthly
  const issue = issues.find(i => i.number === selected) ?? issues[0]
  const categories = [...new Set(issue.projects.map(p => p.category))]
  const category = categories.includes(group) ? group : ''
  const projects = issue.projects.filter(p => !category || p.category === category)
  return <>
    <div className="page-title">
      <h1>HelloGitHub 每月精选 <small>{projects.length}</small></h1>
      <div className="chart-update">
        {warning && <span role="status" className="muted">{warning}</span>}
        <button className="link" disabled={busy} onClick={() => void refresh(true)}><RefreshCw size={15} className={busy ? 'spin' : ''}/>{busy ? '正在刷新…' : '刷新月刊'}</button>
      </div>
    </div>
    <div className="filters">
      <label className="selection"><BookOpen size={16}/>
        <select aria-label="月刊期号" value={issue.number} onChange={e => { select(Number(e.target.value)); setGroup('') }}>
          {issues.map(i => <option key={i.number} value={i.number}>第 {i.number} 期</option>)}
        </select><ChevronDown size={15}/>
      </label>
      <label className="selection"><SlidersHorizontal size={16}/>
        <select aria-label="月刊分类" value={category} onChange={e => setGroup(e.target.value)}>
          <option value="">全部分类</option>
          {categories.map(name => <option key={name} value={name}>{name}</option>)}
        </select><ChevronDown size={15}/>
      </label>
      <button className="link" onClick={() => read({number:issue.number})}>阅读原文 <ArrowRight size={15}/></button>
    </div>
    <Projects monthly={monthly} actions={actions} projects={projects}/>
    <p className="hint">项目来自《HelloGitHub》第 {issue.number} 期。月刊原文摘录按 CC BY-NC-ND 4.0 授权。</p>
  </>
}
