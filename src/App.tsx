import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, BookOpen, ChartNoAxesColumn, Compass, Download, Heart, LayoutGrid, LibraryBig, LoaderCircle, RefreshCw, Settings2, Sparkles } from 'lucide-react'
import * as api from './bridge'
import {useCharts} from './Charts'
import { MonthlyPage, useMonthly } from './Monthly'
import { directory } from './directory'
import {useUpdate} from './Update'
import { withCharts, active, prepare, query, putTransfer, type Item, type Startup, type Transfer } from './model'
import { Browse, Explore, type BrowsePage } from './Browse'
import { collections, recordListings, type Collection, type Listings } from './discovery'
import { Alternatives } from './AlternativePage'
import type { Topic } from './alternatives'
import { AssistantContext, useAssistantSettings } from './AssistantSettings'
import { Assistant } from './Assistant.tsx'
import { SearchBox } from './SearchBox'
import { openRepository, repositoryName, repositoryRoute } from './repository'
import { RepositoryPage, RepositoryEntry } from './RepositoryPage'
import Details from './Details'
import { available, runBatch, type Inventory, type Operation } from './software'
import { Library, Downloads } from './Library'
import { Favorites } from './Favorites'
import Settings, { getTheme } from './Settings'
import type { CategoryId } from './upstream/categories'
import type { Actions } from './ui'

const navigation = [
  ['explore', '发现', Compass], ['apps', '应用分类', LayoutGrid], ['alternatives', '开源替代', ArrowLeftRight], ['assistant', 'AI 助手', Sparkles], ['charts', '热门排行', ChartNoAxesColumn], ['monthly', '每月精选', BookOpen],
  ['saved', '我的收藏', Heart], ['downloads', '下载中心', Download], ['library', '软件库', LibraryBig],
  ['settings', '设置', Settings2],
] as const
type Page = typeof navigation[number][0] | BrowsePage
type Dialog = { item: Item; focusFile: boolean }

