'use client';
import Link from 'next/link';
import { Suspense, use, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, Modal, errText, useConfirm, useToast } from '@/components/ui';
import { vivaWhen, type VivaInfo } from '@/components/viva-card';
import { api } from '@/lib/api';
import { countdown } from '@/lib/format';
import { json, useApi } from '@/lib/hooks';
import { ack, mediaFor, readPrefs, speak } from '@/lib/viva-prefs';

type Start =
  | { mode: 'live'; token: string; model: string; wsUrl: string; lengthMin: number; total: number; startedAt: string }
  | { mode: 'browser'; lengthMin: number; total: number; startedAt: string; done: boolean; index: number; question: string | null };

/** AI viva (pilot, 6 Dec 2026): consent, mic and camera check, then a spoken viva. Camera on; only a few snapshots are kept. */
export default function VivaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="student"><Suspense fallback={<main className="wrap"><Loading /></main>}><Viva id={id} /></Suspense></RoleGate>;
}

function Viva({ id }: { id: string }) {
  const sp = useSearchParams();
  const practice = sp.get('practice') === '1';
  const q = practice ? '?practice=1' : '';
  const { data: v, error, loading, reload } = useApi<VivaInfo>(`/v1/student/assessments/${id}/viva${q}`);
  const [stage, setStage] = useState<'intro' | 'check' | 'run' | 'end'>('intro');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [start, setStart] = useState<Start | null>(null);
  const toast = useToast();
  // F-VIVA-05: "Take up your viva" pops up when the viva opens while this page is waiting, or right after submitting.
  const [popup, setPopup] = useState(false);
  const waited = useRef(sp.get('from') === 'submit');
  const waiting = !practice && v?.waiting === 'evaluation';
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);
  useEffect(() => { if (waiting) { waited.current = true; const t = setInterval(reload, 4000); return () => clearInterval(t); } }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = v?.session?.status;
  useEffect(() => { if (!practice && waited.current && (st === 'open' || st === 'in_progress') && stage === 'intro') { waited.current = false; setPopup(true); } }, [st]); // eslint-disable-line react-hooks/exhaustive-deps
  async function agree() {
    try { await api(`/v1/student/assessments/${id}/viva/consent${q}`, json('POST')); setPopup(false); setStage('check'); } catch (e) { toast(errText(e)); }
  }
  if (loading && !v) return <main className="wrap"><Loading /></main>;
  if (error || !v) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  const back = <Link className="back" href={`/student/assessments/${id}`}>← Assessment</Link>;
  if (!v.enabled) return <main className="wrap">{back}<section className="card"><h1>No viva</h1><p className="ms">This assessment has no AI viva.</p></section></main>;
  const s = v.session;
  if (practice && (stage === 'end' || s?.status === 'done')) return <main className="wrap">{back}<section className="card" data-testid="viva-done"><h1>Practice done</h1>
    <p style={{ marginBottom: 0 }}>That was the practice viva: it isn’t marked and your faculty don’t see it. The real viva works the same way, with questions about your own project.</p></section></main>;
  if (stage === 'end' || s?.status === 'done') return <main className="wrap">{back}<section className="card" data-testid="viva-done"><h1>Viva done</h1>
    <p style={{ marginBottom: 0 }}>Thank you. Your answers are saved. Two AI models mark them from the transcript, and your faculty check the marks. You’ll see your viva mark when results are published.</p></section>
    {s?.status === 'done' ? <FixTranscript id={id} s={s} onDone={reload} /> : <EndPoll reload={reload} />}</main>;
  if (!s) return <main className="wrap">{back}<section className="card"><h1>AI viva</h1><p className="ms" style={{ marginBottom: 0 }}>Your viva opens as soon as your team submits.</p></section></main>;
  if (s.status === 'scheduled' && waiting) return <main className="wrap">{back}<section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="viva-waiting">
    <h1 style={{ margin: 0 }}>Getting your viva ready</h1>
    <p style={{ margin: 0 }}>Your work is submitted. The AI is reading it now so your viva can ask about your own project. This usually takes a minute or two.</p>
    <p className="ms" style={{ margin: 0 }}>Keep this page open: your viva starts here as soon as it’s ready. You’ll also get an email, and you’ll have {v.windowHours ?? 24} hours from then to take it.</p>
  </section></main>;
  if (s.status === 'scheduled') return <main className="wrap">{back}<section className="card"><h1>AI viva</h1><p style={{ marginBottom: 0 }}>Opens <b>{vivaWhen(s.opensAt)}</b> ({countdown(s.opensAt)}). You’ll get an email.</p></section></main>;
  if (s.status === 'missed' || s.status === 'superseded') return <main className="wrap">{back}<section className="card"><h1>Viva closed</h1><p className="ms" style={{ marginBottom: 0 }}>The viva window closed on {vivaWhen(s.closesAt)}.</p></section></main>;

  if (stage === 'intro') return (
    <main className="wrap">{back}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="viva-intro">
        <h1 style={{ margin: 0 }}>{practice ? 'Practice viva' : 'AI viva'}</h1>
        {practice && <div className="banner"><span>Practice only: 3 easy questions, not marked, and your faculty don’t see it. No photos are kept.</span></div>}
        <p style={{ margin: 0 }}>Open until <b>{vivaWhen(s.closesAt)}</b> ({countdown(s.closesAt)}). {s.status === 'in_progress' ? 'You started this viva; you can rejoin and carry on.' : ''}</p>
        <ul className="rules" style={{ margin: 0 }}>
          <li>An AI examiner asks you {v.questions} spoken questions about your project, one at a time. About {v.lengthMin} minutes.</li>
          <li>Answer aloud in your own words. Only what you say is marked: accent and grammar don’t count.</li>
          <li>Your camera stays on. A few photos are kept as proof that you took it; no video is recorded. What you say is kept as text.</li>
          <li>One attempt. If the connection drops, come back to this page and rejoin before the window closes.</li>
          <li>Use a quiet room, Chrome or Edge, and headphones if you have them.</li>
          <li>First time? <Link className="lnk" href="/student/viva-setup">Set up your mic, camera and voice and take a dummy viva</Link>. Your settings are used here.</li>
        </ul>
        <div className="acts" style={{ justifyContent: 'flex-start', margin: 0 }}>
          <button className="btn p" data-testid="viva-agree" onClick={agree}>I agree, check my mic and camera</button>
        </div>
      </section>
      {popup && <Modal title="Your viva is ready" onClose={() => setPopup(false)}>
        <div data-testid="viva-popup" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 17 }}>Take up your viva for <b>{v.title}</b>.</p>
          <p className="ms" style={{ margin: 0 }}>{v.questions} spoken questions about your project, about {v.lengthMin} minutes{v.requireCamera !== false ? ', camera on' : ''}. One attempt. You can also take it later, until {vivaWhen(s.closesAt)}.</p>
          <p className="ms" style={{ margin: 0 }}>By starting you agree to the viva rules on this page.</p>
          <div className="acts" style={{ marginTop: 6 }}>
            <button className="btn" onClick={() => setPopup(false)} data-testid="viva-later">Not now</button>
            <button className="btn p" onClick={agree} data-testid="viva-popup-start">Start my viva</button>
          </div>
        </div>
      </Modal>}
    </main>
  );

  if (stage === 'check') return <main className="wrap">{back}<DeviceCheck camera={v.requireCamera !== false} onReady={async (st) => {
    setStream(st);
    try { setStart(await api<Start>(`/v1/student/assessments/${id}/viva/start${q}`, json('POST'))); setStage('run'); } catch (e) { toast(errText(e)); }
  }} /></main>;

  return <main className="wrap">{start && stream && (start.mode === 'live'
    ? <LiveViva id={id} q={q} start={start} stream={stream} onEnd={() => { stream.getTracks().forEach((t) => t.stop()); setStage('end'); }} />
    : <BrowserViva id={id} q={q} start={start} stream={stream} onEnd={() => { stream.getTracks().forEach((t) => t.stop()); setStage('end'); }} />)}</main>;
}

