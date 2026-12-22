import type { Repository } from './bridge'
import type { Item } from './model'

function validName(value: string) {
  return /^[a-zA-Z0-9_-]{1,120}\/(?!\.{1,2}$)[a-zA-Z0-9._-]{1,120}$/.test(value)
}

// Pasted links, local paths and partial repository addresses are not search terms.
export function githubKeywords(input: string) {
  const text = input.trim()
  if (/^(?:git@|[~/]|[\w.-]+\/)|:\/\/|\\|[?&]\w+=/i.test(text)) return ''
  return text
}

export function mergeRepositories(matches: Item[], catalog: Item[], results: Repository[]) {
  if (!results.length) return { local: matches, github: [] }
  const known = new Map(catalog.map(item => [item.fullName.toLowerCase(), item]))
  const seen = new Set(matches.map(item => item.fullName.toLowerCase()))
  const local = [...matches]
  const github: Repository[] = []
  for (const result of results) {
    const id = result.fullName.toLowerCase()
    if (seen.has(id)) continue
    seen.add(id)
    const item = known.get(id)
    if (item) local.push(item)
    else github.push(result)
  }
  return { local, github }
}

export function repositoryName(input: string) {
  const text = input.trim()
  const link = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:)([^/?#]+)\/([^/?#]+)(?:[/?#].*)?$/i.exec(text)
  if (link && /^(topics|orgs|settings|users|marketplace|collections|features|sponsors)$/i.test(link[1])) return
  const name = (link ? link[1] + '/' + link[2] : text).replace(/\.git$/i, '')
  if (validName(name)) return name
}

export function repositoryRoute(hash: string) {
  const name = hash.slice('#/repo/'.length)
  if (hash.startsWith('#/repo/') && validName(name)) return name
}

export function openRepository(repo: string) {
  if (!validName(repo)) return
  window.location.hash = '/repo/' + repo
  window.history.replaceState({fromJithub: true}, '')
}
