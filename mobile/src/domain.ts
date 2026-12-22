import bundled from './catalog.json' with {type:'json'}
import {pinyin} from 'pinyin-pro'

export type Item = (typeof bundled)[number]
export type Release = Item['sources'][number]
export const categories=['影音播放','效率办公','图片处理','阅读资讯','文件管理','网络工具','系统工具','隐私安全','桌面美化','社交通讯']
export const apps:Item[]=bundled
export const index=new Map(apps.map(a=>[a.id,a]))
export const byIds=(ids:string[])=>ids.map(id=>index.get(id)).filter((a):a is Item=>!!a)
export const sourceNames=['GitHub','F-Droid','IzzyOnDroid']
export const size=(bytes:number)=>bytes>1e9?(bytes/1e9).toFixed(1)+' GB':(bytes/1048576).toFixed(1)+' MB'
export const released=(a:Item)=>Math.max(...a.sources.map(s=>s.added))
export function updateFor(a:Item, installed:{code:number,version:string}, preferred:string|undefined){
  return a.sources.find(s=>{
    if((preferred&&s.source!==preferred)||s.version===installed.version)return false
    if(s.code)return s.code>installed.code
    // GitHub does not report Android versionCode. Only compare plain numeric releases.
    if(s.source!=='GitHub'||![s.version,installed.version].every(v=>/^\d+\.\d+\.\d+$/.test(v)))return false
    const current=installed.version.split('.').map(Number)
    const diff=s.version.split('.').map((v,i)=>Number(v)-current[i]).find(n=>n!==0)
    return diff!==undefined&&diff>0
  })
}
const spellings=new Map<string,string>()
export function search(q:string){
  const terms=q.toLowerCase().trim().split(/\s+/)
  if(!terms[0])return apps
  return apps.filter(a=>{
    const text=[a.name,a.pkg,a.keywords,a.tag,a.desc,categories[a.category]].join(' ').toLowerCase()
    return terms.every(t=>{
      if(text.includes(t))return true
      if(!/^[a-z]{2,}$/.test(t)||!a.curated)return false
      if(!spellings.has(a.id)){
        const han=[a.tag,categories[a.category],a.keywords].join(' ').replace(/[^\u4e00-\u9fff ]/g,'')
        const parts=pinyin(han,{type:'array',toneType:'none'})
        spellings.set(a.id, parts.join('')+' '+parts.map(p=>p[0]).join(''))
      }
      return spellings.get(a.id)!.includes(t)
    })
  }).sort((a,b)=>Number(b.name.toLowerCase()===terms[0])-Number(a.name.toLowerCase()===terms[0]))
}

const needs:[RegExp,string][]=[
  [/互传|传文件|文件传输|隔空投送|传照片|发送文件/,'localsend'],[/远程|控制电脑/,'rustdesk'],
  [/小说|电子书|epub|读书/,'readest'],[/管理文件|文件管理|解压/,'material'],[/音乐|听歌|歌曲/,'auxio'],
  [/播客/,'antenna'],[/视频|电影|字幕/,'vlc'],[/密码/,'keepass'],[/验证/,'aegis'],[/相机|拍照/,'camera'],
  [/修图|图片|压缩照片/,'image'],[/待办|提醒/,'tasks'],[/笔记|记录/,'joplin'],[/同步|网盘/,'nextcloud'],
  [/浏览器|上网/,'firefox'],[/聊天|通讯/,'element'],[/桌面|启动器/,'kiss'],[/终端|编程/,'termux'],
]
export function recommend(q:string){
  const direct=search(q)[0]
  const matched=needs.find(([pattern])=>pattern.test(q))
  return direct??(matched?index.get(matched[1]):undefined)
}
export const topics=[
  {name:'听见好音乐',intro:'从收藏的专辑到路上的播客，给每种听法选个合适的播放器。',items:['auxio','gram','antenna'],uses:['整理专辑','专心听歌','通勤听播客']},
  {name:'效率工具箱',intro:'记下灵感、列好清单，把资料随手传给另一台设备。',items:['joplin','tasks','localsend'],uses:['记录灵感','安排日程','跨设备分享']},
]
export function explain(a:Item){
  return a.id==='localsend'?[
    ['适合谁用？','经常在手机和电脑之间传原图、视频，又不想用网盘的人。'],
    ['第一次怎么用？','两台设备连上同一 Wi-Fi。','两边都打开 LocalSend。','选好文件，点对方的设备名，等待接收。'],
    ['找不到设备？','先确认两台设备在同一网络，再检查本地网络权限。']
  ]:[['能做什么？',a.desc],['如何获取？','选择下载来源，点「获取」。','下载校验通过后，在下载管理里点「安装」。'],['项目来源',a.project]]
}
