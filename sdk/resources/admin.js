const enc = encodeURIComponent;

export function adminApi({ get, post }) {
  return {
    overview: () => get('/api/admin/overview'),
    reviewQueue: () => get('/api/admin/review-queue'),
    approveReview: (voiceId) => post(`/api/admin/review-queue/${enc(voiceId)}/approve`),
    rejectReview: (voiceId, reason) => post(`/api/admin/review-queue/${enc(voiceId)}/reject`, { reason }),
    voices: () => get('/api/admin/voices'),
    suspendVoice: (voiceId, reason) => post(`/api/admin/voices/${enc(voiceId)}/suspend`, { reason }),
    unsuspendVoice: (voiceId) => post(`/api/admin/voices/${enc(voiceId)}/unsuspend`),
    revokeCertificate: (publicId, reason) => post(`/api/admin/certificates/${enc(publicId)}/revoke`, { reason }),
    voidGeneration: (generationId, reason) => post(`/api/admin/generations/${enc(generationId)}/void`, { reason }),
    reports: () => get('/api/admin/reports'),
    closeReport: (reportId) => post(`/api/admin/reports/${enc(reportId)}/close`),
    auditLog: (query = {}) => get('/api/admin/audit-log', query),
    testers: () => get('/api/admin/testers'),
    jobs: (query = {}) => get('/api/admin/jobs', query),
    retryJob: (jobId) => post(`/api/admin/jobs/${enc(jobId)}/retry`),
    addLogWitness: (body) => post('/api/admin/log/witnesses', body),
    disableLogWitness: (witnessId) => post(`/api/admin/log/witnesses/${enc(witnessId)}/disable`),
    partners: () => get('/api/admin/partners'),
    createPartner: (body) => post('/api/admin/partners', body),
    disablePartner: (partnerId) => post(`/api/admin/partners/${enc(partnerId)}/disable`),
    owedRoyalties: () => get('/api/admin/royalties'),
    markRoyaltyPaid: (reportId) => post(`/api/admin/royalties/${enc(reportId)}/paid`),
    runUsageBilling: () => post('/api/admin/usage-billing/run'),
    runAutoPayouts: () => post('/api/admin/payouts/run'),
    estates: () => get('/api/admin/estates'),
    recordDeath: (userId, documentRef) => post(`/api/admin/users/${enc(userId)}/death`, { documentRef }),
    grantRoyaltiesForever: (userId, note) => post(`/api/admin/users/${enc(userId)}/royalties-forever`, note ? { note } : {}),
    grantPayingMember: (userId, grant = true) => post(`/api/admin/users/${enc(userId)}/paying-member`, { grant }),
  };
}