/** Mic and camera permission, a live preview and a level meter. */
function DeviceCheck({ camera, onReady }: { camera: boolean; onReady: (s: MediaStream) => void }) {
  const [st, setSt] = useState<MediaStream | null>(null);
  const [err, setErr] = useState('');
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let raf = 0; let ctx: AudioContext | null = null; let cancelled = false;
    navigator.mediaDevices?.getUserMedia(mediaFor(readPrefs(), camera)) // the devices chosen on Viva setup (F-VIVA-06)
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        setSt(s); if (video.current) video.current.srcObject = s;
        ctx = new AudioContext(); const an = ctx.createAnalyser(); ctx.createMediaStreamSource(s).connect(an);
        const buf = new Uint8Array(an.fftSize);
        const tick = () => { an.getByteTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x - 128)); setLevel(Math.min(1, m / 60)); raf = requestAnimationFrame(tick); };
        tick();
      })
      .catch(() => setErr(camera ? 'We need your microphone and camera. Allow them in the browser’s address bar, then reload this page.' : 'We need your microphone. Allow it in the browser’s address bar, then reload this page.'));
    return () => { cancelled = true; cancelAnimationFrame(raf); ctx?.close().catch(() => undefined); };
  }, [camera]);
  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="viva-check">
      <h1 style={{ margin: 0 }}>Check your mic{camera ? ' and camera' : ''}</h1>
      {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        {camera && <video ref={video} autoPlay muted playsInline style={{ width: 240, height: 180, borderRadius: 10, background: '#111', objectFit: 'cover' }} />}
        <div style={{ flex: 1, minWidth: 200 }}>
          <span className="lbl">Say something: the bar should move</span>
          <div style={{ height: 10, background: 'var(--s2)', borderRadius: 6, overflow: 'hidden' }}><div style={{ width: `${Math.round(level * 100)}%`, height: '100%', background: 'var(--accent, #c6e06a)', transition: 'width .08s' }} /></div>
        </div>
      </div>
      <div className="acts" style={{ justifyContent: 'flex-start', margin: 0 }}>
        <button className="btn p" disabled={!st || busy} data-testid="viva-begin" onClick={() => { setBusy(true); onReady(st!); }}>{busy ? 'Starting…' : 'Start the viva'}</button>
      </div>
    </section>
  );
}

