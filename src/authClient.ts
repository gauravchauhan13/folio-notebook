import {createClient} from '@supabase/supabase-js'
export const url=import.meta.env.VITE_SUPABASE_URL?.trim()
export const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const validURL=url&&URL.canParse(url)&&new URL(url).protocol==='https:'
export const client=validURL&&key?createClient(url,key,{auth:{flowType:'pkce'}}):null
