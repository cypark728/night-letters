import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
// @deno-types="npm:@types/web-push@3.6.4"
import webpush from 'npm:web-push@3.6.7'
import { allowedPushEndpoint } from './push-policy.ts'

export function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export interface Subscription {
  id: string; user_id: string; member_id: string; endpoint: string; p256dh: string; auth: string
}

export async function deliver(subscription: Subscription, payload: object): Promise<'sent' | 'expired'> {
  if (!allowedPushEndpoint(subscription.endpoint)) return 'expired'
  try {
    await webpush.sendNotification({endpoint:subscription.endpoint, keys:{p256dh:subscription.p256dh, auth:subscription.auth}}, JSON.stringify(payload), {
      vapidDetails: {
        subject: Deno.env.get('VAPID_SUBJECT')!,
        publicKey: Deno.env.get('VAPID_PUBLIC_KEY')!,
        privateKey: Deno.env.get('VAPID_PRIVATE_KEY')!,
      },
      TTL: 60 * 60, timeout: 8000,
    })
    return 'sent'
  } catch (error) {
    const status = (error as {statusCode?: number}).statusCode
    if (status === 404 || status === 410) return 'expired'
    // Never log endpoint URLs, cryptographic keys or reply content.
    throw new Error(`push_delivery_${status ?? 'network'}`)
  }
}

export function json(value: object, status=200, headers: Record<string,string>={}) {
  return new Response(JSON.stringify(value), {status, headers:{'Content-Type':'application/json', ...headers}})
}
