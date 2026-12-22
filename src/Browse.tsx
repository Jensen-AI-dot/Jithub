import { useMemo, useState } from 'react'
import { ArrowUpRight, ChevronRight, ChevronDown, SlidersHorizontal } from 'lucide-react'
import { CATEGORY_ORDER, type CategoryId } from './upstream/categories'
import { labels, platformLabel, query, type Item, type SortMode } from './model'
import { Empty, Grid, Section, Showcase, type Actions } from './ui'
import {ChartStatus,type ChartState} from './Charts'
import * as api from './bridge'
import { Projects, type MonthlyState } from './Monthly'
import { searchIssues, type PickedProject } from './issues'

import { AlternativeHint } from './AlternativePage'
import type { Topic } from './alternatives'
import { collection, collections, type Collection, type Listings } from './discovery'

type CatalogProps = { listings: Listings; items: Item[]; actions: Actions; monthly: MonthlyState }
const arrivalLabel = '按本机首次收录时间排列，首次使用时包含已有目录，同批按星标排序。'
export type BrowsePage = 'explore' | 'apps' | 'charts' | Collection | 'search'
export function Explore({ items, index, actions, go, monthly, listings, shelf, select }: CatalogProps & {
  shelf: Collection; select: (key: Collection) => void; index: Map<string, Item>; go: (page: BrowsePage | 'monthly') => void }) {
  const latest = monthly.issues[0]
  const popular = useMemo(() => query(items, ''), [items])
  const featured = useMemo(() => collection(shelf,items,actions.platform,listings), [shelf,items,actions.platform,listings])
  return <>
    <Showcase items={index} open={actions.open}/>
    <section className="shelf" aria-label="应用推荐">
      <div className="section-top discovery">
        <div className="tabs" role="group" aria-label="推荐分区">
          {(Object.keys(collections) as Collection[]).map(key => <button key={key} aria-pressed={shelf===key} onClick={() => select(key)}>{collections[key]}</button>)}
        </div>
        {featured.length>6 && <button className="link" aria-label={'查看全部'+collections[shelf]} onClick={() => go(shelf)}>查看全部 <ChevronRight size={15}/></button>}
      </div>
      {shelf === 'arrivals' && <p className="chart-caption">{arrivalLabel}</p>}
      {featured.length ? <Grid items={featured.slice(0,6)} actions={actions}/> : <p className="muted">当前平台暂无此类推荐。</p>}
    </section>
    <Section title={`HelloGitHub · 第 ${latest.number} 期`} action={() => go('monthly')}>
      <Projects projects={latest.projects.slice(0, 4)} monthly={monthly} actions={actions}/>
    </Section>
    <Section title="热门排行" action={() => go('charts')}><Grid ranked items={popular.slice(0, 6)} actions={actions}/></Section>
  </>
}

