// Shared newsletter opt-in helper. Mirror of SQHQ
// (C:\Users\User\sites\sidequesthq\src\lib\newsletter.ts).
// Keep the two in lockstep until a shared `kingdom-forms` package lands.
//
// Routes every consent surface (inquiry-form checkbox, NewsletterForm submit,
// future success-page button on lanebelone surfaces) through a single funnel:
// Supabase tag application, Resend segment eager-add, welcome email from
// howdy@lanebelone.com.

import { getSupabaseAdmin } from '@/lib/supabase'
import { newsletterWelcomeEmail, articleWelcomeEmail, welcomeBackEmail, listWelcomeBackEmail } from '@/lib/email/templates'
import { otherLists, tagsAfterJoin } from '@/lib/email-lists'
import { leftThisListBefore } from '@/lib/list-return'
import { addToSegment, hasLeftEverything, joinSegment } from '@/lib/resend-segments'
import { sendEmail } from '@/lib/email/resend'
import { signEmailToken, signExpiringToken } from '@/lib/unsubscribe-token'

export type OptInSource =
  | `form:${string}`
  | `success-page:${string}`
  | `migration:${string}`
  | `one-click:${string}`
  | 'test'

export type OptInResult = {
  status: 'subscribed' | 'already-subscribed' | 'unsubscribed-rejoin' | 'rejoin-confirm-sent' | 'error'
  error?: string
}

// An address that unsubscribed is never re-added by a door that cannot prove
// the person asked: a public form, a signup, a tokenless link. It gets one
// email whose link opens its own preferences, where one click restores any
// list. The person stays free to come back, and a stranger cannot do it for
// them. Callers that hold proof (a valid token) pass verified: true
// (Site Defensibility Read 2026-10-25).
async function sendWelcomeBack(email: string, firstName: string | undefined, dryRun: boolean) {
  if (dryRun) {
    console.log(`[opt-in dry-run] welcome-back ${email}`)
    return
  }
  try {
    const preferencesUrl = `https://www.lanebelone.com/preferences?email=${encodeURIComponent(email)}&token=${signExpiringToken(email)}`
    const template = welcomeBackEmail({ firstName, preferencesUrl })
    await sendEmail({
      to: email,
      subject: template.subject,
      html: template.html,
      previewText: template.previewText,
    })
  } catch (err) {
    console.error('welcome-back send error:', err instanceof Error ? err.message : err)
  }
}

const TAG = 'personal_subscriber'
const SEGMENT = { audienceName: 'Personal', audienceEnv: 'RESEND_AUDIENCE_PERSONAL_ID' }

