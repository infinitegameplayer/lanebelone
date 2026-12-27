import type { Metadata } from 'next'
import { PERSON_ID } from '@/lib/identity'
import Image from 'next/image'
import SectionReveal from '@/components/SectionReveal'
import NewsletterForm from '@/components/NewsletterForm'
import { LANE_BIO, aboutStory, isLinkedPara, type Para } from '@/lib/page-data'

export const metadata: Metadata = {
  title: {
    absolute: 'About Lane Belone | Writer on the Infinite Game',
  },
  description: LANE_BIO,
  alternates: {
    canonical: 'https://www.lanebelone.com/about',
    types: {
      'text/markdown': 'https://www.lanebelone.com/markdown/about',
      'application/rss+xml': 'https://www.lanebelone.com/rss.xml',
    },
  },
  openGraph: {
    type: 'website',
    siteName: 'Lane Belone',
    locale: 'en_US',
    title: 'About Lane Belone | Writer on the Infinite Game',
    description: LANE_BIO,
    url: 'https://www.lanebelone.com/about',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'About Lane Belone | Writer on the Infinite Game',
    description: LANE_BIO,
  },
}

const profilePageJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'ProfilePage',
  mainEntity: { '@id': PERSON_ID },
  url: 'https://www.lanebelone.com/about',
  name: 'About Lane Belone',
  description: LANE_BIO,
}

const breadcrumbJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.lanebelone.com' },
    { '@type': 'ListItem', position: 2, name: 'About', item: 'https://www.lanebelone.com/about' },
  ],
}

function renderPara(para: Para, key: number) {
  if (!isLinkedPara(para)) {
    return <p key={key}>{para}</p>
  }
  return (
    <p key={key}>
      {para.before}
      <a href={para.linkHref} className="underline underline-offset-4 transition-colors" style={{ color: 'rgba(232, 228, 240, 0.85)' }}>
        {para.linkLabel}
      </a>
      {para.after}
      {para.second && (
        <>
          <a href={para.second.linkHref} className="underline underline-offset-4 transition-colors" style={{ color: 'rgba(232, 228, 240, 0.85)' }}>
            {para.second.linkLabel}
          </a>
          {para.second.after}
        </>
      )}
    </p>
  )
}

