// The account's email, preferences, receipts and data; invitation links; conversations and top-up requests on a
// licence; operations lists; and the open formats (did:web, TDMRep, ODRL, oEmbed) other platforms read.
const enc = encodeURIComponent;

export function workspaceApis({ get, post, put, del, bytes }) {
  return {
    workspace: {
      verifyEmail: (token) => post('/api/auth/verify-email', { token }),
      resendVerification: () => post('/api/auth/verify-email/resend'),
      changeEmail: (email, password) => post('/api/me/email', { email, password }),
      notificationPrefs: (prefs) => put('/api/me/notification-prefs', prefs),
      contact: (body) => post('/api/contact', body),
      signInProviders: () => get('/api/auth/oauth/providers'),
      linkedAccounts: () => get('/api/me/identities'),
      removeLinkedAccount: (id) => del(`/api/me/identities/${enc(id)}`),
      joinTesters: (body) => post('/api/testers', body),
      exportData: () => get('/api/me/export'),
      invoices: () => get('/api/me/invoices'),
      markRead: (id) => post(`/api/notifications/${enc(id)}/read`),
    },
    invites: {
      get: (token) => get(`/api/invites/${enc(token)}`),
      declineNarrator: (token) => post('/api/narrator-invites/decline', { token }),
      requestNew: (token) => post(`/api/invites/${enc(token)}/request-new`),
      cancelHouseVoice: (id) => del(`/api/house-voices/${enc(id)}`),
    },
    conversations: {
      requestTopUp: (licenceId, body = {}) => post(`/api/licences/${enc(licenceId)}/top-up-requests`, body),
      withdrawTopUp: (licenceId) => del(`/api/licences/${enc(licenceId)}/top-up-requests`),
      send: (licenceId, text) => post(`/api/licences/${enc(licenceId)}/messages`, { text }),
      list: (licenceId) => get(`/api/licences/${enc(licenceId)}/messages`),
      audio: (generationId) => bytes(`/api/generations/${enc(generationId)}/audio`),
      deleteRecordings: (voiceId) => post(`/api/voices/${enc(voiceId)}/delete-recordings`),
      auditionEvidencePdf: (auditionId) => bytes(`/api/auditions/${enc(auditionId)}/evidence.pdf`),
    },
    operations: {
      reviewItem: (voiceId) => get(`/api/admin/review-queue/${enc(voiceId)}`),
      licences: () => get('/api/admin/licences'),
      generations: () => get('/api/admin/generations'),
    },
    openFormats: {
      did: () => get('/.well-known/did.json'),
      tdmRules: () => get('/.well-known/tdmrep.json'),
      tdmPolicy: () => get('/.well-known/tdm-policy.json'),
      offers: (slug) => get(`/api/listings/${enc(slug)}/odrl`),
      oembed: (url) => get('/api/oembed', { url }),
    },
  };
}
