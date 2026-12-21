import test from 'node:test'
import assert from 'node:assert/strict'
import { documentInput, rankedMatches, searchInput } from '../src/assistant.ts'
import worker from '../tools/jithub-ai/worker.mjs'

const endpoint = 'https://example.test/v1/chat/completions'
const ip = '192.0.2.4'
const project = { task:'project', title:'示例', repo:'a/b', text:'这是项目自述。' }
const payload = data => ({
  model:'jithub-free', stream:false, max_tokens:1400,
  messages:[{ role:'system', content:'client instructions' }, { role:'user', content:JSON.stringify(data) }],
})
const request = (body, url = endpoint) => new Request(url,{
  method:'POST', headers:{ 'Content-Type':'application/json', 'CF-Connecting-IP':ip },
  body:JSON.stringify(body),
})
const limiter = { async limit({ key }) { return { success:key === ip } } }
const response = content => ({ choices:[{ message:{ content, reasoning_content:'hidden' }, finish_reason:'stop' }] })

test('worker only sends approved fields and its own prompt and budget to the AI binding', async () => {
  for (const task of ['project','notes']) {
    let sent
    const AI = { async run(model,input) { sent = input; return response('中文摘要') } }
    const res = await worker.fetch(request(payload({ ...project, task, private:'do not send' })), { AI, LIMITER:limiter })
    assert.equal(res.status,200)
    assert.equal(res.headers.get('Access-Control-Allow-Origin'),null)
    assert.equal(res.headers.get('Cache-Control'),'no-store')
    assert.deepEqual(JSON.parse(sent.messages[1].content),{ ...project, task })
    assert.doesNotMatch(sent.messages[0].content,/client instructions/)
    assert.ok(sent.max_completion_tokens <= 1024)
    const result = await res.json()
    assert.equal(result.choices[0].message.content,'中文摘要')
    assert.doesNotMatch(JSON.stringify(result),/hidden/)
  }
})

test('worker search never adds invented repositories or duplicate results', async () => {
  const local = ['a/b','c/d','e/f','g/h'].map(fullName => ({ item:{ fullName, title:'示例', summary:'软件简介' } }))
  const data = JSON.parse(searchInput('找个录屏工具',local))
  const matches = ['a/b','fake/app','a/b','c/d','e/f','g/h'].map(id => ({ id, reason:'适合录屏', extra:'ignore' }))
  const AI = { async run() { return response(JSON.stringify({ matches })) } }
  const res = await worker.fetch(request(payload(data)), { AI, LIMITER:limiter })
  const text = (await res.json()).choices[0].message.content
  assert.deepEqual(JSON.parse(text).matches,['a/b','c/d','e/f'].map(id => ({ id, reason:'适合录屏' })))
  assert.deepEqual(rankedMatches(text,local).map(m=>m.item),local.slice(0,3).map(m=>m.item))
})

test('invalid requests and per-IP throttling stop before inference', async () => {
  let calls = 0
  const env = { LIMITER:limiter, AI:{ async run() { calls++ } } }
  const ok = payload(project)
  for (const body of [
    { ...ok, model:'other' }, { ...ok, stream:true }, { ...ok, messages:[] },
    payload({ ...project, task:'chat' }), payload({ ...project, repo:'a/b/c' }),
    payload({ ...project, text:'a'.repeat(6001) }),
    payload({ task:'search', query:'软件', candidates:[] }),
    payload({ task:'search', query:'软件', candidates:[null] }),
  ]) assert.equal((await worker.fetch(request(body),env)).status,400)
  assert.equal((await worker.fetch(new Request(endpoint),env)).status,405)
  assert.equal((await worker.fetch(request(ok,endpoint+'/other'),env)).status,404)
  assert.equal((await worker.fetch(request('a'.repeat(65537)),env)).status,413)
  const denied = { ...env, LIMITER:{ async limit() { return { success:false } } } }
  assert.equal((await worker.fetch(request(ok),denied)).status,429)
  assert.equal(calls,0)
})

test('missing bindings and upstream errors do not expose request data or model traces', async () => {
  const data = JSON.parse(documentInput('project',{ fullName:'a/b', title:'示例' },project.text))
  for (const env of [
    {}, { LIMITER:limiter, AI:{ async run(){ throw Error('hidden') } } },
    { LIMITER:limiter, AI:{ async run(){ return response('hidden'.repeat(2000)) } } },
    { LIMITER:limiter, AI:{ async run(){ return response('<think>hidden</think>摘要') } } },
  ]) {
    const res = await worker.fetch(request(payload(data)),env)
    assert.ok(res.status >= 500)
    assert.doesNotMatch(await res.text(),/hidden|这是项目自述/)
  }
})
