import {memo,useState,useEffect,useMemo,useRef} from 'react'
import Markdown,{type Components} from 'react-markdown'
import gfm from 'remark-gfm'
import {ChevronDown,Languages,LoaderCircle,RotateCw} from 'lucide-react'
import {readme,translateReadme} from './bridge'
import type {Item,Platform,Readme,Release} from './model'
import {documentImage,guides} from './guide'
import {projectMarkdown,type MapText} from './markdown'
import {pendingBatches,translatedText,translationPlan} from './translation'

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

export default function ProjectInfo({item,result,shots,platform}:{platform:Platform;item:Item;result?:Release;shots?:React.ReactNode}){
  const repo=item.fullName
  const guide=platform==='macos' && (repo==='clash-verge-rev/clash-verge-rev'||repo==='Genymobile/scrcpy') ? guides[repo]?.slice(0,1) : guides[repo]
  const [doc,setDoc]=useState<Readme>(),[error,setError]=useState('')
  const [attempt,setAttempt]=useState(0),[expand,setExpand]=useState(false)
  const [notes,setNotes]=useState(false)
  const [translated,setTranslated]=useState(false),[busy,setBusy]=useState(false)
  const [translationError,setTranslationError]=useState('')
  const active=useRef<AbortController|null>(null)
  useEffect(()=>{
    let live=true
    setError('')
    setDoc(undefined)
    setTranslated(false)
    setTranslationError('')
    setBusy(false)
    readme(repo).then(doc=>{
      if(!live)return
      setDoc(doc)
      setTranslated(Object.keys(doc.translations).length>0)
    }).catch(e=>{if(live)setError(String(e))})
    return ()=>{live=false;active.current?.abort();active.current=null}
  },[repo,attempt])
  const plan=useMemo(()=>doc&&translationPlan(doc.text,doc.path,repo),[repo,doc?.text,doc?.path])
  const total=plan?.ranges.length??0
  const batches=useMemo(()=>plan&&doc?pendingBatches(plan.ranges,doc.translations):[],[plan,doc])
  const done=total-batches.reduce((sum,batch)=>sum+batch.length,0)
  const mapText=useMemo(()=>translated&&done&&plan&&doc?translatedText(plan,doc.translations):undefined,[translated,done,plan,doc])
  function pause(){
    active.current?.abort()
    active.current=null
    setBusy(false)
  }
  async function translate(){
    if(!doc||active.current||!batches.length)return
    const job=active.current=new AbortController()
    setBusy(true)
    setTranslationError('')
    setTranslated(true)
    try{
      for(const batch of batches){
        const result=await translateReadme(repo,doc.revision,batch)
        if(job.signal.aborted)return
        setDoc(prev=>prev?.revision===doc.revision?{...prev,translations:{...prev.translations,...result}}:prev)
      }
    }catch(e){
      if(!job.signal.aborted)setTranslationError(String(e))
    }finally{
      if(!job.signal.aborted)pause()
    }
  }
  const showNotes=!!result?.notes&&notes
  const long=doc&&(doc.text.length>1300||doc.text.split('\n').length>22)
  function selectTab(button:HTMLButtonElement, next:boolean) {
    if (showNotes===next) return
    button.closest('section')?.scrollTo({top:0})
    if(next)pause()
    setNotes(next)
  }
  return <section className="project-info">
    <div className="tabs doc-switch">
      <button aria-pressed={!showNotes} onClick={e=>selectTab(e.currentTarget,false)}>项目介绍</button>
      {!!result?.notes&&<button aria-pressed={showNotes} onClick={e=>selectTab(e.currentTarget,true)}>更新日志</button>}
    </div>
    {showNotes?<><div className="doc-source">{result.tag} · {result.published.slice(0,10)}</div><Text repo={repo} text={result.notes} path="README.md"/></>:<>
      {guide?.map(p=><p key={p} className="guide">{p}</p>)}
      {!guide&&item.summary!==item.description&&<p className="guide">{item.description}</p>}
      {shots}
      <div className="doc-source inline">
        <span>GitHub · {doc?.path??'README'}{plan?.chinese?' · 作者中文版':''}{doc?.stale?' · 离线缓存':''}</span>
        {total>0&&<div className="doc-translation">
          {busy?<><span className="inline" role="status"><LoaderCircle className="spin" size={14}/>正在翻译 {Math.floor(done/total*100)}%</span>
            <button className="link" onClick={pause}>暂停</button></>:
            done<total?<button className="link" onClick={translate} title="仅将待翻译的 README 正文发送至哔哩哔哩，译文保存在本机">
              <Languages size={16}/>{translationError?'重试翻译':done?`继续翻译（${Math.floor(done/total*100)}%）`:'翻译成中文'}
            </button>:null}
          {!busy&&(done<total||translated)&&<span title="Index-Translate-35B-A3B">{done===total?'哔哩哔哩机器翻译':'由哔哩哔哩提供'}</span>}
          {done>0&&<button className="link" onClick={()=>setTranslated(!translated)}>{translated?'查看原文':'查看译文'}</button>}
          {translationError&&<span className="error" role="alert">{translationError}</span>}
        </div>}
      </div>
      {error?<div className="status-row inline"><span>{error}</span><button className="secondary" onClick={()=>setAttempt(n=>n+1)}><RotateCw size={14}/>重试</button></div>:
        !doc?<div className="status-row inline"><LoaderCircle className="spin" size={15}/>正在读取项目说明…</div>:<>
          <div className={long&&!expand?'doc-preview':''}><Text text={doc.text} repo={repo} path={doc.path} mapText={mapText}/></div>
          {long&&<button className="link expand-doc" aria-expanded={expand} onClick={e=>{if(expand)e.currentTarget.closest('section')?.scrollIntoView();setExpand(!expand)}}>{expand?'收起说明':'展开项目说明'}<ChevronDown size={15}/></button>}
          {doc.truncated&&expand&&<p className="hint">说明较长，仅显示前 64,000 个字符。完整内容可在仓库阅读。</p>}
        </>}
    </>}
  </section>
}
