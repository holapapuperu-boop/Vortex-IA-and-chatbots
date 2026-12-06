// Flujo completo de un mensaje de WhatsApp con almacén en memoria: aislamiento entre negocios, sin duplicados,
// conversación reutilizada, pausa por persona, cuota, errores y transferencia con el número del cliente.
import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import type { GenerateOutput } from '../src/lib/ai/engine'
import { AIError } from '../src/lib/ai/types'
import type { ChatDeps, PublicAssistant, PublicOrg } from '../src/lib/chat/core'
import { MAX_USER_MESSAGES_PER_CONVERSATION } from '../src/lib/chat/schema'
import { CONVERSATION_WINDOW_MS, handleInbound, MEDIA_REPLY, type ChannelDeps } from '../src/lib/channels/core'
import type { InboundMessage, SendInput, SendResult } from '../src/lib/channels/types'
import type { NotifyEvent, UnattendedEvent } from '../src/lib/notify/event'
import { afterHoursText, NOTIFY_MIN_INTERVAL_MS } from '../src/lib/channels/after-hours'

const org = (id: string, name: string, status = 'active'): PublicOrg => ({ id, name, description: null, business_type: null, phone: '+503 2222-0000', address: null, status })
const ast = (id: string): PublicAssistant => ({ id, name: id, provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4, welcome_message: null, quick_replies: [] })

interface Conv { id: string; orgId: string; assistantId: string; contact: string; channel: string; status: string; bot_paused: boolean; updated: number; reason?: string; unattended?: string; autoreplied?: boolean; notifiedAt?: number }
interface Msg { conversationId: string; orgId: string; sender: string; content: string; externalId?: string; metadata?: Record<string, unknown> }

