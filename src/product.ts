import type { Item, Platform } from './model.ts'
import { keywords } from './keywords.ts'

const features: Record<string,string[]> = {
  'microsoft/powertoys':['窗口分区','屏幕取色','批量重命名'],
  'rustdesk/rustdesk':['远程桌面','文件传输','自建服务'],
  'siyuan-note/siyuan':['双向链接','知识库','本地笔记'],
  'flow-launcher/flow.launcher':['快速启动','文件搜索','插件扩展'],
  'gopeedlab/gopeed':['多协议下载','磁力链接','下载队列'],
  'qier222/yesplaymusic':['音乐播放','歌单管理','歌词显示'],
  'microsoft/terminal':['多标签终端','窗格拆分','配置文件'],
  'viarotel-org/escrcpy':['安卓投屏','键鼠控制'],
  'barry-ran/qtscrcpy':['安卓投屏','键鼠控制'],
  'ersinkoc/phonebox':['手机触控面板','桌面控制'],
  'unslothai/unsloth':['模型微调','本地运行'],
  'canonical/multipass':['虚拟机','Ubuntu 环境'],
  'insidegui/virtualbuddy':['虚拟机','macOS 环境'],
  'mpvnet-player/mpv.net':['视频播放','音乐播放'],
  'genymobile/scrcpy':['安卓投屏','键鼠控制','屏幕录制'],
  'team-spotube/spotube':['音乐播放','歌单管理'],
  'localsend/localsend':['文件传输','局域网互传','发送文字'],
  'sharex/sharex':['屏幕截图','屏幕录制','图片标注'],
  'mg-chao/snow-shot':['屏幕截图','屏幕录制','文字识别'],
  'obsproject/obs-studio':['屏幕录制','直播推流','多场景切换'],
  'freecad/freecad':['参数化建模','草图约束','工程制图'],
  'pbatard/rufus':['启动盘制作','写入系统镜像'],
  'marktext/marktext':['Markdown 编辑','实时预览','专注写作'],
  'ql-win/quicklook':['空格预览','文件浏览'],
  'keepassxreboot/keepassxc':['密码管理','密码生成','本地数据库'],
  'peazip/peazip':['文件压缩','解压归档','加密压缩包'],
  'clsid2/mpc-hc':['视频播放','加载字幕','切换音轨'],
  'lively-community/lively':['动态壁纸','视频壁纸','多屏设置'],
  'iina/iina':['视频播放','加载字幕','画中画'],
  'p0deje/maccy':['剪贴板历史','搜索复制内容','固定常用条目'],
  'exelban/stats':['系统监控','菜单栏组件','网络流量'],
  'monitorcontrol/monitorcontrol':['亮度调节','音量控制','多屏设置'],
  'utmapp/utm':['虚拟机','系统模拟'],
  'pqrs-org/karabiner-elements':['键盘映射','组合键定制'],
  'codeeditapp/codeedit':['代码编辑','项目导航'],
  'homebrew/brew':['软件包管理','命令行安装'],
  'tisfeng/easydict':['划词翻译','文字识别','词典查询'],
}

const topics: Record<string,string> = {
  screenshot:'屏幕截图', 'screen-recorder':'屏幕录制', 'screen-recording':'屏幕录制',
  'image-annotation':'图片标注', 'color-picker':'屏幕取色', 'video-editor':'视频剪辑',
  'clipboard-manager':'剪贴板历史', 'video-player':'视频播放','music-player':'音乐播放',
  'file-sharing':'文件传输','file-manager':'文件管理','remote-desktop':'远程桌面',
  'note-taking':'笔记记录', 'knowledge-base':'知识库', 'markdown-editor':'Markdown 编辑',
  'image-viewer':'图片浏览', 'image-editor':'图片编辑', 'image-compression':'图片压缩',
  'code-editor':'代码编辑', 'password-manager':'密码管理', 'terminal-emulator':'终端模拟器',
  'window-manager':'窗口管理', 'dynamic-wallpaper':'动态壁纸',
  'virtual-machines':'虚拟机', 'package-manager':'软件包管理', 'system-monitor':'系统监控',
  'rss-reader':'RSS 阅读', 'ebook-reader':'电子书阅读', 'pdf-reader':'PDF 阅读',
  ocr:'文字识别', 'speech-to-text':'语音识别', 'text-to-speech':'语音合成',
  'video-downloader':'视频下载', 'download-manager':'下载管理', 'live-streaming':'直播推流',
  'screen-mirroring':'屏幕镜像', 'task-manager':'任务管理', 'time-tracking':'时间追踪',
  'mind-map':'思维导图', 'database-client':'数据库客户端', 'sql-client':'SQL 客户端',
  'game-launcher':'游戏启动器', 'messaging':'即时通讯', 'email-client':'邮件客户端',
  'text-editor':'文本编辑', 'pdf-editor':'PDF 编辑', 'ad-blocker':'广告过滤',
}

