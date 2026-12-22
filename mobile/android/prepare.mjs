import fs from 'node:fs'
const dir='src-tauri/gen/android/app/src/main/'
if(!fs.existsSync(dir))throw Error('请先运行 npm run tauri -- android init --ci --skip-targets-install')
const apps=JSON.parse(fs.readFileSync('src/catalog.json','utf8'))
const path=dir+'AndroidManifest.xml'
let xml=fs.readFileSync(path,'utf8')
const permissions=['ACCESS_NETWORK_STATE','REQUEST_INSTALL_PACKAGES'].map(p=>'    <uses-permission android:name="android.permission.'+p+'" />')
const block=['<!-- Jithub start -->',...permissions,'    <queries>',...apps.filter(a=>a.curated).map(a=>'        <package android:name="'+a.pkg+'" />'),'    </queries>','    <!-- Jithub end -->'].join('\n')
xml=xml.replace(/<!-- Jithub start -->[\s\S]*?<!-- Jithub end -->\s*/,'').replace('<application',block+'\n    <application')
fs.writeFileSync(path,xml)
fs.writeFileSync(dir+'res/xml/file_paths.xml','<paths><files-path name="packages" path="packages/" /></paths>')
for(const filename of ['MainActivity.kt','StorePlugin.kt']){
  fs.copyFileSync('android/'+filename,dir+'java/app/jithub/mobile/'+filename)
}
fs.mkdirSync(dir+'assets',{recursive:true})
fs.copyFileSync('src/catalog.json',dir+'assets/catalog.json')