export default function AboutPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(profilePageJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {/* Hero portrait */}
      <section className="relative min-h-[65vh] flex flex-col justify-end overflow-hidden">
        <Image
          src="/images/lane-machu-picchu-rotated.webp"
          alt="Lane Belone at Machu Picchu"
          fill
          className="object-cover about-hero-img"
          quality={100}
          priority
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-linear-to-t from-forest-900 via-forest-900/50 to-transparent" />
        <div className="relative z-10 section pb-16 pt-40">
          <h1
            className="hero-line hero-line-1 text-5xl md:text-7xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Lane Belone
          </h1>
        </div>
      </section>

      {/* Opening — two-column with portrait */}
      <section className="section">
        <SectionReveal>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-start">
            <div className="flex flex-col gap-6 leading-relaxed" style={{ fontFamily: 'var(--font-body)' }}>
              <p className="text-xl md:text-2xl text-parchment/90 leading-relaxed md:leading-8" style={{ fontFamily: 'var(--font-display)' }}>
                Lane Belone is a writer on the Infinite Game, a former Green Beret
                and co-author of <em>Unleash Your Humble Alpha</em>. His work centers
                on the <a href="https://www.sidequesthq.co/infinite-player" className="underline underline-offset-4 transition-colors" style={{ color: 'rgba(232, 228, 240, 0.85)' }}>Infinite Player</a>, the player underneath every role. At Side
                Quest HQ he builds <a href="https://www.sidequesthq.co/products/the-alive-life" className="underline underline-offset-4 transition-colors" style={{ color: 'rgba(232, 228, 240, 0.85)' }}>The Alive Life</a>, <a href="https://www.sidequesthq.co/products/the-alive-business" className="underline underline-offset-4 transition-colors" style={{ color: 'rgba(232, 228, 240, 0.85)' }}>The Alive Business</a> and the playbooks, and at
                Infinite Game OS he keeps an open library of the ideas beneath them.
              </p>
              <p className="text-parchment/70">
                My work orbits a simple question: how can I flow with aliveness, the emerging energy that moves through me when an idea or a moment feels exciting and true to me, and allow the &ldquo;success&rdquo; to be the byproduct? In retrospect, that question has (often) silently been answered in every chapter of my story. It sent me to Germany. It led me into Special Forces. It brought me to Peru, to Panama, to mountain retreats and deep conversations on many continents. It keeps asking.
              </p>
              <p className="text-parchment/70">
                The through-line has always been the same. I&apos;m a curious explorer at heart, finding harmony in the co-creation of ideas, and telling the story of what happened along the way.
              </p>
            </div>

            {/* Portrait */}
            <div className="relative h-80 md:h-[480px] rounded-[8px] overflow-hidden">
              <Image
                src="/images/lane-headshot-collared.webp"
                alt="Lane Belone"
                fill
                className="object-cover object-top"
                sizes="(max-width: 768px) 100vw, 50vw"
              />
            </div>
          </div>
        </SectionReveal>
      </section>

      {/* Story sections derived from page-data */}
      {aboutStory.map((section) => (
        <section key={section.heading} className="section border-t border-white/5">
          <SectionReveal>
            <div className="max-w-2xl flex flex-col gap-6 text-parchment/70 leading-relaxed" style={{ fontFamily: 'var(--font-body)' }}>
              <h2 className="text-2xl md:text-3xl text-parchment/50 mb-2" style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic' }}>
                {section.heading}
              </h2>
              {section.paras.map((para, i) => renderPara(para, i))}
              {section.signature && (
                <p className="text-parchment/60" style={{ fontFamily: 'var(--font-display)' }}>
                  {section.signature}
                </p>
              )}
              {section.tagline && (
                <p className="text-parchment/50 italic" style={{ fontFamily: 'var(--font-display)' }}>
                  {section.tagline}
                </p>
              )}
            </div>
          </SectionReveal>
        </section>
      ))}

      {/* Cross-links */}
      <section className="section border-t border-white/5">
        <SectionReveal>
          <p className="text-parchment/60 leading-relaxed mb-8" style={{ fontFamily: 'var(--font-body)' }}>
            A few doors from here, if you&apos;d like to keep exploring.
          </p>
          <div className="flex flex-col md:flex-row gap-8 md:gap-16 items-start">
            <div>
              <p className="text-parchment/50 text-sm mb-3" style={{ fontFamily: 'var(--font-body)' }}>
                The writing
              </p>
              <a
                href="/blog"
                className="btn-ghost"
              >
                Read the writing &rarr;
              </a>
              <p className="text-parchment/40 text-sm mt-3" style={{ fontFamily: 'var(--font-body)' }}>
                Or <a href="https://lanebelone.substack.com/" className="underline underline-offset-4 hover:text-parchment transition-colors" target="_blank" rel="noopener noreferrer">by email</a>
              </p>
            </div>
            <div>
              <p className="text-parchment/50 text-sm mb-3" style={{ fontFamily: 'var(--font-body)' }}>
                Bring this to your audience
              </p>
              <a href="/speaking" className="btn-ghost">
                Invite me to speak &rarr;
              </a>
            </div>
            <div>
              <p className="text-parchment/50 text-sm mb-3" style={{ fontFamily: 'var(--font-body)' }}>
                Start a conversation
              </p>
              <a href="mailto:howdy@lanebelone.com" className="btn-ghost">
                Reach out &rarr;
              </a>
            </div>
          </div>
        </SectionReveal>
      </section>

      {/* Stay connected — the personal list */}
      <section id="stay-connected" className="section border-t border-white/5">
        <SectionReveal>
          <div className="max-w-xl">
            <h2 className="text-2xl md:text-3xl text-parchment/50 mb-3" style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic' }}>
              Stay connected
            </h2>
            <p className="text-parchment/70 leading-relaxed mb-6" style={{ fontFamily: 'var(--font-body)' }}>
              If the story resonated, this is the personal list. Updates and fresh ideas, the kind you&rsquo;ll actually open.
            </p>
            <NewsletterForm />
            <p className="text-parchment/40 text-xs mt-10" style={{ fontFamily: 'var(--font-body)' }}>
              Search visibility for this site is checked with the{' '}
              <a href="https://brave.com/search/api/" className="underline underline-offset-4 hover:text-parchment transition-colors" target="_blank" rel="noopener noreferrer">Brave Search API</a>.
            </p>
          </div>
        </SectionReveal>
      </section>
    </>
  )
}
