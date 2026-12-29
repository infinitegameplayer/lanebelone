// Shared newsletter opt-in helper. Mirror of SQHQ
// (C:\Users\User\sites\sidequesthq\src\lib\newsletter.ts).
// Keep the two in lockstep until a shared `kingdom-forms` package lands.
//
// Routes every consent surface (inquiry-form checkbox, NewsletterForm submit,
// future success-page button on lanebelone surfaces) through a single funnel:
// Supabase tag application, Resend audience eager-add, welcome email from
// howdy@lanebelone.com.

import { Resend } from 'resend'
import { getSupabaseAdmin } from '@/lib/supabase'
import { newsletterWelcomeEmail, articleWelcomeEmail, welcomeBackEmail, listWelcomeBackEmail } from '@/lib/email/templates'
import { leftThisListBefore } from '@/lib/list-return'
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
const AUDIENCE_NAME = 'Personal'

let cachedAudienceId: string | null = null

async function resolveAudienceId(resend: Resend): Promise<string | null> {
  if (cachedAudienceId) return cachedAudienceId
  const overrideId = process.env.RESEND_AUDIENCE_PERSONAL_ID
  if (overrideId) {
    cachedAudienceId = overrideId
    return cachedAudienceId
  }
  try {
    const list = await resend.audiences.list()
    const found = list.data?.data?.find((a) => a.name === AUDIENCE_NAME)
    if (found?.id) {
      cachedAudienceId = found.id
      return cachedAudienceId
    }
  } catch (err) {
    console.error('Resend audiences.list failed:', err instanceof Error ? err.message : err)
  }
  return null
}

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
      const isUnsub = existing.unsubscribed === true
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

      const mergedTags = currentTags.includes(TAG) ? currentTags : [...currentTags, TAG]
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

  if (!dryRun) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY)
      const audienceId = await resolveAudienceId(resend)
      if (audienceId) {
        await resend.contacts.create({
          audienceId,
          email: normalizedEmail,
          firstName: firstName ?? undefined,
          lastName: lastName ?? undefined,
          unsubscribed: false,
        })
        // create leaves an existing contact as it was, so a reader who left and
        // rejoins stayed unsubscribed in Resend until the next reconcile
        // (observed 2026-11-07). update clears it, as flipAudience does.
        const { error: updateError } = await resend.contacts.update({ audienceId, email: normalizedEmail, unsubscribed: false })
        // The SDK returns an API error rather than throwing it, so it is read here.
        if (updateError) console.error('opt-in Resend unsuppress error:', updateError.message)
      } else {
        console.warn('newsletter opt-in: Resend audience id not resolved, skipping eager-add')
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Unknown error'
      if (!/already exists|409/i.test(m)) {
        console.error('newsletter opt-in resend audience error:', m)
      }
    }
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
// Parallel to applyNewsletterOptIn but for the Articles Resend audience.
// Tags the contact as article_subscriber, adds them to the Articles
// audience (inheriting first/last name from existing contact when the
// caller did not supply them), and sends the articleWelcomeEmail.

const ARTICLE_TAG = 'article_subscriber'
const ARTICLE_AUDIENCE_NAME = 'Articles'

let cachedArticleAudienceId: string | null = null

async function resolveArticleAudienceId(resend: Resend): Promise<string | null> {
  if (cachedArticleAudienceId) return cachedArticleAudienceId
  const overrideId = process.env.RESEND_AUDIENCE_ARTICLES_ID
  if (overrideId) {
    cachedArticleAudienceId = overrideId
    return cachedArticleAudienceId
  }
  try {
    const list = await resend.audiences.list()
    const found = list.data?.data?.find((a) => a.name === ARTICLE_AUDIENCE_NAME)
    if (found?.id) {
      cachedArticleAudienceId = found.id
      return cachedArticleAudienceId
    }
  } catch (err) {
    console.error('Resend audiences.list failed (articles):', err instanceof Error ? err.message : err)
  }
  return null
}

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
      const isUnsub = existing.unsubscribed === true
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

      const mergedTags = currentTags.includes(ARTICLE_TAG) ? currentTags : [...currentTags, ARTICLE_TAG]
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

  if (!dryRun) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY)
      const audienceId = await resolveArticleAudienceId(resend)
      if (audienceId) {
        await resend.contacts.create({
          audienceId,
          email: normalizedEmail,
          firstName: resolvedFirstName ?? undefined,
          lastName: resolvedLastName ?? undefined,
          unsubscribed: false,
        })
        // create leaves an existing contact as it was, so a reader who left and
        // rejoins stayed unsubscribed in Resend until the next reconcile
        // (observed 2026-11-07). update clears it, as flipAudience does.
        const { error: updateError } = await resend.contacts.update({ audienceId, email: normalizedEmail, unsubscribed: false })
        // The SDK returns an API error rather than throwing it, so it is read here.
        if (updateError) console.error('opt-in Resend unsuppress error:', updateError.message)
      } else {
        console.warn('article opt-in: Resend audience id not resolved, skipping eager-add')
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Unknown error'
      if (!/already exists|409/i.test(m)) {
        console.error('article opt-in resend audience error:', m)
      }
    }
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
