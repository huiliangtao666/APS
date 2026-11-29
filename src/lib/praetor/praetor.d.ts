/**
 * @praetor/app-bridge — type definitions.
 * See ./index.js for runtime behaviour and full doc comments.
 */

export interface ArtifactPayload {
  title?: string;
  file: string;
  type?: string;
  format?: string;
}

export interface ContextPayload {
  entity: string;
  id?: string;
  label?: string;
  payload?: unknown;
}

export interface NavIntent {
  menuId?: string;
  path?: string;
}

export type CommandHandler = (payload: unknown) => unknown | Promise<unknown>;

export type CompanionChatAuth =
  | { type: 'app-portal-token'; token?: string; fallbackToSdk?: boolean }
  | { type: 'app-portal-sdk'; token?: never }
  | { type: 'token-provider'; getToken: () => string | Promise<string> }
  /**
   * Application-managed login (Praetor #3963): the host page asks ITS OWN
   * backend for a one-time companion ticket (`POST /api/companion-chat/tickets`,
   * issued with the app's service key) and returns it here. Called once for
   * the handshake and again, with `renewSessionId`, each time the frame
   * renews its session — the backend re-confirms the user is still signed in
   * every time. The ticket is used within 60 s and never stored.
   */
  | { type: 'app-ticket'; getTicket: (input: { renewSessionId?: string }) => string | Promise<string> }
  /**
   * The signed-in Praetor viewer (Praetor #4192): an app the platform
   * publishes for its own users — any access mode — opens the viewer's own
   * companion session. The page never holds the viewer's login: inside the
   * Portal (or the Workbench preview) the host that embeds the page issues a
   * one-time ticket on its behalf over the bridge (`praetor.init()` must have
   * run); an app opened top level asks its own gateway, which issues from the
   * login its data plane admits the page on — the app binding cookie of a
   * managed app, the console session of a public / authorized-users app
   * (Praetor #4361). The caller stays a Praetor `user`, so operations
   * declared for `user` callers are available. `authRequired` carries a
   * {@link CompanionTicketRefusal}: `AUTH_REQUIRED` (not signed in — `login()`
   * from `@praetor/lite-app-runtime`), `FORBIDDEN` (may not use this app),
   * `COMPANION_UNAVAILABLE` (no published assistant, or not one this viewer may
   * use), `ENTRY_UNSUPPORTED` (this entry cannot issue — a platform older than
   * this SDK, or the gateway was not reached) or `SSO_UNSUPPORTED` (an App
   * Portal login cannot be re-validated here). An issuer that could not be
   * reached (`NETWORK_ERROR`, `TICKET_UNAVAILABLE`) is reported on
   * `copilot.error` instead: retry, do not sign in. `appBase` overrides the
   * app base path the gateway path is derived from.
   */
  | { type: 'praetor'; appBase?: string };

/** Why a `praetor` handshake did not get a ticket (Praetor #4192, #4361); the `code` of `authRequired` and `copilot.error`. */
export type CompanionTicketRefusal =
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN'
  | 'COMPANION_UNAVAILABLE'
  | 'ENTRY_UNSUPPORTED'
  | 'SSO_UNSUPPORTED'
  | 'NETWORK_ERROR'
  | 'TICKET_UNAVAILABLE';

/** What a page operation handler learns about the call besides its payload (Praetor #3967). */
export interface PageOperationContext {
  operationId: string;
  /** The platform's id for this command; echoed in the reply. */
  requestId: string;
  contractVersion: number;
}

/**
 * One page-executed operation, by the id declared in `praetor-companion.json`
 * with `execution: 'page'`. Return the result the assistant should see (any
 * JSON value). Throw to refuse: an error with `code: 'navigated'` says the
 * page no longer shows the object the command was about, `code: 'rejected'`
 * says the page will not do it; anything else is reported as a failure.
 */
export type PageOperationHandler<Payload = unknown, Result = unknown> = (
  payload: Payload,
  context: PageOperationContext,
) => Result | Promise<Result>;

export interface CreateChatOptions {
  container: HTMLElement;
  appId: string;
  /**
   * The Praetor `/copilot-chat` page. Absolute for a cross-origin host. A
   * same-origin page (a lite-app) leaves it out: the default is
   * `<platform prefix>/copilot-chat`, the prefix read from the page's
   * `window.__PRAETOR_BASE_PATH__` (injected by `@praetor/lite-app-runtime`'s
   * Vite plugin from `PRAETOR_BASE_PATH`; empty at the root), so a sub-path
   * deployment works without the page knowing the prefix (#4295).
   */
  praetorUrl?: string;
  auth?: CompanionChatAuth;
  context?: Record<string, unknown>;
  /**
   * Page operations this page implements (Praetor #3967). A command addressed
   * to this page load — and only this one — runs the matching handler; the
   * reply is bound to the session, this connection and the request.
   */
  operations?: Record<string, PageOperationHandler>;
  /** @deprecated Use context. */
  params?: Record<string, unknown>;
  /**
   * The session's optional surfaces (Praetor #4362). The app's publisher
   * decides what the assistant offers an embed — the history list with
   * switching, a new conversation, the artifacts list — in the publish
   * settings; this only declines (`history: false`), it never adds. Left out,
   * the embed gets everything the publisher offers; `getState().features`
   * says what was negotiated. Anonymous sessions get none.
   */
  features?: Partial<CompanionChatFeatures>;
  /**
   * Which conversation to open (Praetor #4362): `new` (default) derives a
   * clean one for this embed, as every embed did; `resume` reopens the
   * viewer's most recent conversation in this app and environment — when the
   * publisher offers history — or a clean one when there is none yet. A
   * reload or a re-created embed with `resume` lands in the same conversation;
   * `close()` / `open()` never needed it, they keep the instance.
   */
  thread?: 'new' | 'resume';
  title?: string;
  style?: { width?: string; height?: string; className?: string };
  /**
   * The chat's own colors (Praetor #4329): `light`, `dark`, or `system` (the
   * viewer's OS appearance, followed live). It applies to this embed only and
   * never changes the user's saved Praetor theme. Left out, the chat keeps
   * that saved theme, dark by default. Change it later with `setTheme()`.
   */
  theme?: CompanionChatTheme;
  /**
   * The chat's brand color as `#rrggbb` (Praetor #4329): its buttons, links and
   * focus rings, with hover and pressed shades derived from it. It must reach
   * 3:1 contrast against white and against the dark page, so it reads in both
   * themes; otherwise `createChat()` throws a `TypeError`. Left out, Praetor's blue.
   */
  accent?: string;
}

