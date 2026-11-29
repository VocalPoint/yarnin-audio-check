#!/usr/bin/env node
// vp-verify: checks Yarnin Voice Passports, public records, the transparency log and audio hashes without
// trusting Yarnin's answer. One file, no dependencies, Node.js 22 or newer. Documentation: docs/VERIFY.md.
//
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Yarnin
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
// to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
// copyright notice and this permission notice shall be included in all copies or substantial portions of the
// Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
// LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
// SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
// OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
// DEALINGS IN THE SOFTWARE.
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

export const DEFAULT_ISSUER = 'https://api.yarnin.ca';
export const EXIT = { verified: 0, invalid: 1, revoked: 2, no_record: 3, error: 4 };
const USAGE = `vp-verify: independent checks of Yarnin credentials and records

  vp-verify passport <file> [--issuer <url>] [--keys <file>] [--offline]
      A Voice Passport (.vpassport.json, the JSON download or a compact JWS): issuer, signature against the
      issuer's published keys (or a pinned key file), schema, expiry, status lists, log receipt, signed tree head.
  vp-verify record <id> [--issuer <url>] [--keys <file>]
      A public record: the signed tree head, every event's inclusion proof and leaf hash, the order of events.
  vp-verify log --from <tree head> --to <tree head|latest> [--issuer <url>] [--keys <file>]
      Two signed tree heads (files, or tree sizes to fetch) and the proof that the later log contains the earlier.
  vp-verify checkpoint <file> --key <verifier key>
      A checkpoint in the C2SP signed-note format against its Ed25519 verifier key.
  vp-verify audio <file> [--issuer <url>]
      Prints the file's SHA-256 and asks whether that exact file is registered. The file is not uploaded.

--issuer   the issuer you trust (default ${DEFAULT_ISSUER}); a passport naming another issuer is refused
--keys     a saved copy of /api/keys/history or /.well-known/jwks.json, to verify without asking the issuer for keys
--offline  no network: signature, schema, expiry and receipt only (needs --keys); status is not checked
Exit codes: 0 verified, 1 invalid, 2 revoked or suspended, 3 no record, 4 could not check (usage, network).`;

// ---- hashing and encoding ----
const sha256 = (...parts) => crypto.createHash('sha256').update(Buffer.concat(parts.map((p) => Buffer.from(p)))).digest();
const hex = (b) => Buffer.from(b).toString('hex');
const unhex = (s) => Buffer.from(String(s), 'hex');
const decodePart = (part) => { try { return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')); } catch { return null; } };

// JSON Canonicalization Scheme (RFC 8785): the bytes Yarnin signs and hashes.
export function canonicalize(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalize(v === undefined ? null : v)).join(',')}]`;
  return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(',')}}`;
}

// ---- RFC 9162 Merkle tree ----
export const leafHash = (entry) => hex(sha256(Buffer.from([0]), Buffer.from(canonicalize(entry), 'utf8')));
const nodeHash = (l, r) => sha256(Buffer.from([1]), l, r);

export function verifyInclusion({ leafHash: leaf, index, treeSize, auditPath }, rootHash) {
  if (!(index >= 0 && index < treeSize)) return false;
  let fn = index, sn = treeSize - 1, r = unhex(leaf);
  for (const p of auditPath.map(unhex)) {
    if (sn === 0) return false;
    if ((fn & 1) === 1 || fn === sn) { r = nodeHash(p, r); while ((fn & 1) === 0 && fn !== 0) { fn >>= 1; sn >>= 1; } } else r = nodeHash(r, p);
    fn >>= 1; sn >>= 1;
  }
  return sn === 0 && hex(r) === String(rootHash).toLowerCase();
}

export function verifyConsistency(size1, size2, proof, root1, root2) {
  if (size1 === size2) return proof.length === 0 && root1 === root2;
  if (!(size1 >= 1 && size1 < size2)) return false;
  let path = proof.map(unhex);
  if ((size1 & (size1 - 1)) === 0) path = [unhex(root1), ...path];
  if (!path.length) return false;
  let fn = size1 - 1, sn = size2 - 1;
  while ((fn & 1) === 1) { fn >>= 1; sn >>= 1; }
  let fr = path[0], sr = path[0];
  for (const c of path.slice(1)) {
    if (sn === 0) return false;
    if ((fn & 1) === 1 || fn === sn) { fr = nodeHash(c, fr); sr = nodeHash(c, sr); while ((fn & 1) === 0 && fn !== 0) { fn >>= 1; sn >>= 1; } } else sr = nodeHash(sr, c);
    fn >>= 1; sn >>= 1;
  }
  return hex(fr) === root1 && hex(sr) === root2 && sn === 0;
}

