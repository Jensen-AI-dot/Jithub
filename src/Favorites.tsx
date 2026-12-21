import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, CircleHelp, FileDown, FileUp, FolderOpen, ListChecks, ListPlus, Minus, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import * as api from './bridge'
import { catalogTitle, platformLabel, query, type Item } from './model'
import { compatibility, importName, nameError, readSetup, type Platforms, type SetupList } from './setupLists'
import { Empty, Grid, Icon, type Actions } from './ui'

type Props = {
  items: Item[]; platforms: Platforms; actions: Actions; browse: () => void; notice: (message: string) => void
}
type CatalogView = Pick<Props,'platforms'|'actions'> & { index: Map<string,Item> }

function Support({available}: {available: boolean}) {
  return available ? <span className="software-success"><Check size={15}/>可用</span> : <span><Minus size={15}/>未提供</span>
}

function Comparison({repos, platforms, actions, index, remove}: CatalogView & {
  repos: string[]; remove?: (repo: string) => void
}) {
  const {platform} = actions
  const {rows,other,current,target,unknown} = useMemo(() => compatibility(repos, platforms, platform), [repos,platforms,platform])
  const pending = rows.filter(row => row.current === undefined && index.get(row.repo.toLowerCase())?.projectIssue).length
  return <>
    <div className="setup-summary">
      <span>本机 {platformLabel[platform]} <b>{current}</b> 项可用</span>
      <span>换到 {platformLabel[other]} <b>{target}</b> 项可用</span>
      {!!pending && <span><CircleHelp size={15}/>{pending} 项需检查安装包</span>}
      {unknown > pending && <span><CircleHelp size={15}/>{unknown - pending} 项未收录</span>}
    </div>
    <div className={'setup-table'+(remove ? ' editable' : '')}>
      <div className="setup-row setup-head"><strong>应用 · {rows.length}</strong>
        <span>{platformLabel[platform]}</span><span>{platformLabel[other]}</span>
      </div>
      {rows.map(row => {
        const {repo} = row
        const item = index.get(repo.toLowerCase())
        const title = item?.title ?? catalogTitle(repo)
        const info = <><Icon item={{fullName:repo,title}}/><span className="software-name">
          <strong>{title}</strong><small>{repo}</small></span></>
        return <div key={repo} className="setup-row">
          {remove && item ? <button className="software-info" onClick={() => actions.open(item)} aria-label={'查看 '+title}>{info}</button>
            : <div className="setup-info">{info}</div>}
          {row.current === undefined ? <span className="setup-unknown">{item?.projectIssue?'详情中检查':'目录未收录'}</span> :
            <><Support available={row.current}/><Support available={!!row.target}/></>}
          {remove && <button className="icon-btn" title="移出清单" aria-label={'移出 '+title} onClick={() => remove(repo)}><X size={16}/></button>}
        </div>
      })}
    </div>
    <small className="setup-note">按当前目录的安装文件判断。未提供或未收录的项目仍会保留。</small>
  </>
}

function Picker({items, favorites, existing, chosen, change}: {
  items: Item[]; favorites: Item[]; existing: string[]; chosen: string[]; change: (repos: string[]) => void
}) {
  const [savedOnly, setSavedOnly] = useState(favorites.length > 0)
  const [text, setText] = useState('')
  const source = savedOnly ? favorites : items
  const matches = text.trim() ? query(source, text) : source
  const present = new Set(existing.map(r => r.toLowerCase()))
  return <>
    <div className="setup-source">
      <div className="segmented">
        <button aria-pressed={savedOnly} onClick={() => setSavedOnly(true)}>从收藏添加</button>
        <button aria-pressed={!savedOnly} onClick={() => setSavedOnly(false)}>应用目录</button>
      </div>
      <small role="status">已选 {chosen.length} 项</small>
    </div>
    <label className="library-search"><Search size={16}/><input type="search" aria-label="搜索待添加应用"
      placeholder={savedOnly ? '搜索已收藏的应用' : '搜索本机平台的应用'} value={text} onChange={e => setText(e.target.value)}/></label>
    <div className="setup-options">
      {matches.map(item => {
        const id = item.fullName, added = present.has(id.toLowerCase())
        return <label key={id}>
          <input type="checkbox" disabled={added} aria-label={item.title} checked={added || chosen.includes(id)}
            onChange={e => change(e.target.checked ? [...chosen,id] : chosen.filter(r => r !== id))}/>
          <Icon item={item}/><span className="software-name"><strong>{item.title}</strong><small>{id}</small></span>
          {added && <small>已在清单</small>}
        </label>
      })}
      {!matches.length && <p>{savedOnly ? '没有匹配的收藏，可切换到应用目录。' : '没有匹配的应用，请换个关键词。'}</p>}
    </div>
  </>
}

