// Companion operation tests (Praetor #4278) — `npm run test:companion`.
//
// Two things every lite-app with an assistant must be able to show, before
// anyone calls an operation "wired":
//
//   1. The declaration and the handlers agree: every declared `backend`
//      operation has a handler here, and nothing is handled that is not
//      declared. (Publishing checks the first half against the running app;
//      this checks both halves in a second, offline.)
//   2. A handler answers the business caller it was called for — two users
//      see their own data, a user without rights is refused — the same way the
//      page does. The platform cannot prove this for you: a successful publish
//      and a registered handler say nothing about it.
//
// `app.status` is covered below. Copy the second pattern once per business
// operation you add, with the app's real services (or their test doubles).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { companionHandlers } from './operations.mjs';
import { callAs, callers } from './testing.mjs';

const contract = JSON.parse(readFileSync(new URL('../../praetor-companion.json', import.meta.url), 'utf8'));
const declared = Array.isArray(contract.operations) ? contract.operations : [];
const handlers = companionHandlers();

test('every declared backend operation has a handler, and every handler is declared', () => {
  const backend = declared.filter((op) => (op.execution ?? 'backend') === 'backend').map((op) => op.id).sort();
  const registered = Object.keys(handlers).sort();
  const missing = backend.filter((id) => !registered.includes(id));
  const undeclared = registered.filter((id) => !backend.includes(id));
  assert.deepEqual(missing, [], `declared in praetor-companion.json but no handler in server/companion/operations.mjs: ${missing.join(', ')}`);
  assert.deepEqual(undeclared, [], `handled in server/companion/operations.mjs but not declared as a backend operation: ${undeclared.join(', ')}`);
});

test('app.status answers every kind of caller alike — it reads no business data', async () => {
  for (const caller of [callers.user('u-alice'), callers.user('u-bob'), callers.external('ext-1', 'tenant-a'), callers.anonymous()]) {
    const out = await callAs(handlers, 'app.status', {}, caller);
    assert.equal(out.ok, true);
    assert.ok(['dev', 'prod'].includes(out.mode), `mode is dev or prod, got ${out.mode}`);
    assert.equal(typeof out.uptimeSeconds, 'number');
  }
});

// --- pattern for a business operation --------------------------------------
//
// test('orders.list shows each user only their own orders, and refuses a stranger', async () => {
//   const orders = fakeOrders([{ id: 'o-1', owner: 'u-alice' }, { id: 'o-2', owner: 'u-bob' }]);
//   const users = { forCaller: async (who) => (who.kind === 'user' && ['u-alice', 'u-bob'].includes(who.id) ? { id: who.id } : null) };
//   const h = companionHandlers({ orders, users });
//
//   const alice = await callAs(h, 'orders.list', { status: 'open' }, callers.user('u-alice'));
//   const bob = await callAs(h, 'orders.list', { status: 'open' }, callers.user('u-bob'));
//   assert.deepEqual(alice.items.map((o) => o.id), ['o-1']);
//   assert.deepEqual(bob.items.map((o) => o.id), ['o-2']);
//
//   // Same service, same answer as the page's GET /api/orders for that user:
//   assert.deepEqual(alice.items, await orders.list({ id: 'u-alice' }, { status: 'open', limit: 20 }));
//
//   const refused = await refusalOf(callAs(h, 'orders.list', {}, callers.user('u-stranger')));
//   assert.equal(refused.code, 'refused');
// });
//
// test('orders.update runs only as a confirmed call', async () => {
//   const h = companionHandlers({ orders, users });
//   const out = await callAs(h, 'orders.update', { orderId: 'o-1', changes: { note: 'x' } }, callers.user('u-alice'), { confirmed: true });
//   assert.equal(out.id, 'o-1');
// });
