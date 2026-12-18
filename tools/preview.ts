import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { dirname, resolve } from 'node:path'
import { copyFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

// Only installed in `vite serve`. The browser can name a package, never a URL or destination.
export function preview(): Plugin {
  return {
    name: 'jithub-local-preview', apply: 'serve',
    configureServer(server) {
      const clients = new Set<ServerResponse>()
      const waiting = new Map<number, ServerResponse>()
      let child: ChildProcessWithoutNullStreams | undefined
      let seq = 0
      function getWorker() {
        if (child) return child
        // Both default and explicit --target builds may exist.
        const root = process.env.CARGO_TARGET_DIR ?? 'src-tauri/target'
        const binary = process.platform === 'win32' ? 'jithub-preview.exe' : 'jithub-preview'
        const targets = process.platform === 'win32' && process.arch === 'x64' ? ['', 'x86_64-pc-windows-gnu', 'x86_64-pc-windows-msvc'] : ['']
        const path = targets.map(target => resolve(root, target, 'release', binary)).filter(name => existsSync(name))
          .sort((a,b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
        if (!path) throw Error('请先编译 Jithub 预览服务')
        // Windows locks loaded DLLs. Keep Cargo's outputs writable during a preview session.
        const runtime = process.platform === 'win32' ? mkdtempSync(resolve(root, 'preview-')) : undefined
        const cleanup = () => {
          if (runtime) rmSync(runtime, { recursive: true, force: true, maxRetries: 3 })
        }
        let worker: ChildProcessWithoutNullStreams
        try {
          if (runtime) {
            copyFileSync(path, resolve(runtime, binary))
            const loader = 'WebView2Loader.dll'
            const source = resolve(dirname(path), loader)
            if (existsSync(source)) copyFileSync(source, resolve(runtime, loader))
          }
          worker = spawn(runtime ? resolve(runtime, binary) : path, [], { windowsHide: true })
        } catch (error) {
          cleanup()
          throw error
        }
        worker.once('close', cleanup)
        child = worker
        worker.stderr.on('data', data => console.error(String(data)))
        const close = () => {
          if (child !== worker) return
          child = undefined
          for (const res of waiting.values()) res.end(JSON.stringify({error:'预览服务已断开，请重试'}))
          waiting.clear()
          for (const res of clients) res.end()
        }
        worker.on('error', close).on('exit', close)
        worker.stdin.on('error', close)
        createInterface({input:worker.stdout}).on('line', line => {
          const message = JSON.parse(line)
          if (message.transfer) {
            for (const res of clients) res.write(`data: ${JSON.stringify(message.transfer)}\n\n`)
          } else {
            waiting.get(message.seq)?.end(line)
            waiting.delete(message.seq)
          }
        })
        return worker
      }
      server.httpServer?.once('close', () => child?.stdin.end())
      server.middlewares.use('/__jithub', async (req,res) => {
        const host = '127.0.0.1:1420'
        const stream = req.method === 'GET' && req.url === '/events'
        if (req.headers.host !== host || req.headers['sec-fetch-site'] !== 'same-origin' ||
          (req.headers.origin && req.headers.origin !== `http://${host}`) ||
          (!stream && (req.method !== 'POST' || req.url !== '/call' || req.headers.origin !== `http://${host}` || req.headers['content-type'] !== 'application/json'))) {
          res.writeHead(403).end(); return
        }
        res.setHeader('Cache-Control','no-store')
        res.setHeader('Cross-Origin-Resource-Policy','same-origin')
        if (stream) {
          res.writeHead(200, {'Content-Type':'text/event-stream','Connection':'keep-alive'})
          res.write(': ready\n\n')
          clients.add(res)
          res.on('close',() => clients.delete(res))
          return
        }
        res.setHeader('Content-Type','application/json; charset=utf-8')
        try {
          let body = ''
          req.setEncoding('utf8')
          for await (const chunk of req) {
            body += chunk
            if (body.length > 2048) throw Error('请求过长')
          }
          if (waiting.size >= 16) throw Error('请求过多，请稍后重试')
          const command = JSON.parse(body)
          const worker = getWorker(), id = ++seq
          waiting.set(id,res)
          res.on('close', () => waiting.delete(id))
          worker.stdin.write(JSON.stringify([id,command])+'\n')
        } catch(e) { res.end(JSON.stringify({error:String(e)})) }
      })
    },
  }
}
