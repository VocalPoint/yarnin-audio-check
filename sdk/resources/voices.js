const enc = encodeURIComponent;

export function voicesApi({ get, post, put, patch, del }, r) {
  const voice = (id, rest = '') => `/api/voices/${enc(id)}${rest}`;
  return {
    create: (body) => post('/api/voices', body),
    list: () => get('/api/voices'),
    get: (id) => get(voice(id)),
    update: (id, body) => patch(voice(id), body),
    startSession: (voiceId) => post(voice(voiceId, '/sessions')),
    getSession: (sessionId) => get(`/api/sessions/${enc(sessionId)}`),
    uploadRecording: (sessionId, promptId, wavBytes) => r('PUT', `/api/sessions/${enc(sessionId)}/recordings/${enc(promptId)}`, { audio: wavBytes }),
    submitSession: (sessionId) => post(`/api/sessions/${enc(sessionId)}/submit`),
    // A fresh consent phrase when the consent window closed (docs/API.md §P).
    newConsentPhrase: (sessionId) => post(`/api/sessions/${enc(sessionId)}/consent-phrase`),
    samples: (id) => get(voice(id, '/samples')),
    accept: (id) => post(voice(id, '/accept')),
    reject: (id) => post(voice(id, '/reject')),
    retire: (id) => post(voice(id, '/retire')),
    // Re-certification records a new session while the voice stays active on its current certificate.
    recertify: (id) => post(voice(id, '/recertify')),
    sessionSamples: (sessionId) => get(`/api/sessions/${enc(sessionId)}/samples`),
    acceptSession: (sessionId) => post(`/api/sessions/${enc(sessionId)}/accept`),
    rejectSession: (sessionId) => post(`/api/sessions/${enc(sessionId)}/reject`),
    // Certify once, then add the voice to other connected engines from the same recordings.
    engines: (id) => get(voice(id, '/engines')),
    // The processors a buyer can make this voice's audio on, with their price per 1,000 characters.
    processors: (id) => get(voice(id, '/processors')),
    addEngine: (id, engine) => post(voice(id, '/engines'), { engine }),
    removeEngine: (id, engine) => del(voice(id, `/engines/${enc(engine)}`)),
    passport: (certificateId) => get(`/api/passport/${enc(certificateId)}`),
    // The owner's own licence terms, written into every new licence; { paused: true } stops new licences and audio.
    terms: (id) => get(voice(id, '/terms')),
    setTerms: (id, terms) => put(voice(id, '/terms'), terms),
  };
}

export function marketApis({ get, bytes, post, put, del }) {
  const voice = (id, rest) => `/api/voices/${enc(id)}${rest}`;
  const cert = (id, rest = '') => `/api/certificates/${enc(id)}${rest}`;
  return {
    certificates: {
      get: (publicId) => get(cert(publicId)),
      pdf: (publicId) => bytes(cert(publicId, '/pdf')),
      json: (publicId) => get(cert(publicId, '/json')),
      chain: (publicId) => get(cert(publicId, '/chain')),
      // The live badge image (SVG bytes); embed it with <img src=".../badge.svg"> on any site.
      badge: (publicId, theme = 'light') => bytes(cert(publicId, '/badge.svg'), { theme }),
    },
    // The permanent public passport of a voice, by the voice's own id: the state of its latest certificate, its
    // addresses and embed code; and its live "Licensed via Yarnin" badge (SVG bytes).
    passports: {
      get: (voiceId) => get(`/api/voices/${enc(voiceId)}/passport`),
      badge: (voiceId, theme = 'light') => bytes(`/api/voices/${enc(voiceId)}/passport/badge.svg`, { theme }),
    },
    listings: {
      save: (voiceId, body) => put(voice(voiceId, '/listing'), body),
      publish: (voiceId) => post(voice(voiceId, '/listing/publish')),
      unpublish: (voiceId) => post(voice(voiceId, '/listing/unpublish')),
      setOffers: (voiceId, offers) => put(voice(voiceId, '/offers'), { offers }),
      addDemoClip: (voiceId, body) => post(voice(voiceId, '/demo-clips'), body),
      deleteDemoClip: (demoClipId) => del(`/api/demo-clips/${enc(demoClipId)}`),
      search: (query = {}) => get('/api/listings', query),
      get: (slug) => get(`/api/listings/${enc(slug)}`),
      preview: (slug, text) => post(`/api/listings/${enc(slug)}/preview`, { text }),
    },
  };
}
