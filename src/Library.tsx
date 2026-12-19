import { useState } from 'react'
import { CheckCircle2, CircleAlert, FileDown, FolderOpen, LoaderCircle, RefreshCw, RotateCw, Trash2, X } from 'lucide-react'
import { active, manager, bytes, type Item, type Transfer } from './model'
import { Empty, Grid, Icon, type Actions } from './ui'
import * as api from './bridge'
import { InstallUpdateButton, type UpdateState } from './Update'

type LibraryProps = {
  saved: boolean; items: Item[]; index: Map<string, Item>; actions: Actions
  scanning: boolean; scan: () => void; browse: () => void; installing: string
}
export function Library({ saved, items, index, actions, scanning, scan, browse, installing }: LibraryProps) {
  const mac = actions.platform === 'macos'
  const [updatesOnly, setUpdatesOnly] = useState(false)
  const local = items.filter(i => i.fullName in actions.installed)
  const view = saved ? [...actions.saved].flatMap(id => index.get(id) ?? []) :
    updatesOnly ? local.filter(i => actions.updates.has(i.fullName)) : local
  return <>
    <div className="page-title">
      <h1>{saved ? '我的收藏' : '软件库'} {saved && <small>{view.length}</small>}</h1>
      {!saved && api.desktop && <button className="secondary" onClick={scan} disabled={scanning}><RefreshCw size={16} className={scanning ? 'spin' : ''}/>{scanning ? '正在扫描' : '重新扫描'}</button>}
    </div>
    {!saved && <>
      <div className="tabs"><button aria-pressed={!updatesOnly} onClick={() => setUpdatesOnly(false)}>已安装 {local.length}</button><button aria-pressed={updatesOnly} onClick={() => setUpdatesOnly(true)}>可更新 {actions.updates.size}</button></div>
      {installing && <div role="status" className="inline installing"><LoaderCircle size={18} className="spin"/>{manager[actions.platform]} 正在处理 {index.get(installing)?.title ?? installing}</div>}
    </>}
    {view.length > 0 ? <>
      <Grid items={view} actions={actions} library={!saved}/>
      {!saved && <p className="hint">{mac ? '仅显示在系统或个人“应用程序”文件夹中匹配到的应用。更新提示基于本地目录。' : '仅显示在 Windows 安装记录中匹配到的目录应用。更新提示基于本地目录，便携版可能无法识别。'}</p>}
    </> : saved ? <Empty title="还没有收藏" detail="点击应用旁的爱心，就能在这里找到它。" action={browse}/> :
      scanning ? <div className="empty"><LoaderCircle className="spin"/><p>{mac ? '正在扫描“应用程序”文件夹…' : '正在读取 Windows 安装记录…'}</p></div> :
      updatesOnly ? <Empty title="没有发现可用更新" detail="仅比较可以识别的版本号。"/> :
      <Empty title="还没有匹配到应用" detail={!api.desktop ? '请在 Jithub 桌面版中查看已安装的软件。' : mac ? '仅识别“应用程序”文件夹中与目录匹配的 .app。' : '仅显示应用目录中有 Windows 安装记录的软件，便携版可能无法识别。'} action={browse}/>}
  </>
}

const states = {queued: '等待中', downloading: '正在下载', complete: '已完成', cancelled: '已取消', failed: '下载失败'}
const date = new Intl.DateTimeFormat('zh-CN', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', year:'numeric'})
export function Downloads({ history, index, actions, notice, browse, showUpdate, removeTransfer, update }: {
  update: UpdateState; removeTransfer: (id: number) => Promise<void>
  showUpdate: () => void; history: Transfer[]; index: Map<string, Item>; actions: Actions; notice: (message: string) => void; browse: () => void
}) {
  const run = (task: Promise<void>) => task.catch(e => notice(String(e)))
  return <>
    <div className="page-title"><h1>下载中心</h1>
      <button className="secondary" onClick={() => run(api.reveal())}><FolderOpen size={17}/>打开文件夹</button>
    </div>
    {!history.length && <Empty title="暂时没有下载任务" detail="下载进度和历史记录会显示在这里。" action={browse}/>}
    <div className="transfers">{history.map(t => {
      const item = index.get(t.repo), working = active(t), finished = t.status === 'complete'
      const percent = t.size ? Math.floor(100 * t.done / t.size) : 0
      return <article className={'transfer ' + t.status} key={t.id}>
        {t.repo === '@jithub' ? <button onClick={showUpdate} aria-label="查看 Jithub 更新"><img width={40} height={40} src="/jithub.svg" alt=""/></button> : item ? <button aria-label={`查看 ${item.title}`} onClick={() => actions.open(item)}><Icon item={item}/></button> : <FileDown/>}
        <div className="transfer-body">
          <strong>{t.name}</strong>
          <div className="transfer-line">
            <span className="inline">{finished ? <CheckCircle2 size={15}/> : t.status === 'failed' ? <CircleAlert size={15}/> : null}{states[t.status]}</span>
            <span>{working && `${percent}% · ${bytes(t.done)} / `}{bytes(t.size)}</span>
            {!working && <span>{date.format(t.created * 1000)}</span>}
          </div>
          {working && <progress aria-label={`${t.name} 下载进度`} max={t.size} value={t.done}/>}
          {t.message && t.message !== states[t.status] && <p className="hint">{t.message}</p>}
          {finished && t.digest && <details><summary>SHA-256</summary><p>{t.digest}</p></details>}
        </div>
        <div className="transfer-actions">
          {update.ready?.id === t.id && <InstallUpdateButton state={update}/>}
          {working ? <button className="secondary" onClick={() => run(api.cancel(t.id))}><X size={15}/>取消</button> :
            finished ? <button className="secondary" onClick={() => run(api.reveal(t.id))}><FolderOpen size={16}/>显示文件</button> :
            t.repo === '@jithub' ? <button className="secondary" onClick={showUpdate}>查看更新</button> :
            item && <button className="secondary" onClick={() => actions.open(item, true)}><RotateCw size={15}/>重试</button>}
          {!working && <button className="remove-transfer" disabled={update.operation === 'install'} title="只移除记录，保留本地文件" aria-label={`删除记录 ${t.name}`} onClick={() => run(removeTransfer(t.id))}><Trash2 size={16}/>删除记录</button>}
        </div>
      </article>
    })}</div>
  </>
}
