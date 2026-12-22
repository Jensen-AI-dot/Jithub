import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import issues from '../data/hellogithub.json' with { type: 'json' }
import sources from '../data/monthly-icons.json' with { type: 'json' }
import catalogSources from '../data/icon-sources.json' with { type: 'json' }
import catalog from '../data/catalog.json' with { type: 'json' }
import extra from '../data/windows.json' with { type: 'json' }
import icons from '../src/icons.json' with { type: 'json' }
import { prepare, query, labels } from '../src/model.ts'
import { directory } from '../src/directory.ts'
import groups from '../data/projects.json' with { type: 'json' }
import { localIcon, missingIcons } from '../src/artwork.ts'
import { linkIssues, searchIssues } from '../src/issues.ts'
import { highlights, similar } from '../src/product.ts'
import { projectImages, tutorial } from '../src/translation.ts'

const apps = prepare([...catalog.apps, ...extra.apps])
const linked = linkIssues(issues, apps)

test('the directory adds exactly the 914 missing repositories to both platforms', () => {
  const original = [...catalog.apps, ...extra.apps]
  const existing = new Set(['windows','macos'].flatMap(os=>prepare(original,os).map(a=>a.fullName.toLowerCase())))
  const missing = issues.flatMap(i=>i.projects.map(p=>p.repo)).filter(repo=>!existing.has(repo.toLowerCase()))
  assert.equal(missing.length,914)
  assert.deepEqual(new Set(Object.keys(groups)),new Set(missing))
  for (const platform of ['windows','macos']) {
    const base = prepare(original,platform)
    const all = directory(base)
    assert.equal(all.length,base.length+914)
    assert.equal(new Set(all.map(a=>a.fullName.toLowerCase())).size,all.length)
    for (const app of all.filter(a=>a.projectIssue)) {
      assert.ok(app.groups.length && app.groups.every(g=>Object.hasOwn(labels,g)))
      assert.deepEqual(app.groups,groups[app.fullName])
      assert.equal(app.downloads,undefined)
      assert.ok(localIcon(app.fullName) || sources[app.fullName]?.startsWith('https://avatars.githubusercontent.com/'))
    }
    const snow = query(all,'mg-chao/snow-shot')
    assert.equal(snow.length,1)
    assert.equal(snow[0].projectIssue,128)
    assert.ok(query(all.filter(a=>a.groups.includes('graphics')),'录屏').includes(snow[0]))
    assert.ok(query(all,'第128期').includes(snow[0]))
    assert.ok(query(all,'astroterm')[0].projectIssue)
    assert.equal(searchIssues(linkIssues(issues,all),'snow-shot',snow).length,0)
    const synced = {...base[0],fullName:'MG-CHAO/Snow-Shot'}
    const next = directory([...base,synced])
    assert.deepEqual(next.filter(a=>a.fullName.toLowerCase()==='mg-chao/snow-shot'),[synced])
  }
})

test('monthly projects support highlights and similar catalog apps without becoming installable', () => {
  const snow = linked.find(i=>i.number===128).projects.find(p=>p.repo==='mg-chao/snow-shot')
  assert.equal(snow.item, undefined)
  const item = {fullName:snow.repo,summary:snow.summary,topics:[]}
  assert.deepEqual(highlights(item), ['屏幕截图','屏幕录制','文字识别'])
  const matches = similar(item, apps)
  assert.ok(matches.some(a=>a.fullName==='ShareX/ShareX'))
  assert.ok(matches.every(a=>apps.includes(a)))
})

test('monthly project screenshots accept repository images, skip badges, code and untrusted URLs', () => {
  const text = [
    '<div><img src="docs/images/snow-shot-poster.svg" alt="主界面"></div>',
    '![重复](./docs/images/snow-shot-poster.svg)',
    '![界面](./docs/window.png)',
    '![logo](icons/logo.svg)',
    '![统计](https://example.org/test.png)',
    '![无关仓库](https://raw.githubusercontent.com/someone/other/HEAD/test.png)',
    '```md\n![示例](docs/ignored.png)\n```',
  ].join('\n\n')
  const root = 'https://raw.githubusercontent.com/mg-chao/snow-shot/HEAD/'
  assert.deepEqual(projectImages(text,'mg-chao/snow-shot','README.zh-CN.md'), [
    root+'docs/images/snow-shot-poster.svg',root+'docs/window.png',
  ])
})

test('an emoji-prefixed Chinese quick start stops before the developer section', () => {
  assert.equal(tutorial('## 🚀 开始使用\n\n1. 框选截图。\n\n## 🛠 开发\n\n代码'), '1. 框选截图。')
})
const projects = linked.flatMap(issue => issue.projects)

