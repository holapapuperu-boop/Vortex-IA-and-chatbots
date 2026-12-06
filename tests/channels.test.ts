import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { describe, it } from 'node:test'
import { normalizePhone } from '../src/lib/channels/address'
import { formatForWhatsApp } from '../src/lib/channels/format'
import { metaAdapter } from '../src/lib/channels/meta'
import { getAdapter, listAdapters } from '../src/lib/channels/registry'
import { twilioAdapter, twilioSignature } from '../src/lib/channels/twilio'
import type { ChannelAdapter, InboundMessage, WebhookRequest } from '../src/lib/channels/types'
import { receiveWebhook } from '../src/lib/channels/webhook'

const TOKEN = 'token-secreto-de-prueba'
const URL_ = 'https://vortex.example.com/api/channels/twilio/webhook'
const ENV = { TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: TOKEN }

const form = (o: Record<string, string>) => new URLSearchParams(o).toString()
function twilioReq(fields: Record<string, string>, opts: { sign?: boolean; url?: string } = {}): WebhookRequest {
  const rawBody = form(fields)
  const url = opts.url ?? URL_
  const headers: Record<string, string> = {}
  if (opts.sign !== false) headers['x-twilio-signature'] = twilioSignature(TOKEN, url, new URLSearchParams(rawBody))
  return { method: 'POST', url, headers, rawBody, query: {} }
}
const WA = { MessageSid: 'SM' + 'a'.repeat(32), From: 'whatsapp:+50377770000', To: 'whatsapp:+14155238886', Body: 'Hola, ¿cuánto cuesta una consulta?', ProfileName: 'María', NumMedia: '0' }

describe('teléfonos', () => {
  it('normaliza los formatos de cada proveedor', () => {
    assert.equal(normalizePhone('whatsapp:+503 7777-0000'), '+50377770000')
    assert.equal(normalizePhone('50377770000'), '+50377770000')
    assert.equal(normalizePhone('+50377770000'), '+50377770000')
  })
  it('rechaza lo que no es un número', () => {
    for (const bad of [null, undefined, '', 'hola', '123', '+' + '9'.repeat(16)]) assert.equal(normalizePhone(bad as never), null)
  })
})

describe('Twilio · firma', () => {
  it('coincide con la firma que calcula el SDK oficial de Twilio (v5), con acentos, & y query string', () => {
    // Valor generado con twilio.getExpectedTwilioSignature('tok-123', url, params)
    const params = new URLSearchParams({ MessageSid: 'SMaaaa', From: 'whatsapp:+50377770000', To: 'whatsapp:+14155238886', Body: 'Hola, ¿cuánto cuesta? & más=1', ProfileName: 'María', NumMedia: '0', WaId: '50377770000' })
    assert.equal(twilioSignature('tok-123', 'https://vortex.example.com/api/channels/twilio/webhook?x=1', params), 'W+hYitenuJ7LrzC04v95uiDFv14=')
  })
  it('acepta una firma válida y rechaza alteraciones, otra URL, otro token o ausencia de firma', () => {
    assert.equal(twilioAdapter.verifySignature(twilioReq(WA), ENV), true)
    const ok = twilioReq(WA)
    assert.equal(twilioAdapter.verifySignature({ ...ok, rawBody: ok.rawBody + '&Extra=1' }, ENV), false, 'cuerpo alterado')
    assert.equal(twilioAdapter.verifySignature({ ...ok, rawBody: ok.rawBody.replace('Hola', 'Adios') }, ENV), false)
    assert.equal(twilioAdapter.verifySignature({ ...ok, url: URL_ + '?x=1' }, ENV), false, 'otra URL')
    assert.equal(twilioAdapter.verifySignature(ok, { ...ENV, TWILIO_AUTH_TOKEN: 'otro' }), false)
    assert.equal(twilioAdapter.verifySignature(twilioReq(WA, { sign: false }), ENV), false)
    assert.equal(twilioAdapter.verifySignature({ ...ok, headers: { 'x-twilio-signature': 'x' } }, ENV), false)
    assert.equal(twilioAdapter.verifySignature(ok, {}), false, 'sin token configurado nunca valida')
  })
})

describe('Twilio · lectura del mensaje', () => {
  it('normaliza un mensaje de WhatsApp', () => {
    const [m] = twilioAdapter.parse(twilioReq(WA))
    assert.deepEqual(m, { provider: 'twilio', externalId: WA.MessageSid, routeKey: '+14155238886', from: '+50377770000', text: WA.Body, profileName: 'María' })
  })
  it('ignora SMS y peticiones incompletas', () => {
    assert.deepEqual(twilioAdapter.parse(twilioReq({ ...WA, From: '+50377770000', To: '+14155238886' })), [])
    assert.deepEqual(twilioAdapter.parse(twilioReq({ From: WA.From, To: WA.To })), [])
  })
  it('un mensaje solo con foto llega con texto vacío', () => {
    const [m] = twilioAdapter.parse(twilioReq({ ...WA, Body: '', NumMedia: '1', MediaUrl0: 'https://api.twilio.com/x' }))
    assert.equal(m.text, '')
  })
  it('responde TwiML vacío', () => {
    const a = twilioAdapter.ack()
    assert.equal(a.status, 200)
    assert.match(a.contentType, /xml/)
    assert.match(a.body, /<Response><\/Response>/)
  })
})

