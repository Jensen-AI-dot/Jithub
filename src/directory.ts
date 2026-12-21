import bundled from '../data/hellogithub.json' with { type: 'json' }
import groups from '../data/projects.json' with { type: 'json' }
import { linkIssues } from './issues.ts'
import { labels, type Item } from './model.ts'
import { searchIndex } from './search.ts'
import type { CategoryId } from './upstream/categories.ts'

// The reviewed list stays available offline even when an issue is later corrected.
const categories = new Map<string, string[]>(Object.entries(groups))
const projects: Item[] = linkIssues(bundled, []).flatMap(issue => issue.projects.flatMap(project => {
  const {repo, category, description, number, summary} = project
  const assigned = categories.get(repo) as CategoryId[] | undefined
  if (!assigned) return []
  const [owner,name] = repo.split('/')
  const app = {
    fullName:repo, owner, name, title:name, summary, description, language:category,
    groups:assigned, projectIssue:number, topics:['HelloGitHub', `第${number}期`],
    url:`https://github.com/${repo}`, homepage:null, stars:0, forks:0, avatar:'', license:'', pushedAt:'',
  }
  return [{...app, search:searchIndex(app,name,summary,assigned.map(group=>labels[group]))}]
}))

export function directory(apps: Item[]) {
  const current = new Set(apps.map(a=>a.fullName.toLowerCase()))
  return apps.concat(projects.filter(p=>!current.has(p.fullName.toLowerCase())))
}
