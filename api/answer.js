import {studyPrompt,system as instructions} from '../src/guard.mjs'
// Vercel function for personal keys. Never log a request body, key or upstream error.
const providers={
  openai:'https://api.openai.com/v1/responses',
  claude:'https://api.anthropic.com/v1/messages'
}
export default async function answer(req,res){
  res.setHeader('Cache-Control','no-store')
  const origin=req.headers.origin
  if(['http://127.0.0.1:8765','http://localhost:8765'].includes(origin)){
    res.setHeader('Access-Control-Allow-Origin',origin)
    res.setHeader('Vary','Origin')
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
    if(req.method==='OPTIONS')return res.status(204).end()
  }
  const fail=status=>res.status(status).json({error:'Answer unavailable'})
  if(req.method!=='POST')return fail(405)
  const bearer=req.headers.authorization
  if(!/^Bearer [^\s]+$/.test(bearer||''))return fail(401)
  if(!req.headers['content-type']?.startsWith('application/json'))return fail(415)
  const {provider,model,prompt:raw,apiKey}=req.body||{}
  if(!Object.hasOwn(providers,provider)||typeof model!=='string'||!/^[\w.-]{1,96}$/.test(model)||
    typeof raw!=='string'||raw.length>24000||
    typeof apiKey!=='string'||!/^sk-[\x21-\x7e]{8,252}$/.test(apiKey))return fail(400)
  let prompt
  try{
    const {question,passages,examMarks}=JSON.parse(raw)
    prompt=studyPrompt(question,passages.map(p=>p.text),examMarks)
  }catch{return fail(400)}
  try{
    const auth=await fetch(new URL('/auth/v1/user',process.env.VITE_SUPABASE_URL),{
      headers:{apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,Authorization:bearer},
      redirect:'error',signal:AbortSignal.timeout(6000)
    })
    if(!auth.ok||!(await auth.json()).id)return fail(401)
    const claude=provider==='claude'
    const headers=claude?{'x-api-key':apiKey,'anthropic-version':'2023-06-01'}:{Authorization:'Bearer '+apiKey}
    const body=claude?{model,system:instructions,messages:[{role:'user',content:prompt}],max_tokens:1500}:
      {model,instructions,input:prompt,max_output_tokens:2600,store:false,text:{format:{type:'json_object'}}}
    const response=await fetch(providers[provider],{
      method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body),
      redirect:'error',signal:AbortSignal.timeout(35000)
    })
    if(!response.ok)return fail(response.status===429?429:502)
    const data=await response.json()
    const items=claude?data.content:data.output.flatMap(item=>item.content||[])
    const text=items.filter(item=>item.type===(claude?'text':'output_text')).map(item=>item.text).join('')
    if(!text)return fail(502)
    return res.status(200).json({text})
  }catch{return fail(502)}
}
