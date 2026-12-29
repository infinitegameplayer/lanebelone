'use client'

import { useEffect, useId, useState } from 'react'
import { submitSignup, thanksFor } from '@/lib/form-signup'
import { markSubscribed } from '@/lib/bottom-bar'
import { umamiTrack } from '@/lib/umami'

const ARTICLES_LIST = 'lanebelone-articles'

const inputStyle: React.CSSProperties = {
  width: '100%',
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: '8px',
  color: '#f5f0e8',
  fontFamily: "'Inter', system-ui, sans-serif",
  fontSize: '0.95rem',
  padding: '0.7rem 1rem',
  boxSizing: 'border-box',
  outline: 'none',
  transition: 'border-color 0.2s ease',
}

const buttonStyle: React.CSSProperties = {
  display: 'inline-block',
  backgroundImage:
    'linear-gradient(135deg, #c8973a 0%, #f5d88a 45%, #d4a040 65%, #c8973a 100%)',
  backgroundSize: '220% 100%',
  backgroundPosition: 'right center',
  color: '#0f1a12',
  fontFamily: "'Inter', system-ui, sans-serif",
  fontSize: '0.875rem',
  fontWeight: 500,
  letterSpacing: '0.07em',
  textTransform: 'uppercase',
  padding: '0.75rem 1.75rem',
  borderRadius: '8px',
  border: 'none',
  cursor: 'pointer',
  transition: 'background-position 0.5s ease, box-shadow 0.3s ease, transform 0.2s ease',
  marginTop: '0.5rem',
  width: 'auto',
  WebkitAppearance: 'none',
  appearance: 'none',
}

const placeholderStyleId = 'kingdom-articles-form-placeholder-style'

export default function ArticlesSubscribeForm() {
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [openedAt] = useState(() => Date.now())
  const uid = useId()
  const [status, setStatus] = useState<'idle' | 'submitting' | 'submitted' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [listStatus, setListStatus] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (typeof document === 'undefined') return
    if (document.getElementById(placeholderStyleId)) return
    const style = document.createElement('style')
    style.id = placeholderStyleId
    style.textContent = `
      .kingdom-articles-input::placeholder, .kingdom-articles-input::-webkit-input-placeholder {
        color: rgba(245,240,232,0.45);
      }
      .kingdom-articles-input:focus { border-color: rgba(201,168,76,0.5) !important; }
      .kingdom-articles-button:hover {
        background-position: left center !important;
        box-shadow: 0 4px 18px rgba(245,216,138,0.18);
        transform: translateY(-1px);
      }
      .kingdom-articles-honeypot { position: absolute; left: -10000px; top: auto; width: 1px; height: 1px; overflow: hidden; }
    `
    document.head.appendChild(style)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (status === 'submitting') return
    if (!email.trim()) {
      setErrorMessage('Please enter your email.')
      setStatus('error')
      return
    }
    setStatus('submitting')
    setErrorMessage('')

    try {
      const landed = await submitSignup(ARTICLES_LIST, email, website, openedAt)
      setListStatus(landed)
      if (landed !== 'held') {
        markSubscribed(window.localStorage, ARTICLES_LIST)
        umamiTrack('article_signup', { path: window.location.pathname })
      }
      setStatus('submitted')
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Unknown error'
      setErrorMessage(m)
      setStatus('error')
    }
  }

  if (status === 'submitted') {
    return (
      <div
        id="subscribe"
        style={{ color: '#f5d88a', fontSize: '0.95rem', lineHeight: 1.6, padding: '1rem 0' }}
      >
        {thanksFor(listStatus)}
      </div>
    )
  }

  return (
    <div id="subscribe">
      <h2
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: '1.5rem',
          color: '#f5f0e8',
          marginBottom: '0.5rem',
        }}
      >
        Get new writing by email
      </h2>
      <p
        style={{
          fontFamily: "'Inter', system-ui, sans-serif",
          fontSize: '0.9rem',
          color: 'rgba(245,240,232,0.55)',
          marginBottom: '1.25rem',
          lineHeight: 1.5,
        }}
      >
        The whole essay, straight to your inbox. Plus a breadcrumb at the end.
      </p>
      <form onSubmit={handleSubmit} noValidate>
        <label className="sr-only" htmlFor={`${uid}-email`}>Your email</label>
        <input
          id={`${uid}-email`}
          aria-describedby={status === 'error' ? `${uid}-error` : undefined}
          className="kingdom-articles-input"
          type="email"
          required
          autoComplete="email"
          placeholder="Your email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={{ ...inputStyle, marginBottom: '0.5rem' }}
        />
        <input
          className="kingdom-articles-honeypot"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          data-bwignore="true"
          data-form-type="other"
          aria-hidden="true"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          name="website"
        />
        {status === 'error' && errorMessage && (
          <div id={`${uid}-error`} role="alert" style={{ color: 'rgba(220,80,80,0.85)', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
            {errorMessage}
          </div>
        )}
        <button
          type="submit"
          className="kingdom-articles-button"
          disabled={status === 'submitting'}
          style={{ ...buttonStyle, opacity: status === 'submitting' ? 0.6 : 1 }}
        >
          {status === 'submitting' ? 'Subscribing...' : 'Subscribe'}
        </button>
      </form>
    </div>
  )
}
