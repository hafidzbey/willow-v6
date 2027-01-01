import express from 'express'
import { StreamClient } from '@stream-io/node-sdk'

const app = express()
app.use(express.json())

const STREAM_APP_ID = process.env.STREAM_APP_ID || '1741762'
const STREAM_API_KEY = process.env.STREAM_API_KEY || ''
const STREAM_API_SECRET = process.env.STREAM_API_SECRET || ''
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || 'https://web.willowchat.biz.id').replace(/\/+$/, '')
const PORT = Number(process.env.PORT || 4200)

app.use((req, res, next) => {
  const origin = req.headers.origin
  if (!origin || origin === PUBLIC_ORIGIN || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin || PUBLIC_ORIGIN)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
  if (req.method === 'OPTIONS') {
    res.sendStatus(204)
    return
  }
  next()
})

function getClient() {
  if (!STREAM_API_KEY || !STREAM_API_SECRET) {
    throw new Error('STREAM_API_KEY and STREAM_API_SECRET must be set in environment')
  }
  return new StreamClient(STREAM_API_KEY, STREAM_API_SECRET, { timeout: 15000 })
}

app.get('/api/stream/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'willow-stream-token',
    appId: STREAM_APP_ID,
    configured: Boolean(STREAM_API_KEY && STREAM_API_SECRET),
  })
})

/**
 * Issue a signed Stream Video user token for React, React Native, iOS, Android, Flutter, or JS clients.
 */
app.post('/api/stream/token', async (req, res) => {
  try {
    const rawUserId = String(req.body?.userId || '').trim()
    if (!rawUserId) return res.status(400).json({ error: 'userId is required' })
    const safeUserId = rawUserId.replace(/[^a-zA-Z0-9@_-]/g, '_').slice(0, 128)
    const displayName = String(req.body?.name || rawUserId).trim().slice(0, 128)

    const client = getClient()
    await client
      .upsertUsers([{ id: safeUserId, name: displayName }])
      .catch((err) => {
        console.warn('[willow-stream-token] upsertUsers warning:', err?.message || err)
      })

    const validityInSeconds = 60 * 60
    const token = client.generateUserToken({
      user_id: safeUserId,
      validity_in_seconds: validityInSeconds,
    })
    res.json({
      appId: STREAM_APP_ID,
      apiKey: STREAM_API_KEY,
      userId: safeUserId,
      token,
    })
  } catch (err) {
    console.error('[willow-stream-token] token error:', err?.message || err)
    res.status(500).json({ error: err?.message || 'Failed to issue Stream token' })
  }
})

/**
 * Provision Willow call types with recording, transcription, captions,
 * screensharing, HLS/RTMP broadcasting, and SIP phone dial-in.
 */
app.post('/api/stream/provision-call-types', async (_req, res) => {
  try {
    const client = getClient()
    await client.video.updateCallType({
      name: 'default',
      settings: {
        recording: { mode: 'available', quality: '1080p', audio_only: false },
        transcription: { mode: 'available', closed_caption_mode: 'available' },
        screensharing: { enabled: true, access_request_enabled: false },
        broadcasting: {
          enabled: true,
          hls: {
            enabled: true,
            auto_on: false,
            quality_tracks: ['720p', '1080p'],
            layout: {
              name: 'single-participant',
              options: {
                'layout.background_color': '#000000',
                'participant_label.display': false,
              },
            },
          },
          rtmp: { enabled: true },
        },
        sip: { enabled: true },
      },
    })
    res.json({ ok: true, appId: STREAM_APP_ID })
  } catch (err) {
    console.error('[willow-stream-token] provision error:', err?.message || err)
    res.status(500).json({
      ok: false,
      appId: STREAM_APP_ID,
      error: err?.message || 'Failed to update call type',
    })
  }
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[willow-stream-token] App ${STREAM_APP_ID} listening on :${PORT} (configured=${Boolean(STREAM_API_KEY && STREAM_API_SECRET)})`
  )
})
