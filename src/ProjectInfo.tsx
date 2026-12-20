import {memo,useState,useEffect,useMemo,useRef} from 'react'
import Markdown,{type Components} from 'react-markdown'
import gfm from 'remark-gfm'
import {ChevronDown,ChevronRight,Languages,LoaderCircle,RotateCw} from 'lucide-react'
import {readme,translateNotes,translateReadme} from './bridge'
import type {Item,Platform,Readme,Release} from './model'
import {documentImage,guides} from './guide'
import {projectMarkdown,type MapText} from './markdown'
import {pendingBatches,translatedText,translationPlan,tutorial} from './translation'
import {highlights,similar} from './product'
import {Icon} from './ui'

const Text = memo(function Text({text,repo,path,mapText}:{text:string;repo:string;path:string;mapText?:MapText}){
  // Keep images and scrollable tables mounted as each translated batch arrives.
  const components=useMemo<Components>(()=>({
    // The repository and releases have dedicated, trusted links outside the document.
    a:({children})=><>{children}</>,
    img:({src,alt})=>{
      const url=typeof src==='string'?documentImage(src,repo,path):''
      return url?<img loading="lazy" src={url} alt={alt??''} referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/>:null
    },
    table:({children})=><div className="table-scroll"><table>{children}</table></div>,
    h1:({children})=><h3>{children}</h3>,h2:({children})=><h3>{children}</h3>,
    input:({checked})=><span>{checked?'☑':'☐'} </span>,
  }),[repo,path])
  return <div className="prose"><Markdown skipHtml remarkPlugins={[gfm,[projectMarkdown,{mapText}]]} components={components}>{text}</Markdown></div>
})

function DocumentView({repo,doc,visible,notes}:{repo:string;doc:Readme;visible:boolean;notes?:string}){
  const [expand,setExpand]=useState(false)
  const [translations,setTranslations]=useState(doc.translations)
  const [translated,setTranslated]=useState(Object.keys(doc.translations).length>0),[busy,setBusy]=useState(false)
  const [translationError,setTranslationError]=useState('')
  const active=useRef<AbortController|null>(null)
  useEffect(()=>{
    if(!visible)pause()
    return ()=>{active.current?.abort();active.current=null}
  },[visible])
  const plan=useMemo(()=>translationPlan(doc.text,doc.path,repo),[repo,doc.text,doc.path])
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
        const result=await (notes?translateNotes:translateReadme)(repo,doc.revision,batch)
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
  const long=!notes&&(doc.text.length>1300||doc.text.split('\n').length>22)
  return <>
    <div className="doc-source inline">
      <span>{notes??<>GitHub · {doc.path}{plan.chinese?' · 作者中文版':''}{doc.stale?' · 离线缓存':''}</>}</span>
      {total>0&&<div className="doc-translation">
        {busy?<><span className="inline" role="status"><LoaderCircle className="spin" size={14}/>正在翻译 {Math.floor(done/total*100)}%</span>
          <button className="link" onClick={pause}>暂停</button></>:
          done<total?<button className="link" onClick={translate} title={`仅将待翻译的${notes?'更新日志':' README '}正文发送至哔哩哔哩，译文保存在本机`}>
            <Languages size={16}/>{translationError?'重试翻译':done?`继续翻译（${Math.floor(done/total*100)}%）`:'翻译成中文'}
          </button>:null}
        {!busy&&(done<total||translated)&&<span title="Index-Translate-35B-A3B">{done===total?'哔哩哔哩机器翻译':'由哔哩哔哩提供'}</span>}
        {done>0&&<button className="link" onClick={()=>setTranslated(!translated)}>{translated?'查看原文':'查看译文'}</button>}
        {translationError&&<span className="error" role="alert">{translationError}</span>}
      </div>}
    </div>
    <div className={long&&!expand?'doc-preview':''}><Text text={doc.text} repo={repo} path={doc.path} mapText={mapText}/></div>
    {long&&<button className="link expand-doc" aria-expanded={expand} onClick={e=>{if(expand)e.currentTarget.closest('section')?.scrollIntoView();setExpand(!expand)}}>{expand?'收起说明':'展开项目说明'}<ChevronDown size={15}/></button>}
    {doc.truncated&&expand&&<p className="hint">说明较长，仅显示前 64,000 个字符。完整内容可在仓库阅读。</p>}
  </>
}

