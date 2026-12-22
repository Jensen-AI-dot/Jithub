import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { prepare, query, labels, newer, putTransfer, active, bytes, withCharts, updateTransfer } from '../src/model.ts'
import extra from '../data/windows.json' with { type: 'json' }
import seed from '../data/catalog.json' with { type: 'json' }
import practical from '../data/practical.json' with { type: 'json' }
import github from '../data/github.json' with { type: 'json' }
import { directory } from '../src/directory.ts'
import icons from '../src/icons.json' with { type: 'json' }
import config from '../src-tauri/tauri.conf.json' with { type: 'json' }
import pkg from '../package.json' with { type: 'json' }

const items = prepare(seed.apps)
const read = path => readFileSync(path, 'utf8')
test('only Windows entries are indexed, with usable Chinese categories', () => {
  assert.equal(items.length, 253)
  assert.equal(new Set(items.map(a => a.fullName)).size, items.length)
  assert.ok(items.every(a => a.downloads.windows.file === true && a.groups.length && a.groups.every(g => labels[g])))
  assert.deepEqual(new Set(items.flatMap(a => a.groups)), new Set(Object.keys(labels)))
})

test('Mac indexes its own files, including Mac-only apps, without Scoop additions', () => {
  const mac = prepare([...seed.apps, ...extra.apps], 'macos')
  assert.equal(mac.length, 225)
  assert.ok(mac.every(a => a.downloads.macos.file && !a.manifest && a.groups.length))
  assert.equal(mac.filter(a => !a.downloads.windows?.file).length, 75)
  assert.equal(query(mac, '剪贴板')[0].fullName, 'p0deje/Maccy')
  assert.ok(mac.some(a => a.fullName === 'iina/iina'))
  assert.ok(!mac.some(a => a.fullName === 'microsoft/PowerToys'))
  assert.deepEqual(prepare(seed.apps, 'windows'), items)
})

test('Mac update history matches the verified DMG for just the selected architecture', () => {
  const file = 'Jithub-1.2.3-macos-arm64.dmg'
  const release = {file, size:1024, sha256:'f'.repeat(64)}
  const job = {name:file.replace('.dmg',' (1).dmg'), repo:'@jithub', size:1024, done:1024, digest:release.sha256, status:'complete'}
  for (const name of [file.replace('arm64','x64'), file.replace('.dmg',' (0).dmg'), file.replace('.dmg',' (1).exe')])
    assert.equal(updateTransfer([{...job,name}],release), undefined)
  assert.equal(updateTransfer([job],release), job)
})

test('bundled Windows additions merge without case collisions or stray icons', () => {
  const additions = prepare(extra.apps)
  const all = [...items, ...additions]
  assert.equal(additions.length, 151)
  assert.equal(all.length, 404)
  assert.equal(new Set(all.map(x => x.fullName.toLowerCase())).size, all.length)
  assert.ok(additions.every(a => a.manifest && a.title && a.summary && a.groups.length && a.groups.every(g => labels[g])))
  for (const name of ['LocalSend', 'ShareX', 'OBS Studio', 'QuickLook']) assert.equal(query(all, name)[0].title, name)
  const keys = new Set([...all, ...github, ...practical].map(a => a.fullName.replace('/', '__')))
  for (const key of icons) assert.ok(keys.has(key), key)
})

test('practical software adds distinct searchable installers with release checksums', () => {
  const original = [...seed.apps, ...extra.apps, ...github]
  const repos = new Set([...original, ...directory([])].map(a => a.fullName.toLowerCase()))
  assert.ok(practical.length > 200)
  for (const a of practical) {
    const key = a.fullName.toLowerCase()
    assert.ok(!repos.has(key) && a.practical && !a.access && labels[a.localCategory], key)
    repos.add(key)
    assert.match(a.summary, /\p{Script=Han}/u)
    assert.ok(icons.includes(a.fullName.replace('/', '__')), key)
    assert.ok(a.downloads.windows || a.downloads.macos)
    for (const [os, file] of Object.entries(a.downloads)) {
      assert.match(file.name, os === 'windows' ? /\.(exe|msi)$/i : /\.(dmg|pkg)$/i)
      assert.doesNotMatch(file.name, /portable|unsigned|updater|uninstall/i)
      assert.ok(file.file && file.size > 0)
      assert.equal(decodeURIComponent(file.url), 'https://github.com/'+a.fullName+'/releases/download/'+a.version+'/'+file.name)
      assert.match(file.digest, /^sha256:[a-f0-9]{64}$/)
    }
  }
  for (const os of ['windows','macos']) {
    const items = prepare(practical, os)
    assert.equal(items.length, practical.filter(a => a.downloads[os]).length)
    assert.ok(query(items, 'calibre').some(a => a.fullName === 'kovidgoyal/calibre'))
    assert.ok(items.some(a => a.stars < 5000))
  }
})