function world(startAt = 1_700_000_000_000) {
  let clock = startAt
  let seq = 0
  const convs: Conv[] = []
  const msgs: Msg[] = []
  const leads: { orgId: string; conversationId: string; name: string; phone: string | null }[] = []
  const sent: { provider: string; input: SendInput }[] = []
  const notices: NotifyEvent[] = []
  const unattended: UnattendedEvent[] = []
  const usage: string[] = []
  const activity: Record<string, string | null> = {}
  let generated = 0
  const state = { quotaAllowed: true, autoReplyEnabled: true, claimThrows: false, sendResult: { ok: true, externalId: 'SMout' } as SendResult, generate: (): GenerateOutput => ({ text: 'Claro, **la consulta** cuesta $25.', handoff: false, handoffReason: null, inputTokens: 10, outputTokens: 5, provider: 'gemini', model: 'm' }) as GenerateOutput | never }

  const orgs: Record<string, PublicOrg> = { a: org('a', 'Óptica A'), b: org('b', 'Salón B'), s: org('s', 'Suspendida', 'suspended') }
  const conns: Record<string, { id: string; organization_id: string; assistant_id: string | null; status: string }> = {
    'twilio:+14155238886': { id: 'c-a', organization_id: 'a', assistant_id: null, status: 'active' },
    'twilio:+50370001111': { id: 'c-b', organization_id: 'b', assistant_id: 'ast-b', status: 'active' },
    'twilio:+50370002222': { id: 'c-s', organization_id: 's', assistant_id: null, status: 'active' },
    'twilio:+50370003333': { id: 'c-p', organization_id: 'a', assistant_id: null, status: 'paused' },
    'motor_futuro:linea-1': { id: 'c-f', organization_id: 'a', assistant_id: null, status: 'active' },
  }
  const assistants: Record<string, PublicAssistant> = { a: ast('ast-a'), b: ast('ast-b'), s: ast('ast-s') }

  const deps: ChannelDeps = {
    now: () => clock,
    send: async (provider, input) => { sent.push({ provider, input }); return state.sendResult },
    notifyUnattended: (e) => { unattended.push(e) },
    chat: {
      quota: async () => ({ allowed: state.quotaAllowed }),
      generate: async () => { generated++; return state.generate() },
      recordUsage: async (p) => { usage.push(p.organizationId) },
      describeError: (err, audience) => (audience === 'client' ? 'El asistente no pudo responder ahora.' : String(err)),
      notify: (e) => { notices.push(e) },
      store: {
        findOrg: async () => null,
        findPublicAssistant: async () => null,
        findConversation: async () => null,
        createConversation: async () => null,
        countUserMessages: async (cid, o) => msgs.filter((m) => m.conversationId === cid && m.orgId === o && m.sender === 'user').length,
        insertMessage: async (p) => { msgs.push({ conversationId: p.conversationId, orgId: p.orgId, sender: p.sender, content: p.content, metadata: p.metadata }); return true },
        recentMessages: async (cid, o, limit) => msgs.filter((m) => m.conversationId === cid && m.orgId === o).slice(-limit).map((m) => ({ sender_type: m.sender, content: m.content })),
        activeKnowledge: async () => [],
        markPending: async (cid, o, reason) => { const c = convs.find((x) => x.id === cid && x.orgId === o); if (c) { c.status = 'pending'; c.reason = reason } },
        saveLead: async (p) => { leads.push({ orgId: p.orgId, conversationId: p.conversationId, name: p.name, phone: p.phone }); return true },
      },
    } satisfies ChatDeps,
    channels: {
      findConnection: async (provider, key) => conns[`${provider}:${key}`] ?? null,
      findOrg: async (id) => orgs[id] ?? null,
      findAssistant: async (o, a) => { const x = assistants[o]; return x && (!a || x.id === a) ? x : null },
      hasInbound: async (o, ext) => msgs.some((m) => m.orgId === o && m.externalId === ext),
      findTurnState: async (o, ext) => {
        const i = msgs.findIndex((m) => m.orgId === o && m.externalId === ext && m.sender === 'user')
        if (i < 0) return null
        const reply = msgs.slice(i + 1).find((m) => m.conversationId === msgs[i].conversationId && m.sender === 'assistant')
        return { conversationId: msgs[i].conversationId, reply: reply?.content ?? null }
      },
      findRecentConversation: async (o, channel, contact, since) =>
        convs.filter((c) => c.orgId === o && c.channel === channel && c.contact === contact && c.status !== 'closed' && c.updated >= Date.parse(since)).sort((x, y) => y.updated - x.updated)[0] ?? null,
      createConversation: async (p) => { const id = `conv-${++seq}`; convs.push({ id, orgId: p.orgId, assistantId: p.assistantId, contact: p.contact, channel: p.channel, status: 'open', bot_paused: false, updated: clock }); return id },
      insertInbound: async (p) => {
        if (msgs.some((m) => m.orgId === p.orgId && m.externalId === p.externalId)) return 'duplicate'
        msgs.push({ conversationId: p.conversationId, orgId: p.orgId, sender: 'user', content: p.content, externalId: p.externalId })
        const c = convs.find((x) => x.id === p.conversationId); if (c) c.updated = clock
        return 'saved'
      },
      countUserMessages: async (cid, o) => msgs.filter((m) => m.conversationId === cid && m.orgId === o && m.sender === 'user').length,
      claimUnattended: async ({ conversationId, reason, autoReply }) => {
        if (state.claimThrows) throw new Error('falló la base')
        const c = convs.find((x) => x.id === conversationId)!
        c.status = 'pending'; c.unattended = reason
        let autoReplyText: string | null = null
        if (autoReply && state.autoReplyEnabled && !c.autoreplied) { c.autoreplied = true; autoReplyText = afterHoursText(null) }
        let notify = false
        if (c.notifiedAt === undefined || clock - c.notifiedAt >= NOTIFY_MIN_INTERVAL_MS) { c.notifiedAt = clock; notify = true }
        return { autoReplyText, notify }
      },
      recordActivity: async (id, p) => { activity[id] = p.error },
      insertOutbound: async (p) => { msgs.push({ conversationId: p.conversationId, orgId: p.orgId, sender: 'assistant', content: p.content, externalId: p.externalId, metadata: p.metadata }) },
    },
  }
  return { deps, generations: () => generated, convs, msgs, leads, sent, notices, unattended, usage, activity, state, advance: (ms: number) => { clock += ms } }
}