describe('Twilio · envío', () => {
  const call = async (res: { status: number; json: unknown }) => {
    let seen: { url: string; init: RequestInit } | undefined
    const fakeFetch = (async (url: string, init: RequestInit) => { seen = { url, init }; return { ok: res.status < 300, status: res.status, json: async () => res.json } }) as unknown as typeof fetch
    const r = await twilioAdapter.send({ routeKey: '+14155238886', to: '+50377770000', text: 'Hola' }, ENV, fakeFetch)
    return { r, seen: seen! }
  }
  it('arma la petición REST correcta', async () => {
    const { r, seen } = await call({ status: 201, json: { sid: 'SMabc' } })
    assert.deepEqual(r, { ok: true, externalId: 'SMabc' })
    assert.equal(seen.url, 'https://api.twilio.com/2010-04-01/Accounts/ACtest/Messages.json')
    assert.equal(new URLSearchParams(seen.init.body as string).get('From'), 'whatsapp:+14155238886')
    assert.equal(new URLSearchParams(seen.init.body as string).get('To'), 'whatsapp:+50377770000')
    assert.equal(new URLSearchParams(seen.init.body as string).get('Body'), 'Hola')
    assert.equal((seen.init.headers as Record<string, string>).Authorization, `Basic ${Buffer.from(`ACtest:${TOKEN}`).toString('base64')}`)
  })
  it('explica el error de la ventana de 24 h sin exponer claves', async () => {
    const { r } = await call({ status: 400, json: { code: 63016, message: 'Outside the allowed window' } })
    assert.equal(r.ok, false)
    assert.match(r.error!, /24 horas/)
    assert.ok(!r.error!.includes(TOKEN))
  })
  it('sin claves no intenta enviar', async () => {
    const r = await twilioAdapter.send({ routeKey: '+14155238886', to: '+50377770000', text: 'x' }, {}, (() => { throw new Error('no debe llamar') }) as never)
    assert.equal(r.ok, false)
  })
})

describe('Meta Cloud API · mismo contrato, otro proveedor', () => {
  const ENV_M = { META_WA_ACCESS_TOKEN: 'tok', META_WA_APP_SECRET: 'sec', META_WA_VERIFY_TOKEN: 'verif' }
  const payload = (messages: unknown[]) => JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '1055550000' }, contacts: [{ wa_id: '50377770000', profile: { name: 'María' } }], messages } }] }] })
  const req = (rawBody: string, sig?: string): WebhookRequest => ({ method: 'POST', url: 'https://x/api/channels/meta/webhook', headers: sig ? { 'x-hub-signature-256': sig } : {}, rawBody, query: {} })
  const sign = (b: string) => `sha256=${createHmac('sha256', 'sec').update(b).digest('hex')}`

  it('verifica la firma y rechaza la inválida', () => {
    const b = payload([])
    assert.equal(metaAdapter.verifySignature(req(b, sign(b)), ENV_M), true)
    assert.equal(metaAdapter.verifySignature(req(b, sign(b + ' ')), ENV_M), false)
    assert.equal(metaAdapter.verifySignature(req(b), ENV_M), false)
  })
  it('normaliza el mismo mensaje que Twilio', () => {
    const [m] = metaAdapter.parse(req(payload([{ id: 'wamid.1', from: '50377770000', type: 'text', text: { body: 'Hola' } }])))
    assert.deepEqual(m, { provider: 'meta', externalId: 'wamid.1', routeKey: '1055550000', from: '+50377770000', text: 'Hola', profileName: 'María' })
  })
  it('mensajes no-texto llegan vacíos y los avisos de estado se ignoran', () => {
    const [m] = metaAdapter.parse(req(payload([{ id: 'wamid.2', from: '50377770000', type: 'image' }])))
    assert.equal(m.text, '')
    assert.deepEqual(metaAdapter.parse(req(JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: 'x' }] } }] }] }))), [])
    assert.deepEqual(metaAdapter.parse(req('no es json')), [])
  })
  it('responde el handshake de verificación solo con el token correcto', () => {
    const g = (q: Record<string, string>): WebhookRequest => ({ method: 'GET', url: 'u', headers: {}, rawBody: '', query: q })
    assert.deepEqual(metaAdapter.handshake!(g({ 'hub.mode': 'subscribe', 'hub.verify_token': 'verif', 'hub.challenge': '42' }), ENV_M), { status: 200, body: '42' })
    assert.equal(metaAdapter.handshake!(g({ 'hub.mode': 'subscribe', 'hub.verify_token': 'mal', 'hub.challenge': '42' }), ENV_M)!.status, 403)
  })
  it('envía por la API de Graph', async () => {
    let seen: { url: string; body: string } | undefined
    const f = (async (url: string, init: RequestInit) => { seen = { url, body: init.body as string }; return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.out' }] }) } }) as unknown as typeof fetch
    const r = await metaAdapter.send({ routeKey: '1055550000', to: '+50377770000', text: 'Hola' }, ENV_M, f)
    assert.deepEqual(r, { ok: true, externalId: 'wamid.out' })
    assert.match(seen!.url, /graph\.facebook\.com\/v[\d.]+\/1055550000\/messages$/)
    assert.equal(JSON.parse(seen!.body).to, '50377770000')
  })
})

