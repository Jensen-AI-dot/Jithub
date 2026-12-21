import {createContext, useContext, useEffect, useRef, useState} from 'react'
import {Check, ChevronDown, LoaderCircle, Settings2, X} from 'lucide-react'
import {askAI, desktop} from './bridge'
import {defaults, documentCache, publicService, services, settingsError, type Config, type Provider} from './assistant'

const preset=publicService(import.meta.env.VITE_JITHUB_AI_URL)

export function useAssistantSettings() {
  const [config,setConfig] = useState(()=>defaults('offline'))
  const [disabled,setDisabled] = useState(()=>localStorage.getItem('jithub.assistant.off')==='1')
  const [open,show] = useState(false)
  const [cache,setCache] = useState(documentCache)
  const [revision,setRevision] = useState(0)
  function save(next:Config) {
    setConfig(next)
    setCache(documentCache())
    setRevision(n=>n+1)
    show(false)
  }
  function toggle() {
    try { localStorage.setItem('jithub.assistant.off',disabled?'0':'1') } catch { /* Session only. */ }
    save(defaults('offline'))
    setDisabled(!disabled)
  }
  return {config,cache,revision,disabled,toggle,configure:()=>show(true),
    dialog:open && <ModelSettings config={config} save={save} close={()=>show(false)}/>}
}

export const AssistantContext = createContext<ReturnType<typeof useAssistantSettings> | null>(null)
export const useAssistant = () => useContext(AssistantContext)!

export function ModelButton() {
  const {configure} = useAssistant()
  return <button className="secondary" onClick={configure}><Settings2 size={16}/>模型设置</button>
}

export function AssistantSetting() {
  const {disabled,toggle,config} = useAssistant()
  return <div className="setting">
    <div><strong>AI 助手</strong><p>{disabled?'已关闭，仍可使用普通搜索和翻译。':services[config.provider][0]+' · 关闭后清除本次配置和解读缓存。'}</p></div>
    <div className="inline">
      {!disabled && <ModelButton/>}
      <button className="link" onClick={toggle}>{disabled?'启用助手':'关闭助手'}</button>
    </div>
  </div>
}

function ModelSettings({config,save,close}:{config:Config;save:(c:Config)=>void;close:()=>void}) {
  const modal=useRef<HTMLDialogElement>(null)
  const [draft,setDraft]=useState(config)
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState('')
  useEffect(()=>{
    const el=modal.current!
    el.showModal()
    return ()=>el.close()
  },[])
  const {provider,model,apiKey,endpoint}=draft
  const active=provider!=='offline', local=provider==='ollama', custom=provider==='custom'
  const error=settingsError(draft)
  function change(fields:Partial<Config>) {
    setStatus('')
    setDraft({...draft,...fields})
  }
  async function test() {
    setBusy(true)
    setStatus('')
    try {
      await askAI({...draft,task:'project',input:JSON.stringify({task:'project',title:'Jithub',repo:'Jensen-AI-dot/Jithub',text:'Jithub 是一个开源应用目录。'})})
      setStatus('连接成功，模型已返回内容。')
    } catch(e) {setStatus(String(e))}
    finally {setBusy(false)}
  }
  return <dialog ref={modal} className="ai-modal" aria-label="模型设置" onCancel={close}>
    <div className="section-top"><h2>模型设置</h2><button className="icon-btn" onClick={close} aria-label="关闭模型设置"><X/></button></div>
    <form onSubmit={e=>{e.preventDefault();if (!busy&&!error) save(draft)}}>
      <fieldset disabled={busy}>
        <label>服务方式<span className="selection">
          <select value={provider} onChange={e=>change(defaults(e.target.value as Provider))}>
            {Object.entries(services).map(([value,[name]])=><option key={value} value={value} disabled={!desktop&&value!=='offline'}>{name}</option>)}
          </select><ChevronDown size={16}/>
        </span></label>
        {preset&&desktop&&<button type="button" className="link" onClick={()=>change(preset)}>使用公共服务 · {new URL(preset.endpoint).host}</button>}
        {!active?<p>使用内置中文资料匹配需求、解读项目和摘录更新日志。这些功能离线可用，无需 API Key。{!desktop&&'模型调用仅在桌面版提供。'}</p>:<>
          {custom&&<label>聊天接口完整地址<input value={endpoint} onChange={e=>change({endpoint:e.target.value.trim(),apiKey:''})} placeholder="https://…/v1/chat/completions" autoComplete="off"/></label>}
          <label>模型名称<input value={model} onChange={e=>change({model:e.target.value.trim()})} maxLength={128}/></label>
          {!local&&<label>API Key{custom?'（可选）':''}<input type="password" autoComplete="off" value={apiKey} onChange={e=>change({apiKey:e.target.value.trim()})}/></label>}
          <p>{local?'请先运行 Ollama 并下载所选本地模型。仅连接本机 127.0.0.1:11434。':
            (custom?'可连接自建的免费服务或兼容 OpenAI 的接口。':'请使用自己的密钥。')+'发送前可以核对内容。额度与费用由所选服务决定。'}</p>
          <small>测试连接将发送一段固定的 Jithub 简介。配置和密钥仅本次启动有效，保存时清空解读缓存。</small>
          <span role="status">{error||status}</span>
        </>}
      </fieldset>
      <div className="actions">
        {active&&<button className="secondary" type="button" disabled={!!error||busy} onClick={test}>{busy&&<LoaderCircle size={15} className="spin"/>}测试连接</button>}
        <button className="primary" type="submit" disabled={!!error||busy}><Check size={16}/>保存设置</button>
      </div>
    </form>
  </dialog>
}
