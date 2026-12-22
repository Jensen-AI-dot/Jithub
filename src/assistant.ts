import type { Item, Translations } from './model.ts'
import type { TranslationPlan } from './translation.ts'

export const services = {
  offline: ['不使用模型', ''],
  ollama: ['Ollama 本机', 'qwen3:4b'],
  bigmodel: ['智谱 AI', 'glm-4.7-flash'],
  siliconflow: ['硅基流动', 'Qwen/Qwen3-8B'],
  custom: ['自定义接口', 'jithub-free'],
}
export type Provider = keyof typeof services
export type Task = 'keywords' | 'search' | 'project' | 'notes'
export type Config = ReturnType<typeof defaults>
export type Match = {item: Item; reason: string}

// Tabs can remount while an earlier request for the same document is still in flight.
export function documentCache() {
  const answers = new Map<string,string>()
  const pending = new Map<string,Promise<string>>()
  return {
    get: (input:string) => answers.get(input),
    async store(input:string, request:Promise<string>) {
      pending.set(input,request)
      try {
        const answer = await request
        if (pending.get(input)!==request) return
        if (!answers.has(input) && answers.size>=24) answers.delete(answers.keys().next().value!)
        answers.set(input,answer)
        return answer
      } finally {
        if (pending.get(input)===request) pending.delete(input)
      }
    },
  }
}

export function defaults(provider: Provider) {
  return {provider,model:services[provider][1],apiKey:'',endpoint:''}
}

export function settingsError({provider,model,apiKey,endpoint}: Config) {
  if (provider === 'offline') return ''
  if (!model.trim()) return '请填写模型名称'
  if (provider === 'ollama' && /[:-]cloud/i.test(model)) return '请选择已下载的本地模型'
  if (provider === 'custom') {
    let url
    try { url = new URL(endpoint) } catch { return '请填写完整的 HTTPS 地址' }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      return '请填写不含凭据、查询参数和片段的 HTTPS 地址'
  } else if (provider !== 'ollama' && !apiKey.trim()) return '请填写此服务的 API Key'
  return ''
}

export function publicService(endpoint?:string) {
  if (!endpoint) return
  const config = {...defaults('custom'),endpoint}
  if (!settingsError(config)) return config
}

// Keep the UTF-16 budget, backing up if the cut would split an emoji or combining sequence.
const graphemes = new Intl.Segmenter(undefined,{granularity:'grapheme'})
function prefix(text:string, limit:number) {
  if (text.length<=limit) return text
  return text.slice(0,graphemes.segment(text).containing(limit)!.index)
}

export function searchInput(query: string, matches: {item:Pick<Item,'fullName'|'title'|'summary'>}[]) {
  const candidates = matches.slice(0,8).map(({item}) => ({
    id:item.fullName, title:prefix(item.title,160), summary:prefix(item.summary,200),
  }))
  return JSON.stringify({task:'search',query:prefix(query,300),candidates})
}

export function documentInput(task: 'project' | 'notes', item: Pick<Item,'fullName'|'title'>, text: string) {
  return JSON.stringify({task,repo:item.fullName,title:prefix(item.title,160),text:prefix(text,6000)})
}

export function rankedMatches<T extends {fullName:string}>(answer: string, candidates: {item:T}[]) {
  let rows
  try { rows = JSON.parse(answer)?.matches } catch { /* Keep local results. */ }
  const result: {item:T;reason:string}[] = []
  if (Array.isArray(rows)) for (const row of rows) {
    const match = candidates.find(({item})=> item.fullName === row?.id)
    if (!match || result.some(r=>r.item === match.item) || typeof row.reason !== 'string') continue
    const reason = row.reason.trim()
    if (!reason || reason.length > 300 || /:\/\/|[<>]/.test(reason)) continue
    result.push({item:match.item, reason})
    if (result.length === 3) break
  }
  if (!result.length) throw Error('没有可核对的推荐，已保留原始结果')
  return result
}

// Reuse the user's completed translation for excerpts. The model always receives the original.
export function translatedNotes(text:string, plan:TranslationPlan, translations:Translations) {
  if (!plan.ranges.length) return
  let cursor=0, result=''
  // Requests are deduplicated, but the excerpt must replace every occurrence in the source.
  for (const entries of plan.nodes.values()) for (const {source,from,to,key} of entries) {
    const translation=translations[key]
    if (!translation) return
    result+=text.slice(cursor,source)+translation
    cursor=source+(to-from)
  }
  return result+text.slice(cursor)
}

export function noteDigest(text: string) {
  const lines = text.replace(/^\s*(```|~~~)[\s\S]*?(?:^\s*\1\s*$|(?![\s\S]))/gm,'')
    .split('\n').filter(line => !/^\s*(?:#|<|!|\|)/.test(line))
    .map(line => line.replace(/^\s*(?:[-*+]|\d+\.)\s+/,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
      .replace(/https?:\/\/\S+/g,'')
      .replace(/`([^`]*)`|(?<![\p{L}\p{N}_*])(\*{1,3})(?=\S)([^*]+?)(?<=\S)\2(?![\p{L}\p{N}_*])/gu,'$1$3').trim())
    .filter(line => /\p{L}|\d\s*[*×]\s*\d/u.test(line))
  return [...new Set(lines)].slice(0,5).map(s=>s.length>150?prefix(s,150)+'…':s)
}