// ---- keys and signatures ----
const seconds = (iso) => (iso ? Math.floor(Date.parse(iso) / 1000) : undefined);

// A JWKS ({ keys: [jwk + nbf/exp] }) or the key history ({ keys: [{ kid, publicJwk, validFrom, validTo, status }] }).
export function readKeys(doc) {
  const list = Array.isArray(doc) ? doc : doc?.keys;
  if (!Array.isArray(list)) throw new Error('The key file is neither a JWKS nor a key history');
  return list.map((k) => (k.publicJwk ? { kid: k.kid, jwk: k.publicJwk, nbf: seconds(k.validFrom), exp: seconds(k.validTo), revoked: k.status === 'revoked' }
    : { kid: k.kid, jwk: k, nbf: k.nbf, exp: k.exp, revoked: false }));
}

const ALGS = {
  ES256: { is: (j) => j.kty === 'EC' && j.crv === 'P-256', verify: (data, key, sig) => crypto.verify('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, sig) },
  EdDSA: { is: (j) => j.kty === 'OKP' && j.crv === 'Ed25519', verify: (data, key, sig) => crypto.verify(null, data, key, sig) },
};

// Never throws. The algorithm comes from the published key, never from the token; a key only vouches for tokens
// signed inside its validity window (the header's iat), and a revoked key for none.
export function verifyJws(jws, keys, { typ = null } = {}) {
  try {
    const [h, p, s] = String(jws).split('.');
    const header = decodePart(h || '');
    if (!header || !p || !s) return { valid: false, reason: 'malformed' };
    const key = keys.find((k) => k.kid === String(header.kid || '').split('#').pop());
    if (!key) return { valid: false, header, reason: 'unknown_key' };
    if (key.revoked) return { valid: false, header, reason: 'key_revoked' };
    const alg = Object.keys(ALGS).find((a) => ALGS[a].is(key.jwk));
    if (!alg || header.alg !== alg) return { valid: false, header, reason: 'invalid_signature' };
    if (typ && header.typ !== typ) return { valid: false, header, reason: 'wrong_type' };
    const iat = header.iat;
    if (Number.isFinite(iat) && ((key.nbf !== undefined && iat < key.nbf - 60) || (key.exp !== undefined && iat > key.exp + 60))) return { valid: false, header, reason: 'key_not_valid_at_signing' };
    const { kty, crv, x, y } = key.jwk;
    const valid = ALGS[alg].verify(Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: { kty, crv, x, ...(y ? { y } : {}) }, format: 'jwk' }), Buffer.from(s, 'base64url'));
    return valid ? { valid, header, payload: decodePart(p), key } : { valid, header, reason: 'invalid_signature' };
  } catch { return { valid: false, reason: 'invalid_signature' }; }
}

// The signed fields of a tree head are exactly these five; cosignatures ride beside them.
export function verifyTreeHead(head, keys) {
  const r = verifyJws(head?.jws, keys, { typ: 'vocalpoint-sth+jwt' });
  const { type, log, treeSize, rootHash, timestamp } = head || {};
  return r.valid && canonicalize(r.payload) === canonicalize({ type, log, treeSize, rootHash, timestamp });
}

// A C2SP signed note (https://c2sp.org/signed-note) holding a checkpoint: origin, tree size, base64 root hash.
export function verifyCheckpointNote(text, verifierKey) {
  const [, name, idHex, keyB64] = /^([^+]+)\+([0-9a-f]{8})\+(.+)$/.exec(String(verifierKey)) || [];
  const key = Buffer.from(keyB64 || '', 'base64');
  const at = text.indexOf('\n\n');
  if (at === -1 || key[0] !== 1 || key.length !== 33) return null;
  const body = text.slice(0, at + 1), [origin, size, root] = body.split('\n');
  const line = text.slice(at + 2).split('\n').find((l) => l.startsWith(`— ${name} `));
  const sig = line && Buffer.from(line.slice(name.length + 3), 'base64');
  if (!sig || hex(sig.subarray(0, 4)) !== idHex || hex(sha256(Buffer.from(`${name}\n`), Buffer.from([1]), key.subarray(1)).subarray(0, 4)) !== idHex) return null;
  const publicKey = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key.subarray(1).toString('base64url') }, format: 'jwk' });
  return crypto.verify(null, Buffer.from(body, 'utf8'), publicKey, sig.subarray(4)) ? { origin, treeSize: Number(size), rootHash: hex(Buffer.from(root, 'base64')) } : null;
}

