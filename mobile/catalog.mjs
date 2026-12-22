// Build an offline ARM64 catalog from index-v2 snapshots and selected release API responses.
import fs from 'node:fs'
import path from 'node:path'
const read = file => JSON.parse(fs.readFileSync(path.join(process.argv[2], file+'.json'), 'utf8'))
const fd = read('fd').packages, izzy = read('izzy').packages
const files = fs.readdirSync('public/apps')
const apps = []
function release(app, source, base) {
  if (!app) return []
  const v = Object.values(app.versions).filter(v => {
    const m = v.manifest
    return (!m.nativecode?.length || m.nativecode.includes('arm64-v8a')) &&
      !v.releaseChannels?.length && (!app.metadata.preferredSigner || m.signer?.sha256.includes(app.metadata.preferredSigner))
  }).sort((a,b)=>b.manifest.versionCode-a.manifest.versionCode)[0]
  if (!v || !/^\/[\w.-]+\.apk$/.test(v.file.name)) return []
  return [{source,url:base+v.file.name,sha:v.file.sha256,size:v.file.size,version:v.manifest.versionName,
    code:v.manifest.versionCode,min:v.manifest.usesSdk?.minSdkVersion || 1,added:v.added}]
}
function add([id,name,c,pkg,repo,tag,desc,keywords], curated=true) {
  const m = fd[pkg]?.metadata
  const sources = [...release(fd[pkg],'F-Droid','https://f-droid.org/repo'),...release(izzy[pkg],'IzzyOnDroid','https://apt.izzysoft.de/fdroid/repo')]
  if (repo) {
    const gh = read(id==='localsend'?'local':id)
    const a = gh.assets.find(a => /arm64|aarch64/i.test(a.name) && a.name.endsWith('.apk'))
    if(a?.digest?.startsWith('sha256:') && a.browser_download_url.startsWith('https://github.com/'+repo+'/releases/download/')){
      const sha=a.digest.slice(7),same=sources.find(s=>s.sha===sha)
      sources.unshift({source:'GitHub',url:a.browser_download_url,sha,size:a.size,version:gh.tag_name.replace(/^v/,''),code:same?.code||0,min:same?.min||0,added:Date.parse(gh.published_at)})
    }
  }
  if(!sources.length) {if(curated)throw Error('No valid release for '+name); return}
  apps.push({id,name,category:Number(c),pkg,tag,desc,keywords,curated,license:m?.license||'AGPL-3.0',
    project:m?.sourceCode||'https://github.com/'+repo,icon:files.find(f=>f.startsWith(id+'.'))||'',
    screens:files.filter(f=>f.startsWith(id+'-')),sources})
}
for (const line of fs.readFileSync('catalog.txt','utf8').trim().split(/\r?\n/)) add(line.split('|'))
const groups=['Multimedia|Local Media Player|Podcast','Writing|Note|Task|Schedule|Text Editor','Graphics|Camera|Gallery','News|Reading|Ebook Reader','File Manager|Cloud Storage & File Sync|File Transfer','Connectivity|Browser|Network Analyzer','System|Development|App Manager','Security|Password & 2FA','Launcher|Wallpaper','Messaging|Email|Social Network'].map(s=>s.split('|'))
const seen=new Set(apps.map(a=>a.pkg))
for(const [pkg,{metadata:m}] of Object.entries(fd).sort((a,b)=>b[1].metadata.lastUpdated-a[1].metadata.lastUpdated)){
  const category=groups.findIndex(g=>m.categories?.some(c=>g.includes(c)))
  const name=m.name?.['zh-CN']||m.name?.['en-US'], summary=m.summary?.['zh-CN']
  if(category<0||seen.has(pkg)||!name||!summary||!m.sourceCode?.startsWith('https://')||!m.license||!pkg.match(/^[a-zA-Z][\w]*(\.[\w]+)+$/)) continue
  add([pkg,name,category,pkg,'',summary,summary,m.name['en-US']||''],false)
}
console.log(apps.length,'apps,',apps.filter(a=>a.curated).length,'featured')
fs.writeFileSync('src/catalog.json', '[\n'+apps.map(a=>JSON.stringify(a)).join(',\n')+'\n]\n')
