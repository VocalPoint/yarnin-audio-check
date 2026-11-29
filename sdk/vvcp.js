// Offline helpers for VVCP credentials (docs/VVCP.md §7): nothing here calls Yarnin.

// The holder keeps only the disclosures they choose (RFC 9901): claims is a list of claim names, e.g. ['voice_language'].
export function presentSdJwt(sdJwt, claims = []) {
  const [jwt, ...rest] = String(sdJwt).split('~');
  const keep = rest.filter(Boolean).filter((d) => {
    try { return claims.includes(JSON.parse(atob(d.replace(/-/g, '+').replace(/_/g, '/')))[1]); } catch { return false; }
  });
  return `${[jwt, ...keep].join('~')}~`;
}

// One certificate's bit in a W3C Bitstring Status List's encodedList ("u" + base64url of the GZIP-compressed bits).
export async function statusBit(encodedList, index) {
  const b64 = String(encodedList).slice(1).replace(/-/g, '+').replace(/_/g, '/');
  const packed = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new globalThis.DecompressionStream('gzip'));
  const bits = new Uint8Array(await new Response(stream).arrayBuffer());
  return (bits[index >> 3] >> (7 - (index & 7))) & 1;
}
