import type { Metadata } from 'next'
import { AnalyticsChoice } from '@/components/AnalyticsChoice'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'Privacy policy for lanebelone.com: how we collect, use and protect your information.',
  alternates: {
    canonical: 'https://www.lanebelone.com/privacy',
    types: {
      'application/rss+xml': 'https://www.lanebelone.com/rss.xml',
      'text/markdown': 'https://www.lanebelone.com/markdown/privacy',
    },
  },
  openGraph: {
    type: 'website',
    siteName: 'Lane Belone',
    locale: 'en_US',
    title: 'Privacy Policy · Lane Belone',
    description: 'Privacy policy for lanebelone.com: how we collect, use and protect your information.',
    url: 'https://www.lanebelone.com/privacy',
    images: ['https://www.lanebelone.com/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Privacy Policy · Lane Belone',
    description: 'Privacy policy for lanebelone.com: how we collect, use and protect your information.',
    images: ['https://www.lanebelone.com/opengraph-image'],
  },
}

export default function PrivacyPage() {
  return (
    <section className="section pt-40">
      <div className="max-w-2xl">
        <h1 className="text-4xl md:text-5xl mb-4" style={{ fontFamily: 'var(--font-display)' }}>
          Privacy Policy
        </h1>
        <p className="text-parchment/40 text-sm mb-12" style={{ fontFamily: 'var(--font-body)' }}>
          Effective date: January 2027
        </p>

        <div className="flex flex-col gap-10 text-parchment/70 leading-relaxed" style={{ fontFamily: 'var(--font-body)' }}>
          <div>
            <h2 className="text-xl text-parchment/90 mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              What we collect
            </h2>
            <p>
              When you submit an inquiry through our contact form, we collect the information you provide: your name, email address and the content of your message. This information is used solely to respond to your inquiry and assess whether there is a good fit for working together.
            </p>
          </div>

          <div>
            <h2 className="text-xl text-parchment/90 mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              Cookies and analytics
            </h2>
            <p>
              This site uses Umami and PostHog to understand how people find and use it: pages viewed, clicks and, in PostHog, recordings of how a page is used, with everything typed into a form masked. PostHog keeps an identifier in your browser. Umami sets no cookies. The site also keeps a short note in your browser of how you first arrived (a link&apos;s campaign tags and the site that sent you) for up to a year, and passes it along when you follow a link to sidequesthq.co or infinitegameos.io. When you write to us or sign up, we keep how you arrived with what you sent, so we can see how people find us. Neither tool runs on the email preferences page. We do not sell or share analytics data with third parties.
            </p>
            <p className="mt-3">
              Our server also keeps a short record of each page request: the page, the time, the kind of software that asked for it (a browser, a search engine or an AI agent), the browser family, the site that linked to it, the country and a marker that changes every day. The same marker is used on lanebelone.com, sidequesthq.co and infinitegameos.io, so a path between the three sites can be counted within a day. The record holds no name or email, but if your email is linked to your analytics activity, we could match the two by the time of a visit. That link is made on sidequesthq.co when you buy or sign up, and on infinitegameos.io when you sign up. Our own database keeps no IP address. In its place we keep a marker that changes every day. We keep each record for no more than a year. After 90 days we remove the country and the marker from visits by people.
            </p>
          </div>

          <div>
            <h2 className="text-xl text-parchment/90 mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              Your choice
            </h2>
            <p>
              You can turn analytics off here. That stops Umami and PostHog in this browser and clears the identifier and the note of how you first arrived. It doesn&apos;t reach what was recorded before. If your browser sends Global Privacy Control, analytics is already off.
            </p>
            <p className="mt-3 mb-4">
              The choice stays in this browser and covers this site. sidequesthq.co and infinitegameos.io each have their own switch. The short server record described above keeps running, since it holds no name or email.
            </p>
            <AnalyticsChoice />
          </div>

          <div>
            <h2 className="text-xl text-parchment/90 mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              Contact form data
            </h2>
            <p>
              Inquiry form submissions are stored in our own database and used to manage our communication with you. If you tick the box to keep in touch, your email also joins that list. A message that looks automated is marked as possible spam. A person reads it before anything is sent.
            </p>
          </div>

          <div>
            <h2 className="text-xl text-parchment/90 mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              Who handles it for us
            </h2>
            <p>
              A few companies handle information for us so the site can work. Vercel hosts the site, and its bot check reads details of your browser when you send a form, to tell a person from a script. Supabase hosts our database. Resend sends our emails and keeps your name and email address if you join a list. Umami and PostHog provide the analytics described above. Each of them can see your IP address when your browser reaches it.
            </p>
          </div>

          <div>
            <h2 className="text-xl text-parchment/90 mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              We do not sell your data
            </h2>
            <p>
              We do not sell, rent or share your personal information with any third party for marketing purposes.
            </p>
          </div>

          <div>
            <h2 className="text-xl text-parchment/90 mb-3" style={{ fontFamily: 'var(--font-display)' }}>
              Contact
            </h2>
            <p>
              If you have questions about this privacy policy or how your data is handled, you can reach us at{' '}
              <a href="mailto:howdy@lanebelone.com" className="underline underline-offset-4 text-parchment/80 hover:text-parchment transition-colors">
                howdy@lanebelone.com
              </a>.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
