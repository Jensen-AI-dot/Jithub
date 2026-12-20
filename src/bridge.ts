import {invoke, isTauri} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import type {Charts,Catalog,DownloadSource,Monthly,Startup,Transfer,Release,Readme,TextRange,Translations} from './model.ts'
import type {Inventory,Operation} from './software.ts'

export const desktop=isTauri()
async function call<T>(cmd:string,args:Record<string,unknown>={}):Promise<T>{
  if(desktop)return invoke<T>(cmd,args)
  if(!import.meta.env.DEV)throw Error('请通过 Jithub 桌面程序启动')
  const response=await fetch('/__jithub/call',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cmd,...args})})
  if(!response.ok)throw Error('无法连接 Jithub 预览服务')
  const result=await response.json()
  if(result.error)throw result.error
  return result.data
}
export async function start():Promise<Startup>{
  const state=await call<Startup>('startup')
  if(!desktop)state.saved=JSON.parse(localStorage.getItem('preview.saved')??'[]')
  return state
}
export function favorite(repo:string,saved:boolean,prior:string[]):Promise<string[]>{
  if(desktop)return invoke('favorite',{repo,saved})
  const list=saved?[repo,...prior]:prior.filter(x=>x!==repo)
  localStorage.setItem('preview.saved',JSON.stringify(list));return Promise.resolve(list)
}
export type Check = { source:'github'|'modelscope'; available:boolean; release:{version:string;target:string;file:string;size:number;sha256:string;publishedAt:string;notes:string} }
export const checkUpdate=()=>call<Check>('check_update')
export const downloadUpdate=(sha256:string)=>invoke<Transfer>('download_update',{sha256})
export const installUpdate=(id:number)=>invoke<void>('install_update',{id})
export const refreshCharts=(manual:boolean)=>call<Charts>('refresh_charts',{manual})
export const sync=()=>call<Catalog>('sync_catalog')
export const refreshMonthly=()=>call<Monthly>('refresh_monthly')
export const monthlyIcons=(repos:string[])=>call<Record<string,string>>('monthly_icons',{repos})
export async function openMonthly(number:number,repo?:string):Promise<void>{
  if(desktop)return invoke('open_monthly',{number,repo:repo??null})
  const path=repo??`521xueweihan/HelloGitHub/blob/master/content/HelloGitHub${number}.md`
  window.open(`https://github.com/${path}`,'_blank','noopener,noreferrer')
}
export const installed=()=>invoke<Inventory>('installed')
export const manage=(repo:string,operation:Operation,version?:string)=>invoke<void>('manage',{repo,operation,version:version??null})
export const release=(repo:string)=>call<Release>('release',{repo})
export const readme=(repo:string)=>call<Readme>('readme',{repo})
export const translateReadme=(repo:string,revision:string,ranges:TextRange[])=>call<Translations>('translate_readme',{repo,revision,ranges})
export const translateNotes=(repo:string,revision:string,ranges:TextRange[])=>call<Translations>('translate_notes',{repo,revision,ranges})
export const download=(repo:string,name:string,source:DownloadSource)=>call<Transfer>('download',{repo,name,source})
export const removeTransfer=(id:number)=>call<void>('remove_transfer',{id})
export const pause=(id:number)=>call<void>('pause',{id})
export const resumeDownload=(id:number,source?:DownloadSource)=>call<Transfer>('resume_download',{id,source})
export const cancel=(id:number)=>call<void>('cancel',{id})
export const reveal=(id?:number)=>call<void>('reveal',{id:id??null})
export async function transfers(callback:(entry:Transfer,replay?:boolean)=>void){
  if(desktop)return listen<Transfer>('transfer',e=>callback(e.payload))
  const stream=new EventSource('/__jithub/events')
  stream.onmessage=event=>callback(JSON.parse(event.data))
  // Reconcile completions missed during a tab reload or a disconnected stream.
  stream.onopen=()=>void call<Transfer[]>('history').then(entries=>entries.forEach(t=>callback(t,true))).catch(()=>{})
  return ()=>stream.close()
}
export function searchGithub(query:string):Promise<void>{
  if(desktop)return invoke('search_github',{query})
  window.open(`https://github.com/search?type=repositories&q=${encodeURIComponent(query)}`,'_blank','noopener,noreferrer')
  return Promise.resolve()
}
export function github(repo:string,releases=false):Promise<void>{
  if(desktop)return invoke('github',{repo,releases})
  window.open(`https://github.com/${repo}${releases?'/releases':''}`,'_blank','noopener,noreferrer');return Promise.resolve()
}
