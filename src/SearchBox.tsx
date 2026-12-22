import { useState, type KeyboardEvent, type RefObject } from 'react'
import { Search, X } from 'lucide-react'
import type { Item } from './model'
import { searchPreview } from './search'
import { Highlight, Icon } from './ui'
import { openRepository, repositoryName } from './repository'

const historyKey = 'jithub.searchHistory'
const popular = {
  windows: ['截图', '录屏', '手机投屏', '远程桌面', '动态壁纸', '笔记'],
  macos: ['视频播放器', '剪贴板', '录屏', '远程桌面', '菜单栏管理', '翻译'],
}

function readHistory(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(historyKey) ?? '[]')
    if (Array.isArray(saved)) return saved.filter(s => typeof s === 'string' && s.trim()).slice(0,6)
  } catch { /* Search also works without persistent storage. */ }
  return []
}

type Props = {
  input: RefObject<HTMLInputElement | null>
  mac: boolean
  matches: Item[]
  text: string
  change: (s: string) => void
}

export function SearchBox({ input, mac, matches, text, change }: Props) {
  const [history, setHistory] = useState(readHistory)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [draft, setDraft] = useState<string>()
  const searching = !!text.trim()
  const apps = matches.slice(0,5)
  const common = popular[mac ? 'macos' : 'windows']
  const options = searching ? apps.map(a => a.title) : [...history, ...common]
  const visible = open && draft === undefined && options.length > 0 && (!searching || active >= 0)

  function save(next: string[]) {
    setHistory(next)
    try {
      if (next.length) localStorage.setItem(historyKey, JSON.stringify(next))
      else localStorage.removeItem(historyKey)
    } catch { /* Keep the in-memory history for this session. */ }
  }
  function update(value: string) {
    setActive(-1)
    setOpen(true)
    change(value)
  }
  function confirm(value: string) {
    const repo = repositoryName(value)
    const term = repo ?? value.trim()
    if (term) save([term, ...history.filter(s => s.toLowerCase() !== term.toLowerCase())].slice(0,6))
    change(term)
    setOpen(false)
    setActive(-1)
    input.current?.blur()
    if (repo) openRepository(repo)
  }
  function keydown(e: KeyboardEvent<HTMLInputElement>) {
    if (draft !== undefined || e.nativeEvent.isComposing || e.keyCode === 229) {
      e.stopPropagation()
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const option = visible ? options[active] : undefined
      confirm(option ?? text)
    } else if (e.key === 'Escape' && visible) {
      e.stopPropagation()
      setOpen(false)
      setActive(-1)
    } else if (options.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      const next = e.key === 'ArrowDown' ? (active+1)%options.length : (active <= 0 ? options.length-1 : active-1)
      setOpen(true)
      setActive(next)
      requestAnimationFrame(() => document.getElementById('suggestion-'+next)?.scrollIntoView({block:'nearest'}))
    }
  }
  function option(i: number) {
    return { id: 'suggestion-'+i, role: 'option', 'aria-selected': active === i, tabIndex: -1,
      onClick: () => confirm(options[i]) }
  }

  return <div className="search" role="search" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) { setOpen(false); setActive(-1) }
  }}>
    <Search size={19}/>
    <input ref={input} aria-label="搜索应用" placeholder="搜索本地目录和 GitHub，或粘贴仓库链接" maxLength={512}
      role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible ? 'suggestions' : undefined}
      aria-activedescendant={visible && options[active] ? 'suggestion-'+active : undefined}
      autoComplete="off" spellCheck={false} value={draft ?? text} onKeyDown={keydown}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
      onCompositionStart={e => setDraft(e.currentTarget.value)}
      onCompositionEnd={e => { setDraft(undefined); update(e.currentTarget.value) }}
      onChange={e => draft === undefined ? update(e.target.value) : setDraft(e.target.value)}/>
    {text ? <button className="icon-btn" aria-label="清空搜索" onClick={() => { update(''); input.current?.focus() }}><X size={17}/></button>
      : <kbd>{mac ? '⌘ K' : 'Ctrl K'}</kbd>}
    {visible && <div className="suggestions" onMouseDown={e => e.preventDefault()}>
      {!searching && history.length > 0 && <button className="clear-history link" aria-label="清空搜索历史"
        onClick={() => { save([]); setActive(-1); input.current?.focus() }}>清空</button>}
      <div role="listbox" id="suggestions" aria-label="搜索建议">
        {searching ? apps.map((app,i) => {
          const {terms,detail} = searchPreview(app,text)
          return <button key={app.fullName} {...option(i)}>
            <Icon item={app}/><span className="info"><strong><Highlight text={app.title} terms={terms}/></strong>
              <span className="desc"><Highlight text={detail} terms={terms}/></span></span>
          </button>
        }) : <>
          {history.length > 0 && <div role="group" aria-label="搜索历史">
            <div className="muted">搜索历史</div>
            {history.map((term,i) => <button key={term} {...option(i)}><span>{term}</span></button>)}
          </div>}
          <div role="group" aria-label="常用搜索">
            <div className="muted">常用搜索</div>
            {common.map((term,i) => <button key={term} {...option(history.length+i)}>{term}</button>)}
          </div>
        </>}
      </div>
    </div>}
  </div>
}
