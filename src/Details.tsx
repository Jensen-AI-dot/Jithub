import {lazy,Suspense,useState,useEffect,useRef} from 'react'
import {ArrowDownToLine, ArrowUpRight, ChevronLeft, ChevronRight, Copy, ExternalLink, Heart, LoaderCircle, PackageCheck, RotateCw, ShieldAlert, Star, X} from 'lucide-react'
import * as api from './bridge.ts'
import {active,bytes,labels,manager,platformLabel,type Catalog,type DownloadSource,type Item,type Machine,type Transfer,type Release} from './model.ts'
import {Icon,type Actions} from './ui.tsx'
import {AlternativeInfo} from './AlternativePage'
import {packageInfo,requirements,screenshots} from './product'

const ProjectInfo = lazy(() => import('./ProjectInfo.tsx'))

function Screenshots({urls}:{urls:string[]}){
  const viewer=useRef<HTMLDialogElement>(null)
  const [failed,setFailed]=useState<string[]>([])
  const [index,setIndex]=useState(0)
  const [zoom,setZoom]=useState(false)
  const list=screenshots(urls).filter(url=>!failed.includes(url))
  if(!list.length)return null
  const i=index%list.length, src=list[i]
  function step(delta:number){
    setZoom(false)
    setIndex((i+list.length+delta)%list.length)
  }
  const controls=list.length>1&&<div className="inline">
    <button className="icon-btn" aria-label="上一张" onClick={()=>step(-1)}><ChevronLeft/></button>
    <span aria-live="polite">{i+1} / {list.length}</span>
    <button className="icon-btn" aria-label="下一张" onClick={()=>step(1)}><ChevronRight/></button>
  </div>
  return <section className="screens" onKeyDown={e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}
  }}>
    <div className="section-top"><h2>应用截图</h2>{controls}</div>
    <button className="preview" aria-label="放大截图" onClick={()=>viewer.current?.showModal()}>
      <img key={src} referrerPolicy="no-referrer" src={src} alt={`应用截图 ${i+1}`} onError={()=>setFailed(prev=>[...prev,src])}/>
    </button>
    <dialog ref={viewer} className="viewer" aria-label="查看大图" onCancel={e=>e.stopPropagation()} onClose={()=>setZoom(false)}
      onClick={e=>{if(e.target===viewer.current)viewer.current?.close()}}>
      <div className="section-top"><strong>应用截图</strong>{controls}
        <button className="icon-btn" aria-label="关闭大图" onClick={()=>viewer.current?.close()}><X/></button>
      </div>
      <div className="viewer-image" key={src}>
        <button aria-label={zoom?'适应窗口':'查看原图'} aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>
          <img src={src} referrerPolicy="no-referrer" alt={`应用截图 ${i+1}`}/>
        </button>
      </div>
    </dialog>
  </section>
}

type Props={items:Item[];toast:string;catalog:Catalog;item:Item;machine:Machine;actions:Actions;transfer?:Transfer;focusFile:boolean; installing:string; checking:boolean; managed:boolean; close:()=>void; downloads:()=>void; notice:(msg:string)=>void; onDownload:(t:Transfer)=>void; install:(item:Item)=>void}
function CopyMirror({url,notice}:{url:string;notice:Props['notice']}){
  const [manual,setManual]=useState(false)
  async function copy(){
    try{
      await navigator.clipboard.writeText(url)
      setManual(false)
      notice('已复制镜像链接。用其他工具下载后，请自行核对校验值。')
    }catch{
      setManual(true)
      notice('无法写入剪贴板，请手动复制镜像链接。')
    }
  }
  return <>
    <div className="inline"><span>第三方镜像 gh-proxy.com</span>
      <button className="link" onClick={copy}><Copy size={14}/>复制镜像链接</button>
    </div>
    {manual&&<input readOnly autoFocus aria-label="镜像链接" value={url} onFocus={e=>e.currentTarget.select()}/>}
  </>
}

function MirrorLinks({url,digest,notice}:{url:string;digest:string;notice:Props['notice']}){
  const [algorithm,hash]=digest.split(':')
  return <div className="mirror-links">
    <CopyMirror key={url} url={url} notice={notice}/>
    <details><summary>查看 {algorithm==='sha512'?'SHA-512':'SHA-256'} 校验值</summary><p>{hash}</p></details>
  </div>
}