let n = 0
const inbound = (o: Partial<InboundMessage> = {}): InboundMessage => ({ provider: 'twilio', externalId: `SM${++n}`, routeKey: '+14155238886', from: '+50377770000', text: 'Hola, ¿cuánto cuesta una consulta?', profileName: 'María', ...o })

describe('WhatsApp · flujo de un mensaje', () => {
  let w: ReturnType<typeof world>
  beforeEach(() => { w = world() })

  it('contesta, guarda todo, registra el consumo y entrega con formato de WhatsApp', async () => {
    const first = inbound()
    const r = await handleInbound(w.deps, first)
    assert.equal(r.outcome, 'replied')
    assert.equal(w.sent.length, 1)
    assert.deepEqual(w.sent[0].input, { routeKey: '+14155238886', to: '+50377770000', text: 'Claro, *la consulta* cuesta $25.', idempotencyKey: `reply:${first.externalId}` })
    assert.deepEqual(w.msgs.map((m) => m.sender), ['user', 'assistant'])
    assert.deepEqual(w.usage, ['a'])
    assert.equal(w.convs[0].channel, 'whatsapp')
    assert.equal(w.convs[0].contact, '+50377770000')
    assert.equal(w.activity['c-a'], null)
  })

  it('el mismo mensaje (reintento del proveedor) se procesa UNA sola vez', async () => {
    const m = inbound()
    assert.equal((await handleInbound(w.deps, m)).outcome, 'replied')
    assert.equal((await handleInbound(w.deps, m)).outcome, 'duplicate')
    assert.equal(w.sent.length, 1)
    assert.equal(w.usage.length, 1)
  })

  it('aislamiento: cada línea llega a SU negocio y nunca mezcla conversaciones', async () => {
    await handleInbound(w.deps, inbound())
    await handleInbound(w.deps, inbound({ routeKey: '+50370001111' }))
    assert.deepEqual(w.convs.map((c) => c.orgId).sort(), ['a', 'b'])
    assert.deepEqual(w.usage.sort(), ['a', 'b'])
    assert.equal(w.convs.find((c) => c.orgId === 'b')!.assistantId, 'ast-b')
    for (const c of w.convs) assert.ok(w.msgs.filter((m) => m.conversationId === c.id).every((m) => m.orgId === c.orgId))
  })

  it('línea desconocida, conexión en pausa o negocio suspendido: no responde ni gasta IA', async () => {
    assert.equal((await handleInbound(w.deps, inbound({ routeKey: '+50379999999' }))).outcome, 'unknown_line')
    assert.equal((await handleInbound(w.deps, inbound({ routeKey: '+50370003333' }))).outcome, 'inactive')
    assert.equal((await handleInbound(w.deps, inbound({ routeKey: '+50370002222' }))).outcome, 'inactive')
    assert.equal((await handleInbound(w.deps, inbound({ provider: 'meta' }))).outcome, 'unknown_line', 'mismo número, otro proveedor: no coincide')
    assert.equal(w.sent.length, 0)
    assert.equal(w.usage.length, 0)
    assert.equal(w.msgs.length, 0)
  })

  it('reutiliza la conversación dentro de 24 h y abre otra pasado ese plazo', async () => {
    await handleInbound(w.deps, inbound())
    w.advance(CONVERSATION_WINDOW_MS - 60_000)
    await handleInbound(w.deps, inbound())
    assert.equal(w.convs.length, 1)
    w.advance(CONVERSATION_WINDOW_MS + 60_000)
    await handleInbound(w.deps, inbound())
    assert.equal(w.convs.length, 2)
  })

  it('el mismo número en dos negocios son dos conversaciones distintas', async () => {
    await handleInbound(w.deps, inbound())
    await handleInbound(w.deps, inbound({ routeKey: '+50370001111' }))
    assert.equal(w.convs.length, 2)
  })

  it('al llegar al tope de mensajes por conversación abre una nueva en vez de dejar al cliente sin respuesta', async () => {
    await handleInbound(w.deps, inbound())
    const first = w.convs[0].id
    for (let i = 1; i < MAX_USER_MESSAGES_PER_CONVERSATION; i++) w.msgs.push({ conversationId: first, orgId: 'a', sender: 'user', content: 'x' })
    await handleInbound(w.deps, inbound())
    assert.equal(w.convs.length, 2)
    assert.equal(w.sent.length, 2)
  })

  it('si una persona tomó la conversación (bot pausado), guarda el mensaje pero el asistente no contesta', async () => {
    await handleInbound(w.deps, inbound())
    w.convs[0].bot_paused = true
    const r = await handleInbound(w.deps, inbound({ text: 'Necesito una cita' }))
    assert.equal(r.outcome, 'paused')
    assert.equal(w.sent.length, 1, 'solo la respuesta anterior')
    assert.ok(w.msgs.some((m) => m.content === 'Necesito una cita'), 'el mensaje queda para la persona')
    assert.equal(w.usage.length, 1)
  })

  it('sin cuota: avisa con un mensaje neutro, sin gastar IA', async () => {
    w.state.quotaAllowed = false
    const r = await handleInbound(w.deps, inbound())
    assert.equal(r.outcome, 'quota')
    assert.equal(w.usage.length, 0)
    assert.match(w.sent[0].input.text, /no está disponible/)
    assert.match(w.sent[0].input.text, /2222-0000/)
    assert.doesNotMatch(w.sent[0].input.text, /plan|cuota|pago/i)
  })

  it('foto o nota de voz: respuesta fija, sin IA', async () => {
    const r = await handleInbound(w.deps, inbound({ text: '   ' }))
    assert.equal(r.outcome, 'replied')
    assert.equal(w.sent[0].input.text, MEDIA_REPLY)
    assert.equal(w.usage.length, 0)
  })

  it('falla la IA: el cliente recibe un aviso amable, no silencio', async () => {
    w.state.generate = () => { throw new AIError('timeout', 'provider_error', 504) }
    const r = await handleInbound(w.deps, inbound())
    assert.equal(r.outcome, 'ai_error')
    assert.equal(w.sent[0].input.text, 'El asistente no pudo responder ahora.')
  })

  it('falla el envío: queda anotado en la conexión para que el administrador lo vea', async () => {
    w.state.sendResult = { ok: false, error: 'Twilio respondió 401' }
    const r = await handleInbound(w.deps, inbound())
    assert.equal(r.outcome, 'send_failed')
    assert.equal(w.activity['c-a'], 'Twilio respondió 401')
  })

  it('transferencia: guarda la solicitud con el número de WhatsApp del cliente y avisa al negocio', async () => {
    w.state.generate = () => ({ text: 'Te paso con una persona.', handoff: true, handoffReason: 'cita', inputTokens: 1, outputTokens: 1, provider: 'gemini', model: 'm' })
    await handleInbound(w.deps, inbound({ text: 'Quiero una cita' }))
    assert.equal(w.convs[0].status, 'pending')
    assert.deepEqual(w.leads, [{ orgId: 'a', conversationId: w.convs[0].id, name: 'María', phone: '+50377770000' }])
    assert.equal(w.notices.length, 1)
    assert.equal(w.notices[0].kind, 'handoff')
    assert.equal(w.notices[0].contact?.phone, '+50377770000')
  })

  it('un error inesperado nunca se escapa (el webhook ya respondió)', async () => {
    w.deps.channels.findConnection = async () => { throw new Error('base caída') }
    const r = await handleInbound(w.deps, inbound())
    assert.equal(r.outcome, 'error')
  })

  it('el texto largo del cliente se recorta antes de llegar al modelo', async () => {
    await handleInbound(w.deps, inbound({ text: 'a'.repeat(5000) }))
    assert.ok(w.msgs[0].content.length <= 1000)
  })

  describe('retomar un turno (cola persistente)', () => {
    it('un reintento normal sigue siendo duplicado; solo `resume` retoma', async () => {
      const m = inbound()
      await handleInbound(w.deps, m)
      assert.equal((await handleInbound(w.deps, m)).outcome, 'duplicate')
      assert.equal(w.sent.length, 1)
    })

    it('la respuesta lleva siempre la misma clave de idempotencia (reply:<id del turno>)', async () => {
      const m = inbound({ externalId: 'TURN1' })
      await handleInbound(w.deps, m)
      assert.equal(w.sent[0].input.idempotencyKey, 'reply:TURN1')
    })

    it('si se cayó DESPUÉS de guardar el mensaje y ANTES de responder: genera la respuesta una sola vez y no duplica el mensaje', async () => {
      const m = inbound({ externalId: 'TURN2' })
      // Primer intento: la IA falla de forma inesperada después de guardar el mensaje entrante
      w.deps.channels.insertOutbound = async () => { throw new Error('se cayó el proceso') }
      w.state.sendResult = { ok: true }
      w.state.quotaAllowed = false // respuesta fija, sin respuesta del asistente guardada
      assert.equal((await handleInbound(w.deps, m)).outcome, 'error')
      assert.equal(w.msgs.filter((x) => x.sender === 'user').length, 1)
      assert.equal(w.msgs.filter((x) => x.sender === 'assistant').length, 0)
      // Segundo intento (retomado): reutiliza la conversación y el mensaje; solo falta responder
      w.deps.channels.insertOutbound = async (p) => { w.msgs.push({ conversationId: p.conversationId, orgId: p.orgId, sender: 'assistant', content: p.content, metadata: p.metadata }) }
      w.state.quotaAllowed = true
      const r = await handleInbound(w.deps, { ...m, resume: true })
      assert.equal(r.outcome, 'replied')
      assert.equal(w.msgs.filter((x) => x.sender === 'user').length, 1, 'el mensaje del cliente no se guarda dos veces')
      assert.equal(w.convs.length, 1, 'no se abre otra conversación')
      assert.equal(w.generations(), 1)
    })

    it('si la respuesta ya estaba generada pero no salió: se REENVÍA la misma, sin pedirle otra al modelo y con la misma clave', async () => {
      const m = inbound({ externalId: 'TURN3' })
      w.state.sendResult = { ok: false, error: 'El WhatsApp del negocio no está conectado' }
      assert.equal((await handleInbound(w.deps, m)).outcome, 'send_failed')
      assert.equal(w.generations(), 1)
      w.state.sendResult = { ok: true }
      const r = await handleInbound(w.deps, { ...m, resume: true })
      assert.equal(r.outcome, 'replied')
      assert.equal(w.generations(), 1, 'no se vuelve a gastar IA ni cuota')
      assert.equal(w.msgs.filter((x) => x.sender === 'assistant').length, 1, 'la respuesta no se guarda dos veces')
      assert.deepEqual(w.sent.map((x) => x.input.idempotencyKey), ['reply:TURN3', 'reply:TURN3'])
      assert.equal(w.sent[1].input.text, 'Claro, *la consulta* cuesta $25.')
    })

    it('sin soporte de retoma en el almacén, un reintento se trata como duplicado (nunca duplica)', async () => {
      const m = inbound()
      await handleInbound(w.deps, m)
      w.deps.channels.findTurnState = undefined
      assert.equal((await handleInbound(w.deps, { ...m, resume: true })).outcome, 'duplicate')
    })

    it('retomar un turno fuera de horario no contesta', async () => {
      const m = inbound({ outsideHours: true })
      await handleInbound(w.deps, m)
      assert.equal((await handleInbound(w.deps, { ...m, resume: true })).outcome, 'outside_hours')
      assert.equal(w.generations(), 0, 'el asistente no contesta')
      assert.equal(w.sent.length, 1, 'solo sale el aviso fuera de horario, y una sola vez aunque se retome el turno')
    })
  })

  it('un proveedor nuevo funciona sin tocar el motor: solo cambia por dónde entra y sale el mensaje', async () => {
    const r = await handleInbound(w.deps, inbound({ provider: 'motor_futuro', routeKey: 'linea-1', externalId: 'FUT1' }))
    assert.equal(r.outcome, 'replied')
    assert.equal(w.sent[0].provider, 'motor_futuro')
    assert.deepEqual(w.msgs.map((m) => m.sender), ['user', 'assistant'])
  })
})


