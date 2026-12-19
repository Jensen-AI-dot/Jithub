import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, FolderOpen, RefreshCw, RotateCw } from 'lucide-react'
import { version } from '../package.json'
import * as api from './bridge'
import { active, bytes, manager, updateTransfer, type Platform, type Transfer } from './model'

export function useUpdate(history: Transfer[], installingPackage: string, receive: (t: Transfer) => void, notice: (s: string) => void, platform: Platform) {
  const mac = platform === 'macos'
  const [check, setCheck] = useState<api.Check>()
  const [operation, setOperation] = useState<'check' | 'download' | 'install'>()
  const [error, setError] = useState('')
  const pending = useRef(false)
  const refresh = useCallback(async () => {
    if (pending.current) return
    pending.current = true
    setOperation('check')
    setError('')
    try { setCheck(await api.checkUpdate()) }
    catch (e) { setError(String(e)) }
    finally { pending.current = false; setOperation(undefined) }
  }, [])
  useEffect(() => { if (api.desktop) void refresh() }, [refresh])
  const transfer = updateTransfer(history, check?.release)
  const ready = api.desktop && check?.available && transfer?.status === 'complete' ? transfer : undefined
  async function download() {
    if (!check?.available || !api.desktop || pending.current) return
    pending.current = true
    setOperation('download')
    try { receive(await api.downloadUpdate(check.release.sha256)) }
    catch (e) { notice(String(e)) }
    finally { pending.current = false; setOperation(undefined) }
  }
  async function install() {
    if (!ready || pending.current) return
    if (installingPackage) return notice(`请等待 ${manager[platform]} 完成安装后再更新 Jithub`)
    if (history.some(active)) return notice('请等待其他下载完成，或先在下载中心取消任务')
    pending.current = true
    setOperation('install')
    try { await api.installUpdate(ready.id) }
    catch (e) {
      pending.current = false
      setOperation(undefined)
      notice(String(e))
    }
  }
  return { mac, check, operation, error, refresh, transfer, ready, install, download }
}
export type UpdateState = ReturnType<typeof useUpdate>

export function InstallUpdateButton({ state }: { state: UpdateState }) {
  if (!state.ready) return null
  const installing = state.operation === 'install'
  return <button className="primary" disabled={!!state.operation} onClick={() => void state.install()} title={state.mac ? '打开磁盘映像后退出 Jithub，请拖入“应用程序”替换旧版' : '安装更新后只重启 Jithub'}>
    <RotateCw size={16} className={installing ? 'spin' : ''}/>{state.mac ? installing ? '正在打开…' : '打开 DMG 并退出' : installing ? '正在安装…' : '安装并重启'}
  </button>
}

export function Update({ state, notice }: { state: UpdateState; notice: (s: string) => void }) {
  const { mac, check, operation, error, refresh, transfer, ready, download } = state
  const checking = operation === 'check'
  const downloading = transfer && active(transfer)
  const source = check?.source === 'github' ? 'GitHub' : '魔搭社区'
  const installer = mac ? (check?.release.target === 'macos-arm64' ? 'Apple Silicon DMG' : 'Intel DMG') : 'Windows x64 安装版'
  const message = checking ? '正在检查更新…' : !check ? error || (mac ? '从 GitHub 检查 Mac 版本' : '优先从 GitHub 检查，连接失败时使用魔搭') :
    check.available ? `可更新至 ${check.release.version} · ${installer} · ${bytes(check.release.size)} · ${source}` :
    `${check.release.version === version ? '已是最新版本' : '当前版本高于公开版本'} · ${source}`
  return <div className="setting app-update">
    <div><strong>Jithub 更新</strong><p role="status">当前版本 {version} · {message}</p>
      {check && error && <p role="alert">{error}，以下为上次检查结果。</p>}
    </div>
    <button className="secondary" disabled={!!operation || downloading} onClick={() => void refresh()}>
      <RefreshCw size={16} className={checking ? 'spin' : ''}/>检查更新
    </button>
    {check?.available && <div className="update-notes">
      {check.release.notes && <p>{check.release.notes}</p>}
      {!api.desktop ? <p>请在桌面版中下载更新。</p> : downloading ? <>
        {transfer.message && <p>{transfer.message}</p>}
        <progress aria-label="Jithub 更新下载进度" max={transfer.size} value={transfer.done}/>
        <div className="inline"><span>{bytes(transfer.done)} / {bytes(transfer.size)}</span>
          <button className="link" onClick={() => api.cancel(transfer.id).catch(e => notice(String(e)))}>取消下载</button></div>
      </> : <>
        {ready ? <p>已通过 SHA-256 校验。{mac ? '打开磁盘映像后 Jithub 将退出，请将新版拖入“应用程序”并替换旧版。' : '安装后会重新打开 Jithub，收藏和下载记录都会保留。'}</p> :
          <p>{transfer?.status === 'failed' ? transfer.message : mac ? '下载后会校验 DMG 的 SHA-256。' : '下载后会校验 SHA-256。便携版用户如需保留免安装方式，请下载新版 ZIP。'}</p>}
        <div className="inline">
          <InstallUpdateButton state={state}/>
          {ready && <button className="secondary" onClick={() => api.reveal(ready.id).catch(e => notice(String(e)))}><FolderOpen size={16}/>显示文件</button>}
          <button className={ready ? 'link' : 'primary'} disabled={!!operation} onClick={() => void download()}>
            <ArrowDownToLine size={16}/>{operation === 'download' ? '正在核对版本…' : transfer ? '重新下载' : '下载安装包'}
          </button>
        </div>
      </>}
    </div>}
  </div>
}
