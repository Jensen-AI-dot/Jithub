export const guides:Record<string,string[]>={
  'siyuan-note/siyuan':[
    '新建笔记本，在左侧添加一篇文档。输入标题和几段正文，每段都可以单独移动。',
    '在另一篇文档中输入两个左括号，搜索并引用刚才的内容。点击引用即可跳回原文。'
  ],
  'Flow-Launcher/Flow.Launcher':['按 Alt + 空格唤出搜索框，输入应用名或文件名。用方向键选择结果，按 Enter 打开。可在设置里更换唤起快捷键。'],
  'GopeedLab/gopeed':['新建下载任务，粘贴文件链接，确认保存目录和文件名。任务开始后可以从下载列表暂停或继续。'],
  'qier222/YesPlayMusic':['先搜索一首歌，点击播放。打开播放队列调整曲目顺序，点击封面查看歌词。可播放内容取决于音乐来源与账户权限。'],
  'microsoft/terminal':['点击标签旁的下拉箭头选择命令行环境。按住 Alt 再选择一个配置文件，可在当前标签中分屏打开。'],
  'team-spotube/spotube':['用搜索栏查找音乐，选择曲目开始播放。将常听的歌加入歌单，下一次可从音乐库打开。'],
  'FreeCAD/FreeCAD':['新建文档，切换到零件设计工作台，创建实体并选择一个平面绘制草图。先画一个闭合矩形，标注边长，关闭草图后使用凸台工具拉伸成实体。'],
  'pbatard/rufus':['先备份 U 盘中的文件。插入 U 盘后核对设备名称和容量，选择系统镜像，按目标电脑的启动方式检查分区设置。开始写入会抹去目标盘上的数据。'],
  'marktext/marktext':['新建 Markdown 文档，输入井号和空格创建标题。另起一行输入短横线和空格开始列表，保存为 .md 文件。'],
  'peazip/PeaZip':['打开压缩包，先确认文件列表。选择需要的文件，点解压并指定一个新文件夹，避免覆盖同名文件。'],
  'clsid2/mpc-hc':['把视频拖入播放窗口，用空格键暂停或继续。字幕未自动加载时，可将对应的字幕文件拖入窗口。'],
  'iina/iina':['把视频拖到 IINA 窗口。开始播放后，从字幕菜单选择内嵌字幕，或手动加载对应的字幕文件。','切换到画中画模式，可以一边查看其他窗口一边继续播放视频。'],
  'p0deje/Maccy':['复制几段文字后，按 ⇧⌘C 或点击菜单栏图标打开历史。直接输入关键词筛选，按回车重新复制选中的内容。','需要反复使用的条目可以按 ⌥P 固定。可在偏好设置中排除不希望记录的应用。'],
  'exelban/stats':['从菜单栏打开设置，先启用 CPU 和内存模块，为每项选择一种显示样式。点击对应的菜单栏图标查看详细数据。'],
  'MonitorControl/MonitorControl':['连接外接显示器，打开菜单栏中的控制面板，拖动对应显示器的亮度滑块。亮度和音量控制能力取决于显示器及连接方式。'],
  'utmapp/UTM':['新建虚拟机，选择虚拟化或模拟。选择与虚拟机架构匹配的系统镜像，分配内存和磁盘，再启动虚拟机按系统向导安装。'],
  'pqrs-org/Karabiner-Elements':['打开 Simple Modifications，先选择目标键盘，再添加一对原按键与目标按键。用文本编辑器测试效果，删除该条规则即可还原。'],
  'CodeEditApp/CodeEdit':['打开一个本地项目文件夹。在侧栏中选择源文件，在编辑区修改后按 ⌘S 保存。'],
  'Homebrew/brew':['在终端中运行 brew --version 检查安装结果。用 brew search 加软件名查找软件包，再用 brew info 加包名查看说明。'],
  'tisfeng/Easydict':['打开应用，在查询框中输入单词查看释义。启用划词翻译后，选中文本，点击浮出的查询图标即可查看译文。'],
  'clash-verge-rev/clash-verge-rev':[
    'Clash Verge Rev 把 Mihomo 的配置、代理组和连接记录放在一个桌面窗口里。你可以分别保存工作和家庭网络的配置，切换时直接选用，也能查看当前连接命中了哪条规则。',
    '客户端需要你提供可信的配置。普通 64 位 Windows 电脑优先选 x64 安装包。名称带 fixed 的版本自带 WebView2 运行环境，适合系统缺少该组件时使用，文件也更大。'
  ],
  'microsoft/PowerToys':[
    '经常在浏览器、文档和表格之间切换时，可以用 FancyZones 预设窗口区域，把窗口拖到对应位置。多显示器也能分别设置布局。',
    'PowerRename 支持预览批量改名结果，颜色选取器能复制屏幕上的色值，文本提取器可以把截图里的文字复制到剪贴板。安装后可在设置里单独启用工具、调整快捷键。'
  ],
  'localsend/localsend':[
    'LocalSend 通过局域网在电脑、手机和平板间直接传递文件、照片和文字。设备连到同一个网络后，选中内容，再点接收设备的名称，在对方设备上确认即可。',
    '传输无需把文件上传到云端。如果找不到设备，先确认双方都打开了 LocalSend，并检查访客网络是否隔离了设备。'
  ],
  'ShareX/ShareX':[
    'ShareX 可以截取窗口、指定区域或滚动页面，也能录制短视频和 GIF。截图后可立即标注，或按预设自动保存并复制到剪贴板。',
    '分享前请检查“截图后任务”和上传目标。处理含个人信息的截图时，可以只保留本地保存和复制。'
  ],
  'Genymobile/scrcpy':[
    'scrcpy 将安卓设备画面投到电脑窗口，可以用鼠标、键盘控制设备，也能录屏。常用的 USB 连接方式需要设备开启 USB 调试，并在手机端确认电脑的授权。',
    'Windows 压缩包需要完整解压，保留同目录下的依赖文件。只在可信的电脑上允许调试，使用完可在设备上撤销授权。'
  ],
  'QL-Win/QuickLook':[
    '在文件资源管理器里选中一份文档、一张照片或一段视频，按空格键就能快速预览，再按一次关闭。用方向键切换文件，适合整理下载目录或对照多张图片。'
  ],
  'obsproject/obs-studio':[
    'OBS 可以把摄像头、窗口、麦克风和桌面声音组合成场景，分别为演示、直播和录屏设置布局。录制前可以在混音器中检查音量，再用短片确认画面与声音同步。'
  ],
  'lively-community/lively':[
    '把视频、动图或网页拖进 Lively 的壁纸库，可以分别应用到不同显示器。使用全屏应用或玩游戏时可暂停壁纸播放，减少资源占用。'
  ],
  'rustdesk/rustdesk':[
    'RustDesk 支持在多台设备间远程操作桌面、传递文件，也可以连接自己部署的服务。临时协助时由被控端确认会话，结束后断开连接。只向信任的人提供访问凭据。'
  ],
  'keepassxreboot/keepassxc':[
    'KeePassXC 把账户、密码和安全备注保存在加密的 KDBX 数据库里，可以按组整理条目、生成随机密码，并通过浏览器扩展填写登录信息。请独立备份数据库和解锁所需的密钥文件。'
  ]
}

// Resolve images within the repository or GitHub's attachment storage. Never request arbitrary badge or tracking hosts.
export function documentImage(value:string,repo:string,path:string){
  const root=`https://raw.githubusercontent.com/${repo}/HEAD/`
  try{
    if(!value || /[\\\u0000-\u001f]/.test(value)||value.startsWith('//'))return ''
    const url=new URL(value.startsWith('/')?value.slice(1):value,value.startsWith('/')?root:root+path)
    if(url.username||url.password||url.protocol!=='https:'||url.port)return ''
    const safe=url.href.startsWith(root)||url.href.startsWith(`https://raw.githubusercontent.com/${repo}/`)||url.href.startsWith('https://github.com/user-attachments/assets/')||url.host==='user-images.githubusercontent.com'
    return safe?url.href:''
  }catch{return ''}
}
