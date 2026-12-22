import { useState } from 'react'
import { ArrowUpRight, FolderOpen, Monitor, Moon, RefreshCw, Sun } from 'lucide-react'
import { platformLabel, type Machine } from './model'
import { AssistantSetting } from './AssistantSettings'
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
  update: UpdateState
  onDirectory: (directory: string) => void
  machine: Machine; theme: Theme; onTheme: (theme: Theme) => void; count: number; date: string
  sync: () => void; syncing: boolean; notice: (message: string) => void
}
export default function Settings({ update, machine, onDirectory, theme, onTheme, count, date, sync, syncing, notice }: Props) {
  const [choosing, setChoosing] = useState(false)
  async function changeDirectory(reset: boolean) {
    setChoosing(true)
    try {
      const directory = await api.changeDownloadDirectory(reset)
      if (directory) {
        onDirectory(directory)
        notice(reset ? '已恢复默认下载位置' : '已更改下载位置')
      }
    } catch (e) {
      notice(String(e))
    } finally {
      setChoosing(false)
    }
  }
  return <div className="settings">
    <div className="page-title"><h1>设置</h1></div>
    <section>
      <Update state={update} notice={notice}/>
      <div className="setting"><strong>外观</strong>
        <div className="segmented" role="group" aria-label="外观">{themes.map(([value, label, Glyph]) =>
          <button key={value} aria-pressed={theme === value} onClick={() => onTheme(value)}><Glyph size={16}/>{label}</button>)}</div>
      </div>
      <AssistantSetting/>
      <div className="setting download-location">
        <div>
          <strong>下载位置</strong>
          <p>{machine.directory}</p>
          {api.desktop && <p>仅影响新下载和清单导出。已有任务仍使用原位置。</p>}
        </div>
        <div className="inline">
          {api.desktop && machine.directory !== machine.defaultDirectory &&
            <button className="link" disabled={choosing} onClick={() => changeDirectory(true)}>恢复默认</button>}
          <button className="secondary" disabled={choosing} onClick={() => api.reveal().catch(e => notice(String(e)))}><FolderOpen size={16}/>打开文件夹</button>
          {api.desktop && <button className="secondary" disabled={choosing} onClick={() => changeDirectory(false)}>更改位置</button>}
        </div>
      </div>
      <div className="setting">
        <div><strong>应用目录</strong><p>{count} 个项目 · GetFoss 目录生成于 {date}</p></div>
        <button className="secondary" disabled={syncing} onClick={sync}><RefreshCw size={16} className={syncing ? 'spin' : ''}/>{syncing ? '同步中…' : '同步目录'}</button>
      </div>
    </section>
    <section className="about">
      <div className="inline"><img src="/jithub.svg" alt="" width="52" height="52"/><div><h2>Jithub</h2><p>版本 {version} · {platformLabel[machine.platform]} {machine.arch}</p></div></div>
      <p>应用目录来自实用软件推荐清单、GitHub 高星项目、社区推荐、<button className="link" onClick={() => api.github('Setups-Works/getfoss').catch(e => notice(String(e)))}>GetFoss <ArrowUpRight size={14}/></button>{machine.platform === 'windows' && '、Scoop'} 和 HelloGitHub。应用图标、截图和软件归各自的权利人所有。</p>
      <p>「每月精选」内置《HelloGitHub》第 105 至 128 期，每天检查新刊并缓存图标和中文简介。月刊摘录按 CC BY-NC-ND 4.0 授权。项目图标和头像归各自权利人所有。</p>
      <p>收藏与下载记录保存在本机。热门排行会定时从 GitHub 更新星标，打开详情时会读取项目说明和发行信息。</p>
      <p>项目介绍优先显示作者提供的中文版。只有你主动翻译时，Jithub 才会把待翻译的 README 正文发送给哔哩哔哩的 Index-Translate-35B-A3B。译文保存在本机，可随时切回原文。</p>
      <p>默认从 GitHub 直连下载。仅当你选择「镜像下载」时，Jithub 才会向第三方 gh-proxy.com 请求该文件。应用内会自动校验镜像文件，使用复制的链接下载时请自行核对校验值。安装前请核对发布者及数字签名。</p>
      <details><summary>开源许可</summary><p className="notes">{license}</p></details>
    </section>
  </div>
}