const titles = { apps: '全部应用', charts: '热门排行', ...collections, search: '搜索结果' }
export function Browse({ page, assist, compare, items, listings, searchFilter, actions, text, notice, chart, monthly }: CatalogProps & {
  assist?: () => void
  compare: (topic: Topic) => void
  searchFilter: [CategoryId | '', (group: CategoryId | '') => void]
  chart: ChartState; page: Exclude<BrowsePage, 'explore'>; text: string; notice: (s: string) => void
}) {
  const filter = useState<CategoryId | ''>('')
  const [group, setGroup] = page === 'search' ? searchFilter : filter
  const [source, setSource] = useState('')
  const [sort, setSort] = useState<SortMode>('stars')
  const [limit, setLimit] = useState(36)
  const search = page === 'search', ranked = page === 'charts'
  const view = useMemo(() => {
    const filtered = source ? items.filter(a => (a.projectIssue ? 'projects' : a.practical ? 'practical' : a.community ? 'community' : a.github ? 'github' : 'apps') === source) : items
    if (search) return sort === 'stars' ? filtered : query(filtered, '', sort)
    const base = group ? filtered.filter(app => app.groups.includes(group)) : filtered
    if (page === 'apps' || page === 'charts') return query(base, '', sort)
    return collection(page,base,actions.platform,listings)
  }, [items, page, search, source, group, sort, actions.platform, listings])
  const projects = useMemo(() => search && !group && !source ? searchIssues(monthly.issues, text, view) : [], [search, source, group, monthly.issues, text, view])
  const githubSearch = () => api.searchGithub(text).catch(e => notice(String(e)))
  return <>
    <div className="page-title"><h1>{titles[page]} <small>{view.length + projects.length}</small></h1>
      {search && <div className="inline">{assist && <button className="link" onClick={assist}>用助手查找</button>}<button className="link" onClick={githubSearch}>在 GitHub 搜索 <ArrowUpRight size={16}/></button></div>}
      {page === 'apps' && <span className="muted">{platformLabel[actions.platform]}</span>}
      {ranked && <ChartStatus chart={chart} items={items}/>}
    </div>
    {ranked && <p className="chart-caption">按 GitHub 星标数排序，在前台每 5 分钟自动刷新。</p>}
    {page === 'arrivals' && <p className="chart-caption">{arrivalLabel}</p>}
    {page !== 'picks' && page !== 'essentials' && <div className="filters">
      <label className="selection"><SlidersHorizontal size={16}/>
        <select aria-label="应用分类" value={group} onChange={e => { setGroup(e.target.value as CategoryId | ''); setLimit(36) }}>
          <option value="">全部分类</option>
          {CATEGORY_ORDER.map(c => <option key={c} value={c}>{labels[c]}</option>)}
        </select><ChevronDown size={15}/>
      </label>
      {(page === 'apps' || search) && <label className="selection">
        <select aria-label="目录来源" value={source} onChange={e => { setSource(e.target.value); if (e.target.value === 'projects' && sort === 'recent') setSort('stars'); setLimit(36) }}>
          <option value="">全部来源</option>
          <option value="apps">{actions.platform === 'windows' ? 'GetFoss / Scoop' : 'GetFoss'}</option>
          <option value="practical">实用软件</option>
          <option value="github">GitHub 高星</option>
          <option value="community">社区推荐</option>
          <option value="projects">月刊收录</option>
        </select><ChevronDown size={15}/>
      </label>}
      {(page === 'apps' || search) && <label className="selection">
        <select aria-label="排序" value={sort} onChange={e => { setSort(e.target.value as SortMode); setLimit(36) }}>
          <option value="stars">{search ? '相关度优先' : source === 'projects' ? '收录顺序' : source ? '最受欢迎' : '默认排序'}</option>{source !== 'projects' && <option value="recent">最近活跃</option>}<option value="name">名称排序</option>
        </select><ChevronDown size={15}/>
      </label>}
    </div>}
    {source === 'practical' && <p className="chart-caption">从软件推荐清单和安装榜中精选。点「获取」查看适合本机的安装包。</p>}
    {source === 'github' && <p className="chart-caption">收录时至少有 5,000 个 GitHub 星标。点「获取」查看安装包，点「详情」了解使用或部署方式。</p>}
    {source === 'community' && <p className="chart-caption">选自知乎、HelloGitHub、OpenGithubs 和 GitHub 趋势榜，不限星标数。</p>}
    {source === 'projects' && <p className="chart-caption">项目来自 HelloGitHub。打开详情后会检查适合本机的安装包。</p>}
    {search && <AlternativeHint text={text} items={view} compare={compare}/>}
    {view.length > 0 ? <Grid text={text} group={group} ranked={ranked} items={view.slice(0, limit)} actions={actions}/> :
      !projects.length && <Empty search title="没有找到匹配的应用" detail={group ? '试试其他分类或选择全部分类。' : '可以换个关键词，或在 GitHub 上继续搜索。'}/>}
    {view.length > limit && <button className="secondary more" onClick={() => setLimit(n => n + 36)}>加载更多 <ChevronDown size={16}/></button>}
    {projects.length > 0 && <ProjectResults text={text} key={text} projects={projects} actions={actions} monthly={monthly}/>}
  </>
}

function ProjectResults({ text, projects, actions, monthly }: { text: string; projects: PickedProject[]; actions: Actions; monthly: MonthlyState }) {
  const [limit, setLimit] = useState(36)
  return <Section title={`HelloGitHub 每月精选 · ${projects.length}`}>
    <Projects text={text} projects={projects.slice(0, limit)} actions={actions} monthly={monthly} showIssue/>
    {projects.length > limit && <button className="secondary more" onClick={() => setLimit(n => n + 36)}>加载更多项目 <ChevronDown size={16}/></button>}
  </Section>
}
