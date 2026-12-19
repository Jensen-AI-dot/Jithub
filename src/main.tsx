import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { start } from './bridge'
import type { Startup } from './model'
import App from './App'
import './styles.css'

// Suppress the WebView menu across pages, dialogs and startup screens.
window.addEventListener('contextmenu', event => event.preventDefault(), { capture: true })

function Bootstrap() {
  const [data, setData] = useState<Startup>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let live = true
    start().then(value => { if (live) setData(value) }).catch(e => { if (live) setError(String(e)) })
    return () => { live = false }
  }, [attempt])
  if (data) return <App initial={data} />
  return <main className="empty splash">
    <img src="/jithub.svg" alt="" width="72" height="72" />
    <h1>Jithub</h1>
    {error ? <><p role="alert">{error}</p><button className="primary" onClick={() => { setError(''); retry(attempt + 1) }}><RotateCw size={16}/>重试</button></> : <p role="status">正在读取本地应用目录…</p>}
  </main>
}

createRoot(document.getElementById('root')!).render(<Bootstrap />)
