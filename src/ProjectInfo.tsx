import {memo,useState,useEffect} from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import {ChevronDown,LoaderCircle,RotateCw} from 'lucide-react'
import {readme} from './bridge'
import type {Item,Readme,Release} from './model'
import {documentImage,guides} from './guide'

const Text = memo(function Text({text,repo,path}:{text:string;repo:string;path:string}){
  return <div className="prose"><Markdown skipHtml remarkPlugins={[gfm]} components={{
    // The repository and releases have dedicated, trusted links outside the document.
    a:({children})=><>{children}</>,
    img:({src,alt})=>{
      const url=typeof src==='string'?documentImage(src,repo,path):''
      return url?<img loading="lazy" src={url} alt={alt??''} referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/>:null
    },
    table:({children})=><div className="table-scroll"><table>{children}</table></div>,
    h1:({children})=><h3>{children}</h3>,h2:({children})=><h3>{children}</h3>,
    input:({checked})=><span>{checked?'☑':'☐'} </span>,
  }}>{text.replace(/<br\s*\/?>/gi,'  \n')}</Markdown></div>
})

export default function ProjectInfo({item,result,shots}:{item:Item;result?:Release;shots?:React.ReactNode}){
  const repo=item.fullName,guide=guides[repo]
  const [doc,setDoc]=useState<Readme>(),[error,setError]=useState('')
  const [attempt,setAttempt]=useState(0),[expand,setExpand]=useState(false)
  const [notes,setNotes]=useState(false)
  useEffect(()=>{
    let live=true
    setError('')
    readme(repo).then(doc=>{if(live)setDoc(doc)}).catch(e=>{if(live)setError(String(e))})
    return ()=>{live=false}
  },[repo,attempt])
  const showNotes=!!result?.notes&&notes
  const long=doc&&(doc.text.length>1300||doc.text.split('\n').length>22)
  function selectTab(button:HTMLButtonElement, next:boolean) {
    if (showNotes===next) return
    button.closest('section')?.scrollTo({top:0})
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
      <div className="doc-source">GitHub · {doc?.path??'README'}{doc?.stale?' · 离线缓存':''}</div>
      {error?<div className="status-row inline"><span>{error}</span><button className="secondary" onClick={()=>setAttempt(n=>n+1)}><RotateCw size={14}/>重试</button></div>:
        !doc?<div className="status-row inline"><LoaderCircle className="spin" size={15}/>正在读取项目说明…</div>:<>
          <div className={long&&!expand?'doc-preview':''}><Text text={doc.text} repo={repo} path={doc.path}/></div>
          {long&&<button className="link expand-doc" aria-expanded={expand} onClick={e=>{if(expand)e.currentTarget.closest('section')?.scrollIntoView();setExpand(!expand)}}>{expand?'收起说明':'展开项目说明'}<ChevronDown size={15}/></button>}
          {doc.truncated&&expand&&<p className="hint">说明较长，仅显示前 64,000 个字符。完整内容可在仓库阅读。</p>}
        </>}
    </>}
  </section>
}
