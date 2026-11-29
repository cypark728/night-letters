// Notification-only worker: no fetch handler, polling or offline photo cache.
self.addEventListener('push', event => {
  let payload = {}
  try { payload = event.data?.json() ?? {} } catch { /* Show a generic notification. */ }
  let url = '/'
  try {
    const candidate = new URL(payload.url || '/', self.location.origin)
    if (candidate.origin === self.location.origin) url = candidate.pathname + candidate.search
  } catch { /* Never navigate to an external or invalid destination. */ }
  event.waitUntil(self.registration.showNotification(payload.title || '하나님의 밤편지', {
    body: payload.body || '새 답장이 도착했어요.', icon:'/icon-192.png',
    tag: payload.tag || 'night-letters', data:{url},
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async()=>{
    const url = new URL(event.notification.data?.url || '/', self.location.origin)
    if(url.origin!==self.location.origin)return
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
    const existing=windows.find(client=>new URL(client.url).origin===self.location.origin)
    if(existing){
      // A navigation also loads the new reply instead of an old in-memory list.
      const navigated=await existing.navigate(url.href)
      if(navigated)return navigated.focus()
    }
    return self.clients.openWindow(url.href)
  })())
})
