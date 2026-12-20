import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

export function checkLibraries(libraries, commands) {
  const paths = [...libraries.matchAll(/^\s+(.+?) \(compatibility version /gm)].map(m => m[1])
  if (!paths.length) throw Error('No linked libraries found in otool output')
  for (const [,path] of commands.matchAll(/^\s+path (.+?) \(offset \d+\)/gm)) paths.push(path)
  for (const path of paths) {
    if (!/^(\/usr\/lib|\/System\/Library|@(loader_path|executable_path|rpath))\//.test(path)) {
      throw Error('External macOS dependency or run path: '+path)
    }
  }
}

if (import.meta.main) {
  const app = process.argv[2]
  const run = (cmd, ...args) => execFileSync(cmd,args,{encoding:'utf8'})
  let main = false
  for (const file of readdirSync(app,{recursive:true,withFileTypes:true})) {
    if (!file.isFile()) continue
    const path = join(file.parentPath,file.name)
    if (!run('file','-b',path).includes('Mach-O')) continue
    console.log('Checking',path)
    checkLibraries(run('otool','-L',path), run('otool','-l',path))
    if (path === join(app,'Contents/MacOS/Jithub')) main = true
  }
  if (!main) throw Error('Jithub executable missing from macOS dependency audit')
}
