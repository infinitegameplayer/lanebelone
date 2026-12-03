import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'
import { buildCsp, isNonceRoute } from '@/lib/csp'
import { logPageRequest } from '@/lib/agent-log/writer'

// The proxy does two separate jobs.
//
// 1. The agent log (Agent Visit Log plan, step 8, 2026-12-03). Every matched
//    page request is handed to logPageRequest(), which records which software
//    read which page, never the IP address, and does its work in waitUntil
//    after the response. It is wrapped on its own: it never alters the request
//    or the response, and a throw inside it is caught here and the request
//    passes.
//
// 2. Nonce CSP for the pages that already render on every request (each one is
//    force-dynamic), where isNonceRoute() in src/lib/csp.ts is true. Next reads
//    the nonce out of the request's CSP header and stamps it on its own inline
//    and framework scripts. The scripts those load (Next chunks, BotID's
//    challenge script, Umami, the PostHog recorder) come from 'self' or the
//    listed hosts. No 'strict-dynamic': it would trust any script created
//    through the DOM, inline ones included. Every other path passes through
//    untouched: the prerendered pages carry hashes from next.config.ts and stay
//    static. Development adds 'unsafe-eval' because React rebuilds server error
//    stacks with eval there.
export function proxy(request: NextRequest, event?: NextFetchEvent) {
  try {
    logPageRequest(request, event)
  } catch {
    // The log only watches; a failure in it never reaches the visitor.
  }

  if (!isNonceRoute(request.nextUrl.pathname)) {
    return NextResponse.next()
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const csp = buildCsp([
    `'nonce-${nonce}'`,
    ...(process.env.NODE_ENV === 'development' ? ["'unsafe-eval'"] : []),
  ])

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('Content-Security-Policy', csp)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('Content-Security-Policy', csp)
  return response
}

// Matcher values must be literals. Every path except the API, build output,
// the markdown handler (the proxy runs before rewrites, so it sees the page
// path an agent asked for) and static asset files, with Next's prefetches left
// out by their own headers. Agent discovery files (.txt, .md, .xml) are
// reached; src/lib/agent-log/discovery.ts lists them and its matcher.test.ts
// holds them. Redirected requests never reach the proxy (redirects run first).
export const config = {
  matcher: [
    {
      source: '/((?!api/|_next/|markdown(?:/|$)|.*\\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|css|js|mjs|map)$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
        { type: 'header', key: 'sec-purpose', value: '.*prefetch.*' },
      ],
    },
  ],
}
