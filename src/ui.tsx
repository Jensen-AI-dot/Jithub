import {useState,type ReactNode} from 'react'
import {ArrowRight,ArrowUpRight,ChevronLeft,ChevronRight,Heart,Star,PackageOpen,Check,ArrowDownToLine,LoaderCircle,ArrowUpCircle,SearchX} from 'lucide-react'
import type {Item,Platform} from './model.ts'
import type {CategoryId} from './upstream/categories.ts'
import {labels,hot} from './model.ts'
import {searchPreview} from './search'
import {imageAllowed} from './product'
import {localIcon} from './artwork.ts'

const colors=['#3e66cf','#167c78','#8156b2','#406489','#926034','#af416b']
export function Icon({item,webp}:{item:Pick<Item,'fullName'|'title'|'icon'>;webp?:string}){
  const [failed,setFailed]=useState<string>()
  const src=localIcon(item.fullName) ?? (webp ? `data:image/webp;base64,${webp}` : imageAllowed(item.icon??'') ? item.icon : undefined)
  return <span className="app-icon">{src && failed!==src?<img src={src} loading="lazy" draggable={false} onError={()=>setFailed(src)} alt=""/>:
    <span style={{background:colors[item.title.charCodeAt(0)%colors.length]}}>{item.title.slice(0,1).toUpperCase()}</span>}</span>
}

const features=[
  {id:'lively-community/lively',image:'/lively.webp',text:'把喜欢的视频、动图或网页变成动态桌面。'},
  {id:'microsoft/PowerToys',image:'/power.webp',text:'从窗口分区到屏幕取色，让常用操作更顺手。'},
  {id:'qier222/YesPlayMusic',image:'/music.webp',text:'用简洁的桌面播放器听歌、看歌词、收藏歌单。'},
]
export function Showcase({items,open}:{items:Map<string,Item>;open:(item:Item)=>void}){
  const list=features.filter(f=>items.has(f.id))
  const [slide,setSlide]=useState(0)
  if(!list.length)return null
  const pos=slide%list.length, feature=list[pos], app=items.get(feature.id)!
  return <section className="feature" aria-label="编辑推荐" aria-roledescription="轮播图">
    <div className="art" key={feature.id} style={{backgroundImage:`url(${feature.image})`}} />
    <div className="hero-copy" aria-live="polite">
      <h1>{app.title}</h1><p>{feature.text}</p>
      <button onClick={()=>open(app)}>查看详情 <ArrowRight size={16}/></button>
    </div>
    {list.length>1&&<><div className="dots">{list.map((f,index)=><button key={f.id} aria-current={pos===index} aria-label={`展示 ${items.get(f.id)?.title}`} onClick={()=>setSlide(index)}><span/></button>)}</div>
    <div className="slider"><button aria-label="上一项推荐" onClick={()=>setSlide((pos+list.length-1)%list.length)}><ChevronLeft/></button><button aria-label="下一项推荐" onClick={()=>setSlide((pos+1)%list.length)}><ChevronRight/></button></div></>}
  </section>
}

export function Section({title,action,children}:{title:string;action?:()=>void;children:ReactNode}){
  return <section className="shelf"><div className="section-top"><h2>{title}</h2>{action&&<button className="link" onClick={action}>查看全部 <ChevronRight size={15}/></button>}</div>{children}</section>
}
export type Actions={platform:Platform;open:(i:Item,files?:boolean)=>void; save:(i:Item)=>void; saved:Set<string>;installed:Record<string,string>;updates:Set<string>;busy:Set<string>}
export function Highlight({text,terms}:{text:string;terms:string[]}){
  if(!terms.length)return text
  const words=terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
  return text.split(new RegExp('('+words.join('|')+')','gi')).map((part,i)=>i%2?<mark key={i}>{part}</mark>:part)
}

export function Grid({items,actions,ranked=false,group,text}:{text?:string;items:Item[];actions:Actions;ranked?:boolean;group?:CategoryId|''}){
  return <div className={ranked?'rank-grid':'app-grid'}>{items.map((a,idx)=>{
    const {terms,detail}=text?searchPreview(a,text):{terms:[],detail:a.summary}
    const key=a.fullName, liked=actions.saved.has(key), installed=key in actions.installed, update=actions.updates.has(key), busy=actions.busy.has(key)
    return <article className="tile" key={key} data-repo={key}>
      {ranked&&<span className="ranking">{idx+1}</span>}
      <button className="app-info" onClick={()=>actions.open(a)} aria-label={`查看 ${a.title}`}>
        <Icon item={a}/><span className="info"><strong title={a.title}><Highlight text={a.title} terms={terms}/></strong>
        <span className="meta"><span><Highlight text={labels[group||a.groups[0]]} terms={terms}/></span><i/>{a.projectIssue ? <span>第 {a.projectIssue} 期</span> : <><Star size={13}/>{hot(a.stars)}</>}</span>
        {(ranked||text)&&<span className="desc" title={detail}><Highlight text={detail} terms={terms}/></span>}
        </span>
      </button>
      <button className={'save-mini icon-btn'+(liked?' liked':'')} aria-label={(liked?'取消收藏 ':'收藏 ')+a.title} title={liked?'取消收藏':'收藏'} aria-pressed={liked} onClick={()=>actions.save(a)}><Heart size={17} fill={liked?'currentColor':'none'}/></button>
      {(a.projectIssue || a.access) && !busy && !installed ? <button className="get" aria-label={`${a.title} 详情`} onClick={()=>actions.open(a)}>
        <ArrowRight className="get-arrow" size={17}/><span>详情</span>
      </button> : <button className={'get'+(installed&&!update?' installed':'')} aria-label={`${a.title} ${busy?'下载中':update?'更新':installed?'已安装':'获取'}`} onClick={()=>actions.open(a,!installed||update)}>
        {busy?<LoaderCircle size={16} className="spin"/>:update?<><ArrowUpCircle size={14}/><span>更新</span></>:installed?<><Check size={14}/><span>已安装</span></>:<><ArrowDownToLine className="get-arrow" size={17}/><span>获取</span></>}
      </button>}
    </article>
  })}</div>
}
export function Empty({title,detail,action,search=false}:{title:string;detail:string;action?:()=>void;search?:boolean}){
  return <div className="empty">{search?<SearchX/>:<PackageOpen/>}<h2>{title}</h2><p>{detail}</p>{action&&<button className="primary" onClick={action}>浏览应用 <ArrowUpRight size={16}/></button>}</div>
}
