import {lazy,Suspense,useState,useEffect,useRef} from 'react'
import {ArrowDownToLine, ArrowUpRight, Copy, ExternalLink, Heart, LoaderCircle, PackageCheck, RotateCw, ShieldAlert, Star, X} from 'lucide-react'
import * as api from './bridge.ts'
import {active,bytes,labels,manager,platformLabel,type Catalog,type DownloadSource,type Item,type Machine,type Transfer,type Release} from './model.ts'
import {MonthlyReader} from './Monthly'
import type {Issue,MonthlyInfo} from './model'
import {Icon,type Actions} from './ui.tsx'
import {AlternativeInfo} from './AlternativePage'
import {packageInfo,requirements} from './product'

const ProjectInfo = lazy(() => import('./ProjectInfo.tsx'))

type Props={issue?:Issue;items:Item[];toast:string;catalog:Catalog;item:Item;machine:Machine;actions:Actions;transfer?:Transfer;focusFile:boolean; installing:string; checking:boolean; managed:boolean; close:()=>void; downloads:()=>void; notice:(msg:string)=>void; onDownload:(t:Transfer)=>void; install:(item:Item)=>void}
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

export default function Details({issue,items,toast,catalog,item:a,machine,actions,transfer,focusFile,installing,checking,managed,close,downloads,notice,onDownload,install}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [metadata,setMetadata]=useState<MonthlyInfo>()
  const [article,showArticle]=useState(false)
  const [result,setResult]=useState<Release>()
  const [err,setErr]=useState(''),[again,retry]=useState(0),[file,setFile]=useState('')
  const [submitting,setSubmit]=useState<DownloadSource>(),[confirm,setConfirm]=useState(false)
  const id=a.fullName, liked=actions.saved.has(id), present=id in actions.installed
  const mac=machine.platform==='macos', source=manager[machine.platform]
  const update=actions.updates.has(id)
  useEffect(()=>{setConfirm(false)},[present,checking,update,managed])
  const pending=transfer&&(active(transfer)||transfer.status==='paused')
  const chosen=result?.assets.find(asset=>asset.name===file)
  const pkg=(present&&!managed)||(a.projectIssue&&(!chosen||result?.held))?undefined:machine.packages[id]
  const stars=a.projectIssue?metadata?.stars:a.stars, license=a.projectIssue?metadata?.license:a.license
  const profile=a.projectIssue?{...a,issue:a.projectIssue,topics:metadata?.topics??[]}:a
  const info=chosen&&!result?.held?packageInfo(chosen.name):undefined
  const github=(releases:boolean)=>api.github(id,releases).catch(e=>notice(String(e)))
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useEffect(()=>{
    if(!a.projectIssue)return
    let active=true
    api.monthlyInfo(a.projectIssue,id).then(data=>{if(active)setMetadata(data)}).catch(()=>{})
    return ()=>{active=false}
  },[id,a.projectIssue])
  useEffect(()=>{
    let disposed=false
    setErr('');setResult(undefined);setConfirm(false)
    if(a.access)return
    api.release(id).then(r=>{if(!disposed){setResult(r);setFile(r.assets[0]?.name??'')}}).catch(e=>{if(!disposed)setErr(String(e))})
    return ()=>{disposed=true}
  },[id,again,catalog,a.access])
  useEffect(()=>{if(focusFile&&chosen)dialog.current?.querySelector<HTMLButtonElement>('.download-file')?.focus({preventScroll:true})},[focusFile,chosen])
  async function submit(source:DownloadSource){
    if(!chosen||result?.held||submitting||pending||confirm||(source==='mirror'&&!chosen.mirror))return
    setSubmit(source)
    try{onDownload(await api.download(id,chosen.name,source));downloads()}catch(e){notice(String(e))}finally{setSubmit(undefined)}
  }
  return <dialog ref={dialog} className="detail" aria-label={a.title} onCancel={e=>{if(e.target!==dialog.current)return;e.preventDefault();if(confirm)setConfirm(false);else close()}} onClick={e=>{if(e.target===dialog.current)close()}}>
    <div className="detail-inner">
      <div className="modal-top"><button className="icon-btn" aria-label="关闭详情" onClick={close}><X/></button></div>
      <div className="detail-columns"><div className="detail-sidebar">
      <div className="app-heading"><Icon item={a}/><div className="title-group"><h1>{a.title}</h1><button className="muted inline" onClick={()=>github(false)}>{id}<ArrowUpRight size={14}/></button></div><button className={'icon-btn heart'+(liked?' liked':'')} title={liked?'取消收藏':'收藏'} aria-label={liked?'取消收藏':'收藏'} aria-pressed={liked} onClick={()=>actions.save(a)}><Heart fill={liked?'currentColor':'none'}/></button></div>
      <div className="facts">{stars!=null&&<span><Star size={15}/>{stars.toLocaleString('en-US')}</span>}<span>{a.groups.map(g=>labels[g]).join(' · ')}</span>{license&&<span>{license}</span>}{(result?.tag||a.version)&&<span>{result?.tag||a.version}</span>}</div>
      <p className="app-summary">{a.summary}</p>
      {present&&<p className="local-version">已安装 {actions.installed[id]||'版本未知'}{update&&a.version?` · 目录版本 ${a.version}`:''}{update&&!managed?' · 请手动下载':''}</p>}
      {a.access?<div className="package-panel">
        <strong>{a.access}</strong>
        <p>请查看项目介绍或前往 GitHub 了解使用方式。Jithub 不提供此项目的桌面安装包。</p>
      </div>:<div className="package-panel">
        <div className="section-top"><strong>本机 · {platformLabel[machine.platform]} · {mac?(machine.arch==='ARM64'?'Apple Silicon':'Intel'):machine.arch}</strong>{!result?.held&&<button className="link" onClick={()=>github(true)}>全部发行版 <ExternalLink size={14}/></button>}</div>
        {err?<div className="inline status-row"><span>{err}</span><button className="secondary" onClick={()=>retry(again+1)}><RotateCw size={15}/>重试</button></div>:
          !result?<div className="inline status-row"><LoaderCircle className="spin" size={17}/>正在检查最新版本与可用安装包…</div>:
          result.held?<p className="alert"><ShieldAlert/>来源已暂停此项目的下载，请暂缓安装。</p>:<>
           {result.fallback&&<p className="hint">未取得最新安装包，提供{a.practical?'实用软件':' Scoop '}目录版本 {result.tag}。</p>}
           {chosen&&<div className="file-choice">{result.assets.length>1?<select aria-label="选择发布文件" title={file} disabled={!!submitting||confirm} value={file} onChange={e=>setFile(e.target.value)}>{result.assets.map(a=><option key={a.name} value={a.name}>{a.name}</option>)}</select>:<span>{file}</span>}<span>{bytes(chosen.size)}</span></div>}
           {!chosen&&<p>未找到适合这台电脑的下载文件，可查看全部发行版。</p>}
           {confirm&&pkg?<div className="confirmation"><p>将通过 {source} {present?'更新':'安装'} <strong>{pkg}</strong>。{mac?'以 Homebrew Cask 提供的版本为准，仅可升级由 Homebrew 管理的应用。':'以 WinGet 源提供的版本为准，可能需要 Windows 确认。'}</p><div className="inline"><button className="primary" disabled={checking||!!installing||!!pending||!pkg} onClick={()=>{setConfirm(false);install(a)}}>确认{present?'更新':'安装'}</button><button className="secondary" onClick={()=>setConfirm(false)}>取消</button></div></div>:<div className="inline actions">
            {pending?<button className="primary" onClick={downloads}>{transfer?.status==='paused'?'前往继续下载':'查看下载进度'} <ArrowUpRight size={16}/></button>:chosen&&<>
              <button className="primary download-file" disabled={!!submitting} onClick={()=>submit('github')}><ArrowDownToLine size={16}/>{submitting==='github'?'正在加入队列…':chosen.mirror?'GitHub 直连':'下载文件'}</button>
              {chosen.mirror&&<button className="secondary" disabled={!!submitting} onClick={()=>submit('mirror')}>{submitting==='mirror'?'正在加入队列…':'镜像下载'}</button>}
            </>}
            {pkg&&(!present||update)&&<button className="secondary" disabled={checking||!!installing||!!pending||!!submitting} onClick={()=>setConfirm(true)}><PackageCheck size={16}/>{installing===id?'正在处理…':`${source} ${present?'更新':'安装'}`}</button>}
           </div>}
           {!confirm&&chosen?.mirror&&chosen.digest&&<MirrorLinks url={chosen.mirror} digest={chosen.digest} notice={notice}/>}
           {chosen&&<p className="hint">{chosen.digest?'在 Jithub 内下载会自动校验文件。':'GitHub 未提供校验值，请核对来源。'}{result.status==='unlisted'?'GetFoss 未收录，请核对来源。':result.status==='unknown'?'暂时无法获取收录方的安全状态。':result.status==='unscanned'?'GetFoss 尚未扫描此项目。':''}</p>}
           </>}
      </div>}
      <dl className="app-specs">
        {!a.access&&(!a.projectIssue||chosen)&&<><dt>系统要求</dt><dd>{requirements(id,machine.platform)??platformLabel[machine.platform]+' · 最低版本请查看项目说明'}</dd></>}
        {info&&<><dt>安装类型</dt><dd>{info.kind}{info.arch&&' · '+info.arch}</dd></>}
        <dt>目录来源</dt><dd>{a.projectIssue?<>HelloGitHub 第 {a.projectIssue} 期<br/>
          {issue&&<button className="link" onClick={()=>showArticle(true)}>阅读本期原文</button>}
        </>:a.practical?'实用软件 · '+a.practical:a.community?'社区推荐 · '+a.community:a.github?'GitHub 高星':a.manifest?'Scoop · '+a.manifest:'GetFoss'}</dd>
        {info&&<><dt>文件来源</dt><dd>GitHub Releases{result?.fallback?' · 目录版本':''}</dd></>}
      </dl>
      {a.projectIssue&&<p className="hint">月刊摘录按 CC BY-NC-ND 4.0 授权。</p>}
      <AlternativeInfo item={a}/>
      <button className="link repository" onClick={()=>github(false)}>访问 GitHub 仓库 <ExternalLink size={14}/></button>
      </div>
      <Suspense fallback={<section className="project-info muted" role="status">正在加载项目介绍…</section>}>
        <ProjectInfo items={items} open={actions.open} platform={machine.platform} item={profile} result={result}/>
      </Suspense>
      </div>
    </div>
    {article&&issue&&<MonthlyReader issue={issue} close={()=>showArticle(false)}/>}
    {toast&&<div className="toast" role="status">{toast}</div>}
  </dialog>
}