/** Small JPEG from the camera (no video is recorded). */
async function snap(id: string, stream: MediaStream) {
  const track = stream.getVideoTracks()[0]; if (!track) return;
  const v = document.createElement('video'); v.srcObject = new MediaStream([track]); v.muted = true; await v.play().catch(() => undefined);
  await new Promise((r) => setTimeout(r, 300));
  const c = document.createElement('canvas'); c.width = 320; c.height = 240; c.getContext('2d')!.drawImage(v, 0, 0, 320, 240);
  await api(`/v1/student/assessments/${id}/viva/snapshot`, json('POST', { image: c.toDataURL('image/jpeg', 0.6) })).catch(() => undefined);
}

function useClock(startedAt: string, lengthMin: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, new Date(startedAt).getTime() + (lengthMin + 1) * 60_000 - now);
  return { left, label: `${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}` };
}

function Shell({ stream, clock, total, at, status, children, onEnd }: { stream: MediaStream; clock: string; total: number; at: number; status: string; children: React.ReactNode; onEnd: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const { confirm, node } = useConfirm();
  useEffect(() => { if (video.current) video.current.srcObject = stream; }, [stream]);
  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="viva-run">
      <div className="ch"><h1 style={{ margin: 0 }}>AI viva</h1><span className="pill n mono">{clock} left</span></div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <video ref={video} autoPlay muted playsInline style={{ width: 200, height: 150, borderRadius: 10, background: '#111', objectFit: 'cover' }} />
        <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="ms">Question {Math.min(at + 1, total)} of {total} · {status}</span>
          {children}
        </div>
      </div>
      <div className="acts" style={{ margin: 0 }}><button className="btn" onClick={async () => { if (await confirm('End the viva now? You can’t take it again, and questions you haven’t answered count as unanswered.', 'End viva', true)) onEnd(); }}>End viva</button></div>
      {node}
    </section>
  );
}

