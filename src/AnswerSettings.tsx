import {useEffect,useState} from 'react'
import {Sparkles,Cpu} from 'lucide-react'
import {defaults,names,Provider,settingsFor,saveSettings,guestProvider,saveGuest,guestSettings,installedModels,isWeb,usesKey,keyLinks} from './answerModel'
import {client} from './authClient'
import {isBrowserMode} from './data'

export function AnswerNotice(){
  const [provider,select]=useState<Provider>('excerpts')
  useEffect(()=>{
    let id='',version=0
    function refresh(){
      const request=++version
      select(id?'excerpts':guestProvider())
      if(id)void settingsFor(id).then(s=>{if(version===request)select(s.provider)}).catch(()=>{})
    }
    refresh()
    const listener=client?.auth.onAuthStateChange((_,s)=>{id=s?.user.id||'';refresh()})
    window.addEventListener('folio-answer-settings',refresh)
    return ()=>{version++;listener?.data.subscription.unsubscribe();window.removeEventListener('folio-answer-settings',refresh)}
  },[])
  return <small className="disclaimer">{isWeb(provider)?'Review your prompt before sharing with '+names[provider]+'.':usesKey(provider)?names[provider]+' receives your question and matching passages. Check citations.':provider==='ollama'?'Local Ollama model · Check citations.':isBrowserMode()?'Source excerpts · Choose an AI model above.':'On-device answers · Check the sources.'}</small>
}
export function AnswerSettings({id}:{id?:string}){
  const [expanded,expand]=useState(false)
  const [provider,select]=useState<Provider>('excerpts')
  const [model,edit]=useState('')
  const [installed,setInstalled]=useState<string[]>([])
  async function discover(){
    wait(true);report('Checking Ollama…');setInstalled([])
    try{
      const list=await installedModels()
      setInstalled(list)
      if(list.length&&!list.includes(model))edit(list[0])
      report(list.length?'Connected to Ollama. Choose a model and save.':'Ollama is running. Install a model first, for example with ollama pull llama3.2.')
    }catch{report('Cannot reach Ollama. Check that it is running and allows this site to connect.')}
    finally{wait(false)}
  }
  const [secret,enter]=useState('')
  const [saved,remember]=useState<Provider>()
  const [busy,wait]=useState(true)
  const [status,report]=useState('')
  useEffect(()=>{
    if(!id){select(guestProvider());edit(guestSettings().model);wait(false);return}
    settingsFor(id).then(s=>{select(s.provider);edit(s.model);remember(s.secret?s.provider:undefined)})
      .catch(()=>report('Browser storage unavailable.')).finally(()=>wait(false))
  },[id])
  async function save(choice=provider){
    if(!id){
      if(usesKey(choice))return
      try{saveGuest(choice,model.trim())}catch(e){report(e instanceof Error?e.message:'Unable to save.');return}
      report('Saved for this tab. Sign in to remember your choice.')
      return
    }
    wait(true)
    try{
      await saveSettings(id,{provider:choice,model:model.trim()},secret.trim())
      enter('');remember(usesKey(choice)?choice:undefined);select(choice)
      report(choice==='excerpts'?'Default answers restored. Saved model and key removed.':'Saved on this device for your account.')
    }catch(e){report(e instanceof Error?e.message:'Unable to save.')}
    finally{wait(false)}
  }
  function choose(next:Provider){
    select(next);if(next!==provider)edit(defaults[next]);setInstalled([]);enter('');report('');expand(true)
  }
  const quick=['chatgptWeb','geminiWeb','claudeWeb'] as const
  const logos={chatgptWeb:'openai',geminiWeb:'gemini-color',claudeWeb:'claude-color'}
  const apis={chatgptWeb:'openai',geminiWeb:'gemini',claudeWeb:'claude'} as const
  return <section className="cloud-ui model-picker" aria-label="AI providers">
    <button type="button" className="picker-title" aria-expanded={expanded} onClick={()=>{expand(!expanded);enter('')}}>
      <Sparkles/>Answer settings<span aria-hidden="true">{expanded?'−':'+'}</span>
    </button>
    <div className="model-shortcuts">
      {quick.map(item=><button type="button" disabled={busy} key={item} aria-label={names[item]} title={names[item]}
        aria-pressed={provider===item||provider===apis[item]} onClick={()=>choose(item)}><img src={'/providers/'+logos[item]+'.svg'} alt="" width="25" height="25"/></button>)}
      <button type="button" disabled={busy} aria-label="Local model" title="Local model" aria-pressed={provider==='ollama'||(!isBrowserMode()&&provider==='excerpts')} onClick={()=>choose(isBrowserMode()||provider==='ollama'?'ollama':'excerpts')}><Cpu aria-hidden="true"/></button>
    </div>
    {!expanded&&<button className="more-models" type="button" onClick={()=>expand(true)}>More models and API keys</button>}
    {expanded&&<form className="option-body model-options" onSubmit={e=>{e.preventDefault();void save()}}>
      <label>Answer provider<select value={provider} disabled={busy} onChange={e=>choose(e.target.value as Provider)}>
        <optgroup label="Use my chat account">
          <option value="chatgptWeb">ChatGPT · open chat</option>
          <option value="geminiWeb">Gemini · open chat</option>
          <option value="claudeWeb">Claude · open chat</option>
          <option value="perplexityWeb">Perplexity · open chat</option>
          <option value="mistralWeb">Le Chat · open chat</option>
        </optgroup>
        <optgroup label="Answer in Folio">
          <option value="openai">OpenAI API</option>
          <option value="claude">Claude API</option>
          <option value="gemini">Gemini API</option>
        </optgroup>
        <optgroup label="On this device">
          <option value="excerpts">{isBrowserMode()?'Source excerpts':'Default desktop model'}</option>
          <option value="ollama">Local LLM · Ollama</option>
        </optgroup></select></label>
      {quick.map(item=>provider===item?<button type="button" key={item} className="secondary" onClick={()=>choose(apis[item])}>Use {names[apis[item]]} API in Folio</button>:null)}
      {!id&&usesKey(provider)?<p>Sign in from Account to save a model or API key. You can use the open chat options without signing in.</p>:<>
      {!isBrowserMode()&&(provider==='ollama'||provider==='excerpts')&&<button type="button" disabled={busy} className="secondary" onClick={()=>choose(provider==='ollama'?'excerpts':'ollama')}>{provider==='ollama'?'Use built-in desktop model':'Connect Ollama instead'}</button>}
      {provider==='ollama'&&<>
        <button type="button" className="secondary" disabled={busy} onClick={discover}>Check Ollama</button>
        {!!installed.length&&<label>Installed models<select value={installed.includes(model)?model:''} onChange={e=>edit(e.target.value)}>
          {installed.map(name=><option key={name}>{name}</option>)}
          <option value="">Enter manually</option>
        </select></label>}
      </>}
      {provider!=='excerpts'&&!isWeb(provider)&&!installed.includes(model)&&<label>Model name<input required maxLength={100} disabled={busy} value={model} onChange={e=>edit(e.target.value)}/></label>}
      {isWeb(provider)?<p>Review and copy your question and excerpts, then paste them in {names[provider]}. Sign in there with the account that holds your plan. Folio cannot see your subscriptions.</p>:usesKey(provider)?<>
        <label>{names[provider]} API key<input type="password" autoComplete="off" required={saved!==provider} maxLength={256} value={secret} onChange={e=>enter(e.target.value)} placeholder={saved===provider?'Saved · enter to replace':'Paste your key'}/></label>
        <a href={keyLinks[provider]} target="_blank" rel="noreferrer">Get an API key ↗</a>
        <p>API billing may differ from your chat plan. {provider==='gemini'?'Your key, question and matching passages go directly to Google.':'Folio’s server forwards your key, question and matching passages to '+names[provider]+'.'} The saved key is encrypted in this browser. Use a private device.</p>
      </>:provider==='ollama'?<p>Run Ollama with a local model on this device. No API key required. Allow {location.origin} in OLLAMA_ORIGINS and restart Ollama. Folio uses port 11434. <a href="https://docs.ollama.com/faq" target="_blank" rel="noreferrer">Setup ↗</a></p>:<p>{isBrowserMode()?'Read matching passages on this device without an AI service.':'Use the desktop model selected under Study tools or Notebook settings. No API key or Ollama required.'}</p>}
      {saved&&provider!==saved&&<p>Saving this choice removes your {names[saved]} key.</p>}
      <button className="primary" disabled={busy}>Save answer settings</button>
      {saved&&<button type="button" disabled={busy} onClick={()=>save('excerpts')}>Remove saved key</button>}
      </>}
      {status&&<p role="status">{status}</p>}
    </form>}
  </section>
}
