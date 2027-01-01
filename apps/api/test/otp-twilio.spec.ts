import { describe, expect, it, vi } from 'vitest'
import { TwilioOtpProvider, type TwilioCredentials } from '../src/auth/otp-provider'

/**
 * The production OTP driver, asserted without a network call.
 *
 * Until this driver existed, `OTP_PROVIDER=twilio` passed environment validation and then threw on
 * the first sign-in — so a deployed API answered `/health` with `ok` and nobody could log in. A
 * production deployment is only worth calling live if a person can sign in, so these tests cover
 * the three things that make that true and the three that keep it safe.
 */

const credentials: TwilioCredentials = {
  accountSid: 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
  authToken: 'secret-token-value',
  from: '+15005550006',
}

const recipient = '+628123456789'
const code = '481920'

function providerWith(response: {
  ok: boolean
  status: number
  body?: string
}): { provider: TwilioOtpProvider; fetchMock: ReturnType<typeof vi.fn> } {
  const fetchMock = vi.fn(async () => ({
    ok: response.ok,
    status: response.status,
    text: async () => response.body ?? '',
  }))

  return {
    provider: new TwilioOtpProvider(
      fetchMock as unknown as typeof fetch,
      () => credentials,
    ),
    fetchMock,
  }
}

function requestOf(fetchMock: ReturnType<typeof vi.fn>): {
  url: string
  init: RequestInit
} {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  return { url, init }
}

describe('TwilioOtpProvider', () => {
  it('posts to the Messages API for the configured account', async () => {
    const { provider, fetchMock } = providerWith({ ok: true, status: 201 })

    await provider.send(recipient, code)

    const { url, init } = requestOf(fetchMock)
    expect(url).toBe(
      `https://api.twilio.com/2010-04-01/Accounts/${credentials.accountSid}/Messages.json`,
    )
    expect(init.method).toBe('POST')
  })

  it('authenticates with basic auth, never with a query parameter', async () => {
    const { provider, fetchMock } = providerWith({ ok: true, status: 201 })

    await provider.send(recipient, code)

    const { url, init } = requestOf(fetchMock)
    const headers = init.headers as Record<string, string>
    const expected = Buffer.from(`${credentials.accountSid}:${credentials.authToken}`).toString('base64')

    expect(headers.Authorization).toBe(`Basic ${expected}`)
    // A token in a URL ends up in access logs and in error reports.
    expect(url).not.toContain(credentials.authToken)
  })

  it('sends the code to the recipient from the configured sender', async () => {
    const { provider, fetchMock } = providerWith({ ok: true, status: 201 })

    await provider.send(recipient, code)

    const body = requestOf(fetchMock).init.body as URLSearchParams
    expect(body.get('To')).toBe(recipient)
    expect(body.get('From')).toBe(credentials.from)
    expect(body.get('Body')).toContain(code)
  })

  it('returns no code on success — production must never answer with one', async () => {
    const { provider } = providerWith({ ok: true, status: 201 })

    const result = await provider.send(recipient, code)

    // `devCode` is how the development driver avoids needing a handset, and the API turns it into
    // a `devCode` field in the response. Returning it here would make the OTP decorative.
    expect(result.devCode).toBeUndefined()
    expect(Object.keys(result)).toEqual([])
  })

  it('throws on a rejected send, naming the status and Twilio code', async () => {
    const { provider } = providerWith({
      ok: false,
      status: 400,
      body: JSON.stringify({ code: 21211, message: "The 'To' number is not a valid phone number." }),
    })

    await expect(provider.send(recipient, code)).rejects.toThrow(/HTTP 400/)
    await expect(provider.send(recipient, code)).rejects.toThrow(/21211/)
  })

  it('keeps the code out of the error, which travels to the client', async () => {
    const { provider } = providerWith({
      ok: false,
      status: 400,
      body: JSON.stringify({ code: 21211, message: 'Invalid' }),
    })

    await provider.send(recipient, code).catch((error: Error) => {
      expect(error.message).not.toContain(code)
    })

    await expect(provider.send(recipient, code)).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(code) as unknown as string,
      }),
    )
  })

  it('keeps the response body out of the error, because it names the recipient', async () => {
    const body = JSON.stringify({ code: 21211, message: `The number ${recipient} is not valid` })
    const { provider } = providerWith({ ok: false, status: 400, body })

    await expect(provider.send(recipient, code)).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(recipient) as unknown as string,
      }),
    )
  })

  it('still throws when Twilio answers with something that is not JSON', async () => {
    const { provider } = providerWith({ ok: false, status: 503, body: '<html>gateway</html>' })

    await expect(provider.send(recipient, code)).rejects.toThrow(/HTTP 503/)
  })

  it('refuses to send when credentials are missing, naming the keys', async () => {
    const provider = new TwilioOtpProvider(
      vi.fn() as unknown as typeof fetch,
      () => ({ accountSid: '', authToken: '', from: '' }),
    )

    await expect(provider.send(recipient, code)).rejects.toThrow(/OTP_TWILIO_ACCOUNT_SID/)
  })
})
