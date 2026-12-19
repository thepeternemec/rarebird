"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Download, Copy, Share2, Send, X, ArrowUpRight } from "lucide-react";
import type { AttentionAssessment } from "@rarebird/contracts";
import type { OpeningCandidate } from "@/lib/prediction-openings";
import { signalSharePath, signalShareText, signalCaption, assetSharePath, findingShareText, shareIntents, viewShareText, type ShareAsset, type ShareView } from "@/lib/discovery-sharing";
import { SITE_ORIGIN } from "@/lib/seo";
import "./share-discovery.css";

type Props = { tabIndex?: number; compact?: boolean } & (
  | { asset: ShareAsset; assessment?: AttentionAssessment; sharedUrl?: string; signal?: never; view?: never }
  | { view: ShareView; asset?: never; assessment?: never; sharedUrl?: never; signal?: never }
  | { signal: OpeningCandidate; view?: never; asset?: never; assessment?: never; sharedUrl?: never }
);
export default function ShareDiscovery({ view, signal, asset, assessment, sharedUrl, tabIndex, compact = false }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), request = useRef<AbortController | null>(null);
  const titleId = useId();
  const [nativeAvailable, setNativeAvailable] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const [url, setUrl] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [note, setNote] = useState(""), [feedback, setFeedback] = useState("");
  const subject = view ? view.subject : signal ? signal.subject : asset.ticker;
  const title = signal ? `${signal.categoryLabel} · ${subject} on Rarebird` : `${subject} · Rarebird`;
  function message(compact: boolean) {
    if (signal) return signalShareText(signal, note, compact);
    if (assessment) return findingShareText(subject, assessment.what_changed, assessment.evaluated_at, note, compact);
    if (view) return viewShareText(subject, view.description, note, compact);
    return viewShareText(`${asset.ticker} · ${asset.label}`, "Open the latest available price, news and evidence.", note, compact);
  }
  const text = message(false);
  const intents = shareIntents(url, text, message(true));
  function close() { request.current?.abort(); setBusy(false); dialog.current?.close(); }
  async function open() {
    setError(""); setFeedback(""); setNote(""); setUrl("");
    setNativeAvailable(typeof navigator.share === "function");
    if (!dialog.current?.open) dialog.current?.showModal();
    if (view) { setUrl(SITE_ORIGIN + view.path); return; }
    if (signal) { setUrl(SITE_ORIGIN + signalSharePath(signal)); return; }
    if (sharedUrl || !assessment) { setUrl(sharedUrl ?? SITE_ORIGIN + assetSharePath(asset)); return; }
    request.current?.abort();
    const controller = new AbortController(); request.current = controller; setBusy(true);
    try {
      const response = await fetch("/api/shares", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ beat_id: assessment.beat_id, assessment_id: assessment.id, evaluated_at: assessment.evaluated_at }), signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.error?.message === "string" ? data.error.message : "Could not prepare this finding.");
      if (!/^\/discoveries\/[0-9a-f]{32}$/.test(data.path)) throw new Error("Could not prepare a valid discovery link.");
      if (!controller.signal.aborted) setUrl(SITE_ORIGIN + data.path);
    } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Sharing is temporarily unavailable."); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  async function copy(includeText: boolean) {
    setError(""); setFeedback("");
    try { await navigator.clipboard.writeText(includeText ? `${text}\n\n${url}` : url); setFeedback(includeText ? "Finding copied. Paste it into Discord or your chat." : "Link copied."); }
    catch { setError("Clipboard unavailable. Select and copy the link below."); }
  }
  async function downloadCard() {
    if (!signal) return;
    try {
      const { saveSignalImage } = await import("@/lib/signal-image");
      await saveSignalImage(signal);
    } catch { setError("Could not save an image. You can still copy the post or share the link."); }
  }
  async function nativeShare() {
    setError(""); setFeedback("");
    try { await navigator.share({ title, text, url }); }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setError("Could not open sharing. Use a share button or copy the link."); }
  }
  return <span className={`rb-share-control${compact ? " rb-share-compact" : ""}`}>
    <button type="button" className="rb-share-trigger" tabIndex={tabIndex} onClick={open} aria-label={`Share ${subject} ${view ? view.kind : signal ? "signal" : assessment ? "discovery" : "asset view"}`}><Share2 size={14} aria-hidden="true" /><span>Share</span></button>
    <dialog ref={dialog} className="rb-share-dialog" aria-labelledby={titleId} onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="rb-share-sheet">
        <header><span className="rb-share-eyebrow">Rarebird</span><button type="button" onClick={close} aria-label="Close sharing"><X size={18} aria-hidden="true" /></button></header>
        <h2 id={titleId}>Share {subject}{view ? ` ${view.kind}` : signal ? " signal" : assessment ? " discovery" : " research"}</h2>
        <p className="rb-share-description">{view ? "Anyone with the link can open this view. The numbers update with the feed." : signal ? "Share this signal or save a card with its original timestamp." : assessment ? "A saved finding, with its original assessment time and supporting evidence. Available within Rarebird’s 12-hour evidence window." : "A direct link to this asset’s latest available price, news and evidence."}</p>
        {busy && !error && !url && <p role="status">Preparing your discovery link…</p>}
        {url && <>
          <div className="rb-share-preview">{view ? <><span>{subject}</span><p>{view.description}</p></> : signal ? <>
            <span>{signal.categoryLabel} · {subject}</span><p>{signal.title}</p><small>{signalCaption(signal)}</small>
          </> : <><span>{asset.label} · {asset.asset === "crypto" ? "Crypto" : "Stock"}</span><p>{assessment?.what_changed ?? "Explore the current asset view on Rarebird."}</p>{assessment && <small>Saved assessment · not a forecast</small>}</>}</div>
          <label className="rb-share-note">Your perspective <span>optional · included in your message only</span><textarea value={note} maxLength={280} rows={2} placeholder="What should others investigate?" onChange={event => { setNote(event.target.value); setFeedback(""); }} /></label>
          <div className="rb-share-destinations">
            <a href={intents.x} target="_blank" rel="noopener noreferrer"><span aria-hidden="true">𝕏</span>Post on X<ArrowUpRight size={13} aria-hidden="true" /></a>
            <a href={intents.telegram} target="_blank" rel="noopener noreferrer"><Send size={16} aria-hidden="true" />Telegram<ArrowUpRight size={13} aria-hidden="true" /></a>
            <button type="button" onClick={() => copy(true)}><Copy size={16} aria-hidden="true" />Copy for Discord / chat</button>
            {signal && <button type="button" onClick={downloadCard}><Download size={16} aria-hidden="true" />Save card as PNG</button>}
            {nativeAvailable && <button type="button" onClick={nativeShare}><Share2 size={16} aria-hidden="true" />More apps</button>}
          </div>
          <label className="rb-share-link">Public link<div><input aria-label="Public share link" value={url} readOnly onFocus={event => event.currentTarget.select()} /><button type="button" onClick={() => copy(false)} aria-label="Copy link"><Copy size={16} aria-hidden="true" /></button></div></label>
          <p className="rb-share-fine">{signal ? "The link shows current data while the signal is available. Your note stays in the message. X uses a shorter version." : assessment ? "The link preserves Rarebird’s finding. Your perspective is separate and isn’t saved by Rarebird. X uses a shortened message; the full finding is in the link." : "Your note stays in the message. X uses a shorter version."}</p>
        </>}
        {error && <p className="rb-share-error" role="alert">{error}</p>}
        {error && !url && <button type="button" className="rb-share-retry" onClick={open}>Try again</button>}
        <p className="rb-share-feedback" role="status" aria-live="polite">{feedback}</p>
      </div>
    </dialog>
  </span>;
}
