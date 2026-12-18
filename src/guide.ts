export const guides:Record<string,string[]>={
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
