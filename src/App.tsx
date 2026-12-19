import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, ChartNoAxesColumn, Compass, Download, Heart, LayoutGrid, LibraryBig, LoaderCircle, RefreshCw, Search, Settings2, X } from 'lucide-react'
import * as api from './bridge'
import {useCharts} from './Charts'
import { MonthlyPage, useMonthly } from './Monthly'
import {useUpdate} from './Update'
import { platformLabel, withCharts, active, newer, prepare, putTransfer, type Item, type Startup, type Transfer } from './model'
import { Browse, Explore, type BrowsePage } from './Browse'
import Details from './Details'
import { Library, Downloads } from './Library'
import Settings, { getTheme } from './Settings'
import type { Actions } from './ui'

const navigation = [
  ['explore', '发现', Compass], ['apps', '应用分类', LayoutGrid], ['charts', '热门排行', ChartNoAxesColumn], ['monthly', '每月精选', BookOpen],
  ['saved', '我的收藏', Heart], ['downloads', '下载中心', Download], ['library', '软件库', LibraryBig],
  ['settings', '设置', Settings2],
] as const
type Page = typeof navigation[number][0] | BrowsePage
type Dialog = { item: Item; focusFile: boolean }

export default function App({ initial }: { initial: Startup }) {
  const {platform} = initial.machine
  const mac = platform === 'macos'
  const [catalog, setCatalog] = useState(initial.catalog)
  const [saved, setSaved] = useState(initial.saved)
  const [history, setHistory] = useState(initial.history)
  const [installed, setInstalled] = useState<Record<string, string>>({})
  const [installing, setInstalling] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [theme, setTheme] = useState(getTheme)
  const [page, setPage] = useState<Page>('explore')
  const [text, setText] = useState('')
  const [dialog, setDialog] = useState<Dialog>()
  const [toast, setToast] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const search = useRef<HTMLInputElement>(null)
  const main = useRef<HTMLElement>(null)
  const notice = useCallback((message: string) => {
    setToast(message)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 4200)
  }, [])
  const chart = useCharts(initial.charts)
  const items = useMemo(() => prepare(withCharts(catalog,chart.data), platform), [catalog,chart.data,platform])
  const index = useMemo(() => new Map(items.map(a => [a.fullName, a])), [items])
  const monthly = useMonthly(initial.monthly, items, notice)
  const updates = useMemo(() => new Set(items.filter(i => newer(installed[i.fullName], i.version)).map(i => i.fullName)), [items, installed])
  const busy = useMemo(() => new Set(history.filter(active).map(t => t.repo)), [history])
  const date = new Date(catalog.generatedAt).toLocaleString('zh-CN', {year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'})
  const section = text.trim() ? 'search' : page
  const selected = section === 'picks' || section === 'recent' ? 'explore' : section

  const scan = useCallback(async () => {
    if (!api.desktop) return
    setScanning(true)
    try { setInstalled(await api.installed()) } catch (e) { notice(String(e)) }
    finally { setScanning(false) }
  }, [notice])
  const receive = useCallback((entry: Transfer) => {
    setHistory(old => putTransfer(old, entry))
  }, [])
  const update = useUpdate(history, installing, receive, notice, platform)
  useEffect(() => {
    const unsubscribe = api.transfers((t, replay) => {
      receive(t)
      if (!replay && (t.status === 'failed' || t.status === 'complete')) notice(`${t.status === 'complete' ? '下载完成' : '下载失败'} · ${t.name}`)
    }).catch(() => { notice('无法接收下载进度，请重新启动 Jithub') })
    return () => { void unsubscribe.then(stop => stop?.()); window.clearTimeout(timer.current) }
  }, [notice, receive])
  useEffect(() => { void scan() }, [catalog, scan])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    function apply() { document.documentElement.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme }
    apply()
    localStorage.setItem('jithub.theme', theme)
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (dialog) return
      if ((mac ? event.metaKey : event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); search.current?.select()
      } else if (event.key === 'Escape') {
        setText(''); search.current?.blur()
      } else if (event.altKey && event.key === 'ArrowLeft' && (page === 'picks' || page === 'recent')) {
        setPage('explore')
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [dialog, page, mac])
  useEffect(() => { main.current?.scrollTo(0, 0) }, [section, text])

  function go(next: Page) {
    setDialog(undefined); setText(''); setPage(next)
    main.current?.scrollTo(0, 0)
  }
  async function sync() {
    if (syncing) return
    setSyncing(true)
    try {
      const next = await api.sync()
      setCatalog(next)
      notice(next.generatedAt === catalog.generatedAt ? '应用目录已是最新' : `已更新目录，共 ${next.apps.length} 个 ${platformLabel[platform]} 项目`)
    } catch (e) { notice(`同步失败，继续使用本地目录。${e}`) }
    finally { setSyncing(false) }
  }
  async function install(item: Item) {
    if (installing) return
    if (update.operation === 'install') return notice('正在安装 Jithub 更新，请稍候')
    const upgrade = item.fullName in installed
    setInstalling(item.fullName)
    try {
      await api.install(item.fullName, upgrade)
      notice(`${item.title} 已${upgrade ? '更新' : '安装'}`)
      await scan()
    } catch (e) { notice(String(e)) }
    finally { setInstalling('') }
  }
  const actions: Actions = {
    platform, saved: new Set(saved), installed, updates, busy,
    open(item, focusFile = false) { setToast(''); setDialog({ item, focusFile }) },
    async save(item) {
      const add = !saved.includes(item.fullName)
      try {
        setSaved(await api.favorite(item.fullName, add, saved))
        notice(`${add ? '已收藏' : '已取消收藏'} ${item.title}`)
      } catch (e) { notice(String(e)) }
    },
  }
  const browse = () => go('apps')
  return <div className="shell">
    <aside>
      <button className="brand" aria-label="Jithub 首页" onClick={() => go('explore')}><img src="/jithub.svg" alt=""/><span>Jithub</span></button>
      <nav aria-label="主导航">{navigation.map(([id, title, Glyph]) => {
        const count = id === 'downloads' ? busy.size : id === 'library' ? updates.size : id === 'settings' && update.check?.available ? 1 : 0
        return <button key={id} title={title} className={'nav-' + id} aria-label={title} aria-current={selected === id ? 'page' : undefined} onClick={() => go(id)}>
          <Glyph size={20}/><span>{title}</span>{count > 0 && <b>{count}</b>}
        </button>
      })}</nav>
    </aside>
    <div className="workspace">
      <header><div className="toolbar">
        {section === 'picks' || section === 'recent' ? <button aria-label="返回发现" className="icon-btn" onClick={() => go('explore')}><ArrowLeft/></button> : null}
        <div className="search" role="search">
          <Search size={19}/>
          <input ref={search} aria-label="搜索应用" placeholder="搜索应用、月刊项目或 GitHub 仓库" maxLength={180} value={text} onChange={e => setText(e.target.value)} spellCheck={false}/>
          {text ? <button className="icon-btn" aria-label="清空搜索" onClick={() => { setText(''); search.current?.focus() }}><X size={17}/></button> : <kbd>{mac ? '⌘ K' : 'Ctrl K'}</kbd>}
        </div>
        <div className="tools">
          {installing && <button className="link" onClick={() => go('library')} title={installing}><LoaderCircle className="spin" size={17}/><span>安装进度</span></button>}
          <button className="sync" onClick={sync} disabled={syncing} aria-label="同步目录" title={`当前目录生成于 ${date}`}><RefreshCw size={17} className={syncing ? 'spin' : ''}/><span>{syncing ? '同步中…' : '同步目录'}</span></button>
        </div>
      </div></header>
      <main ref={main}><div className={'content ' + section}>
        {section === 'explore' ? <Explore items={items} index={index} actions={actions} go={go} monthly={monthly}/> :
          section === 'monthly' ? <MonthlyPage monthly={monthly} actions={actions}/> :
          section === 'saved' || section === 'library' ? <Library key={section} saved={section === 'saved'} items={items} index={index} actions={actions} scanning={scanning} scan={scan} browse={browse} installing={installing}/> :
          section === 'downloads' ? <Downloads update={update} removeTransfer={async id => {
            await api.removeTransfer(id)
            setHistory(old => old.filter(t => t.id !== id))
            notice('已删除下载记录')
          }} showUpdate={() => go('settings')} history={history} index={index} actions={actions} notice={notice} browse={browse}/> :
          section === 'settings' ? <Settings update={update} machine={initial.machine} theme={theme} onTheme={setTheme} count={items.length} date={date} sync={sync} syncing={syncing} notice={notice}/> :
          <Browse chart={chart} monthly={monthly} key={section} items={items} actions={actions} page={section} text={text.trim()} notice={notice}/>}
      </div></main>
    </div>
    {dialog ? <Details key={dialog.item.fullName} catalog={catalog} item={index.get(dialog.item.fullName) ?? dialog.item} machine={initial.machine} actions={actions} focusFile={dialog.focusFile}
      transfer={history.find(t => active(t) && t.repo === dialog.item.fullName)} installing={installing} install={install}
      close={() => setDialog(undefined)} downloads={() => go('downloads')} onDownload={receive} toast={toast} notice={notice}/> :
      toast && <div className="toast" role="status">{toast}</div>}
  </div>
}
