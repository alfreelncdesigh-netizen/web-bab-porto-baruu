import type { IncomingMessage, ServerResponse } from 'http';
import { isAdminAuthorized } from './httpHelpers.js';

export interface HotlinkCheckResult {
  allowed: boolean;
  reason?: string;
  corsOrigin?: string;
}

const AI_STUDIO_HOST_REGEX = /^(?:ais-(?:dev|pre)-[^.]+\.[^/]*run\.app|aistudio\.google\.com|.*\.googleusercontent\.com)$/i;
const VERCEL_APP_HOST_REGEX = /^[a-z0-9-]+\.vercel\.app$/i;

function normalizeHostname(rawHost?: string | null): string {
  if (!rawHost) return '';
  const first = rawHost.split(',')[0].trim().toLowerCase();
  if (!first) return '';
  if (first.startsWith('[')) {
    const end = first.indexOf(']');
    return end !== -1 ? first.slice(0, end + 1) : first;
  }
  return first.split(':')[0];
}

function getRequestHostnames(req: IncomingMessage): Set<string> {
  const hosts = new Set<string>([
    'alfreelncdesign.vercel.app',
    'localhost',
    '127.0.0.1',
    '[::1]',
  ]);

  const headerHost = normalizeHostname(
    (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host
  );
  if (headerHost) hosts.add(headerHost);

  const envUrls = [
    process.env.PUBLIC_URL,
    process.env.VITE_APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '',
  ];

  for (const val of envUrls) {
    if (!val) continue;
    try {
      const parsed = new URL(val.startsWith('http') ? val : `https://${val}`);
      if (parsed.hostname) hosts.add(parsed.hostname.toLowerCase());
    } catch {
      const clean = normalizeHostname(val);
      if (clean) hosts.add(clean);
    }
  }

  const extra = process.env.ALLOWED_HOTLINK_DOMAINS || '';
  for (const domain of extra.split(',')) {
    const clean = normalizeHostname(domain);
    if (clean) hosts.add(clean);
  }

  return hosts;
}

function isAllowedHostname(hostname: string, allowedHosts: Set<string>): boolean {
  if (!hostname) return false;
  const lower = hostname.toLowerCase();
  if (allowedHosts.has(lower)) return true;
  if (VERCEL_APP_HOST_REGEX.test(lower)) return true;
  if (AI_STUDIO_HOST_REGEX.test(lower)) return true;
  if (lower.endsWith('.run.app')) return true;
  return false;
}

function extractUrlOriginAndHost(rawUrl?: string | null): { origin: string; host: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return {
      origin: parsed.origin,
      host: parsed.hostname.toLowerCase(),
    };
  } catch {
    return null;
  }
}

export function evaluateHotlinkRequest(req: IncomingMessage): HotlinkCheckResult {
  const allowedHosts = getRequestHostnames(req);
  const originHeader = Array.isArray(req.headers.origin) ? req.headers.origin[0] : req.headers.origin;
  const refererHeader = Array.isArray(req.headers.referer) ? req.headers.referer[0] : req.headers.referer;
  const secFetchSiteRaw = Array.isArray(req.headers['sec-fetch-site'])
    ? req.headers['sec-fetch-site'][0]
    : req.headers['sec-fetch-site'];
  const secFetchSite = String(secFetchSiteRaw || '').toLowerCase().trim();

  const originInfo = extractUrlOriginAndHost(originHeader);
  const refererInfo = extractUrlOriginAndHost(refererHeader);
  const corsOrigin = originInfo && isAllowedHostname(originInfo.host, allowedHosts)
    ? originInfo.origin
    : undefined;

  if (isAdminAuthorized(req as any)) {
    return { allowed: true, corsOrigin };
  }

  if (originHeader && (!originInfo || !isAllowedHostname(originInfo.host, allowedHosts))) {
    return {
      allowed: false,
      reason: 'Origin situs eksternal tidak diizinkan (Hotlink Protection).',
    };
  }

  if (refererHeader && (!refererInfo || !isAllowedHostname(refererInfo.host, allowedHosts))) {
    return {
      allowed: false,
      reason: 'Hotlink dari situs lain diblokir oleh kebijakan keamanan.',
    };
  }

  if (secFetchSite === 'cross-site') {
    const verifiedByAllowedOriginOrReferer =
      (originInfo && isAllowedHostname(originInfo.host, allowedHosts)) ||
      (refererInfo && isAllowedHostname(refererInfo.host, allowedHosts));
    if (!verifiedByAllowedOriginOrReferer) {
      return {
        allowed: false,
        reason: 'Cross-site image embedding diblokir (Hotlink Protection).',
      };
    }
  }

  return {
    allowed: true,
    corsOrigin,
  };
}

export function applyHotlinkProtectionHeaders(
  res: ServerResponse,
  corsOrigin?: string
): void {
  res.setHeader('Vary', 'Origin, Referer, Sec-Fetch-Site');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('X-Hotlink-Protection', 'active');
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  }
}