export type CompanionChatTheme = 'light' | 'dark' | 'system';

export type CompanionChatStatus = 'creating' | 'authenticating' | 'ready' | 'auth-required' | 'error' | 'destroyed';
/** The embedded panel's optional surfaces, as negotiated for a session (Praetor #4362). */
export interface CompanionChatFeatures { history: boolean; newThread: boolean; artifacts: boolean }
export interface CompanionChatState {
  status: CompanionChatStatus;
  /** This page load's connection id (`pc-<uuid>`), as registered with the platform. */
  pageConnectionId: string;
  /** The conversation currently open; follows a history pick or a new chat (`threadChanged` event). */
  threadId?: string;
  features?: CompanionChatFeatures;
}

export interface CompanionChat {
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  focus(): void;
  send(prompt: string): Promise<void>;
  setContext(context: Record<string, unknown>): Promise<void>;
  /** Switch the chat's theme in place: the conversation, a draft and a running reply are kept. Throws on an unknown value. */
  setTheme(theme: CompanionChatTheme): void;
  /** Change the brand color in place, or `null` for Praetor's blue. Throws like the `accent` option. */
  setAccent(accent: string | null): void;
  getState(): CompanionChatState;
  on(event: string, handler: (payload?: unknown) => void): () => void;
  destroy(): void;
}

export function createChat(options: CreateChatOptions): Promise<CompanionChat>;

/** The signed-in Praetor user viewing the app — identity only, never a
 *  credential (#2805). */
export interface Viewer {
  id: string;
  /** Display name; equals `id` when the account has none. */
  name: string;
}

export interface PraetorBridge {
  createChat: typeof createChat;
  /**
   * Initialise the bridge. `appId` is optional — bound apps pass their
   * `apps[].id`; agent-generated artifact HTML can omit it (the host
   * routes artifacts by iframe identity, not by id). `hostOrigin` is
   * learned from `document.referrer` / the first host frame when omitted.
   */
  init(options?: { appId?: string; hostOrigin?: string }): void;
  sendToChat(text: string, attachments?: ArtifactPayload[]): void;
  suggest(text: string): void;
  notifyContext(ctx: ContextPayload): void;
  publishArtifact(art: ArtifactPayload): void;
  navIntent(intent: NavIntent): void;
  /**
   * Ask the host for the current viewer's delegated App Portal (EnOS) upstream
   * token, to call an upstream API as the signed-in user. Resolves to the token
   * or `null` (delegation off / not an App Portal session / dev / transport
   * error) — never throws for absence. Do NOT cache it; request per use. See the
   * `app-portal-integration` skill.
   */
  getAppPortalToken(options?: { timeoutMs?: number }): Promise<string | null>;
  /**
   * Ask the host who is viewing the app. Resolves to the signed-in Praetor
   * user's `{ id, name }`, or `null` (anonymous viewer of a public app / a
   * host that predates this request / transport error) — never throws for
   * absence. Identity only, never a token: to act as the viewer upstream use
   * `getAppPortalToken()`; an app backend must not trust an id the frontend
   * merely relays. Ask per use rather than caching across a session.
   */
  getViewer(options?: { timeoutMs?: number }): Promise<Viewer | null>;
  onCommand(type: string, handler: CommandHandler): () => void;
  request(type: string, payload?: unknown, options?: { timeoutMs?: number }): Promise<unknown>;
  /** Remove the window listener, reject in-flight requests, clear the
   *  outbox. Call on app/iframe teardown. */
  destroy(): void;
}

export const praetor: PraetorBridge;
export default praetor;

export const init: PraetorBridge['init'];
export const sendToChat: PraetorBridge['sendToChat'];
export const suggest: PraetorBridge['suggest'];
export const notifyContext: PraetorBridge['notifyContext'];
export const publishArtifact: PraetorBridge['publishArtifact'];
export const navIntent: PraetorBridge['navIntent'];
export const getAppPortalToken: PraetorBridge['getAppPortalToken'];
export const getViewer: PraetorBridge['getViewer'];
export const onCommand: PraetorBridge['onCommand'];
export const request: PraetorBridge['request'];
export const destroy: PraetorBridge['destroy'];
