const enc = encodeURIComponent;

export function licencesApi({ get, bytes, post }) {
  const licence = (id, rest = '') => `/api/licences/${enc(id)}${rest}`;
  return {
    create: (body) => post('/api/licences', body),
    list: (query = {}) => get('/api/licences', query),
    get: (id) => get(licence(id)),
    acceptAgreement: (id, typedName) => post(licence(id, '/accept-agreement'), { typedName }),
    approve: (id) => post(licence(id, '/approve')),
    decline: (id, reason) => post(licence(id, '/decline'), { reason }),
    cancel: (id) => post(licence(id, '/cancel')),
    agreementPdf: (id) => bytes(licence(id, '/agreement.pdf')),
    proofPack: (id) => get(licence(id, '/proof-pack')),
    // The licence passport: a signed record of the licence to take to another platform.
    // format: undefined (the passport), 'vc' (W3C Verifiable Credential), 'odrl' or 'c2pa'.
    passport: (id, format) => get(licence(id, '/passport'), format ? { format } : undefined),
    checkPassport: (credential) => post('/api/licence-passports/check', { credential }),
    usage: (id) => get(licence(id, '/usage')),
    engines: (id) => get(licence(id, '/engines')),
    topUp: (id, chars) => post(licence(id, '/top-up'), { chars }),
    review: (id, review) => post(licence(id, '/review'), review),
    refunds: (id) => get(licence(id, '/refunds')),
  };
}

export function generationApis({ get, post, upload }, r) {
  const generation = (id, rest = '') => `/api/generations/${enc(id)}${rest}`;
  return {
    orders: { refund: (orderId, reason) => post(`/api/orders/${enc(orderId)}/refund`, { reason }) },
    generations: {
      // engine: one of GET /api/licences/:id/engines; without it the voice's own engine speaks.
      create: (licenceId, text, { engine } = {}) => post(`/api/licences/${enc(licenceId)}/generations`, engine ? { text, engine } : { text }),
      list: (licenceId) => get(`/api/licences/${enc(licenceId)}/generations`),
      get: (id) => get(generation(id)),
      manifest: (id) => get(generation(id, '/manifest')),
      flag: (id, reason) => post(generation(id, '/flag'), { reason }),
      // File URLs are signed, so no credentials are sent with them.
      download: (url) => r('GET', url, { as: 'bytes', noAuth: true }),
    },
    verify: {
      audio: (wavBytes, { detail = false, deep = false } = {}) => upload('/api/verify/audio', wavBytes, { detail: detail ? 1 : undefined, deep: deep ? 1 : undefined }),
      // A link to one recording on a host the server approved; outside: also ask OpenAI (SynthID), as with ?outside=1.
      url: (url, { outside = false } = {}) => post('/api/verify/url', { url, ...(outside ? { outside: true } : {}) }),
      sources: () => get('/api/verify/sources'),
      report: (body) => post('/api/reports', body),
    },
    log: {
      treeHead: (treeSize) => get('/api/log/sth', { treeSize }),
      entries: (query = {}) => get('/api/log/entries', query),
      inclusion: (index, treeSize) => get('/api/log/proof/inclusion', { index, treeSize }),
      consistency: (first, second) => get('/api/log/proof/consistency', { first, second }),
      receipt: (index) => get(`/api/log/receipt/${enc(index)}`),
      // Every tree head ever signed, the registered witnesses, and a witness's cosignature (docs/API.md §P).
      checkpoints: (limit) => get('/api/log/checkpoints', { limit }),
      witnesses: () => get('/api/log/witnesses'),
      cosign: (treeSize, jws) => post('/api/log/cosign', { treeSize, jws }),
    },
  };
}
