const enc = encodeURIComponent;

// The Yarnin Voice Certification Protocol (docs/VVCP.md, docs/API.md §V).
export function vvcpApis({ get, post, put, bytes }, r) {
  const voice = (id, rest) => `/api/voices/${enc(id)}${rest}`;
  return {
    // Public verification without an account (docs/VERIFY.md, docs/API.md §AF). sdk/vp-verify.mjs checks the same
    // things on your own machine, without trusting these answers.
    publicVerify: {
      fileHash: (sha256) => post('/api/verify/file-hash', { sha256 }),
      // credential: the compact JWS, the JSON download ({ payload, jws }) or the .vpassport.json file's contents.
      credential: (credential) => post('/api/verify/credential', { credential }),
      credentialById: (certificateId) => get(`/api/verify/credential/${enc(certificateId)}`),
      record: (id, query) => get(`/api/records/${enc(id)}`, query),
      keyHistory: () => get('/api/keys/history'),
      checkpoint: (treeSize) => r('GET', '/api/log/checkpoint', { query: { treeSize }, as: 'text' }),
      passport: (certificateId) => get(`/api/certificates/${enc(certificateId)}/passport`),
      setRecordPublic: (voiceId, isPublic) => put(voice(voiceId, '/public-record'), { public: isPublic }),
      // Permission lookups (docs/API.md §AH): voices by name, type or use in plain words; and a yes or no for one
      // voice, one use and one day ({ voice, use, on?, licence?, consent? }), with what the Human Consent Registry says.
      search: (q, query = {}) => get('/api/verify/search', { q, ...query }),
      canUse: (query) => get('/api/verify/can-use', query),
    },
    vvcp: {
      // A session with two dynamic challenges: voices.startSession is the same without them.
      startSession: (voiceId) => post(voice(voiceId, '/sessions'), { challenges: true }),
      showChallenge: (sessionId, promptId) => post(`/api/sessions/${enc(sessionId)}/challenges/${enc(promptId)}`),
      uploadVideo: (sessionId, video) => r('PUT', `/api/sessions/${enc(sessionId)}/video`, { audio: video }),
      reverify: (voiceId) => post(voice(voiceId, '/reverify')),
      assurance: (voiceId) => get(voice(voiceId, '/assurance')),
      consent: (voiceId) => get(voice(voiceId, '/consent')),
      changeConsent: (voiceId, choices) => put(voice(voiceId, '/consent'), choices),
      withdrawConsent: (voiceId, { deleteTemplate = false } = {}) => post(voice(voiceId, '/consent/withdraw'), { confirm: true, deleteTemplate }),
      consentRecord: (publicId) => get(`/api/consent-records/${enc(publicId)}`),
      consentReceiptPdf: (publicId, language = 'en') => bytes(`/api/consent-records/${enc(publicId)}`, { format: 'pdf', language }),
      verifyConsent: (jws) => post('/api/consent-records/verify', { jws }),
      issueSdJwt: (voiceId, holderJwk) => post(voice(voiceId, '/sd-jwt'), holderJwk ? { holderJwk } : {}),
      verifySdJwt: (sdJwt, { aud, nonce } = {}) => post('/api/sd-jwt/verify', { sdJwt, aud, nonce }),
      statusList: (purpose) => get(`/api/status-lists/${enc(purpose)}`, { format: 'json' }),
      // The IETF Token Status List the SD-JWT form points at, as its compact JWT.
      tokenStatusList: () => r('GET', '/api/token-status-list', { as: 'text' }),
      admin: {
        reviews: (status) => get('/api/admin/assurance-reviews', status ? { status } : undefined),
        video: (reviewId) => bytes(`/api/admin/assurance-reviews/${enc(reviewId)}/video`),
        approve: (reviewId, note) => post(`/api/admin/assurance-reviews/${enc(reviewId)}/approve`, note ? { note } : {}),
        reject: (reviewId, reason) => post(`/api/admin/assurance-reviews/${enc(reviewId)}/reject`, { reason }),
        attest: (voiceId, body) => post(`/api/admin/voices/${enc(voiceId)}/attestation`, body),
        recordDeath: (voiceId, note) => post(`/api/admin/voices/${enc(voiceId)}/deceased`, { note }),
      },
    },
  };
}
