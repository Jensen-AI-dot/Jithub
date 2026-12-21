import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSetup, readSetup, nameError, importName, compatibility, setupJson } from '../src/setupLists.ts'

const sample = { format: 'jithub-setup', version: 1, name: '工作电脑', repos: ['A/App', 'iina/iina', 'lost/Old'] }
const parse = patch => parseSetup(JSON.stringify({ ...sample, ...patch }))

test('setup files round-trip without internal IDs, machine data or favorites', () => {
  const source = { ...sample, id: 7, saved: ['private/star'], path: 'private' }
  assert.deepEqual(JSON.parse(setupJson(source)), sample)
  assert.deepEqual(parseSetup(setupJson(source)), { name: sample.name, repos: sample.repos, duplicates: 0 })
  assert.deepEqual(parse({repos: []}).repos, [])
})

test('import folds case, keeps first spelling and order, including unavailable repositories', () => {
  const draft = parse({repos: ['a/App', 'A/app', 'other/Test', 'a/APP']})
  assert.deepEqual(draft, {name: sample.name, repos: ['a/App', 'other/Test'], duplicates: 2})
})

test('reject malformed, future and executable payloads as a whole', () => {
  for (const text of ['','null','[]','{broken','<script>alert(1)</script>']) assert.throws(() => parseSetup(text))
  for (const patch of [{format:'other'},{version:2},{version:'1'},{repos:null},{repos:'a/b'},
    {url:'https://example.invalid'},{command:'open'},{repos:Array(5001).fill('a/b')}]) assert.throws(() => parse(patch))
  for (const repo of [null, {}, 1, '', 'a', 'a/b/c', 'a/..', '.a/b', 'a/b\n', 'a/脚本', 'https://a/b', 'a/b?x', 'a/'+'x'.repeat(121)]) {
    assert.throws(() => parse({repos:['valid/app',repo]}))
  }
})

test('file input checks size before reading, handles BOM and rejects invalid UTF-8', async () => {
  const file = bytes => new File([bytes], '清单.json')
  assert.deepEqual((await readSetup(file('\ufeff'+JSON.stringify(sample)))).repos, sample.repos)
  await assert.rejects(readSetup(file(Uint8Array.of(255))))
  await assert.rejects(readSetup({size:2097153, arrayBuffer:()=>assert.fail('must not read')}), /2 MB/)
})

test('an import proposes a fresh name even after repeated imports or a 40-character original', () => {
  const lists = [{id:1,name:'Design',repos:['a/b']},{id:2,name:'design (2)',repos:[]}]
  assert.equal(importName('design',lists),'design (3)')
  assert.equal(importName('other',lists),'other')
  assert.ok(nameError('  DESIGN  ', lists))
  assert.equal(nameError('design', lists, 1), '')
  assert.deepEqual(lists[0].repos, ['a/b'])
  const long = '💻'.repeat(40)
  const copy = importName(long,[{id:5,name:long,repos:[]}])
  assert.equal(Array.from(copy).length,40)
  assert.equal(nameError(copy, []),'')
  assert.notEqual(copy,long)
})

test('invalid list names cannot reach a save', () => {
  for (const name of [null, [], 0, ' ', 'a'.repeat(41), 'a\u202eb', 'a\u0000b', '\ud800', 'x\ny']) {
    assert.throws(() => parse({name}))
  }
  assert.equal(parse({name:'  新电脑  '}).name,'新电脑')
})

test('checks both directions against the trusted catalog, distinguishes unknown and unavailable', () => {
  const repos = ['a/APP','win/only','iina/iina','lost/old']
  const platforms = {'A/App':['windows','macos'],'Win/Only':['windows'],'iina/iina':['macos']}
  for (const local of ['windows','macos']) {
    const {rows,current,target,unknown} = compatibility(repos, platforms, local)
    assert.deepEqual([current,target,unknown],[2,2,1])
    assert.deepEqual(rows.map(row=>[row.current,row.target]),[[true,true],[local==='windows',local==='macos'],[local==='macos',local==='windows'],[undefined,undefined]])
    assert.deepEqual(rows.map(row=>row.repo),repos)
  }
})
