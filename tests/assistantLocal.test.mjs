import test from 'node:test'
import assert from 'node:assert/strict'
import { prepare } from '../src/model.ts'
import { localBrief, localMatches } from '../src/assistantLocal.ts'
import { searchInput } from '../src/assistant.ts'
import seed from '../data/catalog.json' with { type:'json' }
import extra from '../data/windows.json' with { type:'json' }
import baseline from './search-baseline.json' with { type:'json' }

const apps = [...seed.apps,...extra.apps]
const windows = prepare(apps), macos = prepare(apps,'macos')
const ids = (list,q) => localMatches(list,q).map(hit=>hit.item.fullName)

for (const [list,expected,queries] of [
  [windows,'Belphemur/SoundSwitch',['能不能按一个快捷键就从耳机切到音箱？','切换音频输出设备','扬声器和耳机一键切换']],
  [macos,'kizuna-ai-lab/sokuji',['跟国外同事开会时想实时翻译双方说的话','需要双向语音翻译','视频会议能同步口译吗']],
  [windows,'WinMerge/winmerge',['想找个能对比两个 folder 差异再合并的工具','比较两个文件夹','目录差异对比']],
  [windows,'enzo1982/freac',['怎么把音乐 CD rip 成音频文件？','音频光盘抓轨','rip an audio CD']],
]) {
  test('match by capability, including paraphrases: '+expected,()=>{
    for (const q of queries) {
      const hits = localMatches(list,q)
      assert.equal(hits[0]?.item.fullName,expected,q)
      assert.equal(JSON.parse(searchInput(q,hits)).candidates[0].id,expected)
    }
  })
}

test('do not infer device switching, translation, folder diff or ripping from a noun alone',()=>{
  for (const [q,id] of [['耳机播放音乐','Belphemur/SoundSwitch'],['开会录音整理成会议纪要','kizuna-ai-lab/sokuji'],
    ['自动同步两个文件夹','WinMerge/winmerge'],['用 CD 刻录数据','enzo1982/freac'],['切换音频设备，不要 SoundSwitch','Belphemur/SoundSwitch']])
    assert.ok(!ids(windows,q).includes(id),q)
})

test('exclude named apps before ranking and before building model candidates',()=>{
  for (const [list,q,denied,wanted] of [
    [windows,'要截屏标注，排除 ShareX',['ShareX/ShareX'],'flameshot-org/flameshot'],
    [windows,'不要 OBS Studio 和 ShareX，找录屏软件',['obsproject/obs-studio','ShareX/ShareX'],'webadderallorg/Recordly'],
    [windows,'录屏，不要 OBS',['obsproject/obs-studio'],'webadderallorg/Recordly'],
    [windows,'录屏，ShareX 除外',['ShareX/ShareX'],'obsproject/obs-studio'],
    [macos,'不用 MACCY，想换个能管剪贴板的',['p0deje/Maccy'],'One-Clip/OneClip'],
    [macos,'除了 UTM 还有什么虚拟机',['utmapp/UTM'],'insidegui/VirtualBuddy'],
  ]) {
    const matches = localMatches(list,q)
    const sent = JSON.parse(searchInput(q,matches)).candidates.map(c=>c.id)
    assert.ok(sent.includes(wanted),q)
    assert.ok(matches.every(m=>!denied.includes(m.item.fullName)),q)
    assert.ok(sent.every(id=>!denied.includes(id)),q)
  }
  assert.ok(ids(windows,'截图不用联网').includes('ShareX/ShareX'))
  assert.ok(ids(windows,'在笔记本电脑上做笔记').includes('siyuan-note/siyuan'))
  assert.deepEqual(ids(windows,'不用推荐任何软件，包括录屏'),[])
})

test('separate requests reserve a candidate per purpose and do not duplicate cards',()=>{
  const results = ids(windows,'分别推荐剪辑视频和管理剪贴板的软件')
  assert.ok(results.slice(0,3).includes('mltframework/shotcut'))
  assert.ok(results.slice(0,3).includes('hluk/CopyQ'))
  assert.equal(new Set(results).size,results.length)
  assert.ok(results.length<=8)
})

