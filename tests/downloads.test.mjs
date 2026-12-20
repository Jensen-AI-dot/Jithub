import test from 'node:test'
import assert from 'node:assert/strict'
import {active, putTransfer, bytes} from '../src/model.ts'
import {timing, remaining, retrySource} from '../src/transfers.ts'

const job = {id:1,repo:'x/a',name:'a.zip',size:8192,done:0,status:'downloading',attempt:1,tag:'v1',expected:'sha256:'+'a'.repeat(64),mirror:false}

test('a paused task stays stopped until the next attempt, even with late events', () => {
  const paused = {...job,status:'paused',done:4096}
  assert.equal(active(paused),false)
  assert.deepEqual(putTransfer([paused],job),[paused])
  const queued = {...paused,attempt:2,status:'queued',mirror:true}
  for (const status of ['failed','cancelled','paused']) assert.deepEqual(putTransfer([{...paused,status}],queued),[queued])
  assert.deepEqual(putTransfer([queued],{...job,status:'complete'}),[queued])
  const resumed = {...queued,status:'downloading'}
  assert.deepEqual(putTransfer([resumed],queued),[resumed])
  const reset = {...resumed,done:0,message:'服务器不支持续传，已从头下载'}
  assert.deepEqual(putTransfer([resumed],reset),[reset])
  assert.deepEqual(putTransfer([reset],resumed),[reset])
  assert.deepEqual(putTransfer([paused],{...paused,status:'cancelled'})[0].status,'cancelled')
})

test('speed starts at the resumed offset, expires on stalls and resets on new attempts', () => {
  const a=timing(undefined,{...job,done:4096},1000)
  const b=timing(a,{...job,done:5120},1500)
  assert.equal(bytes(b.rate),'2 KB')
  assert.equal(remaining(3072,b,1500),'剩余 2 秒')
  assert.equal(remaining(3072,b,8000),'')
  assert.equal(remaining(0,b,1500),'')
  assert.equal(remaining(125*b.rate,b,1500),'剩余 2 分 5 秒')
  assert.equal(remaining(3660*b.rate,b,1500),'剩余 1 小时 1 分')
  for(const change of [{status:'paused'},{attempt:2},{done:0},{mirror:true}]) {
    assert.equal(timing(b,{...job,done:5500,...change},2000)?.rate??0,0)
  }
})

test('offer source switches only on pinned files with a release checksum', () => {
  assert.equal(retrySource(job),'mirror')
  assert.equal(retrySource({...job,mirror:true}),'github')
  for (const change of [{expected:null},{expected:'sha256:abc'},{tag:''},{repo:'@jithub'}])
    assert.equal(retrySource({...job,...change}),undefined)
})
