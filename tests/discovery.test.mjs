import test from 'node:test'
import assert from 'node:assert/strict'
import { prepare } from '../src/model.ts'
import seed from '../data/catalog.json' with { type: 'json' }
import extra from '../data/windows.json' with { type: 'json' }
import { collection, recordListings } from '../src/discovery.ts'
import { highlights, similar, packageInfo, screenshots, requirements } from '../src/product.ts'
import { guides } from '../src/guide.ts'
import { tutorial, translationPlan } from '../src/translation.ts'

const apps = [...seed.apps, ...extra.apps]
const windows = prepare(apps)
const macos = prepare(apps,'macos')
const find = (list,id) => list.find(a => a.fullName === id)

test('first local appearance survives refresh and case changes, unrelated to push or star order', () => {
  const [a,b,c] = windows
  const first = recordListings([a,b],{},10)
  const next = recordListings([{...a, fullName:a.fullName.toUpperCase()},c],first,20)
  const items = [a,b,{...c,stars:0,pushedAt:'2000'}]
  const list = collection('arrivals',items,'windows',recordListings(items,next,30))
  assert.equal(list[0].fullName,c.fullName)
  assert.equal(next[a.fullName.toLowerCase()],10)
  assert.equal(first[c.fullName.toLowerCase()],undefined)
  assert.equal(collection('recent',items,'windows',next).at(-1).fullName,c.fullName)
})

test('recommendations use only local apps and include concrete highlights and guides', () => {
  for (const [platform,list] of [['windows',windows],['macos',macos]]) {
    for (const key of ['picks','essentials']) {
      const section = collection(key,list,platform,{})
      assert.ok(section.length >= 6)
      assert.equal(new Set(section).size,section.length)
      for (const app of section) {
        assert.ok(list.includes(app))
        assert.ok(highlights(app).length>=2,app.fullName)
        assert.ok(guides[app.fullName]?.length,app.fullName)
      }
    }
    assert.deepEqual(collection('picks',[],platform,{}),[])
    const item = platform==='windows'?find(list,'ShareX/ShareX'):find(list,'p0deje/Maccy')
    const other = similar(item,list)
    assert.ok(other.length>0 && other.length<=3)
    assert.ok(other.every(a=>a!==item && list.includes(a)))
    assert.ok(other.includes(find(list, platform==='windows'?'flameshot-org/flameshot':'One-Clip/OneClip')))
    assert.deepEqual(similar(item,[item]),[])
  }
})

test('a secondary capability or broad project topic cannot displace the main use', () => {
  const scrcpy = find(windows,'Genymobile/scrcpy')
  assert.deepEqual(new Set(similar(scrcpy,windows).slice(0,2).map(a=>a.fullName)),new Set(['viarotel-org/escrcpy','barry-ran/QtScrcpy']))
  assert.ok(!highlights(find(windows,'jesseduffield/lazygit')).includes('终端'))
  assert.ok(!highlights(find(windows,'unslothai/unsloth')).includes('语音合成'))
  assert.ok(!similar(find(macos,'exelban/stats'),macos).includes(find(macos,'ersinkoc/phonebox')))
  assert.ok(['canonical/multipass','insidegui/VirtualBuddy'].includes(similar(find(macos,'utmapp/UTM'),macos)[0].fullName))
})

test('package labels follow selected release, not CPU guesses or archive assumptions', () => {
  for (const [file, pattern] of [
    ['Tool-x64-Setup.exe',/安装/],['tool.ARM64.MSI',/安装/],['tool.exe',/可执行/],
    ['tool-v1-win.zip',/压缩/],['Tool-Portable-x86.zip',/便携/],['App.msixbundle',/应用包/],
    ['Tool-universal.dmg',/磁盘映像/],['Tool-intel.pkg',/安装/],['Maccy.app.zip',/压缩/],
  ]) assert.match(packageInfo(file).kind,pattern,file)
  assert.equal(packageInfo('Tool.exe').arch,'')
  assert.equal(packageInfo('app-x86_64.exe').arch,'x64')
  assert.equal(packageInfo('tool-win32.zip').arch,'x86')
  assert.equal(packageInfo('a-aarch64.dmg').arch,'ARM64')
  assert.equal(packageInfo('a-universal2.dmg').arch,'通用')
  assert.match(requirements('microsoft/PowerToys','windows'),/19041/)
  assert.match(requirements('p0deje/Maccy','macos'),/14/)
  assert.equal(requirements('unknown/repo','macos'),undefined)
})

test('screenshots are deduplicated and limited to accepted GitHub image sources', () => {
  const url = 'https://raw.githubusercontent.com/a/b/main/p.png'
  assert.deepEqual(screenshots([url,url,'https://example.com/a','file:///a','https://github.com/a/b']),[url])
  assert.deepEqual(screenshots(undefined),[])
})

test('extract a real usage section, not a heading in code, and translate only release prose', () => {
  const text = ['# App','', '~~~','## Usage','fake','~~~','','## Quick Start','Open the app.','### Preferences','Press F1.','## License','MIT'].join('\n')
  assert.equal(tutorial(text),'Open the app.\n### Preferences\nPress F1.')
  assert.equal(tutorial('## 使用方法\n打开文件。\n## 其他\n退出。'),'打开文件。')
  assert.equal(tutorial('## License\nMIT'),'')
  const notes='## Changes\n- Fixed a startup issue in `app.exe`\n- https://example.com'
  const plan=translationPlan(notes,'CHANGELOG.md','a/b')
  assert.deepEqual(plan.ranges.map(([a,b])=>notes.slice(a,b)),['Changes','Fixed a startup issue in'])
})
