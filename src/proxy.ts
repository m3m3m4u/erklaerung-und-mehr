import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import crypto from 'crypto';
import { resolveLegacyRedirect } from './lib/redirect-resolver';
import bucharenaMap from './lib/bucharena-map.json';
import h5pCorrectionFiles from './lib/h5p-correction-files.json';
import { isReviewedH5PId } from './lib/reviewed-h5p';

const correctedH5PPaths = new Set(h5pCorrectionFiles);

const AUTH_SECRET = process.env.AUTH_SECRET || 'eum-secret-k7p2xN8wLqR3mT5vY9uJ4sA6bC1dE0fG';
const SESSION_COOKIE = 'eum_session';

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
    return NextResponse.rewrite(url);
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

    return NextResponse.rewrite(url, {
      request: { headers: requestHeaders },
    });
  }

  // Rewritten to a local static path (e.g. /h5p-core/ in public/)
  if (legacyRewritten) {
    return NextResponse.rewrite(url);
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

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|favicon\\.png|icon\\.png|apple-touch-icon\\.png|images/|api/).*)',
  ],
};
