"""Build the per-user Windows setup from the exact ZIP produced by portable.py.

Requires NSIS 3.13 (makensis on PATH or --makensis) and Python Pillow.
Run python tools/installer.py --notes "本版更新说明" after the Tauri release build.
Omit --notes to reuse an existing portable package. Only upload the contents of modelscope/<version>/ to the updates branch.
The portable archive and portable.json stay outside the update channel.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import zipfile

import portable
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
FILES = {'Jithub.exe', 'WebView2Loader.dll', 'LICENSE', 'THIRD-PARTY-NOTICES.txt', '使用说明.txt'}


def wizard_art(dest):
    # Use the desktop app artwork throughout the native installer and uninstaller.
    scale = 2
    width, height = 164 * scale, 314 * scale
    bg = Image.new('RGB', (width, height))
    draw = ImageDraw.Draw(bg)
    for y in range(height):
        t = y / height
        draw.line((0, y, width, y), (int(18 + 8*t), int(31 + 26*t), int(67 + 62*t)))
    for radius in range(95, 460, 22):
        x, y, r = 40, height + 96, radius
        draw.ellipse((x-r, y-r, x+r, y+r), outline=(38, 72, 146), width=2)
    with Image.open(ROOT / 'src-tauri/icons/icon.png') as icon:
        logo = icon.convert('RGBA').resize((120 * scale,) * 2, Image.Resampling.LANCZOS)
        bg.paste(logo, (22 * scale, 72 * scale), logo)
    bg.save(dest)


def prepare(out, stage, thumbprint=None):
    manifest = json.loads((out / 'portable.json').read_bytes())
    version = json.loads((ROOT / 'package.json').read_bytes())['version']
    stem = f'Jithub-{version}-windows-x64'
    if not re.fullmatch(r'(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}', version) or \
            version != manifest['version'] or manifest['file'] != stem + '.zip' or \
            manifest['target'] != 'windows-x64':
        raise ValueError('Build the matching Windows x64 portable package first')
    archive = out / manifest['file']
    with archive.open('rb') as src:
        if archive.stat().st_size != manifest['size'] or hashlib.file_digest(src, 'sha256').hexdigest() != manifest['sha256']:
            raise ValueError('Portable archive does not match portable.json')
        src.seek(0)
        with zipfile.ZipFile(src) as z:
            if set(z.namelist()) != FILES or len(z.namelist()) != len(FILES):
                raise ValueError('Unexpected contents in the portable archive')
            for name in FILES - {'使用说明.txt'}:
                data = z.read(name)
                if name.endswith(('.exe', '.dll')):
                    pe, = struct.unpack_from('<I', data, 60)
                    if data[:2] != b'MZ' or data[pe:pe+6] != b'PE\0\0d\x86':
                        raise ValueError(f'{name} must be Windows x64')
                (stage / name).write_bytes(data)
    if thumbprint:
        portable.authenticode(stage / 'Jithub.exe', thumbprint, verify=True)
        portable.authenticode(stage / 'WebView2Loader.dll', verify=True)
    signature = '请核对安装程序的数字签名。' if thumbprint else '此版本未做代码签名。'
    instructions = (
        f'Jithub {version} · Windows x64 安装版\n\n'
        '从开始菜单打开 Jithub。在详情页选择 Windows 安装包，下载中心会显示进度和保存位置。\n'
        '有校验值的文件可选第三方镜像 gh-proxy.com。Jithub 会自动校验镜像下载，复制链接到其他工具下载时请自行核对。\n'
        '「每月精选」内置 HelloGitHub 第 105 至 128 期共 24 期，可离线查看图标和中文简介。新刊会自动追加，往期继续保留。\n'
        '在「项目介绍」中主动翻译时，待翻译的 README 正文会发给哔哩哔哩。译文保存在本机，可随时查看原文。\n'
        '启动时优先从 GitHub 检查正式版，连接失败时使用魔搭。也可在「设置 → Jithub 更新」中手动检查。\n'
        '下载安装包并通过校验后，在设置或下载中心点击「安装并重启」。安装前会再次校验，只重启 Jithub。\n'
        '下载中心可删除已完成、失败和已取消的记录，已下载的文件会保留。\n'
        '在 Windows 的「设置 → 应用」中可卸载 Jithub，收藏、下载记录和已下载文件会保留。\n'
        f'程序需要 Microsoft Edge WebView2 运行时。{signature}\n\n'
        f"{manifest['notes']}\n"
    )
    (stage / '使用说明.txt').write_text(instructions, encoding='utf-8-sig')
    return version, stem, manifest


def build(out, compiler, temp_root, thumbprint=None):
    with TemporaryDirectory(prefix='jithub-setup-', dir=temp_root) as tmp:
        stage = Path(tmp).resolve()
        version, stem, manifest = prepare(out, stage, thumbprint)
        setup = stage / f'{stem}-Setup.exe'
        art = stage / 'wizard.bmp'
        wizard_art(art)
        subprocess.run([
            str(compiler), '/V3', '/WX', '/INPUTCHARSET', 'UTF8', f'/DVERSION={version}',
            f'/DICON={ROOT / "src-tauri/icons/icon.ico"}', f'/DART={art}',
            *([f'/DSIGN_SCRIPT={ROOT / "tools/sign-windows.ps1"}', f'/DTHUMBPRINT={thumbprint}'] if thumbprint else []),
            f'/DPAYLOAD={stage}', f'/DOUTPUT={setup}', str(ROOT / 'tools/windows.nsi')
        ], check=True)
        if thumbprint:
            portable.authenticode(stage / 'Uninstall.exe', thumbprint, verify=True)
            portable.authenticode(setup, thumbprint)
        data = setup.read_bytes()
        if not data.startswith(b'MZ') or not 1024 <= len(data) <= 256 * 1024 * 1024:
            raise RuntimeError('Invalid Windows installer')
        installer = dict(manifest, file=setup.name, size=len(data), sha256=hashlib.sha256(data).hexdigest())
        text = json.dumps(installer, ensure_ascii=False, indent=2) + '\n'
        if len(text.encode('utf-8')) > 16384:
            raise ValueError('Installer manifest exceeds the client limit')
        dest = out / setup.name
        shutil.copyfile(setup, dest)
        channel = out / 'modelscope' / version
        channel.mkdir(parents=True, exist_ok=True)
        if any(p.name not in {setup.name, 'latest-installer.json'} for p in channel.iterdir()):
            raise ValueError('Unexpected files in the ModelScope upload directory')
        shutil.copyfile(setup, channel / setup.name)
        (channel / 'latest-installer.json').write_text(text, encoding='utf-8', newline='\n')
        checksums = ''.join(f"{m['sha256']}  {m['file']}\n" for m in (manifest, installer))
        (out / 'SHA256SUMS.txt').write_text(checksums, encoding='ascii')
        print(checksums)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'release')
    parser.add_argument('--notes', help='Build both packages from the same Windows release')
    parser.add_argument('--bin-dir', type=Path, help='Path containing Jithub.exe and WebView2Loader.dll')
    parser.add_argument('--makensis', default=shutil.which('makensis.exe'))
    parser.add_argument('--temp-root', type=Path)
    parser.add_argument('--sign-thumbprint', help='Sign with a CurrentUser/My code signing certificate')
    args = parser.parse_args()
    if not args.makensis:
        parser.error('Provide the NSIS compiler via --makensis')
    out = args.out.resolve()
    target = Path(os.environ.get('CARGO_TARGET_DIR', ROOT / 'src-tauri/target'))
    binary = args.bin_dir or target / portable.TARGET / 'release'
    compiler = Path(args.makensis).resolve()
    if args.sign_thumbprint is not None:
        if not re.fullmatch('[a-fA-F0-9]{40}', args.sign_thumbprint):
            parser.error('Expected a certificate thumbprint of 40 hex characters')
        if not args.notes or out == ROOT / 'release' or out.exists():
            parser.error('Signing requires --notes and a new output directory via --out')
        out.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=out.parent) as tmp:
            staged = Path(tmp) / 'packages'
            staged.mkdir()
            portable.build(binary.resolve(), args.notes.strip(), staged, args.sign_thumbprint)
            build(staged, compiler, args.temp_root, args.sign_thumbprint)
            staged.rename(out)
    elif args.notes is None and args.bin_dir:
        parser.error('--bin-dir requires --notes')
    else:
        if args.notes is not None:
            portable.build(binary.resolve(), args.notes.strip(), out)
        build(out, compiler, args.temp_root)
