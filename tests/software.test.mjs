import test from 'node:test'
import assert from 'node:assert/strict'
import * as model from '../src/model.ts'

test('installed versions accept whitespace and build metadata, never pre-releases or unsafe integers',()=>{
  assert.equal(model.newer(' V1.2.9+win.64 ', 'v1.2.10'),true)
  assert.equal(model.newer('1.0','1.1-rc1'),false)
  assert.equal(model.newer('1.0','1.1+'),false)
  assert.equal(model.newer('1.0','9007199254740993.0'),false)
  assert.equal(model.compareVersions('1.2.0','v1.2'),0)
  assert.equal(model.compareVersions('1.2.3','1.0'),1)
  assert.equal(model.compareVersions('', '1.0'),undefined)
})

test('ignore only the chosen stable version, filter missing, busy and manual items from a batch', async()=>{
  const {available,batchItems}=await import('../src/software.ts')
  const items=['alpha','beta','manual','missing','busy','unknown'].map(fullName=>({fullName,version:'v2.0'}))
  const versions={alpha:'1.0',beta:'1.0',manual:'1.8',busy:'1.9',unknown:''}
  const updates=available(items,versions,{alpha:'2.0.0',beta:'1.9'})
  assert.deepEqual([...updates],['beta','manual','busy'])
  const managed=['alpha','beta','busy','missing','unknown']
  assert.deepEqual(batchItems(items,updates,managed,new Set(['busy'])), [items[1]])
  assert.ok(available(items,versions,{}).has('alpha'))
})

for(const [manager,ids] of [['WinGet',['microsoft/PowerToys','WinMerge/winmerge','pbatard/rufus']],['Homebrew',['iina/iina','p0deje/Maccy','exelban/stats']]]){
  test(manager+' processes only confirmed items sequentially and continues after failure',async()=>{
    const {runBatch}=await import('../src/software.ts')
    const calls=[]
    let running=0
    const results=await runBatch(ids,async id=>{
      calls.push(id)
      assert.equal(++running,1)
      await Promise.resolve()
      running--
      if(id===ids[1])throw Error('权限不足')
    })
    assert.deepEqual(calls,ids)
    assert.equal(results.length,1)
    assert.match(results[0],/权限不足/)
    assert.deepEqual(await runBatch([],async()=>assert.fail()),[])
    assert.equal((await runBatch(ids,async()=>{throw '离线'})).length,3)
  })
}