/** Browser voice: the question is read aloud (speech synthesis) and the answer is heard by the browser's speech recognition. */
function BrowserViva({ id, q: qs, start, stream, onEnd }: { id: string; q: string; start: Extract<Start, { mode: 'browser' }>; stream: MediaStream; onEnd: () => void }) {
  const [q, setQ] = useState({ index: start.index, question: start.question, done: start.done });
  const [said, setSaid] = useState('');
  const [typed, setTyped] = useState('');
  const [secs, setSecs] = useState(75);
  const [busy, setBusy] = useState(false);
  const rec = useRef<{ stop: () => void } | null>(null);
  const finalText = useRef('');
  const clock = useClock(start.startedAt, start.lengthMin);
  const toast = useToast();
  const prefs = readPrefs(); // F-VIVA-06: the student's own settings from Viva setup
  const SR = typeof window !== 'undefined' && prefs.answer === 'speak' ? ((window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition) : undefined;

  async function finish() { rec.current?.stop(); speechSynthesis.cancel(); await api(`/v1/student/assessments/${id}/viva/finish${qs}`, json('POST')).catch(() => undefined); onEnd(); }
  async function submit() {
    if (busy) return; setBusy(true); rec.current?.stop();
    const text = (SR ? finalText.current : typed).trim();
    try {
      const r = await api<{ done: boolean; index: number; question: string | null }>(`/v1/student/assessments/${id}/viva/answer${qs}`, json('POST', { index: q.index, text }));
      if (r.done) { onEnd(); return; }
      // Clear the box in the same update that shows the next question. Clearing it in an effect after the render
      // wiped anything typed in between, and that answer was saved as "(no answer)" (8 Dec 2026).
      setTyped(''); setQ(r);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  useEffect(() => { snap(id, stream); }, [id, stream]);
  useEffect(() => { if (q.done) { onEnd(); return; } if (q.index === 2) snap(id, stream); }, [q.index]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (clock.left === 0) finish(); }, [clock.left === 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ask the question aloud, then listen.
  useEffect(() => {
    if (!q.question) return;
    finalText.current = ''; setSaid(''); setSecs(75); // the typed box is cleared in submit()
    let r: any = null; let stopped = false;
    const listen = () => {
      if (!SR || stopped) return;
      r = new SR(); r.lang = 'en-IN'; r.continuous = true; r.interimResults = true;
      r.onresult = (e: any) => { let fin = '', tmp = ''; for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript + ' ') : (tmp += e.results[i][0].transcript)); finalText.current = fin; setSaid(fin + tmp); };
      r.onend = () => { if (!stopped) { try { r.start(); } catch { /* already running */ } } }; // Chrome stops after a pause: keep listening
      r.start();
    };
    rec.current = { stop: () => { stopped = true; try { r?.stop(); } catch { /* not running */ } } };
    void speak(q.index > 0 ? `${ack()} ${q.question}` : q.question, prefs).then(listen); // a human-sounding examiner (F-VIVA-06)
    const t = setInterval(() => setSecs((x) => x - 1), 1000);
    return () => { clearInterval(t); rec.current?.stop(); };
  }, [q.question]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (secs === 0) submit(); }, [secs === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Shell stream={stream} clock={clock.label} total={start.total} at={q.index} status={SR ? (said ? 'listening' : 'speak your answer') : 'type your answer'} onEnd={finish}>
      <p style={{ fontSize: prefs.large ? 22 : 18, margin: 0 }} data-testid="viva-question"><b>{q.question}</b></p>
      <div className="ms">{secs}s for this answer</div>
      {SR
        ? (prefs.captions ? <div className="card" style={{ background: 'var(--s2)', minHeight: 70 }} aria-live="polite">{said || <span className="ms">Your words appear here as you speak…</span>}</div> : <p className="ms" style={{ margin: 0 }}>Listening…</p>)
        : <>{prefs.answer !== 'type' && <div className="banner warn"><span>This browser can’t hear you, so type your answer. Chrome or Edge works best.</span></div>}
          <textarea className="in" rows={4} readOnly={busy} value={typed} onChange={(e) => setTyped(e.target.value)} onPaste={(e) => e.preventDefault()} aria-label="Your answer" /></>}
      <div className="acts" style={{ justifyContent: 'flex-start', margin: 0 }}>
        <button className="btn" onClick={() => { void speak(q.question ?? '', prefs); }}>Repeat question</button>
        <button className="btn p" disabled={busy} onClick={submit} data-testid="viva-next">{q.index + 1 >= start.total ? 'Finish' : 'Next question'}</button>
      </div>
    </Shell>
  );
}

/** Live voice with Gemini (short-lived token from our server): mic audio streams up, the examiner's voice streams back. */
function LiveViva({ id, q: qs, start, stream, onEnd }: { id: string; q: string; start: Extract<Start, { mode: 'live' }>; stream: MediaStream; onEnd: () => void }) {
  const [status, setStatus] = useState('connecting');
  const [lines, setLines] = useState<{ role: 'ai' | 'student'; text: string }[]>([]);
  const [asked, setAsked] = useState(0);
  const clock = useClock(start.startedAt, start.lengthMin);
  const ended = useRef(false);
  const ws = useRef<WebSocket | null>(null);
  const toast = useToast();

  async function finish() {
    if (ended.current) return; ended.current = true;
    ws.current?.close();
    await api(`/v1/student/assessments/${id}/viva/finish${qs}`, json('POST')).catch(() => undefined);
    onEnd();
  }
  useEffect(() => { if (clock.left === 0) finish(); }, [clock.left === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const inCtx = new AudioContext({ sampleRate: 16000 });
    const outCtx = new AudioContext({ sampleRate: 24000 });
    let playAt = 0; const playing: AudioBufferSourceNode[] = [];
    let ai = '', me = '';
    const pending: { role: 'ai' | 'student'; text: string }[] = [];
    const flushTurns = () => { if (!pending.length) return; const turns = pending.splice(0); api(`/v1/student/assessments/${id}/viva/turns${qs}`, json('POST', { turns })).catch(() => pending.unshift(...turns)); };
    const push = (role: 'ai' | 'student', text: string) => {
      const t = text.trim(); if (!t) return;
      pending.push({ role, text: t }); said.push({ role, text: t }); setLines((l) => [...l.slice(-6), { role, text: t }]);
      if (role === 'ai' && /\?/.test(t)) setAsked((n) => n + 1);
      flushTurns();
      if (role === 'ai' && /viva is complete/i.test(t)) setTimeout(finish, 2500);
    };
    // Everything said so far, so a reconnected examiner can pick up where it left off.
    const said: { role: 'ai' | 'student'; text: string }[] = [];
    let proc: ScriptProcessorNode | null = null;
    let sock: WebSocket;
    let tries = 0, gone = false, retry: ReturnType<typeof setTimeout> | undefined;
    const src = inCtx.createMediaStreamSource(stream);
    /**
     * Phase 1: if the network drops mid-viva, rejoin by itself. Wait until the browser is back online, ask our server for
     * a fresh token (the session is still in progress, so the clock keeps running), open a new socket and hand the examiner
     * the conversation so far. After 5 tries it asks the student to reload.
     */
    const reconnect = () => {
      if (ended.current || gone) return;
      if (tries >= 5) { setStatus('disconnected: reload this page to rejoin'); return; }
      setStatus('reconnecting…');
      const go = async () => {
        tries += 1;
        try { const f = await api<Start>(`/v1/student/assessments/${id}/viva/start${qs}`, json('POST')); if (f.mode !== 'live') throw new Error('no live'); connect(f, true); }
        catch { retry = setTimeout(reconnect, Math.min(16_000, 1000 * 2 ** tries)); }
      };
      if (navigator.onLine) void go(); else window.addEventListener('online', () => void go(), { once: true });
    };
    const connect = (tok: Extract<Start, { mode: 'live' }>, resumed: boolean) => {
    const url = `${tok.wsUrl}?access_token=${encodeURIComponent(tok.token)}`;
    sock = new WebSocket(url); ws.current = sock;
    sock.onopen = () => sock.send(JSON.stringify({ setup: { model: `models/${tok.model}`, generationConfig: { responseModalities: ['AUDIO'] }, inputAudioTranscription: {}, outputAudioTranscription: {} } }));
    sock.onmessage = async (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text());
      if (msg.setupComplete) {
        tries = 0;
        setStatus('listening');
        const hello = resumed
          ? `My connection dropped and I have rejoined. Here is the viva so far:\n${said.map((t) => `${t.role === 'ai' ? 'Examiner' : 'Student'}: ${t.text}`).join('\n') || '(nothing yet)'}\nPlease continue from where we stopped: do not repeat questions already answered; if my last answer was cut off, ask me to finish it.`
          : 'I am ready. Please start the viva.';
        sock.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: hello }] }], turnComplete: true } }));
        if (resumed) { toast('Reconnected: the viva continues.'); return; }
        proc = inCtx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = (e) => {
          if (sock.readyState !== 1) return;
          const f = e.inputBuffer.getChannelData(0); const pcm = new Int16Array(f.length);
          for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-1, Math.min(1, f[i]!)) * 0x7fff;
          let bin = ''; const b = new Uint8Array(pcm.buffer); for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]!);
          sock.send(JSON.stringify({ realtimeInput: { audio: { data: btoa(bin), mimeType: 'audio/pcm;rate=16000' } } }));
        };
        src.connect(proc); proc.connect(inCtx.destination);
        snap(id, stream);
        return;
      }
      const sc = msg.serverContent; if (!sc) return;
      if (sc.inputTranscription?.text) { if (ai) { push('ai', ai); ai = ''; } me += sc.inputTranscription.text; setStatus('hearing you'); }
      if (sc.outputTranscription?.text) { if (me) { push('student', me); me = ''; } ai += sc.outputTranscription.text; setStatus('examiner speaking'); }
      for (const p of sc.modelTurn?.parts ?? []) {
        if (!p.inlineData?.data) continue;
        const raw = atob(p.inlineData.data); const pcm = new Int16Array(raw.length / 2);
        for (let i = 0; i < pcm.length; i++) pcm[i] = (raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8)) << 16 >> 16;
        const buf = outCtx.createBuffer(1, pcm.length, 24000); const ch = buf.getChannelData(0); for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i]! / 0x8000;
        const node = outCtx.createBufferSource(); node.buffer = buf; node.connect(outCtx.destination);
        playAt = Math.max(playAt, outCtx.currentTime); node.start(playAt); playAt += buf.duration; playing.push(node);
      }
      if (sc.interrupted) { playing.splice(0).forEach((n) => { try { n.stop(); } catch { /* done */ } }); playAt = 0; }
      if (sc.turnComplete) { if (ai) { push('ai', ai); ai = ''; } setStatus('your turn'); }
    };
    sock.onerror = () => undefined; // onclose follows and reconnects
    sock.onclose = () => { if (me) { push('student', me); me = ''; } if (ai) { push('ai', ai); ai = ''; } flushTurns(); playing.splice(0).forEach((n) => { try { n.stop(); } catch { /* done */ } }); playAt = 0; if (ws.current === sock) reconnect(); };
    };
    connect(start, false);
    const offline = () => { if (sock.readyState <= 1) sock.close(); };
    window.addEventListener('offline', offline);
    // Two more photos during the viva.
    const t1 = setTimeout(() => snap(id, stream), 120_000), t2 = setTimeout(() => snap(id, stream), 300_000);
    return () => { gone = true; clearTimeout(t1); clearTimeout(t2); clearTimeout(retry); window.removeEventListener('offline', offline); proc?.disconnect(); sock.close(); inCtx.close().catch(() => undefined); outCtx.close().catch(() => undefined); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Shell stream={stream} clock={clock.label} total={start.total} at={Math.max(0, asked - 1)} status={status} onEnd={finish}>
      <div className="card" style={{ background: 'var(--s2)', minHeight: 120, display: 'flex', flexDirection: 'column', gap: 6 }} aria-live="polite">
        {lines.length ? lines.map((l, i) => <div key={i}><b>{l.role === 'ai' ? 'Examiner' : 'You'}:</b> {l.text}</div>) : <span className="ms">The examiner will greet you in a moment. Speak naturally; you can ask them to repeat a question.</span>}
      </div>
    </Shell>
  );
}

