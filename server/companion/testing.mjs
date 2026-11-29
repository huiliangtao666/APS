// Test helpers for companion operation handlers (Praetor #4278): call a
// handler exactly the way the platform does — with a delegation naming the
// business caller — without the platform, a signature or a running server.
//
//   import { callAs, callers } from './testing.mjs';
//   const out = await callAs(handlers, 'orders.list', { status: 'open' }, callers.user('u-alice'));
//
// Shapes mirror @praetor/lite-app-server's CompanionOperationContext and the
// platform's delegation claim (v1). Keep them in sync when the SDK changes.

import { randomUUID } from 'node:crypto';

/** The three kinds of caller the platform can delegate for. */
export const callers = {
  /** A signed-in Praetor user (`auth: { type: 'praetor' }`, the App Center, the Workbench previews). */
  user: (id) => ({ kind: 'user', sub: id }),
  /** A user the app signed in itself (app-ticket): your own subject id, optionally a tenant. */
  external: (subject, tenant) => ({ kind: 'external', subject, ...(tenant ? { tenant } : {}) }),
  /** An anonymous visitor — only reaches a handler when the assistant allows anonymous sessions and the operation lists `anonymous` in `callers`. */
  anonymous: () => ({ kind: 'anonymous' }),
};

/**
 * Build the context a handler receives for one call.
 *   options.confirmed    — the user confirmed this exact call (operations declared `confirmation: "required"`)
 *   options.contractVersion, options.requestId, options.signal — override the defaults
 */
export function contextFor(operationId, caller, options = {}) {
  const requestId = options.requestId ?? `req-${randomUUID()}`;
  const identity = caller.kind === 'user' ? 'praetor' : 'app';
  return {
    actor: { kind: 'workspace', sub: 'ws:assistant-test', issuer: 'praetor:test', requestId: `ctx-${randomUUID()}`, generation: 1 },
    delegation: {
      v: 1,
      caller,
      identity,
      ...(identity === 'app' ? { appSessionRef: options.appSessionRef ?? `app-session-${caller.kind}` } : {}),
      companionSessionId: options.sessionId ?? `ccs-${randomUUID()}`,
      threadId: options.threadId ?? `thread-${caller.kind}`,
      operationId,
      operationRequestId: requestId,
      contractVersion: options.contractVersion ?? 1,
      ...(options.confirmed ? { confirmationId: `confirm-${randomUUID()}` } : {}),
    },
    operationId,
    operationRequestId: requestId,
    ...(options.confirmed ? { confirmationId: `confirm-${randomUUID()}` } : {}),
    signal: options.signal ?? new AbortController().signal,
  };
}

/** Run one handler as the platform would. Throws what the handler throws. */
export async function callAs(handlers, operationId, input, caller, options = {}) {
  const handler = handlers[operationId];
  if (typeof handler !== 'function') throw new Error(`no handler registered for operation '${operationId}'`);
  return handler(input ?? {}, contextFor(operationId, caller, options));
}

/** Resolves to the error a call throws, or fails the test when it does not throw. */
export async function refusalOf(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the call to be refused, but it succeeded');
}
