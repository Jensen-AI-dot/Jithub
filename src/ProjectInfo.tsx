import {memo,useState,useEffect,useMemo,useRef} from 'react'
import {createPortal} from 'react-dom'
import Markdown,{type Components} from 'react-markdown'
import gfm from 'remark-gfm'
import {ChevronDown,ChevronLeft,ChevronRight,Languages,LoaderCircle,RotateCw,X} from 'lucide-react'
import {monthlyDocument,readme,translateNotes,translateReadme} from './bridge'
import type {Item,MonthlyItem,Platform,Readme,Release} from './model'
import {documentImage,guides} from './guide'
import {projectMarkdown,type MapText} from './markdown'
import {pendingBatches,projectImages,translatedText,translationPlan,tutorialPlan,tutorialSection} from './translation'
import {highlights,similar,screenshots} from './product'
import {translatedNotes} from './assistant'
import {Brief} from './Assistant.tsx'
import {useAssistant} from './AssistantSettings'
import {Icon} from './ui'

export const Text = memo(function Text({text,repo,path,mapText,gallery}:{text:string;repo:string;path:string;mapText?:MapText;gallery?:string[]}){
  // Keep images and scrollable tables mounted as each translated batch arrives.
  const components=useMemo<Components>(()=>({
    // The repository and releases have dedicated, trusted links outside the document.
    a:({children})=><>{children}</>,
    img:({src,alt})=>{
      const url=typeof src==='string'?documentImage(src,repo,path):''
      return url&&!gallery?.includes(url)?<img loading="lazy" src={url} alt={alt??''} referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/>:null
    },
    table:({children})=><div className="table-scroll"><table>{children}</table></div>,
    h1:({children})=><h3>{children}</h3>,h2:({children})=><h3>{children}</h3>,
    input:({checked})=><span>{checked?'☑':'☐'} </span>,
  }),[repo,path,gallery])
  return <div className="prose"><Markdown skipHtml remarkPlugins={[gfm,[projectMarkdown,{mapText}]]} components={components}>{text}</Markdown></div>
})

