import { compareVersions, newer, type Item } from './model.ts'

export type Operation = 'install' | 'upgrade' | 'uninstall'
export type Activity = { id: number; repo: string; operation: Operation; version: string; created: number; error: string }
export type Inventory = { versions: Record<string,string>; managed: string[]; history: Activity[] }

export function available(items: Item[], versions: Record<string,string>, ignored: Record<string,string>) {
  return new Set(items.filter(({fullName:id,version}) =>
    newer(versions[id],version) && compareVersions(ignored[id],version) !== 0
  ).map(i => i.fullName))
}

export function batchItems(items: Item[], updates: Set<string>, managed: string[], busy: Set<string>) {
  return items.filter(({fullName:id}) => updates.has(id) && managed.includes(id) && !busy.has(id))
}

export async function runBatch(ids: string[], run: (id: string) => Promise<void>) {
  const errors: string[] = []
  for (const id of ids) {
    try { await run(id) }
    catch (e) { errors.push(String(e)) }
  }
  return errors
}