export default function Details({items,toast,catalog,item:a,machine,actions,transfer,focusFile,installing,checking,managed,close,downloads,notice,onDownload,install}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [result,setResult]=useState<Release>()
  const [err,setErr]=useState(''),[again,retry]=useState(0),[file,setFile]=useState('')
  const [submitting,setSubmit]=useState<DownloadSource>(),[confirm,setConfirm]=useState(false)
  const id=a.fullName, liked=actions.saved.has(id), present=id in actions.installed
  const mac=machine.platform==='macos', source=manager[machine.platform]
  const pkg=present&&!managed?undefined:machine.packages[id], update=actions.updates.has(id)
  useEffect(()=>{setConfirm(false)},[present,checking,update,managed])
  const pending=transfer&&(active(transfer)||transfer.status==='paused')
  const chosen=result?.assets.find(asset=>asset.name===file)
  const info=chosen&&!result?.held?packageInfo(chosen.name):undefined
  const github=(releases:boolean)=>api.github(id,releases).catch(e=>notice(String(e)))
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useEffect(()=>{
    let disposed=false
    setErr('');setResult(undefined);setConfirm(false)
    api.release(id).then(r=>{if(!disposed){setResult(r);setFile(r.assets[0]?.name??'')}}).catch(e=>{if(!disposed)setErr(String(e))})
    return ()=>{disposed=true}
  },[id,again,catalog])
  useEffect(()=>{if(focusFile&&chosen)dialog.current?.querySelector<HTMLButtonElement>('.download-file')?.focus({preventScroll:true})},[focusFile,chosen])
  async function submit(source:DownloadSource){
    if(!chosen||submitting||pending||confirm||(source==='mirror'&&!chosen.mirror))return
    setSubmit(source)
    try{onDownload(await api.download(id,chosen.name,source));downloads()}catch(e){notice(String(e))}finally{setSubmit(undefined)}
  }
  return <dialog ref={dialog} className="detail" aria-label={a.title} onCancel={e=>{e.preventDefault();if(confirm)setConfirm(false);else close()}} onClick={e=>{if(e.target===dialog.current)close()}}>
    <div className="detail-inner">
      <div className="modal-top"><button className="icon-btn" aria-label="关闭详情" onClick={close}><X/></button></div>
      <div className="detail-columns"><div className="detail-sidebar">
      <div className="app-heading"><Icon item={a}/><div className="title-group"><h1>{a.title}</h1><button className="muted inline" onClick={()=>github(false)}>{id}<ArrowUpRight size={14}/></button></div><button className={'icon-btn heart'+(liked?' liked':'')} title={liked?'取消收藏':'收藏'} aria-label={liked?'取消收藏':'收藏'} aria-pressed={liked} onClick={()=>actions.save(a)}><Heart fill={liked?'currentColor':'none'}/></button></div>
      <div className="facts"><span><Star size={15}/>{a.stars.toLocaleString('en-US')}</span><span>{a.groups.map(g=>labels[g]).join(' · ')}</span><span>{a.license}</span><span>{result?.tag||a.version}</span></div>
      <p className="app-summary">{a.summary}</p>
      {present&&<p className="local-version">已安装 {actions.installed[id]||'版本未知'}{update?` · 目录版本 ${a.version}`:''}{update&&!managed?' · 请手动下载':''}</p>}
      <div className="package-panel">
        <div className="section-top"><strong>本机 · {platformLabel[machine.platform]} · {mac?(machine.arch==='ARM64'?'Apple Silicon':'Intel'):machine.arch}</strong>{!result?.held&&<button className="link" onClick={()=>github(true)}>全部发行版 <ExternalLink size={14}/></button>}</div>
        {err?<div className="inline status-row"><span>{err}</span><button className="secondary" onClick={()=>retry(again+1)}><RotateCw size={15}/>重试</button></div>:
          !result?<div className="inline status-row"><LoaderCircle className="spin" size={17}/>正在检查最新版本与可用安装包…</div>:
          result.held?<p className="alert"><ShieldAlert/>来源已暂停此项目的下载，请暂缓安装。</p>:<>
           {result.fallback&&<p className="hint">未取得最新的 Windows 包，提供 Scoop 目录版本 {result.tag}。</p>}
           {chosen&&<div className="file-choice">{result.assets.length>1?<select aria-label="选择发布文件" title={file} disabled={!!submitting||confirm} value={file} onChange={e=>setFile(e.target.value)}>{result.assets.map(a=><option key={a.name} value={a.name}>{a.name}</option>)}</select>:<span>{file}</span>}<span>{bytes(chosen.size)}</span></div>}
           {!chosen&&<p>未找到适合这台电脑的下载文件，可查看全部发行版。</p>}
           {confirm?<div className="confirmation"><p>将通过 {source} {present?'更新':'安装'} <strong>{pkg}</strong>。{mac?'以 Homebrew Cask 提供的版本为准，仅可升级由 Homebrew 管理的应用。':'以 WinGet 源提供的版本为准，可能需要 Windows 确认。'}</p><div className="inline"><button className="primary" disabled={checking||!!installing||!!pending||!pkg} onClick={()=>{setConfirm(false);install(a)}}>确认{present?'更新':'安装'}</button><button className="secondary" onClick={()=>setConfirm(false)}>取消</button></div></div>:<div className="inline actions">
            {pending?<button className="primary" onClick={downloads}>{transfer?.status==='paused'?'前往继续下载':'查看下载进度'} <ArrowUpRight size={16}/></button>:chosen&&<>
              <button className="primary download-file" disabled={!!submitting} onClick={()=>submit('github')}><ArrowDownToLine size={16}/>{submitting==='github'?'正在加入队列…':chosen.mirror?'GitHub 直连':'下载文件'}</button>
              {chosen.mirror&&<button className="secondary" disabled={!!submitting} onClick={()=>submit('mirror')}>{submitting==='mirror'?'正在加入队列…':'镜像下载'}</button>}
            </>}
            {pkg&&(!present||update)&&<button className="secondary" disabled={checking||!!installing||!!pending||!!submitting} onClick={()=>setConfirm(true)}><PackageCheck size={16}/>{installing===id?'正在处理…':`${source} ${present?'更新':'安装'}`}</button>}
           </div>}
           {!confirm&&chosen?.mirror&&chosen.digest&&<MirrorLinks url={chosen.mirror} digest={chosen.digest} notice={notice}/>}
           {chosen&&<p className="hint">{chosen.digest?'在 Jithub 内下载会自动校验文件。':'GitHub 未提供校验值，请核对来源。'}{result.status==='unlisted'?'GetFoss 未收录，请核对来源。':result.status==='unknown'?'暂时无法获取收录方的安全状态。':result.status==='unscanned'?'GetFoss 尚未扫描此项目。':''}</p>}
           </>}
      </div>
      <dl className="app-specs">
        <dt>系统要求</dt><dd>{requirements(id,machine.platform)??platformLabel[machine.platform]+' · 最低版本请查看项目说明'}</dd>
        {info&&<><dt>安装类型</dt><dd>{info.kind}{info.arch&&' · '+info.arch}</dd></>}
        <dt>目录来源</dt><dd>{a.manifest?'Scoop · '+a.manifest:'GetFoss'}</dd>
        {info&&<><dt>文件来源</dt><dd>GitHub Releases{result?.fallback?' · Scoop 目录版本':''}</dd></>}
      </dl>
      <AlternativeInfo item={a}/>
      <button className="link repository" onClick={()=>github(false)}>访问 GitHub 仓库 <ExternalLink size={14}/></button>
      </div>
      <Suspense fallback={<section className="project-info muted" role="status">正在加载项目介绍…</section>}>
        <ProjectInfo items={items} open={actions.open} platform={machine.platform} item={a} result={result} shots={Array.isArray(a.screenshots)&&<Screenshots urls={a.screenshots}/>}/>
      </Suspense>
      </div>
    </div>
    {toast&&<div className="toast" role="status">{toast}</div>}
  </dialog>
}
