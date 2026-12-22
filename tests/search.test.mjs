import test from 'node:test'
import assert from 'node:assert/strict'
import { prepare, query } from '../src/model.ts'
import { searchPreview } from '../src/search.ts'
import seed from '../data/catalog.json' with { type: 'json' }
import extra from '../data/windows.json' with { type: 'json' }
import practical from '../data/practical.json' with { type: 'json' }
import github from '../data/github.json' with { type: 'json' }
import baseline from './search-baseline.json' with { type: 'json' }

const apps = [...seed.apps, ...extra.apps, ...github, ...practical]
const windows = prepare(apps)
const macos = prepare(apps, 'macos')

test('AI tools are discoverable by task with an installer for the selected system', () => {
  for (const [os, items] of [['windows', windows], ['macos', macos]]) {
    const ai = items.filter(a => a.practical && a.groups.includes('ai'))
    for (const [term, repo] of [
      ['知识库', 'Mintplex-Labs/anything-llm'], ['字幕翻译', 'buxuku/SmartSub'],
      ['图片放大', 'juansebsol/re-pixel'], ['论文', 'WangQrkkk/PaperQuay'],
    ]) {
      const app = query(ai, term).find(a => a.fullName === repo)
      assert.ok(app?.downloads[os].file, os + ' ' + term)
    }
  }
})

test('every bundled application has a Chinese summary, including after sync', () => {
  const unique = new Map([...windows,...macos].map(a => [a.fullName.toLowerCase(),a]))
  assert.equal(unique.size, 479 + github.length + practical.length)
  assert.deepEqual([...unique.values()].filter(a => !/\p{Script=Han}/u.test(a.summary)).map(a => a.fullName), [])
  const source = apps.find(a => a.fullName === 'wulkano/Kap')
  const [updated] = prepare([{...source, fullName:'Wulkano/kap', description:'Updated English description'}], 'macos')
  assert.match(updated.summary, /录/)
  assert.equal(query([updated], 'updated english')[0], updated)
  assert.equal(updated.description,'Updated English description')
})

// Each row records platform, query, acceptable repositories and best v0.2.5 rank (null = absent).
test('at least 45 of 50 needs hit a local app in the first three results', () => {
  assert.equal(baseline.length, 50)
  const misses = []
  for (const [platform, term, repos] of baseline) {
    const list = {windows,macos}[platform]
    assert.ok(repos.every(id => list.some(a => a.fullName === id)), term)
    if (!query(list,term).slice(0,3).some(a => repos.includes(a.fullName))) misses.push([platform,term])
  }
  assert.ok(misses.length <= 5, JSON.stringify(misses))
})

test('aliases, mixed queries, pinyin and initials respect platform and category', () => {
  for (const [term,repo] of [
    ['JiePing','ShareX/ShareX'], ['LuPing OBS','obsproject/obs-studio'],
    ['shoujitouping','Genymobile/scrcpy'], ['远程 控制','rustdesk/rustdesk'],
    ['YCKZ','rustdesk/rustdesk'], ['si yuan bi ji','siyuan-note/siyuan'],
    ['anDu','Anxcye/anx-reader'], ['安卓 scrcpy','Genymobile/scrcpy'],
    ['动态壁纸','lively-community/lively'], ['OBS录屏','obsproject/obs-studio'],
  ]) assert.equal(query(windows,term)[0]?.fullName,repo,term)
  assert.equal(query(macos,'jtb')[0].title,'Maccy')
  assert.equal(query(macos,'视频播放器')[0].title,'IINA')
  assert.deepEqual(query(macos,'microsoft/PowerToys'),[])
  assert.deepEqual(query(windows,'iina/iina'),[])
  assert.deepEqual(query(windows.filter(a => !a.groups.includes('network')), 'Genymobile/scrcpy'),[])
})

test('compound uses and pinyin surface the matched text without unrelated abbreviations', () => {
  for (const [term, part] of [['局域网传文件','传文件'],['做启动盘','启动盘'],['SYBJ','思源笔记'],['截图工具','截图']]) {
    const [item] = query(windows,term)
    const { terms, detail } = searchPreview(item,term)
    assert.ok(terms.some(t => t.includes(part) && (item.title + detail).includes(t)),term)
  }
  assert.deepEqual(query(windows,'OBS').map(a=>a.title),['OBS Studio','Obsidian'])
  for (const [term, title] of [['gpt','BingGPT'],['pdf','Stirling PDF'],['llm','AnythingLLM'],['lobster','有道 LobsterAI']]) {
    assert.ok(query(windows,term).some(a => a.title === title), term)
  }
  assert.equal(query(macos,'剪贴板管理器')[0]?.title,'Maccy')
  assert.equal(query(windows,'文件传输')[0]?.title,'LocalSend')
})

test('exact names beat popular metadata matches, preserve symbols and explicit sort modes', () => {
  const a = apps.find(a => a.fullName === 'microsoft/terminal')
  const list = prepare([
    {...a,fullName:'Test/Go', name:'Go',language:'C++',stars:1,pushedAt:'2024',description:'single'},
    {...a,fullName:'Test/Alpha',name:'Alpha',language:'C#',stars:999,pushedAt:'2025',description:'go single'},
    {...a,fullName:'Test/Other',name:'Other',language:null,stars:999,description:'ongoing',topics:[]},
  ])
  assert.deepEqual(query(list,'GO').map(a=>a.name),['Go','Alpha'])
  assert.equal(query(list,'Test/Go')[0].name,'Go')
  assert.deepEqual(query(list,'c++').map(a=>a.name),['Go'])
  assert.deepEqual(query(list,'c#').map(a=>a.name),['Alpha'])
  for (const sort of ['recent','name']) assert.equal(query(list,'go',sort)[0].name,'Alpha')
  assert.deepEqual(query(list,'   '),query(list,''))
  assert.deepEqual(query(list,'not-a-known-app'),[])
})
