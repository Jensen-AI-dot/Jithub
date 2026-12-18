"""python tools/catalog.py <directory containing Extras/ and Main/ manifests> [cache-dir]
Reads the selected JSON manifests strictly as data. Requires requests.
"""
import concurrent.futures, datetime as dt, hashlib, json, re, sys
from pathlib import Path
from urllib.parse import unquote, urlsplit
import requests

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(sys.argv[1])
CACHE = Path(sys.argv[2]) if len(sys.argv)>2 else None
if CACHE: CACHE.mkdir(parents=True, exist_ok=True)

def read(path): return json.loads(path.read_text(encoding='utf8'))

def selected():
    existing = {app['fullName'].lower() for app in read(ROOT/'data/catalog.json')['apps'] if app['downloads'].get('windows',{}).get('file')}
    for line in (ROOT/'tools/windows.txt').read_text(encoding='utf8').splitlines():
        if not line or line.startswith('#'): continue
        if line.startswith('['):
            bucket, category = line[1:-1].split()
            continue
        key,title,summary = line.split('|')
        manifest = read(SOURCE/bucket/(key+'.json'))
        windows = {**manifest, **manifest.get('architecture',{}).get('64bit',{})}
        url = windows['url'].split('#')[0]
        match = re.fullmatch(r'https://github.com/([\w.-]+/[\w.-]+)/releases/download/([^/?#]+)/([^/?#]+)',url,re.ASCII)
        checksum=windows['hash'].lower()
        if not match or not re.fullmatch(r'[a-f0-9]{64}|sha512:[a-f0-9]{128}',checksum):
            print('Skipped manifest',key,url); continue
        repo,tag,filename = match.groups(); filename=unquote(filename)
        if not re.fullmatch(r'[\w()+. -]{1,155}\.(?:exe|msi|msix|appx|msixbundle|zip)',filename,re.ASCII|re.I) or repo.lower() in existing:
            print('Skipped file or duplicate',key,filename);continue
        existing.add(repo.lower())
        license_id=manifest['license']
        if isinstance(license_id,dict):license_id=license_id['identifier']
        if not re.search(r'MIT|GPL|Apache|MPL|BSD|Unlicense|Zlib|MS-PL|ISC|EUPL|Artistic|CC0|BSL-1.0',license_id,re.I):
            print('Check license',key,license_id);continue
        yield repo.lower(), {'license':license_id,'version':manifest['version'],'title':title,'summary':summary,'categories':[category], 'manifest':bucket+'/'+key+'.json','downloads':{'windows':{'url':url,'name':filename,'file':True,'digest':checksum if ':' in checksum else 'sha256:'+checksum}}}

def cached(key,fetch):
    path = CACHE/(hashlib.sha256(key.encode()).hexdigest()+'.json') if CACHE else None
    if path and path.exists():return read(path)
    value=fetch()
    if path and value: path.write_text(json.dumps(value),encoding='utf8')
    return value

def metadata(batch):
    q=' '.join('repo:'+repo for repo in batch)+' fork:true'
    def load():
        r=requests.get('https://api.github.com/search/repositories',params={'q':q,'per_page':100,'sort':'stars'},timeout=35)
        if not r.ok:raise RuntimeError(f'GitHub HTTP {r.status_code} {r.text[:240]}')
        results=r.json()['items']
        print('GitHub',len(results),'of',len(batch),flush=True)
        return results
    return cached(q,load)

def validate(a):
    win=a['downloads']['windows'];url=win['url']
    def size():
        r=requests.head(url,allow_redirects=True,timeout=20)
        if r.status_code==200 and urlsplit(r.url).hostname in ('release-assets.githubusercontent.com','objects.githubusercontent.com','github.com'):
            return int(r.headers.get('Content-Length','0'))
        print('HEAD',a['fullName'],r.status_code,flush=True)
    try: win['size']=cached(url,size)
    except requests.RequestException as e:print('Network error',a['fullName'],type(e).__name__,flush=True);return
    if win['size'] and win['size']>0:return a

apps=dict(selected());ids=list(apps);out=[]
for i in range(0,len(ids),45):
    for repo in metadata(ids[i:i+45]):
        key=repo['full_name'].lower()
        if key not in apps or repo['archived'] or repo['disabled']: continue
        a=apps.pop(key);full=repo['full_name'];owner,name=full.split('/')
        a.update(fullName=full,name=name,owner=owner,description=repo['description'] or a['summary'],stars=repo['stargazers_count'],forks=repo['forks_count'],language=repo['language'],topics=repo['topics'],pushedAt=repo['pushed_at'],avatar=repo['owner']['avatar_url'],url=repo['html_url'],homepage=repo['homepage'])
        win=a['downloads']['windows'];win['url']=win['url'].replace(win['url'].split('/releases/')[0],'https://github.com/'+full,1)
        out.append(a)
print('Unavailable repositories',list(apps),flush=True)
with concurrent.futures.ThreadPoolExecutor(5) as pool:
    out=sorted(filter(None,pool.map(validate,out)),key=lambda a:a['fullName'].lower())
if len(out)<len(ids)*0.8:raise RuntimeError('Incomplete data, retaining existing catalog')
print('Verified Windows additions',len(out))
now=dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
(ROOT/'data/windows.json').write_text(json.dumps({'generatedAt':now,'apps':out},ensure_ascii=False,indent=1)+'\n',encoding='utf8')