export async function applyNewsletterOptIn({
  email,
  firstName,
  lastName,
  source,
  verified = false,
}: {
  email: string
  firstName?: string
  lastName?: string
  source: OptInSource
  verified?: boolean
}): Promise<OptInResult> {
  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail) {
    return { status: 'error', error: 'missing email' }
  }

  const dryRun = process.env.NEWSLETTER_OPTIN_DRY_RUN === 'true'
  const supabase = getSupabaseAdmin()

  let rejoin = false
  let alreadyTagged = false
  let returning = false
  let leftAll = false
  let welcomeName = firstName
  try {
    const { data: existing, error: selectErr } = await supabase
      .from('contacts')
      .select('id, tags, first_name, last_name, unsubscribed, personal_joined_at')
      .eq('email', normalizedEmail)
      .maybeSingle()
    if (selectErr) throw selectErr

    if (existing) {
      const currentTags: string[] = Array.isArray(existing.tags) ? existing.tags : []
      // A leave made through a mail app or Resend's page is known only to Resend.
      const isUnsub = existing.unsubscribed === true || (await hasLeftEverything(normalizedEmail)) === true
      alreadyTagged = currentTags.includes(TAG) && !isUnsub
      rejoin = currentTags.includes(TAG) && isUnsub

      if (alreadyTagged) {
        return { status: 'already-subscribed' }
      }
      if (isUnsub && !verified) {
        await sendWelcomeBack(normalizedEmail, firstName ?? existing.first_name ?? undefined, dryRun)
        return { status: 'rejoin-confirm-sent' }
      }
      returning = await leftThisListBefore(supabase, normalizedEmail, 'personal')
      welcomeName = firstName ?? existing.first_name ?? undefined

      leftAll = isUnsub
      const mergedTags = tagsAfterJoin(currentTags, TAG, isUnsub)
      const updates: Record<string, unknown> = {
        tags: mergedTags,
        unsubscribed: false,
        unsubscribed_at: null,
      }
      if (firstName && !existing.first_name) updates.first_name = firstName
      if (lastName && !existing.last_name) updates.last_name = lastName
      // Stamp the Personal-list join date the first time the tag lands. Preserves
      // an earlier join on rejoin, so a returning contact never re-enters nurture.
      if (!existing.personal_joined_at) updates.personal_joined_at = new Date().toISOString()

      const { error: updateErr } = await supabase
        .from('contacts')
        .update(updates)
        .eq('id', existing.id)
      if (updateErr) throw updateErr
    } else {
      const { error: insertErr } = await supabase.from('contacts').insert({
        email: normalizedEmail,
        first_name: firstName ?? null,
        last_name: lastName ?? null,
        source_site: 'lanebelone',
        source_form: source,
        tags: [TAG],
        personal_joined_at: new Date().toISOString(),
      })
      if (insertErr) throw insertErr
    }
  } catch (err) {
    const m = err instanceof Error ? err.message : 'Unknown error'
    console.error('newsletter opt-in supabase error:', m)
    return { status: 'error', error: m }
  }

  // Only a proven press takes down a leave (src/lib/resend-segments.ts).
  if (!dryRun) {
    const person = { email: normalizedEmail, firstName, lastName }
    if (verified) await joinSegment(SEGMENT, person, leftAll ? otherLists(TAG) : [])
    else await addToSegment(SEGMENT, person)
  }

  if (!dryRun) {
    try {
      const token = signEmailToken(normalizedEmail)
      const unsubUrl = `https://www.lanebelone.com/unsubscribe?email=${encodeURIComponent(normalizedEmail)}&token=${token}`
      const leaveUrl = `https://www.lanebelone.com/personal/leave?email=${encodeURIComponent(normalizedEmail)}&token=${token}`
      const template = returning
        ? listWelcomeBackEmail({ list: 'personal', firstName: welcomeName, email: normalizedEmail, leaveUrl })
        : newsletterWelcomeEmail({ firstName, email: normalizedEmail, leaveUrl })
      await sendEmail({
        to: normalizedEmail,
        subject: template.subject,
        html: template.html,
        previewText: template.previewText,
        unsubscribeUrl: unsubUrl,
        leave: 'personal',
      })
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Unknown error'
      console.error('newsletter opt-in welcome send error:', m)
    }
  } else {
    console.log(`[newsletter opt-in dry-run] ${normalizedEmail} (source=${source}, rejoin=${rejoin})`)
  }

  return { status: rejoin ? 'unsubscribed-rejoin' : 'subscribed' }
}

// ─── Articles List Opt-In ───────────────────────────────────────────
//
// Parallel to applyNewsletterOptIn but for the Articles Resend segment.
// Tags the contact as article_subscriber, adds them to the Articles
// segment (inheriting first/last name from existing contact when the
// caller did not supply them), and sends the articleWelcomeEmail.

const ARTICLE_TAG = 'article_subscriber'
const ARTICLE_SEGMENT = { audienceName: 'Articles', audienceEnv: 'RESEND_AUDIENCE_ARTICLES_ID' }

