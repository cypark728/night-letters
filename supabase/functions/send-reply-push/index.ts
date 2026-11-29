import { adminClient, deliver, json } from '../_shared/push.ts'
import { replyNotification, shouldNotify } from '../_shared/push-policy.ts'

// Only the DB webhook holds this secret. A browser session is NEVER accepted here.
Deno.serve(async request => {
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET')
  if (!secret || request.headers.get('x-push-secret') !== secret) return json({error:'unauthorized'},401)
  if (request.method !== 'POST') return json({error:'method'},405)
  const db = adminClient()
  let jobId: string | undefined
  let claimed = false
  try {
    const event = await request.json()
    const id = event.record?.id
    if(event.type !== 'INSERT' || event.table !== 'push_jobs' || event.schema !== 'public' || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return json({error:'invalid_event'},400)
    jobId=id
    const {data:lock,error:lockError} = await db.rpc('claim_push_job',{p_id:id})
    if(lockError) throw lockError
    if(!lock) return json({skipped:true})
    claimed=true
    const {data:job,error:jobError} = await db.from('push_jobs').select('*').eq('id',id).single()
    if(jobError) throw jobError
    // Do not deliver old setup/test notifications after a long outage.
    if(Date.now()-Date.parse(job.created_at)>24*60*60*1000) {
      const {error}=await db.from('push_jobs').update({status:'done',locked_until:null}).eq('id',id)
      if(error) throw error
      return json({skipped:true})
    }
    const {data:entry,error:entryError}=await db.from('entries').select('id,member_id,entry_date,letter_label').eq('id',job.entry_id).maybeSingle()
    if(entryError) throw entryError
    if(!entry) return json({skipped:true})
    const {data:member,error:memberError}=await db.from('members').select('name').eq('id',entry.member_id).single()
    if(memberError) throw memberError
    const {data:subscriptions,error:subscriptionError}=await db.from('push_subscriptions').select('*')
    if(subscriptionError) throw subscriptionError
    const sent = new Set<string>(job.sent_subscription_ids)
    let failed=0
    const deadline=Date.now()+90_000
    for(const subscription of subscriptions ?? []) {
      if(sent.has(subscription.id) || !shouldNotify(subscription,entry.member_id)) continue
      // Leave remaining work pending before hitting the platform's execution limit.
      if(Date.now()>deadline) { failed++; break }
      // Preserve the last member across logout; re-login rebinds the subscription.
      // Reject inconsistent/deleted membership records.
      const {data:device,error:deviceError}=await db.from('member_devices').select('member_id').eq('user_id',subscription.user_id).maybeSingle()
      if(deviceError) { failed++; continue }
      if(device?.member_id !== subscription.member_id) continue
      try {
        const result=await deliver(subscription,replyNotification(entry,member.name))
        if(result==='expired') {
          const {error}=await db.from('push_subscriptions').delete().eq('id',subscription.id)
          if(error) throw error
        }
        sent.add(subscription.id)
      } catch { failed++ }
      const {error}=await db.from('push_jobs').update({sent_subscription_ids:[...sent]}).eq('id',id)
      if(error) throw error
    }
    const {error}=await db.from('push_jobs').update({status:failed?'pending':'done',locked_until:null,last_error:failed?'delivery_failed':null}).eq('id',id)
    if(error) throw error
    return json({ok:!failed,failed},failed?503:200)
  } catch {
    if(claimed && jobId) await db.from('push_jobs').update({status:'pending',locked_until:null,last_error:'dispatch_failed'}).eq('id',jobId)
    return json({error:'dispatch_failed'},500)
  }
})
