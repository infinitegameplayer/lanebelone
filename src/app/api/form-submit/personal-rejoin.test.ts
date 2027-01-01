import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// The Personal notes form and the box on the message form, from someone who once
// unsubscribed (King-ruled 2027-01-01, replacing his 2026-10-25 ruling that the
// Personal list keeps its skip). They get the welcome-back email, and nothing
// puts them on the list until they click it.

type Row = Record<string, unknown>
const { db, resend, sendEmailMock } = vi.hoisted(() => ({
  db: { contacts: [] as Row[], form_submissions: [] as Row[], preference_audit: [] as Row[] },
  // What Resend holds: the one flag that stops every list, and each write made to a segment.
  resend: { leftEverything: false, writes: [] as string[] },
  sendEmailMock: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({
    from(table: 'contacts' | 'form_submissions' | 'preference_audit') {
      const rows = db[table] as Row[]
      const query = (tests: [string, unknown][]) => {
        const hits = () => rows.filter((r) => tests.every(([c, v]) => (c === 'detail->>list' ? (r.detail as Row).list : r[c]) === v))
        return {
          eq: (c: string, v: unknown) => query([...tests, [c, v]]),
          limit: async () => ({ data: hits(), error: null }),
          maybeSingle: async () => ({ data: hits()[0] ?? null, error: null }),
        }
      }
      return {
        insert: async (row: Row) => {
          rows.push({ id: String(rows.length + 1), unsubscribed: false, ...row })
          return { error: null }
        },
        select: () => query([]),
        update: (values: Row) => ({
          eq: async (c: string, v: unknown) => {
            rows.filter((r) => r[c] === v).forEach((r) => Object.assign(r, values))
            return { error: null }
          },
        }),
      }
    },
  }),
}))
vi.mock('@/lib/email/resend', () => ({ sendEmail: sendEmailMock }))
vi.mock('resend', () => ({
  Resend: class {
    contacts = {
      get: async () => ({ data: { unsubscribed: resend.leftEverything }, error: null }),
      create: async () => (resend.writes.push('create'), { error: null }),
      update: async () => (resend.writes.push('update'), { error: null }),
      segments: { add: async () => (resend.writes.push('add'), { error: null }), remove: async () => (resend.writes.push('remove'), { error: null }) },
    }
  },
}))
vi.mock('@/lib/bot-guard', () => ({ refuseBots: async () => null }))

import { POST } from './route'
import { verifyExpiringToken } from '@/lib/unsubscribe-token'

const READER = 'reader@example.com'
const WELCOME = "Howdy. (Yes, that's actually my email.)"
// The form, and the reply it sends before any welcome.
const FORMS = [
  ['lanebelone-newsletter', []],
  ['lanebelone-contact', ['Got your message']],
] as const

beforeEach(() => {
  db.contacts.length = db.form_submissions.length = db.preference_audit.length = resend.writes.length = 0
  resend.leftEverything = false
  sendEmailMock.mockReset().mockResolvedValue(undefined)
  process.env.UNSUBSCRIBE_SECRET = 'test-secret'
  process.env.NEWSLETTER_OPTIN_DRY_RUN = 'false'
  process.env.RESEND_AUDIENCE_PERSONAL_ID = 'segment-personal'
})

const mails = () => sendEmailMock.mock.calls.map((c) => c[0] as Row)
const toReader = () => mails().filter((m) => m.to === READER)
const subjects = () => toReader().map((m) => m.subject)
const has = (row: Row) => db.contacts.push({ id: '1', email: READER, tags: ['buyer'], first_name: 'Ana', last_name: null, ...row })
const send = (formName: string, newsletterConsent = true) =>
  POST(
    new NextRequest('https://www.lanebelone.com/api/form-submit', {
      method: 'POST',
      headers: { origin: 'https://www.lanebelone.com', 'content-type': 'application/json' },
      body: JSON.stringify({ formName, email: READER, message: 'hello', newsletterConsent, openedAt: Date.now() - 5000, sentAt: Date.now() }),
    }),
  )

describe.each(FORMS)('%s', (formName, reply) => {
  describe('marked unsubscribed', () => {
    beforeEach(() => void has({ unsubscribed: true }))

    it('gets one email, and it is the way back', async () => {
      await send(formName)
      expect(subjects()).toEqual(['Want back in?'])
      const back = new URL(String(toReader()[0].html).match(/href="([^"]+preferences[^"]+)"/)![1].replace(/&amp;/g, '&'))
      expect(verifyExpiringToken(READER, back.searchParams.get('token') ?? '')).toBe('valid')
    })

    it('joins nothing before the click', async () => {
      await send(formName)
      expect(db.contacts).toHaveLength(1)
      expect(db.contacts[0].tags).not.toContain('personal_subscriber')
      expect(db.contacts[0].unsubscribed).toBe(true)
      expect(db.contacts[0]).not.toHaveProperty('personal_joined_at')
      expect(resend.writes).toEqual([])
    })

    it('still gets one way back when the old list tag was left on their row', async () => {
      db.contacts[0].tags = ['personal_subscriber']
      await send(formName)
      expect(subjects()).toEqual(['Want back in?'])
      expect(db.contacts[0].unsubscribed).toBe(true)
    })

    it('the page is told the same as for anyone else', async () => {
      const left = await send(formName)
      db.contacts.length = 0
      const fresh = await send(formName)
      expect([left.status, await left.json()]).toEqual([fresh.status, await fresh.json()])
    })
  })

  it('left through a mail app: the way back after any reply, and no re-add', async () => {
    has({ unsubscribed: false })
    resend.leftEverything = true
    await send(formName)
    expect(subjects()).toEqual([...reply, 'Want back in?'])
    expect(db.contacts[0].tags).not.toContain('personal_subscriber')
    expect(resend.writes).toEqual([])
  })

  it('never left: the first welcome, as before', async () => {
    has({ unsubscribed: false })
    await send(formName)
    expect(subjects()).toEqual([...reply, WELCOME])
    expect(db.contacts[0].tags).toContain('personal_subscriber')
    expect(resend.writes).toEqual(['add'])
  })
})

it('the message form with the box left alone sends an unsubscribed reader nothing, and Lane still gets the message', async () => {
  has({ unsubscribed: true })
  await send('lanebelone-contact', false)
  expect(subjects()).toEqual([])
  expect(mails()).toHaveLength(1)
})

// Not in the 2027-01-01 ruling. Giving it the way back is one line in form-config.ts.
it('the speaking form still sends an unsubscribed reader nothing', async () => {
  has({ unsubscribed: true })
  await send('lanebelone-speaking')
  expect(subjects()).toEqual([])
})
