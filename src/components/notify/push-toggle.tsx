'use client'

import { useEffect, useState } from 'react'
import { Bell, BellOff, BellRing } from 'lucide-react'

type State = 'checking' | 'unsupported' | 'unconfigured' | 'blocked' | 'off' | 'on'

// La llave pública viaja en base64url; el navegador la pide como bytes.
function toBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/**
 * Activa o desactiva los avisos push en ESTE dispositivo. `publicKey` (llave VAPID pública) la entrega el servidor; sin ella
 * el botón explica que falta configurar. `organizationId` solo lo usa un administrador (para probar con un negocio).
 */
export function PushToggle({ publicKey, organizationId }: { publicKey: string | null; organizationId?: string }) {
  const [state, setState] = useState<State>('checking')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return alive && setState('unsupported')
      if (!publicKey) return alive && setState('unconfigured')
      if (Notification.permission === 'denied') return alive && setState('blocked')
      try {
        const reg = await navigator.serviceWorker.getRegistration('/sw.js')
        const sub = await reg?.pushManager.getSubscription()
        if (alive) setState(sub && Notification.permission === 'granted' ? 'on' : 'off')
      } catch { if (alive) setState('off') }
    })()
    return () => { alive = false }
  }, [publicKey])

  async function enable() {
    setBusy(true); setMsg(null)
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') { setState(perm === 'denied' ? 'blocked' : 'off'); return }
      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey!) }))
      const json = sub.toJSON()
      const res = await fetch('/api/push/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organization_id: organizationId, endpoint: json.endpoint, keys: json.keys }),
      })
      if (!res.ok) { await sub.unsubscribe().catch(() => undefined); setMsg((await res.json().catch(() => ({}))).error ?? 'No se pudo activar.'); return }
      setState('on')
      setMsg('Listo. Te avisaremos en este dispositivo.')
    } catch (err) {
      setMsg(err instanceof Error && /push service|registration failed/i.test(err.message)
        ? 'Tu navegador no pudo registrarse para recibir avisos. En Brave activa "Usar servicios de Google para mensajes push" en brave://settings/privacy.'
        : 'No se pudo activar las notificaciones en este dispositivo.')
    } finally { setBusy(false) }
  }

  async function disable() {
    setBusy(true); setMsg(null)
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await fetch('/api/push/subscribe', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organization_id: organizationId, endpoint: sub.endpoint }) }).catch(() => undefined)
        await sub.unsubscribe()
      }
      setState('off')
    } finally { setBusy(false) }
  }

  async function test() {
    setBusy(true); setMsg(null)
    try {
      const res = await fetch('/api/push/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organization_id: organizationId }) })
      setMsg(res.ok ? 'Enviada. Debería llegarte en unos segundos.' : (await res.json().catch(() => ({}))).error ?? 'No se pudo enviar la prueba.')
    } finally { setBusy(false) }
  }

  if (state === 'checking') return null
  const btn = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs hover:bg-[hsl(var(--surface-raised))] disabled:opacity-50'
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        {state === 'on' && (<>
          <button onClick={test} disabled={busy} className={btn}><BellRing className="w-3.5 h-3.5" /> Probar</button>
          <button onClick={disable} disabled={busy} className={btn} title="Dejar de recibir avisos en este dispositivo"><Bell className="w-3.5 h-3.5 text-green-400" /> Avisos activados</button>
        </>)}
        {state === 'off' && <button onClick={enable} disabled={busy} className={btn}><BellOff className="w-3.5 h-3.5" /> Activar avisos en este dispositivo</button>}
        {state === 'blocked' && <span className="text-xs text-yellow-400">Las notificaciones están bloqueadas en este navegador. Permítelas desde el candado de la barra de direcciones.</span>}
        {state === 'unsupported' && <span className="text-xs text-[hsl(var(--muted))]">Este navegador no admite notificaciones push.</span>}
        {state === 'unconfigured' && <span className="text-xs text-[hsl(var(--muted))]">Avisos push sin configurar (faltan las llaves VAPID).</span>}
      </div>
      {msg && <p className="text-xs text-[hsl(var(--muted))] max-w-xs text-right">{msg}</p>}
    </div>
  )
}