export function DocumentView({repo,doc,visible,toolbar,notes,brief,gallery,usage}:{repo:string;doc:Readme & {translationKey?:string};visible:boolean;toolbar:HTMLDivElement|null;notes?:string;brief?:(text?:string)=>React.ReactNode;gallery?:string[];usage?:ReturnType<typeof tutorialSection>}){
  const [expand,setExpand]=useState(!!gallery||!!doc.translationKey)
  const [translations,setTranslations]=useState(doc.translations)
  const [translated,setTranslated]=useState(Object.keys(doc.translations).length>0),[busy,setBusy]=useState(false)
  const [translationError,setTranslationError]=useState('')
  const active=useRef<AbortController|null>(null)
  useEffect(()=>{
    pause()
    setTranslationError('')
    return ()=>{active.current?.abort();active.current=null}
  },[visible,usage])
  const full=useMemo(()=>translationPlan(doc.text,doc.path,repo),[repo,doc.text,doc.path])
  const plan=useMemo(()=>usage?tutorialPlan(full,usage):full,[full,usage])
  const total=plan.ranges.length
  const batches=useMemo(()=>pendingBatches(plan.ranges,translations),[plan,translations])
  const done=total-batches.reduce((sum,batch)=>sum+batch.length,0)
  const mapText=useMemo(()=>translated&&done?translatedText(plan,translations):undefined,[translated,done,plan,translations])
  function pause(){
    active.current?.abort()
    active.current=null
    setBusy(false)
  }
  async function translate(){
    if(active.current||!batches.length)return
    const job=active.current=new AbortController()
    setBusy(true)
    setTranslationError('')
    setTranslated(true)
    try{
      for(const batch of batches){
        const request=notes&&!doc.translationKey?translateNotes:translateReadme
        const result=await request(doc.translationKey??repo,doc.revision,batch)
        if(job.signal.aborted)return
        setTranslations(prev=>({...prev,...result}))
      }
    }catch(e){
      if(!job.signal.aborted)setTranslationError(String(e))
    }finally{
      if(!job.signal.aborted)pause()
    }
  }
  if(!visible)return null
  const long=!notes&&!usage&&(doc.text.length>1300||doc.text.split('\n').length>22)
  const progress=total?Math.floor(done/total*100):0
  return <>
    {total>0&&toolbar&&createPortal(<>
      {busy?<button className="translate-button" onClick={pause} aria-label="暂停">
        <LoaderCircle className="spin" size={17}/>暂停<span role="status" aria-label="正在翻译">{progress}%</span>
      </button>:done<total&&<button className="translate-button" onClick={translate}
        title={`仅将待翻译的${notes?'更新日志':usage?'教程节选':' README '}正文发送至哔哩哔哩，译文保存在本机`}>
        <Languages size={19}/>{translationError?'重试翻译':done?`继续翻译（${progress}%）`:'翻译成中文'}
      </button>}
      {done>0&&<button className={done===total&&!busy?'translate-button translated':'link'} onClick={()=>setTranslated(!translated)}>
        {done===total&&!busy&&<Languages size={19}/>}{translated?'查看原文':'查看译文'}
      </button>}
    </>,toolbar)}
    {brief?.(translated?translatedNotes(doc.text,plan,translations):undefined)}
    <div className="doc-source inline">
      <span>{notes??<>GitHub · {doc.path}{usage?' 使用节选':''}{plan.chinese?' · 作者中文版':''}{doc.stale?' · 离线缓存':''}</>}</span>
      {total>0&&<div className="doc-translation">
        <span title="Index-Translate-35B-A3B">{done===total&&translated?'哔哩哔哩机器翻译':'由哔哩哔哩提供'}</span>
        {translationError&&<span className="error" role="alert">{translationError}</span>}
      </div>}
    </div>
    <div className={long&&!expand?'doc-preview':''}><Text text={usage?.text??doc.text} repo={repo} path={doc.path} mapText={mapText} gallery={usage?undefined:gallery}/></div>
    {long&&<button className="link expand-doc" aria-expanded={expand} onClick={e=>{if(expand)e.currentTarget.closest('section')?.scrollIntoView();setExpand(!expand)}}>{expand?'收起说明':'展开项目说明'}<ChevronDown size={15}/></button>}
    {doc.truncated&&!usage&&expand&&<p className="hint">说明较长，仅显示前 64,000 个字符。完整内容可在仓库阅读。</p>}
  </>
}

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

