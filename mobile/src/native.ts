import { invoke,isTauri } from '@tauri-apps/api/core'
import type {Release} from './domain'
export const native=isTauri()
export type Job={id:string,source:string,version:string,total:number,bytes:number,status:'running'|'paused'|'done'|'failed'|'verifying',message?:string}
export type Snapshot={
  jobs:Job[], installed:Record<string,{code:number,version:string,updated:number}>, total:number,free:number,
  sdk:number,cache:number, releases:Record<string,Release>, synced:number
}
export const empty:Snapshot={jobs:[],installed:{},total:0,free:0,sdk:100,cache:0,releases:{},synced:0}
export function command<T=void>(action:string,args:Record<string,unknown>={}){
  return invoke<T>('android',{payload:{action,...args}})
}
export async function share(title:string,url:string){
  if(native)return command('share',{title,url})
  if(navigator.share)return navigator.share({title,url})
  await navigator.clipboard.writeText(url)
  return '已复制链接'
}
