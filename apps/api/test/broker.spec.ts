import { describe, expect, it, vi } from 'vitest'
import { InProcessBroker, channels } from '../src/realtime/broker'
import type { EventEnvelope } from '@willow/types'

const envelope = (seq: number): EventEnvelope => ({
  eventId: `e${seq}`,
  type: 'message.created',
  schemaVersion: 1,
  serverTime: new Date(0).toISOString(),
  conversationId: 'c1',
  conversationSeq: seq,
  payload: { conversationId: 'c1', messageId: `m${seq}`, senderId: 'u1' },
})

describe('channel naming', () => {
  it('separates conversation and user channels', () => {
    expect(channels.conversation('c1')).toBe('conv:c1')
    expect(channels.user('u1')).toBe('user:u1')
    expect(channels.conversation('x')).not.toBe(channels.user('x'))
  })
})

describe('InProcessBroker', () => {
  it('delivers to every subscriber on a channel', async () => {
    const broker = new InProcessBroker()
    const a: EventEnvelope[] = []
    const b: EventEnvelope[] = []

    await broker.subscribe('conv:c1', (e) => a.push(e))
    await broker.subscribe('conv:c1', (e) => b.push(e))
    await broker.publish('conv:c1', envelope(1))

    expect(a).toHaveLength(1)
    expect(b).toHaveLength(1)
  })

  it('does not deliver across channels', async () => {
    const broker = new InProcessBroker()
    const received: EventEnvelope[] = []

    await broker.subscribe('conv:c1', (e) => received.push(e))
    await broker.publish('conv:c2', envelope(1))

    expect(received).toHaveLength(0)
  })

  it('stops delivering after unsubscribe', async () => {
    const broker = new InProcessBroker()
    const received: EventEnvelope[] = []

    const stop = await broker.subscribe('conv:c1', (e) => received.push(e))
    await broker.publish('conv:c1', envelope(1))
    stop()
    await broker.publish('conv:c1', envelope(2))

    expect(received.map((e) => e.conversationSeq)).toEqual([1])
  })

  it('one failing subscriber does not stop delivery to the others', async () => {
    // A socket that throws while writing must not silently cut off every other listener on the
    // same conversation.
    const broker = new InProcessBroker()
    const survived: EventEnvelope[] = []

    await broker.subscribe('conv:c1', () => {
      throw new Error('socket closed mid-write')
    })
    await broker.subscribe('conv:c1', (e) => survived.push(e))

    await expect(broker.publish('conv:c1', envelope(1))).resolves.toBeUndefined()
    expect(survived).toHaveLength(1)
  })

  it('preserves publication order', async () => {
    const broker = new InProcessBroker()
    const received: number[] = []

    await broker.subscribe('conv:c1', (e) => received.push(e.conversationSeq ?? 0))
    for (const seq of [1, 2, 3, 4]) await broker.publish('conv:c1', envelope(seq))

    expect(received).toEqual([1, 2, 3, 4])
  })

  it('drops every subscription on close', async () => {
    const broker = new InProcessBroker()
    const handler = vi.fn()

    await broker.subscribe('conv:c1', handler)
    await broker.close()
    await broker.publish('conv:c1', envelope(1))

    expect(handler).not.toHaveBeenCalled()
  })
})