export default function ProjectInfo({item,items,open,result,shots,platform}:{items:Item[];open:(a:Item)=>void;platform:Platform;item:Item;result?:Release;shots?:React.ReactNode}){
  const repo=item.fullName
  const guide=platform==='macos' && (repo==='clash-verge-rev/clash-verge-rev'||repo==='Genymobile/scrcpy') ? guides[repo]?.slice(0,1) : guides[repo]
  const [doc,setDoc]=useState<Readme>(),[error,setError]=useState('')
  const [attempt,setAttempt]=useState(0)
  const [tab,setTab]=useState<'intro'|'guide'|'notes'>('intro')
  useEffect(()=>{
    let live=true
    setError('')
    setDoc(undefined)
    readme(repo).then(doc=>{if(live)setDoc(doc)}).catch(e=>{if(live)setError(String(e))})
    return ()=>{live=false}
  },[repo,attempt])
  const features=highlights(item)
  const related=useMemo(()=>similar(item,items),[item,items])
  const usage=useMemo(()=>doc?tutorial(doc.text):'',[doc])
  const notes=result?.notes&&!result.held?result:undefined
  const intro=tab==='intro'||(tab==='notes'&&!notes)||(tab==='guide'&&!guide&&!usage)
  function selectTab(button:HTMLButtonElement,next:typeof tab){
    button.closest('section')?.scrollTo({top:0})
    setTab(next)
  }
  return <section className="project-info">
    <div className="tabs doc-switch">
      <button aria-pressed={intro} onClick={e=>selectTab(e.currentTarget,'intro')}>项目介绍</button>
      {(guide||usage)&&<button aria-pressed={tab==='guide'} onClick={e=>selectTab(e.currentTarget,'guide')}>使用教程</button>}
      {notes&&<button aria-pressed={tab==='notes'} onClick={e=>selectTab(e.currentTarget,'notes')}>更新日志</button>}
    </div>
    {intro&&<>
      {features.length>0?<div className="highlights"><h2>功能亮点</h2>{features.map(f=><span key={f}>{f}</span>)}</div>:
        item.summary!==item.description&&<p className="guide">{item.description}</p>}
      {shots}
      {related.length>0&&<section className="similar"><h2>相似软件</h2>
        {related.map(app=><button key={app.fullName} onClick={()=>open(app)}>
          <Icon item={app}/><span><strong>{app.title}</strong><small>{app.summary}</small></span><ChevronRight size={16}/>
        </button>)}
      </section>}
      {error?<div className="status-row inline"><span>{error}</span><button className="secondary" onClick={()=>setAttempt(n=>n+1)}><RotateCw size={14}/>重试</button></div>:
        !doc&&<div className="status-row inline"><LoaderCircle className="spin" size={15}/>正在读取项目说明…</div>}
    </>}
    {doc&&<DocumentView key={doc.revision} repo={repo} doc={doc} visible={intro}/>}
    {tab==='guide'&&<>
      {guide&&<><div className="doc-source">Jithub · 快速上手</div>{guide.map(p=><p key={p} className="guide">{p}</p>)}</>}
      {usage&&doc&&<><div className="doc-source">GitHub · {doc.path} 使用节选</div><Text text={usage} path={doc.path} repo={repo}/></>}
    </>}
    {notes&&<DocumentView key={notes.notesRevision} repo={repo} visible={tab==='notes'}
      notes={['GitHub Releases',notes.tag,notes.published.slice(0,10)].filter(Boolean).join(' · ')}
      doc={{text:notes.notes,path:'CHANGELOG.md',revision:notes.notesRevision,translations:notes.notesTranslations,stale:false,truncated:false}}/>}
  </section>
}
