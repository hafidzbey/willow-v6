import http from 'node:http'
import crypto from 'node:crypto'

const PORT = Number(process.env.PORT || 4100)
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || 'https://web.willowchat.biz.id').replace(/\/+$/, '')
const OTP_EXSENDER_API_KEY = process.env.OTP_EXSENDER_API_KEY || ''
const OTP_EXSENDER_URL = process.env.OTP_EXSENDER_URL || ''
const OTP_PEPPER = process.env.OTP_PEPPER || crypto.randomBytes(32).toString('hex')
const POSTHOG_KEY = process.env.VITE_PUBLIC_POSTHOG_KEY || process.env.POSTHOG_KEY || ''
const POSTHOG_HOST = process.env.VITE_PUBLIC_POSTHOG_HOST || process.env.POSTHOG_HOST || 'https://us.i.posthog.com'

const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const MAX_BODY_BYTES = 64 * 1024
const QR_TTL_MS = 120_000
const QR_APPROVED_TTL_MS = 60_000
const OTP_TTL_MS = 300_000
const OTP_MAX_ATTEMPTS = 5
const OTP_RESEND_COOLDOWN_MS = 30_000
const E164_REGEX = /^\+[1-9]\d{6,14}$/

/** @type {Map<string, any>} */
const qrById = new Map()
/** @type {Map<string, string>} */
const qrIdByPairCode = new Map()

/** @type {Map<string, any>} */
const otpById = new Map()
/** @type {Map<string, number>} */
const otpLastSentByPhone = new Map()

function cleanExpired() {
  const now = Date.now()
  for (const [id, entry] of qrById.entries()) {
    if (now >= entry.expiresAt) {
      qrById.delete(id)
      qrIdByPairCode.delete(entry.pairCode)
    }
  }
  for (const [id, entry] of otpById.entries()) {
    if (now >= entry.expiresAt) {
      otpById.delete(id)
    }
  }
  for (const [phone, ts] of otpLastSentByPhone.entries()) {
    if (now - ts > OTP_RESEND_COOLDOWN_MS * 4) {
      otpLastSentByPhone.delete(phone)
    }
  }
}

setInterval(cleanExpired, 30_000).unref()

function hashOtp(challengeId, code) {
  return crypto
    .createHmac('sha256', OTP_PEPPER)
    .update(`${challengeId}:${code}`)
    .digest()
}

function safeEqualString(a, b) {
  const bufA = Buffer.from(String(a))
  const bufB = Buffer.from(String(b))
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function generatePairCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let out = ''
    for (let i = 0; i < 6; i++) {
      out += PAIR_ALPHABET[crypto.randomInt(0, PAIR_ALPHABET.length)]
    }
    if (!qrIdByPairCode.has(out)) return out
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase()
}

function normalizeLookupKey(raw) {
  return String(raw || '').trim()
}

function findQrEntry(codeOrId) {
  cleanExpired()
  const key = normalizeLookupKey(codeOrId)
  if (!key) return null
  if (qrById.has(key)) return qrById.get(key)
  const pairNormalized = key.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const mappedId = qrIdByPairCode.get(pairNormalized)
  if (mappedId && qrById.has(mappedId)) return qrById.get(mappedId)
  return null
}

function deleteQrEntry(entry) {
  if (!entry) return
  qrById.delete(entry.challengeId)
  qrIdByPairCode.delete(entry.pairCode)
}

function setCors(req, res) {
  const origin = req.headers.origin
  if (!origin || origin === PUBLIC_ORIGIN || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin || PUBLIC_ORIGIN)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(payload))
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0
    const chunks = []
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload terlalu besar'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) return resolve({})
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('Format JSON tidak valid'))
      }
    })
    req.on('error', reject)
  })
}

