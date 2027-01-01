import { NextRequest, NextResponse } from 'next/server'
import { refuseBots } from '@/lib/bot-guard'
import { getSupabaseAdmin } from '@/lib/supabase'
import { lookupNativeFormConfig } from '@/lib/form-config'
import { sendEmail } from '@/lib/email/resend'
import { screenPost, TOO_QUICK_MESSAGE, TOO_QUICK_STATUS } from '@/lib/form-screen'
import { cleanSource } from '@/lib/signup-source'
import { applyNewsletterOptIn, applyArticleOptIn } from '@/lib/newsletter'
import {
  cleanName,
  contactAutoResponse,
  speakingAutoResponse,
} from '@/lib/email/templates'

// Form Architecture Codex (canonical pattern; see Council Chamber/Codices)
// covers the standard for adding any new form across SQHQ, lanebelone and IGOS.

function autoResponseForFormName(formName: string, firstName?: string) {
  switch (formName) {
    case 'lanebelone-contact':
      return contactAutoResponse(firstName)
    case 'lanebelone-speaking':
      return speakingAutoResponse(firstName)
    default:
      // lanebelone-newsletter intentionally has no auto-response.
      // The newsletter welcome email from applyNewsletterOptIn is the
      // single canonical confirmation for that path.
      return null
  }
}

