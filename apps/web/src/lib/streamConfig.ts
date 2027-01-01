/**
 * Stream Video Calling configuration for Willow v6
 * Stream App ID: 1741762
 * Features: recording, transcription & captions, noise cancellation,
 *           screen sharing, HLS/RTMP broadcast, phone dial-in (SIP).
 */

export const STREAM_APP_ID = '1741762'

export const STREAM_API_KEY =
  import.meta.env.VITE_STREAM_API_KEY ?? ''

export const STREAM_TOKEN_ENDPOINT =
  import.meta.env.VITE_STREAM_TOKEN_URL ?? '/api/stream/token'

export const STREAM_FEATURES = {
  recording: true,
  transcriptionAndCaptions: true,
  noiseCancellation: true,
  screenSharing: true,
  hlsAndRtmpBroadcast: true,
  phoneDialIn: true,
} as const
