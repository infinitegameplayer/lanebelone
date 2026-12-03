import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { NextRequest } from 'next/server'
import { isNonceRoute, NONCE_ROUTES } from '@/lib/csp'
import { proxy } from '@/proxy'

// Every page that renders on each request (force-dynamic) needs the nonce
// policy from src/proxy.ts, because the static policy in next.config.ts holds
// hashes only for the prerendered pages' scripts. A dynamic page left off the
// nonce list gets the static policy, its inline scripts are refused and it
// never comes to life in the browser. That shipped once, in the 2026-11-07
// preview of /articles/join (a scanner probe saw no button), and this test was
// added the same day so it cannot ship again.
//
// Since the Agent Visit Log (step 8, 2026-12-03) the proxy matcher reaches
// every page, so the nonce rule in src/lib/csp.ts, not the matcher, decides
// where the nonce policy goes. This test holds that rule.

const appDir = join(process.cwd(), 'src', 'app')

function routeOf(pageFile: string): string {
  const rel = pageFile.slice(appDir.length).split(sep).slice(0, -1)
  // Route groups like (marketing) do not appear in the URL.
  const parts = rel.filter((p) => p && !(p.startsWith('(') && p.endsWith(')')))
  return '/' + parts.join('/')
}

const pages = (readdirSync(appDir, { recursive: true }) as string[])
  .filter((f) => f.endsWith(`${sep}page.tsx`) || f === 'page.tsx')
  .map((f) => join(appDir, f))
const isDynamic = (f: string) => /export const dynamic = 'force-dynamic'/.test(readFileSync(f, 'utf8'))
const dynamicPages = pages.filter(isDynamic).map(routeOf).filter((r) => !r.includes('['))
const staticPages = pages.filter((f) => !isDynamic(f)).map(routeOf).filter((r) => !r.includes('['))

describe('the nonce policy reaches every server-rendered page', () => {
  it('reads the nonce rule and finds the dynamic pages', () => {
    expect(NONCE_ROUTES.size).toBeGreaterThan(0)
    expect(dynamicPages.length).toBeGreaterThan(5)
  })
  for (const route of dynamicPages) {
    it(`${route} is a nonce route`, () => {
      expect(isNonceRoute(route)).toBe(true)
    })
  }
})

describe('and no prerendered page', () => {
  it('leaves every static page to its hash policy', () => {
    expect(staticPages.length).toBeGreaterThan(5)
    for (const route of staticPages) expect(isNonceRoute(route), route).toBe(false)
  })
})

describe('proxy', () => {
  it('sends the same nonce policy to the renderer and the browser on a nonce route', () => {
    const res = proxy(new NextRequest('https://www.lanebelone.com/articles/join?email=x'))
    const sent = res.headers.get('content-security-policy')!
    expect(sent).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' /)
    expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(sent)
  })

  it('gives a prerendered nonce page its nonce too', () => {
    const res = proxy(new NextRequest('https://www.lanebelone.com/articles/join', { headers: { 'sec-purpose': 'prefetch;prerender' } }))
    expect(res.headers.get('content-security-policy')).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' /)
  })

  it('passes every other page through untouched, so it keeps its hash policy', () => {
    for (const p of ['/', '/about', '/blog', '/llms.txt']) {
      const res = proxy(new NextRequest(`https://www.lanebelone.com${p}`))
      expect(res.headers.get('content-security-policy'), p).toBeNull()
      expect(res.headers.get('x-middleware-request-content-security-policy'), p).toBeNull()
    }
  })
})
