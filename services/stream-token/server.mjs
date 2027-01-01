import express from 'express'
import { StreamClient } from '@stream-io/node-sdk'

const app = express()
app.use(express.json())

const STREAM_APP_ID = process.env.STREAM_APP_ID || '1741762'
const STREAM_API_KEY = process.env.STREAM_API_KEY || ''
const STREAM_API_SECRET = process.env.STREAM_API_SECRET || ''
const PORT = Number(process.env.PORT || 4200)

function getClient() {
  if (!STREAM_API_KEY || !STREAM_API_SECRET) {
    throw new Error('STREAM_API_KEY and STREAM_API_SECRET must be set in environment')
  }
  return new StreamClient(STREAM_API_KEY, STREAM_API_SECRET)
}

/**
 * Issue a signed Stream Video user token for React, React Native, iOS, Android, Flutter, or JS clients.
 */
app.post('/api/stream/token', async (req, res) => {
  try {
    const userId = String(req.body?.userId || '').trim()
    if (!userId) return res.status(400).json({ error: 'userId is required' })
    const client = getClient()
    const validityInSeconds = 60 * 60
    const token = client.generateUserToken({
      user_id: userId,
      validity_in_seconds: validityInSeconds,
    })
    res.json({
      appId: STREAM_APP_ID,
      apiKey: STREAM_API_KEY,
      userId,
      token,
    })
  } catch (err) {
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
    res.status(500).json({ error: err?.message || 'Failed to update call type' })
  }
})

app.listen(PORT, () => {
  console.log(`[willow-stream-token] App ${STREAM_APP_ID} listening on :${PORT}`)
})
