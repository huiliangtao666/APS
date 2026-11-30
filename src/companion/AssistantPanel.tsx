import {assistantQuota,quotaDescription,quotaIsActive,type AssistantQuota} from './assistant-quota.mjs';
// The app's assistant, inside the app (Praetor #4278). Installed by
// `lite-app-scaffold/scripts/install-companion.sh`; edit freely.
//
// Renders the companion chat the platform publishes for THIS app, as the
// person using the page: the SDK opens the viewer's own session
// (`auth: { type: 'praetor' }`) through the Portal host or the app's gateway,
// so the page never holds a login. Which assistant to open comes from the
// runtime (`GET /api/assistant` → `COMPANION_APP_ID`, injected by the
// platform once the assistant is published), never from a value in the
// build; the platform's base path is read by the SDK itself.
//
// Usage — give the container a real height; the chat fills it:
//
//   import { AssistantPanel } from './companion/AssistantPanel';
//   <aside className="h-[calc(100vh-4rem)] w-[400px]"><AssistantPanel /></aside>
//
// `operations` are the page-executed operations you declared with
// `execution: "page"` (handlers keyed by id); `context` is what the assistant
// should know about the current screen; `auth` switches to your own login
// (`{ type: 'app-ticket', getTicket }`) when the app signs its users in itself;
// `theme` matches the chat to your page (`'light'`, `'dark'`, or `'system'`
// for the viewer's OS setting) and `accent` gives it your brand color
// (`#rrggbb`); both can change without reopening the chat.

import { useEffect, useRef, useState } from 'react';

import { loginUrl } from '@praetor/lite-app-runtime';
import {diagnosticError,sanitizeDiagnostic,type DiagnosticEvent} from '../lib/assistant-diagnostics.mjs';
import {observeCompanionSignIn,sessionRecoverySlot,canAutomaticallyRecover} from './session-recovery';

import {
  createChat, type CompanionChat, type CompanionChatAuth, type CompanionChatTheme, type PageOperationHandler,
} from '../lib/praetor/praetor';

export interface AssistantPanelProps {
  /** Override the assistant id instead of reading it from the runtime. */
  appId?: string;
  /** Default: the signed-in Praetor viewer. */
  auth?: CompanionChatAuth;
  /** Page operations this screen implements, by declared id. */
  operations?: Record<string, PageOperationHandler>;
  /** What the assistant should know about the current screen (re-sent when it changes). */
  context?: Record<string, unknown>;
  /** The chat's colors; default `light`, like the scaffold's pages. Changing it keeps the conversation. */
  theme?: CompanionChatTheme;
  /** Brand color `#rrggbb` for the chat's buttons and links; must read on white and on dark (the SDK throws otherwise). */
  accent?: string;
  /** Where `GET` answers `{ appId }`; the scaffold's server route by default. */
  configUrl?: string;
  className?: string;
  prompt?: string;
  /** Reopen the viewer's last conversation after returning to an existing analysis. */
  resume?: boolean;
  onSent?: () => void;
  /** Test seam; production uses the official SDK. */
  createChatClient?: typeof createChat;
  onDiagnostic?: (event: DiagnosticEvent) => void;
  /** Shown while the assistant is not available; the defaults are English — translate for your users. */
  labels?: Partial<typeof DEFAULT_LABELS>;
}

const DEFAULT_LABELS = {
  loading: 'Opening the assistant…',
  notPublished: 'The assistant for this app is not published yet.',
  signIn: 'Sign in to talk to the assistant.',
  signInAction: 'Sign in',
  forbidden: 'Your account may not use this assistant.',
  entryUnsupported: 'The assistant cannot be opened from this address. Open the app from the App Center.',
  ssoUnsupported: 'An App Portal sign-in cannot open the assistant here. Open the app from the App Center.',
  unavailable: 'The assistant is not available right now.',
  retry: 'Try again',
  reconnect: 'Reconnect conversation',
  reconnecting: 'Reconnecting to your conversation…',
};

type Phase =
  | { kind: 'loading' }
  | { kind: 'not-published' }
  | { kind: 'ready' }
  | { kind: 'auth-required'; code: string }
  | { kind: 'error'; code: string }
  | { kind: 'quota'; code: 'BUDGET_EXCEEDED'; quota: AssistantQuota };

export function assistantFailure(code: string): Phase {
  const quota=assistantQuota(code);if(quota)return {kind:'quota',code:'BUDGET_EXCEEDED',quota};
  return ['AUTH_REQUIRED', 'FORBIDDEN', 'COMPANION_UNAVAILABLE', 'ENTRY_UNSUPPORTED', 'SSO_UNSUPPORTED'].includes(code)
    ? { kind: 'auth-required', code }
    : { kind: 'error', code };
}

