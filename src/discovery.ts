import { query, type Item, type Platform } from './model.ts'

export const collections = { picks:'精选应用', arrivals:'近期上架', essentials:'装机必备', recent:'近期活跃' }
export type Collection = keyof typeof collections
export type Listings = Record<string,number>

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
const essentials = {
  windows: ['localsend/localsend','ShareX/ShareX','QL-Win/QuickLook','keepassxreboot/keepassxc',
    'peazip/PeaZip','clsid2/mpc-hc','microsoft/PowerToys','Flow-Launcher/Flow.Launcher','siyuan-note/siyuan'],
  macos: ['tisfeng/Easydict','iina/iina','p0deje/Maccy','MonitorControl/MonitorControl',
    'siyuan-note/siyuan','rustdesk/rustdesk','exelban/stats','Homebrew/brew','marktext/marktext'],
}

// The catalog has no global listing dates. Keep first local sightings across refreshes.
export function recordListings(items: Pick<Item,'fullName'>[], prior: Listings, now: number) {
  const dates = {...prior}
  for (const item of items) {
    const id = item.fullName.toLowerCase()
    if (!Number.isFinite(dates[id])) dates[id] = now
  }
  return dates
}

export function collection(key: Collection, items: Item[], platform: Platform, dates: Listings) {
  if (key === 'recent') return query(items,'','recent')
  if (key === 'arrivals') {
    const added = (app: Item) => dates[app.fullName.toLowerCase()] ?? 0
    return [...items].sort((a,b) => added(b)-added(a) || b.stars-a.stars)
  }
  const repos = key === 'essentials' ? essentials[platform] : platform === 'macos' ? [...macPicks,...picks] : picks
  const index = new Map(items.map(a => [a.fullName.toLowerCase(), a]))
  return repos.flatMap(repo => index.get(repo.toLowerCase()) ?? [])
}
