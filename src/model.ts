import { autoCategories, type CategoryId } from './upstream/categories.ts'
import summaries from './summaries.json' with { type: 'json' }
import { searchIndex } from './search.ts'
export { query } from './search.ts'
import type { App } from './upstream/types.ts'

type Entry = App & {github?:boolean;community?:string;practical?:string;access?:string;title?:string;summary?:string;localCategory?:CategoryId;manifest?:string}
export type Catalog = { generatedAt: string; apps: Entry[]; platforms: Record<string, Platform[]> }
export type Platform = 'windows' | 'macos'
export const platformLabel = {windows:'Windows', macos:'macOS'}
export const manager = {windows:'WinGet', macos:'Homebrew'}
export type Machine = { platform: Platform; arch: string; directory: string; defaultDirectory: string; packages: Record<string, string> }
export type Transfer = {
  id: number; repo: string; name: string; size: number; done: number; created: number; digest: string
  tag: string; expected: string | null; mirror: boolean; attempt: number
  status: 'queued'|'paused'|'downloading'|'complete'|'failed'|'cancelled'; message: string
}
export type TextRange = [start: number, end: number]
export type Translations = Record<string, string>
export type Readme = { text: string; path: string; stale: boolean; truncated: boolean; revision: string; translations: Translations }
export type Asset = { name: string; size: number; digest?: string | null; mirror: string | null }
export type DownloadSource = 'github' | 'mirror'
export type Release = { tag: string; notes: string; notesRevision: string; notesTranslations: Translations; published: string; assets: Asset[]; held: boolean; fallback:boolean; status: string }
export type Charts = { entries: Record<string, { stars:number; pushedAt:string; at:number }>; checked:number; next:number; warning:string }
export type Project = { repo:string; category:string; summary:string }
export type MonthlyInfo = { stars:number|null; license:string; topics:string[]; tag:string; notes:string; published:string }
export type MonthlyItem = Pick<Item,'fullName'|'title'|'summary'|'description'|'topics'> & { issue:number; info?:MonthlyInfo }
export type Issue = { number:number; projects:Project[] }
export type Monthly = { checked:number; issues:Issue[] }
export type Startup = { charts:Charts; monthly:Monthly; catalog: Catalog; saved: string[]; history: Transfer[]; machine: Machine }
export type Item = Entry & { projectIssue?: number; title: string; summary: string; groups: CategoryId[]; search: ReturnType<typeof searchIndex> }
export type SortMode = 'stars'|'name'|'recent'
export const labels: Record<CategoryId,string> = {
  ai:'人工智能', developer:'开发工具', media:'影音播放', productivity:'效率办公', privacy:'安全隐私', system:'系统工具',
  servers:'服务器', network:'网络传输', communication:'聊天社交', graphics:'图形设计', reading:'阅读资讯', games:'游戏娱乐', other:'其他应用',
}
const titles: Record<string,[string,string,CategoryId]> = {
  'iina/iina':['IINA','为 Mac 设计的视频和音乐播放器','media'],
  'exelban/stats':['Stats','在菜单栏查看 CPU、内存和网络状态','system'],
  'utmapp/UTM':['UTM','在 Mac 上运行虚拟机','system'],
  'p0deje/Maccy':['Maccy','快速搜索和粘贴剪贴板历史','productivity'],
  'MonitorControl/MonitorControl':['MonitorControl','调节外接显示器亮度和音量','system'],
  'pqrs-org/Karabiner-Elements':['Karabiner-Elements','自定义键盘映射和组合键','system'],
  'CodeEditApp/CodeEdit':['CodeEdit','为 macOS 开发的代码编辑器','developer'],
  'Homebrew/brew':['Homebrew','在终端安装和管理软件包','developer'],
  'microsoft/PowerToys':['PowerToys','微软出品的 Windows 效率工具集','system'],
  'Genymobile/scrcpy':['scrcpy','在电脑上投屏并控制安卓设备','network'],
  'rustdesk/rustdesk':['RustDesk','支持自建服务的远程桌面','network'],
  'microsoft/terminal':['Windows Terminal','支持多标签和分屏的现代终端','developer'],
  'clash-verge-rev/clash-verge-rev':['Clash Verge Rev','跨平台网络代理客户端','network'],
  '2dust/v2rayN':['v2rayN','支持多种协议的代理客户端','network'],
  'ventoy/Ventoy':['Ventoy','用一个 U 盘启动多个系统镜像','system'],
  'alacritty/alacritty':['Alacritty','支持 GPU 加速的终端模拟器','developer'],
  'marktext/marktext':['MarkText','简洁的 Markdown 所见即所得编辑器','productivity'],
  'PowerShell/PowerShell':['PowerShell','跨平台命令行与自动化脚本环境','developer'],
  'unslothai/unsloth':['Unsloth','在本地训练和运行大语言模型','ai'],
  'Raphire/Win11Debloat':['Win11Debloat','调整 Windows 预装应用和系统设置','system'],
  'netdata/netdata':['Netdata','实时监控系统与服务性能','servers'],
  'usememos/memos':['Memos','轻量的自托管笔记服务','productivity'],
  'tw93/Pake':['Pake','将网页打包为桌面应用','developer'],
  'team-spotube/spotube':['Spotube','跨平台开源音乐播放器','media'],
  'siyuan-note/siyuan':['思源笔记','本地优先的个人知识管理工具','productivity'],
  'pbatard/rufus':['Rufus','快速创建可启动的 USB 驱动器','system'],
  'webadderallorg/Recordly':['Recordly','录制屏幕并编辑演示视频','media'],
  'FreeCAD/FreeCAD':['FreeCAD','参数化三维建模与工程制图','graphics'],
  'qier222/YesPlayMusic':['YesPlayMusic','简洁的第三方网易云音乐播放器','media'],
  'GopeedLab/gopeed':['Gopeed','支持多种协议的高速下载工具','network'],
  'Devolutions/UniGetUI':['UniGetUI','统一管理多种软件包管理器','system'],
  'ayangweb/BongoCat':['BongoCat','跟随键鼠动作敲击的桌面猫咪','games'],
  'super-productivity/super-productivity':['Super Productivity','任务规划、专注计时与时间追踪','productivity'],
  'brave/brave-browser':['Brave','注重隐私保护的网页浏览器','privacy'],
  'wavetermdev/waveterm':['Wave Terminal','集成编辑器和文件预览的终端','developer'],
  'lively-community/lively':['Lively Wallpaper','将视频、动图和网页设为动态壁纸','system'],
  'moonlight-stream/moonlight-qt':['Moonlight','把电脑游戏串流到其他设备','games'],
  'amir1376/ab-download-manager':['AB Download Manager','多线程下载与队列管理','network'],
  'eythaann/Seelen-UI':['Seelen UI','自定义桌面、任务栏与窗口布局','system'],
  'Foundry376/Mailspring':['Mailspring','统一管理多个邮箱','communication'],
  'Flow-Launcher/Flow.Launcher':['Flow Launcher','用键盘快速查找文件和启动应用','productivity'],
  'streetwriters/notesnook':['Notesnook','支持端到端加密的笔记应用','productivity'],
  'dail8859/NotepadNext':['Notepad Next','跨平台的纯文本与代码编辑器','developer'],
  'AutoHotkey/AutoHotkey':['AutoHotkey','快捷键和桌面自动化脚本','productivity'],
  'PrismLauncher/PrismLauncher':['Prism Launcher','管理游戏实例、模组和整合包','games'],
  'ramensoftware/windhawk':['Windhawk','定制 Windows 的外观和操作方式','system'],
  'yang991178/fluent-reader':['Fluent Reader','简洁的桌面 RSS 阅读器','reading'],
  'xanderfrangos/twinkle-tray':['Twinkle Tray','从系统托盘调节多台显示器亮度','system'],
  'WinMerge/winmerge':['WinMerge','比较和合并文件与文件夹','developer'],
  'AutoDarkMode/Windows-Auto-Night-Mode':['Auto Dark Mode','按时间切换 Windows 深浅色主题','system'],
  'sxyazi/yazi':['Yazi','用 Rust 编写的终端文件管理器','developer'],
  'TriliumNext/Trilium':['Trilium Notes','用树状笔记整理知识','productivity'],
  'pear-devs/pear-desktop':['Pear Desktop','桌面音乐播放器','media'],
  'WerWolv/ImHex':['ImHex','可视化十六进制编辑器','developer'],
}