export function AssistantSignIn({ href, label, retryLabel, onRetry }: { href: string; label: string; retryLabel: string; onRetry: () => void }) {
  return <div className="assistant-sign-in-actions">
    <a className="assistant-sign-in-link" href={href} target="_blank" rel="noopener noreferrer">{label}</a>
    <button type="button" onClick={onRetry}>{retryLabel}</button>
  </div>;
}

export async function resolveAppId(configUrl: string, override?: string, diagnostic?: (event: DiagnosticEvent)=>void): Promise<string | null> {
  const report=(event:DiagnosticEvent)=>{try{diagnostic?.(event);}catch{/* Read-only diagnostics must not change connection setup. */}};
  if (override) return override;
  const res = await fetch(configUrl, { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } });
  report({event:'assistant.config',kind:res.ok?'success':'error',httpStatus:res.status,traceId:res.headers.get('x-request-id')||undefined});
  if (!res.ok) throw Object.assign(new Error('ASSISTANT_CONFIG_HTTP_' + res.status),{status:res.status});
  const body = (await res.json()) as { appId?: unknown;mode?:string;diagnostics?:{version?:string;deploymentGeneration?:number;appInstanceId?:string;serverTime?:string} } | null;
  report(sanitizeDiagnostic({event:'assistant.runtime',kind:'info',appId:body?.appId,mode:body?.mode,deploymentGeneration:body?.diagnostics?.deploymentGeneration,appInstanceId:body?.diagnostics?.appInstanceId,serverTime:body?.diagnostics?.serverTime,message:body?.diagnostics?.version}));
  if (body?.appId === null) return null;
  if (typeof body?.appId === 'string' && body.appId.trim()) return body.appId;
  throw new Error('ASSISTANT_CONFIG_INVALID');
}

