import { platformLabel, query, type Item } from './model.ts'
import { choices, matchTopic, optionFor, topics } from './alternatives.ts'
import { guides } from './guide.ts'
import { highlights, packageInfo } from './product.ts'

const tutorials = new Map(Object.entries(guides).map(([id,steps])=>[id.toLowerCase(),steps[0]]))
const reviewed = (item: Item) => topics.map(t=>optionFor(t,item)).find(Boolean)
const recommendation = (item: Item) => ({item,reason:reviewed(item)?.fit ?? item.summary})

export function localBrief(item: Item) {
  const rows = [{label:'主要用途',text:item.summary}]
  const features = highlights(item).filter(text=>!item.summary.includes(text))
  if (features.length) rows.push({label:'主要功能',text:features.join('、')})
  const guide = tutorials.get(item.fullName.toLowerCase())
  if (guide) rows.push({label:'如何上手',text:guide})
  const option = reviewed(item)
  if (option) {
    rows.push({label:'使用参考',text:option.language+' · 上手难度 · '+option.effort},{label:'迁移提醒',text:option.limit})
  }
  const files = (['windows','macos'] as const).flatMap(platform=>{
    const download = item.downloads?.[platform]
    if (!download?.file) return []
    return [platformLabel[platform]+' · '+packageInfo(download.name).kind]
  })
  if (files.length) rows.push({label:'目录文件',text:files.join('，')})
  if (item.license && item.license!=='NOASSERTION') rows.push({label:'许可证',text:item.license})
  return rows
}

// Map descriptions of actions to capabilities already indexed by the catalog.
const intents: [RegExp,string][] = [
  [/^(?=.*(?:耳机|音箱|扬声器|音响|音频(?:设备|输入|输出)|声卡))(?=.*(?:切换|切到|换到|切回))/s,'切换 音频'],
  [/同声传译|会议同传|^(?=.*(?:开会|会议|语音|通话))(?=.*(?:(?:实时|双向|同步).{0,6}翻译|口译))/s,'实时 语音 翻译'],
  [/^(?=.*(?:文件夹|目录|\bfolders?\b))(?=.*(?:差异|比较|对比|比对|\bdiff\b))/s,'文件夹 比较'],
  [/^(?=.*(?:\bcd\b|光盘))(?=.*(?:\brip(?:ping)?\b|抓轨|抓取|提取音轨|转录))/s,'cd 音频'],
  [/会议纪要|会议记录|会议.{0,6}(整理|转写)|录音.{0,6}纪要/,'会议纪要'],
  [/(照片|图片|文件).{0,15}(重复|相同|一样|相似|去重)|(重复|相同|相似).{0,4}(照片|图片|文件)/,'重复文件'],
  [/久坐|提醒.{0,5}(休息|站起|起来|活动|走动)/,'提醒休息'],
  [/手机.{0,10}(触摸板|触控板)|触摸板.{0,6}手机/,'触控面板'],
  [/合盖|盖上.{0,3}(盖|屏幕)|防止.{0,3}(休眠|睡眠)/,'合盖'],
  [/(菜单栏|屏幕顶).{0,12}(图标|隐藏|收起|折叠)|隐藏.{0,5}菜单栏/,'菜单栏管理'],
  [/(单独|分开|分别|各个|每个|独立).{0,12}(音量|声音)|(音量|声音).{0,6}(单独|分开|独立)/,'应用音量'],
  [/(打字|敲键盘|键盘).{0,12}猫|猫.{0,6}(打字|敲)/,'键盘猫'],
  [/(按键|按.{0,5}键).{0,8}(显示|展示)|(显示|展示).{0,8}按键/,'显示 按键'],
  [/(复制|粘贴).{0,12}(找回|之前|历史|记录)|(刚才|上次|之前).{0,5}复制/,'剪贴板历史'],
  [/(电脑|桌面).{0,14}(连过去|远程帮|远程操作)|远程.{0,6}(帮忙|帮人|协助)/,'远程协助'],
  [/放歌|播放歌曲/,'音乐播放器'],
  [/记点事|记些事|随手记/,'笔记'],
  [/(存|保存|截取).{0,4}屏幕画面/,'截图'],
  [/漫画/,'漫画'],
  [/看番|追番/,'番剧'],
  [/(邮箱|邮件).{0,8}日历/,'邮箱 日历'],
  [/收发邮件|电子邮件/,'邮件'],
  [/扫描.{0,12}识别.{0,10}pdf/,'扫描 识别 pdf'],
  [/(录屏|动图|gif).{0,12}(逐帧|一帧|改动图)/,'gif 逐帧'],
  [/管理密码|保管密码/,'密码管理器'],
  [/启动\s*u\s*盘/,'启动盘'],
  [/raw\s*(照片|图片|相片|调色)/,'raw 照片'],
  [/\bgit\s*gui\b/,'git gui'],
  [/epub.{0,10}(metadata|元数据)/,'epub 元数据'],
  [/批量.{0,8}(resize|缩放|改尺寸)/,'批量 缩放 图片'],
  [/(menu bar|菜单栏).{0,10}cpu/,'菜单栏 cpu'],
  [/xcode.{0,12}(cache|缓存)/,'xcode 缓存'],
  [/\bclipboard( history)?\b/,'剪贴板历史'],
  [/(手机|安卓).{0,8}(投|显示在电脑)|控制安卓手机|投(射|放).{0,5}手机画面/,'手机投屏'],
  [/录制?(教学视频|教程|网课|电脑屏幕|屏幕)/,'录屏'],
  [/截图.{0,5}(字|文字).{0,5}(复制|提取)/,'截图取字'],
  [/(提取|识别).{0,8}(图片|截图).{0,4}字|图片.{0,5}转成?文字/,'文字识别'],
  [/(声音|录音|语音).{0,5}(转|变).{0,3}文字/,'语音转文字'],
  [/磁力(链|下载)|下载(磁力|种子)/,'磁力下载'],
  [/局域网.{0,6}(互传|传文件|发文件)/,'局域网传文件'],
  [/(播放|看).{0,6}电影/,'看电影'],
  [/剪辑视频/,'视频剪辑'],
  [/(照片|图片).{0,5}压缩|压缩(图片|照片)/,'图片压缩'],
  [/pdf.{0,6}合并|合并.{0,6}pdf/,'pdf 合并'],
]

