const enc = encodeURIComponent;

export function authApi({ get, post, patch }, r, client) {
  const remember = (res) => {
    if (res?.token) client.token = res.token;
    return res;
  };
  return {
    signup: (body) => post('/api/auth/signup', body).then(remember),
    login: (body) => post('/api/auth/login', body).then(remember),
    loginSecondStep: (body) => post('/api/auth/login/2fa', body).then(remember),
    // The token is forgotten at once; the server call only ends the session there too, and its failure is ignored.
    logout: () => {
      const token = client.token;
      client.token = null;
      if (!token) return Promise.resolve();
      return r('POST', '/api/auth/logout', { body: {}, noAuth: true, headers: { Authorization: `Bearer ${token}` } }).then(() => {}, () => {});
    },
    requestPasswordReset: (email) => post('/api/auth/password-reset', { email }),
    confirmPasswordReset: (token, password) => post('/api/auth/password-reset/confirm', { token, password }),
    me: () => get('/api/me'),
    updateMe: (body) => patch('/api/me', body),
    addRole: (role) => post('/api/me/roles', { role }),
  };
}

export function accountApis({ get, post, del }, r) {
  return {
    meta: { health: () => get('/api/health'), docs: () => get('/api/docs'), openapi: () => get('/api/openapi.json'), config: () => get('/api/config'), jwks: () => get('/.well-known/jwks.json') },
    identity: { start: () => post('/api/identity/start'), status: () => get('/api/identity/status') },
    payouts: { onboard: () => post('/api/payouts/onboard') },
    notifications: { list: () => get('/api/notifications'), readAll: () => post('/api/notifications/read-all') },
    earnings: { get: () => get('/api/earnings'), payout: (amountCents) => post('/api/payouts', { amountCents }),
      dashboard: () => get('/api/earnings/dashboard'), setAutoPayout: (minCents) => post('/api/payouts/auto', { minCents }),
      // Section X: whoever holds a passport reads what its voice earned; the passport is the key, an account is not needed.
      byPassport: (licencePublicId, credential) => r('GET', `/api/v1/earnings/${enc(licencePublicId)}`, { headers: { 'X-Passport': credential } }) },
    apiKeys: { create: (body) => post('/api/api-keys', body), list: () => get('/api/api-keys'), delete: (id) => del(`/api/api-keys/${enc(id)}`) },
    webhookEndpoints: {
      create: (body) => post('/api/webhook-endpoints', body),
      list: () => get('/api/webhook-endpoints'),
      delete: (id) => del(`/api/webhook-endpoints/${enc(id)}`),
      deliveries: (id) => get(`/api/webhook-endpoints/${enc(id)}/deliveries`),
    },
    account: {
      sessions: () => get('/api/me/sessions'),
      endSession: (id) => del(`/api/me/sessions/${enc(id)}`),
      endOtherSessions: () => post('/api/me/sessions/revoke-others'),
      changePassword: (currentPassword, newPassword) => post('/api/me/password', { currentPassword, newPassword }),
      // Deletes your voice data and ends licences on your voices. Withdraw your earnings first.
      close: (password) => post('/api/me/close', { password }),
      twoFactor: () => get('/api/me/2fa'),
      startTwoFactor: () => post('/api/me/2fa/setup'),
      enableTwoFactor: (code) => post('/api/me/2fa/enable', { code }),
      disableTwoFactor: (body) => post('/api/me/2fa/disable', body),
      newRecoveryCodes: (body) => post('/api/me/2fa/recovery-codes', body),
    },
  };
}