export default function ProjectInfo({item,items,open,result,platform}:{items:Item[];open:(a:Item)=>void;platform?:Platform;item:Item|MonthlyItem;result?:Release}){
  const {disabled}=useAssistant()
  const repo=item.fullName
  const issue='issue' in item?item.issue:undefined
  const monthlyOnly=issue&&!('projectIssue' in item)
  const info='issue' in item?item.info:undefined
  const guide=platform==='macos' && (repo==='clash-verge-rev/clash-verge-rev'||repo==='Genymobile/scrcpy') ? guides[repo]?.slice(0,1) : guides[repo]
  const [doc,setDoc]=useState<Readme>(),[error,setError]=useState('')
  const [attempt,setAttempt]=useState(0)
  const [tab,setTab]=useState<'intro'|'guide'|'notes'|'brief'>('intro')
  const [toolbar,setToolbar]=useState<HTMLDivElement|null>(null)
  useEffect(()=>{
    let live=true
    setError('')
    setDoc(undefined)
    const request=issue?monthlyDocument(issue,repo):readme(repo)
    request.then(doc=>{if(live)setDoc(doc)}).catch(e=>{if(live)setError(issue?'暂时无法读取项目说明，已显示本地摘录。':String(e))})
    return ()=>{live=false}
  },[repo,issue,attempt])
  const features=highlights(item)
  const related=useMemo(()=>similar(item,items),[item,items])
  const usage=useMemo(()=>doc?tutorialSection(doc.text):undefined,[doc])
  const gallery=useMemo(()=>issue&&doc?projectImages(doc.text,repo,doc.path):undefined,[issue,doc,repo])
  const shots='issue' in item?gallery:item.screenshots
  const notes=result?.notes&&!result.held?result:undefined
  const hasNotes=notes||info?.notes.trim()
  const intro=tab==='intro'||(tab==='notes'&&!hasNotes)||(tab==='guide'&&!guide&&!usage)
  function selectTab(button:HTMLButtonElement,next:typeof tab){
    button.closest('section')?.scrollTo({top:0})
    setTab(next)
  }
  return <section className="project-info">
    <div className="doc-toolbar">
      <div className="tabs doc-switch">
        <button aria-pressed={intro} onClick={e=>selectTab(e.currentTarget,'intro')}>项目介绍</button>
        {(guide||usage)&&<button aria-pressed={tab==='guide'} onClick={e=>selectTab(e.currentTarget,'guide')}>使用教程</button>}
        {hasNotes&&<button aria-pressed={tab==='notes'} onClick={e=>selectTab(e.currentTarget,'notes')}>更新日志</button>}
        {!disabled&&<button aria-pressed={tab==='brief'} onClick={e=>selectTab(e.currentTarget,'brief')}>AI 解读</button>}
      </div>
      <div className="doc-action" ref={setToolbar}/>
    </div>
    {tab==='brief'&&<Brief item={item} doc={doc}/>}
    {intro&&<>
      {features.length>0?<div className="highlights"><h2>功能亮点</h2>{features.map(f=><span key={f}>{f}</span>)}</div>:
        item.summary!==item.description&&<p className="guide">{item.description}</p>}
      {Array.isArray(shots)&&<Screenshots urls={shots}/>}
      {related.length>0&&<section className="similar"><h2>相似软件</h2>
        {related.map(app=><button key={app.fullName} onClick={()=>open(app)}>
          <Icon item={app}/><span><strong>{app.title}</strong><small>{app.summary}</small></span><ChevronRight size={16}/>
        </button>)}
      </section>}
      {error?<div className="status-row inline"><span>{error}</span><button className="secondary" onClick={()=>setAttempt(n=>n+1)}><RotateCw size={14}/>重试</button></div>:
        !doc&&<div className="status-row inline"><LoaderCircle className="spin" size={15}/>正在读取项目说明…</div>}
    </>}
    {tab==='guide'&&guide&&<><div className="doc-source">Jithub · 快速上手</div>{guide.map(p=><p key={p} className="guide">{p}</p>)}</>}
    {doc&&monthlyOnly&&intro&&<>
      <div className="doc-source">GitHub · {doc.path}{doc.stale&&' · 离线缓存'}{doc.truncated&&' · 仅显示部分内容'}</div>
      <Text text={doc.text} repo={repo} path={doc.path} gallery={gallery}/>
    </>}
    {doc&&monthlyOnly&&tab==='guide'&&usage&&<><div className="doc-source">GitHub · {doc.path} 使用节选</div><Text text={usage.text} path={doc.path} repo={repo}/></>}
    {doc&&!monthlyOnly&&<DocumentView key={doc.revision} repo={repo} doc={doc} gallery={gallery} toolbar={toolbar}
      visible={intro||(tab==='guide'&&!!usage)} usage={tab==='guide'?usage:undefined}/>}
    {tab==='notes'&&info?.notes.trim()&&<>
      <div className="doc-source">{['GitHub Releases',info.tag,info.published.slice(0,10)].filter(Boolean).join(' · ')}</div>
      <Text text={info.notes} repo={repo} path="CHANGELOG.md"/>
    </>}
    {notes&&<DocumentView key={notes.notesRevision} repo={repo} toolbar={toolbar} visible={tab==='notes'}
      brief={disabled?undefined:text=><Brief item={item} release={notes} translated={text}/>}
      notes={['GitHub Releases',notes.tag,notes.published.slice(0,10)].filter(Boolean).join(' · ')}
      doc={{text:notes.notes,path:'CHANGELOG.md',revision:notes.notesRevision,translations:notes.notesTranslations,stale:false,truncated:false}}/>}
  </section>
}