export function highlights(item: Pick<Item, 'fullName'|'topics'>) {
  return features[item.fullName.toLowerCase()] ??
    [...new Set(item.topics.map(t=>topics[t]).filter(t=>typeof t==='string'))].slice(0,3)
}

export function similar(item: Pick<Item, 'fullName'|'summary'|'topics'>, items: Item[]) {
  const tags = highlights(item)
  const purposes = new Set(keywords(item.fullName.toLowerCase(),item.summary))
  return items.filter(a=>a.fullName!==item.fullName).map(app=>{
    const other = highlights(app)
    const shared = other.filter(t=>tags.includes(t)).length
    const primary = tags.length && other[0]===tags[0]
    const uses = app.search.phrases.filter(p=>purposes.has(p.text)).length
    const score = shared*3 + (primary?2:0) + Math.min(uses,3)
    return {app,score}
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score || b.app.stars-a.app.stars)
    .slice(0,3).map(x=>x.app)
}

const supported: Partial<Record<Platform,Record<string,string>>> = {
  windows:{
    'microsoft/powertoys':'Windows 10 版本 2004（内部版本 19041）及以上，或 Windows 11',
    'localsend/localsend':'Windows 10 及以上',
    'lively-community/lively':'安装版需 Windows 10 版本 1903 及以上',
    'obsproject/obs-studio':'Windows 10 或 11，显卡需兼容 DirectX 10.1',
    'genymobile/scrcpy':'手机需 Android 5.0 及以上',
  },
  macos:{
    'iina/iina':'macOS 12 及以上',
    'p0deje/maccy':'macOS 14 及以上',
    'exelban/stats':'macOS 12 及以上正式版',
    'utmapp/utm':'macOS 12 及以上',
    'tisfeng/easydict':'当前版本需 macOS 13 及以上',
    'monitorcontrol/monitorcontrol':'完整功能需 macOS 11 及以上',
    'tw93/miaoyan':'macOS 12 及以上',
  },
}
export const requirements = (repo:string, platform:Platform) => supported[platform]?.[repo.toLowerCase()]

export function packageInfo(file:string) {
  const name=file.toLowerCase()
  const formats: Record<string,string> = {
    msi:'MSI 安装包', msix:'MSIX 应用包', msixbundle:'MSIX 应用包',
    appx:'AppX 应用包', appxbundle:'AppX 应用包', dmg:'DMG 磁盘映像', pkg:'PKG 安装包',
    zip:'ZIP 压缩包', exe:/setup|installer|[-_.]install\b/.test(name)?'EXE 安装包':'EXE 可执行文件',
  }
  const ext=name.split('.').pop() ?? ''
  const portable=/(?:^|[-_. ])portable(?:[-_. ]|$)/.test(name)
  const kind=(portable?'便携版 · ':'')+(formats[ext]??'发布文件')
  const arm=/(?:^|[^a-z0-9])(?:aarch64|arm[-_]?64e?|apple[-_]?silicon|silicon)(?![a-z0-9])/.test(name)
  const intel=/(?:^|[^a-z0-9])(?:x86[-_.]?64|amd64|x64|intel|win64|windows-64|macos-64)(?![a-z0-9])/.test(name)
  const arch=/(?:^|[-_. ])universal2?\b/.test(name)||arm&&intel?'通用':arm?'ARM64':intel?'x64':
    /(?:^|[-_. ])(?:win32|i[36]86|x86)(?![a-z0-9])/.test(name)?'x86':''
  return {kind,arch}
}

export const imageAllowed=(url:string)=>/^https:\/\/(raw\.githubusercontent\.com|user-images\.githubusercontent\.com|github\.com\/user-attachments|private-user-images\.githubusercontent\.com)\//.test(url)
export function screenshots(urls?:string[]) {
  return [...new Set(urls?.filter(url=>typeof url==='string'&&imageAllowed(url)))]
}
