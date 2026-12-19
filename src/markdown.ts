import type { Parents, PhrasingContent, RootContent } from 'mdast'

// Offsets refer to the original README. Mapped values are always text, never markup.
export type MapText = (value: string, start: number, end: number) => string
const protectedTag = /^<(\/?)(?:code|pre|kbd|samp|script|style)\b/i

// Only extract text, breaks and images from layout tags. Images still go through
// the same repository allowlist as Markdown images in ProjectInfo.
function layoutContent(html: string, start?: number, mapText?: MapText) {
  const parts: PhrasingContent[] = []
  if (!/^<\/?(?:a|b|br|center|details|div|em|h[1-6]|i|img|li|p|picture|span|strong|sub|summary|table|tbody|td|th|thead|tr)\b/i.test(html)) return parts
  let cursor = start, protectedDepth = 0
  for (const token of html.split(/(<!--[\s\S]*?-->|<(?:[^"'<>]|"[^"]*"|'[^']*')*>)/)) {
    const from = cursor
    if (cursor !== undefined) cursor += token.length
    const tag = protectedTag.exec(token)
    if (tag) {
      protectedDepth = Math.max(0, protectedDepth + (tag[1] ? -1 : 1))
    } else if (/^<img\s/i.test(token)) {
      const url = /\ssrc\s*=\s*(["'])(.*?)\1/i.exec(token)?.[2]
      const alt = /\salt\s*=\s*(["'])(.*?)\1/i.exec(token)?.[2]
      if (url) parts.push({ type: 'image', url: url.replaceAll('&amp;', '&'), alt: alt ?? '' })
    } else if (/^<br\s*\/?>/i.test(token)) {
      parts.push({ type: 'break' })
    } else if (!token.startsWith('<') && token.trim()) {
      const text = mapText && !protectedDepth && from !== undefined ? mapText(token, from, from + token.length) : token
      parts.push({ type: 'text', value: text.replace(/\s+/g, ' ') })
    }
  }
  return parts
}

// Run after Markdown parsing so examples, inline code and autolinks stay intact.
export function projectMarkdown({mapText}: {mapText?: MapText} = {}) {
  function visit(parent: Parents, protectedDepth = 0) {
    parent.children = parent.children.flatMap((node): RootContent[] => {
      const start = node.position?.start.offset, end = node.position?.end.offset
      if (node.type === 'html') {
        const tag = protectedTag.exec(node.value)
        if (tag && !node.value.slice(tag[0].length).includes('<')) {
          protectedDepth = Math.max(0, protectedDepth + (tag[1] ? -1 : 1))
        }
        const children = layoutContent(node.value, start, protectedDepth || start === undefined || start + node.value.length !== end ? undefined : mapText)
        if (['root', 'blockquote', 'listItem', 'footnoteDefinition'].includes(parent.type)) {
          return children.some(child => child.type !== 'break') ? [{ type: 'paragraph', children }] : []
        }
        return children
      }
      if (node.type === 'code' && node.lang?.toLowerCase() === 'mermaid') {
        return [{ type: 'paragraph', children: [{ type: 'text', value: '请在 GitHub 仓库中查看这张图表。' }] }]
      }
      if (node.type === 'text' && mapText && !protectedDepth && start !== undefined && end !== undefined) {
        node.value = mapText(node.value, start, end)
      }
      if ('children' in node) visit(node, protectedDepth)
      return [node]
    }) as typeof parent.children
  }
  return (tree: Parents) => visit(tree)
}
