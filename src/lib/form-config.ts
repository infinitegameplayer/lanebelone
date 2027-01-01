// Native Kingdom form configuration. Keyed by formName, mirrors the SQHQ
// pattern so both sites write to the same Kingdom Supabase data layer.
export type SourceSite = 'sqhq' | 'lanebelone' | 'igos' | 'direct' | 'hubspot_migrated'

export type NativeFormConfig = {
  sourceSite: SourceSite
  sourceForm: string
  contactTag?: string
  // Newsletter opt-in posture for this form.
  //   'implicit'         — calling the form is the consent. Helper fires on every submit.
  //   'explicit-checkbox'— helper fires only when submitBody.newsletterConsent === true.
  //   undefined          — form has no newsletter opt-in surface.
  // The applyNewsletterOptIn helper owns the personal_subscriber tag,
  // Resend audience add and welcome email.
  newsletterOptIn?: 'implicit' | 'explicit-checkbox'
  // Which list the opt-in applies to. Defaults to 'personal' when absent.
  list?: 'personal' | 'article'
  // True when someone marked unsubscribed who asks for the list here gets the
  // welcome-back email. Without it they get nothing. Every form here with a list
  // carries it, the speaking form included (King-ruled 2027-01-01).
  offersWayBack?: boolean
  allowedOrigins: string[]
}

// Both host forms stay listed on purpose. This is an inbound origin allowlist,
// not an outbound link, so it accepts whatever a browser actually sends. The
// bare domain 308s to www, and a request can still originate from it.
// A 2026-07-29 www-normalization pass collapsed these into a duplicate. Do not.
const LANEBELONE_ORIGINS = ['https://www.lanebelone.com', 'https://lanebelone.com']

export const FORM_CONFIG_BY_NAME: Record<string, NativeFormConfig> = {
  'lanebelone-newsletter': {
    sourceSite: 'lanebelone',
    sourceForm: 'newsletter_signup',
    newsletterOptIn: 'implicit',
    offersWayBack: true,
    allowedOrigins: LANEBELONE_ORIGINS,
  },
  'lanebelone-articles': {
    sourceSite: 'lanebelone',
    sourceForm: 'articles_signup',
    newsletterOptIn: 'implicit',
    list: 'article',
    offersWayBack: true,
    allowedOrigins: LANEBELONE_ORIGINS,
  },
  'lanebelone-contact': {
    sourceSite: 'lanebelone',
    sourceForm: 'general_contact',
    contactTag: 'lanebelone_inquiry',
    newsletterOptIn: 'explicit-checkbox',
    offersWayBack: true,
    allowedOrigins: LANEBELONE_ORIGINS,
  },
  'lanebelone-speaking': {
    sourceSite: 'lanebelone',
    sourceForm: 'speaking_inquiry',
    contactTag: 'speaking_inquirer',
    newsletterOptIn: 'explicit-checkbox',
    offersWayBack: true,
    allowedOrigins: LANEBELONE_ORIGINS,
  },
}

export function lookupNativeFormConfig(formName: string): NativeFormConfig | undefined {
  return FORM_CONFIG_BY_NAME[formName]
}
