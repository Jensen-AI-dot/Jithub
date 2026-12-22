import {createContext, useContext, useEffect, useRef, useState} from 'react'
import {Check, ChevronDown, LoaderCircle, Settings2, X} from 'lucide-react'
import {askAI, desktop, loadAISettings, saveAISettings} from './bridge'
import {defaults, documentCache, publicService, services, settingsError, type Config, type Provider} from './assistant'

const preset=publicService(import.meta.env.VITE_JITHUB_AI_URL)

export function useAssistantSettings(remember:boolean) {
  const [config,setConfig] = useState(()=>defaults('offline'))
  const [disabled,setDisabled] = useState(()=>localStorage.getItem('jithub.assistant.off')==='1')
  const [open,show] = useState(false)
  const [cache,setCache] = useState(documentCache)
  const [revision,setRevision] = useState(0)
  const [loading,setLoading]=useState(remember)
  const [warning,setWarning]=useState('')
  useEffect(()=>{
    if (!remember) return
    let cancelled=false
    loadAISettings().then(saved=>{
      if (!cancelled && saved) {
        if (!Object.hasOwn(services,saved.provider)||settingsError(saved)) throw Error('请重新保存模型设置')
        setConfig(saved)
        setRevision(n=>n+1)
      }
    }).catch(e=>{if (!cancelled) setWarning(String(e))})
      .finally(()=>{if (!cancelled) setLoading(false)})
    return ()=>{cancelled=true}
  },[remember])
  async function save(next:Config) {
    if (remember) await saveAISettings(next)
    setWarning('')
    setConfig(next)
    setCache(documentCache())
    setRevision(n=>n+1)
    show(false)
  }
  function toggle() {
    try { localStorage.setItem('jithub.assistant.off',disabled?'0':'1') } catch { /* Session only. */ }
    setCache(documentCache())
    setRevision(n=>n+1)
    show(false)
    if (!remember) setConfig(defaults('offline'))
    setDisabled(!disabled)
  }
  return {config,cache,revision,disabled,remember,loading,toggle,configure:()=>show(true),
    dialog:open && <ModelSettings remember={remember} warning={warning} config={config} save={save} close={()=>show(false)}/>}
}

export const AssistantContext = createContext<ReturnType<typeof useAssistantSettings> | null>(null)
export const useAssistant = () => useContext(AssistantContext)!

export function ModelButton() {
  const {configure,loading} = useAssistant()
  return <button className="secondary" disabled={loading} onClick={configure}><Settings2 size={16}/>模型设置</button>
}

export function AssistantSetting() {
  const {disabled,toggle,config,remember} = useAssistant()
  return <div className="setting">
    <div><strong>AI 助手</strong><p>{disabled?'已关闭，仍可使用普通搜索和翻译。':services[config.provider][0]+(remember?' · 关闭助手会保留已保存的模型设置。':' · 关闭后清除本次配置和解读缓存。')}</p></div>
    <div className="inline">
      {!disabled && <ModelButton/>}
      <button className="link" onClick={toggle}>{disabled?'启用助手':'关闭助手'}</button>
    </div>
  </div>
}

function ModelSettings({config,save,close,remember,warning}:{remember:boolean;warning:string;config:Config;save:(c:Config)=>Promise<void>;close:()=>void}) {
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
  async function submit() {
    setBusy(true)
    try { await save(draft) }
    catch(e) { setStatus(String(e));setBusy(false) }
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
    <form onSubmit={e=>{e.preventDefault();if (!busy&&!error) void submit()}}>
      <fieldset disabled={busy}>
        {warning&&<p role="alert">{warning}</p>}
        <label>服务方式<span className="selection">
          <select value={provider} onChange={e=>change(e.target.value===config.provider?config:defaults(e.target.value as Provider))}>
            {Object.entries(services).map(([value,[name]])=><option key={value} value={value} disabled={!desktop&&value!=='offline'}>{name}</option>)}
          </select><ChevronDown size={16}/>
        </span></label>
        {preset&&desktop&&<button type="button" className="link" onClick={()=>change(preset)}>使用公共服务 · {new URL(preset.endpoint).host}</button>}
        {!active?<p>可直接用关键词联网搜索 GitHub，也可离线查找本地目录，无需 API Key。{!desktop&&'模型调用仅在桌面版提供。'}</p>:<>
          {custom&&<label>聊天接口完整地址<input value={endpoint} onChange={e=>change({endpoint:e.target.value.trim(),apiKey:''})} placeholder="https://…/v1/chat/completions" autoComplete="off"/></label>}
          <label>模型名称<input value={model} onChange={e=>change({model:e.target.value.trim()})} maxLength={128}/></label>
          {!local&&<label>API Key{custom?'（可选）':''}<input type="password" autoComplete="off" value={apiKey} onChange={e=>change({apiKey:e.target.value.trim()})}/></label>}
          <p>{local?'请先运行 Ollama 并下载所选本地模型。仅连接本机 127.0.0.1:11434。':
            (custom?'可连接自建的免费服务或兼容 OpenAI 的接口。':'请使用自己的密钥。')+'发送前可以核对内容。额度与费用由所选服务决定。'}</p>
          <small>测试连接将发送一段固定的 Jithub 简介。{remember?'保存后，当前模型配置和密钥将存入此账户的 Windows 凭据管理器，下次启动自动使用。':'配置和密钥仅本次启动有效。'}</small>
        </>}
        {remember&&(config.provider!=='offline'||warning)&&<small>{active?'选择「不使用模型」并保存可清除已存配置和密钥。':'保存后将清除已存配置和密钥。'}</small>}
        <span role="status">{error||status}</span>
      </fieldset>
      <div className="actions">
        {active&&<button className="secondary" type="button" disabled={!!error||busy} onClick={test}>{busy&&<LoaderCircle size={15} className="spin"/>}测试连接</button>}
        <button className="primary" type="submit" disabled={!!error||busy}><Check size={16}/>保存设置</button>
      </div>
    </form>
  </dialog>
}
