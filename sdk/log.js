import { textEncoder, bytesToHex, hexToBytes, concat, subtle } from './bytes.js';
import { canonicalize, verifyCertificateOffline } from './signatures.js';

// Transparency log: RFC 6962 / RFC 9162 Merkle tree hashes and proofs.
const sha256Bytes = async (...parts) => new Uint8Array(await subtle().digest('SHA-256', concat(...parts)));
const nodeHash = (left, right) => sha256Bytes(Uint8Array.of(1), left, right);

export async function logLeafHash(entry) {
  return bytesToHex(await sha256Bytes(Uint8Array.of(0), textEncoder.encode(canonicalize(entry))));
}

export async function merkleRoot(leafHexes) {
  const leaves = leafHexes.map(hexToBytes);
  const subtree = async (lo, hi) => {
    const n = hi - lo;
    if (n === 0) return sha256Bytes();
    if (n === 1) return leaves[lo];
    let k = 1;
    while (k * 2 < n) k *= 2;
    return nodeHash(await subtree(lo, lo + k), await subtree(lo + k, hi));
  };
  return bytesToHex(await subtree(0, leaves.length));
}

// The bit-walking below follows the verification algorithms of RFC 9162 sections 2.1.3.2 and 2.1.4.2.
export async function verifyInclusionProof({ leafHash, index, treeSize, auditPath }, rootHash) {
  if (!(index >= 0 && index < treeSize)) return false;
  let fn = index, sn = treeSize - 1, r = hexToBytes(leafHash);
  for (const p of auditPath.map(hexToBytes)) {
    if (sn === 0) return false;
    if ((fn & 1) === 1 || fn === sn) {
      r = await nodeHash(p, r);
      while ((fn & 1) === 0 && fn !== 0) { fn >>= 1; sn >>= 1; }
    } else r = await nodeHash(r, p);
    fn >>= 1; sn >>= 1;
  }
  return sn === 0 && bytesToHex(r) === String(rootHash).toLowerCase();
}

export async function verifyConsistencyProof(size1, size2, proof, root1, root2) {
  if (size1 === size2) return proof.length === 0 && root1 === root2;
  if (!(size1 >= 1 && size1 < size2)) return false;
  let path = proof.map(hexToBytes);
  if ((size1 & (size1 - 1)) === 0) path = [hexToBytes(root1), ...path];
  if (!path.length) return false;
  let fn = size1 - 1, sn = size2 - 1;
  while ((fn & 1) === 1) { fn >>= 1; sn >>= 1; }
  let fr = path[0], sr = path[0];
  for (const c of path.slice(1)) {
    if (sn === 0) return false;
    if ((fn & 1) === 1 || fn === sn) {
      fr = await nodeHash(c, fr); sr = await nodeHash(c, sr);
      while ((fn & 1) === 0 && fn !== 0) { fn >>= 1; sn >>= 1; }
    } else sr = await nodeHash(sr, c);
    fn >>= 1; sn >>= 1;
  }
  return bytesToHex(fr) === root1 && bytesToHex(sr) === root2 && sn === 0;
}

// Only the signed fields: a tree head also carries witnesses' cosignatures, which are signed by them, not by
// Yarnin (docs/API.md §P).
export async function verifyTreeHead(sth, jwks) {
  if (typeof sth?.jws !== 'string') return false;
  const { type, log, treeSize, rootHash, timestamp } = sth;
  return verifyCertificateOffline({ payload: { type, log, treeSize, rootHash, timestamp }, jws: sth.jws }, jwks);
}

async function auditEntries(client, sth, problems) {
  const leaves = [];
  const counts = {};
  for (let start = 0; start < sth.treeSize; start += 1000) {
    const { entries } = await client.log.entries({ start, end: Math.min(sth.treeSize, start + 1000) });
    for (const e of entries) {
      if (e.index !== leaves.length) problems.push(`entry ${e.index} is out of order`);
      const hash = await logLeafHash(e.entry);
      if (hash !== e.leafHash) problems.push(`entry ${e.index} does not hash to its leaf`);
      leaves.push(hash);
      counts[e.entry.type] = (counts[e.entry.type] || 0) + 1;
    }
  }
  if (leaves.length !== sth.treeSize) problems.push(`expected ${sth.treeSize} entries, got ${leaves.length}`);
  else if ((await merkleRoot(leaves)) !== sth.rootHash) problems.push('the entries do not rebuild the signed root hash');
  return counts;
}

async function consistencyProblem(client, previous, sth, jwks) {
  if (!(await verifyTreeHead(previous, jwks))) return 'the previous tree head does not verify';
  if (previous.treeSize > sth.treeSize) return `the log shrank from ${previous.treeSize} to ${sth.treeSize} entries`;
  const { proof } = await client.log.consistency(previous.treeSize, sth.treeSize);
  const consistent = await verifyConsistencyProof(previous.treeSize, sth.treeSize, proof, previous.rootHash, sth.rootHash);
  return consistent ? null : 'the log is NOT consistent with the previous tree head: past entries were changed or removed';
}

// Audits the whole public log without trusting the server. Given a tree head kept from an earlier audit, it also
// proves that no past entry was changed or removed since.
export async function auditLog(client, { previous = null } = {}) {
  const problems = [];
  const [sth, jwks] = await Promise.all([client.log.treeHead(), client.meta.jwks()]);
  if (!(await verifyTreeHead(sth, jwks))) problems.push('the signed tree head does not verify against the published keys');
  const counts = await auditEntries(client, sth, problems);
  const inconsistency = previous && await consistencyProblem(client, previous, sth, jwks);
  if (inconsistency) problems.push(inconsistency);
  return { ok: problems.length === 0, treeSize: sth.treeSize, rootHash: sth.rootHash, treeHead: sth, problems, counts };
}
