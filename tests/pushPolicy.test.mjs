import test from 'node:test'
import assert from 'node:assert/strict'
import {allowedPushEndpoint, shouldNotify, replyNotification} from '../supabase/functions/_shared/push-policy.ts'

test('push endpoints are restricted to known providers, never arbitrary servers',()=>{
  for(const endpoint of ['https://fcm.googleapis.com/fcm/send/token','https://web.push.apple.com/Q/token','https://updates.push.services.mozilla.com/wpush/v2/token','https://wns2-par02p.notify.windows.com/w/?token=x']) assert.equal(allowedPushEndpoint(endpoint),true)
  for(const endpoint of ['http://fcm.googleapis.com/x','https://localhost/x','https://127.0.0.1/x','https://169.254.169.254/x','https://fcm.googleapis.com.attacker.test/x','https://user:pass@fcm.googleapis.com/x','https://fcm.googleapis.com:8443/x','https://attacker.test/x']) assert.equal(allowedPushEndpoint(endpoint),false)
})
test('all of the author devices are excluded, other members are included',()=>{
  assert.equal(shouldNotify({member_id:'author'},'author'),false)
  assert.equal(shouldNotify({member_id:'other'},'author'),true)
})
test('notification contains summary only and links to the exact reply',()=>{
  const payload=replyNotification({id:'uuid',entry_date:'2026-12-05',letter_label:'서른한 번째 편지'},'테스트')
  assert.equal(payload.url,'/share/2026-12-05?reply=uuid')
  assert.equal(payload.tag,'reply-uuid')
  assert.equal(payload.body,'테스트님이 서른한 번째 편지에 답장을 남겼어요.')
  assert.ok(!('photo_path' in payload))
  assert.ok(JSON.stringify(replyNotification({id:'id',entry_date:'date',letter_label:'x'.repeat(10000)},'x'.repeat(10000))).length<1000)
})
