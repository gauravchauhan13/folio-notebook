import {useEffect,useState} from 'react'
import {ChevronDown,Sparkles} from 'lucide-react'
import {defaults,names,Provider,settingsFor,saveSettings,isWeb,usesKey,keyLinks} from './answerModel'
import {client} from './authClient'

export function AnswerNotice(){
  const [provider,select]=useState<Provider>('excerpts')
  useEffect(()=>{
    let id='',version=0
    function refresh(){
      const request=++version
      select('excerpts')
      if(id)void settingsFor(id).then(s=>{if(version===request)select(s.provider)}).catch(()=>{})
    }
    const listener=client?.auth.onAuthStateChange((_,s)=>{id=s?.user.id||'';refresh()})
    window.addEventListener('folio-answer-settings',refresh)
    return ()=>{version++;listener?.data.subscription.unsubscribe();window.removeEventListener('folio-answer-settings',refresh)}
  },[])
  return <small className="disclaimer">{isWeb(provider)?'Review your prompt before sharing with '+names[provider]+'.':usesKey(provider)?names[provider]+' receives your question and matching passages. Check citations.':provider==='ollama'?'Local Ollama model · Check citations.':'Source excerpts · Choose an answer model in Account.'}</small>
}
export function AnswerSettings({id}:{id:string}){
  const [provider,select]=useState<Provider>('excerpts')
  const [model,edit]=useState('')
  const [secret,enter]=useState('')
  const [saved,remember]=useState<Provider>()
  const [busy,wait]=useState(true)
  const [status,report]=useState('')
  useEffect(()=>{
    settingsFor(id).then(s=>{select(s.provider);edit(s.model);remember(s.secret?s.provider:undefined)})
      .catch(()=>report('Browser storage unavailable.')).finally(()=>wait(false))
  },[id])
  async function save(choice=provider){
    wait(true)
    try{
      await saveSettings(id,{provider:choice,model:model.trim()},secret.trim())
      enter('');remember(usesKey(choice)?choice:undefined);select(choice)
      report(choice==='excerpts'?'Using source excerpts. Saved model and key removed.':'Saved on this device for your account.')
    }catch(e){report(e instanceof Error?e.message:'Unable to save.')}
    finally{wait(false)}
  }
  return <details className="account-option" onToggle={e=>{if(!e.currentTarget.open)enter('')}}>
    <summary><Sparkles/>Answer settings<ChevronDown/></summary>
    <form className="option-body model-options" onSubmit={e=>{e.preventDefault();void save()}}>
      <label>Answer provider<select value={provider} disabled={busy} onChange={e=>{
        const next=e.target.value as Provider
        select(next);edit(defaults[next]);enter('');report('')
      }}>
        <option value="excerpts">Source excerpts</option>
        <option value="ollama">Local LLM · Ollama</option>
        <optgroup label="Use my chat account">
          <option value="chatgptWeb">ChatGPT · open chat</option>
          <option value="claudeWeb">Claude · open chat</option>
          <option value="geminiWeb">Gemini · open chat</option>
        </optgroup>
        <optgroup label="Answer in Folio">
          <option value="openai">OpenAI API</option>
          <option value="claude">Claude API</option>
          <option value="gemini">Gemini API</option>
        </optgroup></select></label>
      {provider!=='excerpts'&&!isWeb(provider)&&<label>Model name<input required maxLength={100} disabled={busy} value={model} onChange={e=>edit(e.target.value)}/></label>}
      {isWeb(provider)?<p>Review and copy your question and excerpts, then paste them in {names[provider]}. Sign in there with the account that holds your plan. Folio cannot see your subscriptions.</p>:usesKey(provider)?<>
        <label>{names[provider]} API key<input type="password" autoComplete="off" required={saved!==provider} maxLength={256} value={secret} onChange={e=>enter(e.target.value)} placeholder={saved===provider?'Saved · enter to replace':'Paste your key'}/></label>
        <a href={keyLinks[provider]} target="_blank" rel="noreferrer">Get an API key ↗</a>
        <p>API billing may differ from your chat plan. {provider==='gemini'?'Your key, question and matching passages go directly to Google.':'Folio’s server forwards your key, question and matching passages to '+names[provider]+'.'} The saved key is encrypted in this browser. Use a private device.</p>
      </>:provider==='ollama'?<p>Run Ollama on this computer with an installed local model. Allow {location.origin} in OLLAMA_ORIGINS and restart Ollama. Folio uses port 11434. <a href="https://docs.ollama.com/faq" target="_blank" rel="noreferrer">Setup ↗</a></p>:<p>Read matching passages on this device without an AI service.</p>}
      {saved&&provider!==saved&&<p>Saving this choice removes your {names[saved]} key.</p>}
      <button className="primary" disabled={busy}>Save answer settings</button>
      {saved&&<button type="button" disabled={busy} onClick={()=>save('excerpts')}>Remove saved key</button>}
      {status&&<p role="status">{status}</p>}
    </form>
  </details>
}