// One credential's bit in a W3C Bitstring Status List credential (a signed vc+jwt).
export function statusBit(listJwt, index, keys) {
  const r = verifyJws(String(listJwt).trim(), keys, { typ: 'vc+jwt' });
  if (!r.valid) return null;
  const bits = zlib.gunzipSync(Buffer.from(String(r.payload.credentialSubject.encodedList).slice(1), 'base64url'));
  return (bits[index >> 3] >> (7 - (index & 7))) & 1;
}

// ---- passport ----
// The compact JWS and what came with it, from any of the downloads.
export function readPassport(text) {
  const t = String(text).trim();
  if (!t.startsWith('{')) return { jws: t };
  const o = JSON.parse(t);
  if (o.credential?.jws) return { jws: o.credential.jws, bundle: o };
  return { jws: o.jws, claimedPayload: o.payload };
}

const idOf = (payload) => (typeof payload?.id === 'string' ? payload.id.split('/').pop() : null);
const issuerOf = (payload) => (typeof payload?.issuer === 'string' ? payload.issuer : payload?.issuer?.id);
const TYPES = ['VerifiableCredential', 'VoiceAuthorshipCertificate'];

function checkReceipt(receipt, id, keys) {
  const e = receipt.entry;
  if (e?.type !== 'certificate.issued' || e.certificate !== id) return 'the receipt is for another entry';
  if (leafHash(e) !== receipt.leafHash) return 'the log entry does not hash to the receipt\'s leaf';
  const head = receipt.treeHead;
  if (!verifyInclusion({ leafHash: receipt.leafHash, index: receipt.logIndex, treeSize: receipt.inclusion.treeSize, auditPath: receipt.inclusion.auditPath }, head.rootHash)
    || receipt.inclusion.treeSize !== head.treeSize) return 'the inclusion proof does not lead to the tree head';
  return verifyTreeHead(head, keys) ? null : 'the tree head\'s signature does not verify';
}

// Status from the issuer's signed lists (fetched from the trusted issuer only, whatever the credential names).
async function checkStatus(payload, keys, { issuer, fetchText }) {
  const found = [];
  for (const entry of payload.credentialStatus || []) {
    if (new URL(entry.statusListCredential).origin !== new URL(issuer).origin) return { error: 'a status list is not on the issuer\'s address' };
    const bit = statusBit(await fetchText(entry.statusListCredential), Number(entry.statusListIndex), keys);
    if (bit === null) return { error: 'a status list\'s signature does not verify' };
    if (bit) found.push(entry.statusPurpose === 'revocation' ? 'revoked' : 'suspended');
  }
  return { found, checked: (payload.credentialStatus || []).length > 0 };
}

// keys: readKeys(...) of the issuer you trust. issuer: its address. fetchText: null when offline.
export async function verifyPassport(text, { keys, issuer = DEFAULT_ISSUER, fetchText = null }) {
  const done = (state, reasons, extra = {}) => ({ state, reasons, ...extra });
  let input;
  try { input = readPassport(text); } catch { return done('invalid', ['malformed']); }
  const claimed = decodePart(String(input.jws || '').split('.')[1] || '');
  if (!claimed) return done('invalid', ['malformed']);
  const r = verifyJws(input.jws, keys, { typ: 'vc+jwt' });
  if (!r.valid) return done('invalid', [r.reason === 'unknown_key' && issuerOf(claimed) !== issuer ? 'unknown_issuer' : r.reason], { id: idOf(claimed) });
  const p = r.payload, id = idOf(p), about = { id, issuer: issuerOf(p), issuedAt: p.validFrom, keyId: r.key.kid, subject: p.credentialSubject?.displayName, voice: p.credentialSubject?.voice?.name };
  if (!TYPES.every((t) => Array.isArray(p.type) && p.type.includes(t)) || !id || !p.validFrom || !p.credentialSubject) return done('invalid', ['unsupported_credential'], about);
  if (input.claimedPayload && canonicalize(input.claimedPayload) !== canonicalize(p)) return done('invalid', ['tampered'], about);
  if (p.validUntil && Date.parse(p.validUntil) < Date.now()) return done('invalid', ['expired'], about);
  const receiptProblem = input.bundle?.receipt ? checkReceipt(input.bundle.receipt, id, keys) : null;
  if (receiptProblem) return done('invalid', ['receipt_invalid'], { ...about, detail: receiptProblem });
  const receipt = input.bundle?.receipt ? 'verified' : 'not_present';
  if (!fetchText) return done('verified', [], { ...about, receipt, status: 'not_checked' });
  const status = await checkStatus(p, keys, { issuer, fetchText });
  if (status.error) return done('invalid', ['status_list_invalid'], { ...about, detail: status.error });
  return done(status.found.length ? 'revoked' : 'verified', status.found, { ...about, receipt, status: status.checked ? 'checked' : 'no_status_list' });
}

