import catalogIcons from '../data/icon-sources.json' with { type: 'json' }
import monthlyIcons from '../data/monthly-icons.json' with { type: 'json' }
import type { Issue } from './model.ts'

// Keep the original case of bundled filenames, even if GitHub changes the repository casing.
const local = new Map<string, string | undefined>()
for (const [folder, sources] of [['monthly-icons', monthlyIcons], ['icons', catalogIcons]] as const) {
  for (const [repo, source] of Object.entries(sources)) {
    // Keep old avatar entries out of bulk refresh. Resolve them only when visible.
    const path = source.startsWith('https://raw.githubusercontent.com/') ? `/${folder}/${repo.replace('/', '__')}.webp` : undefined
    local.set(repo.toLowerCase(), path)
  }
}
local.set('jensen-ai-dot/jithub', '/jithub.svg')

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
