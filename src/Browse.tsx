import { useMemo, useState } from 'react'
import { ArrowUpRight, ChevronDown, SlidersHorizontal } from 'lucide-react'
import { CATEGORY_ORDER, type CategoryId } from './upstream/categories'
import { labels, platformLabel, query, type Item, type SortMode } from './model'
import { Empty, Grid, Section, Showcase, type Actions } from './ui'
import {ChartStatus,type ChartState} from './Charts'
import * as api from './bridge'
import { Projects, type MonthlyState } from './Monthly'
import { searchIssues, type PickedProject } from './issues'

const macPicks = [
  'iina/iina', 'p0deje/Maccy', 'exelban/stats', 'MonitorControl/MonitorControl', 'utmapp/UTM',
  'pqrs-org/Karabiner-Elements', 'CodeEditApp/CodeEdit', 'Homebrew/brew',
]
const picks = [
  'microsoft/PowerToys', 'rustdesk/rustdesk', 'siyuan-note/siyuan',
  'Flow-Launcher/Flow.Launcher', 'GopeedLab/gopeed', 'qier222/YesPlayMusic',
  'microsoft/terminal', 'Genymobile/scrcpy', 'team-spotube/spotube',
  'localsend/localsend', 'ShareX/ShareX', 'obsproject/obs-studio',
  'FreeCAD/FreeCAD', 'pbatard/rufus', 'marktext/marktext',
]

const featuredRepos = { windows: picks, macos: [...macPicks, ...picks] }

type CatalogProps = { items: Item[]; actions: Actions; monthly: MonthlyState }
export type BrowsePage = 'explore' | 'apps' | 'charts' | 'picks' | 'recent' | 'search'
export function Explore({ items, index, actions, go, monthly }: CatalogProps & { index: Map<string, Item>; go: (page: BrowsePage | 'monthly') => void }) {
  const latest = monthly.issues[0]
  const popular = useMemo(() => query(items, ''), [items])
  const recent = useMemo(() => query(items, '', 'recent'), [items])
  const featured = featuredRepos[actions.platform].flatMap(key => index.get(key) ?? [])
  return <>
    <Showcase items={index} open={actions.open}/>
    {featured.length > 0 && <Section title="精选应用" action={() => go('picks')}><Grid items={featured.slice(0, 6)} actions={actions}/></Section>}
    <Section title={`HelloGitHub · 第 ${latest.number} 期`} action={() => go('monthly')}>
      <Projects projects={latest.projects.slice(0, 4)} monthly={monthly} actions={actions}/>
    </Section>
    <Section title="热门排行" action={() => go('charts')}><Grid ranked items={popular.slice(0, 6)} actions={actions}/></Section>
    <Section title="近期活跃" action={() => go('recent')}><Grid items={recent.slice(0, 6)} actions={actions}/></Section>
  </>
}

const titles = { apps: '全部应用', charts: '热门排行', picks: '精选应用', recent: '近期活跃', search: '搜索结果' }
export function Browse({ page, items, actions, text, notice, chart, monthly }: CatalogProps & {
  chart: ChartState; page: Exclude<BrowsePage, 'explore'>; text: string; notice: (s: string) => void
}) {
  const [group, setGroup] = useState<CategoryId | ''>('')
  const [sort, setSort] = useState<SortMode>('stars')
  const [limit, setLimit] = useState(36)
  const search = page === 'search', ranked = page === 'charts'
  const view = useMemo(() => {
    const base = group ? items.filter(app => app.groups.includes(group)) : items
    if (page === 'picks') return featuredRepos[actions.platform].flatMap(key => base.find(app => app.fullName === key) ?? [])
    return query(base, text, page === 'recent' ? 'recent' : sort)
  }, [items, page, text, group, sort, actions.platform])
  const projects = useMemo(() => search && !group ? searchIssues(monthly.issues, text, view) : [], [search, group, monthly.issues, text, view])
  const githubSearch = () => api.searchGithub(text).catch(e => notice(String(e)))
  return <>
    <div className="page-title"><h1>{titles[page]} <small>{view.length + projects.length}</small></h1>
      {search && <button className="link" onClick={githubSearch}>在 GitHub 搜索 <ArrowUpRight size={16}/></button>}
      {page === 'apps' && <span className="muted">{platformLabel[actions.platform]}</span>}
      {ranked && <ChartStatus chart={chart} items={items}/>}
    </div>
    {ranked && <p className="chart-caption">按 GitHub 星标数排序，在前台每 5 分钟自动刷新。</p>}
    {page !== 'picks' && <div className="filters">
      <label className="selection"><SlidersHorizontal size={16}/>
        <select aria-label="应用分类" value={group} onChange={e => { setGroup(e.target.value as CategoryId | ''); setLimit(36) }}>
          <option value="">全部分类</option>
          {CATEGORY_ORDER.map(c => <option key={c} value={c}>{labels[c]}</option>)}
        </select><ChevronDown size={15}/>
      </label>
      {(page === 'apps' || search) && <label className="selection">
        <select aria-label="排序" value={sort} onChange={e => { setSort(e.target.value as SortMode); setLimit(36) }}>
          <option value="stars">{search ? '相关度优先' : '最受欢迎'}</option><option value="recent">最近活跃</option><option value="name">名称排序</option>
        </select><ChevronDown size={15}/>
      </label>}
    </div>}
    {view.length > 0 ? <Grid group={group} ranked={ranked} items={view.slice(0, limit)} actions={actions}/> :
      !projects.length && <Empty search title="没有找到匹配的应用" detail={group ? '试试其他分类或选择全部分类。' : '可以换个关键词，或在 GitHub 上继续搜索。'}/>}
    {view.length > limit && <button className="secondary more" onClick={() => setLimit(n => n + 36)}>加载更多 <ChevronDown size={16}/></button>}
    {projects.length > 0 && <ProjectResults key={text} projects={projects} actions={actions} monthly={monthly}/>}
  </>
}

function ProjectResults({ projects, actions, monthly }: { projects: PickedProject[]; actions: Actions; monthly: MonthlyState }) {
  const [limit, setLimit] = useState(36)
  return <Section title={`HelloGitHub 每月精选 · ${projects.length}`}>
    <Projects projects={projects.slice(0, limit)} actions={actions} monthly={monthly} showIssue/>
    {projects.length > limit && <button className="secondary more" onClick={() => setLimit(n => n + 36)}>加载更多项目 <ChevronDown size={16}/></button>}
  </Section>
}