// ---- public record ----
// record: the body of GET /api/records/:id. entries: Map(logIndex -> log entry) fetched from the public log, or null.
export function verifyRecord(record, keys, entries = null) {
  const problems = [], head = record?.integrity?.treeHead;
  if (!head || !verifyTreeHead(head, keys)) problems.push('the tree head\'s signature does not verify');
  let last = -1, lastAt = '';
  for (const e of record?.events || []) {
    if (e.logIndex <= last) problems.push(`event ${e.logIndex} is out of order`);
    if (e.at < lastAt) problems.push(`event ${e.logIndex} is dated before the one above it`);
    last = e.logIndex; lastAt = e.at;
    if (!head || e.inclusion.treeSize !== head.treeSize || !verifyInclusion({ leafHash: e.leafHash, index: e.logIndex, treeSize: e.inclusion.treeSize, auditPath: e.inclusion.auditPath }, head.rootHash)) {
      problems.push(`event ${e.logIndex} is not proven to be in the log`);
    }
    const entry = entries?.get(e.logIndex);
    if (entries && (!entry || leafHash(entry) !== e.leafHash)) problems.push(`event ${e.logIndex} does not match the log entry at that index`);
    else if (entry && entry.at !== e.at) problems.push(`event ${e.logIndex} shows another time than the log entry`);
  }
  const status = record?.credential?.status;
  return { state: problems.length ? 'invalid' : ['revoked', 'suspended'].includes(status) ? 'revoked' : 'verified', problems, events: (record?.events || []).length, status };
}

