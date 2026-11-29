# 새 답장 웹 푸시 설정

## 적용한 동작

- 홈의 **이 기기 알림 받기**를 누르고 허용한 기기에만 전송합니다.
- 답장 최초 등록 시 작성자를 제외한 다른 멤버에게 알립니다. 수정·삭제에는 알리지 않습니다.
- 알림에는 이름과 편지 제목을 표시하며 본문이나 사진은 넣지 않습니다.
- 누르면 해당 사람의 답장으로 이동합니다. 로그인 만료 시 기존 모임 코드와 이름 선택을 먼저 거칩니다.
- 로그아웃해도 구독을 유지하며, 다시 들어오면 현재 선택한 이름으로 연결합니다. **이 기기 알림 끄기**를 눌렀을 때 구독을 해제합니다.
- 저장과 발송을 분리하여 알림 실패가 답장 저장을 막지 않습니다. 목록 자동 새로고침은 없습니다.
- 별도 유료 알림 서비스 없이 Supabase 무료 할당량 내에서 운영하는 구성입니다. 플랫폼의 요금 정책이나 한도 변경은 별개입니다.

**GitHub push 외에 아래 서버 설정이 최초 한 번 필요합니다.** 실제 설정과 휴대폰 수신 검증은 아직 진행하지 않았습니다.

## 1. 기존 DB에 알림 테이블 추가

Supabase → SQL Editor → 새 쿼리에서 `supabase/migrations/20261129_web_push.sql` 전체를 실행합니다.

이어서 `supabase/migrations/20261129100000_persist_push_on_logout.sql` 전체를 실행합니다. 첫 SQL을 이미 적용한 경우에는 이 추가 SQL만 실행하면 됩니다. 재로그인 시 브라우저가 가진 구독 키를 확인한 뒤 현재 세션과 이름으로 연결하며 기존 구독은 유지합니다. **추가 SQL을 먼저 적용하고 프런트를 배포하세요.** 이 변경으로 서버 함수를 다시 배포하거나 웹훅·VAPID 키를 바꿀 필요는 없습니다.

기존 답장·모임 코드·멤버는 유지됩니다. `schema.sql`을 다시 실행할 필요가 없습니다. 기기 구독용 `push_subscriptions`, 발송 기록용 `push_jobs`가 추가되며 이전 답장에는 알림을 소급 생성하지 않습니다.

## 2. 키와 서버 함수 배포

프로젝트 루트 PowerShell에서 실행합니다. 키 생성은 이미 실행해 두었으며, 재실행 시 기존 키를 유지합니다.

```powershell
node scripts/generate-push-keys.mjs
```

- `.env.push.local`: 서버용 비밀키와 웹훅 비밀값. Git에서 제외됩니다. 채팅이나 저장소에 올리지 마세요.
- `.env.local`: 공개 가능한 `VITE_WEB_PUSH_PUBLIC_KEY`가 추가됩니다. 기존 Supabase 설정은 유지됩니다.

Supabase 로그인이 가능한 PC에서 다음 명령을 실행합니다. CLI 미설치 시 `npx`가 설치 확인을 요청할 수 있습니다.

```powershell
npx supabase login
npx supabase secrets set --env-file .env.push.local --project-ref ktxzfcwwlcclcdilkrxk
npx supabase functions deploy send-reply-push --no-verify-jwt --project-ref ktxzfcwwlcclcdilkrxk
npx supabase functions deploy test-push --no-verify-jwt --project-ref ktxzfcwwlcclcdilkrxk
```

`--no-verify-jwt` 대신 함수가 직접 인증합니다. 자동 발송은 웹훅 비밀 헤더를, 테스트는 로그인 토큰과 본인 기기 소유권을 검사합니다. 클라이언트가 다른 사람에게 임의 알림을 보내는 API는 없습니다.

`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`는 서버 함수에 기본 제공됩니다. service role 키를 프런트 환경변수에 넣지 마세요.

## 3. Database Webhook 연결

Supabase → Integrations → Database Webhooks를 열고 필요하면 활성화한 뒤 새 Webhook을 만듭니다.

| 항목 | 값 |
| --- | --- |
| 이름 | `new-reply-push` |
| Schema / Table | `public` / **`push_jobs`** |
| Events | **INSERT만** |
| Type / Method | HTTP Request / POST |
| URL | `https://ktxzfcwwlcclcdilkrxk.supabase.co/functions/v1/send-reply-push` |
| Header `Content-Type` | `application/json` |
| Header `x-push-secret` | `.env.push.local`의 `PUSH_WEBHOOK_SECRET` 실제 값 |

본문은 Supabase가 생성하는 기본 이벤트 JSON을 사용합니다. `entries`에 직접 연결하지 마세요. 답장 등록 → 발송 작업 생성 → Webhook 순서입니다. 헤더에는 변수명이 아닌 실제 값을 따옴표 없이 붙여 넣습니다.

## 4. Vercel 환경변수와 배포

Vercel 프로젝트 → Settings → Environment Variables에 아래 하나를 Production 환경으로 추가하고 새 코드를 배포합니다. 이미 배포했으면 Redeploy합니다.

| 이름 | 값 |
| --- | --- |
| `VITE_WEB_PUSH_PUBLIC_KEY` | `.env.local`의 같은 이름 값 (`VAPID_PUBLIC_KEY`와 같은 공개키) |

