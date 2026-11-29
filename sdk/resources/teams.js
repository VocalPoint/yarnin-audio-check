const enc = encodeURIComponent;

export function teamsApi({ get, post, patch, del }) {
  const team = (id, rest = '') => `/api/teams/${enc(id)}${rest}`;
  return {
    create: (name) => post('/api/teams', { name }),
    list: () => get('/api/teams'),
    get: (id) => get(team(id)),
    rename: (id, name) => patch(team(id), { name }),
    invite: (id, { email, role }) => post(team(id, '/invites'), { email, role }),
    cancelInvite: (id, inviteId) => del(team(id, `/invites/${enc(inviteId)}`)),
    openInvite: (token) => get(`/api/team-invites/${enc(token)}`),
    acceptInvite: (token) => post('/api/team-invites/accept', { token }),
    setRole: (id, userId, role) => patch(team(id, `/members/${enc(userId)}`), { role }),
    removeMember: (id, userId) => del(team(id, `/members/${enc(userId)}`)),
  };
}

// Plans: buyer plans with finished minutes (starter, creator, pro, scale, business), brand voices, house voices
// (prices from plans.list()), and the content made under them (docs/API.md section U).
export function plansApi({ get, post, put }) {
  const house = (id, rest) => `/api/house-voices/${enc(id)}${rest}`;
  return {
    list: () => get('/api/plans'),
    mine: () => get('/api/me/subscriptions'),
    commission: () => get('/api/me/commission'),
    // Owner referrals: the owner's link and what it earned; accept the referral clause to get the link. A new buyer
    // account reads who referred it, or takes the link it signed up through ({ code }).
    referral: () => get('/api/me/referral'),
    acceptReferral: () => post('/api/me/referral/accept', { accept: true }),
    referred: () => get('/api/me/referred'),
    claimReferral: (code) => post('/api/me/referred', { code }),
    // plan: starter, creator, pro, scale or business; { billing: 'month'|'year' }, { teamId } for a team you own or run, { returnPath } for the checkout to come back to.
    startPlan: (plan, opts = {}) => post(`/api/plans/${enc(plan)}`, opts),
    // A brand voice for a phone line or AI agent: { voiceId, teamId?, returnPath? }; the first week is free.
    startBrandVoice: (opts) => post('/api/brand-voices', opts),
    startOwnerMembership: (opts = {}) => post('/api/owner-membership', opts),
    // Finished audio: downloaded or exported counts once against the plan's minutes; content stays live until marked removed.
    finish: (generationId, via = 'download') => post(`/api/generations/${enc(generationId)}/finish`, { via }),
    content: (team) => get('/api/content', team ? { team } : undefined),
    removeContent: (generationId) => post(`/api/content/${enc(generationId)}/remove`),
    access: () => get('/api/me/access'),
    // Your API (docs/API.md section N): keys, team keys, the production-app plugins and no-code kits.
    myApi: () => get('/api/me/api'),
    teamLicences: (id) => get(`/api/teams/${enc(id)}/licences`),
    startTeamPlan: (teamId, plan, billing) => post(`/api/teams/${enc(teamId)}/plan`, { ...(plan ? { plan } : {}), ...(billing ? { billing } : {}) }),
    cancel: (subscriptionId) => post(`/api/subscriptions/${enc(subscriptionId)}/cancel`),
    requestHouseVoice: (teamId, voiceId) => post(`/api/teams/${enc(teamId)}/house-voices`, { voiceId }),
    teamHouseVoices: (teamId) => get(`/api/teams/${enc(teamId)}/house-voices`),
    houseVoices: () => get('/api/house-voices'),
    approveHouseVoice: (id) => post(house(id, '/approve')),
    declineHouseVoice: (id) => post(house(id, '/decline')),
    // The house voice suite: settings, usage and review before publishing.
    houseVoiceSuite: (id) => get(house(id, '/suite')),
    updateHouseVoiceSettings: (id, settings) => put(house(id, '/settings'), settings),
    reviewHouseVoiceFile: (id, generationId, decision, note) => post(house(id, `/reviews/${enc(generationId)}`), note ? { decision, note } : { decision }),
    startHouseVoicePlan: (id) => post(house(id, '/subscribe')),
  };
}

export function narratorInvitesApi({ get, post }) {
  const invite = (id, rest) => `/api/narrator-invites/${enc(id)}${rest}`;
  return {
    create: (body) => post('/api/narrator-invites', body),
    list: () => get('/api/narrator-invites'),
    resend: (id) => post(invite(id, '/resend')),
    withdraw: (id) => post(invite(id, '/withdraw')),
    open: (token) => get(`/api/narrator-invites/by-token/${enc(token)}`),
    accept: (token) => post('/api/narrator-invites/accept', { token }),
  };
}

// Yarnin Connect (docs/API.md section M): the dashboard side (approve a code, the apps signed in) and the app
// side (pair, then voices, generate, narrate, files, placements with the app's own token).
export function connectApi({ get, post, del }, request) {
  const bearer = (token) => ({ headers: { Authorization: `Bearer ${token}` } });
  const app = (method, path, token, body) => request(method, path, { body, ...bearer(token), noAuth: true });
  return {
    pairing: (code) => get(`/api/connect/pairings/${enc(code)}`),
    approve: (code) => post(`/api/connect/pairings/${enc(code)}/approve`),
    deny: (code) => post(`/api/connect/pairings/${enc(code)}/deny`),
    connections: () => get('/api/connect/connections'),
    disconnect: (id) => del(`/api/connect/connections/${enc(id)}`),
    downloadUrl: (name) => `/api/connect/downloads/${enc(name)}.zip`,
    app: {
      pair: (body) => request('POST', '/api/connect/v1/pair', { body, noAuth: true }),
      collect: (id, pollSecret) => request('POST', `/api/connect/v1/pair/${enc(id)}/token`, { body: { pollSecret }, noAuth: true }),
      me: (token) => app('GET', '/api/connect/v1/me', token),
      signOut: (token) => app('DELETE', '/api/connect/v1/me', token),
      voices: (token) => app('GET', '/api/connect/v1/voices', token),
      generate: (token, body) => app('POST', '/api/connect/v1/generate', token, body),
      narrate: (token, body) => app('POST', '/api/connect/v1/narrate', token, body),
      batch: (token, id) => app('GET', `/api/connect/v1/batches/${enc(id)}`, token),
      batchFile: (token, id, name, base) => request('GET', `/api/connect/v1/batches/${enc(id)}/${enc(name)}`, { query: base ? { base } : undefined, as: 'text', ...bearer(token), noAuth: true }),
      files: (token, limit) => request('GET', '/api/connect/v1/files', { query: limit ? { limit } : undefined, ...bearer(token), noAuth: true }),
      captions: (token, id, format) => request('GET', `/api/connect/v1/files/${enc(id)}/captions.${format}`, { as: 'text', ...bearer(token), noAuth: true }),
      place: (token, id, body) => app('POST', `/api/connect/v1/files/${enc(id)}/placements`, token, body),
    },
  };
}

// The simple API (docs/API.md section O): one call for audio, one to check a key, the kits.
export function simpleApi({ get, post }) {
  return {
    speak: (body) => post('/api/speak', body),
    check: () => get('/api/check'),
    testKey: (key) => post('/api/api-keys/test', { key }),
    powerAutomateUrl: () => '/api/integrations/power-automate.json',
    googleSheetsUrl: () => '/api/integrations/google-sheets.gs',
  };
}