test('natural requests, mixed language and small spelling errors use local capabilities',()=>{
  for (const [list,q,id] of [
    [windows,'想把会议录音整理成会议纪要','Zackriya-Solutions/meetily'],
    [windows,'PowreToys 在哪','microsoft/PowerToys'],
    [windows,'找一个 Git GUI 管理分支','gitextensions/gitextensions'],
    [macos,'需要一个 clipboard history 工具','p0deje/Maccy'],
    [macos,'找 MonitrControl','MonitorControl/MonitorControl'],
    [macos,'电脑合盖后也别睡着','krishhgg/Insomnia'],
  ]) assert.ok(ids(list,q).slice(0,3).some(repo=>repo.toLowerCase()===id.toLowerCase()),q)
  assert.deepEqual(ids(macos,'只要 ShareX 截图，不要其他软件'),[])
  assert.deepEqual(ids(windows,'需要一个火星气压计'),[])
})

test('offline requests use local features, synonyms and reviewed alternatives',()=>{
  for (const [list,request,id] of [
    [windows,'我想找一款能录制教学视频，能录屏和麦克风的软件','obsproject/obs-studio'],
    [macos,'我想在 Mac 上下载磁力链接','GopeedLab/gopeed'],
    [windows,'我要把手机画面投到电脑上','Genymobile/scrcpy'],
    [macos,'我想在 Mac 上播放带字幕的电影','iina/iina'],
    [windows,'怎样把截图里的文字复制出来？','TheJoeFin/Text-Grab'],
    [windows,'帮我把多份 PDF 合并起来','pdfarranger/pdfarranger'],
    [windows,'我想批量压缩照片','Lymphatus/caesium-image-compressor'],
    [windows,'有没有可以在局域网里传文件的工具？','localsend/localsend'],
    [macos,'我想查一下剪贴板历史','p0deje/Maccy'],
    [windows,'帮我找 ＷＰＳ 的开源替代品','ONLYOFFICE/DesktopEditors'],
    [macos,'找 Notion 的开源替代品','siyuan-note/siyuan'],
  ]) {
    const hits = localMatches(list,request)
    assert.equal(hits[0]?.item.fullName,id,request)
    assert.ok(hits.every(({item,reason})=>list.includes(item) && reason.trim().length))
  }
  assert.match(localMatches(windows,'我想录制教学视频')[0].reason,/麦克风/)
  assert.match(localMatches(macos,'我需要一个能下载磁力链接的工具')[0].reason,/磁力/)
})

test('offline retrieval stays in the supplied catalog and avoids unrelated suggestions',()=>{
  for (const request of ['','   ','推荐一下','我想找个免费的软件','有没有可以测量火星气压的软件？','notional','找 WPS 的开源替代品','Word']) {
    assert.deepEqual(ids(macos,request),[],request)
  }
  const item = windows.find(a=>a.fullName==='siyuan-note/siyuan')
  assert.deepEqual(ids([{...item,license:'NOASSERTION'}],'找 Notion 的开源替代品'),[])
  assert.deepEqual(ids([], '帮我找个录屏工具'),[])
  assert.deepEqual(ids([item], '录屏'),[])
})

test('regular searches keep their expected results with bounded unique suggestions',()=>{
  for (const [platform,term,expected] of baseline) {
    const names = ids({windows,macos}[platform],term)
    assert.ok(names.slice(0,3).some(id=>expected.includes(id)),term)
    assert.ok(names.length<=8)
    assert.equal(new Set(names).size,names.length)
  }
})

test('offline briefs cover both catalogs and reuse real product notes, never programming language as UI support',()=>{
  const items = new Map([...windows,...macos].map(a=>[a.fullName.toLowerCase(),a]))
  assert.equal(items.size,479)
  for (const item of items.values()) {
    const rows = localBrief(item)
    assert.ok(rows.length>=2 && rows.some(r=>r.text===item.summary),item.fullName)
    assert.ok(rows.every(r=>r.label && r.text.trim()),item.fullName)
    assert.equal(new Set(rows.map(r=>r.text)).size,rows.length)
  }
  const brief = id=>localBrief(items.get(id)).map(r=>r.text).join('\n')
  assert.match(brief('obsproject/obs-studio'),/麦克风/)
  assert.match(brief('siyuan-note/siyuan'),/附件/)
  assert.match(brief('gopeedlab/gopeed'),/磁力/)
  assert.doesNotMatch(brief('wulkano/kap'),/支持简体中文/)
})
