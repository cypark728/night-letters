import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import vm from 'node:vm'

// Execute the actual browser modules with platform/Supabase boundaries stubbed.
function load(path,names,context){
  const source=readFileSync(new URL(path,import.meta.url),'utf8')
    .replace(/^import .+$/gm,'')
    .replace(/import\.meta\.env\.VITE_WEB_PUSH_PUBLIC_KEY/g,"'public-key'")
    .replace(/^export /gm,'')
  const code=stripTypeScriptTypes(source)+`\nglobalThis.api={${names.join(',')}}`
  const sandbox={...context}
  vm.runInNewContext(code,sandbox)
  return sandbox.api
}

function browser(){
  const calls=[]
  let member='first',subscription
  const reg={pushManager:{getSubscription:async()=>subscription,subscribe:()=>{throw Error('must not create a subscription')}}}
  const Notification={permission:'granted',requestPermission:()=>{throw Error('must not request permission')}}
  const supabase={rpc:async(name,args)=>{calls.push({name,args,member});return{error:null}}}
  const api=load('../src/lib/push.ts',['restorePush','disablePush'],{
    navigator:{userAgent:'Android',platform:'Linux',maxTouchPoints:1,serviceWorker:{getRegistration:async()=>reg}},
    window:{isSecureContext:true,PushManager:class{},Notification,matchMedia:()=>({matches:false})},Notification,supabase,
  })
  function subscribe(){
    subscription={endpoint:'https://fcm.googleapis.com/device',toJSON:()=>({keys:{p256dh:'browser-key',auth:'browser-secret'}}),unsubscribe:async()=>{subscription=null;return true}}
  }
  return {api,calls,subscribe,setMember:value=>{member=value},Notification}
}

test('logout signs out and clears reply/photo caches without touching push',async()=>{
  const calls=[]
  class Cache{clear(){calls.push('clear')}}
  const api=load('../src/lib/api.ts',['leaveDevice'],{
    ReplyCache:Cache,PhotoUrlCache:Cache,clearPreloadedPhotos:()=>calls.push('clear-photos'),
    supabase:{auth:{signOut:async()=>{calls.push('sign-out');return{error:null}}}},
  })
  await api.leaveDevice()
  assert.deepEqual(calls,['clear','clear','clear-photos','sign-out'])
})

test('existing browser opt-in reconnects to the newly selected member without permission prompts',async()=>{
  const b=browser();b.subscribe()
  await b.api.restorePush()
  b.setMember('second')
  await b.api.restorePush()
  assert.deepEqual(b.calls.map(call=>call.member),['first','second'])
  assert.ok(b.calls.every(call=>call.name==='register_push' && call.args.p_auth==='browser-secret' && call.args.p_p256dh==='browser-key'))
  assert.equal(b.calls[0].args.p_endpoint,b.calls[1].args.p_endpoint)
})

test('devices that never opted in or explicitly opted out are never automatically subscribed',async()=>{
  const b=browser()
  await b.api.restorePush()
  assert.equal(b.calls.length,0)
  b.subscribe()
  await b.api.disablePush()
  assert.equal(b.calls[0].name,'unregister_push')
  b.setMember('second')
  await b.api.restorePush()
  assert.equal(b.calls.length,1)
})

test('revoked permission does not re-register the device',async()=>{
  const b=browser();b.subscribe();b.Notification.permission='denied'
  await b.api.restorePush()
  assert.equal(b.calls.length,0)
})
