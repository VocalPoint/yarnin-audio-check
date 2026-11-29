// Byte helpers avoid Buffer so they run in browsers too.
export const textEncoder = new TextEncoder();

export function toBytes(value) {
  if (typeof value === 'string') return textEncoder.encode(value);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  throw new TypeError('Expected a string, Uint8Array or ArrayBuffer');
}

export const bytesToHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const hexToBytes = (hex) => Uint8Array.from(String(hex).match(/../g) || [], (b) => parseInt(b, 16));
export const utf8 = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
export const concat = (...parts) => new Uint8Array(parts.flatMap((p) => [...p]));

export function base64UrlToBytes(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('Invalid base64url');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export function subtle() {
  if (!globalThis.crypto?.subtle) throw new Error('WebCrypto is not available (browsers need https or localhost)');
  return globalThis.crypto.subtle;
}