type Edit =
  | { mode: '新建清单' }
  | { mode: '导入预览'; name: string; repos: string[]; duplicates: number }
  | { mode: '添加应用' | '重命名' | '删除清单'; list: SetupList }
  | { mode: '移出清单'; list: SetupList; repo: string }

function Editor({edit, lists, items, favorites, view, close, done}: {
  edit: Edit; lists: SetupList[]; items: Item[]; favorites: Item[]; view: CatalogView
  close: () => void; done: (next: SetupList[], selected?: number) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const {mode} = edit
  const list = 'list' in edit ? edit.list : undefined
  const [name, setName] = useState(() => edit.mode === '导入预览' ? importName(edit.name, lists) : list?.name ?? '')
  const [chosen, setChosen] = useState<string[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const picking = mode === '新建清单' || mode === '添加应用'
  const naming = mode === '新建清单' || mode === '重命名' || mode === '导入预览'
  const destructive = mode === '删除清单' || mode === '移出清单'
  const invalid = naming && nameError(name,lists,list?.id)
  async function submit() {
    if (pending || invalid) return
    setPending(true)
    try {
      if (edit.mode === '删除清单') {
        await api.deleteSetupList(edit.list.id)
        done(lists.filter(l => l.id !== edit.list.id))
        return
      }
      const repos = edit.mode === '导入预览' ? edit.repos : edit.mode === '移出清单' ?
        edit.list.repos.filter(r => r !== edit.repo) : [...(list?.repos ?? []), ...chosen]
      if (repos.length > 5000) throw Error('每份清单最多支持 5000 项')
      const saved = await api.saveSetupList(list?.id ?? null, name.trim(), repos)
      done(list ? lists.map(l => l.id === list.id ? saved : l) : [...lists,saved], saved.id)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setPending(false) }
  }
  return <dialog ref={dialog} className={'software-confirm setup-editor'+(picking || mode === '导入预览' ? ' wide' : '')}
    aria-labelledby="setup-title" onCancel={e => pending ? e.preventDefault() : close()}>
    <h2 id="setup-title">{mode}{mode === '添加应用' && '到「'+list?.name+'」'}{destructive && '？'}</h2>
    {naming && <label className="setup-name">清单名称
      <input autoFocus={mode !== '导入预览'} value={name} placeholder="例如，办公电脑" onChange={e => { setName(e.target.value); setError('') }}/>
    </label>}
    {picking && <Picker items={items} favorites={favorites} existing={list?.repos ?? []} chosen={chosen} change={setChosen}/>}
    {edit.mode === '导入预览' && <>
      <p>{edit.duplicates > 0 && '已合并 '+edit.duplicates+' 个重复项。'}确认后将新建清单，保留原有清单和收藏，不会下载或安装软件。</p>
      <Comparison {...view} repos={edit.repos}/>
    </>}
    {edit.mode === '删除清单' && <p>将删除「{edit.list.name}」及其中的 {edit.list.repos.length} 条记录。收藏、其他清单和已安装的软件不受影响。</p>}
    {edit.mode === '移出清单' && <p>从「{edit.list.name}」移出 {edit.repo}。收藏与其他清单将保留。</p>}
    {(error || (name.trim() && invalid)) && <p role="alert" className="software-error">{error || invalid}</p>}
    <div className="inline">
      <button className="secondary" autoFocus={destructive} disabled={pending} onClick={close}>取消</button>
      <button className={destructive ? 'secondary software-error' : 'primary'} disabled={pending || !!invalid || (mode === '添加应用' && !chosen.length)}
        onClick={submit}>{destructive ? (mode === '删除清单' ? '确认删除' : '确认移出') : mode === '导入预览' ? '确认导入' : mode === '添加应用' ? '确认添加' : '保存清单'}</button>
    </div>
  </dialog>
}

export function Favorites({items,platforms,actions,browse,notice}: Props) {
  const [lists,setLists] = useState<SetupList[]>()
  const [error,setError] = useState('')
  const [showLists,setShowLists] = useState(false)
  const [selected,setSelected] = useState<number>()
  const [edit,setEdit] = useState<Edit>()
  const [exported,setExported] = useState('')
  const [busy,setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    api.getSetupLists().then(setLists).catch(e => setError('读取清单失败，请重新打开我的收藏。'+e))
  }, [])
  const index = useMemo(() => new Map(items.map(i => [i.fullName.toLowerCase(),i])), [items])
  const favorites = [...actions.saved].flatMap(id => index.get(id.toLowerCase()) ?? [])
  const view = {index,platforms,actions}
  const active = lists?.find(l => l.id === selected) ?? lists?.[0]
  async function preview(input: HTMLInputElement) {
    const source = input.files?.[0]
    if (!source) return
    input.value = ''
    setBusy(true); setError(''); setExported(''); notice('')
    try { setEdit({mode:'导入预览', ...await readSetup(source)}) }
    catch (e) { setError('未导入。'+(e instanceof Error ? e.message : String(e))) }
    finally { setBusy(false) }
  }
  async function exportFile(list: SetupList) {
    setBusy(true); setError(''); setExported(''); notice('')
    try { setExported(await api.exportSetupList(list)) }
    catch (e) { setError('导出失败。'+String(e)) }
    finally { setBusy(false) }
  }
  return <>
    <div className="page-title">
      <h1>我的收藏</h1>
      <div className="inline">
        <input ref={file} hidden type="file" accept=".json,application/json" aria-label="选择清单文件" onChange={e => preview(e.target)}/>
        <button className="secondary" disabled={!lists || busy} onClick={() => file.current?.click()}><FileUp size={16}/>导入清单</button>
        <button className="primary" disabled={!lists || busy} onClick={() => setEdit({mode:'新建清单'})}><ListPlus size={17}/>新建清单</button>
      </div>
    </div>
    <div className="tabs">
      <button aria-pressed={!showLists} onClick={() => setShowLists(false)}>全部收藏 {favorites.length}</button>
      <button aria-pressed={showLists} onClick={() => setShowLists(true)}>装机清单 {lists?.length}</button>
    </div>
    {error && <p role="alert" className="setup-error software-error">{error}</p>}
    {exported && <div className="setup-export" role="status">
      <span>已导出至 {exported}</span>
      {api.desktop && <button className="link" onClick={() => api.reveal().catch(e => notice(String(e)))}><FolderOpen size={16}/>打开文件夹</button>}
      <button className="icon-btn" aria-label="关闭导出提示" onClick={() => setExported('')}><X size={15}/></button>
    </div>}
    {!showLists ? favorites.length ? <Grid items={favorites} actions={actions}/> :
      <Empty title="还没有收藏" detail="点击应用旁的爱心，就能在这里找到它。" action={browse}/> :
      !lists ? !error && <p role="status">正在读取清单…</p> :
      !active ? <div className="empty"><ListChecks/><h2>按用途整理装机清单</h2>
        <p>从收藏或应用目录挑选软件，也可以导入另一台电脑的清单，查看 Windows 和 macOS 支持情况。</p></div> :
      <>
        <div className="setup-tools">
          <div className="inline">
            <label className="selection"><ListChecks size={17}/>
              <select aria-label="切换清单" value={active.id} onChange={e => setSelected(Number(e.target.value))}>
                {lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select><ChevronDown size={16}/>
            </label>
            <button className="icon-btn" disabled={busy} aria-label="重命名" title="重命名" onClick={() => setEdit({mode:'重命名',list:active})}><Pencil size={16}/></button>
            <button className="icon-btn" disabled={busy} aria-label="删除清单" title="删除清单" onClick={() => setEdit({mode:'删除清单',list:active})}><Trash2 size={16}/></button>
          </div>
          <div className="inline">
            <button className="secondary" disabled={busy} onClick={() => exportFile(active)}><FileDown size={16}/>导出清单</button>
            <button className="secondary" disabled={busy} onClick={() => setEdit({mode:'添加应用',list:active})}><Plus size={16}/>添加应用</button>
          </div>
        </div>
        {active.repos.length ? <div inert={busy}><Comparison {...view} repos={active.repos} remove={repo => setEdit({mode:'移出清单',list:active,repo})}/></div> :
          <div className="empty"><ListChecks/><h2>清单还是空的</h2><p>点击「添加应用」，从收藏或应用目录中选择。</p></div>}
      </>}
    {edit && lists && <Editor edit={edit} lists={lists} items={items} favorites={favorites} view={view} close={() => setEdit(undefined)}
      done={(next,id) => { setLists(next); setSelected(id); setShowLists(true); setError(''); setExported(''); setEdit(undefined); notice(id ? '清单已保存' : '清单已删除') }}/>}
  </>
}
