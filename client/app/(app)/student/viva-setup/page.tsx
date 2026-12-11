'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { RoleGate } from '@/components/role-gate';
import { Icon } from '@/components/icons';
import { ErrorCard, Loading, Modal, errText, useToast } from '@/components/ui';
import { vivaWhen } from '@/components/viva-card';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { ack, mediaFor, speak, speechRecognition, useVivaPrefs, type VivaPrefs } from '@/lib/viva-prefs';

/**
 * F-VIVA-06 (9 Dec 2026): Viva setup, from the top bar. Laid out like a video-call "ready to join" screen: your camera
 * tile with a live mic level, the AI examiner's tile (its mic lights up when it speaks), device and voice settings, then
 * a dummy viva in the same call layout. The dummy viva is allowed once a day (kept on the server); afterwards this page
 * is paused until tomorrow and points the student to their real vivas. Nothing is recorded, sent or marked.
 */
export default function VivaSetupPage() {
  return <RoleGate role="student"><Setup /></RoleGate>;
}

interface Status { allowed?: boolean; nextOpensAt?: string | null; doneToday: boolean; startedToday: boolean; nextAt: string; lastDoneAt: string | null; openVivas: { assessmentId: string; title: string; status: string; closesAt: string }[] }

const DUMMY = [
  'Hi, I’m your AI examiner for today’s practice. To start, tell me your name and what you’re studying.',
  'Describe one project you’ve worked on, in two or three sentences.',
  'What was one problem you ran into, and how did you solve it?',
];
const BYE = 'Thank you, that’s the end of the dummy viva. You’re all set.';

const CSS = `
.vs-stage{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(280px,1fr);gap:16px;align-items:stretch}
@media (max-width:900px){.vs-stage{grid-template-columns:1fr}}
.vs-tile{position:relative;border-radius:16px;background:#151515;border:1px solid var(--line,#2a2a2a);overflow:hidden;min-height:280px;display:flex;align-items:center;justify-content:center}
.vs-tile video{width:100%;height:100%;object-fit:cover;position:absolute;inset:0;transform:scaleX(-1)}
.vs-name{position:absolute;left:12px;bottom:12px;background:rgba(0,0,0,.6);padding:4px 10px;border-radius:8px;font-size:13px;display:flex;gap:6px;align-items:center}
.vs-ctl{display:flex;gap:12px;justify-content:center;margin-top:12px}
.vs-round{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--line,#333);background:#1d1d1d;color:inherit;cursor:pointer}
.vs-round.off{background:#b3261e;border-color:#b3261e}
.vs-round.end{background:#b3261e;border-color:#b3261e;width:64px;border-radius:24px}
.vs-av{width:96px;height:96px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,#c6e06a,#6aa84f);color:#111;font-weight:700;font-size:28px;position:relative}
.vs-av.talk::after{content:'';position:absolute;inset:-8px;border-radius:50%;border:3px solid #c6e06a;animation:vs-pulse 1s ease-out infinite}
@keyframes vs-pulse{0%{transform:scale(.95);opacity:1}100%{transform:scale(1.25);opacity:0}}
.vs-mic{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#2a2a2a}
.vs-mic.on{background:#c6e06a;color:#111}
.vs-bars{display:inline-flex;gap:2px;align-items:flex-end;height:14px}
.vs-bars i{width:3px;background:#c6e06a;border-radius:2px;transition:height .08s}
.vs-cap{background:rgba(0,0,0,.7);border-radius:10px;padding:10px 14px;margin-top:12px;min-height:48px}
`;

function Bars({ level }: { level: number }) {
  return <span className="vs-bars" aria-hidden>{[0.6, 1, 0.75].map((k, i) => <i key={i} style={{ height: `${Math.max(3, Math.min(14, level * 14 * k * 1.4))}px` }} />)}</span>;
}

