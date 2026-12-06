import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addMonths, isSubscriptionExpired, nextPeriod } from '../src/lib/payments/period'

describe('payments/period', () => {
  it('addMonths clamps end-of-month dates without overflowing into next month', () => {
    const jan31 = new Date('2026-01-31T12:00:00.000Z')
    const feb = addMonths(jan31, 1)
    assert.equal(feb.toISOString(), '2026-02-28T12:00:00.000Z')

    const leapJan31 = new Date('2024-01-31T12:00:00.000Z')
    const leapFeb = addMonths(leapJan31, 1)
    assert.equal(leapFeb.toISOString(), '2024-02-29T12:00:00.000Z')
  })

  it('nextPeriod chains onto currentPeriodEnd when subscription is active and not yet expired', () => {
    const paidAt = new Date('2026-03-10T10:00:00.000Z')
    const period = nextPeriod({
      status: 'active',
      currentPeriodEnd: '2026-03-20T10:00:00.000Z',
      paidAt,
    })
    assert.equal(period.start.toISOString(), '2026-03-20T10:00:00.000Z')
    assert.equal(period.end.toISOString(), '2026-04-20T10:00:00.000Z')
  })

  it('nextPeriod starts from paidAt when trialing or expired', () => {
    const paidAt = new Date('2026-03-10T10:00:00.000Z')
    const period = nextPeriod({
      status: 'trialing',
      currentPeriodEnd: '2026-03-20T10:00:00.000Z',
      paidAt,
    })
    assert.equal(period.start.toISOString(), '2026-03-10T10:00:00.000Z')
    assert.equal(period.end.toISOString(), '2026-04-10T10:00:00.000Z')
  })

  it('isSubscriptionExpired applies 3-day grace period for active and 0-day for trialing', () => {
    const periodEnd = '2026-03-01T00:00:00.000Z'
    const twoDaysLater = new Date('2026-03-03T00:00:00.000Z')
    const fourDaysLater = new Date('2026-03-05T00:00:00.000Z')

    assert.equal(isSubscriptionExpired('active', periodEnd, twoDaysLater), false)
    assert.equal(isSubscriptionExpired('active', periodEnd, fourDaysLater), true)
    assert.equal(isSubscriptionExpired('trialing', periodEnd, twoDaysLater), true)
    assert.equal(isSubscriptionExpired('active', null, fourDaysLater), false)
  })
})
