import catalogIcons from './icons.json' with { type: 'json' }
import monthlyIcons from '../data/monthly-icons.json' with { type: 'json' }
import type { Issue } from './model.ts'

// Keep the original case of bundled filenames, even if GitHub changes the repository casing.
const local = new Map<string, string>()
for (const [repo, source] of Object.entries(monthlyIcons)) {
  const key = source.startsWith('https://avatars.githubusercontent.com/') ? repo.split('/')[0] : repo.replace('/', '__')
  local.set(repo.toLowerCase(), `/monthly-icons/${key}.webp`)
}
for (const key of catalogIcons) local.set(key.replace('__', '/').toLowerCase(), `/icons/${key}.webp`)

export function localIcon(repo: string) {
  return local.get(repo.toLowerCase())
}

// Start with the latest issue. The desktop service only accepts small batches of listed repositories.
export function missingIcons(issues: Issue[], cached: Record<string, string>) {
  const missing = new Map<string, string>()
  for (const { projects } of issues) {
    for (const { repo } of projects) {
      const key = repo.toLowerCase()
      if (!local.has(key) && !cached[key] && !missing.has(key)) missing.set(key, repo)
    }
  }
  return Array.from(missing.values())
}
