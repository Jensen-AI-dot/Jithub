"""Package a Tauri Windows x64 release. No publishing.

After npm run package -- --target x86_64-pc-windows-gnu, run
python tools/portable.py --notes "本版更新说明"
"""
import argparse
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TARGET = 'x86_64-pc-windows-gnu'


def load(path):
    return json.loads((ROOT / path).read_text(encoding='utf-8'))


def notices():
    """Collect package identifiers, public source locations and distributed licenses."""
    cargo = json.loads(subprocess.check_output([
        'cargo', 'metadata', '--format-version', '1', '--locked', '--offline',
        '--manifest-path', 'src-tauri/Cargo.toml', '--features', 'custom-protocol',
        '--filter-platform', TARGET,
    ], cwd=ROOT))
    lines = ['Jithub · Third-party notices',
             'WebView2Loader.dll © Microsoft Corporation. All rights reserved.',
             'https://www.nuget.org/packages/Microsoft.Web.WebView2/',
             'https://github.com/Setups-Works/getfoss',
             'https://github.com/ScoopInstaller/Extras',
             'https://github.com/ScoopInstaller/Main',
             'Optional README translation by Bilibili Index-Translate-35B-A3B',
             'https://github.com/bilibili/Index-Translate',
             'HelloGitHub monthly project listings and excerpts by 521xueweihan | CC BY-NC-ND 4.0',
             'https://github.com/521xueweihan/HelloGitHub/tree/master/content',
             'https://creativecommons.org/licenses/by-nc-nd/4.0/deed.zh',
             'Project logos and GitHub avatars belong to their respective owners.',
             'Microsoft Fluent Emoji | MIT',
             'https://github.com/microsoft/fluentui-emoji',
             (ROOT / 'data/fluent-emoji-LICENSE.txt').read_text(encoding='utf-8')]
    texts = {}

    def include(label, folder, source, license_id):
        lines.append(f'{label} | {license_id or "See source"} | {source}')
        for path in sorted(folder.iterdir()):
            if path.is_file() and path.name.lower().startswith(('license', 'licence', 'notice', 'copying', 'unlicense')):
                body = path.read_text(encoding='utf-8-sig').strip()
                texts.setdefault(body, []).append(f'{label} / {path.name}')

    for pkg in cargo['packages']:
        if not pkg['source']:
            continue
        name, version = pkg['name'], pkg['version']
        folder = Path(pkg['manifest_path']).parent
        include(f'{name} {version}', folder, f'https://crates.io/crates/{name}/{version}', pkg['license'])
        if name == 'libgit2-sys':
            version = version.split('+')[-1]
            lib = folder / 'libgit2'
            include(f'libgit2 {version}', lib, f'https://github.com/libgit2/libgit2/tree/v{version}',
                    'GPL-2.0 with linking exception')
            texts[(lib / 'AUTHORS').read_text(encoding='utf-8')] = ['libgit2 / AUTHORS']
    for key, pkg in load('package-lock.json')['packages'].items():
        if not key or pkg.get('dev'):
            continue
        name, version = key.split('node_modules/')[-1], pkg['version']
        include(f'{name} {version}', ROOT / key, f'https://www.npmjs.com/package/{name}/v/{version}', pkg.get('license'))
    for text, names in texts.items():
        lines.extend(['', '=' * 72, *names, '', text])
    return '\n'.join(lines) + '\n'


def authenticode(path, thumbprint=None, *, verify=False):
    subprocess.run([
        'powershell.exe', '-NoProfile', '-NonInteractive', '-File', str(ROOT / 'tools/sign-windows.ps1'),
        '-Path', str(path), *(['-Thumbprint', thumbprint] if thumbprint else []),
        *(['-VerifyOnly'] if verify else []),
    ], check=True)


