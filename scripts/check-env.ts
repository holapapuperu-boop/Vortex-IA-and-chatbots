// Revisa que las variables de entorno necesarias estén puestas. NUNCA imprime valores ni claves.
// Uso: npm run check:env            (lee .env.local)
//      npm run check:env -- --prod  (además exige que la URL no sea localhost)
import { existsSync } from 'node:fs'
import { PROVIDER_CATALOG as PROVIDERS } from '../src/lib/ai/catalog'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const prod = process.argv.includes('--prod')
const has = (k: string) => !!process.env[k]?.trim()

let problems = 0
const line = (ok: boolean, label: string, hint = '') => {
  if (!ok) problems++
  console.log(`${ok ? '✓' : '✗'} ${label}${ok || !hint ? '' : `  ← ${hint}`}`)
}

console.log('Variables obligatorias')
line(has('NEXT_PUBLIC_SUPABASE_URL'), 'NEXT_PUBLIC_SUPABASE_URL', 'Supabase → Settings → API → Project URL')
line(has('NEXT_PUBLIC_SUPABASE_ANON_KEY'), 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'Supabase → Settings → API → anon public')
line(has('SUPABASE_SERVICE_ROLE_KEY'), 'SUPABASE_SERVICE_ROLE_KEY', 'Supabase → Settings → API → service_role (SECRETA: nunca en el navegador ni en GitHub)')
line(has('NEXT_PUBLIC_APP_URL'), 'NEXT_PUBLIC_APP_URL', 'la dirección pública de la app (en local: http://localhost:3000)')

if (has('NEXT_PUBLIC_APP_URL')) {
  const url = process.env.NEXT_PUBLIC_APP_URL!
  const local = /localhost|127\.0\.0\.1/.test(url)
  if (prod) line(!local && url.startsWith('https://'), 'NEXT_PUBLIC_APP_URL es una dirección https pública', 'en producción no puede ser localhost ni http')
  if (url.endsWith('/')) console.log('! NEXT_PUBLIC_APP_URL termina en "/": quítala')
}

console.log('\nProveedor de IA (al menos uno)')
const withKey = PROVIDERS.filter((p) => has(p.envKey))
for (const p of PROVIDERS) console.log(`${has(p.envKey) ? '✓' : '·'} ${p.envKey}`)
line(withKey.length > 0, 'hay al menos una clave de IA', 'para empezar: GEMINI_API_KEY (https://aistudio.google.com/apikey)')

console.log('\nAvisos por correo (opcional)')
console.log(`${has('RESEND_API_KEY') ? '✓' : '·'} RESEND_API_KEY${has('RESEND_API_KEY') ? '' : '  (sin ella no se envían avisos al negocio; guía en docs/DESPLIEGUE-VERCEL.md)'}`)
if (has('RESEND_API_KEY')) {
  console.log(has('NOTIFY_FROM_EMAIL') ? '✓ NOTIFY_FROM_EMAIL' : '! NOTIFY_FROM_EMAIL vacío: modo de prueba (solo llega al dueño de la cuenta de Resend)')
}

console.log('\nWhatsApp (opcional; basta UN proveedor)')
const bay = (process.env.VORTEX_INTERNAL_SECRET?.trim().length ?? 0) >= 32 && has('BAILEYS_SERVER_URL')
const tw = has('TWILIO_ACCOUNT_SID') && has('TWILIO_AUTH_TOKEN')
const meta = has('META_WA_ACCESS_TOKEN') && has('META_WA_APP_SECRET') && has('META_WA_VERIFY_TOKEN')
console.log(`${bay ? '✓' : '·'} WhatsApp por QR / Baileys (VORTEX_INTERNAL_SECRET de 32+ caracteres + BAILEYS_SERVER_URL)`)
if (has('VORTEX_INTERNAL_SECRET') && (process.env.VORTEX_INTERNAL_SECRET?.trim().length ?? 0) < 32) console.log('! VORTEX_INTERNAL_SECRET es muy corto (mínimo 32 caracteres: openssl rand -hex 32)')
console.log(`${tw ? '✓' : '·'} Twilio (TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN)`)
console.log(`${meta ? '✓' : '·'} Meta Cloud API (META_WA_ACCESS_TOKEN + META_WA_APP_SECRET + META_WA_VERIFY_TOKEN)`)
if (!bay && !tw && !meta) console.log('  Sin proveedor configurado no se atiende WhatsApp; el resto funciona igual.')

console.log(problems === 0 ? '\nTodo listo.' : `\nFaltan ${problems} cosa(s).`)
process.exit(problems === 0 ? 0 : 1)