async function handleRequest(req, res) {
  setCors(req, res)

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const pathname = urlObj.pathname

  // Health check
  if (req.method === 'GET' && pathname === '/api/auth/health') {
    const smsConfigured = Boolean(OTP_EXSENDER_API_KEY && OTP_EXSENDER_URL)
    return sendJson(res, 200, {
      ok: true,
      service: 'willow-auth',
      otpProvider: smsConfigured ? 'exsender' : 'sandbox_preview',
    })
  }

  // Public runtime client config (write-only client ingestion keys only)
  if (req.method === 'GET' && pathname === '/api/auth/public-config') {
    return sendJson(res, 200, {
      posthogKey: POSTHOG_KEY,
      posthogHost: POSTHOG_HOST,
    })
  }

  // QR: create login challenge
  if (req.method === 'POST' && pathname === '/api/auth/qr/create') {
    cleanExpired()
    const body = await readJsonBody(req)
    const deviceLabel = String(body.deviceLabel || 'Willow Web Browser').trim().slice(0, 80)
    const challengeId = crypto.randomBytes(16).toString('hex')
    const secret = crypto.randomBytes(32).toString('hex')
    const pairCode = generatePairCode()
    const now = Date.now()
    const expiresAt = now + QR_TTL_MS
    const qrPayload = `${PUBLIC_ORIGIN}/?qr_login=${challengeId}`

    const entry = {
      challengeId,
      pairCode,
      secret,
      deviceLabel,
      status: 'pending',
      expiresAt,
      createdAt: now,
      loginToken: null,
      homeserverUrl: null,
      userId: null,
    }
    qrById.set(challengeId, entry)
    qrIdByPairCode.set(pairCode, challengeId)

    return sendJson(res, 201, {
      challengeId,
      pairCode,
      secret,
      qrPayload,
      expiresAt,
    })
  }

  // QR: inspect pending challenge from an authenticated device
  if (req.method === 'GET' && pathname.startsWith('/api/auth/qr/inspect/')) {
    const codeOrId = decodeURIComponent(pathname.slice('/api/auth/qr/inspect/'.length))
    const entry = findQrEntry(codeOrId)
    if (!entry) {
      return sendJson(res, 404, { error: 'Kode QR tidak ditemukan atau sudah kedaluwarsa.' })
    }
    return sendJson(res, 200, {
      challengeId: entry.challengeId,
      pairCode: entry.pairCode,
      deviceLabel: entry.deviceLabel,
      status: entry.status,
      expiresAt: entry.expiresAt,
    })
  }

  // QR: approve login challenge with a Matrix m.login.token
  if (req.method === 'POST' && pathname === '/api/auth/qr/approve') {
    const body = await readJsonBody(req)
    const entry = findQrEntry(body.codeOrId)
    if (!entry) {
      return sendJson(res, 404, { error: 'Kode QR tidak ditemukan atau sudah kedaluwarsa.' })
    }
    if (entry.status !== 'pending') {
      return sendJson(res, 409, { error: 'Permintaan QR ini sudah diproses.' })
    }

    const loginToken = String(body.loginToken || '').trim()
    const homeserverUrl = String(body.homeserverUrl || '').trim().replace(/\/+$/, '')
    const userId = String(body.userId || '').trim()

    if (!loginToken) {
      return sendJson(res, 400, { error: 'loginToken wajib diisi.' })
    }
    if (!/^https?:\/\//i.test(homeserverUrl)) {
      return sendJson(res, 400, { error: 'homeserverUrl tidak valid.' })
    }
    if (!userId.startsWith('@')) {
      return sendJson(res, 400, { error: 'userId Matrix tidak valid.' })
    }

    entry.status = 'approved'
    entry.loginToken = loginToken
    entry.homeserverUrl = homeserverUrl
    entry.userId = userId
    entry.expiresAt = Date.now() + QR_APPROVED_TTL_MS

    return sendJson(res, 200, {
      ok: true,
      challengeId: entry.challengeId,
    })
  }

  // QR: reject login challenge
  if (req.method === 'POST' && pathname === '/api/auth/qr/reject') {
    const body = await readJsonBody(req)
    const entry = findQrEntry(body.codeOrId)
    if (!entry) {
      return sendJson(res, 404, { error: 'Kode QR tidak ditemukan atau sudah kedaluwarsa.' })
    }
    entry.status = 'rejected'
    return sendJson(res, 200, { ok: true })
  }

  // QR: poll challenge status (single-use consumption on approved)
  if (req.method === 'GET' && pathname.startsWith('/api/auth/qr/status/')) {
    const challengeId = decodeURIComponent(pathname.slice('/api/auth/qr/status/'.length))
    const secret = urlObj.searchParams.get('secret') || ''
    const entry = qrById.get(challengeId)

    if (!entry) {
      return sendJson(res, 404, { status: 'expired', error: 'Kode QR tidak ditemukan atau sudah digunakan.' })
    }
    if (!safeEqualString(entry.secret, secret)) {
      return sendJson(res, 403, { error: 'Secret tidak valid.' })
    }
    if (Date.now() >= entry.expiresAt) {
      deleteQrEntry(entry)
      return sendJson(res, 200, { status: 'expired' })
    }
    if (entry.status === 'pending') {
      return sendJson(res, 200, { status: 'pending', expiresAt: entry.expiresAt })
    }
    if (entry.status === 'rejected') {
      deleteQrEntry(entry)
      return sendJson(res, 200, { status: 'rejected' })
    }
    if (entry.status === 'approved') {
      const payload = {
        status: 'approved',
        loginToken: entry.loginToken,
        homeserverUrl: entry.homeserverUrl,
        userId: entry.userId,
      }
      deleteQrEntry(entry)
      return sendJson(res, 200, payload)
    }
    return sendJson(res, 200, { status: entry.status })
  }

  // OTP: request worldwide E.164 verification code
  if (req.method === 'POST' && pathname === '/api/auth/otp/request') {
    cleanExpired()
    const body = await readJsonBody(req)
    const phone = String(body.phone || '').trim()
    const countryIso = String(body.countryIso || '').trim().toUpperCase().slice(0, 4)

    if (!E164_REGEX.test(phone)) {
      return sendJson(res, 400, {
        error: 'Nomor telepon tidak valid. Pastikan kode negara dan nomor sudah benar (format E.164).',
      })
    }

    const now = Date.now()
    const lastSent = otpLastSentByPhone.get(phone) || 0
    const elapsed = now - lastSent
    if (elapsed < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000)
      return sendJson(res, 429, {
        error: `Tunggu ${waitSec} detik sebelum meminta kode baru.`,
      })
    }

    const challengeId = crypto.randomBytes(16).toString('hex')
    const code = String(crypto.randomInt(100000, 1000000))
    const codeHash = hashOtp(challengeId, code)
    const expiresAt = now + OTP_TTL_MS

    otpById.set(challengeId, {
      challengeId,
      phone,
      countryIso,
      codeHash,
      attempts: 0,
      expiresAt,
    })
    otpLastSentByPhone.set(phone, now)

    if (OTP_EXSENDER_API_KEY && OTP_EXSENDER_URL) {
      try {
        const resp = await fetch(OTP_EXSENDER_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${OTP_EXSENDER_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            to: phone,
            country: countryIso,
            message: `Kode verifikasi Willow Anda adalah ${code}. Berlaku 5 menit. Jangan bagikan kode ini.`,
          }),
        })
        if (!resp.ok) {
          otpById.delete(challengeId)
          otpLastSentByPhone.delete(phone)
          return sendJson(res, 502, { error: 'Gagal mengirim SMS verifikasi. Silakan coba lagi.' })
        }
        return sendJson(res, 200, {
          challengeId,
          phone,
          expiresAt,
          delivery: 'sms',
        })
      } catch {
        otpById.delete(challengeId)
        otpLastSentByPhone.delete(phone)
        return sendJson(res, 502, { error: 'Layanan SMS tidak dapat dijangkau saat ini.' })
      }
    }

    return sendJson(res, 200, {
      challengeId,
      phone,
      expiresAt,
      delivery: 'sandbox_preview',
      betaCode: code,
    })
  }

  // OTP: verify 6-digit code against stored HMAC-SHA256 hash
  if (req.method === 'POST' && pathname === '/api/auth/otp/verify') {
    cleanExpired()
    const body = await readJsonBody(req)
    const challengeId = String(body.challengeId || '').trim()
    const code = String(body.code || '').replace(/\D/g, '')

    if (!challengeId || code.length !== 6) {
      return sendJson(res, 400, { error: 'Masukkan 6 digit kode verifikasi yang valid.' })
    }

    const entry = otpById.get(challengeId)
    if (!entry) {
      return sendJson(res, 404, { error: 'Kode verifikasi kedaluwarsa atau tidak ditemukan. Silakan kirim ulang.' })
    }
    if (Date.now() >= entry.expiresAt) {
      otpById.delete(challengeId)
      return sendJson(res, 410, { error: 'Kode verifikasi sudah kedaluwarsa. Silakan kirim ulang.' })
    }
    if (entry.attempts >= OTP_MAX_ATTEMPTS) {
      otpById.delete(challengeId)
      return sendJson(res, 429, { error: 'Terlalu banyak percobaan salah. Silakan minta kode baru.' })
    }

    const candidateHash = hashOtp(challengeId, code)
    if (!crypto.timingSafeEqual(entry.codeHash, candidateHash)) {
      entry.attempts += 1
      const remainingAttempts = Math.max(0, OTP_MAX_ATTEMPTS - entry.attempts)
      if (remainingAttempts === 0) {
        otpById.delete(challengeId)
      }
      return sendJson(res, 400, {
        error: remainingAttempts > 0
          ? `Kode verifikasi salah. Sisa percobaan: ${remainingAttempts}.`
          : 'Terlalu banyak percobaan salah. Silakan minta kode baru.',
        remainingAttempts,
      })
    }

    const verifiedPayload = {
      verified: true,
      phone: entry.phone,
      countryIso: entry.countryIso,
    }
    otpById.delete(challengeId)
    return sendJson(res, 200, verifiedPayload)
  }

  return sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' })
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    const status = err?.message === 'Payload terlalu besar' ? 413 : 400
    sendJson(res, status, { error: err?.message || 'Internal server error' })
  })
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[willow-v6-auth] listening on :${PORT} (origin=${PUBLIC_ORIGIN})`)
})
