import assert from 'node:assert/strict'
import {test} from 'node:test'
import {existsSync} from 'node:fs'
import {apps,byIds,categories,index,recommend,search,topics,updateFor} from '../src/domain.ts'

test('catalog IDs, artwork, platform and APK metadata',()=>{
  const hosts={GitHub:'github.com','F-Droid':'f-droid.org',IzzyOnDroid:'apt.izzysoft.de'}
  assert.equal(index.size,apps.length)
  assert.equal(new Set(apps.map(a=>a.pkg)).size,apps.length)
  for(const a of apps){
    assert.match(a.id,/^[\w.]+$/)
    assert.ok(categories[a.category]&&a.sources.length)
    assert.match(a.project,/^https:\/\//)
    if(a.curated)assert.ok(a.icon,a.id)
    for(const f of [a.icon,...a.screens].filter(Boolean))assert.ok(existsSync('public/apps/'+f))
    for(const s of a.sources){
      const url=new URL(s.url)
      assert.equal(url.origin,'https://'+hosts[s.source])
      assert.ok(url.pathname.endsWith('.apk')&&s.size>0&&s.added>0)
      assert.match(s.sha,/^[a-f0-9]{64}$/)
    }
  }
  for(const t of topics)assert.equal(byIds(t.items).length,t.uses.length)
})

test('search by name, Chinese keywords, pinyin, combined terms and no results',()=>{
  for(const q of [' LOCALSEND ','文件传输','wenjianchuanshu','局域网 互传'])assert.equal(search(q)[0].id,'localsend',q)
  assert.equal(search('    ').length,apps.length)
  assert.deepEqual(search('未知应用##xxxx#'),[])
})

test('local recommendations for the four home prompts',()=>{
  const prompts=['想在手机和电脑之间互传文件','用什么看本地视频？','帮我找个离线听歌的应用','想在手机上读电子书']
  assert.deepEqual(prompts.map(q=>recommend(q)?.id),['localsend','vlc','auxio','readest'])
})

test('updates respect package code and last download source',()=>{
  const a=index.get('localsend')
  const [s]=a.sources
  const old={version:'1.0.0',code:1}
  assert.equal(updateFor(a,old,'F-Droid').source,'F-Droid')
  assert.equal(updateFor(a,old,'IzzyOnDroid'),undefined)
  assert.equal(updateFor(a,s),undefined)
  assert.equal(updateFor(a,{...old,code:s.code+1}),undefined)
  const gh={sources:[{...s,version:'1.10.0',code:0}]}
  assert.ok(updateFor(gh,{version:'1.9.0',code:900}))
  assert.equal(updateFor(gh,{version:'1.11.0',code:1}),undefined)
  assert.equal(updateFor(gh,{version:'1.9.0-beta',code:1}),undefined)
})
