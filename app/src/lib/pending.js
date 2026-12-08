// Hands a just-created store back to the "I saw it at…" screen after router.back().
let pendingStore = null;
export const setPendingStore = (s) => { pendingStore = s; };
export const takePendingStore = () => { const s = pendingStore; pendingStore = null; return s; };