const byRepo = new Map(Object.entries(titles).map(([id,value])=>[id.toLowerCase(),value]))
export const catalogTitle = (repo: string) => byRepo.get(repo.toLowerCase())?.[0] ?? repo.split('/')[1]
const descriptions: Record<string,string> = summaries

export function prepare(apps:Entry[], platform:Platform = 'windows'):Item[]{
  return apps.filter(a=>a.downloads?.[platform]?.file || (a.github && a.access)).map(a=>{
    const id=a.fullName.toLowerCase(), entry=byRepo.get(id)
    const title=entry?.[0] ?? a.title ?? a.name
    const summary=entry?.[1] ?? descriptions[id] ?? a.summary ?? a.description
    const group=entry?.[2] ?? a.localCategory ?? (a.manifest?a.categories?.[0]:undefined)
    const groups=group && Object.hasOwn(labels,group) ? [group] : autoCategories(a)
    const search=searchIndex(a,title,summary,groups.map(c=>labels[c]))
    return {...a,projectIssue:undefined,title,summary,groups,search}
  })
}
export function withCharts(catalog:Catalog, charts:Charts){
  const generatedAt=Date.parse(catalog.generatedAt)
  return catalog.apps.map(a=>{
    const stats=charts.entries[a.fullName.toLowerCase()]
    if(!stats||(!a.manifest && stats.at*1000<generatedAt))return a
    return {...a,stars:stats.stars,pushedAt:stats.pushedAt}
  })
}
function stableVersion(value?:string){
  const match=value?.trim().match(/^v?(\d+(?:\.\d+){1,4})(?:\+[0-9a-z-]+(?:\.[0-9a-z-]+)*)?$/i)
  const parts=match?.[1].split('.').map(Number)
  return parts?.every(Number.isSafeInteger)?parts:undefined
}
export function compareVersions(local?:string,remote?:string){
  const a=stableVersion(local),b=stableVersion(remote)
  if(!a||!b)return undefined
  for(let i=0;i<Math.max(a.length,b.length);i++){
    const d=(a[i]??0)-(b[i]??0)
    if(d)return Math.sign(d)
  }
  return 0
}
export function newer(local:string,remote:string|undefined){
  return compareVersions(local,remote)===-1
}
export const hot=(n:number)=>n>=1000?`${+(n/1000).toFixed(1)}k`:String(n)
export function bytes(n:number){
  if(n<1024)return `${n} B`
  const i=Math.min(3,Math.floor(Math.log(n)/Math.log(1024)))
  return `${+(n/1024**i).toFixed(1)} ${['B','KB','MB','GB'][i]}`
}
export const active=(t:Transfer)=>t.status==='queued'||t.status==='downloading'
export function updateTransfer(history:Transfer[], release?:{file:string;size:number;sha256:string}){
  if(!release || !/(-Setup\.exe|-macos-(arm64|x64)\.dmg)$/.test(release.file))return undefined
  const stem=release.file.slice(0,-4)
  return history.find(t=>{
    if(t.repo!=='@jithub' || t.size!==release.size)return false
    if(t.status!=='complete')return t.name===release.file
    const sameName=t.name===release.file || (t.name.startsWith(stem) && t.name.endsWith(release.file.slice(-4)) && /^ \([1-9]\d{0,2}\)$/.test(t.name.slice(stem.length,-4)))
    return sameName && t.done===t.size && t.digest===release.sha256
  })
}
export function putTransfer(old:Transfer[],t:Transfer){
  const found=old.find(a=>a.id===t.id)
  if(found && (found.attempt??0) > (t.attempt??0))return old
  const same=found?.attempt===t.attempt
  if(same && found && !active(found) && !(found.status==='paused' && t.status==='cancelled'))return old
  if(same && found?.status==='downloading'){
    if(t.status==='queued')return old
    // A source switch starts a new file at zero. Ignore late chunks from the first attempt.
    if(t.status==='downloading' && (found.message===t.message ? t.done<found.done : !t.message))return old
  }
  return [t,...old.filter(a=>a.id!==t.id)].sort((a,b)=>b.id-a.id)
}
