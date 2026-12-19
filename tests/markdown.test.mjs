import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import {documentImage} from '../src/guide.ts'
import {projectMarkdown} from '../src/markdown.ts'

function render(text) {
  return renderToStaticMarkup(createElement(Markdown, {
    skipHtml: true,
    remarkPlugins: [gfm, projectMarkdown],
    components: {
      img: ({src, alt}) => {
        const url = documentImage(src, 'QL-Win/QuickLook', 'README.md')
        return url ? createElement('img', {src: url, alt, loading: 'lazy'}) : null
      },
    },
  }, text))
}

test('indented README layout renders as text and approved images, never as Markdown source', () => {
  const html = render(`<!-- hidden -->
<p>
  <a href="https://example.com">
    <img src="https://img.shields.io/stars" alt="Stars">
    <img src="assets/preview.png" onerror="alert(1)" alt="Preview">
  </a>
</p>

# QuickLook

<details>
  <summary><b>More</b></summary>

Text<br>Next
</details>

<script>alert(2)</script>`)
  assert.match(html, /<h1>QuickLook<\/h1>/)
  assert.match(html, /<img src="https:\/\/raw.githubusercontent.com\/QL-Win\/QuickLook\/HEAD\/assets\/preview.png" alt="Preview"/)
  assert.match(html, /More/)
  assert.match(html, /Text<br\/>\s*Next/)
  assert.doesNotMatch(html, /hidden|<pre>|!\[|shields\.io|details|summary|alert|onerror|<script>/)
})

test('README examples preserve HTML, autolinks and inline, fenced and indented code', () => {
  const html = render(['<https://example.com/docs>', '', '`<b>example</b>`', '',
    '```html', '<!-- demo --><div><img src="example.png"></div>', '```', '',
    '~~~powershell', 'scoop install quicklook', '~~~', '', '    <a>indented</a>'].join('\n'))
  assert.match(html, /href="https:\/\/example.com\/docs"/)
  assert.match(html, /<code>&lt;b&gt;example&lt;\/b&gt;<\/code>/)
  assert.match(html, /language-html.*&lt;!-- demo --&gt;&lt;div&gt;&lt;img src=&quot;example.png&quot;&gt;&lt;\/div&gt;/)
  assert.match(html, /language-powershell.*scoop install quicklook/)
  assert.match(html, /<pre><code>&lt;a&gt;indented&lt;\/a&gt;/)
  assert.doesNotMatch(html, /<img/)
})

test('only actual Mermaid blocks show the repository hint', () => {
  const html = render('```mermaid\nflowchart TB\nA --> B\n```\n\n````md\n```mermaid\ndemo\n```\n````')
  assert.match(html, /GitHub 仓库中查看这张图表/)
  assert.doesNotMatch(html, /flowchart TB/)
  assert.match(html, /```mermaid\ndemo/)
})
