import {createECDH, randomBytes} from 'node:crypto'
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const secretFile=new URL('../.env.push.local',import.meta.url)
if(existsSync(secretFile)) {
  console.log('Existing .env.push.local preserved. Do not rotate keys without re-subscribing devices.')
} else {
  const ecdh=createECDH('prime256v1'); ecdh.generateKeys()
  const publicKey=ecdh.getPublicKey().toString('base64url')
  const values={VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:ecdh.getPrivateKey().toString('base64url'),VAPID_SUBJECT:'https://night-letters.vercel.app',PUSH_WEBHOOK_SECRET:randomBytes(32).toString('hex'),SITE_ORIGIN:'https://night-letters.vercel.app'}
  writeFileSync(secretFile,Object.entries(values).map(([key,value])=>`${key}=${value}`).join('\n')+'\n',{flag:'wx'})
  console.log(`Created private configuration: ${fileURLToPath(secretFile)}`)
}
const saved=readFileSync(secretFile,'utf8').match(/^VAPID_PUBLIC_KEY=(.+)$/m)?.[1]
if(!saved) throw Error('Missing VAPID_PUBLIC_KEY in existing file')
const clientFile=new URL('../.env.local',import.meta.url)
let client=existsSync(clientFile)?readFileSync(clientFile,'utf8'):''
client=/^VITE_WEB_PUSH_PUBLIC_KEY=.*$/m.test(client)?client.replace(/^VITE_WEB_PUSH_PUBLIC_KEY=.*$/m,`VITE_WEB_PUSH_PUBLIC_KEY=${saved}`):client+`\nVITE_WEB_PUSH_PUBLIC_KEY=${saved}\n`
writeFileSync(clientFile,client)
console.log('Updated .env.local with the public key only. Secret values were not printed.')