test('GitHub picks add distinct searchable projects and separate guides from desktop packages', () => {
  assert.equal(github.filter(a => !a.community).length, 60)
  assert.equal(github.filter(a => a.community).length, 40)
  assert.equal(github.filter(a => !a.access).length, 30)
  assert.ok(github.some(a => a.community && a.stars < 5000))
  for (const a of github) {
    assert.ok(a.github && labels[a.localCategory], a.fullName)
    if (a.community) {
      assert.ok(['github.com','zhuanlan.zhihu.com','hellogithub.com'].includes(new URL(a.reference).hostname))
    } else assert.ok(a.stars >= 5000, a.fullName)
    assert.match(a.summary, /\p{Script=Han}/u)
    assert.ok(icons.includes(a.fullName.replace('/', '__')), a.fullName)
    if (a.access) {
      assert.equal(a.downloads, undefined)
      continue
    }
    for (const os of ['windows', 'macos']) {
      const file = a.downloads[os]
      assert.ok(file.file && file.size > 0)
      assert.equal(file.url, 'https://github.com/'+a.fullName+'/releases/download/'+a.version+'/'+file.name)
      assert.match(file.digest, /^sha256:[a-f0-9]{64}$/)
    }
  }
  for (const os of ['windows', 'macos']) {
    const original = [...seed.apps, ...extra.apps]
    const all = directory(prepare([...original, ...github], os))
    assert.equal(all.length, directory(prepare(original, os)).length + github.length)
    assert.equal(new Set(all.map(a => a.fullName.toLowerCase())).size, all.length)
    for (const [term, repo] of [['draw.io','jgraph/drawio-desktop'],['家庭相册','immich-app/immich'],
      ['EcoPaste','ayangweb/EcoPaste'],['番茄钟','Splode/pomotroid'],['FastAPI','fastapi/fastapi'],['Dagu','dagucloud/dagu'],['BookStack','BookStackApp/BookStack']]) {
      assert.ok(query(all,term).slice(0,5).some(a=>a.fullName===repo), term)
    }
  }
})

test('chart refresh can lower stars, keeps newer seed values and does not reorder or mutate the directory', () => {
  const catalog = { generatedAt: '2026-01-02T00:00:00Z', apps: [items[0], items[1], items[2], extra.apps[0]] }
  const at = Date.parse(catalog.generatedAt)/1000
  const stats = { stars:0, at, pushedAt:'2026-01-01T12:30:00Z' }
  const before = structuredClone(catalog)
  const [a,b,c,d] = catalog.apps.map(x => x.fullName.toLowerCase())
  const result = withCharts(catalog, { entries: { [a]:stats, [b]:{...stats,at:at-1}, [d]:{...stats,at:at+5}, unknown:stats } })
  assert.deepEqual(result.map(x => x.fullName.toLowerCase()),[a,b,c,d])
  assert.equal(result[0].stars,0)
  assert.equal(result[0].pushedAt,stats.pushedAt)
  assert.equal(result[1],catalog.apps[1])
  assert.equal(result[2],catalog.apps[2])
  assert.equal(result[3].stars,0)
  assert.deepEqual(catalog,before)
})

test('Chinese, repository, mixed case and multi-term searches share an index', () => {
  assert.equal(query(items, '思源笔记')[0].fullName, 'siyuan-note/siyuan')
  assert.equal(query(items, 'MICROSOFT/terminal')[0].title, 'Windows Terminal')
  assert.equal(query(items, '系统工具  powertoys')[0].fullName, 'microsoft/PowerToys')
  assert.equal(query(items, '  投屏  安卓 ')[0].title, 'scrcpy')
  assert.deepEqual(query(items, 'does-not-exist-123.456.789'), [])
})

test('sort by star count, last activity and application name without changing the catalog', () => {
  const ids = items.map(a => a.fullName)
  const stars = query(items, '')
  const recent = query(items, '', 'recent')
  const alpha = query(items, '', 'name')
  assert.ok(stars.every((a,i) => !i || stars[i-1].stars >= a.stars))
  assert.ok(recent.every((a,i) => !i || recent[i-1].pushedAt >= a.pushedAt))
  assert.ok(alpha.every((a,i) => !i || alpha[i-1].title.localeCompare(a.title,'zh-CN') <= 0))
  assert.deepEqual(items.map(a => a.fullName), ids)
})

