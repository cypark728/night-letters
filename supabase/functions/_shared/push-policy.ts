export function allowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false
    return ['fcm.googleapis.com', 'updates.push.services.mozilla.com'].includes(url.hostname)
      || url.hostname.endsWith('.push.apple.com') || url.hostname.endsWith('.notify.windows.com')
  } catch { return false }
}

export function shouldNotify(subscription: {member_id: string}, author: string): boolean {
  return subscription.member_id !== author
}

export function replyNotification(entry: {id: string; entry_date: string; letter_label: string | null}, authorName: string) {
  return {
    title: '하나님의 밤편지',
    body: `${authorName.slice(0,60)}님이 ${(entry.letter_label || '편지').slice(0,80)}에 답장을 남겼어요.`,
    url: `/share/${encodeURIComponent(entry.entry_date)}?reply=${encodeURIComponent(entry.id)}`,
    tag: `reply-${entry.id}`,
  }
}