def build(binary, notes, out, thumbprint=None):
    version = load('package.json')['version']
    if not re.fullmatch(r'(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}', version) or version != load('src-tauri/tauri.conf.json')['version']:
        raise ValueError('Expected matching stable release versions')
    if not notes.strip() or len(notes.encode('utf-8')) > 8192:
        raise ValueError('Empty or oversized release notes')
    exe = binary / 'Jithub.exe'
    product = subprocess.check_output([
        'powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
        '$v = (Get-Item -LiteralPath $env:JITHUB_PACKAGE_EXE).VersionInfo; $v.ProductName; $v.ProductVersion',
    ], env=dict(os.environ, JITHUB_PACKAGE_EXE=str(exe)), text=True).splitlines()
    if product != ['Jithub', version]:
        raise ValueError(f'Unexpected executable identity {product}')
    files = {name: (binary / name).read_bytes() for name in ('Jithub.exe', 'WebView2Loader.dll')}
    for name, data in files.items():
        pe = int.from_bytes(data[60:64], 'little')
        if data[:2] != b'MZ' or data[pe:pe+6] != b'PE\x00\x00\x64\x86':
            raise ValueError(f'Expected a Windows x64 binary for {name}')
    files['LICENSE'] = (ROOT / 'LICENSE').read_bytes()
    files['THIRD-PARTY-NOTICES.txt'] = notices().encode('utf-8')
    if thumbprint:
        # Only sign the staged copy. The compiler output and vendor DLL stay intact.
        with TemporaryDirectory(dir=out) as tmp:
            stage = Path(tmp)
            for name in ('WebView2Loader.dll', 'Jithub.exe'):
                (stage / name).write_bytes(files[name])
            authenticode(stage / 'WebView2Loader.dll', verify=True)
            authenticode(stage / 'Jithub.exe', thumbprint)
            files['Jithub.exe'] = (stage / 'Jithub.exe').read_bytes()
    integrity = '请核对 Jithub.exe 的数字签名。' if thumbprint else '文件校验用于验证传输完整性，此便携版未做代码签名。'
    files['使用说明.txt'] = (f'Jithub {version} · Windows x64\n\n'
        '请完整解压，保留同目录的 WebView2Loader.dll，双击 Jithub.exe 启动。需要 Microsoft Edge WebView2 运行时。\n'
        '打开应用详情，选择适合的 Windows 文件并下载。下载中心可查看进度、取消任务和定位文件。安装前请核对发布者。\n'
        '有校验值的文件可选第三方镜像 gh-proxy.com。Jithub 会自动校验镜像下载，复制链接到其他工具下载时请自行核对。\n'
        '「每月精选」内置 HelloGitHub 第 105 至 128 期共 24 期，可离线查看图标和中文简介。新刊会自动追加，往期继续保留。\n'
        '在「项目介绍」中主动翻译时，待翻译的 README 正文会发给哔哩哔哩。译文保存在本机，可随时查看原文。\n'
        '下载中心可删除已完成、失败和已取消的记录，已下载的文件会保留。\n'
        '启动时优先从 GitHub 检查正式版，连接失败时使用魔搭。也可在「设置 → Jithub 更新」中手动检查。\n'
        '应用内提供 Windows x64 安装包。点击「安装并重启」会切换到安装版，保留原便携版文件夹。\n'
        '如果希望继续免安装使用，请单独下载新版便携 ZIP，完整解压到新文件夹后再启动。\n'
        f'收藏和下载历史保存在本机用户目录。{integrity}\n\n'
        f'{notes}\n').replace('\n', '\r\n').encode('utf-8-sig')
    folder = out / f'Jithub-{version}-windows-x64'
    folder.mkdir(parents=True, exist_ok=True)
    package = out / f'{folder.name}.zip'
    with zipfile.ZipFile(package, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    with zipfile.ZipFile(package) as archive:
        for name, data in files.items():
            if archive.read(name) != data:
                raise ValueError(f'Package verification failed for {name}')
            archive.extract(name, folder)
    manifest = dict(version=version, target='windows-x64', file=package.name,
                    size=package.stat().st_size, sha256=hashlib.sha256(package.read_bytes()).hexdigest(),
                    publishedAt=datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z'), notes=notes)
    text = json.dumps(manifest, ensure_ascii=False, indent=2) + '\n'
    if len(text.encode('utf-8')) > 16384 or not 1024 <= manifest['size'] <= 256 * 1024 * 1024:
        raise ValueError('Package or manifest outside the client limits')
    (out / 'portable.json').write_text(text, encoding='utf-8', newline='\n')
    print(text)


if __name__ == '__main__':
    target = Path(os.environ.get('CARGO_TARGET_DIR', ROOT / 'src-tauri/target'))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bin-dir', type=Path, default=target / TARGET / 'release')
    parser.add_argument('--out', type=Path, default=ROOT / 'release')
    parser.add_argument('--notes', required=True)
    args = parser.parse_args()
    build(args.bin_dir.resolve(), args.notes.strip(), args.out.resolve())
