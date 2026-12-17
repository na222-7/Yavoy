import { createBillingHandler } from './billing-routes.mjs';
import { loadBillingState, evaluateStoreAccess } from './billing-control.mjs';

export function createBillingMiddleware({ readVerifiedRole, onEvent = () => {} }) {
  const handleBilling = createBillingHandler({
    getSessionUser: (req) => {
      const verified = readVerifiedRole(req);
      if (!verified || !verified.role) return null;
      const subject = String(verified.subject || verified.email || verified.user || '').trim();
      const role = String(verified.role || '').trim().toLowerCase();
      return {
        role,
        username: subject || role,
        storeId: verified.storeId || (role === 'tienda' ? subject : ''),
        storeName: verified.storeName || '',
      };
    },
    onEvent,
  });

  return async function billingMiddleware(req, res, next) {
    try {
      const handled = await handleBilling(req, res);
      if (!handled && typeof next === 'function') next();
    } catch (err) {
      if (typeof next === 'function') next(err);
    }
  };
}

export function startBillingWatcher({ intervalMs = 30000, onStatusChange = () => {} } = {}) {
  const lastOpenState = new Map();

  const tick = () => {
    const state = loadBillingState();
    const now = new Date();
    for (const [storeId, store] of Object.entries(state.stores || {})) {
      const access = evaluateStoreAccess(store, true, now);
      const prev = lastOpenState.get(storeId);
      if (prev !== undefined && prev !== access.open) {
        onStatusChange({ storeId, access });
      }
      lastOpenState.set(storeId, access.open);
    }
  };

  tick();
  const id = setInterval(tick, intervalMs);
  if (typeof id.unref === 'function') id.unref();
  return () => clearInterval(id);
}