describe('WhatsApp · mensajes sin atender (aviso al cliente y al negocio)', () => {
  let w: ReturnType<typeof world>
  beforeEach(() => { w = world() })

  it('fuera de horario: avisa al cliente UNA vez, deja la conversación pendiente y avisa al negocio', async () => {
    const m = inbound({ outsideHours: true })
    assert.equal((await handleInbound(w.deps, m)).outcome, 'outside_hours')
    assert.equal(w.generations(), 0, 'el asistente no contesta')
    assert.equal(w.sent.length, 1)
    assert.equal(w.sent[0].input.text, afterHoursText(null))
    assert.equal(w.sent[0].input.idempotencyKey, `autoreply:${m.externalId}`)
    assert.deepEqual(w.msgs.map((x) => x.sender), ['user', 'assistant'])
    assert.equal(w.msgs[1].metadata?.auto_reply, true)
    assert.equal(w.convs[0].status, 'pending')
    assert.equal(w.convs[0].unattended, 'outside_hours')
    assert.equal(w.unattended.length, 1)
    assert.deepEqual({ ...w.unattended[0] }, { orgId: 'a', conversationId: w.convs[0].id, reason: 'outside_hours', customerText: m.text, contact: '+50377770000' })
  })

  it('un segundo mensaje fuera de horario no repite el aviso al cliente ni satura al negocio', async () => {
    await handleInbound(w.deps, inbound({ outsideHours: true }))
    w.advance(60_000)
    await handleInbound(w.deps, inbound({ outsideHours: true }))
    assert.equal(w.sent.length, 1, 'el cliente solo recibe el aviso una vez')
    assert.equal(w.unattended.length, 1, 'el negocio no recibe otro aviso en 30 minutos')
    w.advance(NOTIFY_MIN_INTERVAL_MS)
    await handleInbound(w.deps, inbound({ outsideHours: true }))
    assert.equal(w.sent.length, 1)
    assert.equal(w.unattended.length, 2, 'pasados 30 minutos el negocio vuelve a recibir aviso')
  })

  it('con el aviso al cliente desactivado, el negocio igual se entera', async () => {
    w.state.autoReplyEnabled = false
    await handleInbound(w.deps, inbound({ outsideHours: true }))
    assert.equal(w.sent.length, 0)
    assert.equal(w.unattended.length, 1)
    assert.equal(w.convs[0].status, 'pending')
  })

  it('falla del motor de IA: el cliente recibe la respuesta fija y el negocio un aviso (sin segundo mensaje al cliente)', async () => {
    w.state.generate = () => { throw new AIError('timeout', 'provider_error', 504) }
    assert.equal((await handleInbound(w.deps, inbound())).outcome, 'ai_error')
    assert.equal(w.sent.length, 1)
    assert.equal(w.unattended[0].reason, 'ai_error')
    assert.equal(w.convs[0].unattended, 'ai_error')
  })

  it('límite del plan: respuesta fija al cliente y aviso al negocio', async () => {
    w.state.quotaAllowed = false
    assert.equal((await handleInbound(w.deps, inbound())).outcome, 'quota')
    assert.equal(w.sent.length, 1)
    assert.equal(w.unattended[0].reason, 'quota')
  })

  it('una respuesta normal no marca nada ni avisa', async () => {
    assert.equal((await handleInbound(w.deps, inbound())).outcome, 'replied')
    assert.equal(w.unattended.length, 0)
    assert.equal(w.convs[0].status, 'open')
  })

  it('si falla el marcado, el resultado del turno NO cambia (es un aviso, no parte de la respuesta)', async () => {
    w.state.claimThrows = true
    assert.equal((await handleInbound(w.deps, inbound({ outsideHours: true }))).outcome, 'outside_hours')
    assert.equal(w.unattended.length, 0)
  })

  it('retomar el mismo turno (reintento) no duplica el aviso al cliente', async () => {
    const m = inbound({ outsideHours: true })
    await handleInbound(w.deps, m)
    await handleInbound(w.deps, { ...m, resume: true })
    assert.equal(w.sent.length, 1)
  })
})
