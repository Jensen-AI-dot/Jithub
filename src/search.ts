import { pinyin } from 'pinyin-pro'
import type { Item, SortMode } from './model.ts'
import type { App } from './upstream/types.ts'
import { matchTopic, optionFor } from './alternatives.ts'
import { keywords } from './keywords.ts'

function phrase(text: string) {
  const value = text.toLowerCase()
  const syllables = /\p{Script=Han}/u.test(value) ? pinyin(value, { toneType: 'none', type: 'array' }) : []
  return { text, value, spelling: syllables.join(''), initials: syllables.map(s => s[0]).join('') }
}

export function searchIndex(app: App, title: string, summary: string, categories: string[]) {
  const names = [title, app.name, app.fullName].map(s => s.toLowerCase())
  const phrases = [title, ...keywords(names[2],summary), ...categories].map(phrase)
  const extra = [app.description, app.license, app.language, ...app.topics].join(' ').toLowerCase()
  const words = new Set([...names,summary.toLowerCase(),extra].join(' ').split(/[^a-z0-9+#]+/))
  return { names, phrases, words, summary: summary.toLowerCase(), extra }
}

type Index = ReturnType<typeof searchIndex>
const phonetic = (p: Index['phrases'][number], t: string) =>
  t.length >= 2 && (p.initials === t || p.spelling === t || (t.length >= 4 && p.spelling.startsWith(t)))

function searchTerms(input: string) {
  return input.trim().toLowerCase().replace(/(\p{Script=Han})([a-z0-9])/gu,'$1 $2')
    .replace(/([a-z0-9])(\p{Script=Han})/gu,'$1 $2').split(/\s+/).filter(Boolean)
}

// Use the same word boundaries for matching and highlighting.
function concepts({summary,phrases}: Index, term: string) {
  const has = (s: string) => summary.includes(s) || phrases.some(p => p.value.includes(s))
  if (term.startsWith('做') && term.length > 2 && has('制作'+term.slice(1))) return ['制作'+term.slice(1)]
  if (/^\p{Script=Han}{2,}(软件|工具|应用)$/u.test(term) && has(term.slice(0,-2))) return [term.slice(0,-2)]
  if (/^\p{Script=Han}{4,}$/u.test(term)) {
    for (let i=2;i<=term.length-2;i++) {
      const a = term.slice(0,i), b = term.slice(i)
      if (has(a) && has(b)) return [a,b]
    }
  }
  return []
}

function score(index: Index, term: string): number {
  const { names, phrases, summary, extra, words } = index
  if (names.includes(term)) return 10
  if (phrases.some(p => p.value === term || phonetic(p,term))) return 8
  if (names[0].startsWith(term) || names[1].startsWith(term)) return 7
  if (/^[a-z]{1,2}$/.test(term) && !words.has(term)) return 0
  // Ignore incidental three-letter matches inside a word (OBS in LobsterAI).
  // Keep word edges and explicit acronyms such as GPT in BingGPT.
  if (/^[a-z]{3}$/.test(term) && names.some(n => n.includes(term)) && !words.has(term)
      && !phrases[0].text.includes(term.toUpperCase())
      && !names.some(n => n.split(/[^a-z]/).some(w => w.startsWith(term) || w.endsWith(term)))) return 0
  if (names.some(n => n.includes(term))) return 6
  if (summary.includes(term)) return 5
  if (phrases.some(p => p.value.includes(term))) return 4
  if (extra.includes(term) && (!/^[a-z]{3}$/.test(term) || words.has(term))) return 2
  return concepts(index,term).length ? 1 : 0
}

// Show the matched alias when it isn't already visible on the result.
export function searchPreview(item: Item, input: string) {
  const { names, phrases, summary } = item.search
  const topic = matchTopic(input)
  if (topic && optionFor(topic,item)) return { terms: [input.trim()], detail: topic.brands.join(' / ')+' 的开源替代 · '+item.summary }
  const terms = searchTerms(input)
  const joined = terms.join('')
  for (const t of [...terms]) {
    if (!summary.includes(t) && !names[0].includes(t) && !phrases.some(p => p.value.includes(t))) {
      terms.push(...concepts(item.search,t))
    }
  }
  const phrase = phrases.find(p => p.value === joined || phonetic(p,joined))
    ?? phrases.find(p => terms.some(t => phonetic(p,t) || p.value === t))
  if (phrase && !terms.includes(phrase.value)) terms.unshift(phrase.value)
  const label = [phrase?.text, item.fullName, item.language, item.license, ...item.topics, ...phrases.map(p=>p.text)].find(s => {
    const value = s?.toLowerCase()
    return value && terms.some(t => value.includes(t) && !summary.includes(t) && !names[0].includes(t))
  })
  return { terms, detail: label ? label+' · '+item.summary : item.summary }
}

export function query(items: Item[], input: string, mode: SortMode='stars') {
  const key = input.trim().toLowerCase()
  const terms = searchTerms(key)
  const joined = terms.join('')
  const topic = key ? matchTopic(key) : undefined
  const hits = []
  for (const item of items) {
    const index = item.search
    let rank = 0
    if (key) {
      if (index.names.includes(key)) rank = 12
      else if (topic && optionFor(topic,item)) rank = 11
      else if (terms.length > 1 && index.phrases.some(p => p.spelling === joined || p.value === joined)) rank = 9
      else {
        const scores = terms.map(t => score(index,t))
        if (scores.includes(0)) continue
        rank = scores.reduce((a,b) => a+b,0)/terms.length
      }
    }
    hits.push({item,rank})
  }
  return hits.sort(({item:a,rank:x},{item:b,rank:y}) => {
    if (mode==='name') return a.title.localeCompare(b.title,'zh-CN')
    if (mode==='recent') return b.pushedAt.localeCompare(a.pushedAt)
    return y-x || b.stars-a.stars
  }).map(h => h.item)
}
