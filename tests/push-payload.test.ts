// Contenido de los avisos push y de los textos de aviso: limpio, acotado y sin confiar en lo que escribió el cliente.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterHoursText, DEFAULT_AFTER_HOURS_REPLY, MAX_AFTER_HOURS_REPLY } from '../src/lib/channels/after-hours'
import { buildUnattendedPush, TEST_PUSH } from '../src/lib/notify/push-payload'
import { buildNotice } from '../src/lib/notify/templates'

describe('push · contenido', () => {
  const e = { reason: 'outside_hours' as const, customerText: 'Hola,\n¿tienen   citas?', contact: '+50377770000', conversationId: 'c1' }
  it('arma título, cuerpo en una sola línea, ruta interna y etiqueta por conversación', () => {
    const p = buildUnattendedPush(e, 'Salón B')
    assert.equal(p.title, 'WhatsApp sin atender · Salón B')
    assert.equal(p.body, '+50377770000: “Hola, ¿tienen citas?”')
    assert.equal(p.url, '/portal/conversations')
    assert.equal(p.tag, 'unattended-c1')
  })
  it('recorta textos largos y limpia saltos de línea', () => {
    const p = buildUnattendedPush({ ...e, customerText: 'x'.repeat(500) }, 'N'.repeat(200))
    assert.ok(p.body.length <= 40 + 110 + 6)
    assert.ok(p.title.length <= 'WhatsApp sin atender · '.length + 40)
  })
  it('sin texto del cliente explica el motivo', () => {
    assert.match(buildUnattendedPush({ ...e, customerText: null, reason: 'ai_error' }, 'A').body, /falla del motor de IA/)
  })
  it('la ruta siempre es interna (el service worker rechaza cualquier otra)', () => {
    for (const p of [buildUnattendedPush(e, 'A'), TEST_PUSH]) assert.ok(p.url.startsWith('/') && !p.url.startsWith('//'))
  })
})

describe('aviso fuera de horario · texto', () => {
  it('sin texto propio usa el de por defecto', () => {
    assert.equal(afterHoursText(null), DEFAULT_AFTER_HOURS_REPLY)
    assert.equal(afterHoursText('   '), DEFAULT_AFTER_HOURS_REPLY)
  })
  it('usa el del negocio, recortado a su tope', () => {
    assert.equal(afterHoursText('  Abrimos a las 8.  '), 'Abrimos a las 8.')
    assert.equal(afterHoursText('y'.repeat(900)).length, MAX_AFTER_HOURS_REPLY)
  })
})

describe('correo de mensaje sin atender', () => {
  it('explica el motivo, escapa lo que escribió el cliente y enlaza a las conversaciones', () => {
    const n = buildNotice({ kind: 'unattended', unattendedReason: 'outside_hours', orgName: 'Salón B', reason: null, customerTexts: ['<script>alert(1)</script> hola'], contact: { name: null, phone: '+50377770000', email: null }, appUrl: 'https://app.test/' })
    assert.match(n.subject, /sin atender/)
    assert.match(n.text, /fuera del horario de atención/)
    assert.match(n.text, /https:\/\/app\.test\/portal\/conversations/)
    assert.ok(!n.html.includes('<script>'))
    assert.ok(!/Si los deja, te avisamos/.test(n.text), 'no habla de "dejar datos" en este aviso')
  })
})
