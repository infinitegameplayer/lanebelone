import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// The articles sign-up names what happened, so the page never promises a
// welcome that is not coming. A reader already on the list gets no second
// welcome (by design), and the route now says so: status 'already-subscribed'.
// Found 2026-10-25 when the King's own test sign-up through the mobile bottom
// bar was thanked with "A welcome from Lane is landing" and no welcome came.

const { applyArticleOptInMock, applyNewsletterOptInMock } = vi.hoisted(() => ({
  applyArticleOptInMock: vi.fn(async () => ({ status: 'subscribed' })),
  applyNewsletterOptInMock: vi.fn(async () => ({ status: 'subscribed' })),
}))

// A Supabase stand-in: the audit insert, the contact lookup and the update all succeed.
// `contactUnsubscribed` sets whether the found contact once opted out.
let contactUnsubscribed = false
let inserts = 0
let lastInsert: { fields: Record<string, unknown> } | undefined
const supabaseStub = {
  from: () => ({
    insert: async (row: { fields: Record<string, unknown> }) => {
      inserts++
      lastInsert = row
      return { error: null }
    },
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 1, tags: [], first_name: null, last_name: null, unsubscribed: contactUnsubscribed }, error: null }) }) }),
    update: () => ({ eq: async () => ({ error: null }) }),
  }),
}

vi.mock('@/lib/bot-guard', () => ({ refuseBots: async () => null }))
vi.mock('@/lib/supabase', () => ({ getSupabaseAdmin: () => supabaseStub }))
vi.mock('@/lib/email/resend', () => ({ sendEmail: vi.fn(async () => ({ id: 'email_1' })) }))
vi.mock('@/lib/newsletter', () => ({ applyArticleOptIn: applyArticleOptInMock, applyNewsletterOptIn: applyNewsletterOptInMock }))

let POST: (req: NextRequest) => Promise<Response>

beforeAll(async () => {
  POST = (await import('./route')).POST
})

beforeEach(() => {
  applyArticleOptInMock.mockClear()
  applyNewsletterOptInMock.mockClear()
  contactUnsubscribed = false
})

function articlesRequest() {
  return new NextRequest('https://www.lanebelone.com/api/form-submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin: 'https://www.lanebelone.com' },
    body: JSON.stringify({ formName: 'lanebelone-articles', email: 'reader@example.com', honeypot: '', openedAt: Date.now() - 5000, sentAt: Date.now() }),
  })
}

describe('form-submit, where a sign-up came from', () => {
  async function post(attribution: unknown) {
    await POST(
      new NextRequest('https://www.lanebelone.com/api/form-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin: 'https://www.lanebelone.com' },
        body: JSON.stringify({ formName: 'lanebelone-articles', email: 'reader@example.com', honeypot: '', openedAt: Date.now() - 5000, sentAt: Date.now(), attribution }),
      }),
    )
    return lastInsert?.fields
  }
  it('keeps the known names only', async () => {
    expect((await post({ utm_source: 'podcast', role: 'admin' }))?.attribution).toEqual({ utm_source: 'podcast' })
  })
  it('keeps nothing when nothing was sent', async () => {
    expect(await post(undefined)).not.toHaveProperty('attribution')
  })
})

describe('form-submit, articles list status', () => {
  it('passes back already-subscribed, so the page does not promise a welcome', async () => {
    applyArticleOptInMock.mockResolvedValueOnce({ status: 'already-subscribed' })
    const res = await POST(articlesRequest())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, status: 'already-subscribed' })
    expect(applyArticleOptInMock).toHaveBeenCalledTimes(1)
  })

  it('passes back subscribed for a new reader, whose welcome is on its way', async () => {
    const res = await POST(articlesRequest())
    expect(await res.json()).toEqual({ ok: true, status: 'subscribed' })
  })

  // A reader who once opted out gets the welcome-back note ("Want back in?"),
  // which re-adds nobody until they choose in it. King-ruled 2026-10-25: before
  // this, the route skipped the opt-in for them and nothing was sent at all.
  it('hands a reader who once opted out to the welcome-back note', async () => {
    contactUnsubscribed = true
    applyArticleOptInMock.mockResolvedValueOnce({ status: 'rejoin-confirm-sent' })
    const res = await POST(articlesRequest())
    expect(applyArticleOptInMock).toHaveBeenCalledTimes(1)
    expect(await res.json()).toEqual({ ok: true, status: 'rejoin-confirm-sent' })
  })
})