`VAPID_PRIVATE_KEY`, `PUSH_WEBHOOK_SECRET`는 Vercel에 넣지 않습니다. 키를 바꾸면 기존 기기의 구독을 끄고 다시 켜야 할 수 있으므로 `.env.push.local`을 보관하세요.

## 5. 멤버가 하는 일

**안드로이드**: 카카오톡 내부 브라우저 대신 Chrome 등 지원 브라우저에서 사이트 접속 → 모임에 들어오기 → 홈의 **이 기기 알림 받기** → 허용. 홈 화면 추가는 선택입니다.

**아이폰·아이패드**: iOS/iPadOS 16.4 이상에서 Safari로 접속 → 공유 → **홈 화면에 추가** → 추가된 아이콘으로 실행 → **이 기기 알림 받기** → 허용. 환경에 따라 모임 코드와 이름을 다시 선택해야 할 수 있습니다.

기기마다 한 번씩 설정합니다. 이미 알림을 차단했으면 휴대폰·브라우저 설정에서 허용해야 합니다. 인터넷 연결, 집중 모드, OS 설정에 따라 도착 시점이나 소리가 달라질 수 있습니다. 모든 상황에서 즉시 도착을 보장하지는 않습니다.

## 6. 실제 기기 두 대로 확인

1. A는 본인 이름, B는 다른 멤버 이름으로 각각 접속해 알림을 켭니다.
2. **테스트 알림 보내기**로 설정을 확인합니다. 기기당 1분에 한 번입니다.
3. B를 잠금 화면으로 두고 A에서 답장이 아직 없는 편지에 새 답장을 올립니다. 텍스트·사진 모두 가능합니다.
4. B에 알림이 도착하고, 누르면 A의 답장으로 들어가는지 확인합니다. A에게는 등록 알림이 오지 않아야 합니다.
5. 같은 답장 수정에는 알림이 다시 오지 않는지 확인합니다.
6. B를 로그아웃한 상태에서도 A의 새 답장 알림이 도착하는지 확인합니다.
7. B가 다른 이름으로 재접속한 뒤 테스트 알림을 보낼 수 있고, 새로 선택한 이름이 작성자일 때 자신의 기기에 등록 알림이 오지 않는지 확인합니다.
8. B에서 **이 기기 알림 끄기**를 누른 뒤 새 알림이 오지 않는지, 다시 로그인해도 자동으로 켜지지 않는지 확인합니다. 이미 전송 중인 알림은 도착할 수 있습니다.

로컬 화면은 `npm run dev`로 확인합니다. 휴대폰의 `http://PC주소:5173`은 HTTPS가 아니므로 실제 알림 테스트는 배포 주소를 권장합니다. 테스트 함수의 CORS는 `SITE_ORIGIN` 운영 주소만 허용합니다. 로컬 발송 테스트가 필요하면 별도 개발 Supabase 프로젝트에서 해당 값을 로컬 주소로 지정하세요.

## 문제 확인

- **기능을 준비 중**: Vercel 공개키 또는 Redeploy가 빠졌습니다.
- **등록 실패**: SQL 적용 여부와 모임 로그인을 확인합니다.
- **테스트만 도착**: Webhook 테이블·INSERT 이벤트·비밀 헤더를 확인합니다.
- **테스트도 안 옴**: 함수 배포·Secrets·기기 권한·홈 화면 실행 여부를 확인합니다. Supabase → Edge Functions → Logs도 확인할 수 있습니다.
- **저장됐는데 알림 안 옴**: 답장을 다시 올리지 말고 `push_jobs.status`, `last_error`, 함수 로그를 확인합니다.

실패 작업은 `pending`으로 남깁니다. 현재 정기 재시도 스케줄러는 설정하지 않으므로 일시적 서버 장애 시 알림이 누락될 수 있습니다. 발송 성공 기기는 기록하여 같은 작업을 다시 실행했을 때 가능한 한 중복을 피하지만, 정확히 한 번 전송을 보장하지는 않습니다.

장애 해결 후 특정 작업을 재시도하려면 SQL Editor에서 `push_jobs.id`를 확인하고 아래를 관리자만 실행할 수 있습니다. 작업 UUID와 비밀값을 교체하세요. 24시간이 지난 작업은 발송하지 않습니다. 비밀값이 포함된 쿼리는 공유하지 마세요.

```sql
select net.http_post(
  url := 'https://ktxzfcwwlcclcdilkrxk.supabase.co/functions/v1/send-reply-push',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'x-push-secret', 'PUSH_WEBHOOK_SECRET의 실제 값'
  ),
  body := jsonb_build_object(
    'type', 'INSERT', 'schema', 'public', 'table', 'push_jobs',
    'record', jsonb_build_object('id', '재시도할 작업 UUID')
  )
);
```

## 개발 검증

```powershell
node --experimental-strip-types --test tests/*.test.mjs
npm run build
npm run lint
deno check --config supabase/functions/deno.json supabase/functions/send-reply-push/index.ts supabase/functions/test-push/index.ts
```

자동 검증은 정책·발송 데이터·서비스 워커 동작과 타입 검사를 확인합니다. SQL 실제 적용, 클라우드 배포, 잠금 화면 수신 여부는 설정 후 실제 기기로 확인해야 합니다.
