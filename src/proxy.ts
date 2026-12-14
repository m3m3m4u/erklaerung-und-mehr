import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import crypto from 'crypto';
import { resolveLegacyRedirect } from './lib/redirect-resolver';
import bucharenaMap from './lib/bucharena-map.json';
import h5pCorrectionFiles from './lib/h5p-correction-files.json';
import { isReviewedH5PId } from './lib/reviewed-h5p';
import { allowsMedia, CONSENT_COOKIE } from './lib/consent';

const correctedH5PPaths = new Set(h5pCorrectionFiles);

const AUTH_SECRET = process.env.AUTH_SECRET || 'eum-secret-k7p2xN8wLqR3mT5vY9uJ4sA6bC1dE0fG';
const SESSION_COOKIE = 'eum_session';

// H5P includes older standalone exports whose scripts run inside same-origin
// frames. Stop their external media requests in the browser as well as in React.
const noExternalMedia = [
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "frame-src 'self' blob:",
  "connect-src 'self'",
  "media-src 'self' blob: data:",
  "img-src 'self' data: blob: https://upload.wikimedia.org https://covers.openlibrary.org https://images-na.ssl-images-amazon.com https://m.media-amazon.com",
].join('; ');

function applyMediaPolicy(request: NextRequest, response: NextResponse, pathname: string) {
  const destination = request.headers.get('sec-fetch-dest');
  const isDocument = destination === 'document' || destination === 'iframe' ||
    pathname.endsWith('.html') || !/\.[^/]+$/.test(pathname);
  if (!isDocument || request.headers.has('RSC')) return response;

  // Never share an HTML response whose browser policy depends on a cookie.
  response.headers.set('Cache-Control', 'private, no-store');
  if (!allowsMedia(request.cookies.get(CONSENT_COOKIE)?.value)) {
    response.headers.set('Content-Security-Policy', noExternalMedia);
  }
  return response;
}

function verifySessionCookie(token: string): boolean {
  try {
    const [b64, sig] = token.split('.');
    if (!b64 || !sig) return false;
    const expectedSig = crypto
      .createHmac('sha256', AUTH_SECRET)
      .update(b64)
      .digest('base64url');
    return sig === expectedSig;
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();

  // Legacy WordPress H5P paths -> new Storage Box paths
  // (bucharena HTML files still reference /h5p/libraries/... and /h5p/core/...)
  const legacyH5pPrefixes: Array<[string, string]> = [
    ['/h5p/libraries/', '/h5p-libraries/'],
    ['/h5p/core/', '/h5p-core/'],
    ['/h5p/bucharena/', '/html/bucharena/'],
  ];
  let legacyRewritten = false;
  for (const [from, to] of legacyH5pPrefixes) {
    if (url.pathname.startsWith(from)) {
      url.pathname = to + url.pathname.slice(from.length);
      legacyRewritten = true;
      break;
    }
  }

  // Unreviewed legacy posts still serve the original Bucharena page directly.
  const h5pPost = url.pathname.match(/^\/h5p-(\d+)\/?$/);
  if (h5pPost && !isReviewedH5PId(Number(h5pPost[1]))) {
    const file = (bucharenaMap as Record<string, string>)[h5pPost[1]];
    if (file) url.pathname = '/html/bucharena/' + file;
  }

  // Serve corrected H5P packages and Escape Room slides at their original URLs.
  if (correctedH5PPaths.has(url.pathname)) {
    const correctionPath = url.pathname.startsWith('/h5p-content/')
      ? url.pathname.slice('/h5p-content'.length)
      : url.pathname;
    url.pathname = '/h5p-corrections' + correctionPath;
    return applyMediaPolicy(request, NextResponse.rewrite(url), url.pathname);
  }

  // WebDAV / Hetzner Storage Box rewrites (H5P, html, diagramme_en, diagramme_de, er)
  const webdavPrefixes = [
    '/h5p-content/',
    '/h5p-libraries/',
    '/html/',
    '/diagramme_en/',
    '/diagramme_de/',
    '/er/',
  ];
  if (webdavPrefixes.some((prefix) => url.pathname.startsWith(prefix))) {
    const requestHeaders = new Headers(request.headers);
    // Basic Auth Header für Hetzner (u328723-sub9:Kreuzgasse10@)
    requestHeaders.set('Authorization', 'Basic dTMyODcyMy1zdWI5OktyZXV6Z2Fzc2UxMEA=');

    url.hostname = 'u328723-sub9.your-storagebox.de';
    url.port = '443';
    url.protocol = 'https:';

    const response = NextResponse.rewrite(url, {
      request: { headers: requestHeaders },
    });
    return applyMediaPolicy(request, response, url.pathname);
  }

  // Rewritten to a local static path (e.g. /h5p-core/ in public/)
  if (legacyRewritten) {
    return applyMediaPolicy(request, NextResponse.rewrite(url), url.pathname);
  }

  // Protect dashboard, student progress, and admin pages
  const protectedPaths = ['/dashboard', '/mein-fortschritt', '/admin'];
  const isProtected = protectedPaths.some((p) => url.pathname.startsWith(p));

  if (isProtected) {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    if (!token || !verifySessionCookie(token)) {
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }

  // Legacy SQL Database 301 Redirects
  const redirectTarget = resolveLegacyRedirect(url.pathname, url.searchParams);
  if (redirectTarget) {
    if (redirectTarget.startsWith('http://') || redirectTarget.startsWith('https://')) {
      return NextResponse.redirect(new URL(redirectTarget), 301);
    }
    const targetUrl = new URL(redirectTarget, request.url);
    return NextResponse.redirect(targetUrl, 301);
  }

  return applyMediaPolicy(request, NextResponse.next(), url.pathname);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|favicon\\.png|icon\\.png|apple-touch-icon\\.png|images/|api/).*)',
  ],
};
