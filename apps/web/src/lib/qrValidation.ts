const CHALLENGE_ID_RE = /^[a-f0-9]{32}$/i
const PAIR_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/
const ALLOWED_QR_HOSTS = new Set(['web.willowchat.biz.id', 'localhost', '127.0.0.1'])

export type QrValidationResult =
  | { ok: true; codeOrId: string }
  | { ok: false; error: string }

/**
 * Validates scanned or manually entered QR Willow login inputs.
 * Rejects foreign domains, non-HTTPS remote URLs, and malformed challenge/pair codes.
 */
export function validateQrInput(raw: string): QrValidationResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: false, error: 'Masukkan kode tautan 6 karakter atau pindai QR resmi Willow.' }
  }

  if (trimmed.includes('://')) {
    let url: URL
    try {
      url = new URL(trimmed)
    } catch {
      return { ok: false, error: 'Format tautan QR tidak valid.' }
    }

    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
      return { ok: false, error: 'Tautan QR ditolak: protokol harus HTTPS.' }
    }

    const sameOrigin =
      typeof window !== 'undefined' && url.origin === window.location.origin
    if (!sameOrigin && !ALLOWED_QR_HOSTS.has(url.hostname)) {
      return {
        ok: false,
        error: 'Tautan QR ditolak: domain tidak berasal dari Willow resmi.',
      }
    }

    const param = (url.searchParams.get('qr_login') || '').trim()
    if (!CHALLENGE_ID_RE.test(param)) {
      return { ok: false, error: 'Parameter qr_login pada tautan tidak valid.' }
    }

    return { ok: true, codeOrId: param.toLowerCase() }
  }

  if (CHALLENGE_ID_RE.test(trimmed)) {
    return { ok: true, codeOrId: trimmed.toLowerCase() }
  }

  const pair = trimmed.toUpperCase().replace(/[\s-]/g, '')
  if (PAIR_CODE_RE.test(pair)) {
    return { ok: true, codeOrId: pair }
  }

  return {
    ok: false,
    error:
      'Format kode tidak valid. Gunakan kode tautan 6 karakter (mis. ABC-123) atau QR resmi Willow.',
  }
}