// Limit exclusions to adjacent names so "不用联网" keeps the rest of the request.
function withoutExcluded(items: Item[], text: string) {
  const clauses = text.split(/(?:排除掉?|除了|不要|不用|不想|不考虑|别|不推荐|去掉|不选)(?:再)?(?:给我)?(?:推荐|使用|选用|用|要)?[\s:「“"]*/).slice(1)
  for (const match of text.matchAll(/(?:^|[,;])\s*([^,;]+?)\s*除外/g)) clauses.push(match[1])
  if (!clauses.length) return items
  const excluded = new Set<Item>()
  for (const clause of clauses) {
    for (const part of clause.split(/\s*(?:、|,|和|或|以及)\s*/)) {
      const prefix = part.match(/^[a-z0-9]+/)?.[0]
      const matches = items.filter(({search})=>
        search.names.some(name=>part.startsWith(name) && !/[a-z0-9]/.test(part[name.length]??'')) ||
        (prefix && search.names[0].startsWith(prefix+' ') && search.phrases.some(p=>p.value===prefix)))
      if (!matches.length) break
      for (const item of matches) excluded.add(item)
    }
  }
  return items.filter(item=>!excluded.has(item))
}

// One missing, extra, replaced or transposed letter in a longer product name.
function closeName(a:string,b:string) {
  if (Math.abs(a.length-b.length)>1) return false
  let i=0
  while (i<a.length && a[i]===b[i]) i++
  if (a.length>b.length) return a.slice(i+1)===b.slice(i)
  if (a.length<b.length) return a.slice(i)===b.slice(i+1)
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2))
}

