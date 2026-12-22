import {useMemo, useState} from 'react'
import {ArrowRight, FileText, Heart, LoaderCircle, Monitor, Search, Sparkles, X} from 'lucide-react'
import {highlights} from './product'
import {askAI} from './bridge'
import {RepositoryResults} from './RepositoryResults'
import {openRepository, repositoryName} from './repository'
import {Icon, type Actions} from './ui'
import {platformLabel, type Item, type MonthlyItem, type Readme, type Release} from './model'
import {localMatches, localBrief} from './assistantLocal'
import {searchInput, documentInput, noteDigest, rankedMatches, services, type Task, type Match} from './assistant'
import {useAssistant, ModelButton} from './AssistantSettings'

function Ask({task,input,onAnswer}:{task:Task;input:string;onAnswer?:(answer:string)=>void}) {
  const {config,cache}=useAssistant()
  const [answer,setAnswer]=useState(()=>cache.get(input))
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const local=config.provider==='ollama'
  const search=task==='search'
  if (config.provider==='offline') return null
  const provider=config.provider==='custom'?new URL(config.endpoint).host:services[config.provider][0]
  const action=search?'筛选推荐':task==='project'?'解读项目':'总结更新'
  async function send() {
    setBusy(true)
    setError('')
    try {
      const request=askAI({...config,task,input})
      if (onAnswer) onAnswer(await request)
      else setAnswer(await cache.store(input,request))
    } catch(e) {setError(String(e))}
    finally {setBusy(false)}
  }
  return <div className="ai-review">
    <strong className="inline"><Sparkles size={17}/>{search?'AI 精选':task==='project'?'AI 项目解读':'AI 中文摘要'}</strong>
    <p>{provider} · {config.model}</p>
    {answer?<><div className="ai-answer">{answer}</div><small>由模型生成，请对照项目原文核实。仅在本次启动中缓存。</small></>:<>
      <p>{local?'仅提交给本机服务。':'确认后将发送至上述服务，可能消耗额度。'}{search?'内容包括需求和候选项目简介。':'内容包括项目名称、仓库名和'+(task==='notes'?'更新日志':' README')+' 的前 6,000 个字符。'}</p>
      <details><summary>查看本次发送资料</summary><pre>{JSON.stringify(JSON.parse(input),null,2)}</pre></details>
      {error&&<p role="alert" className="error">{error}</p>}
      <button className="primary" disabled={busy} onClick={send}>{busy?<><LoaderCircle size={16} className="spin"/>正在分析…</>:'确认发送并'+action}</button>
    </>}
  </div>
}

function Recommendations({query,items,actions}:{query:string;items:Item[];actions:Actions}) {
  const {config}=useAssistant()
  const matches=useMemo(()=>localMatches(items,query),[items,query])
  const [selected,setSelected]=useState<Match[]>()
  const list=selected??matches
  if (!matches.length) return <div className="empty"><Search/><h2>当前目录没有匹配项</h2><p>试试更具体的用途，例如“远程协助”或“下载磁力链接”。</p></div>
  return <>
    {!selected&&<Ask task="search" input={searchInput(query,matches)} onAnswer={answer=>setSelected(rankedMatches(answer,matches))}/>}
    <div className="section-top"><h2>{selected?'AI 精选':'本地匹配'} <small>{list.length} 款</small></h2>
      {selected?<button className="link" onClick={()=>setSelected(undefined)}>查看本地结果</button>:
        <small>{platformLabel[actions.platform]} · 当前目录</small>}</div>
    {selected&&<p className="hint">{config.model} 生成了推荐理由，请在详情中核实。</p>}
    <div className="ai-results">{list.map(({item,reason})=>{
      const saved=actions.saved.has(item.fullName)
      return <article key={item.fullName}>
        <button className="ai-open" onClick={()=>actions.open(item)} aria-label={'查看 '+item.title+' 详情'}>
          <Icon item={item}/><span><strong>{item.title}</strong><small>{item.fullName}</small></span>
        </button>
        <button className={'icon-btn'+(saved?' liked':'')} onClick={()=>actions.save(item)} aria-pressed={saved} aria-label={(saved?'取消收藏 ':'收藏 ')+item.title}><Heart size={17} fill={saved?'currentColor':'none'}/></button>
        <p>{reason}</p>
        <button className="link" onClick={()=>actions.open(item)}>查看详情<ArrowRight size={14}/></button>
      </article>
    })}</div>
  </>
}

