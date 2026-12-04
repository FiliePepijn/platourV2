import { describe, expect, test } from 'bun:test'
import worker, { type Env } from '../src/worker'

const env = (allowed = true): Env => ({
  JMAP_MAIL_FROM: 'sender@example.com',
  JMAP_MAIL_FROM_NAME: 'Sender',
  FROM_EMAIL: 'sender@example.com',
  CONTACT_EMAIL: 'owner@example.com',
  CONTACT_RATE_LIMITER: { limit: async () => ({ success: allowed }) },
  ASSETS: { fetch: async () => new Response('<html>home</html>', { headers: { 'Content-Type': 'text/html' } }) },
})

const submit = (body: object, settings = env(), origin = 'https://platour.net') => worker.fetch(
  new Request('https://platour.net/api/send', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }), settings,
)

const valid = { name: 'Visitor', email: 'visitor@example.com', message: 'Hello', turnstileToken: 'token' }

describe('contact endpoint', () => {
  test('rejects cross-origin submissions', async () => {
    expect((await submit(valid, env(), 'https://other.example')).status).toBe(403)
  })

  test('limits requests before any mail work', async () => {
    expect((await submit(valid, env(false))).status).toBe(429)
  })

  test('rejects oversized values and missing verification', async () => {
    expect((await submit({ ...valid, message: 'x'.repeat(5001) })).status).toBe(400)
    expect((await submit(valid)).status).toBe(503)
  })

  test('returns a real 404 for SPA fallback pages', async () => {
    const response = await worker.fetch(new Request('https://platour.net/does-not-exist'), env())
    expect(response.status).toBe(404)
  })

  test('sends one notification to the configured owner only', async () => {
    const settings = { ...env(), TURNSTILE_SECRET_KEY: 'secret', JMAP_API_TOKEN: 'mail-token' }
    const originalFetch = globalThis.fetch
    const recipients: string[] = []
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.includes('siteverify')) return Response.json({ success: true })
      if (url.endsWith('/session')) return Response.json({ apiUrl: 'https://api.fastmail.com/jmap/api', primaryAccounts: { 'urn:ietf:params:jmap:mail': 'account' } })
      const calls = JSON.parse(String(init?.body)).methodCalls as Array<[string, Record<string, unknown>, string]>
      const method = calls[0][0]
      if (method === 'Identity/get') return Response.json({ methodResponses: [[method, { list: [{ id: 'identity', email: 'sender@example.com' }] }, 'c0']] })
      if (method === 'Mailbox/get') return Response.json({ methodResponses: [[method, { list: [{ id: 'drafts', role: 'drafts' }] }, 'm0']] })
      if (method === 'Email/set') {
        const draft = (calls[0][1].create as { draft: { to: Array<{ email: string }> } }).draft
        recipients.push(draft.to[0].email)
        return Response.json({ methodResponses: [[method, { created: { draft: { id: 'email' } } }, 'c1']] })
      }
      if (method === 'EmailSubmission/set') return Response.json({ methodResponses: [[method, { created: { submission: { id: 'sent' } } }, 'c2']] })
      throw new Error(`Unexpected JMAP method: ${method}`)
    }
    try {
      expect((await submit(valid, settings)).status).toBe(200)
      expect(recipients).toEqual(['owner@example.com'])
    } finally {
      globalThis.fetch = originalFetch
    }
  })

})
