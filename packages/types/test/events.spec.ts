import { describe, expect, it } from 'vitest'
import { isReceiptAdvance, RECEIPT_ORDER } from '../src/events'
import type { ReceiptStatus } from '../src/domain'

describe('receipt state machine', () => {
  it('orders statuses from sent to read', () => {
    expect(RECEIPT_ORDER).toEqual(['SENT', 'DELIVERED', 'READ'])
  })

  it('allows forward transitions', () => {
    expect(isReceiptAdvance('SENT', 'DELIVERED')).toBe(true)
    expect(isReceiptAdvance('DELIVERED', 'READ')).toBe(true)
    expect(isReceiptAdvance('SENT', 'READ')).toBe(true)
  })

  it('rejects backward transitions', () => {
    // A message that has been read must never fall back to "delivered" because a late
    // delivery event arrived out of order — receipts are monotonic (§5).
    expect(isReceiptAdvance('READ', 'DELIVERED')).toBe(false)
    expect(isReceiptAdvance('DELIVERED', 'SENT')).toBe(false)
    expect(isReceiptAdvance('READ', 'SENT')).toBe(false)
  })

  it('rejects staying in place', () => {
    for (const status of RECEIPT_ORDER) {
      expect(isReceiptAdvance(status, status)).toBe(false)
    }
  })

  it('covers every status pair without gaps', () => {
    const statuses: ReceiptStatus[] = ['SENT', 'DELIVERED', 'READ']
    for (const from of statuses) {
      for (const to of statuses) {
        const expected = statuses.indexOf(to) > statuses.indexOf(from)
        expect(isReceiptAdvance(from, to)).toBe(expected)
      }
    }
  })
})