// 2026-10-30: the sidequesthq starter kit saved the contact "stylemy", and every
// send to it failed after. sidequesthq refused it at the door on 2026-11-03 (#214);
// this is the same door on lanebelone (Site Update 2026-11-05).
describe('an email that is not an address is refused at the door', () => {
  function submit(formName: string, email: string) {
    return new NextRequest('https://www.lanebelone.com/api/form-submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: 'https://www.lanebelone.com' },
      body: JSON.stringify({ formName, email, message: 'hello', honeypot: '', openedAt: Date.now() - 5000, sentAt: Date.now() }),
    })
  }

  it('refuses a malformed email on every form before any row is written', async () => {
    for (const formName of ['lanebelone-newsletter', 'lanebelone-articles', 'lanebelone-contact', 'lanebelone-speaking']) {
      for (const email of ['stylemy', 'a@b', 'two words@example.com']) {
        inserts = 0
        const res = await POST(submit(formName, email))
        expect(res.status, `${formName} ${email}`).toBe(400)
        expect(inserts, `${formName} ${email}`).toBe(0)
      }
    }
    expect(applyArticleOptInMock).not.toHaveBeenCalled()
    expect(applyNewsletterOptInMock).not.toHaveBeenCalled()
  })

  it('still accepts a well-formed email on the same form', async () => {
    const res = await POST(submit('lanebelone-newsletter', 'reader@example.com'))
    expect(res.status).toBe(200)
  })
})

// A suspected post is held for a person, never dropped (King-ruled 2026-12-29).
describe('a post that looks automated', () => {
  const send = async (extra: Record<string, unknown>) => {
    const { sendEmail } = await import('@/lib/email/resend')
    vi.mocked(sendEmail).mockClear()
    inserts = 0
    const res = await POST(new NextRequest('https://www.lanebelone.com/api/form-submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: 'https://www.lanebelone.com' },
      body: JSON.stringify({ formName: 'lanebelone-newsletter', email: 'reader@example.com', openedAt: Date.now() - 5000, sentAt: Date.now(), ...extra }),
    }))
    return { res, mails: vi.mocked(sendEmail).mock.calls.map((c) => c[0]) }
  }

  it.each([
    ['a filled trap', { honeypot: 'https://x.example' }],
    ['no send time', { sentAt: undefined }],
    ['a clock that ran backwards', { openedAt: Date.now() + 60_000 }],
  ])('%s: saved, shown to Lane marked, nothing sent to the reader', async (_name, extra) => {
    const { res, mails } = await send(extra)
    expect(await res.json()).toEqual({ ok: true, status: 'held' })
    expect(inserts).toBe(1)
    expect(lastInsert?.fields.possibleSpam).toBeTruthy()
    expect(lastInsert?.fields.askedFor).toContain('Personal notes')
    expect(applyNewsletterOptInMock).not.toHaveBeenCalled()
    expect(mails).toHaveLength(1)
    expect(mails[0].to).not.toBe('reader@example.com')
    expect(mails[0].subject).toMatch(/^\[Possible spam\]/)
  })

  it('a fast send is asked to try again and nothing is written', async () => {
    const { res, mails } = await send({ openedAt: Date.now() })
    expect(res.status).toBe(422)
    expect(inserts).toBe(0)
    expect(mails).toHaveLength(0)
  })
})

// The origin check compared with startsWith, so a host that begins with the
// site's address passed it, the same shape sidequesthq fixed in #269
// (Security Posture Ledger, 2026-11-18). The site is matched exactly, by the
// Origin header or, when a browser sends none, by the origin of the Referer.
describe('the origin check matches the site exactly', () => {
  function from(headers: Record<string, string>) {
    return new NextRequest('https://www.lanebelone.com/api/form-submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ formName: 'lanebelone-newsletter', email: 'reader@example.com', honeypot: '', openedAt: Date.now() - 5000, sentAt: Date.now() }),
    })
  }

  it.each([
    ['an Origin that starts with the apex address', { origin: 'https://lanebelone.com.evil.example' }],
    ['an Origin that starts with the www address', { origin: 'https://www.lanebelone.com.evil.example' }],
    ['a Referer on a look-alike host', { referer: 'https://www.lanebelone.com.evil.example/start' }],
  ])('refuses %s and writes nothing', async (_label, headers) => {
    inserts = 0
    const res = await POST(from(headers))
    expect(res.status).toBe(403)
    expect(inserts).toBe(0)
  })

  it('accepts a Referer from a page on the site when no Origin is sent', async () => {
    const res = await POST(from({ referer: 'https://www.lanebelone.com/articles?utm_source=letter' }))
    expect(res.status).toBe(200)
  })
})