describe('registro de proveedores', () => {
  it('todos los adaptadores cumplen el mismo contrato', () => {
    for (const a of listAdapters()) {
      for (const k of ['id', 'label', 'requiredEnv', 'routeKeyHelp', 'isConfigured', 'verifySignature', 'parse', 'ack', 'send'] as const) assert.ok(a[k] !== undefined, `${a.id} falta ${k}`)
      assert.ok(a.requiredEnv.length > 0)
      assert.equal(getAdapter(a.id), a)
    }
  })
  it('un proveedor inexistente (o un nombre peligroso) no se resuelve', () => {
    for (const bad of ['nope', '__proto__', 'constructor', 'toString', '']) assert.equal(getAdapter(bad), null)
  })
})

describe('webhook · recepción', () => {
  const run = (adapter: ChannelAdapter, env: Record<string, string>, req: WebhookRequest, urls = [URL_]) => {
    const got: InboundMessage[][] = []
    const res = receiveWebhook({ adapter, env, req, urls, schedule: (m) => got.push(m) })
    return { res, got }
  }
  it('firma válida: responde al instante y programa el mensaje', () => {
    const { res, got } = run(twilioAdapter, ENV, twilioReq(WA))
    assert.equal(res.status, 200)
    assert.equal(got.length, 1)
    assert.equal(got[0][0].text, WA.Body)
  })
  it('firma inválida o ausente: 403 y NO se programa nada', () => {
    for (const r of [twilioReq(WA, { sign: false }), { ...twilioReq(WA), headers: { 'x-twilio-signature': 'falsa' } }]) {
      const { res, got } = run(twilioAdapter, ENV, r)
      assert.equal(res.status, 403)
      assert.equal(got.length, 0)
    }
  })
  it('valida con cualquiera de las URLs candidatas (proxy/variantes) pero no con una ajena', () => {
    const signedForOther = twilioReq(WA, { url: 'https://otro.com/x' })
    assert.equal(run(twilioAdapter, ENV, signedForOther, [URL_]).res.status, 403)
    assert.equal(run(twilioAdapter, ENV, signedForOther, [URL_, 'https://otro.com/x']).res.status, 200)
  })
  it('sin configurar el proveedor: 503, nunca procesa', () => {
    const { res, got } = run(twilioAdapter, {}, twilioReq(WA))
    assert.equal(res.status, 503)
    assert.equal(got.length, 0)
  })
  it('cuerpo enorme: 413; método raro: 405', () => {
    assert.equal(run(twilioAdapter, ENV, { ...twilioReq(WA), rawBody: 'x'.repeat(70_000) }).res.status, 413)
    assert.equal(run(twilioAdapter, ENV, { ...twilioReq(WA), method: 'DELETE' }).res.status, 405)
    assert.equal(run(twilioAdapter, ENV, { ...twilioReq(WA), method: 'GET' }).res.status, 405, 'Twilio no usa handshake')
  })
  it('petición válida sin mensajes (estado de entrega): responde bien y no programa', () => {
    const { res, got } = run(twilioAdapter, ENV, twilioReq({ MessageSid: 'SMx', MessageStatus: 'delivered' }))
    assert.equal(res.status, 200)
    assert.equal(got.length, 0)
  })
})

describe('formato para WhatsApp', () => {
  it('convierte Markdown web a lo que WhatsApp entiende', () => {
    assert.equal(formatForWhatsApp('## Precios\n**Consulta:** $25\n- Lentes\n- Armazón\n[Ver](https://x.com/a)'), 'Precios\n*Consulta:* $25\n• Lentes\n• Armazón\nVer (https://x.com/a)')
  })
  it('corta respuestas largas en un final de frase y respeta el tope', () => {
    const long = 'Esta es una frase completa. '.repeat(200)
    const out = formatForWhatsApp(long, 300)
    assert.ok(out.length <= 300)
    assert.ok(out.endsWith('.…') || out.endsWith('…'))
  })
  it('no toca textos cortos', () => assert.equal(formatForWhatsApp('Hola, ¿en qué te ayudo?'), 'Hola, ¿en qué te ayudo?'))
})