type SubmitBody = {
  formName: string
  email?: string
  firstName?: string
  lastName?: string
  message?: string
  // Explicit newsletter consent. Honored only when form-config declares
  // newsletterOptIn: 'explicit-checkbox'.
  newsletterConsent?: boolean
  honeypot?: string
  // Both from the visitor's clock (form-screen.ts).
  openedAt?: number
  sentAt?: number
  // Where the visitor came from (signup-source.ts).
  attribution?: unknown
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(req: NextRequest) {
  const blocked = await refuseBots({ route: '/api/form-submit' })
  if (blocked) return blocked
  const origin = req.headers.get('origin') ?? req.headers.get('referer') ?? ''
  let body: SubmitBody
  try {
    body = (await req.json()) as SubmitBody
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (!body?.formName) {
    return NextResponse.json({ error: 'Missing formName' }, { status: 400 })
  }

  const config = lookupNativeFormConfig(body.formName)
  if (!config) {
    return NextResponse.json({ error: 'Unknown form' }, { status: 400 })
  }

  // Exact match on scheme and host. A prefix test passed https://lanebelone.com.evil.example (Security Posture
  // Ledger, 2026-11-18; sidequesthq #269). The Referer, read when a browser sends no Origin, is a full URL, so its
  // origin is taken.
  let requestOrigin = ''
  try {
    requestOrigin = origin ? new URL(origin).origin : ''
  } catch {
    requestOrigin = '' // an unparseable header matches nothing
  }
  const originAllowed = config.allowedOrigins.includes(requestOrigin)
  if (!originAllowed) {
    return NextResponse.json({ error: 'Origin not allowed' }, { status: 403 })
  }

  // A post that looks automated is held for a person, never dropped (form-screen.ts).
  const screening = screenPost(body)
  if (screening.verdict === 'drop') return NextResponse.json({ ok: true })
  if (screening.verdict === 'too-quick') {
    return NextResponse.json({ error: TOO_QUICK_MESSAGE }, { status: TOO_QUICK_STATUS })
  }
  const heldBecause = screening.verdict === 'held' ? screening.why : undefined

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined
  // An address Resend cannot send to is refused here, as on sidequesthq (#214).
  // The forms set noValidate, so the browser never checks it.
  if (email && !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Invalid email format' }, { status: 400 })
  }
  const firstName = cleanName(body.firstName)
  const lastName = cleanName(body.lastName)
  const message = typeof body.message === 'string' ? body.message.trim() : undefined

  const supabase = getSupabaseAdmin()

  // What a held post asked for, so Lane can do it by hand.
  const wantsList =
    config.newsletterOptIn === 'implicit' ||
    (config.newsletterOptIn === 'explicit-checkbox' && body.newsletterConsent === true)
  const askedFor = [
    wantsList ? `to join ${config.list === 'article' ? 'Articles' : 'Personal notes'}` : '',
    autoResponseForFormName(body.formName, firstName) ? 'the automatic reply' : '',
  ].filter(Boolean).join(', ') || 'nothing beyond the message'

  let saved = false
  try {
    const auditFields: Record<string, unknown> = {}
    if (firstName) auditFields.firstName = firstName
    if (lastName) auditFields.lastName = lastName
    if (email) auditFields.email = email
    if (message) auditFields.message = message
    const attribution = cleanSource(body.attribution)
    if (attribution) auditFields.attribution = attribution
    if (heldBecause) {
      auditFields.possibleSpam = heldBecause
      auditFields.askedFor = askedFor
    }
    const { error } = await supabase.from('form_submissions').insert({
      contact_email: email ?? null,
      form_id: body.formName,
      form_name: body.formName,
      fields: auditFields,
      processed: false,
    })
    if (error) throw new Error(error.message)
    saved = true
  } catch (err) {
    const m = err instanceof Error ? err.message : 'Unknown error'
    console.error('form_submissions insert error:', m)
  }

  // Held: Lane sees it, nothing goes to the address and no list is joined. The
  // page says it reached us only when it did.
  if (heldBecause) {
    const told = await sendOwnerNotification(body.formName, { firstName, lastName, email, message, heldBecause, askedFor })
    if (!saved && !told) return NextResponse.json({ error: 'That did not go through. Please try again in a moment.' }, { status: 500 })
    return NextResponse.json({ ok: true, status: 'held' })
  }

  // Owner notification. Fires for inquiry forms (those carrying a contactTag)
  // so a real submission reaches the brand inbox, not just the Supabase audit
  // row. The newsletter and articles forms carry no contactTag, so the welcome
  // email stays their sole confirmation and no inquiry notification fires.
  if (config.contactTag) {
    await sendOwnerNotification(body.formName, { firstName, lastName, email, message })
  }

  if (!email) {
    return NextResponse.json({ ok: true, contactUpserted: false, reason: 'no_email' })
  }

  let unsubscribed = false
  try {
    const { data: existing, error: selectErr } = await supabase
      .from('contacts')
      .select('id, tags, first_name, last_name, unsubscribed')
      .eq('email', email)
      .maybeSingle()
    if (selectErr) throw selectErr

    if (existing) {
      unsubscribed = existing.unsubscribed === true
      const currentTags: string[] = Array.isArray(existing.tags) ? existing.tags : []
      const tagToAdd = config.contactTag
      const mergedTags = tagToAdd && !currentTags.includes(tagToAdd)
        ? [...currentTags, tagToAdd]
        : currentTags
      const updates: Record<string, unknown> = { tags: mergedTags }
      if (firstName && !existing.first_name) updates.first_name = firstName
      if (lastName && !existing.last_name) updates.last_name = lastName
      const { error: updateErr } = await supabase
        .from('contacts')
        .update(updates)
        .eq('id', existing.id)
      if (updateErr) throw updateErr
    } else {
      const tags = config.contactTag ? [config.contactTag] : []
      const { error: insertErr } = await supabase.from('contacts').insert({
        email,
        first_name: firstName ?? null,
        last_name: lastName ?? null,
        source_site: config.sourceSite,
        source_form: config.sourceForm,
        tags,
      })
      if (insertErr) throw insertErr
    }
  } catch (err) {
    const m = err instanceof Error ? err.message : 'Unknown error'
    console.error('contacts upsert error:', m)
  }

  if (!unsubscribed) {
    try {
      const template = autoResponseForFormName(body.formName, firstName)
      if (template) {
        await sendEmail({
          to: email,
          subject: template.subject,
          html: template.html,
          previewText: template.previewText,
        })
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Unknown error'
      console.error('auto-response send error:', m)
    }
  }

  // Newsletter opt-in. Fires after the auto-response so the form's own
  // confirmation email lands first and the welcome email lands second.
  // The helper owns the personal_subscriber tag, the Resend audience
  // add and the welcome email.
  // The articles opt-in names what happened (subscribed, already-subscribed and
  // so on). It goes back to the page so the thank-you never promises a welcome
  // that is not coming.
  let listStatus: string | undefined
  // A reader who once opted out still reaches the opt-in on a form that offers
  // the way back: it sends the welcome-back note ("Want back in?") and re-adds
  // nobody until they choose in it (King-ruled for articles 2026-10-25, and for
  // the Personal, message and speaking forms 2027-01-01).
  if (wantsList && (!unsubscribed || config.offersWayBack)) {
    try {
      if (config.list === 'article') {
        const result = await applyArticleOptIn({
          email,
          firstName,
          lastName,
          source: `form:${body.formName}`,
        })
        listStatus = result.status
      } else {
        await applyNewsletterOptIn({
          email,
          firstName,
          lastName,
          source: `form:${body.formName}`,
        })
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Unknown error'
      console.error('newsletter opt-in error:', m)
    }
  }

  return NextResponse.json(listStatus ? { ok: true, status: listStatus } : { ok: true })
}

// Brand inbox that receives inquiry notifications. Env override repoints it
// without a deploy.
const OWNER_NOTIFY_TO = process.env.LANEBELONE_FORM_NOTIFY_TO || 'howdy@lanebelone.com'

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Notify the brand inbox that a new inquiry arrived. replyTo carries the
// submitter's address so a reply from the inbox reaches them directly. Sent
// independent of the submitter auto-response and never blocks the response.
async function sendOwnerNotification(
  formName: string,
  fields: { firstName?: string; lastName?: string; email?: string; message?: string; heldBecause?: string; askedFor?: string }
): Promise<boolean> {
  try {
    const name = [fields.firstName, fields.lastName].filter(Boolean).join(' ') || 'Not provided'
    const detail = [
      `<strong>Form:</strong> ${escapeHtml(formName)}`,
      `<strong>Name:</strong> ${escapeHtml(name)}`,
      `<strong>Email:</strong> ${escapeHtml(fields.email || 'Not provided')}`,
      ...(fields.heldBecause ? [`<strong>Asked for:</strong> ${escapeHtml(fields.askedFor ?? '')}`] : []),
    ].join('<br>')
    const lead = fields.heldBecause
      ? `This one may be spam: ${fields.heldBecause}. It is saved. Nothing was sent to the address and no list was joined, so anything it asked for is yours to do by hand.`
      : 'A new inquiry just came in through lanebelone.com.'
    const messageBlock = fields.message
      ? `<p style="margin-top:16px"><strong>Message:</strong></p><p>${escapeHtml(fields.message)}</p>`
      : '<p style="margin-top:16px">No message was included.</p>'
    await sendEmail({
      to: OWNER_NOTIFY_TO,
      replyTo: fields.email,
      subject: `${fields.heldBecause ? '[Possible spam] ' : ''}New lanebelone.com inquiry: ${formName}`,
      previewText: `${fields.firstName || 'Someone'} submitted ${formName}.`,
      html: `<p>${lead}</p><p>${detail}</p>${messageBlock}<p style="margin-top:16px">Reply to this email to respond to them directly.</p>`,
    })
    return true
  } catch (err) {
    const m = err instanceof Error ? err.message : 'Unknown error'
    console.error('owner notification send error:', m)
    return false
  }
}