export function AssistantPanel({ appId, auth, operations, context, theme = 'light', accent, configUrl = '/api/assistant', className, labels, prompt, resume = false, onSent, onDiagnostic, createChatClient = createChat }: AssistantPanelProps) {
  const text = { ...DEFAULT_LABELS, ...labels };
  const container = useRef<HTMLDivElement>(null);
  const chat = useRef<CompanionChat | null>(null);
  const sent = useRef<string>();
  const onSentRef = useRef(onSent);onSentRef.current=onSent;
  const diagnosticRef=useRef(onDiagnostic);diagnosticRef.current=onDiagnostic;
  const diagnose=(event:DiagnosticEvent)=>{try{diagnosticRef.current?.(sanitizeDiagnostic(event));}catch{/* Diagnostic rendering must not alter the chat. */}};
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const phaseCode='code' in phase?phase.code:'';
  useEffect(()=>{diagnose({event:'assistant.ui.phase',kind:'info',phase:phase.kind,code:phaseCode});},[phase.kind,phaseCode]);
  const [attempt, setAttempt] = useState(0);
  const recoveryAttempts = useRef<number[]>([]);
  const quotaRef=useRef<AssistantQuota|null>(null);
  const [quotaClock,setQuotaClock]=useState(Date.now);
  useEffect(()=>{if(phase.kind!=='quota'||!phase.quota.resetAt)return;const delay=Date.parse(phase.quota.resetAt)-Date.now();if(delay<=0)return;const timer=window.setTimeout(()=>setQuotaClock(Date.now()),Math.min(delay+100,2147483000));return()=>window.clearTimeout(timer);},[phase]);
  const [recovering, setRecovering] = useState(false);
  const retry = () => {if(quotaIsActive(quotaRef.current))return;quotaRef.current=null;recoveryAttempts.current=[];setRecovering(false);setAttempt(n=>n+1); };
  // The latest look, for a chat that opens after a change made while the assistant id was loading.
  const look = useRef({ theme, accent });
  look.current = { theme, accent };

  useEffect(() => {
    let cancelled = false;
    let recoveryTimer: number | undefined;
    let wasReady = false;
    const report=(event:string,payload:any={},kind='info')=>{const state=chat.current?.getState();diagnose({...sanitizeDiagnostic(payload),event,kind,status:state?.status,threadId:state?.threadId,pageConnectionId:state?.pageConnectionId});};
    report('assistant.open',{attempt,resume:resume||attempt>0},'start');
    const handleQuota=(error:unknown)=>{const quota=assistantQuota(error);if(!quota)return false;quotaRef.current=quota;window.clearTimeout(recoveryTimer);recoveryTimer=undefined;setRecovering(false);diagnose({event:'assistant.quota',kind:'error',...quota,message:quotaDescription(quota)});setPhase({kind:'quota',code:'BUDGET_EXCEEDED',quota});return true;};
    const recover = (code: string) => {
      if(quotaIsActive(quotaRef.current))return;
      if (cancelled || recoveryTimer !== undefined) return;
      report('assistant.recovery',{code},'error');
      // Recreating the SDK iframe mints another pageConnectionId. Once a
      // session was usable it may own an approval; never silently replace it.
      if(!canAutomaticallyRecover(wasReady,Boolean(sent.current))){
        setRecovering(false);setPhase(assistantFailure(code==='FRAME_AUTH_REDIRECT'?'AUTH_REQUIRED':code));return;
      }
      const slot=sessionRecoverySlot(recoveryAttempts.current,Date.now());
      recoveryAttempts.current=slot.attempts;
      if(slot.delay===null){setRecovering(false);setPhase(assistantFailure(code==='FRAME_AUTH_REDIRECT'?'AUTH_REQUIRED':code));return;}
      setRecovering(true);setPhase({kind:'loading'});
      recoveryTimer=window.setTimeout(()=>{if(!cancelled)setAttempt(n=>n+1);},slot.delay);
    };
    const stopObserving=container.current?observeCompanionSignIn(container.current,()=>recover('FRAME_AUTH_REDIRECT')):()=>{};
    setPhase({ kind: 'loading' });
    void (async () => {
      try {
        const id = await resolveAppId(configUrl, appId, event=>diagnose(event));
        if (cancelled) return;
        if (!id || !container.current) { setPhase({ kind: 'not-published' }); return; }
        const opened = look.current;
        const instance = await createChatClient({
          container: container.current,
          appId: id,
          auth: auth ?? { type: 'praetor' },
          ...(operations ? { operations } : {}),
          ...(context ? { context } : {}),
          theme: opened.theme,
          // A reconnect resumes the viewer's existing thread; it never creates
          // another analysis request or replays an already accepted prompt.
          ...(resume || attempt > 0 ? { thread: 'resume' as const } : {}),
          ...(opened.accent ? { accent: opened.accent } : {}),
        });
        if (cancelled) { instance.destroy(); return; }
        chat.current = instance;report('assistant.connected');
        for(const event of ['copilot.chat.ready','copilot.prompt.accepted','copilot.prompt.rejected','threadChanged'])instance.on(event,payload=>{if(!cancelled)report(event,payload,event.endsWith('rejected')?'error':'info');});
        if (look.current.theme !== opened.theme) instance.setTheme?.(look.current.theme);
        if (look.current.accent !== opened.accent) instance.setAccent?.(look.current.accent ?? null);
        instance.on('authRequired', (payload) => {
          if(cancelled||quotaIsActive(quotaRef.current))return;
          window.clearTimeout(recoveryTimer);recoveryTimer=undefined;
          setRecovering(false);
          report('assistant.authRequired',payload,'error');
          const code = (payload as { code?: string } | undefined)?.code ?? 'AUTH_REQUIRED';
          setPhase(assistantFailure(code));
        });
        instance.on('copilot.session.renew.failed', (payload) => {
          if(cancelled||handleQuota(payload)||quotaIsActive(quotaRef.current))return;
          report('copilot.session.renew.failed',payload,'error');
          const code = (payload as { code?: string } | undefined)?.code ?? 'TICKET_UNAVAILABLE';
          if(['NETWORK_ERROR','TICKET_UNAVAILABLE','TIMEOUT'].includes(code))recover(code);
          else {window.clearTimeout(recoveryTimer);recoveryTimer=undefined;setRecovering(false);setPhase(assistantFailure(code));}
        });
        instance.on('copilot.error', (payload) => {
          if(cancelled||handleQuota(payload)||quotaIsActive(quotaRef.current))return;report('copilot.error',payload,'error');
          window.clearTimeout(recoveryTimer);recoveryTimer=undefined;
          setRecovering(false);
          setPhase({ kind: 'error', code: (payload as { code?: string } | undefined)?.code ?? 'COPILOT_ERROR' });
        });
        for (const event of ['copilot.authenticated', 'copilot.session.created']) instance.on(event, () => {if(!cancelled&&recoveryTimer===undefined&&!quotaIsActive(quotaRef.current)){wasReady=true;report(event);setRecovering(false);setPhase({ kind: 'ready' });}});
        if (instance.getState().status === 'ready') {wasReady=true;setRecovering(false);setPhase({ kind: 'ready' });}
      } catch (error) {
        if (!cancelled&&!handleQuota(error)&&!quotaIsActive(quotaRef.current)) {report('assistant.open.failed',diagnosticError(error),'error');setRecovering(false);setPhase(assistantFailure(error instanceof Error ? error.message : 'COPILOT_ERROR'));}
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(recoveryTimer);stopObserving();
      chat.current?.destroy();
      chat.current = null;
    };
    // `resume` only selects the initial thread. Updating a prompt/context must
    // preserve the live page connection; only an explicit retry reopens it.
    // `operations` and `auth` are read once per chat instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId, configUrl, attempt]);

  useEffect(() => {
    if(phase.kind!=='ready'||!prompt||sent.current===prompt||!chat.current)return;
    sent.current=prompt;
    diagnose({event:'assistant.prompt.send',kind:'start'});
    void chat.current.send(prompt).then(()=>{diagnose({event:'assistant.prompt.accepted',kind:'success'});onSentRef.current?.();}).catch((error:Error)=>{const quota=assistantQuota(error);sent.current=undefined;if(quota){quotaRef.current=quota;diagnose({event:'assistant.quota',kind:'error',...quota,message:quotaDescription(quota)});setPhase({kind:'quota',code:'BUDGET_EXCEEDED',quota});return;}if(quotaIsActive(quotaRef.current))return;diagnose({event:'assistant.prompt.failed',kind:'error',...diagnosticError(error)});setPhase({kind:'error',code:error.message});});
  },[prompt,phase.kind]);

  // Optional calls: an app whose vendored SDK predates them keeps the look it opened with.
  useEffect(() => { chat.current?.setTheme?.(theme); }, [theme]);
  useEffect(() => { chat.current?.setAccent?.(accent ?? null); }, [accent]);

  useEffect(() => {
    if (context && chat.current && phase.kind === 'ready') void chat.current.setContext(context).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(context ?? null), phase.kind]);

  // What the platform said about this entry (Praetor #4361): each code has its
  // own line, so a user can tell "sign in" from "not published" from "this
  // address cannot open the assistant"; only a missing login offers sign-in.
  const verdict: Record<string, string | undefined> = {
    FORBIDDEN: text.forbidden,
    COMPANION_UNAVAILABLE: text.notPublished,
    ENTRY_UNSUPPORTED: text.entryUnsupported,
    SSO_UNSUPPORTED: text.ssoUnsupported,
  };
  const notice = phase.kind === 'ready' || phase.kind === 'loading' ? null : (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-slate-600" data-assistant-state={phase.kind} data-assistant-code={phase.kind === 'auth-required' || phase.kind === 'error' || phase.kind === 'quota' ? phase.code : undefined}>
      {phase.kind === 'not-published' && <p>{text.notPublished}</p>}
      {phase.kind === 'auth-required' && verdict[phase.code] && <p>{verdict[phase.code]}</p>}
      {phase.kind === 'auth-required' && !verdict[phase.code] && (
        <>
          <p>{text.signIn}</p>
          <AssistantSignIn href={loginUrl()} label={text.signInAction} retryLabel={text.retry} onRetry={retry} />
        </>
      )}
      {phase.kind==='quota'&&<div role="alert"><p>{quotaDescription(phase.quota)}</p><button type="button" disabled={quotaIsActive(phase.quota,quotaClock)} onClick={retry}>额度重置后重新连接</button></div>}
      {phase.kind === 'error' && (
        <>
          <p>{text.unavailable}</p>
          <button type="button" className="rounded border border-slate-300 px-3 py-1.5" onClick={retry}>{text.retry}</button>
        </>
      )}
    </div>
  );

  return (
    <div className={className ?? 'relative h-full w-full'} style={{display:'flex',flexDirection:'column',minHeight:0}} data-assistant-panel="">
      {phase.kind === 'loading' && <p role="status" className="p-4 text-sm text-slate-500">{recovering?text.reconnecting:text.loading}</p>}
      {phase.kind === 'ready' && <div className="assistant-session-actions"><button type="button" onClick={retry}>{text.reconnect}</button></div>}
      {notice}
      {/* The SDK's iframe mounts here and fills the box; hidden until the session is usable. */}
      <div ref={container} hidden={phase.kind!=='ready'} style={phase.kind==='ready'?{flex:'1 1 0',minHeight:0}:undefined} className={phase.kind === 'ready' ? 'h-full w-full' : 'h-0 w-full overflow-hidden'} />
    </div>
  );
}

export default AssistantPanel;
