import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, FolderOpen, RefreshCw } from 'lucide-react'
import { version } from '../package.json'
import * as api from './bridge'
import { active, bytes, updateTransfer, type Transfer } from './model'

export function useUpdate(history:Transfer[]) {
  const [check, setCheck] = useState<api.Check>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const refresh = useCallback(async () => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try { setCheck(await api.checkUpdate()) }
    catch (e) { setCheck(undefined); setError(String(e)) }
    finally { pending.current = false; setBusy(false) }
  }, [])
  useEffect(() => { if (api.desktop) void refresh() }, [refresh])
  const transfer = updateTransfer(history, check?.release)
  return { check, busy, error, refresh, transfer }
}
export type UpdateState = ReturnType<typeof useUpdate>

export function Update({state, receive, notice}:{state:UpdateState; receive:(t:Transfer)=>void; notice:(s:string)=>void}) {
  const { check, busy, error, refresh, transfer } = state
  const [submitting, setSubmitting] = useState(false)
  const release = check?.release
  const downloading = transfer && active(transfer)
  const ready = transfer?.status === 'complete' && transfer.digest === release?.sha256
  const message = busy ? '正在检查更新…' : error || (!check ? '从魔搭社区检查新版本' :
    check.available ? `可更新至 ${check.release.version} · Windows x64 安装版 · ${bytes(check.release.size)}` :
    check.release.version === version ? '已是最新版本' : '当前版本高于公开版本')
  async function download() {
    if (!check?.available || !api.desktop || submitting) return
    setSubmitting(true)
    try { receive(await api.downloadUpdate(check.release.sha256)) }
    catch (e) { notice(String(e)) }
    finally { setSubmitting(false) }
  }
  return <div className="setting app-update">
    <div><strong>Jithub 更新</strong><p role="status">当前版本 {version} · {message}</p></div>
    <button className="secondary" disabled={busy || submitting || downloading} onClick={() => void refresh()}>
      <RefreshCw size={16} className={busy ? 'spin' : ''}/>检查更新
    </button>
    {check?.available && !error && <div className="update-notes">
      <p>{check.release.notes}</p>
      {!api.desktop ? <p>请在桌面版中下载更新。</p> : downloading ? <>
        <progress aria-label="Jithub 更新下载进度" max={transfer.size} value={transfer.done}/>
        <div className="inline"><span>{bytes(transfer.done)} / {bytes(transfer.size)}</span>
          <button className="link" onClick={() => api.cancel(transfer.id).catch(e => notice(String(e)))}>取消下载</button></div>
      </> : <>
        {ready ? <p>安装包已通过 SHA-256 校验。点击「显示文件」，退出 Jithub 后双击安装程序。已安装的用户请选择原安装位置，收藏和下载记录会保留。</p> :
          <p>{transfer?.status === 'failed' ? transfer.message : '下载后会校验 SHA-256。请退出 Jithub 后运行安装程序。'}</p>}
        <div className="inline">
          {ready && <button className="primary" onClick={() => api.reveal(transfer.id).catch(e => notice(String(e)))}><FolderOpen size={16}/>显示文件</button>}
          <button className={ready ? 'link' : 'primary'} disabled={busy || submitting} onClick={() => void download()}>
            <ArrowDownToLine size={16}/>{submitting ? '正在核对版本…' : ready || transfer ? '重新下载' : '下载安装包'}
          </button>
        </div>
      </>}
    </div>}
  </div>
}
