const enc = encodeURIComponent;

// The voice exchange: selling a whole voice (its rights) to a new holder, not licensing it.
export function exchangeApi({ get, post, patch }) {
  const sale = (id, rest = '') => `/api/exchange/${enc(id)}${rest}`;
  const offer = (id, action) => `/api/exchange/offers/${enc(id)}/${action}`;
  return {
    sell: (voiceId, body) => post(`/api/voices/${enc(voiceId)}/sale`, body),
    update: (saleId, body) => patch(sale(saleId), body),
    withdraw: (saleId) => post(sale(saleId, '/withdraw')),
    list: () => get('/api/exchange'),
    mine: () => get('/api/exchange/mine'),
    get: (saleId) => get(sale(saleId)),
    makeOffer: (saleId, body) => post(sale(saleId, '/offers'), body),
    withdrawOffer: (offerId) => post(offer(offerId, 'withdraw')),
    declineOffer: (offerId) => post(offer(offerId, 'decline')),
    // Calling acceptOffer is the seller's confirmation, so the SDK sends it.
    acceptOffer: (offerId) => post(offer(offerId, 'accept'), { confirm: true }),
    transfers: (voiceId) => get(`/api/voices/${enc(voiceId)}/transfers`),
  };
}
