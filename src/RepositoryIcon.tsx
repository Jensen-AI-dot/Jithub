import { useEffect, useRef, useState } from 'react'
import { localIcon } from './artwork'
import { publicIcon } from './bridge'
import type { Item } from './model'
import { imageAllowed } from './product'

const colors = ['#3e66cf','#167c78','#8156b2','#406489','#926034','#af416b']
// A result and its detail page can share the same lookup.
const pending = new Map<string, Promise<string | null>>()

export function RepositoryIcon({ repo, cached = false }: { repo: string; cached?: boolean }) {
  return <Icon item={{fullName:repo, title:repo.split('/')[1] ?? repo}} cached={cached}/>
}

export function Icon({ item, webp, cached = false }: {
  item: Pick<Item, 'fullName'|'title'|'icon'>; webp?: string; cached?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const repo = item.fullName
  const key = repo.toLowerCase()
  const [image, setImage] = useState<{ key: string; webp: string }>()
  const [failed, setFailed] = useState<string>()
  const builtin = localIcon(repo) ?? (imageAllowed(item.icon ?? '') ? item.icon : undefined)
  const data = webp ?? (image?.key === key ? image.webp : undefined)
  const src = data ? 'data:image/webp;base64,' + data : builtin
  const shown = src && src !== failed
  useEffect(() => {
    if (shown || !ref.current) return
    let active = true
    let timer: number
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer)
      if (!entry.isIntersecting) return
      timer = window.setTimeout(() => {
        observer.disconnect()
        let request = pending.get(key)
        if (!request) {
          request = publicIcon(repo, cached).catch(() => null)
          if (!cached) {
            pending.set(key, request)
            void request.finally(() => pending.delete(key))
          }
        }
        void request.then(webp => { if (active && webp) setImage({ key, webp }) })
      }, cached ? 0 : 350)
    })
    observer.observe(ref.current)
    return () => { active = false; observer.disconnect(); window.clearTimeout(timer) }
  }, [repo, key, cached, shown])
  return <span ref={ref} className="app-icon">{shown ? <img src={src} loading="lazy" draggable={false} onError={()=>setFailed(src)} alt=""/> :
    <span style={{background:colors[item.title.charCodeAt(0)%colors.length]}}>{item.title.slice(0,1).toUpperCase()}</span>}</span>
}
