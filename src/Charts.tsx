import {useCallback, useEffect, useRef, useState} from 'react'
import {RefreshCw} from 'lucide-react'
import {refreshCharts} from './bridge'
import type {Charts, Item} from './model'

export function useCharts(initial:Charts){
  const [data,setData]=useState(initial)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const pending=useRef(false)
  const refresh=useCallback(async(manual=false)=>{
    if(pending.current)return
    pending.current=true
    setBusy(true)
    try {
      const result=await refreshCharts(manual)
      setData(result)
      setError('')
    }catch{setError('刷新失败，已保留本地排行')}
    finally{pending.current=false;setBusy(false)}
  },[])
  useEffect(()=>{
    const auto=()=>{if(!document.hidden && Date.now()>=Math.max(data.next, data.checked+300)*1000)void refresh()}
    auto()
    const timer=window.setInterval(auto,30_000)
    document.addEventListener('visibilitychange',auto)
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',auto)}
  },[data,refresh])
  return {data,busy,error,refresh}
}
export type ChartState=ReturnType<typeof useCharts>
export function ChartStatus({chart,items}:{chart: ChartState;items:Item[]}){
  const {busy,data,error,refresh}=chart
  const [now,setNow]=useState(()=>Date.now())
  useEffect(()=>{
    setNow(Date.now())
    const remaining=data.next*1000-Date.now()
    if(remaining>0){const id=window.setTimeout(()=>setNow(Date.now()),remaining+100);return ()=>window.clearTimeout(id)}
  },[data.next])
  const waiting=now<data.next*1000
  const stamps=items.map(a=>data.entries[a.fullName.toLowerCase()]?.at||0)
  const latest=Math.max(0,...stamps)
  const count=stamps.filter(t=>t>0).length
  const recent=stamps.filter(t=>t===data.checked && t>0).length
  const date=latest ? new Date(latest*1000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}) : ''
  return <div className="chart-update">
    <span className="muted" role="status">{busy?'正在更新 GitHub 星标…':error||data.warning||(latest?'上次更新 '+date:'按目录星标排序')}
      {!busy&&latest>0&&recent<items.length&&` · 本轮 ${recent} 个，已覆盖 ${count}/${items.length}`}</span>
    <button className="link" disabled={busy||waiting} title={waiting?'为避免 GitHub 限流，稍后可再次刷新':'从 GitHub 更新星标'} onClick={()=>void refresh(true)}><RefreshCw size={15} className={busy?'spin':''}/>刷新热榜</button>
  </div>
}
