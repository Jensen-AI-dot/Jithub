import test from 'node:test'
import assert from 'node:assert/strict'
import { searchInput, documentInput, rankedMatches, noteDigest, settingsError, defaults, translatedNotes } from '../src/assistant.ts'
import { translationPlan } from '../src/translation.ts'

const item = {fullName:'org/project',title:'Project',summary:'录制视频',icon:'https://example.com',installed:'local',path:'private'}
const candidates = [{item,reason:'录屏'}]

test('a late reply cannot overwrite a newer answer for the same document',async()=>{
  const {documentCache} = await import('../src/assistant.ts')
  const cache = documentCache()
  const first = Promise.withResolvers()
  const late = cache.store('readme',first.promise)
  await cache.store('readme',Promise.resolve('new'))
  await cache.store('notes',Promise.resolve('notes'))
  first.resolve('old')
  await late
  assert.equal(cache.get('readme'),'new')
  assert.equal(cache.get('notes'),'notes')
  assert.equal(documentCache().get('readme'),undefined)
})

test('an older reply cannot reappear after a newer request failed',async()=>{
  const {documentCache} = await import('../src/assistant.ts')
  const cache = documentCache()
  const first = Promise.withResolvers()
  const late = cache.store('readme',first.promise)
  await assert.rejects(cache.store('readme',Promise.reject(Error('timeout'))))
  first.resolve('old')
  await late
  assert.equal(cache.get('readme'),undefined)
  await cache.store('readme',Promise.resolve('retry'))
  assert.equal(cache.get('readme'),'retry')
})

test('assistant sends only explicit catalog fields and bounds public document excerpts', () => {
  const input = JSON.parse(searchInput('录制视频',candidates))
  assert.deepEqual(input,{task:'search',query:'录制视频',candidates:[{id:'org/project',title:'Project',summary:'录制视频'}]})
  const doc = JSON.parse(documentInput('project',item,'说明'.repeat(6000)))
  assert.deepEqual(Object.keys(doc).sort(),['repo','task','text','title'])
  assert.equal(doc.text.length,6000)
  assert.equal(JSON.parse(documentInput('notes',item,'修复')).task,'notes')
})

test('document previews and search fields stay within their limits without splitting emoji', () => {
  const edge = n => 'a'.repeat(n-1)+'🚀tail'
  for (const task of ['project','notes']) {
    const doc = JSON.parse(documentInput(task,item,edge(6000)))
    assert.equal(doc.text.length,5999)
    assert.ok(doc.text.isWellFormed())
    const exact = 'a'.repeat(5998)+'🚀'
    assert.equal(JSON.parse(documentInput(task,item,exact+'tail')).text,exact)
    const joined = 'a'.repeat(5998)+'👩‍💻'
    assert.equal(JSON.parse(documentInput(task,item,joined)).text.length,5998)
  }
  const long = {...item,title:edge(160),summary:edge(200)}
  const {query,candidates:[first]} = JSON.parse(searchInput(edge(300),[{item:long}]))
  assert.deepEqual([query,first.title,first.summary], [299,159,199].map(n=>'a'.repeat(n)))
  assert.deepEqual(noteDigest(edge(150)),['a'.repeat(149)+'…'])
})

test('AI may select known candidates only and cannot inject actions, links or extra fields', () => {
  const safe = {id:item.fullName,reason:'适合录制教学视频',url:'https://example.com/file',title:'overridden'}
  const text = JSON.stringify({matches:[{id:'evil/other',reason:'伪造'},safe,safe,null]})
  assert.deepEqual(rankedMatches(text,candidates),[{item,reason:safe.reason}])
  for (const invalid of ['bad','null','{}','{"matches":"bad"}','{"matches":[]}',...['','https://example.com','<a href="file://">'].map(reason=>JSON.stringify({matches:[{...safe,reason}]}))]) {
    assert.throws(()=>rankedMatches(invalid,candidates))
  }
})

test('local notes give a bounded source extract without links, code or invented changes', () => {
  assert.deepEqual(noteDigest('## Changes\n- Fix startup [#2](https://example.org)\n* 新增导出\n- Fix startup #2\n~~~\nrm foo\n~~~'),
    ['Fix startup #2','新增导出'])
  assert.deepEqual(noteDigest('## Changes\nhttps://example.org'),[])
  assert.ok(noteDigest(Array.from({length:12},(_,i)=>'- 更新 '+i).join('\n')).length<=5)
})

test('excerpts strip Markdown markers without changing products or file patterns', () => {
  assert.deepEqual(noteDigest('- 4*3 = 12\n- 高*宽*长\n- 2026'),['4*3 = 12','高*宽*长'])
  assert.deepEqual(noteDigest('- 计算表达式 `4*3` 现在返回 12\n* **修复** 4 * 3 和 4*3*2\n- *支持* `*.png` 和 x*y'),
    ['计算表达式 4*3 现在返回 12','修复 4 * 3 和 4*3*2','支持 *.png 和 x*y'])
})

test('provider switching clears secrets and custom requests require an explicit safe URL', () => {
  assert.ok(settingsError(defaults('bigmodel')))
  assert.equal(settingsError({...defaults('bigmodel'),apiKey:'sample'}),'')
  assert.equal(settingsError(defaults('ollama')),'')
  assert.equal(defaults('ollama').apiKey,'')
  const free = {...defaults('custom'),endpoint:'https://example.com/v1/chat/completions'}
  assert.equal(settingsError(free),'')
  for (const endpoint of ['','http://example.org','https://user:pass@example.org','https://example.org/v1?key=abc','file:///foo']) {
    assert.ok(settingsError({...free,endpoint}))
  }
})

test('public preset never includes a shared secret and requires a deployer-supplied HTTPS URL', async () => {
  const { publicService } = await import('../src/assistant.ts')
  for (const url of [undefined,'','http://example.com/path','https://example.com/?key=secret']) {
    assert.equal(publicService(url),undefined)
  }
  const endpoint = 'https://example.com/v1/chat/completions'
  assert.deepEqual(publicService(endpoint),{provider:'custom',endpoint,apiKey:'',model:'jithub-free'})
})

test('offline release excerpts reuse only complete cached translations, with no new requests',()=>{
  const source = '- Fix\n- Add'
  const plan = translationPlan(source,'CHANGELOG.md','org/project')
  assert.equal(translatedNotes(source,plan,{'2:5':'修复'}),undefined)
  assert.equal(translatedNotes(source,plan,{'2:5':'修复','8:11':'新增选项'}),'- 修复\n- 新增选项')
  assert.equal(translatedNotes('',translationPlan('','CHANGELOG.md','org/project'),{}),undefined)
})

test('a single cached translation covers repeated prose, including quotes, but not inline code',()=>{
  const source = '- Fix startup\n- Fix startup\n- Add sync\n- `Fix startup` &amp; **Fix startup**\n> Fix startup\n> Fix startup'
  const plan = translationPlan(source,'CHANGELOG.md','org/project')
  assert.deepEqual(plan.ranges,[[2,13],[30,38]])
  const translated = translatedNotes(source,plan,{'2:13':'修复启动','30:38':'新增同步'})
  assert.equal(translated,'- 修复启动\n- 修复启动\n- 新增同步\n- `Fix startup` &amp; **修复启动**\n> 修复启动\n> 修复启动')
  assert.equal(JSON.parse(documentInput('notes',item,source)).text,source)
})
