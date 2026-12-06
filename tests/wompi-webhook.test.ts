import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  WOMPI_APPROVED,
  WompiWebhookSchema,
  parseWompiPaidAt,
  verifyWompiSignature,
} from '../src/lib/payments/wompi-webhook'

describe('payments/wompi-webhook', () => {
  const secret = 'test-wompi-secret'
  const rawBody = JSON.stringify({ IdTransaccion: 'tx_123', Monto: 49, ResultadoTransaccion: WOMPI_APPROVED })

  it('verifyWompiSignature accepts valid hex, sha256=-prefixed hex, and base64 signatures', () => {
    const mac = createHmac('sha256', secret).update(rawBody, 'utf8').digest()
    assert.equal(verifyWompiSignature(rawBody, mac.toString('hex'), secret), true)
    assert.equal(verifyWompiSignature(rawBody, `sha256=${mac.toString('hex').toUpperCase()}`, secret), true)
    assert.equal(verifyWompiSignature(rawBody, mac.toString('base64'), secret), true)
  })

  it('verifyWompiSignature rejects tampered body, missing header, or empty secret', () => {
    const mac = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')
    assert.equal(verifyWompiSignature(`${rawBody} `, mac, secret), false)
    assert.equal(verifyWompiSignature(rawBody, null, secret), false)
    assert.equal(verifyWompiSignature(rawBody, mac, ''), false)
  })

  it('WompiWebhookSchema validates numeric/string IDs and positive amounts', () => {
    const parsed = WompiWebhookSchema.safeParse({
      IdTransaccion: 98765,
      Monto: '99.00',
      ResultadoTransaccion: WOMPI_APPROVED,
      EsProductiva: true,
      EnlacePago: { Id: 1122 },
    })
    assert.equal(parsed.success, true)
    if (parsed.success) {
      assert.equal(parsed.data.IdTransaccion, '98765')
      assert.equal(parsed.data.Monto, 99)
      assert.equal(parsed.data.EnlacePago?.Id, '1122')
    }

    const invalid = WompiWebhookSchema.safeParse({
      IdTransaccion: '1',
      Monto: -10,
      ResultadoTransaccion: WOMPI_APPROVED,
    })
    assert.equal(invalid.success, false)
  })

  it('parseWompiPaidAt falls back cleanly on missing or invalid dates', () => {
    const fallback = new Date('2026-01-01T00:00:00.000Z')
    const valid = parseWompiPaidAt(
      { IdTransaccion: '1', Monto: 10, ResultadoTransaccion: WOMPI_APPROVED, FechaTransaccion: '2026-05-01T12:00:00Z' },
      fallback
    )
    assert.equal(valid.toISOString(), '2026-05-01T12:00:00.000Z')

    const invalid = parseWompiPaidAt(
      { IdTransaccion: '1', Monto: 10, ResultadoTransaccion: WOMPI_APPROVED, FechaTransaccion: 'not-a-date' },
      fallback
    )
    assert.equal(invalid.toISOString(), fallback.toISOString())
  })
})
