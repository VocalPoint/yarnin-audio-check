const enc = encodeURIComponent;

// Protection (docs/API.md §T): profiles, watched feeds and links, scans and takedown cases.
export function protectionApis({ get, post, patch, del, upload }) {
  return {
    protection: {
      overview: () => get('/api/protection'),
      rebuildProfile: (voiceId) => post(`/api/voices/${enc(voiceId)}/protection-profile`),
      checkLink: (url) => post('/api/protection/check-link', { url }),
      scan: (audio, query = {}) => upload('/api/protection/scans', audio, query),
      scans: () => get('/api/protection/scans'),
      getScan: (id) => get(`/api/protection/scans/${enc(id)}`),
      admin: () => get('/api/admin/protection'),
    },
    watchSources: {
      list: () => get('/api/watch-sources'),
      add: (body) => post('/api/watch-sources', body),
      update: (id, body) => patch(`/api/watch-sources/${enc(id)}`, body),
      remove: (id) => del(`/api/watch-sources/${enc(id)}`),
      scans: (id) => get(`/api/watch-sources/${enc(id)}/scans`),
    },
    takedowns: {
      platforms: (language) => get('/api/takedown/platforms', language ? { language } : undefined),
      open: (body) => post('/api/takedown-cases', body),
      list: () => get('/api/takedown-cases'),
      get: (id) => get(`/api/takedown-cases/${enc(id)}`),
      update: (id, body) => patch(`/api/takedown-cases/${enc(id)}`, body),
      setStatus: (id, status, note) => post(`/api/takedown-cases/${enc(id)}/status`, note ? { status, note } : { status }),
      send: (id) => post(`/api/takedown-cases/${enc(id)}/send`),
      recheck: (id) => post(`/api/takedown-cases/${enc(id)}/recheck`),
      // What a platform's reviewer opens from the notice (no sign-in needed: the case's link is the key).
      evidence: (token) => get(`/api/takedown-evidence/${enc(token)}`),
    },
  };
}
