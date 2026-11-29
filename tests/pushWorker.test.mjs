import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

function worker(){
  const events={},shown=[],opened=[],navigated=[]
  let windows=[]
  const self={location:{origin:'https://night-letters.vercel.app'},addEventListener:(name,fn)=>{events[name]=fn},registration:{showNotification:async(title,options)=>shown.push({title,...options})},clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)}}
  vm.runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self,URL})
  return {events,shown,opened,navigated,setWindows:value=>{windows=value}}
}
test('push shows an alert without any page or polling, and rejects external click destinations',async()=>{
  const w=worker();let promise
  w.events.push({data:{json:()=>({title:'밤편지',body:'새 답장',url:'https://attacker.test/'})},waitUntil:value=>{promise=value}})
  await promise
  assert.equal(w.shown[0].body,'새 답장')
  assert.equal(w.shown[0].data.url,'/')
  assert.equal(w.events.fetch,undefined)
})
test('click opens exact reply when no page is open',async()=>{
  const w=worker();let promise,closed=false
  w.events.notificationclick({notification:{data:{url:'/share/2026-12-05?reply=id'},close:()=>{closed=true}},waitUntil:value=>{promise=value}})
  await promise
  assert.equal(closed,true)
  assert.equal(w.opened[0],'https://night-letters.vercel.app/share/2026-12-05?reply=id')
})
test('click reuses an existing window with fresh navigation',async()=>{
  const w=worker();let promise,focused=false
  w.setWindows([{url:'https://night-letters.vercel.app/',navigate:async url=>{w.navigated.push(url);return{focus:async()=>{focused=true}}}}])
  w.events.notificationclick({notification:{data:{url:'/share/2026-12-05?reply=id'},close:()=>{}},waitUntil:value=>{promise=value}})
  await promise
  assert.equal(w.opened.length,0);assert.equal(focused,true)
  assert.equal(w.navigated.length,1)
})
