// Companion assistant operations — the ADAPTER between the assistant and
// the app's own business code (Praetor #4278).
//
// Installed by `lite-app-scaffold/scripts/install-companion.sh`. Two rules
// keep this file honest:
//
//   1. One handler per `backend` operation declared in praetor-companion.json,
//      keyed by the declared id. The platform refuses to publish a declared
//      backend operation that has no handler, and `npm run test:companion`
//      fails on an undeclared handler, so the declaration and this map move
//      together.
//   2. A handler never implements business logic. It turns the platform's
//      delegation into "who is asking", calls the SAME service / authorization
//      function the page's route calls, and returns a bounded result. The
//      assistant must see exactly what the user would see on the page, and be
//      refused exactly where the page would refuse — never a second copy of
//      the query or of the permission check.
//
// `ctx.delegation` says who the assistant is acting for (see `callerOf`);
// `ctx.operationRequestId` is the idempotency key the platform repeats on a
// retry; `ctx.confirmationId` is present only on a call the user confirmed
// (operations declared `confirmation: "required"`); `ctx.signal` fires when
// the platform stops waiting.

/**
 * The business caller behind an assistant call, in the terms the app's own
 * services use. Nothing here is a permission: pass it to the same
 * authorization the page uses, and let that decide.
 *
 *   { kind: 'user',      id: '<praetor user id>' }            — a signed-in Praetor user
 *   { kind: 'external',  id: '<your subject id>', tenant? }   — a user your app signed in itself (app-ticket)
 *   { kind: 'anonymous' }                                     — a visitor (only when the assistant allows it)
 */
export function callerOf(ctx) {
  const caller = ctx.delegation.caller;
  if (caller.kind === 'user') return { kind: 'user', id: caller.sub, confirmed: Boolean(ctx.confirmationId) };
  if (caller.kind === 'external') return { kind: 'external', id: caller.subject, ...(caller.tenant ? { tenant: caller.tenant } : {}), confirmed: Boolean(ctx.confirmationId) };
  return { kind: 'anonymous', confirmed: Boolean(ctx.confirmationId) };
}

/**
 * Refuse a call. The message is what the assistant tells the user (the
 * platform never shows a stack), so say what they can do about it. The
 * platform records the call as failed, not as verified.
 */
export function refuse(message = 'You are not allowed to do this.') {
  const error = new Error(message);
  error.code = 'refused';
  throw error;
}

/**
 * What the page needs in order to open the assistant: the assistant's id,
 * which the platform injects into the runtime as COMPANION_APP_ID
 * once the assistant is published (absent until then — the panel says so).
 * Served at `GET /api/assistant` by server/index.mjs.
 */
export function assistantConfig(env = process.env) {
  return {
    appId: env.COMPANION_APP_ID || null,
    mode: env.PRAETOR_APP_MODE || 'prod',
    diagnostics: {version:'AD-20261110-5',deploymentGeneration:Number(env.PRAETOR_APP_DEPLOYMENT_GENERATION)||null,appInstanceId:[env.PRAETOR_APP_INSTANCE_ID,env.COMPANION_APP_INSTANCE_ID].find(value=>/^lai_[a-zA-Z0-9_-]+$/.test(value||''))||null,serverTime:new Date().toISOString()},
  };
}

/**
 * The handler map `companionOperations()` is mounted with. Pass the app's
 * services in so a handler and a page route share one implementation:
 *
 *   app.use(companionOperations(companionHandlers({ orders, users })));
 *
 * Add one entry per business operation you declare, following the pattern
 * in the comment. Keep `app.status`: it is the read the wiring diagnosis
 * and the scaffold's own test rely on.
 */
export function companionHandlers(services = {}) {
  const startedAt = Date.now();
  void services; // referenced by your business handlers below

  return {
    // --- platform example: no business data, same answer for every caller ---
    'app.status': async () => ({
      ok: true,
      // 'dev' for the Workbench preview (its own data dir), 'prod' when published.
      mode: process.env.PRAETOR_APP_MODE ?? 'prod',
      version: process.env.npm_package_version ?? '0.0.0',
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    }),

    // --- business operations: one per declared id, e.g. ----------------------
    //
    // 'orders.list': async (input, ctx) => {
    //   const who = callerOf(ctx);
    //   // The SAME lookup + authorization the page's GET /api/orders uses:
    //   const user = await services.users.forCaller(who);
    //   if (!user) refuse('Sign in to the app to see your orders.');
    //   return services.orders.list(user, { status: input.status, limit: input.limit ?? 20 });
    // },
    //
    // 'orders.update': async (input, ctx) => {
    //   const who = callerOf(ctx);
    //   const user = await services.users.forCaller(who);
    //   if (!user) refuse('Sign in to the app to change an order.');
    //   // Declared `confirmation: "required"`: the platform asked the user first,
    //   // so `who.confirmed` is true here. Still re-check the business rule.
    //   return services.orders.update(user, input.orderId, input.changes);
    // },
  };
}
