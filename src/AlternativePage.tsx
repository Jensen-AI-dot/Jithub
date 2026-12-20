import { useState } from 'react'
import { ArrowRight, ChevronDown, ChevronRight, Heart, Search, X } from 'lucide-react'
import { choices, findTopics, matchTopic, optionFor, topics, type Topic } from './alternatives'
import { platformLabel, type Item } from './model'
import { Icon, type Actions } from './ui'

export function AlternativeHint({text, items, compare}: {text: string; items: Item[]; compare: (topic: Topic) => void}) {
  const topic = matchTopic(text)
  if (!topic || !choices(topic,items).length) return null
  return <button className="alternative-hint" onClick={() => compare(topic)}>
    <span>对比 {topic.brands.join('、')} 的开源替代</span><ArrowRight size={17}/>
  </button>
}

export function AlternativeInfo({item}: {item: Item}) {
  const topic = topics.find(t => optionFor(t,item))
  if (!topic) return null
  const option = optionFor(topic,item)!
  return <details className="alternative-info">
    <summary>替代参考 · {topic.brands.join(' / ')}</summary>
    <p>{option.language} · 上手难度 · {option.effort}</p>
    <p>{option.fit}</p><p>{option.limit}</p>
  </details>
}

export function Alternatives({items, actions, selected, select}: {
  items: Item[]; actions: Actions; selected?: Topic; select: (topic: Topic) => void
}) {
  const [filter,setFilter] = useState('')
  const list = findTopics(items,filter)
  const current = selected && list.includes(selected) ? selected : list[0]
  const matches = current ? choices(current,items) : []
  return <>
    <div className="page-title"><h1>开源替代</h1><span className="muted">{platformLabel[actions.platform]} · {list.length} 个场景</span></div>
    <div className="alternative-layout">
      <div className="scenario-picker">
        <div className="scenario-search">
          <Search size={17}/><input aria-label="搜索开源替代" placeholder="软件名或用途，如 Notion" maxLength={100}
            value={filter} onChange={e => setFilter(e.target.value)} onKeyDown={e => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) setFilter('')
            }}/>
          {filter && <button aria-label="清空替代搜索" onClick={() => setFilter('')}><X size={16}/></button>}
        </div>
        <div className="scenario-list" role="group" aria-label="选择使用场景">
          {list.map(topic => <button key={topic.title} aria-pressed={topic === current} onClick={() => select(topic)}>
            <span><strong>{topic.title}</strong><small>{topic.brands.join(' / ')}</small></span><ChevronRight size={16}/>
          </button>)}
        </div>
        {current && <label className="selection scenario-select">
          <select aria-label="选择使用场景" value={current.title}
            onChange={e => select(list[e.target.selectedIndex])}>
            {list.map(topic => <option key={topic.title} value={topic.title}>{topic.title} · {topic.brands.join(' / ')}</option>)}
          </select><ChevronDown size={16}/>
        </label>}
      </div>
      {current ? <section className="comparison" aria-label={current.title}>
        <h2>{current.title}</h2>
        <p className="muted">正在用 {current.brands.join(' 或 ')}？可以试试以下应用。</p>
        {matches.map(({item,option}) => {
          const id = item.fullName, liked = actions.saved.has(id)
          return <article key={id} aria-label={item.title}>
            <div className="comparison-heading">
              <Icon item={item}/>
              <div><h3>{item.title}</h3><small>{id in actions.installed && '已安装 · '}{option.license}</small></div>
              <button className={'icon-btn heart'+(liked?' liked':'')} aria-pressed={liked} aria-label={(liked?'取消收藏 ':'收藏 ')+item.title} onClick={() => actions.save(item)}>
                <Heart size={18} fill={liked?'currentColor':'none'}/>
              </button>
              <button className="secondary" aria-label={'查看 '+item.title+' 详情'} onClick={() => actions.open(item)}>查看详情<ChevronRight size={15}/></button>
            </div>
            <div className="comparison-tags"><span>{option.language}</span><span>上手 · {option.effort}</span></div>
            <dl><dt>适合</dt><dd>{option.fit}</dd><dt>迁移提醒</dt><dd>{option.limit}</dd></dl>
          </article>
        })}
        <p className="hint">仅展示当前系统目录收录的应用。下载来自项目的 GitHub Releases，具体版本和处理器支持请查看详情。</p>
      </section> : <div className="empty"><Search/><h2>没有匹配的替代方案</h2>
        <p>当前 {platformLabel[actions.platform]} 目录暂无匹配项。试试其他软件名或用途。</p>
        {filter && <button className="secondary" onClick={() => setFilter('')}>查看全部场景</button>}
      </div>}
    </div>
  </>
}
