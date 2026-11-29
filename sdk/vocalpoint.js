// The SDK entry point. No dependencies on purpose: the server serves sdk/*.js to browsers under /sdk/, and
// Node 22+ imports these files directly. Methods resolve to the response bodies in docs/API.md, or a Uint8Array
// for downloads; failures throw a VocalPointError.
export { Yarnin, VocalPointError } from './client.js';
export { canonicalize, verifyWebhookSignature, verifyCertificateOffline } from './signatures.js';
export { logLeafHash, merkleRoot, verifyInclusionProof, verifyConsistencyProof, verifyTreeHead, auditLog } from './log.js';
export { presentSdJwt, statusBit } from './vvcp.js';
