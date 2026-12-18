import { ArrowUpRight, FolderOpen, Monitor, Moon, RefreshCw, Sun } from 'lucide-react'
import type { Machine, Transfer } from './model'
import { Update, type UpdateState } from './Update'
import * as api from './bridge'
import license from '../LICENSE?raw'
import {version} from '../package.json'

const themes = [['system', '跟随系统', Monitor], ['light', '浅色', Sun], ['dark', '深色', Moon]] as const
export type Theme = typeof themes[number][0]
export function getTheme(): Theme {
  const saved = localStorage.getItem('jithub.theme')
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

type Props = {
  update: UpdateState; receive: (entry: Transfer) => void
  machine: Machine; theme: Theme; onTheme: (theme: Theme) => void; count: number; date: string
  sync: () => void; syncing: boolean; notice: (message: string) => void
}
export default function Settings({ update, receive, machine, theme, onTheme, count, date, sync, syncing, notice }: Props) {
  return <div className="settings">
    <div className="page-title"><h1>设置</h1></div>
    <section>
      <Update state={update} receive={receive} notice={notice}/>
      <div className="setting"><strong>外观</strong>
        <div className="segmented" role="group" aria-label="外观">{themes.map(([value, label, Glyph]) =>
          <button key={value} aria-pressed={theme === value} onClick={() => onTheme(value)}><Glyph size={16}/>{label}</button>)}</div>
      </div>
      <div className="setting">
        <div><strong>下载位置</strong><p>{machine.directory}</p></div>
        <button className="secondary" onClick={() => api.reveal().catch(e => notice(String(e)))}><FolderOpen size={16}/>打开文件夹</button>
      </div>
      <div className="setting">
        <div><strong>应用目录</strong><p>{count} 个 Windows 项目 · GetFoss 目录生成于 {date}</p></div>
        <button className="secondary" disabled={syncing} onClick={sync}><RefreshCw size={16} className={syncing ? 'spin' : ''}/>{syncing ? '同步中…' : '同步目录'}</button>
      </div>
    </section>
    <section className="about">
      <div className="inline"><img src="/jithub.svg" alt="" width="52" height="52"/><div><h2>Jithub</h2><p>版本 {version} · Windows {machine.arch}</p></div></div>
      <p>应用目录来自 <button className="link" onClick={() => api.github('Setups-Works/getfoss').catch(e => notice(String(e)))}>GetFoss <ArrowUpRight size={14}/></button> 和 Scoop。应用图标、截图和软件归各自的权利人所有。</p>
      <p>收藏与下载记录保存在本机。热门排行会定时从 GitHub 更新星标，打开详情时会读取项目说明和发行信息。普通下载只保存文件，安装前请核对发布者及数字签名。</p>
      <details><summary>开源许可</summary><p className="notes">{license}</p></details>
    </section>
  </div>
}
