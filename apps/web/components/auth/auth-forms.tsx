"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { beginSignIn, createAccountKey, signOut } from "@/lib/auth/actions";
import type { AuthProvider } from "@/lib/auth/policy";

function ProviderIcon({ provider }: { provider: AuthProvider }) {
  const paths = {
    google: "M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.6 4.6 0 0 1-2 3v2.5h3.3c1.9-1.7 2.9-4.2 2.9-7.4ZM12 22c2.7 0 5-.9 6.7-2.4L15.4 17c-.9.6-2 1-3.4 1-2.6 0-4.8-1.7-5.6-4H3v2.6A10.1 10.1 0 0 0 12 22ZM6.4 14a6 6 0 0 1 0-4V7.4H3a10 10 0 0 0 0 9.2L6.4 14ZM12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8A9.6 9.6 0 0 0 12 2a10.1 10.1 0 0 0-9 5.4L6.4 10A6 6 0 0 1 12 6Z",
    apple: "M17 12.6c0-2 1.6-3 1.7-3.1a4 4 0 0 0-3.2-1.7c-1.4-.1-2.7.8-3.4.8-.7 0-1.8-.8-3-.8C6.5 7.8 4 10 4 13.5c0 2.1.8 4.3 1.8 5.8.9 1.3 1.7 2.5 3 2.5 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.1-1.2 3-2.5a11 11 0 0 0 1.4-2.8 4.1 4.1 0 0 1-2.6-3.9ZM14.7 6.3a4.4 4.4 0 0 0 1-3.3 4.6 4.6 0 0 0-3 1.6 4.1 4.1 0 0 0-1.1 3.2c1.1.1 2.3-.6 3.1-1.5Z",
    x: "M18.9 2H22l-6.8 7.8L23.2 22h-6.3L12 14.6 5.5 22H2.3l7.2-8.3L1.8 2h6.4l4.4 6.8L18.9 2ZM17.8 20h1.7L7.3 4H5.5l12.3 16Z",
  };
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d={paths[provider]} /></svg>;
}
export function SignInForm({ providers, next }: { providers: { id: AuthProvider; label: string; enabled: boolean }[]; next: string }) {
  const [state, action, pending] = useActionState(beginSignIn, {});
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state.error) message.current?.focus(); }, [state]);
  return <form action={action} className="rb-auth-form">
    <input type="hidden" name="next" value={next} />
    <div className="rb-auth-providers">{providers.map(provider => <button key={provider.id} name="provider" value={provider.id} disabled={!provider.enabled || pending} className="rb-auth-provider">
      <ProviderIcon provider={provider.id} /><span>Continue with {provider.label}</span>{!provider.enabled && <small>Soon</small>}
    </button>)}</div>
    {pending && <p role="status">Opening secure sign-in…</p>}
    {state.error && <p ref={message} className="rb-auth-message" role="alert" tabIndex={-1}>{state.error}</p>}
  </form>;
}
export function SignOutForm() {
  const [state, action, pending] = useActionState(signOut, {});
  return <form action={action}><button className="rb-auth-secondary" disabled={pending}>{pending ? "Signing out…" : "Sign out"}</button>{state.error && <p role="alert">{state.error}</p>}</form>;
}
export function AccountKeyForm({ hasKey }: { hasKey: boolean }) {
  const [state, action, pending] = useActionState(createAccountKey, {});
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const secret = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (state.secret) { secret.current?.focus(); secret.current?.select(); setCopied(false); } }, [state]);
  return <form action={action} className="rb-auth-form">
    <label className="rb-auth-check"><input type="checkbox" name="confirm" value="replace-key" required />
      <span>{hasKey || state.secret ? "Replace my existing key and disconnect agents using it." : "I’ll save my key securely. Creating another key replaces it."}</span></label>
    <button className="rb-auth-secondary" disabled={pending}>{pending ? "Creating key…" : hasKey || state.secret ? "Replace API key" : "Create API key"}</button>
    {state.error && <p role="alert">{state.error}</p>}
    {state.secret && <div className="rb-auth-key" role="status"><label htmlFor="account-key">Save your API key. It is shown only once.</label>
      <textarea id="account-key" ref={secret} readOnly value={state.secret} rows={3} spellCheck={false} autoComplete="off" />
      <button type="button" className="rb-auth-secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(state.secret!); setCopied(true); setCopyError(false); }
        catch { secret.current?.focus(); secret.current?.select(); setCopyError(true); }
      }}>{copied ? "Copied" : "Copy key"}</button>{copyError && <p>Select and copy the key above.</p>}</div>}
  </form>;
}