export function localMatches(items: Item[], input: string) {
  const text = input.normalize('NFKC').trim().toLowerCase().replace(/[。?!]+$/,'')
    .replace(/剪[切贴]版/g,'剪贴板').replace(/菜但栏/g,'菜单栏').replace(/音亮/g,'音量')
  if (!text || !/[\p{L}\p{N}]/u.test(text) || /^(免费|软件|开源|中文|工具|应用|mac|macos|windows)$/.test(text)) return []
  if (/(不要|别再?|不用|不需要)(推荐|找)?任何(软件|工具|应用|东西)|不用找(软件|工具|应用)/.test(text)) return []
  const allowed = withoutExcluded(items,text)
  // Reserve one slot per purpose only when separate tools were requested.
  if (/分开找|分别(找|推荐)|各(推荐|找)|另一个/.test(text)) {
    const parts = text.split(/[,、和]|另一个/).map(s=>s.trim()).filter(Boolean).slice(0,4)
    const groups = parts.map(part=>matchRequest(allowed,part)).filter(group=>group.length)
    const ordered = [...groups.map(group=>group[0]),...groups.flat()]
    return [...new Map(ordered.map(hit=>[hit.item,hit])).values()].slice(0,8)
  }
  return matchRequest(allowed,text)
}

function matchRequest(items: Item[],text:string) {
  const words = new Set(text.match(/[a-z0-9.+#-]+/g))
  const mentions = (term:string) => /^[a-z0-9.+#-]+$/.test(term) ? words.has(term) : text.includes(term)
  const keywords = [...words].filter(word=>/[a-z]/.test(word) && !/^(windows|macos|mac|app|jithub)$/.test(word))
  const strict = /只找|只想要|只要|只推荐|仅限|仅找|仅此|不接受其他|不要替代/.test(text)
  if (strict && !text.includes('只找别的')) {
    const named = items.filter(item=>item.search.names.some(mentions))
    if (named.length || (keywords.length && /windows|macos|mac\s|其他|替代|只要它/.test(text))) return named.slice(0,8).map(recommendation)
  }
  const brand = topics.find(t=>t.brands.some(name=>mentions(name.toLowerCase()))) ??
    (/替代|代替|^[a-z]/.test(text) ? matchTopic(text) : undefined)
  if (brand) return choices(brand,items).map(({item,option})=>({item,reason:option.fit}))

  const intent = intents.find(([pattern])=>pattern.test(text))
  const direct = query(items,intent?.[1] ?? text)
  if (direct.length) return direct.slice(0,8).map(recommendation)

  // Keep the English search terms together when the surrounding sentence has no full match.
  if (keywords.length>=2) {
    const english = query(items,keywords.join(' '))
    if (english.length) return english.slice(0,8).map(recommendation)
  }
  for (const word of keywords) {
    if (!/^[a-z][a-z0-9]{4,}$/.test(word)) continue
    const near = items.filter(item=>closeName(word,item.search.names[0]))
    if (near.length===1) return near.map(recommendation)
  }

  const hits = []
  for (const item of items) {
    const terms = [...item.search.phrases.map(p=>p.value),...highlights(item).map(t=>t.toLowerCase())]
    const matched = new Set(terms.filter(t=>t.length>=2 && (t==='笔记'?/笔记(?!本)/.test(text):mentions(t))))
    if (matched.size) hits.push({item,score:matched.size})
  }
  // For conversational input without an alias, require two distinct pieces of evidence.
  if (!hits.length && !strict) {
    for (const item of items) {
      const summary = item.search.summary
      const shared = new Set<string>()
      for (let i=0;i<summary.length-1;i++) {
        const pair = summary.slice(i,i+2)
        if (/^\p{Script=Han}{2}$/u.test(pair) && text.includes(pair)) {
          shared.add(pair)
          i++ // A single three-character noun is not two independent matches.
        }
      }
      const score = shared.size + keywords.filter(word=>word.length>=3 && item.search.words.has(word)).length
      if (score>=2) hits.push({item,score})
    }
  }
  return hits.sort((a,b)=>b.score-a.score || b.item.stars-a.item.stars).slice(0,8)
    .map(({item})=>recommendation(item))
}
