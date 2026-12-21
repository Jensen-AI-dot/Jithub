import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import {projectMarkdown} from '../src/markdown.ts'
import {translationPlan, translatedText, pendingBatches, tutorialSection, tutorialPlan} from '../src/translation.ts'

function prepare(text, path = 'README.md') {
  const plan = translationPlan(text, path, 'QL-Win/QuickLook')
  const strings = plan.ranges.map(([a,b]) => text.slice(a,b))
  const render = results => renderToStaticMarkup(createElement(Markdown, {
    skipHtml: true,
    remarkPlugins: [gfm, [projectMarkdown, {mapText:results && translatedText(plan,results)}]],
  }, text))
  const answers = translations => Object.fromEntries(plan.ranges.flatMap(([a,b],i) =>
    translations[strings[i]] ? [[`${a}:${b}`,translations[strings[i]]]] : []))
  return {plan, strings, render, answers}
}

test('translation reads visible prose and leaves HTML attributes, images, URLs, comments and code alone', () => {
  const doc = prepare(['# QuickLook', '', '<!-- internal -->', '',
    '<div><a title="foo > bar" href="https://example.org"><b>Start here</b></a><img src="logo.png" alt="logo"></div>',
    '', '📦 **Download** [the app](https://example.com) and run `setup.exe`.', '',
    '![a picture](preview.png)', '', '<https://example.com>', '', 'test@example.org', '',
    'Press <kbd>Space</kbd> <code>preview()</code>', '',
    '<p>Preview <code>open filename</code><script>hidden()</script></p>', '',
    '```sh','scoop install quicklook','```', '', '    some command', '',
    '```mermaid', 'A --> B', '```', '', '| File | Action |','| --- | --- |','| `png` | Preview |'].join('\r\n'))
  assert.deepEqual(doc.strings,['Start here','Download','the app','and run','Press','Preview','File','Action'])
  const html = doc.render(doc.answers({'Start here':'从这里开始',Download:'下载','the app':'应用',Preview:'预览'}))
  assert.match(html, /从这里开始/)
  assert.match(html, /<strong>下载<\/strong> <a href="https:\/\/example.com">应用<\/a> and run <code>setup.exe<\/code>/)
  assert.match(html, /src="preview.png"/)
  assert.match(html, /<td>预览<\/td>/)
  assert.match(html, /scoop install quicklook/)
  assert.match(html, /请在 GitHub 仓库中查看这张图表。/)
  assert.match(doc.render(), /Start here/)
  assert.doesNotMatch(doc.render(), /从这里开始/)
})

test('tutorial translation uses README offsets and reuses repeated text without translating unrelated sections', () => {
  const text = ['😀 Overview', '', 'Open the app.', '', '## Usage', '', 'Open the app.',
    '', '### Preferences', '', 'Press `F1` to continue.', '', '## License', '', 'MIT'].join('\r\n')
  const section = tutorialSection(text)
  const {plan,answers} = prepare(text)
  const part = tutorialPlan(plan, section)
  assert.equal(section.start, text.lastIndexOf('Open the app.'))
  assert.deepEqual(part.ranges.map(([a,b]) => text.slice(a,b)), ['Open the app.', 'Preferences', 'Press', 'to continue.'])
  const cache = answers({'Open the app.':'打开应用。',Preferences:'偏好设置',Press:'按下','to continue.':'继续。'})
  assert.deepEqual(pendingBatches(part.ranges,cache), [])
  assert.deepEqual(pendingBatches(plan.ranges,cache).flat().map(([a,b])=>text.slice(a,b)), ['😀 Overview','Usage','License','MIT'])
  const html = renderToStaticMarkup(createElement(Markdown, {
    remarkPlugins: [gfm,[projectMarkdown,{mapText:translatedText(part,cache)}]],
  }, section.text))
  assert.match(html, /打开应用。/)
  assert.match(html, /按下 <code>F1<\/code> 继续。/)
  assert.doesNotMatch(html, /MIT|Overview/)
})

test('model output is literal text even inside HTML layouts, never new Markdown or HTML', () => {
  const doc = prepare('<h3>Heading</h3>\n\n**Text**')
  const attack = '![image](https://example.org/evil)<script>evil()</script> **text**'
  const html = doc.render(doc.answers({Heading:attack,Text:attack}))
  assert.doesNotMatch(html, /<img|<script|<strong>text/)
  assert.equal(html.match(/&lt;script&gt;/g).length, 2)
  assert.match(html, /<strong>!\[image\]/)
})

test('source ranges survive emoji, entity decoding, escapes, quotes and nested list prefixes', () => {
  const doc = prepare('😀 First &amp; next \\*star\\*\n\n> Some text\n> continued here\n\n- one\n  more\n\n<div>https://docs.test/start start</div>')
  assert.deepEqual(doc.strings,['😀 First','next','star','Some text','continued here','one','more','start'])
  const html = doc.render(doc.answers({'😀 First':'😀 先',next:'后',star:'星','continued here':'接下去',more:'更多',start:'开始'}))
  assert.match(html, /😀 先 &amp; 后 \*星\*/)
  assert.match(html, /接下去/)
  assert.match(html, /更多/)
  assert.match(html, /https:\/\/docs.test\/start 开始/)
})

test('author translations and Chinese prose need no requests, other scripts are recognized', () => {
  for (const path of ['docs/README_ZH.md','README_zh-CN.md','README.zh-Hans.md','README.cn.md']) {
    assert.equal(prepare('# Title\n\nLink to source',path).plan.chinese,true)
  }
  const chinese = prepare('这是一个 Windows 工具，可以快速预览本机文件。\n\n[English](./en.md)').plan
  assert.equal(chinese.chinese,true)
  assert.deepEqual(chinese.ranges,[])
  assert.deepEqual(prepare('`install`\n\n![image](url.png)\n\n# QuickLook').strings,[])
  assert.deepEqual(prepare('設定を変更する').strings,['設定を変更する'])
  assert.deepEqual(prepare('利用方法\n\nИнструкция по установке').strings,['Инструкция по установке'])
})

test('batches are ordered, bounded, and resume only missing ranges, including very long Unicode text', () => {
  const long = 'x'.repeat(1799)+'😀'+ 'é'.repeat(4000)
  const doc = prepare([long,...Array.from({length:55},(_,i)=>'Section '+i),'Section 1'].join('\n\n'))
  const {ranges} = doc.plan
  assert.equal(doc.strings.slice(0,4).join(''),long)
  assert.equal(doc.strings.filter(s=>s==='Section 1').length,1)
  const batches = pendingBatches(ranges,{})
  assert.deepEqual(batches.flat(),ranges)
  assert.ok(batches.length>4)
  for(const batch of batches){
    assert.ok(batch.length>0&&batch.length<=24)
    assert.ok(batch.reduce((n,[a,b])=>n+b-a,0)<=1800)
    assert.ok(JSON.stringify({cmd:'translate_readme',repo:'a'.repeat(241),revision:'a'.repeat(64),ranges:batch}).length<2048)
  }
  assert.ok(doc.strings.every(s=>s.isWellFormed()))
  const cached = Object.fromEntries(batches[0].map(r=>[r.join(':'),'完成']))
  assert.deepEqual(pendingBatches(ranges,cached),batches.slice(1))
  assert.deepEqual(pendingBatches(ranges,Object.fromEntries(ranges.map(r=>[r.join(':'),'完成']))),[])
})