export default function App({ initial }: { initial: Startup }) {
  const [machine, setMachine] = useState(initial.machine)
  const {platform} = machine
  const mac = platform === 'macos'
  const [catalog, setCatalog] = useState(initial.catalog)
  const assistant = useAssistantSettings(platform === 'windows' && api.desktop)
  const [topic, setTopic] = useState<Topic>()
  const [shelf, setShelf] = useState<Collection>('picks')
  const listingKey = 'jithub.listings.'+platform
  const [listings, setListings] = useState(() => {
    let prior: Listings = {}
    try { prior = JSON.parse(localStorage.getItem(listingKey) ?? '{}') } catch { /* First local snapshot. */ }
    return recordListings(initial.catalog.apps.filter(a => a.github || a.downloads?.[platform]?.file),prior,Date.now())
  })
  useEffect(() => {
    try { localStorage.setItem(listingKey,JSON.stringify(listings)) } catch { /* Keep session dates. */ }
  }, [listingKey,listings])
  const [saved, setSaved] = useState(initial.saved)
  const [history, setHistory] = useState(initial.history)
  const [inventory, setInventory] = useState<Inventory>({ versions: {}, managed: [], history: [] })
  const installed = inventory.versions
  const [checked, setChecked] = useState('')
  const prefKey = 'jithub.software.' + platform
  const [preferences, setPreferences] = useState<{ignored: Record<string,string>; remind: boolean}>(() => {
    try {
      const data = JSON.parse(localStorage.getItem(prefKey) ?? '{}')
      return { ignored: data.ignored ?? {}, remind: data.remind !== false }
    } catch { return { ignored: {}, remind: true } }
  })
  const { ignored, remind } = preferences
  function savePreferences(next: typeof preferences) {
    setPreferences(next)
    try { localStorage.setItem(prefKey,JSON.stringify(next)) }
    catch { notice('偏好设置仅在本次使用中生效') }
  }
  function ignore(id: string, version?: string) {
    const next = { ...ignored }
    if (version) next[id] = version
    else delete next[id]
    savePreferences({ ignored: next, remind })
  }
  const [installing, setInstalling] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [theme, setTheme] = useState(getTheme)
  const [page, setPage] = useState<Page>('explore')
  const [text, setText] = useState('')
  const [searchGroup, setSearchGroup] = useState<CategoryId | ''>('')
  const [localDialog, setDialog] = useState<Dialog>()
  const [repo, setRepo] = useState(() => repositoryRoute(location.hash))
  const target = repositoryName(text)
  useEffect(() => {
    function navigate() {
      setDialog(undefined)
      setRepo(repositoryRoute(location.hash))
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  function closeDetails() {
    setDialog(undefined)
    if (!repo) return
    if (window.history.state?.fromJithub) window.history.back()
    else {
      window.history.replaceState(null, '', location.pathname + location.search)
      setRepo(undefined)
    }
  }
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
  const apps = useMemo(() => prepare(withCharts(catalog,chart.data), platform), [catalog,chart.data,platform])
  const items = useMemo(() => directory(apps), [apps])
  const known = repo && items.find(item => item.fullName.toLowerCase() === repo.toLowerCase())
  const dialog = localDialog ?? (known ? { item: known, focusFile: false } : undefined)
  const matches = useMemo(() => {
    if (target) return []
    if (!text.trim()) return items
    const base = searchGroup ? items.filter(app => app.groups.includes(searchGroup)) : items
    return query(base, text)
  }, [items, searchGroup, text, target])
  const index = useMemo(() => new Map(items.map(a => [a.fullName, a])), [items])
  const monthly = useMonthly(initial.monthly, items, notice)
  const updates = useMemo(() => available(items, installed, ignored), [items, installed, ignored])
  const busy = useMemo(() => new Set(history.filter(active).map(t => t.repo)), [history])
  const date = new Date(catalog.generatedAt).toLocaleString('zh-CN', {year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'})
  const section = text.trim() ? 'search' : page
  const inCollection = Object.hasOwn(collections,section)
  const selected = inCollection ? 'explore' : section

  const scan = useCallback(async (status = '') => {
    if (!api.desktop) return
    setScanning(true)
    try {
      setInventory(await api.installed())
      if (status) setChecked(status + ' · ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }))
    } catch (e) { setChecked('扫描失败，请重新检查'); notice(String(e)) }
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
  useEffect(() => { void scan() }, [scan])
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
      if (dialog || document.querySelector('dialog[open]') || event.isComposing || event.keyCode === 229) return
      if ((mac ? event.metaKey : event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); search.current?.focus(); search.current?.select()
      } else if (event.key === 'Escape') {
        setText(''); search.current?.blur()
      } else if (event.altKey && event.key === 'ArrowLeft' && inCollection) {
        setPage('explore')
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [dialog, inCollection, mac])
  useEffect(() => { main.current?.scrollTo(0, 0) }, [section, text])

  function changeText(value: string) {
    if (!text.trim()) setSearchGroup('')
    setText(value)
  }
  function go(next: Page) {
    closeDetails(); setText(''); setPage(next)
    main.current?.scrollTo(0, 0)
  }
  async function sync() {
    if (syncing || scanning || installing) return
    setSyncing(true)
    let status = '已同步目录并检查本机'
    try {
      const next = await api.sync()
      const now = Date.now()
      setListings(prior => recordListings(next.apps.filter(a => a.github || a.downloads?.[platform]?.file),prior,now))
      setCatalog(next)
      if (section !== 'library') notice(next.generatedAt === catalog.generatedAt ? '应用目录已是最新' : `已更新目录，共 ${directory(prepare(next.apps,platform)).length} 个项目`)
    } catch (e) {
      status = '同步失败，已按本地目录检查'
      notice(`同步失败，继续使用本地目录。${e}`)
    } finally {
      await scan(status)
      setSyncing(false)
    }
  }
  async function manage(list: Item[], operation: Operation) {
    if (installing || scanning || syncing || !list.length) return
    if (update.operation === 'install') return notice('正在安装 Jithub 更新，请稍候')
    if (operation !== 'upgrade' && list.length !== 1) return
    if (list.some(({ fullName: id }) => busy.has(id) || (operation === 'upgrade' && (!updates.has(id) || !inventory.managed.includes(id))))) {
      return notice('应用状态已变化，请重新选择')
    }
    try {
      const errors = await runBatch(list.map(item => item.fullName), async id => {
        setInstalling(id)
        await api.manage(id, operation, installed[id])
      })
      await scan()
      if (list.length > 1) notice(`更新完成 ${list.length - errors.length} 项，失败 ${errors.length} 项 · 可在操作历史查看`)
      else notice(errors[0] || (operation === 'uninstall' ? '已打开卸载入口，操作后请重新检查' : `${list[0].title} 的${operation === 'upgrade' ? '更新' : '安装'}命令已完成`))
    } finally { setInstalling('') }
  }
  const favorites = useMemo(() => {
    const names = new Map(items.map(i => [i.fullName.toLowerCase(),i.fullName]))
    return new Map(saved.map(id => [names.get(id.toLowerCase()) ?? id,id]))
  }, [items,saved])
  const actions: Actions = {
    platform, saved: new Set(favorites.keys()), installed, updates, busy,
    open(item, focusFile = false) {
      setToast('')
      if (repo && !focusFile) openRepository(item.fullName)
      else setDialog({ item, focusFile })
    },
    async save(item) {
      const prior = favorites.get(item.fullName)
      const add = prior === undefined
      try {
        setSaved(await api.favorite(prior ?? item.fullName, add, saved))
        notice(`${add ? '已收藏' : '已取消收藏'} ${item.title}`)
      } catch (e) { notice(String(e)) }
    },
  }
  const browse = () => go('apps')
  return <AssistantContext.Provider value={assistant}><div className="shell">
    <aside>
      <button className="brand" aria-label="Jithub 首页" onClick={() => go('explore')}><img src="/jithub.svg" alt=""/><span>Jithub</span></button>
      <nav aria-label="主导航">{navigation.map(([id, title, Glyph]) => {
        if (id === 'assistant' && assistant.disabled) return null
        const count = id === 'downloads' ? busy.size : id === 'library' && remind ? updates.size : id === 'settings' && update.check?.available ? 1 : 0
        return <button key={id} title={title} className={'nav-' + id} aria-label={title} aria-current={selected === id ? 'page' : undefined} onClick={() => go(id)}>
          <Glyph size={20}/><span>{title}</span>{count > 0 && <b>{count}</b>}
        </button>
      })}</nav>
    </aside>
    <div className="workspace">
      <header><div className="toolbar">
        {inCollection ? <button aria-label="返回发现" className="icon-btn" onClick={() => go('explore')}><ArrowLeft/></button> : null}
        <SearchBox input={search} text={text} change={changeText} mac={mac} matches={matches}/>
        <div className="tools">
          {installing && <button className="link" onClick={() => go('library')} title={installing}><LoaderCircle className="spin" size={17}/><span>软件管理进度</span></button>}
          <button className="sync" onClick={sync} disabled={syncing || scanning || !!installing} aria-label="同步目录" title={`当前目录生成于 ${date}`}><RefreshCw size={17} className={syncing ? 'spin' : ''}/><span>{syncing ? '同步中…' : '同步目录'}</span></button>
        </div>
      </div></header>
      <main ref={main}><div className={'content ' + section}>
        {target ? <RepositoryEntry key={repo} repo={target}/> :
          section === 'explore' ? <Explore listings={listings} shelf={shelf} select={setShelf} items={apps} index={index} actions={actions} go={go} monthly={monthly}/> :
          section === 'assistant' ? <Assistant items={apps} actions={actions}/> :
          section === 'alternatives' ? <Alternatives items={apps} actions={actions} selected={topic} select={setTopic}/> :
          section === 'monthly' ? <MonthlyPage monthly={monthly} actions={actions}/> :
          section === 'saved' ? <Favorites items={items} platforms={catalog.platforms} actions={actions} browse={browse} notice={notice}/> :
          section === 'library' ? <Library items={items} index={index} actions={actions} scanning={scanning || syncing} scan={sync} browse={browse} installing={installing}
            inventory={inventory} checked={checked} date={date} manage={manage} packages={machine.packages}
            remind={remind} toggleReminder={() => savePreferences({ ignored, remind: !remind })} ignore={ignore}/> :
          section === 'downloads' ? <Downloads receive={receive} update={update} removeTransfer={async id => {
            await api.removeTransfer(id)
            setHistory(old => old.filter(t => t.id !== id))
            notice('已删除下载记录')
          }} showUpdate={() => go('settings')} history={history} index={index} actions={actions} notice={notice} browse={browse}/> :
          section === 'settings' ? <Settings update={update} machine={machine} onDirectory={directory => setMachine({...machine, directory})} theme={theme} onTheme={setTheme} count={items.length} date={date} sync={sync} syncing={syncing || scanning || !!installing} notice={notice}/> :
          <Browse catalog={items} compare={t => { setTopic(t); go('alternatives') }} listings={listings} searchFilter={[searchGroup, setSearchGroup]} chart={chart} monthly={monthly} key={section} items={section === 'apps' || section === 'search' ? matches : apps} actions={actions} page={section} text={text.trim()} notice={notice}/>}
      </div></main>
    </div>
    {dialog ? <Details items={apps} issue={monthly.issues.find(i => i.number === dialog.item.projectIssue)} key={dialog.item.fullName} catalog={catalog} item={index.get(dialog.item.fullName) ?? dialog.item} machine={machine} actions={actions} focusFile={dialog.focusFile}
      transfer={history.find(t => (active(t) || t.status === 'paused') && t.repo === dialog.item.fullName)} installing={installing} checking={scanning || syncing} managed={inventory.managed.includes(dialog.item.fullName)}
      install={item => manage([item], item.fullName in installed ? 'upgrade' : 'install')}
      close={closeDetails} downloads={() => go('downloads')} onDownload={receive} toast={toast} notice={notice}/> :
      repo ? <RepositoryPage key={repo} repo={repo} close={closeDetails} machine={machine} onDownload={receive}
        downloads={() => go('downloads')} transfer={history.find(t => (active(t) || t.status === 'paused') && t.repo.toLowerCase() === repo.toLowerCase())}/> :
      toast && <div className="toast" role="status">{toast}</div>}
    {monthly.reader(actions.open)}
    {assistant.dialog}
  </div></AssistantContext.Provider>
}
