import {unified} from 'unified'
import parse from 'remark-parse'
import gfm from 'remark-gfm'
import type {Root, RootContent} from 'mdast'
import {documentImage} from './guide.ts'
import {projectMarkdown, type MapText} from './markdown.ts'
import type {TextRange, Translations} from './model.ts'

const parser = unified().use(parse).use(gfm)
// Match the public README command limits. Both ends count UTF-16 code units.
const maxUnits = 1800, maxItems = 24
const rangeKey = ([a,b]: TextRange) => `${a}:${b}`
type Replacement = {from: number; to: number; source: number; key: string}
export type TranslationPlan = {chinese: boolean; ranges: TextRange[]; nodes: Map<number, Replacement[]>}

// Keep addresses, literal Markdown in HTML layouts and decoded escape sequences
// out of requests. Soft line breaks can travel together when source and text agree.
const protectedText = /\b(?:[a-z][a-z\d+.-]*:\/\/|www\.)\S+|(?<![\w.+-])[\w.+-]+@[\w.-]+\.\w+|`+[^`]*`+|!?\[[^\[\]]*\]\([^)]+\)|&(?:#\d+|#x[\da-f]+|\w+);|\\[!-/:-@[-`{-~]/gi
function spans(source: string, value: string, add: (text: string, offset: number, local: number) => void) {
  let cursor = 0, local = 0
  // Markdown can strip list indentation and blockquote prefixes from wrapped lines.
  const lines = source === value ? [source] : source.split(/(\r\n|\r|\n)/)
  for (const line of lines) {
    const raw = line.replace(/^(?:[ \t]*>[ \t]?)+/, '')
    const base = cursor + line.length - raw.length
    cursor += line.length
    let offset = 0
    const skipped = [...raw.matchAll(protectedText)].map(m => [m.index, m[0].length])
    for (const [until, skip] of [...skipped, [raw.length, 0]]) {
      const part = raw.slice(offset, until)
      const at = base + offset
      offset = until + skip
      let pos = 0
      while (pos < part.length) {
        let end = Math.min(part.length, pos + maxUnits)
        if (end < part.length) {
          const space = part.lastIndexOf(' ', end)
          if (space > pos + maxUnits / 2) end = space
          else if (/[\uD800-\uDBFF]/.test(part[end - 1])) end--
        }
        const fragment = part.slice(pos, end)
        const text = fragment.trim()
        const start = at + pos + fragment.length - fragment.trimStart().length
        pos = end
        if (!/\p{L}/u.test(text)) continue
        const from = source === value ? start : value.indexOf(text, local)
        if (from < 0) continue
        add(text, start, from)
        local = from + text.length
      }
    }
  }
}

// Use the same parsed images and host restrictions as the rendered README.
export function projectImages(text:string, repo:string, path:string) {
  const root = parser.parse(text)
  projectMarkdown()(root)
  const urls = new Set<string>()
  function visit(node: Root | RootContent) {
    if (urls.size >= 8) return
    if (node.type === 'image') {
      const url = documentImage(node.url,repo,path)
      if (url && !/(?:^|[\/_.-])(?:badges?|logo|icons?|avatar|shields?)(?:[\/_.-]|$)/i.test(url.split('?')[0])) urls.add(url)
    } else if ('children' in node) node.children.forEach(visit)
  }
  visit(root)
  return [...urls]
}

// Use Markdown heading positions so code examples can't masquerade as a tutorial.
export function tutorial(text: string) {
  return tutorialSection(text)?.text ?? ''
}

export function tutorialSection(text: string) {
  const {children} = parser.parse(text)
  const heading = children.find(h => h.type==='heading' && h.children.some(node =>
    node.type==='text' && /^(?:\p{Extended_Pictographic}\uFE0F?\s*)?(?:quick ?start|getting started|usage|how to use|使用方法|快速入门|快速开始|开始使用|使用教程|使用说明|基本用法)\s*[:：]?$/iu.test(node.value.trim())))
  if (heading?.type!=='heading' || !heading.position) return
  const end = children.find(h=>h.type==='heading' && h.depth<=heading.depth && h.position!.start.line>heading.position!.start.line)
  const offset = heading.position.end.offset!
  const body = text.slice(offset, end?.position?.start.offset)
  const start = offset + body.length - body.trimStart().length
  const excerpt = body.trim().slice(0,4000)
  if (excerpt) return {text:excerpt, start}
}

// Render relative to the excerpt, but always request and cache original README ranges.
export function tutorialPlan(plan: TranslationPlan, section: {text:string; start:number}): TranslationPlan {
  const nodes: TranslationPlan['nodes'] = new Map()
  const keys = new Set<string>()
  const end = section.start + section.text.length
  for (const [start, entries] of plan.nodes) {
    if (start < section.start || start >= end) continue
    const visible = entries.filter(e => e.source + e.to - e.from <= end)
    for (const entry of visible) keys.add(entry.key)
    nodes.set(start - section.start, visible)
  }
  return {chinese:plan.chinese, nodes, ranges:plan.ranges.filter(r => keys.has(rangeKey(r)))}
}

export function translationPlan(text: string, path: string, repo: string): TranslationPlan {
  const nodes = new Map<number, Replacement[]>(), unique = new Map<string, TextRange>()
  const name = repo.split('/').pop()?.toLowerCase()
  if (/(?:^|\/)readme[._-](?:zh(?:[-_]cn|[-_]hans)?|cn)\.md$/i.test(path)) {
    return {chinese: true, ranges: [], nodes}
  }
  let han = 0, letters = 0, kana = false
  projectMarkdown({mapText(value, start, end) {
    spans(text.slice(start, end), value, (part, offset, from) => {
      if (part.toLowerCase() === name) return
      const chinese = part.match(/\p{Script=Han}/gu)?.length ?? 0
      const japanese = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(part)
      han += chinese
      letters += part.match(/\p{L}/gu)?.length ?? 0
      kana ||= japanese
      if (chinese && !japanese) return
      const range: TextRange = unique.get(part) ?? [start + offset, start + offset + part.length]
      unique.set(part, range)
      const entries = nodes.get(start) ?? []
      entries.push({from, to: from + part.length, source: start + offset, key: rangeKey(range)})
      nodes.set(start, entries)
    })
    return value
  }})(parser.parse(text))
  const chinese = !kana && han > 0 && han * 4 >= letters
  return {chinese, nodes, ranges: chinese ? [] : [...unique.values()]}
}

export function translatedText(plan: TranslationPlan, translations: Translations): MapText {
  return (value, start) => {
    const replacements = plan.nodes.get(start)
    if (!replacements) return value
    let output = '', cursor = 0
    for (const {from, to, key} of replacements) {
      output += value.slice(cursor, from) + (translations[key] ?? value.slice(from, to))
      cursor = to
    }
    return output + value.slice(cursor)
  }
}

export function pendingBatches(ranges: TextRange[], translations: Translations) {
  const batches: TextRange[][] = []
  let batch: TextRange[] = [], units = 0
  for (const range of ranges) {
    if (translations[rangeKey(range)]) continue
    const length = range[1] - range[0]
    if (batch.length === maxItems || units + length > maxUnits) {
      batches.push(batch)
      batch = []
      units = 0
    }
    batch.push(range)
    units += length
  }
  if (batch.length) batches.push(batch)
  return batches
}
