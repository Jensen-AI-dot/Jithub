import {setupJson, type SetupList} from './setupLists.ts'
import {invoke, isTauri} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import type {Asset,Charts,Catalog,DownloadSource,Monthly,MonthlyInfo,Startup,Transfer,Release,Readme,TextRange,Translations} from './model.ts'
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
const previewLists = 'preview.setupLists'
export async function getSetupLists(): Promise<SetupList[]> {
  if (desktop) return invoke('get_setup_lists')
  return JSON.parse(localStorage.getItem(previewLists) ?? '[]')
}
export async function saveSetupList(id: number | null, name: string, repos: string[]): Promise<SetupList> {
  if (desktop) return invoke('save_setup_list',{id,name,repos})
  const lists = await getSetupLists()
  const saved = {id:id ?? Date.now(),name,repos}
  localStorage.setItem(previewLists,JSON.stringify(id === null ? [...lists,saved] : lists.map(l => l.id === id ? saved : l)))
  return saved
}
export async function deleteSetupList(id: number) {
  if (desktop) return invoke<void>('delete_setup_list',{id})
  localStorage.setItem(previewLists,JSON.stringify((await getSetupLists()).filter(l => l.id !== id)))
}
export async function exportSetupList(list: SetupList): Promise<string> {
  if (desktop) return invoke('export_setup_list',{id:list.id})
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([setupJson(list)],{type:'application/json'}))
  link.download = 'Jithub-' + list.id + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),1000)
  return link.download
}
export type Check = { source:'github'|'modelscope'; available:boolean; release:{version:string;target:string;file:string;size:number;sha256:string;publishedAt:string;notes:string} }
export const checkUpdate=()=>call<Check>('check_update')
export const downloadUpdate=(sha256:string)=>invoke<Transfer>('download_update',{sha256})
export const installUpdate=(id:number)=>invoke<void>('install_update',{id})
export const refreshCharts=(manual:boolean)=>call<Charts>('refresh_charts',{manual})
export const sync=()=>call<Catalog>('sync_catalog')
export const refreshMonthly=()=>call<Monthly>('refresh_monthly')
export const monthlyInfo=(number:number,repo:string)=>call<MonthlyInfo>('monthly_info',{number,repo})
export const monthlyDocument=(number:number,repo?:string)=>call<Readme>('monthly_document',{number,repo:repo??null})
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
export const changeDownloadDirectory=(reset:boolean)=>invoke<string|null>('change_download_directory',{reset})
export const reveal=(id?:number)=>call<void>('reveal',{id:id??null})
export async function transfers(callback:(entry:Transfer,replay?:boolean)=>void){
  if(desktop)return listen<Transfer>('transfer',e=>callback(e.payload))
  const stream=new EventSource('/__jithub/events')
  stream.onmessage=event=>callback(JSON.parse(event.data))
  // Reconcile completions missed during a tab reload or a disconnected stream.
  stream.onopen=()=>void call<Transfer[]>('history').then(entries=>entries.forEach(t=>callback(t,true))).catch(()=>{})
  return ()=>stream.close()
}
type GithubRow = {full_name:string;description:string|null;stargazers_count:number;language:string|null;topics:string[];pushed_at:string|null;archived:boolean}
type PublicRepository = GithubRow & {forks_count:number;license:{spdx_id:string|null}|null}
type PublicDocument = Readme & {translationKey:string}
type PublicRelease = {tag_name:string;published_at:string;document:PublicDocument|null;assets:Asset[];held:boolean}
export const publicIcon=(repo:string,cached:boolean)=>call<string|null>('public_icon',{repo,cached})
export const publicRepository=(repo:string)=>call<PublicRepository>('public_repository',{repo})
export const publicReadme=(repo:string)=>call<PublicDocument>('public_readme',{repo})
export const publicRelease=(repo:string)=>call<PublicRelease|null>('public_release',{repo})
export async function findRepositories(query:string){
  const rows=await call<GithubRow[]>('find_repositories',{query})
  return rows.map(({full_name,description,stargazers_count,...meta})=>({
    fullName:full_name,title:full_name.split('/')[1],summary:description??'',stars:stargazers_count,...meta,
  }))
}
export type Repository = Awaited<ReturnType<typeof findRepositories>>[number]
export function searchGithub(query:string):Promise<void>{
  if(desktop)return invoke('search_github',{query})
  window.open(`https://github.com/search?type=repositories&q=${encodeURIComponent(query)}`,'_blank','noopener,noreferrer')
  return Promise.resolve()
}
export function github(repo:string,releases=false):Promise<void>{
  if(desktop)return invoke('github',{repo,releases})
  window.open(`https://github.com/${repo}${releases?'/releases':''}`,'_blank','noopener,noreferrer');return Promise.resolve()
}

export function loadAISettings(){
  return invoke<import('./assistant').Config|null>('load_ai_settings')
}
export function saveAISettings(settings:import('./assistant').Config){
  return invoke<void>('save_ai_settings',{settings})
}
export function askAI(request:import('./assistant').Config & {task:import('./assistant').Task;input:string}){
  if(!desktop)throw Error('请通过 Jithub 桌面程序调用模型')
  return invoke<string>('ask_ai',{request})
}
