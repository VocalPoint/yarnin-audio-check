const enc = encodeURIComponent;

// Royalties in one place (owner), and the partner API an engine calls with its partner key.
export function royaltiesApi({ get, bytes, post, put, del }) {
  return {
    statement: () => get('/api/royalties'),
    record: (body) => post('/api/royalties/reports', body),
    remove: (reportId) => del(`/api/royalties/reports/${enc(reportId)}`),
    csv: () => bytes('/api/royalties/statement.csv'),
    // Live content using your voices, and what is unlicensed after a buyer's licence lapsed.
    voiceContent: () => get('/api/me/voice-content'),
    // Your hourly rate (the rate calculator): { incomeCents, hoursPerYear } works it out at your share.
    rate: () => get('/api/me/rate'),
    setRate: (body) => put('/api/me/rate', body),
    // Royalties forever (an owner option) and the heirs who receive royalties after the owner's death.
    forever: () => get('/api/me/royalties-forever'),
    buyForever: (returnPath) => post('/api/me/royalties-forever', returnPath ? { returnPath } : {}),
    estate: () => get('/api/me/estate'),
    saveEstate: (body) => put('/api/me/estate', body),
    estateClaim: (token) => get(`/api/estate-claims/${enc(token)}`),
    claimEstate: (token) => post(`/api/estate-claims/${enc(token)}/claim`),
  };
}

export function partnerApi(r) {
  const call = (method, path, body, more = {}) => r(method, path, { body, noAuth: true, ...more, headers: { 'X-Partner-Key': r.partnerKey(), ...more.headers } });
  return {
    clearance: (certificateId) => call('GET', `/api/partner/v1/voices/${enc(certificateId)}`),
    // Before cloning an uploaded voice: is it a certified voice, and may it be cloned? The answer has a signed receipt.
    rightsCheck: (audio, query = {}) => call('POST', '/api/partner/v1/rights-check', undefined, { audio, query }),
    reportUsage: (body) => call('POST', '/api/partner/v1/usage', body),
    reports: () => call('GET', '/api/partner/v1/usage'),
  };
}