/** Right after "End viva" the session may still read in_progress: reload once so the transcript fix appears. */
function EndPoll({ reload }: { reload: () => unknown }) {
  useEffect(() => { const t = setTimeout(reload, 1500); return () => clearTimeout(t); }, [reload]);
  return null;
}

/**
 * F-VIVA-08: fix speech-to-text mistakes in your own answers, once, for a short time after the viva
 * (15 seconds per minute of viva). Marking starts when the time is up.
 */
function FixTranscript({ id, s, onDone }: { id: string; s: NonNullable<VivaInfo['session']>; onDone: () => unknown }) {
  const toast = useToast();
  const turns = s.transcript ?? [];
  const [answers, setAnswers] = useState<string[]>(() => turns.filter((t) => t.role === 'student').map((t) => t.text));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (s.edited) return <section className="card" style={{ marginTop: 12 }} data-testid="transcript-fixed"><b>Transcript fixed.</b> <span className="ms">Your corrected answers are the ones that get marked.</span></section>;
  if (!s.editUntil || !turns.length) return null;
  const left = Math.max(0, Math.round((new Date(s.editUntil).getTime() - now) / 1000));
  if (!left) return <section className="card" style={{ marginTop: 12 }}><span className="ms">The time to fix your transcript is over. Your answers are being marked as they were heard.</span></section>;
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  async function save() {
    setBusy(true);
    try { await api(`/v1/student/assessments/${id}/viva/transcript`, json('POST', { answers })); toast('Transcript fixed'); onDone(); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  let k = -1;
  return (
    <section className="card" style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="transcript-fix">
      <div className="ch"><b>Check what was heard</b><span className="pill a mono" data-testid="fix-clock">{clock} left</span></div>
      <p className="ms" style={{ margin: 0 }}>If the speech-to-text got your words wrong, fix them here. You can do this <b>once</b>, before the time runs out. Fix mistakes only; your faculty can see what was first heard.</p>
      {!editing ? <div><button className="btn p" onClick={() => setEditing(true)} data-testid="fix-open">Fix my transcript</button></div> : <>
        {turns.map((t, i) => {
          if (t.role === 'ai') return <div key={i} className="ms"><b>Examiner:</b> {t.text}</div>;
          const j = ++k;
          return <textarea key={i} className="in" rows={2} aria-label={`Your answer ${j + 1}`} value={answers[j] ?? ''} maxLength={4000} onChange={(e) => setAnswers((a) => a.map((x, n) => (n === j ? e.target.value : x)))} />;
        })}
        <div className="acts" style={{ margin: 0 }}><button className="btn" onClick={() => setEditing(false)}>Cancel</button>
          <button className="btn p" disabled={busy} onClick={save} data-testid="fix-save">Save (only once)</button></div>
      </>}
    </section>
  );
}
