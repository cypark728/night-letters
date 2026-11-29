import { adminClient, deliver, json } from '../_shared/push.ts'

Deno.serve(async request => {
  const origin = Deno.env.get('SITE_ORIGIN') || 'https://night-letters.vercel.app'
  const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'}
  if(request.method==='OPTIONS') return new Response(null,{headers})
  if(request.method!=='POST') return json({error:'method'},405,headers)
  const bearer=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if(!bearer) return json({error:'unauthorized'},401,headers)
  const db=adminClient()
  const {data:{user},error:authError}=await db.auth.getUser(bearer)
  if(authError || !user) return json({error:'unauthorized'},401,headers)
  try {
    const {endpoint}=await request.json()
    if(typeof endpoint!=='string') return json({error:'invalid_request'},400,headers)
    const {data:device,error:deviceError}=await db.from('member_devices').select('member_id').eq('user_id',user.id).maybeSingle()
    if(deviceError) throw deviceError
    if(!device) return json({error:'join_required'},403,headers)
    // Only the caller's own subscription, at most once per minute.
    const {data:subscription,error}=await db.from('push_subscriptions').update({last_test_at:new Date().toISOString()})
      .eq('user_id',user.id).eq('member_id',device.member_id).eq('endpoint',endpoint)
      .or(`last_test_at.is.null,last_test_at.lt.${new Date(Date.now()-60000).toISOString()}`).select('*').maybeSingle()
    if(error) throw error
    if(!subscription) return json({error:'not_subscribed_or_rate_limited'},429,headers)
    const result=await deliver(subscription,{title:'하나님의 밤편지',body:'테스트 알림입니다. 웹을 닫아도 이 알림을 받을 수 있어요.',url:'/',tag:'night-letters-test'})
    if(result==='expired') {
      await db.from('push_subscriptions').delete().eq('id',subscription.id)
      return json({error:'subscription_expired'},410,headers)
    }
    return json({ok:true},200,headers)
  } catch { return json({error:'test_delivery_failed'},500,headers) }
})
