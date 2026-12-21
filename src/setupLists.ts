import type { Platform } from './model.ts'

export type SetupList = { id: number; name: string; repos: string[] }
export type Platforms = Record<string, Platform[]>
const maxRepos = 5000

export function nameError(name: string, lists: SetupList[], id?: number) {
  const text = name.trim()
  if (!text || [...text].length > 40 || /[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(text)) return '请输入 1 至 40 个字符的有效清单名称'
  return lists.some(list => list.id !== id && list.name.toLowerCase() === text.toLowerCase()) ? '已有同名清单，请换个名称' : ''
}

export function importName(name: string, lists: SetupList[]) {
  const names = new Set(lists.map(list => list.name.toLowerCase()))
  let next = name
  for (let i = 2; names.has(next.toLowerCase()); i++) {
    const suffix = ' ('+i+')'
    next = [...name].slice(0,40-suffix.length).join('') + suffix
  }
  return next
}

export function setupJson({name,repos}: SetupList) {
  return JSON.stringify({format:'jithub-setup', version:1, name, repos}, null, 2)
}

export function parseSetup(text: string) {
  let data
  try { data = JSON.parse(text) } catch { throw Error('文件不是有效的 JSON，请选择 Jithub 导出的清单') }
  if (data?.format !== 'jithub-setup' || data.version !== 1 || Object.keys(data).length !== 4 ||
      typeof data.name !== 'string' || !Array.isArray(data.repos)) throw Error('清单格式或版本不受支持')
  const error = nameError(data.name, [])
  if (error) throw Error(error)
  if (data.repos.length > maxRepos) throw Error('每份清单最多支持 5000 项')
  const unique = new Map<string,string>()
  for (const id of data.repos) {
    // Match store::valid_repo. Imported strings never become paths or download sources.
    if (typeof id !== 'string' || !/^(?!\.)[\w.-]{1,120}\/(?!\.)[\w.-]{1,120}$/.test(id)) throw Error('清单中有无效的项目标识')
    if (!unique.has(id.toLowerCase())) unique.set(id.toLowerCase(), id)
  }
  return {name: data.name.trim() as string, repos: [...unique.values()], duplicates: data.repos.length - unique.size}
}

export async function readSetup(file: File) {
  if (file.size > 2 * 1024 * 1024) throw Error('请选择不超过 2 MB 的清单文件')
  let text
  try { text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()) }
  catch { throw Error('无法读取文件，请选择 UTF-8 编码的 JSON 清单') }
  return parseSetup(text)
}

export function compatibility(repos: string[], platforms: Platforms, local: Platform) {
  const other: Platform = local === 'windows' ? 'macos' : 'windows'
  const index = new Map(Object.entries(platforms).map(([repo,os]) => [repo.toLowerCase(),os]))
  const rows = repos.map(repo => {
    const os = index.get(repo.toLowerCase())
    return {repo, current:os?.includes(local), target:os?.includes(other)}
  })
  return {
    rows, other,
    current: rows.filter(r => r.current).length, target: rows.filter(r => r.target).length,
    unknown: rows.filter(r => r.current === undefined).length,
  }
}
