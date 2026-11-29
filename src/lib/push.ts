import { supabase } from './supabase'

const publicKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY as string | undefined
export const pushConfigured = !!publicKey

export function pushEnvironment() {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & {standalone?:boolean}).standalone
  return { needsHomeScreen: ios && !standalone, supported: window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window }
}

let registration: Promise<ServiceWorkerRegistration> | undefined
function prepareWorker() {
  return registration ??= navigator.serviceWorker.register('/sw.js', {scope:'/'}).then(async reg => {
    await navigator.serviceWorker.ready
    return reg
  }).catch(error => { registration=undefined; throw error })
}

export async function currentPushSubscription() {
  if(!pushEnvironment().supported || pushEnvironment().needsHomeScreen) return null
  const reg = await navigator.serviceWorker.getRegistration('/')
  return reg ? reg.pushManager.getSubscription() : null
}

export async function isPushEnabled() {
  const subscription = await currentPushSubscription()
  if(!subscription || Notification.permission !== 'granted') return false
  const {data,error}=await supabase.from('push_subscriptions').select('id').eq('endpoint',subscription.endpoint).maybeSingle()
  if(error) throw error
  return !!data
}

export function warmPushWorker() {
  // Register in advance so the permission request stays directly inside a tap.
  if(pushConfigured && pushEnvironment().supported && !pushEnvironment().needsHomeScreen) return prepareWorker()
  return Promise.resolve(undefined)
}

async function registerSubscription(subscription: PushSubscription) {
  const keys=subscription.toJSON().keys
  if(!keys?.p256dh || !keys.auth) throw new Error('알림 수신 정보를 만들지 못했어요.')
  const {error}=await supabase.rpc('register_push',{p_endpoint:subscription.endpoint,p_p256dh:keys.p256dh,p_auth:keys.auth})
  if(error) throw new Error('알림 연결에 실패했어요. 잠시 후 다시 시도해 주세요.')
}

// Rebind an existing opt-in without prompting or creating a subscription.
export async function restorePush() {
  const subscription=await currentPushSubscription()
  if(subscription && Notification.permission==='granted') await registerSubscription(subscription)
}

export async function enablePush() {
  if(!publicKey) throw new Error('알림 연결 설정이 아직 준비되지 않았어요.')
  // This call MUST happen before the first await, inside the user's click.
  const permissionRequest = Notification.requestPermission()
  const permission = await permissionRequest
  if(permission !== 'granted') throw new Error('알림 받기를 허용해야 알림을 켤 수 있어요.')
  const reg=await prepareWorker()
  let subscription=await reg.pushManager.getSubscription()
  const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-publicKey.length%4)%4)),char=>char.charCodeAt(0))
  if(!subscription) subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
  await registerSubscription(subscription)
}

export async function disablePush() {
  const subscription=await currentPushSubscription()
  if(!subscription) return
  // Remove the browser opt-in first so a partial failure cannot restore it later.
  const removed=await subscription.unsubscribe()
  if(!removed && await currentPushSubscription()) throw new Error('알림을 끄지 못했어요. 다시 시도해 주세요.')
  const {error}=await supabase.rpc('unregister_push',{p_endpoint:subscription.endpoint})
  if(error) throw error
}

export async function testPush() {
  const subscription=await currentPushSubscription()
  if(!subscription) throw new Error('먼저 알림 받기를 켜 주세요.')
  const {error}=await supabase.functions.invoke('test-push',{body:{endpoint:subscription.endpoint}})
  if(error) throw new Error('테스트 알림을 보내지 못했어요. 연결 설정을 확인하거나 1분 후 다시 시도해 주세요.')
}