// ---- network ----
async function get(url, as = 'json') {
  const res = await fetch(url, { headers: { Accept: as === 'json' ? 'application/json' : '*/*' }, signal: AbortSignal.timeout(20000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return as === 'json' ? res.json() : res.text();
}

async function loadKeys(flags, issuer) {
  if (flags.keys) return readKeys(JSON.parse(fs.readFileSync(flags.keys, 'utf8')));
  if (flags.offline) throw new Error('--offline needs --keys <file>');
  return readKeys(await get(`${issuer}/api/keys/history`).catch(() => null) || await get(`${issuer}/.well-known/jwks.json`));
}

async function logEntries(issuer, indexes) {
  const out = new Map();
  if (!indexes.length) return out;
  for (let start = Math.min(...indexes); start <= Math.max(...indexes); start += 1000) {
    const page = await get(`${issuer}/api/log/entries?start=${start}&end=${Math.min(start + 1000, Math.max(...indexes) + 1)}`);
    for (const e of page.entries) out.set(e.index, e.entry);
  }
  return out;
}

// ---- commands ----
const say = (lines) => console.log(lines.filter(Boolean).join('\n'));

async function passportCommand([file], flags, issuer) {
  if (!file) throw new Error('Usage: vp-verify passport <file>');
  const keys = await loadKeys(flags, issuer);
  const r = await verifyPassport(fs.readFileSync(file, 'utf8'), { keys, issuer, fetchText: flags.offline ? null : (url) => get(url, 'text') });
  say([`Voice Passport ${r.id || '(unreadable)'}: ${r.state.toUpperCase()}${r.reasons.length ? ` (${r.reasons.join(', ')})` : ''}`,
    r.issuer && `  issuer        ${r.issuer}`, r.keyId && `  signing key   ${r.keyId}`, r.issuedAt && `  issued        ${r.issuedAt}`,
    r.subject && `  certified to  ${r.subject} (voice: ${r.voice})`, r.receipt && `  log receipt   ${r.receipt}`, r.status && `  status lists  ${r.status}`, r.detail && `  detail        ${r.detail}`,
    r.state === 'verified' && '  This shows Yarnin issued the passport and that it is unchanged. It is not a licence to use the voice.']);
  return EXIT[r.state];
}

async function recordCommand([id], flags, issuer) {
  if (!id) throw new Error('Usage: vp-verify record <record or passport id>');
  const record = await get(`${issuer}/api/records/${encodeURIComponent(id)}?audio=1`);
  if (!record) { say([`Record ${id}: NO RECORD (the issuer has no public record under this id)`]); return EXIT.no_record; }
  const r = verifyRecord(record, await loadKeys(flags, issuer), await logEntries(issuer, record.events.map((e) => e.logIndex)));
  say([`Record ${record.record.id} (passport ${record.record.passportId}): ${r.state.toUpperCase()}`, `  credential status  ${r.status}`,
    `  events checked     ${r.events} (history: ${record.record.history}), tree size ${record.integrity.treeHead.treeSize}`, ...r.problems.map((p) => `  PROBLEM: ${p}`)]);
  return EXIT[r.state];
}

async function treeHeadOf(value, issuer) {
  if (value !== 'latest' && fs.existsSync(String(value))) return JSON.parse(fs.readFileSync(value, 'utf8'));
  return get(`${issuer}/api/log/sth${value === 'latest' ? '' : `?treeSize=${Number(value)}`}`);
}

async function logCommand(args, flags, issuer) {
  if (!flags.from) throw new Error('Usage: vp-verify log --from <tree head file or size> --to <tree head file, size or latest>');
  const keys = await loadKeys(flags, issuer);
  const [from, to] = [await treeHeadOf(flags.from, issuer), await treeHeadOf(flags.to || 'latest', issuer)];
  const problems = [!verifyTreeHead(from, keys) && 'the earlier tree head\'s signature does not verify', !verifyTreeHead(to, keys) && 'the later tree head\'s signature does not verify'].filter(Boolean);
  if (from.treeSize > to.treeSize) problems.push(`the log shrank from ${from.treeSize} to ${to.treeSize} entries`);
  else {
    const proof = await get(`${issuer}/api/log/proof/consistency?first=${from.treeSize}&second=${to.treeSize}`);
    if (!proof || !verifyConsistency(from.treeSize, to.treeSize, proof.proof, from.rootHash, to.rootHash)) problems.push('the later log does NOT contain the earlier one: entries were changed, removed or reordered');
  }
  say([`Log ${from.treeSize} -> ${to.treeSize} entries: ${problems.length ? 'INVALID' : 'VERIFIED (append-only between these two signed tree heads)'}`, ...problems.map((p) => `  PROBLEM: ${p}`)]);
  return problems.length ? EXIT.invalid : EXIT.verified;
}

function checkpointCommand([file], flags) {
  if (!file || !flags.key) throw new Error('Usage: vp-verify checkpoint <file> --key <verifier key>');
  const c = verifyCheckpointNote(fs.readFileSync(file, 'utf8'), flags.key);
  say([c ? `Checkpoint VERIFIED: ${c.origin}, ${c.treeSize} entries, root ${c.rootHash}` : 'Checkpoint INVALID: the signature does not verify with this key']);
  return c ? EXIT.verified : EXIT.invalid;
}

async function audioCommand([file], flags, issuer) {
  if (!file) throw new Error('Usage: vp-verify audio <file>');
  const digest = hex(sha256(fs.readFileSync(file)));
  const res = await fetch(`${issuer}/api/verify/file-hash`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sha256: digest }), signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`The issuer answered ${res.status}`);
  const r = await res.json();
  say([`SHA-256 ${digest}`, `Audio file: ${r.state.replace('_', ' ').toUpperCase()}${r.match ? ` (${r.match} match)` : ''}`, ...r.claims.map((c) => `  + ${c.text}`), ...r.notClaimed.map((c) => `  - ${c.text}`),
    r.provenance?.record && `  record: ${r.provenance.record.url}`]);
  return EXIT[r.state] ?? EXIT.error;
}

function parse(argv) {
  const args = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { args.push(argv[i]); continue; }
    const name = argv[i].slice(2);
    flags[name] = name === 'offline' || name === 'help' ? true : argv[++i];
  }
  return { args, flags };
}

const COMMANDS = { passport: passportCommand, record: recordCommand, log: logCommand, checkpoint: checkpointCommand, audio: audioCommand };

export async function main(argv) {
  const { args, flags } = parse(argv);
  const command = COMMANDS[args[0]];
  if (!command || flags.help) { console.log(USAGE); return command ? 0 : EXIT.error; }
  try {
    return await command(args.slice(1), flags, String(flags.issuer || DEFAULT_ISSUER).replace(/\/+$/, ''));
  } catch (e) { console.error(`vp-verify: ${e.message}`); return EXIT.error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
