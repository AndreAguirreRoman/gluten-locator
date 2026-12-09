// How much to trust a customer-reported item. Customer reports can never make something "verified gluten-free".
//   customer_reported (blue)  → people say it's gluten-free, nobody has pushed back
//   disputed (orange)         → someone reported shared equipment, a reaction, or that it's gone
const CLAIM_TEXT = {
  dedicated_gf: 'Reported as a dedicated gluten-free kitchen',
  certified: 'Reported as certified (not verified)', // older reports only: new ones can't pick this
  menu_says: 'Menu says gluten-free',
  staff_said: 'Staff said it is gluten-free',
};
const CONCERN_TEXT = {
  shared_equipment: 'Someone reported shared equipment or a shared fryer',
  reaction: 'Someone reported a reaction after eating it',
  not_available: "Someone reported it's no longer sold",
  other: 'Someone reported a problem',
};
const STALE_DAYS = 180;

export function offeringStatus(o, now = Date.now()) {
  const confirmations = o.confirmations ?? [];
  const concerns = o.concerns ?? [];
  const lastConfirmed = confirmations.reduce((m, c) => Math.max(m, new Date(c.at).getTime()), new Date(o.createdAt ?? now).getTime());
  const warnings = [...new Set(concerns.map((c) => CONCERN_TEXT[c.kind] ?? CONCERN_TEXT.other))];
  if (o.sharedKitchen === 'yes') warnings.unshift('Made in a kitchen that also uses wheat');
  if ((now - lastConfirmed) / 86400000 > STALE_DAYS) warnings.push('Not confirmed in the last 6 months');

  return {
    status: concerns.length || o.sharedKitchen === 'yes' ? 'disputed' : 'customer_reported',
    claimText: CLAIM_TEXT[o.claim] ?? 'Reported gluten-free',
    warnings,
    confirmCount: confirmations.length + 1, // the original reporter counts
    concernCount: concerns.length,
    lastConfirmed: new Date(lastConfirmed),
    // Rank: dedicated/certified first, then most confirmations; disputed items last.
    rank: (concerns.length ? 0 : 1000) + (o.claim === 'dedicated_gf' ? 100 : 0) + Math.min(confirmations.length, 99),
  };
}

/** API shape for one offering; `userId` marks which buttons this user already pressed. */
export function toOfferingResponse(o, userId) {
  const s = offeringStatus(o);
  const mine = (list) => Boolean(userId && (list ?? []).some((v) => String(v.userId) === String(userId)));
  return {
    _id: o._id,
    storeId: o.storeId,
    name: o.name,
    claim: o.claim,
    sharedKitchen: o.sharedKitchen,
    note: o.note,
    createdAt: o.createdAt,
    ...s,
    concerns: (o.concerns ?? []).map((c) => ({ kind: c.kind, note: c.note, at: c.at })),
    iConfirmed: mine(o.confirmations) || (userId && String(o.createdBy) === String(userId)),
    iConcerned: mine(o.concerns),
    canDelete: Boolean(userId && String(o.createdBy) === String(userId)),
  };
}
