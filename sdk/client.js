import { toBytes } from './bytes.js';
import { authApi, accountApis } from './resources/account.js';
import { voicesApi, marketApis } from './resources/voices.js';
import { licencesApi, generationApis } from './resources/licences.js';
import { rightsApis } from './resources/rights.js';
import { adminApi } from './resources/admin.js';
import { teamsApi, narratorInvitesApi, plansApi, connectApi, simpleApi } from './resources/teams.js';
import { exchangeApi } from './resources/exchange.js';
import { royaltiesApi, partnerApi } from './resources/royalties.js';
import { workspaceApis } from './resources/workspace.js';
import { protectionApis } from './resources/protection.js';
import { vvcpApis } from './resources/vvcp.js';

export class VocalPointError extends Error {
  constructor({ status, code, message, details }) {
    super(message || code || 'Yarnin request failed');
    this.name = 'VocalPointError';
    this.status = status;
    this.code = code;
    this.details = details ?? {};
  }
}

function verbs(r) {
  return {
    get: (path, query) => r('GET', path, { query }),
    bytes: (path, query) => r('GET', path, { query, as: 'bytes' }),
    post: (path, body = {}) => r('POST', path, { body }),
    put: (path, body) => r('PUT', path, { body }),
    patch: (path, body) => r('PATCH', path, { body }),
    del: (path) => r('DELETE', path),
    upload: (path, audio, query) => r('POST', path, { audio, query }),
  };
}

function withQuery(url, query = {}) {
  const given = Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '');
  const qs = new URLSearchParams(given.map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)])).toString();
  return qs ? url + (url.includes('?') ? '&' : '?') + qs : url;
}

function requestBody(headers, body, audio) {
  if (audio !== undefined) {
    if (audio === null) throw new TypeError('Audio bytes are required');
    const isBlob = typeof Blob !== 'undefined' && audio instanceof Blob;
    headers['Content-Type'] = (isBlob && audio.type) || 'audio/wav';
    return isBlob ? audio : toBytes(audio);
  }
  if (body === undefined) return undefined;
  headers['Content-Type'] = 'application/json';
  return JSON.stringify(body);
}

async function errorFromResponse(res) {
  const error = await res.text().then((text) => JSON.parse(text).error).catch(() => null);
  const e = error && typeof error === 'object' ? error : {};
  return new VocalPointError({ status: res.status, code: e.code || `http_${res.status}`, message: e.message || `Request failed with HTTP ${res.status}`, details: e.details || {} });
}

async function jsonFromResponse(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new VocalPointError({ status: res.status, code: 'invalid_response', message: 'The server did not return JSON' });
  }
}

function defaultBaseUrl() {
  return typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : 'https://api.yarnin.ca';
}

export class Yarnin {
  // A session token (from signup/login) is sent as Authorization: Bearer; an API key as X-API-Key, only when no
  // token is set. An engine partner's key (partnerKey) is sent only by the partner methods.
  constructor({ baseUrl, token, apiKey, partnerKey, fetch: fetchImpl } = {}) {
    this.baseUrl = String(baseUrl || defaultBaseUrl()).replace(/\/+$/, '');
    this.token = token || null;
    this.apiKey = apiKey || null;
    this.partnerKey = partnerKey || null;
    this._fetch = fetchImpl || ((...args) => globalThis.fetch(...args));
    const r = this._request.bind(this);
    r.partnerKey = () => this.partnerKey;
    const api = verbs(r);
    Object.assign(this, accountApis(api, r), marketApis(api), generationApis(api, r), rightsApis(api, r), workspaceApis(api), protectionApis(api), vvcpApis(api, r), {
      auth: authApi(api, r, this), voices: voicesApi(api, r), licences: licencesApi(api), admin: adminApi(api),
      teams: teamsApi(api), narratorInvites: narratorInvitesApi(api), plans: plansApi(api), exchange: exchangeApi(api),
      royalties: royaltiesApi(api), partner: partnerApi(r), connect: connectApi(api, r), simple: simpleApi(api),
    });
  }

  absoluteUrl(url) {
    if (/^https?:\/\//i.test(url)) return url;
    return this.baseUrl + (String(url).startsWith('/') ? '' : '/') + url;
  }

  authHeaders() {
    if (this.token) return { Authorization: `Bearer ${this.token}` };
    return this.apiKey ? { 'X-API-Key': this.apiKey } : {};
  }

  async _request(method, path, { query, body, audio, as = 'json', noAuth = false, headers: extra = {} } = {}) {
    const headers = { Accept: as === 'json' ? 'application/json' : '*/*', ...(noAuth ? {} : this.authHeaders()), ...extra };
    const init = { method, headers, body: requestBody(headers, body, audio) };
    let res;
    try {
      res = await this._fetch(withQuery(this.absoluteUrl(path), query), init);
    } catch (err) {
      throw new VocalPointError({ status: 0, code: 'network_error', message: `Could not reach ${this.baseUrl}: ${err?.cause?.message || err?.message || err}` });
    }
    if (!res.ok) throw await errorFromResponse(res);
    if (as === 'bytes') return new Uint8Array(await res.arrayBuffer());
    if (as === 'text') return res.text();
    return jsonFromResponse(res);
  }
}
