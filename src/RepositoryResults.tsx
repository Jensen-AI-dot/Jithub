import {useEffect, useState} from 'react'
import {ArrowRight, Copy, LoaderCircle, Star} from 'lucide-react'
import {openRepository} from './repository'
import {RepositoryIcon} from './RepositoryIcon'
import {askAI, findRepositories, type Repository} from './bridge'
import {rankedMatches, searchInput, type Config} from './assistant'

type Hit = {item:Repository;reason?:string}

export function RepositoryCard({item,reason}:Hit) {
  const [copy,setCopy]=useState('复制仓库地址')
  const url='https://github.com/'+item.fullName
  return <article>
    <button className="ai-open" onClick={()=>openRepository(item.fullName)} aria-label={'查看 '+item.fullName+' 详情'}>
      <RepositoryIcon repo={item.fullName}/><strong>{item.fullName}</strong>
    </button>
    <small className="inline repo-stars"><Star size={14}/>{item.stars.toLocaleString()}</small>
    {reason&&<p className="repo-reason">{reason}</p>}
    <p>{item.summary||'该项目暂无简介'}</p>
    <small className="repo-info">{[item.language,item.pushed_at?.slice(0,10),item.archived?'已归档':''].filter(Boolean).join(' · ')}</small>
    {item.topics.length>0&&<small className="repo-info">{item.topics.slice(0,5).join(' · ')}</small>}
    <div className="inline repo-info">
      <button className="link" onClick={()=>openRepository(item.fullName)}>查看详情 <ArrowRight size={14}/></button>
      <button className="link" onClick={async()=>{
        try {await navigator.clipboard.writeText(url);setCopy('已复制')}
        catch {setCopy(url)}
      }}><Copy size={14}/>{copy}</button>
    </div>
  </article>
}

export function RepositoryResults({query,config}:{query:string;config:Config}) {
  const [stage,setStage]=useState('正在搜索 GitHub…')
  const [warning,setWarning]=useState('')
  const [terms,setTerms]=useState('')
  const [hits,setHits]=useState<Hit[]>([])
  const [picks,setPicks]=useState<Hit[]>([])
  const [all,setAll]=useState(false)
  useEffect(()=>{
    let cancelled=false
    async function search() {
      const ai=config.provider!=='offline'
      let keywords=query.replace(/\s+/g,' ')
      if (ai && (/\p{Script=Han}/u.test(query) || query.split(/\s+/).length>5) && !/\w+:\S/.test(query)) {
        setStage('正在提炼搜索词…')
        try {
          keywords=await askAI({...config,task:'keywords',input:JSON.stringify({task:'keywords',query})})
        } catch(e) {
          if (cancelled) return
          setWarning('提炼搜索词失败，已改用原文搜索。'+String(e))
        }
      }
      if (cancelled) return
      setTerms(keywords)
      setStage('正在搜索 GitHub…')
      const results=await findRepositories(keywords)
      if (cancelled) return
      const candidates=results.map(item=>({item,reason:''}))
      setHits(candidates)
      if (ai && candidates.length) {
        setStage('正在筛选推荐并生成中文理由…')
        const answer=await askAI({...config,task:'search',input:searchInput(query,candidates)})
        if (!cancelled) setPicks(rankedMatches(answer,candidates))
      }
    }
    const timer=setTimeout(()=>{
      search().catch(e=>{if (!cancelled) setWarning(String(e))})
        .finally(()=>{if (!cancelled) setStage('')})
    },0)
    return ()=>{cancelled=true;clearTimeout(timer)}
  },[query,config])
  const curated=picks.length>0&&!all
  const list=curated?picks:hits
  return <>
    <div className="section-top"><h2>{curated?'AI 推荐':'GitHub 搜索结果'} <small>{list.length} 个项目</small></h2>
      {picks.length>0&&<button className="link" onClick={()=>setAll(!all)}>{all?'返回 AI 推荐':'查看全部 '+hits.length+' 个候选'}</button>}
    </div>
    {terms&&<p className="hint repo-terms">GitHub 公开仓库 · {terms}</p>}
    {stage&&<p className="inline" role="status"><LoaderCircle size={16} className="spin"/>{stage}</p>}
    {warning&&<p className="error" role="alert">{warning}</p>}
    {!stage&&!hits.length&&terms&&<p className="hint">未获得项目，可换用简短关键词重搜或查找本地目录。</p>}
    <div className="ai-results">{list.map(hit=><RepositoryCard key={hit.item.fullName} {...hit}/>)}</div>
  </>
}
