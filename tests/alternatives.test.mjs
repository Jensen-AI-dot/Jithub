import test from 'node:test'
import assert from 'node:assert/strict'
import { prepare, query } from '../src/model.ts'
import catalog from '../data/catalog.json' with { type: 'json' }
import extra from '../data/windows.json' with { type: 'json' }

const apps = [...catalog.apps,...extra.apps]
const windows = prepare(apps)
const macos = prepare(apps,'macos')
const repos = list => list.map(a => a.fullName)

test('commercial names and explicit requests lead to relevant local alternatives', () => {
  for (const [list,term,id] of [
    [windows,'WPS 替代','ONLYOFFICE/DesktopEditors'], [windows,'替代 WinRAR','peazip/PeaZip'],
    [windows,'剪映','mltframework/shotcut'], [windows,'Ｐｒｅｍｉｅｒｅ Pro','mltframework/shotcut'],
    [macos,'notion 的开源替代品','siyuan-note/siyuan'], [macos,'Parallels Desktop','utmapp/UTM'],
    [windows,'AnyDesk','rustdesk/rustdesk'], [macos,'开源替代 Typora','Zettlr/Zettlr'],
    [windows,'Paste','hluk/CopyQ'], [macos,'Paste','p0deje/Maccy'],
  ]) assert.equal(query(list,term)[0]?.fullName,id,term)
  for (const term of ['IDM','Internet Download Manager','迅雷替代','下载管理的开源替代']) {
    for (const list of [windows,macos]) assert.deepEqual(new Set(repos(query(list,term).slice(0,2))),
      new Set(['GopeedLab/gopeed','amir1376/ab-download-manager']),term)
  }
})

test('exact repository search and unrelated substrings are not hijacked', async () => {
  const { matchTopic } = await import('../src/alternatives.ts')
  for (const term of ['','替代','Pro','pr','rd','wordsmith','notional','a/b','GitHub','C++','C#','office365x']) {
    assert.equal(matchTopic(term),undefined,term)
  }
  assert.equal(query(windows,'AppFlowy-IO/AppFlowy')[0].fullName,'AppFlowy-IO/AppFlowy')
  assert.equal(query(windows.filter(a=>a.groups.includes('games')),'IDM').length,0)
  assert.ok(!repos(query(macos,'Notion')).includes('AppFlowy-IO/AppFlowy'))
  assert.ok(!repos(query(macos,'WPS')).includes('ONLYOFFICE/DesktopEditors'))
})

test('every comparison resolves to an audited catalog entry and a project release for this OS', async () => {
  const { topics, choices } = await import('../src/alternatives.ts')
  const ids = new Set()
  for (const topic of topics) {
    const both = new Set()
    for (const [os,list] of [['windows',windows],['macos',macos]]) {
      for (const {item,option} of choices(topic,list)) {
        const file = item.downloads[os]
        assert.ok(file.file && file.size > 0 && file.url.startsWith('https://github.com/'+item.fullName+'/releases/download/'))
        assert.equal(item.license,option.license)
        for (const key of ['language','effort','fit','limit']) assert.ok(option[key].length>=2)
        both.add(option.repo)
      }
    }
    assert.equal(both.size,topic.options.length)
    for (const id of both) { assert.ok(!ids.has(id)); ids.add(id) }
  }
  assert.equal(ids.size,18)
})

test('topic search covers scenarios, familiar names, Chinese and current catalog changes',async()=>{
  const { matchTopic, choices, findTopics } = await import('../src/alternatives.ts')
  const topic = matchTopic('Notion')
  assert.equal(choices(topic,windows).length,2)
  assert.equal(choices(topic,macos).length,1)
  assert.ok(findTopics(windows,'知识库').includes(topic))
  assert.ok(findTopics(windows,'思源笔记').includes(topic))
  assert.ok(findTopics(windows,'noti').includes(topic))
  assert.deepEqual(findTopics(macos,'WPS'),[])
  assert.deepEqual(findTopics([],'Notion'),[])
  const item = choices(topic,macos)[0].item
  assert.equal(choices(topic,[{...item,fullName:item.fullName.toUpperCase()}]).length,1)
  assert.deepEqual(choices(topic,[{...item,license:'NOASSERTION'}]),[])
  assert.deepEqual(choices(topic,[{...item,fullName:'other/siyuan'}]),[])
  assert.equal(query([{...item,license:'Proprietary'}],'Notion 的替代品').length,0)
})
