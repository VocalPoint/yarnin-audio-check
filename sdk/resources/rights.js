const enc = encodeURIComponent;

export function rightsApis({ get, bytes, post, patch, upload }, r) {
  return {
    auditions: {
      create: (audio, meta) => upload('/api/auditions', audio, meta),
      list: () => get('/api/auditions'),
      get: (id) => get(`/api/auditions/${enc(id)}`),
      update: (id, body) => patch(`/api/auditions/${enc(id)}`, body),
      revoke: (id) => post(`/api/auditions/${enc(id)}/revoke`),
      // The listener's side: the code goes to { name, email, company? }; accept with { challengeId, code }. Signed-in
      // listeners (needed when the owner requires a verified identity) pass { signedIn: true }.
      open: (publicId) => r('GET', `/api/a/${enc(publicId)}`, { noAuth: true }),
      requestCode: (publicId, body) => r('POST', `/api/a/${enc(publicId)}/code`, { body, noAuth: true }),
      accept: (publicId, { signedIn = false, ...body }) => r('POST', `/api/a/${enc(publicId)}/accept`, { body: { ...body, accept: true }, noAuth: !signedIn }),
      listenAgain: (publicId, listenerToken) => r('GET', `/api/a/${enc(publicId)}/listen`, { noAuth: true, headers: { 'X-Listener-Token': listenerToken } }),
    },
    rightsCheck: {
      audio: (audio, query = {}) => upload('/api/rights-check', audio, query),
    },
    evidencePacks: {
      create: (audio, query = {}) => upload('/api/evidence-packs', audio, query),
      list: () => get('/api/evidence-packs'),
      get: (id) => get(`/api/evidence-packs/${enc(id)}`),
      pdf: (id) => bytes(`/api/evidence-packs/${enc(id)}`, { format: 'pdf' }),
    },
    // Unauthorised use of the owner's voices (docs/API.md §Q).
    alerts: {
      list: (voiceId) => get(`/api/voices/${enc(voiceId)}/alerts`),
      evidencePack: (alertId) => post(`/api/voice-alerts/${enc(alertId)}/evidence-pack`),
      dismiss: (alertId) => post(`/api/voice-alerts/${enc(alertId)}/dismiss`),
    },
  };
}
