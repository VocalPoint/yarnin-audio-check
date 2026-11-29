import { textEncoder, toBytes, bytesToHex, utf8, concat, base64UrlToBytes, subtle } from './bytes.js';

// Compares every byte, so the time taken does not reveal where a forged signature first differs.
function constantTimeEqual(a, b) {
  const x = textEncoder.encode(a);
  const y = textEncoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// JSON Canonicalization Scheme (RFC 8785): the exact bytes the server signs.
export function canonicalize(value) {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('JCS cannot represent NaN or Infinity');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return '[' + value.map((v) => (v === undefined ? 'null' : canonicalize(v))).join(',') + ']';
  if (typeof value !== 'object') throw new TypeError('JCS cannot represent a value of type ' + typeof value);
  if (typeof value.toJSON === 'function') return canonicalize(value.toJSON());
  const members = Object.keys(value).sort()
    .filter((key) => !['undefined', 'function', 'symbol'].includes(typeof value[key]))
    .map((key) => JSON.stringify(key) + ':' + canonicalize(value[key]));
  return '{' + members.join(',') + '}';
}

// X-Yarnin-Signature: t=<unix seconds>,v1=<hex>[,v1=<hex>...]
function parseSignatureHeader(header) {
  if (typeof header !== 'string' || !header) return null;
  let timestamp = null;
  const signatures = [];
  for (const part of header.split(',')) {
    const eq = part.indexOf('=');
    if (eq < 1) return null;
    const [key, val] = [part.slice(0, eq).trim(), part.slice(eq + 1).trim()];
    if (key === 't' && !/^\d{1,15}$/.test(val)) return null;
    if (key === 'v1' && !/^[0-9a-fA-F]{64}$/.test(val)) return null;
    if (key === 't') timestamp = Number(val);
    if (key === 'v1') signatures.push(val.toLowerCase());
  }
  return timestamp === null || !signatures.length ? null : { timestamp, signatures };
}

async function hmacHex(secret, timestamp, rawBody) {
  const data = concat(textEncoder.encode(`${timestamp}.`), toBytes(rawBody));
  const key = await subtle().importKey('raw', textEncoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return bytesToHex(new Uint8Array(await subtle().sign('HMAC', key, data)));
}

// Pass the body exactly as received (before JSON.parse). The timestamp is inside the signed bytes and must be
// within toleranceSeconds of now, which blocks replays of old deliveries.
export async function verifyWebhookSignature({ rawBody, header, secret, toleranceSeconds = 300, now }) {
  const parsed = parseSignatureHeader(header);
  if (typeof secret !== 'string' || !secret || rawBody == null || !parsed) return false;
  let expected;
  try {
    expected = await hmacHex(secret, parsed.timestamp, rawBody);
  } catch {
    return false;
  }
  const matches = parsed.signatures.map((sig) => constantTimeEqual(sig, expected)).includes(true);
  const current = typeof now === 'number' ? now : Math.floor(Date.now() / 1000);
  return matches && Math.abs(current - parsed.timestamp) <= toleranceSeconds;
}

function findKey(jwks, kid) {
  const keys = Array.isArray(jwks) ? jwks : Array.isArray(jwks?.keys) ? jwks.keys : [];
  const jwk = keys.find((k) => k && k.kid === kid);
  return jwk && jwk.kty === 'EC' && jwk.crv === 'P-256' ? jwk : null;
}

// Checks the ES256 compact JWS against the JWKS without trusting the server's verdict, and that the signed bytes
// are exactly the canonical form of `payload`, so a payload edited after signing fails.
export async function verifyCertificateOffline(credential, jwks) {
  try {
    const { payload, jws } = credential || {};
    if (!payload || typeof payload !== 'object' || typeof jws !== 'string') return false;
    const parts = jws.split('.');
    if (parts.length !== 3 || parts.some((p) => !p)) return false;
    const header = JSON.parse(utf8(base64UrlToBytes(parts[0])));
    const jwk = header?.alg === 'ES256' && typeof header.kid === 'string' && findKey(jwks, header.kid);
    const signature = base64UrlToBytes(parts[2]);
    if (!jwk || signature.length !== 64) return false;
    const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
    const key = await subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, algorithm, false, ['verify']);
    const signed = await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, textEncoder.encode(`${parts[0]}.${parts[1]}`));
    return signed && utf8(base64UrlToBytes(parts[1])) === canonicalize(payload);
  } catch {
    return false;
  }
}
