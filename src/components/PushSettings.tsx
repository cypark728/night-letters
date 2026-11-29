import { useEffect, useState } from 'react'
import { disablePush, enablePush, isPushEnabled, pushConfigured, pushEnvironment, testPush, warmPushWorker } from '../lib/push'

export function PushSettings() {
  const [enabled,setEnabled]=useState(false)
  const [loading,setLoading]=useState(()=>pushConfigured && pushEnvironment().supported && !pushEnvironment().needsHomeScreen)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const environment=pushEnvironment()
  useEffect(()=>{
    let alive=true
    if(!pushConfigured || !environment.supported || environment.needsHomeScreen)return
    void warmPushWorker().then(()=>isPushEnabled()).then(value=>{if(alive)setEnabled(value)}).catch(()=>{
      if(alive)setMessage('알림 설정을 확인하지 못했어요. 다시 시도하면 현재 기기를 등록할 수 있어요.')
    }).finally(()=>{if(alive)setLoading(false)})
    return ()=>{alive=false}
  },[environment.supported,environment.needsHomeScreen])

  async function toggle() {
    if(busy)return
    setBusy(true);setMessage('')
    try {
      if(enabled){await disablePush();setEnabled(false);setMessage('이 기기의 알림을 껐어요.')}
      else {await enablePush();setEnabled(true);setMessage('알림을 켰어요. 테스트 알림을 보내 수신을 확인해 주세요.')}
    } catch(error) {
      const denied=typeof Notification!=='undefined' && Notification.permission==='denied'
      setMessage(denied?'알림이 차단되어 있어요. 휴대폰이나 브라우저의 사이트 알림 설정에서 허용해 주세요.':error instanceof Error?error.message:'알림을 설정하지 못했어요. 잠시 후 다시 시도해 주세요.')
    } finally {setBusy(false)}
  }

  async function sendTest(){
    setBusy(true);setMessage('')
    try {await testPush();setMessage('발송 요청을 처리했어요. 잠금 화면이나 알림창에서 확인해 주세요.')}
    catch(error){setMessage(error instanceof Error?error.message:'테스트 발송에 실패했어요.')}
    finally{setBusy(false)}
  }

  return <section className="card stack push-settings" aria-labelledby="push-heading">
    <h2 id="push-heading" className="field-label">새 답장 알림</h2>
    <p className="muted small">다른 사람이 답장을 처음 올리면 알려드려요. 수정 알림은 보내지 않아요.</p>
    {!pushConfigured ? <p className="muted small">알림 기능을 준비 중이에요.</p> : environment.needsHomeScreen ? <p className="soft small">아이폰·아이패드는 Safari의 공유 메뉴 → 홈 화면에 추가 → 새 아이콘으로 실행한 뒤 알림을 켜 주세요. 처음에는 모임 코드와 이름을 다시 선택할 수 있어요.</p> : !environment.supported ? <p className="soft small">이 환경에서는 웹 알림을 지원하지 않아요. HTTPS 주소를 Chrome·Safari 등 외부 브라우저에서 열어 주세요.</p> : <>
      <button type="button" className="btn btn--ghost" disabled={loading||busy} onClick={()=>void toggle()}>{loading?'설정 확인 중…':busy?'처리 중…':enabled?'이 기기 알림 끄기':'새 답장 알림 받기'}</button>
      {enabled && <button type="button" className="link-btn" disabled={busy} onClick={()=>void sendTest()}>테스트 알림 보내기</button>}
    </>}
    {message && <p role="status" className="soft small">{message}</p>}
  </section>
}