function Setup() {
  const { data: st, error, loading, reload } = useApi<Status>('/v1/student/viva-setup');
  const [p, save] = useVivaPrefs();
  const toast = useToast();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [mediaErr, setMediaErr] = useState('');
  const [level, setLevel] = useState(0);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [settings, setSettings] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [talking, setTalking] = useState(false);
  const [mode, setMode] = useState<'lobby' | 'call' | 'done'>('lobby');
  const [popup, setPopup] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const canHear = !!speechRecognition();
  const locked = st?.allowed === false;
  const paused = locked || (!!st?.doneToday && mode !== 'call');

  // Camera and mic (again when the chosen device changes). Stopped while paused.
  useEffect(() => {
    if (paused) return;
    let raf = 0; let ctx: AudioContext | null = null; let s: MediaStream | null = null; let gone = false;
    navigator.mediaDevices?.getUserMedia(mediaFor(p, true)).then(async (m) => {
      if (gone) { m.getTracks().forEach((t) => t.stop()); return; }
      s = m; setStream(m); setMediaErr('');
      setDevices(await navigator.mediaDevices.enumerateDevices());
      ctx = new AudioContext(); const an = ctx.createAnalyser(); ctx.createMediaStreamSource(m).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const tick = () => { an.getByteTimeDomainData(buf); let mx = 0; for (const x of buf) mx = Math.max(mx, Math.abs(x - 128)); setLevel(Math.min(1, mx / 60)); raf = requestAnimationFrame(tick); };
      tick();
    }).catch(() => setMediaErr('We need your microphone and camera. Allow them in the browser’s address bar, then reload this page.'));
    return () => { gone = true; cancelAnimationFrame(raf); ctx?.close().catch(() => undefined); s?.getTracks().forEach((t) => t.stop()); setStream(null); };
  }, [p.micId, p.camId, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (video.current) video.current.srcObject = stream; }, [stream, mode]);
  useEffect(() => { stream?.getAudioTracks().forEach((t) => { t.enabled = micOn; }); stream?.getVideoTracks().forEach((t) => { t.enabled = camOn; }); }, [stream, micOn, camOn]);
  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return;
    const load = () => setVoices(speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en')));
    load(); speechSynthesis.addEventListener('voiceschanged', load);
    return () => { speechSynthesis.removeEventListener('voiceschanged', load); speechSynthesis.cancel(); };
  }, []);

  if (loading && !st) return <main className="wrap"><Loading /></main>;
  if (error || !st) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  if (locked) return (
    <main className="wrap" data-testid="viva-setup-locked">
      <h1>Viva setup</h1>
      <div className="card dcol" style={{ gap: 8, maxWidth: 640 }}>
        <b>Viva setup opens 24 hours before your viva.</b>
        <span className="ms">{st.nextOpensAt ? `It opens on ${new Date(st.nextOpensAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} and stays open until that viva closes.` : 'You have no viva coming up. It opens once you submit work for an assessment that has an AI viva.'}</span>
        <span className="ms">There you can check your camera, mic and network and take a short dummy viva.</span>
      </div>
    </main>
  );

  async function join() {
    try { await api('/v1/student/viva-setup/start', json('POST', {})); setMode('call'); }
    catch (e) { toast(errText(e)); reload(); }
  }
  async function finished() {
    try { await api('/v1/student/viva-setup/complete', json('POST', {})); } catch (e) { toast(errText(e)); }
    await reload(); setMode('done'); setPopup(true);
  }

  const mics = devices.filter((d) => d.kind === 'audioinput');
  const cams = devices.filter((d) => d.kind === 'videoinput');
  const micLive = micOn && !!stream?.getAudioTracks().length;
  const camLive = camOn && !!stream?.getVideoTracks().length;
  const nextText = new Date(st.nextAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  const youTile = (
    <div className="vs-tile" data-testid="you-tile">
      {camLive ? <video ref={video} autoPlay muted playsInline /> : <div className="vs-av" style={{ background: '#333', color: '#ddd' }}>You</div>}
      <span className="vs-name"><span className={`vs-mic ${micLive && level > 0.08 ? 'on' : ''}`}><Icon n="mic" s={14} /></span>You{micLive ? <Bars level={level} /> : <span className="ms"> · muted</span>}</span>
    </div>
  );
  const examinerTile = (
    <div className="vs-tile" data-testid="examiner-tile" style={{ flexDirection: 'column', gap: 14 }}>
      <div className={`vs-av ${talking ? 'talk' : ''}`}>AI</div>
      <span className="vs-name" data-testid="examiner-mic"><span className={`vs-mic ${talking ? 'on' : ''}`}><Icon n="mic" s={14} /></span>AI Examiner{talking ? <span className="ms"> · speaking</span> : ''}</span>
    </div>
  );

  return (
    <main className="wrap" style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: p.large ? 18 : undefined }}>
      <style>{CSS}</style>
      <div className="head"><div><h1>Viva setup</h1>
        <p className="sub">Check your camera, mic and the examiner’s voice, then take a dummy viva, once a day. Nothing here is recorded or marked, and your faculty don’t see it.</p></div></div>
      {mediaErr && !paused && <div className="banner warn" role="alert"><span>{mediaErr}</span></div>}

      {paused && <section className="card hcard" data-testid="setup-paused">
        <h2>Dummy viva done for today</h2>
        <p style={{ margin: 0 }}>You can take another from <b>{nextText}</b>. Your settings are saved and used in every viva.</p>
        <OpenVivas st={st} />
        <div className="acts" style={{ justifyContent: 'flex-start', margin: 0 }}><button className="btn" onClick={() => setSettings((x) => !x)}>{settings ? 'Hide settings' : 'Change settings'}</button></div>
        {settings && <Settings p={p} save={save} mics={mics} cams={cams} voices={voices} canHear={canHear} />}
      </section>}

      {!paused && mode === 'lobby' && <>
        <div className="vs-stage">
          <div>{youTile}
            <div className="vs-ctl">
              <button className={`vs-round ${micOn ? '' : 'off'}`} aria-label={micOn ? 'Turn off microphone' : 'Turn on microphone'} onClick={() => setMicOn((x) => !x)}><Icon n="mic" s={20} /></button>
              <button className={`vs-round ${camOn ? '' : 'off'}`} aria-label={camOn ? 'Turn off camera' : 'Turn on camera'} onClick={() => setCamOn((x) => !x)}><Icon n="cam" s={20} /></button>
              <button className="vs-round" aria-label="Settings" aria-expanded={settings} onClick={() => setSettings((x) => !x)}><Icon n="gear" s={20} /></button>
            </div>
          </div>
          <section className="card hcard" style={{ display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'center' }} data-testid="setup-join">
            <h2 style={{ margin: 0 }}>Ready for your dummy viva?</h2>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div className={`vs-av ${talking ? 'talk' : ''}`} style={{ width: 48, height: 48, fontSize: 16 }}>AI</div>
              <div><b>AI Examiner</b> is waiting<div className="ms" data-testid="examiner-mic-lobby"><span className={`vs-mic ${talking ? 'on' : ''}`} style={{ width: 20, height: 20 }}><Icon n="mic" s={11} /></span> {talking ? 'speaking' : 'mic on'}</div></div>
            </div>
            <ul className="rules" style={{ margin: 0 }}>
              <li>{micLive ? '✓' : '○'} Microphone {micLive ? (level > 0.08 ? '(we can hear you)' : '(say something)') : '(off or not allowed)'}</li>
              <li>{camLive ? '✓' : '○'} Camera</li>
              <li>{canHear ? '✓ Speech recognition works in this browser' : '○ This browser can’t hear speech: you’ll type (Chrome or Edge can listen)'}</li>
            </ul>
            <div className="acts" style={{ justifyContent: 'flex-start', margin: 0 }}>
              <button className="btn" onClick={() => speak('Hello. This is how I’ll sound in your viva. Take your time with each answer.', p, setTalking)} data-testid="setup-test-voice">Hear the examiner</button>
              <button className="btn p" onClick={join} data-testid="dummy-start">Join dummy viva</button>
            </div>
            <p className="ms" style={{ margin: 0 }}>3 easy questions, about 2 minutes. You can take one dummy viva a day.</p>
          </section>
        </div>
        {settings && <section className="card hcard"><Settings p={p} save={save} mics={mics} cams={cams} voices={voices} canHear={canHear} /></section>}
      </>}

      {mode === 'call' && <Call p={p} you={youTile} examiner={examinerTile} talking={talking} setTalking={setTalking} canHear={canHear}
        micOn={micOn} camOn={camOn} toggleMic={() => setMicOn((x) => !x)} toggleCam={() => setCamOn((x) => !x)} onDone={finished} />}

      {popup && <Modal title="Dummy viva completed" onClose={() => setPopup(false)}>
        <div data-testid="dummy-done-popup" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 17 }}>Nice work, you’re set up. <b>Hop on to your actual viva{st.openVivas.length === 1 ? '' : 's'}.</b></p>
          <OpenVivas st={st} />
          <p className="ms" style={{ margin: 0 }}>Viva setup is paused until {nextText}.</p>
          <div className="acts" style={{ marginTop: 4 }}><button className="btn" onClick={() => setPopup(false)}>Close</button>
            {st.openVivas[0] && <Link className="btn p" href={`/student/assessments/${st.openVivas[0].assessmentId}/viva`} data-testid="popup-go-viva">Go to my viva</Link>}</div>
        </div>
      </Modal>}
    </main>
  );
}

