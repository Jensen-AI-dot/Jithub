import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, BookOpen, ChevronDown, RefreshCw, SlidersHorizontal } from 'lucide-react'
import * as api from './bridge'
import { missingIcons } from './artwork'
import { linkIssues, type PickedProject } from './issues'
import type { Item, Monthly } from './model'
import { Highlight, Icon, type Actions } from './ui'

export function useMonthly(initial: Monthly, items: Item[], notice: (s: string) => void) {
  const [data, setData] = useState(initial)
  const [icons, setIcons] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [warning, setWarning] = useState('')
  const pending = useRef(false)
  const issues = useMemo(() => linkIssues(data.issues, items), [data, items])
  const refresh = useCallback(async (manual = false) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const next = await api.refreshMonthly()
      setData(next)
      setWarning('')
      if (manual) notice(`月刊已同步至第 ${next.issues[0].number} 期`)
    } catch (e) {
      setWarning('更新失败，正在显示本地月刊')
      if (manual) notice(`月刊同步失败，已保留本地内容。${e}`)
    } finally { pending.current = false; setBusy(false) }
  }, [notice])
  useEffect(() => {
    const check = () => {
      if (!document.hidden && Date.now() - data.checked * 1000 >= 86_400_000) void refresh()
    }
    check()
    const timer = window.setInterval(check, 3_600_000)
    document.addEventListener('visibilitychange', check)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [data.checked, refresh])
  useEffect(() => {
    // Take one snapshot per successful sync. Failed images wait for the next sync.
    const repos = missingIcons(data.issues, icons)
    let cancelled = false
    async function load() {
      for (let i = 0; i < repos.length; i += 8) {
        const batch = await api.monthlyIcons(repos.slice(i, i + 8)).catch(() => ({}))
        if (cancelled) return
        const entries = Object.entries(batch).map(([repo, image]) => [repo.toLowerCase(), image])
        if (entries.length) setIcons(prev => ({ ...prev, ...Object.fromEntries(entries) }))
      }
    }
    void load()
    return () => { cancelled = true }
  }, [data.issues])
  function visit(number: number, repo?: string) {
    void api.openMonthly(number, repo).catch(e => notice(String(e)))
  }
  return { issues, icons, busy, warning, refresh, visit }
}
export type MonthlyState = ReturnType<typeof useMonthly>

type Props = { monthly: MonthlyState; actions: Actions }
export function Projects({ projects, actions, monthly, showIssue, text }: Props & { text?: string; projects: PickedProject[]; showIssue?: boolean }) {
  const terms = text?.toLowerCase().split(/\s+/) ?? []
  return <div className="rank-grid projects">{projects.map(({ number, category, repo, description, item }) => {
    const [owner, name] = repo.split('/')
    const label = item ? `查看应用 ${item.title}` : `在 GitHub 打开 ${repo}`
    return <article className="tile" key={repo}>
      <button className="app-info" aria-label={label} aria-description={description} title={`${repo}\n${description}`}
        onClick={() => item ? actions.open(item) : monthly.visit(number, repo)}>
        <Icon item={item ?? { fullName: repo, title: name }} webp={monthly.icons[repo.toLowerCase()]}/>
        <span className="info">
          <strong><Highlight text={item?.title ?? name} terms={terms}/></strong>
          <span className="meta">{showIssue && <>第 {number} 期<i/></>}<Highlight text={category} terms={terms}/><i/><span><Highlight text={owner} terms={terms}/></span></span>
          <span className="desc"><Highlight text={description} terms={terms}/></span>
        </span>
        <span className="get" aria-hidden="true">{item ? <><span>详情</span><ArrowRight size={15}/></> : <><span>GitHub</span><ArrowUpRight size={15}/></>}</span>
      </button>
    </article>
  })}</div>
}

export function MonthlyPage({ monthly, actions }: Props) {
  const [selected, select] = useState<number>()
  const [group, setGroup] = useState('')
  const { issues, visit, refresh, busy, warning } = monthly
  const issue = issues.find(i => i.number === selected) ?? issues[0]
  const categories = [...new Set(issue.projects.map(p => p.category))]
  const category = categories.includes(group) ? group : ''
  const projects = issue.projects.filter(p => !category || p.category === category)
  return <>
    <div className="page-title">
      <h1>HelloGitHub 每月精选 <small>{projects.length}</small></h1>
      <div className="chart-update">
        {warning && <span role="status" className="muted">{warning}</span>}
        <button className="link" disabled={busy} onClick={() => void refresh(true)}><RefreshCw size={15} className={busy ? 'spin' : ''}/>{busy ? '正在刷新…' : '刷新月刊'}</button>
      </div>
    </div>
    <div className="filters">
      <label className="selection"><BookOpen size={16}/>
        <select aria-label="月刊期号" value={issue.number} onChange={e => { select(Number(e.target.value)); setGroup('') }}>
          {issues.map(i => <option key={i.number} value={i.number}>第 {i.number} 期</option>)}
        </select><ChevronDown size={15}/>
      </label>
      <label className="selection"><SlidersHorizontal size={16}/>
        <select aria-label="月刊分类" value={category} onChange={e => setGroup(e.target.value)}>
          <option value="">全部分类</option>
          {categories.map(name => <option key={name} value={name}>{name}</option>)}
        </select><ChevronDown size={15}/>
      </label>
      <button className="link" onClick={() => visit(issue.number)}>阅读原文 <ArrowUpRight size={15}/></button>
    </div>
    <Projects monthly={monthly} actions={actions} projects={projects}/>
    <p className="hint">项目来自《HelloGitHub》第 {issue.number} 期。月刊原文摘录按 CC BY-NC-ND 4.0 授权。</p>
  </>
}
