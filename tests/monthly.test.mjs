import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import issues from '../data/hellogithub.json' with { type: 'json' }
import sources from '../data/monthly-icons.json' with { type: 'json' }
import catalogSources from '../data/icon-sources.json' with { type: 'json' }
import catalog from '../data/catalog.json' with { type: 'json' }
import extra from '../data/windows.json' with { type: 'json' }
import icons from '../src/icons.json' with { type: 'json' }
import { prepare } from '../src/model.ts'
import { localIcon, missingIcons } from '../src/artwork.ts'
import { linkIssues, searchIssues } from '../src/issues.ts'

const apps = prepare([...catalog.apps, ...extra.apps])
const linked = linkIssues(issues, apps)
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

test('each project resolves to an offline WebP with the correct filename, provenance and case', () => {
  const used = new Set(), referenced = new Set()
  const catalogFiles = new Set(icons)
  const shared = new Map(Object.entries(catalogSources).map(([repo, src]) => [repo.toLowerCase(), src]))
  const avatars = new Map()
  for (const app of apps) {
    const name = app.fullName.replace('/', '__')
    if (catalogFiles.has(name)) assert.equal(localIcon(app.fullName.toLowerCase()), `/icons/${name}.webp`)
  }
  for (const {repo} of projects) {
    const path = localIcon(repo)
    assert.ok(path, repo)
    assert.equal(localIcon(repo.toUpperCase()), path)
    const src = sources[repo] ?? shared.get(repo.toLowerCase())
    assert.ok(src, repo)
    const assetPath = new URL(src).pathname.split('/').slice(4).join('/')
    assert.doesNotMatch(assetPath, /paypal|donate|donation|buymeacoffee|sponsor|architecture|boilerplate|screenshot/i, repo)
    const file = readFileSync(`public${path}`)
    if (path.startsWith('/monthly-icons/')) {
      const owner = repo.split('/')[0]
      const avatar = src === `https://avatars.githubusercontent.com/${owner}?size=96` ||
        /^https:\/\/avatars\.githubusercontent\.com\/u\/\d+\?s=96&v=\d+$/.test(src)
      if (avatar) {
        // A successful response can still contain the same generic avatar for unrelated owners.
        const key = file.toString('base64')
        if (avatars.has(key)) assert.equal(avatars.get(key), owner, repo)
        avatars.set(key, owner)
      }
      assert.ok(avatar || src.startsWith(`https://raw.githubusercontent.com/${repo}/`) ||
        src.startsWith('https://raw.githubusercontent.com/microsoft/fluentui-emoji/'), repo)
      const name = (avatar ? owner : repo.replace('/', '__')) + '.webp'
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
