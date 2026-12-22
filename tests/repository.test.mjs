import test from 'node:test'
import assert from 'node:assert/strict'
import { githubKeywords, mergeRepositories, repositoryName, repositoryRoute } from '../src/repository.ts'

test('automatic search sends keywords, not pasted links or local paths', () => {
  for (const query of ['cinetic', '录屏', 'C++ language:cpp', 'rust stars:>500']) {
    assert.equal(githubKeywords('  ' + query + '  '), query)
  }
  for (const input of [' ', 'owner/', 'owner/name', 'github.com/user', 'git@github.com:owner/name',
    'https://example.com/file?token=abc', 'C:\\Users\\file', '/home/user', 'a?token=123']) {
    assert.equal(githubKeywords(input), '', input)
  }
})

test('local results stay first, including catalog entries found only through GitHub', () => {
  const one = {fullName:'a/tool', title:'本地版本'}
  const two = {fullName:'b/extra', title:'目录项目'}
  const other = {fullName:'other/tool'}
  const rows = [other, {fullName:'A/Tool'}, {fullName:'B/Extra'}, {fullName:'other/TOOL'}]
  const matches = [one]
  const catalog = [one,two]
  assert.deepEqual(mergeRepositories(matches,catalog,rows), {local:[one,two],github:[other]})
  assert.deepEqual(mergeRepositories(matches,catalog,[]), {local:[one],github:[]})
})

test('recognizes public repository names, clone links and GitHub subpages', () => {
  for (const input of [
    ' OpenAI/Example.js ', 'github.com/OpenAI/Example.js/', 'https://www.github.com/OpenAI/Example.js.git',
    'git@github.com:OpenAI/Example.js.git', 'https://github.com/OpenAI/Example.js?tab=readme-ov-file#start',
    'https://github.com/OpenAI/Example.js/releases/tag/v1.0', 'https://github.com/OpenAI/Example.js/tree/main/src',
    'https://github.com/OpenAI/Example.js/issues/12', 'https://github.com/OpenAI/Example.js/blob/main/README.md',
  ]) assert.equal(repositoryName(input), 'OpenAI/Example.js', input)
  assert.equal(repositoryName('octo-org/.github'), 'octo-org/.github')
  assert.equal(repositoryName('a/b'), 'a/b')
})

test('leaves keywords alone and rejects unrelated hosts, credentials and invalid paths', () => {
  for (const input of [
    '', '截图', 'rust language:rust', 'GitHub', 'owner', 'a/b/c', 'a/..', './foo', 'a/.',
    'a/hi there', 'github.com/user', 'github.com/topics/rust', 'https://github.com/search?q=a/b',
    'https://github.com.evil.test/a/b', 'https://user@github.com/a/b', 'https://github.com@other.test/a/b',
    'https://github.com/a/%2e%2e', 'https://github.com/a/../b/c', 'https://github.com/a//b',
    'https://github.com/a/b%2Fc', 'file:///a/b', 'a/b?token=x', 'a/'+'x'.repeat(121),
  ]) assert.equal(repositoryName(input), undefined, input)
})

test('each project has its own reloadable internal route', () => {
  assert.equal(repositoryRoute('#/repo/owner/One'), 'owner/One')
  assert.equal(repositoryRoute('#/repo/owner/.github'), 'owner/.github')
  for (const hash of ['#other/a/b', '#/repo/https://github.com/a/b', '#/repo/a/b/c', '#/repo/a/..']) {
    assert.equal(repositoryRoute(hash), undefined)
  }
})