test('all 24 bundled issues include full project lists and Chinese descriptions, even for catalog apps', () => {
  assert.deepEqual(issues.map(i => i.number), Array.from({length: 24}, (_, i) => 128 - i))
  assert.deepEqual(issues.map(i => i.projects.length), [41,42,39,40,40,38,39,40,39,41,41,39,40,41,39,40,42,41,41,43,38,43,42,40])
  assert.equal(projects.length, 969)
  assert.equal(new Set(projects.map(p => p.repo.toLowerCase())).size, projects.length)
  for (const {repo, category, summary, description} of projects) {
    assert.match(repo, /^[a-z0-9_-][a-z0-9._-]*\/[a-z0-9_-][a-z0-9._-]*$/i)
    assert.ok(category.trim() && summary.length <= 160)
    assert.match(summary, /\p{Script=Han}/u, repo)
    assert.match(description, /\p{Script=Han}/u, repo)
  }
  assert.equal(searchIssues(linked, 'HelloGitHub', []).length, projects.length)
  assert.equal(searchIssues(linked, '星座 第128期', [])[0].repo, 'da-luce/astroterm')
  assert.equal(searchIssues(linked, '天文馆 第128期', [])[0].repo, 'da-luce/astroterm')
  assert.equal(searchIssues(linked, 'QuickLook 第126期', [])[0].item.title, 'QuickLook')
})

test('bundled project assets resolve by provenance and case while owner avatars are never displayed', () => {
  const used = new Set(), referenced = new Set()
  const catalogFiles = new Set(icons)
  const shared = new Map(Object.entries(catalogSources).map(([repo, src]) => [repo.toLowerCase(), src]))
  for (const [repo, url] of Object.entries({...catalogSources, ...sources})) {
    if (new URL(url).hostname === 'avatars.githubusercontent.com') {
      assert.equal(localIcon(repo), undefined, repo)
      assert.equal(localIcon(repo.toUpperCase()), undefined, repo)
    }
  }
  for (const app of apps) {
    const name = app.fullName.replace('/', '__')
    if (catalogFiles.has(name) && shared.get(app.fullName.toLowerCase()).startsWith('https://raw.githubusercontent.com/')) {
      assert.equal(localIcon(app.fullName.toLowerCase()), `/icons/${name}.webp`)
    }
  }
  for (const {repo} of projects) {
    const path = localIcon(repo)
    assert.equal(localIcon(repo.toUpperCase()), path)
    const src = sources[repo] ?? shared.get(repo.toLowerCase())
    assert.ok(src, repo)
    if (src.startsWith('https://avatars.githubusercontent.com/')) {
      assert.equal(path, undefined, repo)
      if (sources[repo]) {
        used.add(repo.split('/')[0] + '.webp')
        referenced.add(repo)
      }
      continue
    }
    assert.ok(path, repo)
    const assetPath = new URL(src).pathname.split('/').slice(4).join('/')
    assert.doesNotMatch(assetPath, /paypal|donate|donation|buymeacoffee|sponsor|architecture|boilerplate|screenshot/i, repo)
    const file = readFileSync(`public${path}`)
    if (path.startsWith('/monthly-icons/')) {
      assert.ok(src.startsWith(`https://raw.githubusercontent.com/${repo}/`) ||
        src.startsWith('https://raw.githubusercontent.com/microsoft/fluentui-emoji/'), repo)
      const name = repo.replace('/', '__') + '.webp'
      assert.equal(path, `/monthly-icons/${name}`)
      used.add(name)
      referenced.add(repo)
    } else assert.ok(path.startsWith('/icons/'), repo)
    assert.equal(file.toString('ascii', 0, 4), 'RIFF', path)
    assert.equal(file.readUInt32LE(4) + 8, file.length, path)
    assert.equal(file.toString('ascii', 8, 12), 'WEBP', path)
  }
  assert.deepEqual(new Set(Object.keys(sources)), referenced)
  assert.deepEqual(new Set(readdirSync('public/monthly-icons')), used)
  assert.deepEqual(missingIcons(issues, {}), [])
})

test('new issues request only missing images once, newest first, and retry incomplete results', () => {
  const future = [
    { number: 130, projects: [{repo: 'New/App'}, {repo: 'New/Tool'}, {repo: 'da-luce/Astroterm'}] },
    { number: 129, projects: [{repo: 'new/app'}, {repo: 'Older/App'}, {repo: 'Microsoft/PowerToys'}] },
    ...issues,
  ]
  assert.deepEqual(missingIcons(future, {}), ['New/App', 'New/Tool', 'Older/App'])
  assert.deepEqual(missingIcons(future, {'new/app': 'image', 'older/app': 'image'}), ['New/Tool'])
})

test('monthly search matches summaries and issue numbers, deduplicates and preserves catalog membership', () => {
  const item = { fullName: 'Example/App' }
  const project = { repo: 'example/APP', summary: '截图和录屏', category: 'C++' }
  const list = linkIssues([
    { number: 102, projects: [project, {...project, repo:'Other/Tool'}] },
    { number: 101, projects: [{...project, repo:'other/tool'}] },
  ], [item])
  assert.equal(list[0].projects[0].item, item)
  assert.equal(list[0].projects[1].item, undefined)
  assert.deepEqual(searchIssues(list, 'helloGITHUB 录屏', [item]).map(a => a.repo), ['Other/Tool'])
  assert.equal(searchIssues(list, 'c++ 截图', []).length, 2)
  assert.equal(searchIssues(list, 'other 第101期', [item])[0].number, 101)
  assert.equal(searchIssues(list, 'EXAMPLE/app', [])[0].item, item)
  assert.deepEqual(searchIssues(list, '不存在', []), [])
})