function OpenVivas({ st }: { st: Status }) {
  if (!st.openVivas.length) return <p className="ms" style={{ margin: 0 }} data-testid="no-open-vivas">No viva is open for you right now. One opens after you submit a project and the AI has evaluated it.</p>;
  return (
    <ul className="rules" style={{ margin: 0 }} data-testid="open-vivas">
      {st.openVivas.map((v) => <li key={v.assessmentId}><Link className="lnk" href={`/student/assessments/${v.assessmentId}/viva`}>{v.title}</Link> <span className="ms">· {v.status === 'in_progress' ? 'started, rejoin' : 'open'} until {vivaWhen(v.closesAt)}</span></li>)}
    </ul>
  );
}

function Settings({ p, save, mics, cams, voices, canHear }: { p: VivaPrefs; save: (x: Partial<VivaPrefs>) => void; mics: MediaDeviceInfo[]; cams: MediaDeviceInfo[]; voices: SpeechSynthesisVoice[]; canHear: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="setup-settings">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
        <label><span className="lbl">Microphone</span>
          <select className="in" aria-label="Microphone" value={p.micId ?? ''} onChange={(e) => save({ micId: e.target.value || null })}>
            <option value="">Default</option>{mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}</select></label>
        <label><span className="lbl">Camera</span>
          <select className="in" aria-label="Camera" value={p.camId ?? ''} onChange={(e) => save({ camId: e.target.value || null })}>
            <option value="">Default</option>{cams.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}</select></label>
        <label><span className="lbl">Examiner voice</span>
          <select className="in" aria-label="Examiner voice" value={p.voice ?? ''} onChange={(e) => save({ voice: e.target.value || null })}>
            <option value="">Most natural available</option>{voices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}</select></label>
        <label><span className="lbl">Examiner speed</span>
          <select className="in" aria-label="Examiner speed" value={p.rate} onChange={(e) => save({ rate: Number(e.target.value) })}>
            <option value={0.85}>Slower</option><option value={0.95}>Normal</option><option value={1.05}>Faster</option></select></label>
        <label><span className="lbl">I answer by</span>
          <select className="in" aria-label="I answer by" value={p.answer} onChange={(e) => save({ answer: e.target.value as VivaPrefs['answer'] })}>
            <option value="speak" disabled={!canHear}>Speaking{canHear ? '' : ' (not in this browser)'}</option><option value="type">Typing</option></select></label>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={p.captions} onChange={(e) => save({ captions: e.target.checked })} /> Show my words on screen as I speak (captions)</label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={p.large} onChange={(e) => save({ large: e.target.checked })} /> Larger text</label>
    </div>
  );
}

