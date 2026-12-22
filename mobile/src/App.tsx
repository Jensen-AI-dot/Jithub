import { useEffect,useState,useRef,type ReactNode } from 'react'
import { ArrowLeft,ArrowUp,ChevronDown,ChevronRight,Circle,CircleCheck,CirclePause,CirclePlay,Clock3,Cloud,Compass,Database,Download,ExternalLink,Eye,Folder,Globe,Heart,History,Info,Layers,Paintbrush,RefreshCw,Search,Settings,Share2,Sparkles,Trash2,UserRound,Wifi,X,Grid2X2 } from 'lucide-react'
import { apps,byIds,categories,explain,index,recommend,released,search,size,sourceNames,topics,updateFor,type Item,type Release } from './domain'
import {command,empty,native,share,type Snapshot} from './native'

const tabs=[['home','发现',Compass],['category','分类',Grid2X2],['ai','AI 找软件',Sparkles],['downloads','下载',Download],['profile','我的',UserRound]] as const
const pref={favorites:[] as string[],recent:[] as {id:string,time:number}[],answers:[] as string[],sources:{} as Record<string,string>,disabled:[] as string[],theme:'深色',remember:true,sync:true,wifi:false}
const cacheKey='jithub.mobile.v1'
const getRoute=()=>location.hash.slice(1)||'home'
const navigate=(r:string)=>{if(r!==getRoute())location.hash=r}
const goBack=()=>history.state?.inner?history.back():location.replace('#home')
const title=(name:string,extra?:ReactNode)=><header><button aria-label="返回" onClick={goBack}><ArrowLeft/></button><h1>{name}</h1>{extra}</header>
function icon(a:Item){
  return a.icon?<img className={'icon '+a.id} src={'./apps/'+a.icon} alt=""/>:<span className="icon fallback">{a.name[0]}</span>
}
function Tile({id,label,onClick}:{id:number,label:string,onClick:()=>void}){
  return <button className="tile" onClick={onClick}><i style={{backgroundPosition:(id%2)*100+'% '+[1.15,25.2,48.9,71.8,95.3][Math.floor(id/2)]+'%'}}/>{label}</button>
}
function Banner({art,name,sub,onClick}:{art:number,name:string,sub:ReactNode,onClick?:()=>void}){
  const Root=onClick?'button':'div'
  return <Root className="banner" onClick={onClick}><div><b>{name}</b><span>{sub}</span></div><i style={{backgroundPosition:(art%3)*50+'% '+Math.floor(art/3)*100+'%'}}/></Root>
}
function heading(name:string,action?:string,click?:()=>void){
  return <div className="heading"><h2>{name}</h2>{action&&<button onClick={click}>{action}<ChevronRight/></button>}</div>
}
function SearchBox({value,onChange,tip='搜索应用或分类'}:{value:string,onChange?:(v:string)=>void,tip?:string}){
  return <label className="field"><Search/><input autoFocus={!!onChange&&getRoute()==='search'} type="search" value={value} placeholder={tip} readOnly={!onChange} onClick={()=>!onChange&&navigate('search')} onChange={e=>onChange?.(e.target.value)}/>{value&&<button aria-label="清空" onClick={()=>onChange?.('')}><X/></button>}</label>
}
function Notice({children}:{children:ReactNode}){return <p className="note">{children}</p>}
function Sheet({name,children}:{name:string,children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog ref={ref} aria-label={name} onCancel={e=>{e.preventDefault();goBack()}} onClick={e=>{if(e.target===ref.current)goBack()}}><div className="sheet">
    <div className="heading"><h2>{name}</h2><button aria-label="关闭" onClick={goBack}><X/></button></div>
    {children}</div></dialog>
}

export default function App(){
  const [path,setPath]=useState(getRoute)
  const [page,param,modal,arg]=path.split('/')
  const tab=page==='updates'?'downloads':page
  const primary=tabs.some(([id])=>tab===id)
  const [p,setP]=useState<typeof pref>(()=>({...pref,...JSON.parse(localStorage.getItem(cacheKey)||'{}')}))
  const save=(change:Partial<typeof pref>)=>setP(old=>({...old,...change}))
  useEffect(()=>{localStorage.setItem(cacheKey,JSON.stringify(p))},[p])
  const [snapshot,setSnapshot]=useState<Snapshot>(empty)
  const [toast,setToast]=useState('')
  const timer=useRef<number>(0)
  function notify(message:unknown){
    setToast(String(message).replace(/^.*?plugin error: /,''))
    clearTimeout(timer.current)
    timer.current=window.setTimeout(()=>setToast(''),3300)
  }
  const [busy,setBusy]=useState(false)
  const [q,setQ]=useState('')
  const [filter,setFilter]=useState('全部')
  const [sort,setSort]=useState('综合排序')
  const [src,setSrc]=useState('全部来源')
  const [curated,setCurated]=useState(false)
  const [limit,setLimit]=useState(32)
  const [editing,setEditing]=useState(false)
  const [ascending,setAscending]=useState(false)
  const [slide,setSlide]=useState(0)
  const [input,setInput]=useState('')
  const [question,setQuestion]=useState('')
  const [choice,setChoice]=useState('')
  const [answer,setAnswer]=useState('')
  const [scroll,setScroll]=useState(0)
  const startX=useRef(0)
  const oldPath=useRef(path)
  const positions=useRef(new Map<string,number>())
  useEffect(()=>{
    history.scrollRestoration='manual'
    function changed(){
      if(!history.state)history.replaceState({inner:true},'')
      const prev=oldPath.current.split('/').slice(0,2).join('/')
      const next=getRoute().split('/').slice(0,2).join('/')
      oldPath.current=getRoute()
      if(prev!==next){
        positions.current.set(prev,window.scrollY)
        setScroll(positions.current.get(next)||0)
        if(!prev.startsWith('app/')){
          setQ('');setFilter('全部');setSrc('全部来源');setCurated(false);setSort('综合排序');setLimit(32)
          positions.current.set(next,0);setScroll(0)
        }
        setEditing(false);setAnswer('')
      }
      setPath(getRoute())
    }
    window.addEventListener('hashchange',changed)
    return ()=>window.removeEventListener('hashchange',changed)
  },[])
  useEffect(()=>{window.scrollTo(0,scroll)},[page,param,scroll])
  useEffect(()=>{
    if(page==='app'&&p.remember&&index.has(param)){
      const recent=[{id:param,time:Date.now()},...p.recent.filter(r=>r.id!==param)].slice(0,80)
      save({recent})
    }
  },[page,param])
  async function refresh(){
    if(!native)return
    const data=await command<Snapshot>('status')
    for(const [id,release] of Object.entries(data.releases)){
      const a=index.get(id)
      if(a&&a.sources[0].source==='GitHub')a.sources[0]=release
    }
    setSnapshot(data)
    return data
  }
  async function sync(silent=false){
    if(!native)return notify('请在安卓版同步目录')
    setBusy(true)
    try{await command('sync');await refresh();if(!silent)notify('已检查 GitHub 发布版本')}
    catch(e){if(!silent)notify(e)}
    finally{setBusy(false)}
  }
  useEffect(()=>{
    if(!native)return
    refresh().then(data=>{if(p.sync&&data&&Date.now()-data.synced>86400000)void sync(true)}).catch(notify)
    const resume=()=>{if(!document.hidden)refresh().catch(notify)}
    document.addEventListener('visibilitychange',resume)
    return ()=>document.removeEventListener('visibilitychange',resume)
  },[])
  const jobs=snapshot.jobs
  const running=jobs.some(j=>j.status==='running'||j.status==='verifying')
  useEffect(()=>{
    if(!running)return
    const poll=window.setInterval(()=>{command<Pick<Snapshot,'jobs'>>('progress').then(result=>setSnapshot(old=>({...old,jobs:result.jobs}))).catch(notify)},850)
    return ()=>clearInterval(poll)
  },[running])
  async function act(action:string,id?:string,source?:string){
    if(!native)return notify('需要在安卓设备上操作')
    try{await command(action,{id,source,wifi:p.wifi});await refresh();return true}
    catch(e){notify(e)}
  }
  function url(href:string){
    if(native)command('web',{url:href}).catch(notify)
    else window.open(href,'_blank','noopener,noreferrer')
  }
  const versions=(a:Item)=>a.sources.filter(s=>!p.disabled.includes(s.source)&&s.min<=snapshot.sdk)
  const version=(a:Item)=>versions(a).find(s=>s.source===(src==='全部来源'?p.sources[a.id]:src))||versions(a)[0]
  const installed=byIds(Object.keys(snapshot.installed)).sort((a,b)=>snapshot.installed[b.id].updated-snapshot.installed[a.id].updated)
  function upgrade(a:Item){
    const info=snapshot.installed[a.id]
    if(!info)return
    const prior=jobs.find(j=>j.id===a.id&&j.status==='done')?.source
    const update=updateFor(a,info,prior)
    if(update&&versions(a).includes(update))return update
  }
  const updates=installed.filter(upgrade)
  const detail=(a:Item)=>navigate('app/'+a.id)
  function get(a:Item,s?:Release){
    const selected=s||version(a)
    if(!selected)return notify('当前没有可用安装包，请检查应用来源和系统版本')
    if(!native)return url(selected.url)
    void act('download',a.id,selected.source).then(ok=>{if(ok)navigate('downloads')})
  }
  function action(a:Item){
    const job=jobs.find(j=>j.id===a.id),update=upgrade(a)
    if(job?.status==='failed'&&version(a)?.source!==job.source)return <button className="pill" onClick={()=>get(a)}>重试</button>
    if(job&&(job.status!=='done'||!snapshot.installed[a.id]||update?.version===job.version))return <button className="pill" onClick={()=>navigate('downloads')}>{job.status==='done'?'安装':'查看'}</button>
    if(update)return <button className="pill" onClick={()=>get(a,update)}>更新</button>
    if(snapshot.installed[a.id])return <button className="pill" onClick={()=>act('open',a.id)}>打开</button>
    return <button className="pill" onClick={()=>get(a)}>获取</button>
  }
  function toggle(a:Item){
    const included=p.favorites.includes(a.id)
    save({favorites:included?p.favorites.filter(id=>id!==a.id):[a.id,...p.favorites]})
    notify(included?'已取消收藏':'已加入我的收藏')
  }
  function row(a:Item,tail?:ReactNode,before?:ReactNode,sub?:string){
    return <div key={a.id} className="row">{before}<button className="identity" onClick={()=>detail(a)}>{icon(a)}<span><b>{a.name}</b><small>{sub||a.tag}</small></span></button>
      {tail??(a.curated?action(a):<button className="link" onClick={()=>detail(a)}>详情<ChevronRight/></button>)}</div>
  }
  function list(items:Item[]){
    return items.length?<>{items.slice(0,limit).map(a=>row(a))}{items.length>limit&&<button className="more" onClick={()=>setLimit(limit+32)}>加载更多</button>}</>:<Notice>没有匹配的应用</Notice>
  }
  function pick(label:string,options:string[],value:string,change:(v:string)=>void){
    return <label className="select">{value}<ChevronDown/><select aria-label={label} value={value} onChange={e=>change(e.target.value)}>{options.map(op=><option key={op}>{op}</option>)}</select></label>
  }
  const searchIcon=<button aria-label="搜索" onClick={()=>navigate('search')}><Search/></button>
  const heart=<button aria-label="我的收藏" onClick={()=>navigate('saved')}><Heart/></button>
  function mainTitle(label:string,extra:ReactNode){
    return <header className="mainHead"><img src="./jithub.svg" alt=""/><h1>{label}</h1>{extra}</header>
  }
  function home(){
    const selected=byIds(['localsend','readest','rustdesk'])[slide]
    return <>{mainTitle('Jithub',<>{searchIcon}{heart}</>)}
      <section className={'hero slide'+slide} onTouchStart={e=>startX.current=e.touches[0].clientX} onTouchEnd={e=>{
        const dx=e.changedTouches[0].clientX-startX.current
        if(Math.abs(dx)>40)setSlide((slide+(dx>0?2:1))%3)
      }}>
        <button className="heroCopy" onClick={()=>detail(selected)}><strong>今日推荐</strong><b>{selected.name}</b><span>{slide?selected.tag:'手机电脑，轻松互传'}</span></button>
        <div className="heroAction">{icon(selected)}{action(selected)}</div>
        <div className="dots">{[0,1,2].map(i=><button aria-label={'推荐 '+(i+1)} key={i} className={i===slide?'on':''} onClick={()=>setSlide(i)}/>)}</div>
      </section>
      {heading('编辑精选','查看全部',()=>navigate('editor'))}
      <section className="featured">{byIds(['readest','rustdesk','vlc']).map(a=>row(a))}</section>
      {heading('开源专题',' ',()=>navigate('topics'))}
      <div className="grid topics">{topics.map((t,i)=><Tile key={i} label={t.name} id={i} onClick={()=>navigate('topic/'+i)}/>)}</div>
      {heading('热门排行','查看全部',()=>navigate('ranking'))}
      {byIds(['localsend','readest','vlc']).map((a,i)=>row(a,undefined,<em>{i+1}</em>))}
      {heading('最近上新','查看全部',()=>navigate('ranking/new'))}
      {apps.filter(a=>a.curated).sort((a,b)=>released(b)-released(a)).slice(0,3).map(a=>row(a))}
    </>
  }
  function chips(options:string[]){
    return <div className="chips">{options.map(label=><button key={label} className={filter===label?'selected':''} onClick={()=>{setFilter(label);setLimit(32)}}>{label}</button>)}</div>
  }
  const sourcePicker=pick('来源',['全部来源',...sourceNames],src,setSrc)
  const sourceMatch=(a:Item)=>versions(a).some(s=>src==='全部来源'||s.source===src)
  const ordering=pick('排序',['综合排序','最近更新','名称排序'],sort,setSort)
  const order=(arr:Item[])=>sort==='名称排序'?arr.sort((a,b)=>a.name.localeCompare(b.name)):sort==='最近更新'?arr.sort((a,b)=>released(b)-released(a)):arr
  function browse(){
    if(page==='category')return <>{mainTitle('应用分类',heart)}<SearchBox value=""/><div className="grid categories">{categories.map((name,i)=><Tile key={i} label={name} id={i} onClick={()=>navigate('group/'+i)}/>)}</div></>
    if(page==='search'){
      const matches=order(search(q).filter(sourceMatch))
      return <><header className="searchHead"><button aria-label="返回" onClick={goBack}><ArrowLeft/></button><SearchBox value={q} onChange={v=>{setQ(v);setLimit(32)}}/><button className="link" onClick={()=>{(document.activeElement as HTMLElement)?.blur();setQ(q.trim())}}>搜索</button></header>
        <div className="chips">{ordering}{sourcePicker}<button className={curated?'selected':''} onClick={()=>setCurated(!curated)}><CircleCheck/>仅看精选</button></div>
        <div className="slim"><Banner art={0} name="试试 AI 找软件" sub="用一句话描述你的需求" onClick={()=>{setInput(q);navigate('ai')}}/></div>
        {heading('精选应用')}{list(matches.filter(a=>a.curated))}
        {!curated&&<>{heading('更多结果')}<Notice>扩展目录中的应用未经人工试装</Notice>{list(matches.filter(a=>!a.curated))}</>}
      </>
    }
    if(page==='ranking'){
      const selected=filter==='全部'?(param==='new'?'新上架':'人气榜'):filter
      const ranked=selected==='人气榜'?byIds(['localsend','readest','vlc','rustdesk','antenna','jellyfin','material']):apps.filter(a=>selected==='新上架'?!a.curated:a.curated).sort((a,b)=>released(b)-released(a)).slice(0,28)
      return <>{title('热门排行',searchIcon)}<Banner art={4} name="热门应用" sub="编辑推荐 · 非实时排名"/>
        <div className="segments">{['人气榜','新上架','近期更新'].map(s=><button className={selected===s?'selected':''} key={s} onClick={()=>setFilter(s)}>{s}</button>)}</div>
        {ranked.map((a,i)=>row(a,undefined,<em>{i+1}</em>,selected==='人气榜'?categories[a.category]:new Date(released(a)).toLocaleDateString()))}</>
    }
    if(page==='group'){
      const c=Number(param)
      const filtered=apps.filter(a=>a.category===c&&sourceMatch(a)&&(filter==='全部'||a.keywords.includes(filter)||a.tag.includes(filter)))
      return <>{title(categories[c],searchIcon)}
        {c===0?<><Banner art={5} name="听见好音乐" sub="探索开源音乐播放器  ›" onClick={()=>navigate('topic/0')}/>{chips(['全部','视频','音乐','播客'])}</>:<div className="chips">{sourcePicker}</div>}
        <div className="heading"><h2>应用列表</h2>{ordering}</div>{list(order(filtered))}</>
    }
    if(page==='editor')return <>{title('编辑精选',searchIcon)}{list(apps.filter(a=>a.curated))}</>
    if(page==='topics')return <>{title('开源专题')}{topics.map((t,i)=><Banner key={i} art={i?3:5} name={t.name} sub="查看专题  ›" onClick={()=>navigate('topic/'+i)}/>)}</>
    const topic=topics[Number(param)]||topics[0]
    return <><section className="cover">{title('开源专题')}<Banner art={param==='0'?5:3} name={topic.name} sub=""/></section>
      <p>{topic.intro}</p>{byIds(topic.items).map((a,i)=><section key={a.id} className="pick"><strong>0{i+1}　{topic.uses[i]}</strong>{row(a,undefined,undefined,a.desc)}</section>)}</>
  }
  function ask(text:string){
    const value=text.trim()
    if(!value)return
    save({answers:[value,...p.answers.filter(a=>a!==value)].slice(0,20)})
    setQuestion(value);setAnswer('');setInput('')
    if(page!=='ai')navigate('ai')
    else if(param==='history')goBack()
  }
  function composer(){
    return <form className="field compose" onSubmit={e=>{e.preventDefault();ask(input)}}><input value={input} placeholder={page==='ai'?'描述你想找的应用':'继续提问'} onChange={e=>setInput(e.target.value)}/><button aria-label="发送" disabled={!input.trim()}><ArrowUp/></button></form>
  }
  function ai(){
    if(param==='history')return <>{title('查找历史',<button className="link" onClick={()=>save({answers:[]})}>清空</button>)}{p.answers.map(v=><button className="line" key={v} onClick={()=>ask(v)}>{v}<ChevronRight/></button>)}{!p.answers.length&&<Notice>暂无记录</Notice>}</>
    const a=question?recommend(question):undefined
    const local=a?.id==='localsend'
    return <>{mainTitle('AI 找软件',<button aria-label="查找历史" onClick={()=>navigate('ai/history')}><History/></button>)}
      <Banner art={0} name="想找什么应用？" sub="说说你的需求，我来帮你找"/>
      {question&&<p className="bubble">{question}</p>}
      {a?<><p className="reply"><Sparkles/>{local?'同一 Wi-Fi 下，推荐先试试 LocalSend。':'根据本地目录，推荐试试 '+a.name+'。'}</p>
        <div className="panel">{row(a)}<p>{a.desc}</p><button className="link" onClick={()=>detail(a)}>查看详情<ChevronRight/></button></div>
        {heading('继续问')}
        <button className="suggest" onClick={()=>setAnswer(local?'支持 Android、iOS、Windows、macOS 和 Linux。':a.desc)}>↗　{local?'支持哪些设备？':'有哪些用途？'}</button>
        <button className="suggest" onClick={()=>setAnswer(explain(a)[1].slice(1).join(' '))}>↗　{local?'怎么传文件？':'怎么获取？'}</button>
        {answer&&<p>{answer}</p>}</>:<>{question&&<Notice>还没找到匹配项，试试简单描述用途。</Notice>}{heading('试试这样问')}{['想在手机和电脑之间互传文件','用什么看本地视频？','帮我找个离线听歌的应用','想在手机上读电子书'].map(s=><button className="suggest" key={s} onClick={()=>ask(s)}>↗　{s}</button>)}</>}
      {!question&&<Notice>本地目录匹配 · 未接入在线模型</Notice>}{composer()}</>
  }
  function app(a:Item){
    const selected=version(a), release=selected||a.sources[0]
    const liked=p.favorites.includes(a.id)
    const route='app/'+a.id+'/'
    const name=release.source
    const sdk=release.min
    const platform=({24:'7.0',25:'7.1',26:'8.0',27:'8.1',28:'9',29:'10',30:'11',31:'12',32:'12L',33:'13',34:'14',35:'15',36:'16',37:'17'} as Record<number,string>)[sdk]
    return <>
      <div className={'landscape '+(a.id==='localsend'?'':'generic')}><header><button aria-label="返回" onClick={goBack}><ArrowLeft/></button>
        <button className="push" aria-label={liked?'取消收藏':'收藏'} onClick={()=>toggle(a)}><Heart fill={liked?'#a1b8f3':'none'}/></button>
        <button aria-label="分享" onClick={()=>share(a.name,a.project).then(m=>m&&notify(m)).catch(()=>notify('未分享'))}><Share2/></button></header></div>
      <div className="product">{row(a,action(a))}</div>
      <button className="source" onClick={()=>{setChoice(selected?.source||'');navigate(route+'sources')}}><Cloud/>下载来源<span>{selected?name+(name==='GitHub'?' 官方发布':''):'暂无可用版本'}<ChevronDown/></span></button>
      <div className="facts"><span>版本<b>{release.version}</b></span><span>系统要求<b>{platform?'Android '+platform+'+':sdk?'API '+sdk+'+':'见项目说明'}</b></span><span>开源协议<b>{a.license}</b></span></div>
      {!!a.screens.length&&<>{heading('应用截图')}<div className="shots">{a.screens.map((f,i)=><button onClick={()=>navigate(route+'photo/'+i)} key={f}><img alt={'应用截图 '+(i+1)} src={'./apps/'+f}/></button>)}</div></>}
      <div className="heading"><h2>应用介绍</h2><button className="pill" onClick={()=>navigate(route+'explain')}><Sparkles/> AI 解读</button></div>
      <p>{a.desc}</p>
      {heading('更新日志',a.project.startsWith('https://github.com/')?'版本历史':'项目主页',()=>url(a.project+(a.project.startsWith('https://github.com/')?'/releases':'')))}
      <p>{a.id==='localsend'&&release.version==='1.19.1'?'优化了 Android TV 体验，修复了旧版系统上的设备发现问题。':a.name+' · '+release.version+'，详情请查看项目发布说明。'}</p>
      <div className="facts log"><span>安装包<b>{size(release.size)}</b></span><span>发布日期<b>{new Date(release.added).toLocaleDateString()}</b></span></div>
      <button className="line" onClick={()=>url(a.project)}>查看源代码<ExternalLink/></button>
      <details><summary>安装包校验值</summary><small>SHA-256　{release.sha}</small></details>
      {modal==='sources'&&<Sheet name="选择下载来源"><small>{a.name}</small>
        {versions(a).map((s,i)=><button className={'option '+(choice===s.source?'active':'')} key={s.source} onClick={()=>setChoice(s.source)}>
          <Database/><span><b>{s.source}{!i&&'  ·  推荐'}</b><small>{s.version}　{size(s.size)}</small></span>{choice===s.source?<CircleCheck/>:<Circle/>}</button>)}
        <Notice>不同来源的安装包签名可能不同，更新时建议沿用原来源。</Notice>
        {selected?<button className="confirm" onClick={()=>{save({sources:{...p.sources,[a.id]:choice}});setSrc('全部来源');goBack()}}>确认选择</button>:<button className="confirm" onClick={()=>navigate('settings')}>检查应用来源</button>}</Sheet>}
      {modal==='explain'&&<Sheet name="✧ AI 解读">{row(a,<></>)}{explain(a).map(([t,...lines])=><section className="info" key={t}><h3>{t}</h3>{lines.map((l,i)=><p key={l}>{lines.length>1&&<b>{i+1}　</b>}{l}</p>)}</section>)}
        <button className="link" onClick={()=>url(a.project)}>本地解读 · 项目资料 <ExternalLink/></button>
        <button className="confirm" onClick={()=>{setInput('');navigate('ai')}}>继续找软件</button></Sheet>}
      {modal==='photo'&&<button className="photo" aria-label="关闭图片" onClick={goBack}><img src={'./apps/'+a.screens[Number(arg)]} alt="应用截图预览"/></button>}
    </>
  }

  function downloads(){
    const pending=jobs.filter(j=>j.status!=='done')
    const done=jobs.filter(j=>j.status==='done')
    const used=snapshot.total-snapshot.free
    return <>{mainTitle('下载管理',<button aria-label="已安装应用" onClick={()=>navigate('installed')}><Layers/></button>)}
      <div className="segments"><button className={page==='downloads'?'selected':''} onClick={()=>navigate('downloads')}>下载任务</button><button className={page==='updates'?'selected':''} onClick={()=>navigate('updates')}>应用更新</button></div>
      {page==='updates'?<>
        <Banner art={3} name={updates.length+' 款应用可更新'} sub={busy?'正在检查…':'检查版本  ↻'} onClick={()=>!busy&&sync()}/>
        {heading('可用更新',updates.length?'全部更新':undefined,()=>updates.forEach(a=>get(a,upgrade(a))))}
        {updates.map(a=>row(a,action(a),undefined,snapshot.installed[a.id].version+' → '+upgrade(a)?.version))}
        {!updates.length&&<Notice>没有发现版本号更高的兼容安装包</Notice>}
        {heading('最近更新')}{installed.filter(a=>!upgrade(a)).slice(0,8).map(a=>row(a,action(a),undefined,new Date(snapshot.installed[a.id].updated).toLocaleDateString()))}
      </>:<>
        <div className="storage"><Banner art={1} name={native?'设备存储':'下载任务'} sub={snapshot.total?<><strong>{size(used)}</strong> / {size(snapshot.total)}<progress value={used} max={snapshot.total}/></>:(native?'正在读取':'浏览器负责保存文件')}/></div>
        {heading('进行中',running?'全部暂停':undefined,()=>pending.forEach(j=>void act('pause',j.id)))}
        {pending.length===0&&<Notice>暂无下载任务</Notice>}
        {pending.map(j=>{
          const a=index.get(j.id)
          if(!a)return null
          const status={running:'下载中',paused:'已暂停',failed:'失败',verifying:'正在校验',done:'已完成'}[j.status]
          return <section key={j.id} className="task">{row(a,<>{j.status!=='verifying'&&<button aria-label={j.status==='running'?'暂停':'重新开始'} onClick={()=>act(j.status==='running'?'pause':'download',a.id,j.source)}>{j.status==='running'?<CirclePause/>:<CirclePlay/>}</button>}
            {['paused','failed'].includes(j.status)&&<button aria-label="移除" onClick={()=>act('remove',a.id)}><Trash2/></button>}</>,undefined,j.source+' · '+status)}
            <progress value={j.bytes} max={j.total}/><small>{Math.floor(j.bytes/j.total*100)}%</small>{j.status==='failed'&&<Notice>{j.message}</Notice>}</section>
        })}
        {heading('已完成',done.length?editing?'完成':'管理':undefined,()=>setEditing(!editing))}
        {done.map(j=>{
          const a=index.get(j.id)
          const open=!!a&&snapshot.installed[a.id]?.version===j.version
          return a&&row(a,editing?<button aria-label="删除安装包" onClick={()=>{if(confirm('移除记录及本地安装包？'))void act('remove',a.id)}}><Trash2/></button>:<button className="pill" onClick={()=>act(open?'open':'install',j.id)}>{open?'打开':'安装'}</button>,undefined,j.source+' · '+j.version)
        })}
        {!done.length&&<Notice>校验通过的安装包将显示在这里</Notice>}
      </>}
      {!native&&<Notice>浏览器预览无法读取手机上的应用和下载进度。</Notice>}
    </>
  }
  function line(symbol:ReactNode,label:string,value:ReactNode,handle:()=>void){
    return <button className="line" onClick={handle}>{symbol}{label}<span>{value}</span><ChevronRight/></button>
  }
  function toggleLine(symbol:ReactNode,label:string,enabled:boolean,change:()=>void){
    return <button className="line" role="switch" aria-checked={enabled} onClick={change}>{symbol}{label}<i className={'switch '+(enabled?'checked':'')}/></button>
  }
  const mode=()=>line(<Paintbrush/>,'外观',p.theme,()=>save({theme:p.theme==='深色'?'浅色':p.theme==='浅色'?'跟随系统':'深色'}))
  const cache=()=>line(<Folder/>,'清理缓存',size(snapshot.cache),async()=>{if(await act('clear'))notify('已请求清理网页缓存')})
  function account(){
    if(page==='profile')return <>{mainTitle('我的',<button aria-label="设置" onClick={()=>navigate('settings')}><Settings/></button>)}
      <Banner art={2} name="我的收藏" sub={'已收藏 '+p.favorites.length+' 款应用  ›'} onClick={()=>navigate('saved')}/>
      {heading('最近浏览','查看全部',()=>navigate('history'))}
      <div className="recent">{byIds(p.recent.map(r=>r.id)).slice(0,4).map(a=><button key={a.id} onClick={()=>detail(a)}>{icon(a)}{a.name}</button>)}</div>
      {!p.recent.length&&<Notice>{p.remember?'浏览过的应用会显示在这里':'浏览记录已关闭'}</Notice>}
      {heading('应用管理')}<div className="panel">
        {line(<Layers/>,'已安装应用',native?installed.length:'',()=>navigate('installed'))}
        {line(<RefreshCw/>,'应用更新',updates.length||'',()=>navigate('updates'))}
        {line(<Cloud/>,'同步目录',busy?'正在同步':snapshot.synced?new Date(snapshot.synced).toLocaleDateString():'本地目录',()=>!busy&&sync())}
      </div>
      {heading('更多')}<div className="panel">{mode()}{cache()}{line(<Info/>,'关于 Jithub','',()=>navigate('about'))}</div>
    </>
    if(page==='settings')return <>{title('设置')}{heading('通用')}
      <div className="panel">{mode()}{line(<Globe/>,'语言','简体中文',()=>notify('当前版本提供简体中文界面'))}{line(<Sparkles/>,'AI 助手','本地匹配',()=>navigate('ai'))}</div>
      {heading('目录与下载')}<div className="panel">
        {line(<Database/>,'应用来源',(3-p.disabled.length)+' 个来源',()=>navigate('sources'))}
        {toggleLine(<RefreshCw/>,'自动同步目录',p.sync,()=>save({sync:!p.sync}))}
        {toggleLine(<Wifi/>,'仅在 Wi-Fi 下下载',p.wifi,()=>save({wifi:!p.wifi}))}
      </div>
      <Notice>自动同步每天检查精选应用的 GitHub 发布版本。其余来源使用内置目录。</Notice>
      {heading('本地数据')}<div className="panel">{cache()}
        {toggleLine(<Eye/>,'保存浏览记录',p.remember,()=>save({remember:!p.remember}))}
        {line(<Trash2/>,'清空浏览记录','',()=>{if(confirm('清空浏览记录？'))save({recent:[]})})}
      </div><Notice>清理缓存不会删除收藏和下载的安装包。</Notice>
    </>
    if(page==='sources')return <>{title('应用来源')}<div className="panel">{sourceNames.map(s=><div key={s}>{toggleLine(<Database/>,s,!p.disabled.includes(s),()=>{
      if(!p.disabled.includes(s)&&p.disabled.length===2)return notify('至少保留一个来源')
      save({disabled:p.disabled.includes(s)?p.disabled.filter(v=>v!==s):[...p.disabled,s]})
    })}</div>)}</div><Notice>来源设置影响搜索、分类和可下载版本。F-Droid 主站连接失败时会尝试其 Kumi 镜像，使用相同的校验值。</Notice></>
    if(page==='about')return <>{title('关于 Jithub')}<Banner name="Jithub" art={0} sub="Android · 0.1.0 Beta 1"/><p>像逛应用商店一样逛 GitHub。</p><p>内置 {apps.length} 款安卓应用，来自 GitHub、F-Droid 与 IzzyOnDroid。应用商标、截图和软件归各自权利人所有。</p>
      {line(<ExternalLink/>,'Jithub 项目主页','',()=>url('https://github.com/Jensen-AI-dot/Jithub'))}</>
    if(page==='installed')return <>{title('已安装应用  '+installed.length)}{chips(['全部','可更新','已是最新'])}
      <div className="heading">{sourcePicker}<button onClick={()=>setAscending(!ascending)}>{ascending?'最早更新':'最近更新'}<ChevronDown/></button></div>
      {(ascending?[...installed].reverse():installed).filter(a=>sourceMatch(a)&&(filter==='全部'||!!upgrade(a)===(filter==='可更新'))).map(a=>row(a,action(a),undefined,snapshot.installed[a.id].version))}
      <Notice>{native?'仅显示可识别的目录应用':'请在安卓版查看本机应用'}</Notice></>
    const managing=<button className="link" onClick={()=>setEditing(!editing)}>{editing?'完成':'管理'}</button>
    if(page==='saved'){
      const items=byIds(ascending?[...p.favorites].reverse():p.favorites).filter(a=>!q||search(q).includes(a))
      return <>{title('我的收藏',managing)}<SearchBox tip="搜索收藏的应用" value={q} onChange={setQ}/>
        {heading('全部收藏  '+items.length,ascending?'最早收藏':'最近收藏',()=>setAscending(!ascending))}
        <div className="grid saved">{items.map(a=><div className="panel" key={a.id}><button className="heart" aria-label={'取消收藏 '+a.name} onClick={()=>toggle(a)}>{editing?<Trash2/>:<Heart fill="currentColor"/>}</button><button className="savedItem" onClick={()=>detail(a)}>{icon(a)}<b>{a.name}</b><small>{categories[a.category]}</small></button>{action(a)}</div>)}</div>
        <div className="slim"><Banner name="收藏保存在本机" art={2} sub="在应用详情页轻点爱心即可收藏"/></div>
      </>
    }
    const start=new Date().setHours(0,0,0,0)
    const visible=p.recent.filter(r=>index.has(r.id)&&(!q||search(q).includes(index.get(r.id)!)))
    return <>{title('最近浏览',managing)}<SearchBox tip="搜索浏览记录" value={q} onChange={setQ}/>
      {['今天','昨天','更早'].map((label,i)=>{
        const group=visible.filter(r=>(r.time>=start?0:r.time>=start-86400000?1:2)===i)
        return group.length>0&&<section key={label}>{heading(label)}{group.map(r=>row(index.get(r.id)!,editing?<button onClick={()=>save({recent:p.recent.filter(x=>x!==r)})}><Trash2/></button>:<button className="time" onClick={()=>detail(index.get(r.id)!)}>{new Date(r.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}<ChevronRight/></button>))}</section>
      })}<Notice><Clock3/> 浏览记录仅保存在本机</Notice></>
  }
  const content=page==='home'?home():page==='app'&&index.has(param)?app(index.get(param)!):page==='ai'?ai():tab==='downloads'?downloads():['category','search','ranking','topics','topic','group','editor'].includes(page)?browse():account()
  return <main className={'page '+page+(primary?' primary':'')+(p.theme==='浅色'?' light':p.theme==='跟随系统'?' system':'')}>
    {content}
    {primary&&<nav>{tabs.map(([id,label,Icon])=><button key={id} className={tab===id?'selected':''} onClick={()=>navigate(id)}><Icon/>{label}</button>)}</nav>}
    {toast&&<div className="toast" role="status">{toast}</div>}
  </main>
}
