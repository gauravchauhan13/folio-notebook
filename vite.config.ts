import { defineConfig,loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({mode})=>{
  const env=loadEnv(mode,process.cwd(),'VITE_')
  for(const [name,value] of Object.entries(env)){
    if(/^(sb_secret_|GOCSPX-)/.test(value)||/SERVICE_ROLE|CLIENT_SECRET/.test(name))
      throw Error('Private credentials must not be exposed through '+name)
    if(name==='VITE_SUPABASE_PUBLISHABLE_KEY'&&value.startsWith('eyJ')){
      const claims=JSON.parse(Buffer.from(value.split('.')[1],'base64url').toString())
      if(claims.role!=='anon')throw Error('Use a public Supabase publishable key.')
    }
  }
  return {
    plugins: [react()],
    server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8765' } }
  }
})