export function Assistant({items,actions}:{items:Item[];actions:Actions}) {
  const {config,revision}=useAssistant()
  const [draft,setDraft]=useState('')
  const [query,setQuery]=useState('')
  const offline=config.provider==='offline'
  const [online,setOnline]=useState<{id:number;revision:number}>()
  function change(value:string) {setOnline(undefined);setDraft(value);setQuery('')}
  function search() {
    if (!draft.trim()) return
    const repo=repositoryName(draft)
    if (repo) return openRepository(repo)
    setQuery('')
    setOnline(previous=>({id:(previous?.id??0)+1,revision}))
  }
  const examples=[
    ['替代 Notion','我想找 Notion 的开源替代品','notion alternative'],
    ['录制教程','我想录制教学视频','screen recorder'],
    ['下载文件','我需要一个能下载磁力链接的工具','torrent client'],
    ['远程协助','想远程控制家里的电脑','remote desktop'],
  ]
  return <div className="ai-page">
    <div className="page-title"><h1>AI 助手</h1><ModelButton/></div>
    <div className="ai-compose">
      <h2 className="inline"><Sparkles size={23}/>你想用软件做什么？</h2>
      <form onSubmit={e=>{e.preventDefault();search()}}>
        <textarea aria-label="描述需求" rows={2} maxLength={300} value={draft}
          placeholder={offline?"输入项目名或关键词，例如 screen recorder":"例如，帮我找一款可以录制教学视频的软件"}
          onChange={e=>change(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();search()}}}/>
        <div className="inline">
          <small className="inline"><Monitor size={15}/>GitHub 公开仓库</small>
          {draft&&<button type="button" aria-label="清空需求" className="icon-btn" onClick={()=>change('')}><X size={16}/></button>}
          <button type="button" className="link" disabled={!draft.trim()} onClick={()=>{setOnline(undefined);setQuery(draft.trim())}}>查找本地目录</button>
          <button className="primary" disabled={!draft.trim()}><Search size={16}/>{offline?'搜索 GitHub':'联网搜索并推荐'}</button>
        </div>
      </form>
      <p className="hint">{offline?'联网搜索会将关键词发给 GitHub。可在模型设置中开启 AI 推荐。':
        '联网搜索会将搜索词发给 GitHub，并将需求和候选简介发给 '+(config.provider==='custom'?new URL(config.endpoint).host:services[config.provider][0])+'，最多调用两次模型，可能消耗额度。'}</p>
      <div className="ai-examples">{examples.map(([label,q,keywords])=><button key={label} onClick={()=>change(offline?keywords:q)}>{label}</button>)}</div>
    </div>
    {online?.revision===revision?<RepositoryResults key={online.id} query={draft.trim()} config={config}/>:query?<Recommendations key={revision+':'+query} query={query} items={items} actions={actions}/>:<>
      <div className="ai-help"><FileText size={20}/><div><strong>看懂项目与更新</strong><p>打开应用详情，选择「AI 解读」查看用途和上手建议，或在「更新日志」中查看摘要。</p></div></div>
      <div className="ai-help"><Monitor size={20}/><div><strong>{offline?'按关键词搜索':services[config.provider][0]+' · '+config.model}</strong><p>{offline?'试试 screen recorder 或 stars:>1000 language:Rust。':'从 GitHub 返回的前 8 个项目中推荐最多 3 个，并说明理由。'}也可离线查找目录中的 {items.length} 款应用。</p></div></div>
    </>}
  </div>
}

export function Brief({item,doc,release,translated}:{item:Item|MonthlyItem;doc?:Readme;release?:Release;translated?:string}) {
  const {config,revision}=useAssistant()
  const notes=release?.notes
  const text=notes||doc?.text||''
  const task=release?'notes':'project'
  const excerpts=release?noteDigest(translated||text):[]
  const input=documentInput(task,item,text)
  const rows='issue' in item ? [
    {label:'主要用途',text:item.description},
    {label:'主要功能',text:highlights(item).join('、')},
  ].filter(row=>row.text) : release?[]:localBrief(item)
  return <div className="ai-brief">
    <div className="section-top"><strong className="inline"><Sparkles size={16}/>{release?'更新摘要':'项目速览'}</strong><ModelButton/></div>
    {config.provider!=='offline'&&text.trim()&&<Ask key={revision+':'+input} task={task} input={input}/>}
    {release?<><small>GitHub Releases · {release.tag} · {translated?'译文':'原文'}摘录</small>
      {!excerpts.length&&<p>暂无可摘录的文字，请查看下方原文。</p>}
      {excerpts.map((line,i)=><p className="ai-excerpt" key={i}>{line}</p>)}</>:<>
      <small>{'issue' in item ? `来自《HelloGitHub》第 ${item.issue} 期` : '来自 Jithub 本地目录与使用指南'}</small>
      <dl>{rows.map(({label,text})=><div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
    </>}
    {!release&&config.provider!=='offline'&&!text.trim()&&<p className="hint">读取到 README 后可使用模型解读，也可在项目介绍中检查加载状态。</p>}
    {config.provider==='offline'&&<p className="hint">离线模式未调用模型。可在模型设置中启用{release?'中文更新摘要':' README 解读'}。</p>}
  </div>
}