export async function applyArticleOptIn({
  email,
  firstName,
  lastName,
  source,
  verified = false,
}: {
  email: string
  firstName?: string
  lastName?: string
  source: OptInSource
  verified?: boolean
}): Promise<OptInResult> {
  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail) {
    return { status: 'error', error: 'missing email' }
  }

  const dryRun = process.env.NEWSLETTER_OPTIN_DRY_RUN === 'true'
  const supabase = getSupabaseAdmin()

  let rejoin = false
  let alreadyTagged = false
  let returning = false
  let leftAll = false
  let resolvedFirstName: string | undefined = firstName
  let resolvedLastName: string | undefined = lastName

  try {
    const { data: existing, error: selectErr } = await supabase
      .from('contacts')
      .select('id, tags, first_name, last_name, unsubscribed')
      .eq('email', normalizedEmail)
      .maybeSingle()
    if (selectErr) throw selectErr

    if (existing) {
      // Inherit first/last name from existing contact when caller did not supply them.
      resolvedFirstName = firstName ?? existing.first_name ?? undefined
      resolvedLastName = lastName ?? existing.last_name ?? undefined

      const currentTags: string[] = Array.isArray(existing.tags) ? existing.tags : []
      // A leave made through a mail app or Resend's page is known only to Resend.
      const isUnsub = existing.unsubscribed === true || (await hasLeftEverything(normalizedEmail)) === true
      alreadyTagged = currentTags.includes(ARTICLE_TAG) && !isUnsub
      rejoin = currentTags.includes(ARTICLE_TAG) && isUnsub

      if (alreadyTagged) {
        return { status: 'already-subscribed' }
      }
      if (isUnsub && !verified) {
        await sendWelcomeBack(normalizedEmail, resolvedFirstName, dryRun)
        return { status: 'rejoin-confirm-sent' }
      }
      returning = await leftThisListBefore(supabase, normalizedEmail, 'articles')

      leftAll = isUnsub
      const mergedTags = tagsAfterJoin(currentTags, ARTICLE_TAG, isUnsub)
      const updates: Record<string, unknown> = {
        tags: mergedTags,
        unsubscribed: false,
        unsubscribed_at: null,
      }
      if (firstName && !existing.first_name) updates.first_name = firstName
      if (lastName && !existing.last_name) updates.last_name = lastName

      const { error: updateErr } = await supabase
        .from('contacts')
        .update(updates)
        .eq('id', existing.id)
      if (updateErr) throw updateErr
    } else {
      const { error: insertErr } = await supabase.from('contacts').insert({
        email: normalizedEmail,
        first_name: firstName ?? null,
        last_name: lastName ?? null,
        source_site: 'lanebelone',
        source_form: source,
        tags: [ARTICLE_TAG],
      })
      if (insertErr) throw insertErr
    }
  } catch (err) {
    const m = err instanceof Error ? err.message : 'Unknown error'
    console.error('article opt-in supabase error:', m)
    return { status: 'error', error: m }
  }

  // Only a proven press takes down a leave (src/lib/resend-segments.ts).
  if (!dryRun) {
    const person = { email: normalizedEmail, firstName: resolvedFirstName, lastName: resolvedLastName }
    if (verified) await joinSegment(ARTICLE_SEGMENT, person, leftAll ? otherLists(ARTICLE_TAG) : [])
    else await addToSegment(ARTICLE_SEGMENT, person)
  }

  if (!dryRun) {
    try {
      const token = signEmailToken(normalizedEmail)
      const unsubUrl = `https://www.lanebelone.com/unsubscribe?email=${encodeURIComponent(normalizedEmail)}&token=${token}`
      const leaveUrl = `https://www.lanebelone.com/articles/leave?email=${encodeURIComponent(normalizedEmail)}&token=${token}`
      const template = returning
        ? listWelcomeBackEmail({ list: 'articles', firstName: resolvedFirstName, email: normalizedEmail, leaveUrl })
        : articleWelcomeEmail({ firstName: resolvedFirstName, email: normalizedEmail, leaveUrl })
      await sendEmail({
        to: normalizedEmail,
        subject: template.subject,
        html: template.html,
        previewText: template.previewText,
        unsubscribeUrl: unsubUrl,
        leave: 'articles',
      })
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Unknown error'
      console.error('article opt-in welcome send error:', m)
    }
  } else {
    console.log(`[article opt-in dry-run] ${normalizedEmail} (source=${source}, rejoin=${rejoin})`)
  }

  return { status: rejoin ? 'unsubscribed-rejoin' : 'subscribed' }
}
