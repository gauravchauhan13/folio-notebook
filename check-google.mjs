import {loadEnv} from 'vite'

const env=loadEnv('production',process.cwd(),'VITE_SUPABASE_')
const url=env.VITE_SUPABASE_URL?.trim()
const key=env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
function stop(reason){
  console.error(reason)
  process.exit(1)
}
if(!url||!key)stop('Fill VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local first.')
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url))stop('Expected your HTTPS Supabase project URL, without a dashboard path.')
if(!key.startsWith('sb_publishable_'))stop('Use the public sb_publishable_ key. Never put a secret in VITE variables.')
const endpoint=new URL('/auth/v1/settings',url)
console.log('Google authorized redirect URI (confirm in Supabase):',new URL('/auth/v1/callback',url).href)
console.log('Supabase redirect allow-list for local Folio: http://127.0.0.1:8765/')
try{
  const response=await fetch(endpoint,{headers:{apikey:key},redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!response.ok)stop('Could not read Supabase Auth settings. Check the project and public key. HTTP '+response.status)
  const settings=await response.json()
  if(!settings.external?.google)stop('Enable Google under Supabase Authentication > Providers and enter the Google OAuth web credentials there.')
  console.log('Google is enabled. Run npm.cmd run build and test Account > Sign in with Google in Folio.')
}catch{
  stop('Could not reach Supabase Auth. Check the project URL and internet connection.')
}
