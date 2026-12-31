import {readdir,writeFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'

const files=(await readdir('dist',{recursive:true,withFileTypes:true}))
  .filter(f=>f.isFile()&&f.name!=='sw.js')
  .map(f=>(f.parentPath.replaceAll('\\','/').split('dist').at(-1)+'/'+f.name))
await writeFile('dist/sw.js',`
const name='folio-shell-${randomUUID()}'
const files=${JSON.stringify(files)}
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(files)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('folio-shell-')&&k!==name)await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url)
  if(e.request.method!=='GET'||url.origin!==location.origin)return
  if(url.pathname==='/api/books'){
    e.respondWith(fetch(e.request).catch(()=>new Response('',{status:404})))
    return
  }
  const path=url.pathname==='/'?'/index.html':url.pathname
  if(!files.includes(path))return
  e.respondWith(caches.open(name).then(async c=>(await c.match(path))||fetch(e.request)))
})
`)
