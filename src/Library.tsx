import { useEffect, useRef, useState } from 'react'
import { ArrowUpCircle, Bell, BellOff, Search, CheckCircle2, CircleAlert, FileDown, FolderOpen, LoaderCircle, RefreshCw, RotateCw, Trash2, X, Pause, Play, ArrowLeftRight, ArrowDownToLine } from 'lucide-react'
import { batchItems, type Inventory, type Operation } from './software'
import { active, manager, bytes, compareVersions, query, type Item, type Transfer } from './model'
import { Empty, Grid, Icon, type Actions } from './ui'
import { timing, remaining, retrySource } from './transfers'
import * as api from './bridge'
import { InstallUpdateButton, type UpdateState } from './Update'

type LibraryProps = {
  saved: boolean; items: Item[]; index: Map<string, Item>; actions: Actions
  scanning: boolean; scan: () => void; browse: () => void; installing: string
  inventory: Inventory; checked: string; date: string; packages: Record<string,string>
  manage: (list: Item[], operation: Operation) => void; ignore: (id: string, version?: string) => void
  remind: boolean; toggleReminder: () => void
}

function Confirm({list, uninstall, actions, packages, close, submit}: {
  list: Item[]; uninstall: boolean; actions: Actions; packages: Record<string,string>; close: () => void; submit: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const mac = actions.platform === 'macos'
  return <dialog ref={dialog} className="software-confirm" aria-labelledby="confirm-title" onCancel={close}>
    <h2 id="confirm-title">{uninstall ? '前往卸载 ' + list[0].title + '？' : `确认更新 ${list.length} 款应用？`}</h2>
    <p>{uninstall ? mac ? '将在访达中选中应用。请自行核对后移至废纸篓，Jithub 不会删除文件。' :
      '将打开 Windows 的“已安装的应用”。请自行查找并确认卸载，Jithub 不会删除文件。' :
      `将通过 ${mac ? 'Homebrew Cask' : 'WinGet'} 逐项更新。下方为目录版本，实际版本以包管理器为准。个别失败时继续下一项。`}</p>
    {!uninstall && list.map(i => <div className="confirm-app" key={i.fullName}>
      <Icon item={i}/><div><strong>{i.title}</strong><small>{packages[i.fullName]}</small></div>
      <span>{actions.installed[i.fullName]} → {i.version}</span>
    </div>)}
    <div className="inline">
      <button className="secondary" autoFocus onClick={close}>取消</button>
      <button className="primary" onClick={submit}>{uninstall ? mac ? '在访达中显示' : '打开系统设置' : '确认更新'}</button>
    </div>
  </dialog>
}

export function Library({ saved, items, index, actions, scanning, scan, browse, installing, inventory,
  checked, date: catalogDate, packages, manage, ignore, remind, toggleReminder }: LibraryProps) {
  const [tab, setTab] = useState('已安装')
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [confirm, setConfirm] = useState<{list: Item[]; uninstall: boolean}>()
  useEffect(() => { setSelected([]); setConfirm(undefined) }, [inventory,tab,filter])
  if (saved) {
    const view = [...actions.saved].flatMap(id => index.get(id) ?? [])
    return <>
      <div className="page-title"><h1>我的收藏 <small>{view.length}</small></h1></div>
      {view.length ? <Grid items={view} actions={actions}/> :
        <Empty title="还没有收藏" detail="点击应用旁的爱心，就能在这里找到它。" action={browse}/>}
    </>
  }
  const { installed, updates, platform } = actions
  const mac = platform === 'macos', source = mac ? 'Homebrew Cask' : manager[platform]
  const local = items.filter(i => i.fullName in installed)
  const searching = filter.trim().toLowerCase()
  const matches = searching ? query(local, filter) : local
  const view = matches.filter(i => tab !== '可更新' || updates.has(i.fullName))
  const eligible = batchItems(view,updates,inventory.managed,actions.busy)
  const chosen = eligible.filter(i => selected.includes(i.fullName))
  const history = inventory.history.filter(h => !searching || h.repo.toLowerCase().includes(searching) ||
    index.get(h.repo)?.title.toLowerCase().includes(searching))
  const pending = scanning || !!installing
  const tabs = [['已安装',local.length],['可更新',updates.size],['操作历史',null]] as const
  return <>
    <div className="page-title">
      <h1>软件库</h1>
      {api.desktop && <div className="inline">
        <button className="reminder" aria-pressed={remind} title="在软件库图标上显示可更新数" onClick={toggleReminder}>
          {remind ? <Bell size={16}/> : <BellOff size={16}/>}更新提醒
        </button>
        <button className="secondary" onClick={scan} disabled={pending}><RefreshCw size={15} className={scanning ? 'spin' : ''}/>{scanning ? '检查中' : '全部检查'}</button>
      </div>}
    </div>
    <div className="library-tools">
      <div className="tabs">{tabs.map(([title,count]) => <button key={title} aria-pressed={tab === title} onClick={() => setTab(title)}>{title}{count !== null && ' '+count}</button>)}</div>
      <label className="library-search"><Search size={16}/><input type="search" aria-label="搜索软件库" placeholder={tab === '操作历史' ? '搜索操作历史' : '搜索已安装应用'} value={filter} onChange={e => setFilter(e.target.value)}/></label>
    </div>
    {installing && <div role="status" className="inline installing"><LoaderCircle size={18} className="spin"/>正在处理 {index.get(installing)?.title ?? installing}</div>}
    {tab === '操作历史' ? <>
      <p className="muted">最近 100 条本机操作 · 打开卸载入口后，需在系统中完成卸载。</p>
      <div className="software-list">{history.map(h => {
        const item = index.get(h.repo)
        const label = { install: '安装', upgrade: '更新', uninstall: '卸载入口' }[h.operation]
        return <article key={h.id} className="software-row">
          {item && <Icon item={item}/>}
          <div className="software-name"><strong>{item?.title ?? h.repo}</strong>
            <small>{date.format(h.created * 1000)} · {h.operation === 'uninstall' ? mac ? '访达' : '系统设置' : source}{h.version && ' · 原版本 '+h.version}</small>
            {h.error && <small className="software-error">{h.error}</small>}
          </div>
          <span className={h.error ? 'software-error' : 'software-success'}>{h.error ? label+'失败' : h.operation === 'uninstall' ? '已打开卸载入口' : label+'命令完成'}</span>
        </article>
      })}</div>
      {!history.length && <Empty title={searching ? '没有匹配的操作' : '还没有操作记录'} detail="通过 Jithub 调用包管理器或打开卸载入口后，结果会显示在这里。"/>}
    </> : <>
      <div className="software-summary">
        <small role="status">{scanning ? '正在检查…' : checked || '本地目录 · '+catalogDate}</small>
        {!!eligible.length && <button className="primary" disabled={!chosen.length || pending}
          onClick={() => setConfirm({list: chosen, uninstall: false})}><ArrowUpCircle size={16}/>更新所选{chosen.length > 0 && ' ('+chosen.length+')'}</button>}
      </div>
      <div className="software-list">{view.map(item => {
        const id = item.fullName, version = installed[id], update = updates.has(id)
        const comparison = compareVersions(version,item.version)
        const ignored = !update && comparison === -1
        const canSelect = eligible.includes(item)
        const status = ignored ? '已忽略' : comparison === undefined ? '待核对' : comparison === 0 ? '与目录一致' : comparison > 0 ? '本机较新' : '可更新'
        return <article key={id} className="software-row" aria-label={item.title}>
          {!!eligible.length && <span className="check-slot">{canSelect && <input type="checkbox" aria-label={'选择 '+item.title} checked={selected.includes(id)} disabled={pending}
            onChange={e => setSelected(e.target.checked ? [...selected,id] : selected.filter(repo => repo !== id))}/>}</span>}
          <button className="software-info" aria-label={'查看 '+item.title} onClick={() => actions.open(item)}>
            <Icon item={item}/><span className="software-name"><strong>{item.title}</strong>
              <small>{inventory.managed.includes(id) ? source : '手动管理'} · {version || '版本未知'}{comparison !== 0 && item.version && (comparison === -1 ? ' → ' : ' · 目录 ')+item.version}</small>
            </span>
          </button>
          <span className={'software-state'+(update ? ' available' : '')}>{status}</span>
          <div className="software-actions">
            {(update || ignored) && <button className="link" disabled={pending} onClick={() => {
              setSelected(selected.filter(repo => repo !== id))
              ignore(id,ignored ? undefined : item.version)
            }}>{ignored ? '恢复提醒' : '忽略此版'}</button>}
            <button className="secondary" onClick={() => actions.open(item,true)}>{update ? '手动更新' : '查看详情'}</button>
            <button className="icon-btn" aria-label={'卸载 '+item.title} title="前往系统卸载" disabled={pending || actions.busy.has(id)}
              onClick={() => setConfirm({list:[item], uninstall:true})}><Trash2 size={16}/></button>
          </div>
        </article>
      })}</div>
      {view.length ? <p className="hint">{mac ? '扫描系统和个人“应用程序”文件夹，仅支持勾选有 Homebrew Cask 记录的适配应用。' : '扫描 Windows 安装记录，便携版可能无法识别。仅支持勾选已适配 WinGet 的应用。'}版本对比以目录为准。</p> :
        scanning ? <div className="empty"><LoaderCircle className="spin"/></div> :
        searching ? <Empty title="没有匹配的应用" detail="请更换关键词或切换到已安装。"/> :
        tab === '可更新' ? <Empty title="没有发现可用更新" detail="仅比较可识别的稳定版本，已忽略的版本可在已安装中恢复。"/> :
        <Empty title="还没有匹配到应用" detail={!api.desktop ? '请在 Jithub 桌面版中查看已安装的软件。' : mac ? '仅识别“应用程序”文件夹中与目录匹配的 .app。' : '仅显示目录中有 Windows 安装记录的软件，便携版可能无法识别。'} action={browse}/>}
    </>}
    {confirm && <Confirm {...confirm} packages={packages} actions={actions} close={() => setConfirm(undefined)}
      submit={() => {
        setConfirm(undefined); setSelected([])
        manage(confirm.list, confirm.uninstall ? 'uninstall' : 'upgrade')
      }}/>}
  </>
}

const states = {queued: '等待中', downloading: '正在下载', paused: '已暂停', complete: '已完成', cancelled: '已取消', failed: '下载失败'}
const date = new Intl.DateTimeFormat('zh-CN', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', year:'numeric'})

function Speed({task}: {task: Transfer}) {
  const [sample, setSample] = useState(() => timing(undefined, task, performance.now()))
  useEffect(() => {
    const now = performance.now()
    setSample(previous => timing(previous, task, now))
    const timeout = window.setTimeout(() => setSample(undefined), 5000)
    return () => window.clearTimeout(timeout)
  }, [task])
  const eta = remaining(task.size - task.done, sample, performance.now())
  if (task.done === task.size) return <span>正在保存并校验…</span>
  return eta && sample ? <><strong className="speed"><ArrowDownToLine size={14}/>{bytes(Math.round(sample.rate))}/s</strong><span>{eta}</span></> :
    <span>{task.done ? '测速中…' : '正在连接…'}</span>
}

export function Downloads({history, index, actions, notice, browse, showUpdate, removeTransfer, update, receive}: {
  update: UpdateState; removeTransfer: (id: number) => Promise<void>; receive: (t: Transfer) => void
  showUpdate: () => void; history: Transfer[]; index: Map<string, Item>; actions: Actions; notice: (message: string) => void; browse: () => void
}) {
  const [pending,setPending] = useState<number[]>([])
  const [clearing,setClearing] = useState<number[]>([])
  const completed = history.filter(t => t.status === 'complete' && t.repo !== '@jithub')
  const running = history.filter(active).length
  const pausedCount = history.filter(t => t.status === 'paused').length
  const run = (task: Promise<void>) => task.catch(e => notice(String(e)))
  async function resume(t: Transfer, switchSource = false) {
    setPending(old => [...old,t.id])
    try { receive(await api.resumeDownload(t.id,switchSource ? retrySource(t) : undefined)) }
    catch (e) { notice(String(e)) }
    finally { setPending(old => old.filter(id => id !== t.id)) }
  }
  async function clearCompleted() {
    setClearing([])
    for (const id of clearing) await removeTransfer(id)
    notice('已清理完成记录，文件仍保存在本机')
  }
  return <>
    <div className="page-title"><h1>下载中心</h1>
      <button className="secondary" onClick={() => run(api.reveal())}><FolderOpen size={17}/>打开文件夹</button>
    </div>
    {!history.length ? <Empty title="暂时没有下载任务" detail="下载进度和历史记录会显示在这里。" action={browse}/> :
      <div className="download-summary">
        <span>{running} 个进行中　{pausedCount} 个已暂停</span>
        {completed.length > 0 && (clearing.length > 0 ? <div className="inline">
          <span>保留本地文件</span>
          <button className="link" disabled={update.operation === 'install'} onClick={() => run(clearCompleted())}>确认清理 {clearing.length} 条</button>
          <button onClick={() => setClearing([])}>取消</button>
        </div> : <button className="link" onClick={() => setClearing(completed.map(t => t.id))}>清理已完成记录</button>)}
      </div>}
    <div className="transfers">{history.map(t => {
      const item = index.get(t.repo), working = active(t), finished = t.status === 'complete', paused = t.status === 'paused'
      const percent = t.size ? Math.floor(100 * t.done / t.size) : 0
      const pinned = t.attempt > 0 && t.repo !== '@jithub'
      const source = retrySource(t), waiting = pending.includes(t.id)
      const progress = working || paused || (t.status === 'failed' && !!t.done && pinned)
      const title = t.repo === '@jithub' ? 'Jithub' : item?.title ?? t.repo
      return <article className={'transfer ' + t.status} key={t.id} aria-label={title}>
        <div className="transfer-icon">
          {t.repo === '@jithub' ? <button onClick={showUpdate} aria-label="查看 Jithub 更新"><img width={40} height={40} src="/jithub.svg" alt=""/></button> : item ? <button aria-label={`查看 ${item.title}`} onClick={() => actions.open(item)}><Icon item={item}/></button> : <FileDown/>}
        </div>
        <div className="transfer-name">
          <strong>{title}</strong>{t.tag && <small>{t.tag}</small>}
          <small className="file-name" title={t.name}>{t.name}</small>
        </div>
        <span className="transfer-state">{finished ? <CheckCircle2 size={15}/> : t.status === 'failed' ? <CircleAlert size={15}/> : null}{states[t.status]}</span>
        <div className="transfer-body">
          {progress && <progress aria-label={`${t.name} 下载进度`} max={t.size} value={t.done}/>}
          <div className="transfer-line">
            {progress && <strong>{percent}%</strong>}
            <span>{progress && `${bytes(t.done)} / `}{bytes(t.size)}</span>
            {t.status === 'downloading' && <Speed task={t}/>}
            {!working && !paused && <span>{date.format(t.created * 1000)}</span>}
          </div>
          {pinned && <p className="hint">{t.mirror ? '第三方镜像 · gh-proxy.com' : 'GitHub 直连'}{working && !t.expected && ' · 无发布校验值，暂停后需重新下载'}</p>}
          {t.message && t.message !== states[t.status] && <p className="hint task-message">{t.message}</p>}
          {finished && t.digest && <details><summary>查看校验值</summary>
            {t.expected?.startsWith('sha512:') && <p>发布方 SHA-512 · {t.expected.slice(7)}</p>}
            <p>本地 SHA-256 · {t.digest}</p>
          </details>}
        </div>
        <div className="transfer-actions">
          {update.ready?.id === t.id && <InstallUpdateButton state={update}/>}
          {working && pinned && <button className="secondary" onClick={() => run(api.pause(t.id))}><Pause size={15}/>暂停</button>}
          {!working && !finished && pinned && <>
            <button className="primary" disabled={waiting} onClick={() => void resume(t)}>
              {waiting ? <LoaderCircle className="spin" size={15}/> : paused ? <Play size={15}/> : <RotateCw size={15}/>}
              {waiting ? '核对中…' : paused ? (t.expected ? '继续' : '重新下载') : '重试'}
            </button>
            {source && <button className="secondary" disabled={waiting} onClick={() => void resume(t,true)}
              title={source === 'github' ? '使用 GitHub 直连下载' : '使用第三方镜像 gh-proxy.com 下载，完成后校验文件'}>
              <ArrowLeftRight size={15}/>{source === 'github' ? '换直连' : '换镜像'}
            </button>}
          </>}
          {working || paused ? <button className="secondary" disabled={waiting} onClick={() => run(api.cancel(t.id))}><X size={15}/>取消</button> :
            finished ? <button className="secondary" onClick={() => run(api.reveal(t.id))}><FolderOpen size={16}/>显示文件</button> :
            t.repo === '@jithub' ? <button className="secondary" onClick={showUpdate}>查看更新</button> :
            !pinned && item && <button className="secondary" onClick={() => actions.open(item, true)}><RotateCw size={15}/>重新选择</button>}
          {!working && !paused && <button className="remove-transfer" disabled={waiting || clearing.includes(t.id) || update.operation === 'install'} title={progress ? '移除记录和未完成的临时文件' : '只移除记录，保留本地文件'} aria-label={`删除记录 ${t.name}`} onClick={() => run(removeTransfer(t.id))}><Trash2 size={16}/></button>}
        </div>
      </article>
    })}</div>
  </>
}
