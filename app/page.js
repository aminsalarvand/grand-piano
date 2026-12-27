'use client';
import { useEffect, useRef, useState } from 'react';
import { parseNotes, name, LESSONS, CHORDS } from './music';

const KEYS = Array.from({ length: 88 }, (_, i) => i + 21);
const isBlack = m => [1, 3, 6, 8, 10].includes(m % 12);
let w = 0;
const LAYOUT = KEYS.map(m => isBlack(m)
  ? { m, black: true, left: (w - 0.32) / 52 * 100, width: 0.64 / 52 * 100 }
  : { m, left: w++ / 52 * 100, width: 100 / 52 });

export default function Piano() {
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState({});
  const [tab, setTab] = useState('Import');
  const [status, setStatus] = useState('');
  const [text, setText] = useState('C4 E4 G4 C5:2 [C4 E4 G4]:4');
  const [lesson, setLesson] = useState(null);
  const [recording, setRecording] = useState(false);
  const [take, setTake] = useState([]);
  const [pedal, setPedal] = useState(false);
  const [all, setAll] = useState(false);
  const tone = useRef(), sampler = useRef(), timers = useRef([]), fingers = useRef({});
  const rec = useRef(null), held = useRef({}), sustain = useRef(false), scroller = useRef();

  useEffect(() => {
    let dead = false;
    import('tone').then(Tone => {
      const urls = {};
      for (let o = 0; o <= 7; o++) for (const n of ['A', 'C', 'D#', 'F#']) {
        if ((o === 0 && n !== 'A') || (o === 7 && n === 'D#') || (o === 7 && n === 'F#')) continue;
        urls[n + o] = n.replace('#', 's') + o + '.mp3';
      }
      urls.C8 = 'C8.mp3';
      const reverb = new Tone.Reverb({ decay: 2.8, wet: 0.18 }).toDestination();
      tone.current = Tone;
      sampler.current = new Tone.Sampler({ urls, release: 1.1,
        baseUrl: 'https://tonejs.github.io/audio/salamander/',
        onload: () => !dead && setReady(true) }).connect(reverb);
    });
    try { setTake(JSON.parse(localStorage.getItem('take') || '[]')); } catch {}
    return () => { dead = true; timers.current.forEach(clearTimeout); sampler.current?.dispose(); };
  }, []);

  useEffect(() => { center(60); }, []);
  function center(m) {
    const el = scroller.current, k = LAYOUT[m - 21];
    if (el && k) el.scrollTo({ left: k.left / 100 * el.scrollWidth - el.clientWidth / 2, behavior: 'smooth' });
  }

  function down(m) {
    if (!sampler.current?.loaded) return;
    tone.current.start();
    sampler.current.triggerAttack(name(m));
    held.current[m] = (held.current[m] || 0) + 1;
    setActive(a => ({ ...a, [m]: true }));
    if (rec.current) rec.current.open[m] = performance.now();
  }
  function up(m) {
    if (!held.current[m] || --held.current[m] > 0) return;
    if (!sustain.current) sampler.current.triggerRelease(name(m));
    setActive(a => ({ ...a, [m]: false }));
    const r = rec.current;
    if (r?.open[m]) {
      r.events.push({ m, t: (r.open[m] - r.start) / 1000, d: (performance.now() - r.open[m]) / 1000 });
      delete r.open[m];
    }
  }
  const later = (fn, s) => timers.current.push(setTimeout(fn, s * 1000));
  function stop() {
    timers.current.forEach(clearTimeout); timers.current = [];
    sampler.current?.releaseAll(); held.current = {}; setActive({});
  }
  function play(events) {
    stop();
    if (!events.length) return setStatus('No notes to play yet.');
    tone.current?.start();
    center(events[0].m);
    for (const e of events) { later(() => down(e.m), e.t); later(() => up(e.m), e.t + e.d * 0.95); }
  }

  const keyAt = e => Number(document.elementFromPoint(e.clientX, e.clientY)?.dataset.m) || null;
  function pointer(e, type) {
    const prev = fingers.current[e.pointerId];
    if (type === 'move' && prev === undefined) return;
    const m = type === 'end' ? null : keyAt(e);
    if (m !== prev) {
      if (prev) up(prev);
      if (m) { down(m); if (lesson && type === 'down') check(m); }
    }
    if (type === 'end') delete fingers.current[e.pointerId];
    else { fingers.current[e.pointerId] = m; if (type === 'down') e.currentTarget.setPointerCapture(e.pointerId); }
  }

  function check(m) {
    if (m !== lesson.notes[lesson.step].m) return;
    const step = lesson.step + 1;
    if (step === lesson.notes.length) { setLesson(null); return setStatus('Well done, you finished it.'); }
    setLesson({ ...lesson, step }); center(lesson.notes[step].m);
  }
  function learn(title) {
    stop();
    const notes = parseNotes(LESSONS[title]);
    setLesson({ title, notes, step: 0 }); center(notes[0].m);
    setStatus('Press the gold key.');
  }
  function random() {
    const scale = [0, 2, 4, 7, 9]; let t = 0; const out = [];
    for (let i = 0; i < 24; i++) {
      const d = Math.random() < 0.25 ? 0.6 : 0.3;
      out.push({ m: 60 + 12 * Math.floor(Math.random() * 2) + scale[Math.floor(Math.random() * 5)], t, d });
      t += d;
    }
    play(out);
  }
  async function load(file) {
    if (!file) return;
    try {
      if (/\.midi?$/i.test(file.name)) {
        const { Midi } = await import('@tonejs/midi');
        const midi = new Midi(await file.arrayBuffer());
        const ev = midi.tracks.filter(t => t.channel !== 9).flatMap(t => t.notes)
          .map(n => ({ m: n.midi, t: n.time, d: n.duration })).sort((a, b) => a.t - b.t);
        setStatus(`Playing ${file.name}`); play(ev);
      } else if (file.type.startsWith('image/')) {
        setStatus('Scanning the sheet…');
        const body = new FormData(); body.append('image', file);
        const res = await fetch('/api/scan', { method: 'POST', body });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setText(data.notes); setStatus('Scanned. Check the notes, then press Play.');
      } else { setText(await file.text()); setStatus('Loaded. Press Play.'); }
    } catch (e) { setStatus(`Could not read the file: ${e.message}`); }
  }
  function toggleRecord() {
    if (!recording) { stop(); rec.current = { start: performance.now(), events: [], open: {} }; setRecording(true); return; }
    Object.keys(rec.current.open).forEach(m => { held.current[m] = 1; up(Number(m)); });
    const ev = rec.current.events.sort((a, b) => a.t - b.t);
    rec.current = null; setRecording(false);
    const first = ev[0]?.t || 0;
    const out = ev.map(e => ({ ...e, t: e.t - first }));
    setTake(out); try { localStorage.setItem('take', JSON.stringify(out)); } catch {}
  }
  function chord(notes) { notes.forEach(m => { down(m); later(() => up(m), 1.2); }); center(notes[1]); }
  function togglePedal() {
    sustain.current = !pedal; setPedal(!pedal);
    if (pedal) KEYS.filter(m => !held.current[m]).forEach(m => sampler.current?.triggerRelease(name(m)));
  }
  const target = lesson?.notes[lesson.step].m;

  return (
    <main>
      <div className="rotate">Turn your device sideways to play.</div>
      <nav>
        {['Import', 'Learn', 'Random', 'Chords'].map(t =>
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => { stop(); setLesson(null); setTab(t); setStatus(''); }}>{t}</button>)}
        <span className="status">{ready ? status : 'Loading piano sound…'}</span>
        <button className={pedal ? 'on' : ''} onClick={togglePedal}>Pedal</button>
        <button onClick={stop}>Stop</button>
      </nav>
      <section className="panel">
        {tab === 'Import' && <>
          <label className="btn">Open MIDI, text or photo
            <input type="file" hidden accept=".mid,.midi,.txt,image/*" onChange={e => { load(e.target.files[0]); e.target.value = ''; }} /></label>
          <input className="notes" value={text} onChange={e => setText(e.target.value)} aria-label="Notes" />
          <button onClick={() => play(parseNotes(text))}>Play</button></>}
        {tab === 'Learn' && <>
          {Object.keys(LESSONS).map(t => <button key={t} onClick={() => learn(t)}>{t}</button>)}
          {lesson && <><button onClick={() => play(lesson.notes)}>Listen</button>
            <b>Next: {name(target)} ({lesson.step + 1}/{lesson.notes.length})</b></>}</>}
        {tab === 'Random' && <button onClick={random}>Play random notes</button>}
        {tab === 'Chords' && <>
          {Object.entries(CHORDS).map(([c, n]) => <button key={c} onPointerDown={() => chord(n)}>{c}</button>)}
          <button className={recording ? 'rec' : ''} onClick={toggleRecord}>{recording ? 'Save recording' : 'Record'}</button>
          <button disabled={recording} onClick={() => play(take)}>Play recording</button></>}
      </section>

      <svg className="grand" viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true">
        <path className="case" d="M4 260V30Q4 4 40 4H300C470 4 480 120 650 135S996 150 996 215V260Z" />
        <path className="plate" d="M20 250V36Q20 20 45 20H295C455 20 470 135 645 150S980 165 980 220V250Z" />
        {LAYOUT.map(k => {
          const x = 28 + (k.m - 21) * 10.8;
          const top = x < 300 ? 28 : x < 650 ? 28 + (x - 300) * 0.38 : 162 + (x - 650) * 0.18;
          return <line key={k.m} x1={x} x2={x} y1={top} y2="245" className={active[k.m] ? 'string lit' : 'string'} />;
        })}
        <rect x="4" y="244" width="992" height="10" fill="#8e1f2c" />
      </svg>

      <div className="keybed">
        <div className="scroll" ref={scroller}>
          <div className="keys" style={{ width: all ? '100%' : 2288 }}
            onPointerDown={e => pointer(e, 'down')} onPointerMove={e => pointer(e, 'move')}
            onPointerUp={e => pointer(e, 'end')} onPointerCancel={e => pointer(e, 'end')}>
            {LAYOUT.map(k => <div key={k.m} data-m={k.m}
              className={`key ${k.black ? 'black' : 'white'} ${active[k.m] ? 'down' : ''} ${target === k.m ? 'target' : ''}`}
              style={{ left: k.left + '%', width: k.width + '%' }}>
              {k.m % 12 === 0 && <small>{name(k.m)}</small>}</div>)}
          </div>
        </div>
      </div>
      <footer>
        <button onClick={() => scroller.current.scrollBy({ left: -308, behavior: 'smooth' })}>Lower</button>
        <button onClick={() => setAll(!all)}>{all ? 'Large keys' : 'All 88 keys'}</button>
        <button onClick={() => scroller.current.scrollBy({ left: 308, behavior: 'smooth' })}>Higher</button>
      </footer>
    </main>
  );
}