test('only comparable stable versions produce update prompts', () => {
  assert.equal(newer('1.9.0', 'v1.10'), true)
  assert.equal(newer('1.10.0.2', 'v1.10.0.3'), true)
  assert.equal(newer('1.10.0.0', '1.10'), false)
  assert.equal(newer('1.10.0', '1.9.9'), false)
  for (const s of ['beta', 'V3.0-rc1', '2026.05-preview', 'nightly', undefined, '']) assert.equal(newer('1.0', s), false)
})

test('an early transfer event wins over late IPC responses and out-of-order chunks', () => {
  const job = { id: 14, status: 'queued', done: 0, size: 200 }
  const chunk = { ...job, status: 'downloading', done: 100 }
  const list = putTransfer([{...job, id: 15}], chunk)
  assert.deepEqual(putTransfer(list, job), list)
  assert.deepEqual(putTransfer(list, { ...chunk, done: 25 }), list)
  assert.deepEqual(list.map(t => t.id), [15, 14])
  for (const status of ['complete','cancelled','failed']) {
    const terminal = putTransfer(list, {...chunk, status})
    assert.equal(active(terminal[1]), false)
    assert.deepEqual(putTransfer(terminal, chunk), terminal)
  }
  assert.equal(bytes(1024 * 1536), '1.5 MB')
})

test('update status only follows the selected release, even after a filename collision', () => {
  const release = { file:'Jithub-0.2.1-windows-x64-Setup.exe', size:1200, sha256:'f'.repeat(64) }
  const activeJob = { repo:'@jithub', name:release.file, size:1200, status:'downloading', digest:'' }
  const renamed = { ...activeJob, name:'Jithub-0.2.1-windows-x64-Setup (1).exe', status:'complete', done:1200, digest:release.sha256 }
  const unrelated = [ {...activeJob,name:'Jithub-0.2.1-windows-x64.zip'}, {...activeJob,size:1199}, {...activeJob,repo:'test/app'},
    {...renamed,repo:'test/app'}, {...renamed,name:'Jithub-0.2.1-windows-x64.zip'}, {...renamed,done:1199},
    {...renamed,name:'Jithub-0.2.1-windows-x64-Setup (0).exe'}, {...renamed,digest:'1'.repeat(64)} ]
  assert.equal(updateTransfer(unrelated,release),undefined)
  assert.equal(updateTransfer([activeJob]),undefined)
  assert.equal(updateTransfer([activeJob,renamed],release),activeJob)
  assert.equal(updateTransfer([...unrelated,renamed],release),renamed)
})

test('switching download sources resets progress and rejects stale chunks', () => {
  const first = { id: 4, repo: '@jithub', status: 'downloading', done: 950, message: '' }
  const next = { ...first, done: 0, message: '从魔搭重新下载' }
  const list = putTransfer([first], next)
  assert.deepEqual(list, [next])
  assert.deepEqual(putTransfer(list, first), list)
  assert.equal(putTransfer(list, {...next,done:125})[0].done, 125)
})

test('offline app icons and storefront art ship with the application', () => {
  assert.equal(new Set(icons).size, icons.length)
  assert.equal(icons.length, readdirSync('public/icons').length)
  for (const key of icons) assert.ok(existsSync(`public/icons/${key}.webp`), key)
  for (const name of ['lively', 'power', 'music']) assert.ok(existsSync(`public/${name}.webp`))
})

test('executable, window and frontend consistently use Jithub branding', () => {
  assert.equal(config.productName, 'Jithub')
  assert.equal(config.identifier, 'app.jithub.desktop')
  assert.equal(config.app.windows[0].title, config.productName)
  assert.equal(pkg.version, config.version)
  assert.equal(read('src-tauri/Cargo.toml').match(/^version = "([^"]+)"/m)[1], pkg.version)
  assert.equal(pkg.name, config.productName.toLowerCase())
  assert.match(read('index.html'), /<title>Jithub<\/title>/)
  assert.match(read('index.html'), /href="\/jithub.svg"/)
  assert.match(read('src-tauri/Cargo.toml'), /\[\[bin\]\]\s*name = "Jithub"/)
  assert.ok(existsSync('public/jithub.svg'))
  for (const icon of config.bundle.icon) assert.ok(existsSync(`src-tauri/${icon}`))
  assert.equal(existsSync('public/logo.png'), false)
})

test('only the macOS override enables app and DMG bundles with a native icon', () => {
  const mac = JSON.parse(read('src-tauri/tauri.macos.conf.json'))
  assert.equal(config.bundle.active, false)
  assert.equal(mac.bundle.active, true)
  assert.deepEqual(mac.bundle.targets, ['app', 'dmg'])
  assert.ok(mac.bundle.icon.includes('icons/icon.icns'))
  const icon = readFileSync('src-tauri/icons/icon.icns')
  assert.equal(icon.toString('ascii', 0, 4), 'icns')
  assert.equal(icon.readUInt32BE(4), icon.length)
})
