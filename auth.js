// Authentication, password hashing, rate limiting, and upload signature checks.
// Uses only Node.js built-ins (crypto) so there are zero extra runtime dependencies.

const crypto = require('node:crypto');

const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 };
const KEYLEN = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, KEYLEN, SCRYPT_OPTS).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  try {
    const expected = Buffer.from(hex, 'hex');
    const actual = crypto.scryptSync(String(password), salt, expected.length, SCRYPT_OPTS);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function generateTempPassword() {
  return crypto.randomBytes(9).toString('base64url');
}

// Per-key window tracking so pruning always respects each bucket's own windowMs.
const buckets = new Map();
let lastPrune = Date.now();

function checkRateLimit(key, maxHits, windowMs) {
  const now = Date.now();
  if (now - lastPrune > 5 * 60_000) {
    for (const [k, entry] of buckets.entries()) {
      const alive = entry.hits.filter(t => now - t < entry.windowMs);
      if (!alive.length) buckets.delete(k);
      else buckets.set(k, { hits: alive, windowMs: entry.windowMs });
    }
    lastPrune = now;
  }
  const existing = buckets.get(key);
  const hits = (existing ? existing.hits : []).filter(t => now - t < windowMs);
  if (hits.length >= maxHits) {
    const retryAfter = Math.ceil((hits[0] + windowMs - now) / 1000);
    return { ok: false, retryAfter: Math.max(1, retryAfter) };
  }
  hits.push(now);
  buckets.set(key, { hits, windowMs });
  return { ok: true, remaining: maxHits - hits.length };
}

function resetRateLimits() {
  buckets.clear();
}

function clientIp(req) {
  // Prefer single proxy header when present, capped in length to prevent memory abuse.
  const realIp = req.headers['x-real-ip'];
  if (realIp) return String(realIp).trim().slice(0, 64);
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim().slice(0, 64);
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

// Magic-byte verification so renamed executables cannot masquerade as documents or images.
function isMostlyText(buf) {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  let suspicious = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0) return false;
    if (b < 7 || (b > 13 && b < 32)) suspicious++;
  }
  return suspicious / Math.max(1, sample.length) < 0.05;
}

function verifyMagicBytes(ext, buf) {
  if (!buf || !buf.length) return false;
  const h = (n) => buf.subarray(0, n);
  switch (ext) {
    case '.pdf':
      return h(5).toString('ascii') === '%PDF-';
    case '.png':
      return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
        && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
    case '.jpg':
    case '.jpeg':
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case '.webp':
      return buf.length >= 12 && h(4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case '.docx':
    case '.xlsx':
    case '.pptx':
      // Office Open XML files are ZIP containers.
      return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
    case '.doc':
    case '.xls':
    case '.ppt':
      // Legacy OLE Compound File or RTF/ZIP exported by office suites.
      return (buf.length >= 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0)
        || (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b)
        || h(5).toString('ascii') === '{\\rtf';
    case '.csv':
    case '.txt':
      return isMostlyText(buf);
    default:
      return false;
  }
}

function isSafeHttpsUrl(raw) {
  if (!raw) return true;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function embedVideoUrl(raw) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.hostname.includes('youtube.com') && u.searchParams.get('v')) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(u.searchParams.get('v'))}`;
    }
    if (u.hostname === 'youtu.be' && u.pathname.length > 1) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(u.pathname.slice(1).split('/')[0])}`;
    }
    if (u.hostname.includes('loom.com') && u.pathname.startsWith('/share/')) {
      return `https://www.loom.com/embed/${encodeURIComponent(u.pathname.replace('/share/', '').split('/')[0])}`;
    }
    if (u.hostname.includes('vimeo.com')) {
      const m = u.pathname.match(/\/(\d+)/);
      if (m) return `https://player.vimeo.com/video/${m[1]}`;
    }
  } catch {
    return null;
  }
  return null;
}

module.exports = {
  hashPassword,
  verifyPassword,
  randomToken,
  sha256,
  generateTempPassword,
  checkRateLimit,
  resetRateLimits,
  clientIp,
  verifyMagicBytes,
  isSafeHttpsUrl,
  embedVideoUrl
};
