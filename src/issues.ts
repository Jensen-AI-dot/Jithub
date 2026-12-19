import type { Issue, Item, Project } from './model.ts'

export type PickedProject = Project & { number: number; item?: Item; description: string }

// Keep the monthly excerpts intact and searchable alongside these short usage descriptions.
const descriptions: Record<string, string> = {
  'da-luce/astroterm': '在终端实时查看恒星、行星和星座的位置',
  'wireshark/wireshark': '捕获并分析网络数据包，排查连接问题',
  'mofeng2223/brimdeck': '在屏幕顶部查看 AI 编程工具的剩余额度',
  'jiafeimiao-k-cat/discimagestudio': '设计图案并刻录到光盘表面',
  'pollen-robotics/microduck': '用手柄控制双足鸭子机器人行走和拾物',
  'loft-sh/devpod': '在本地或云端创建相同的容器开发环境',
  'achrefelouafi/linearabiltycastingthreejs': '在浏览器中试放和调整闪电、冰霜等技能特效',
  'xiaoluolyg/god': '模拟 AI 智能体在小镇中的互动，支持干预和回放',
  'digitalplatdev/freedomain': '申请免费域名并设置域名解析',
  'hybridrobotics/berkeley-humanoid-lite': '用 3D 打印件和通用零件搭建人形机器人',
  'gar-b-age/cooklikehoc': '查阅爱好者整理的老乡鸡菜品配方和制作步骤',
  'pickle-com/glass': '用 AI 整理屏幕和麦克风内容，随时检索和追问',
  'subframe7536/maple-font': '支持中文和编程连字的圆角等宽字体',
  'princehuang/overseas-website-note': '从注册公司到接入支付的海外建站经验',
  'zhangchenchen/self-consistent-coder': '写给程序员的情绪管理与职业心态指南',
  'zju-llms/foundations-of-llms': '学习语言模型架构、微调和检索增强生成',
  'stuckatprototype/racer': '自制能识别颜色、用键盘操控的迷你赛车',
}

export function linkIssues(issues: Issue[], items: Item[]) {
  const catalog = new Map(items.map(a => [a.fullName.toLowerCase(), a]))
  return issues.map(({ number, projects }) => ({ number, projects: projects.map(project => {
    const id = project.repo.toLowerCase()
    const item = catalog.get(id)
    const description = descriptions[id] ?? project.summary
    return { ...project, number, item, description }
  }) }))
}

// Keep the newest mention and omit results already displayed as catalog applications.
export function searchIssues(issues: ReturnType<typeof linkIssues>, text: string, visible: Item[]) {
  const seen = new Set(visible.map(a => a.fullName.toLowerCase()))
  const terms = text.trim().toLowerCase().split(/\s+/)
  return issues.flatMap(issue => issue.projects).filter(project => {
    const id = project.repo.toLowerCase()
    const key = `${id} ${project.category} ${project.summary} ${project.description} HelloGitHub 第${project.number}期`.toLowerCase()
    if (seen.has(id) || !terms.every(term => key.includes(term))) return false
    seen.add(id)
    return true
  })
}