/** The dummy viva in a call layout: examiner tile and your tile, captions, and a control bar. */
function Call({ p, you, examiner, talking, setTalking, canHear, micOn, camOn, toggleMic, toggleCam, onDone }: {
  p: VivaPrefs; you: React.ReactNode; examiner: React.ReactNode; talking: boolean; setTalking: (b: boolean) => void; canHear: boolean;
  micOn: boolean; camOn: boolean; toggleMic: () => void; toggleCam: () => void; onDone: () => void;
}) {
  const [i, setI] = useState(0);
  const [said, setSaid] = useState('');
  const [typed, setTyped] = useState('');
  const rec = useRef<{ stop: () => void } | null>(null);
  const SR = speechRecognition();
  const speaking = p.answer === 'speak' && canHear && !!SR;

  useEffect(() => {
    if (i >= DUMMY.length) return;
    setSaid(''); setTyped('');
    let stopped = false; let r: InstanceType<NonNullable<typeof SR>> | null = null;
    void speak(i > 0 ? `${ack()} ${DUMMY[i]}` : DUMMY[i]!, p, setTalking).then(() => {
      if (!speaking || stopped || !SR) return;
      r = new SR(); r.lang = 'en-IN'; r.continuous = true; r.interimResults = true;
      r.onresult = (e: any) => { let t = ''; for (let k = 0; k < e.results.length; k++) t += e.results[k][0].transcript + ' '; setSaid(t.trim()); };
      r.onend = () => { if (!stopped) { try { r?.start(); } catch { /* running */ } } };
      try { r.start(); } catch { /* no mic */ }
    });
    rec.current = { stop: () => { stopped = true; try { r?.stop(); } catch { /* not running */ } } };
    return () => rec.current?.stop();
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  async function next() {
    rec.current?.stop();
    if (i + 1 >= DUMMY.length) { setI(DUMMY.length); await speak(BYE, p, setTalking); onDone(); return; }
    setI(i + 1);
  }

  return (
    <section className="card hcard" data-testid="dummy-call">
      <div className="ch"><h2 style={{ margin: 0 }}>Dummy viva</h2><span className="pill n">Question {Math.min(i + 1, DUMMY.length)} of {DUMMY.length} · not recorded</span></div>
      <div className="vs-stage" style={{ gridTemplateColumns: '1fr 1fr' }}>{examiner}{you}</div>
      <div className="vs-cap" aria-live="polite">
        <div data-testid="dummy-question" style={{ fontSize: p.large ? 20 : 16 }}><b>AI Examiner:</b> {i < DUMMY.length ? DUMMY[i] : BYE}</div>
        {i < DUMMY.length && (speaking
          ? (p.captions && <div className="ms" style={{ marginTop: 6 }}><b>You:</b> {said || (talking ? '…' : 'speak your answer')}</div>)
          : <textarea className="in" rows={2} style={{ marginTop: 8 }} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Your answer" placeholder="Type your answer" />)}
      </div>
      <div className="vs-ctl">
        <button className={`vs-round ${micOn ? '' : 'off'}`} aria-label={micOn ? 'Turn off microphone' : 'Turn on microphone'} onClick={toggleMic}><Icon n="mic" s={20} /></button>
        <button className={`vs-round ${camOn ? '' : 'off'}`} aria-label={camOn ? 'Turn off camera' : 'Turn on camera'} onClick={toggleCam}><Icon n="cam" s={20} /></button>
        <button className="vs-round" aria-label="Repeat question" onClick={() => i < DUMMY.length && speak(DUMMY[i]!, p, setTalking)}>↻</button>
        {i < DUMMY.length && <button className="btn p" onClick={next} data-testid="dummy-next">{i + 1 >= DUMMY.length ? 'Finish' : 'Next question'}</button>}
      </div>
    </section>
  );
}
