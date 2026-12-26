import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// ---------- Small helpers ----------
const TYPES = {
  dream: { label: 'Dream', icon: '✧', hint: 'Describe your dream…', plural: 'Dreams' },
  writing: { label: 'Spirit writing', icon: '✒', hint: 'Type your spirit writing…', plural: 'Spirit writing' },
  signs: { label: 'Sign', icon: '✦', hint: 'What sign did you notice?', plural: 'Signs' },
}
const UNCENSORED = /uncensor|abliterat|venice|dolphin|hermes|nous|lumimaid|euryale|magnum|cydonia|anubis|rocinante|stheno|rp|roleplay/i

function getKey() { try { return localStorage.getItem('spirit-key') || '' } catch { return '' } }
function setKeyStore(v) { try { localStorage.setItem('spirit-key', v) } catch {} }

function ukParts(t = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t))
}
function prevMonth() {
  const [y, m] = ukParts().split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 2, 15))
  return d.toISOString().slice(0, 7)
}
function niceDate(t) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(t))
}
function monthName(month) {
  const [y, m] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15)))
}

async function api(path, key, opts = {}) {
  const r = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'x-spirit-key': key, ...(opts.headers || {}) },
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const e = new Error(j.error || `Error ${r.status}`); e.status = r.status; throw e }
  return j
}

// Shows Elias's words: paragraphs, and "## " lines as headings
function Words({ text }) {
  const blocks = String(text || '').replace(/\*\*/g, '').split(/\n{2,}|\n(?=#)/)
  return blocks.map((b, i) => {
    const s = b.trim()
    if (!s) return null
    if (/^#{1,4}\s/.test(s)) {
      const [head, ...rest] = s.split('\n')
      return (
        <React.Fragment key={i}>
          <h3 className="wordshead">{head.replace(/^#+\s*/, '')}</h3>
          {rest.length > 0 && <p>{rest.join('\n')}</p>}
        </React.Fragment>
      )
    }
    return <p key={i}>{s}</p>
  })
}

// ---------- App shell ----------
export default function App() {
  const [key, setKey] = useState(getKey())
  const [locked, setLocked] = useState(!getKey())
  const [view, setView] = useState({ name: 'talk' })

  useEffect(() => {
    if (locked) return
    // Quietly prepare last month's reading if it hasn't been made yet
    api('/api/monthly', key, { method: 'POST', body: JSON.stringify({ month: prevMonth(), onlyIfMissing: true }) }).catch(() => {})
  }, [locked])

  if (locked) return <Lock onUnlock={k => { setKeyStore(k); setKey(k); setLocked(false) }} />
  const onAuthFail = () => { setKeyStore(''); setLocked(true) }
  const props = { apiKey: key, onAuthFail, go: setView }

  const tab = ['journal', 'entry', 'compose'].includes(view.name) ? 'journal'
    : ['readings', 'reading', 'book', 'letters', 'letter'].includes(view.name) ? 'readings'
    : view.name === 'evidence' ? 'evidence'
    : ['studies', 'study'].includes(view.name) ? 'studies'
    : ['library', 'lib'].includes(view.name) ? 'library'
    : view.name === 'settings' ? 'settings' : 'talk'

  return (
    <div className="app">
      <div className="stars" aria-hidden="true" />
      <div className="screen">
        {view.name === 'talk' && <Talk {...props} />}
        {view.name === 'journal' && <Journal {...props} filter={view.filter} />}
        {view.name === 'compose' && <Entry {...props} compose={view.type} />}
        {view.name === 'entry' && <Entry {...props} id={view.id} create={view.create} />}
        {view.name === 'readings' && <Readings {...props} />}
        {view.name === 'reading' && <Reading {...props} month={view.month} />}
        {view.name === 'book' && <BookView {...props} />}
        {view.name === 'letters' && <Letters {...props} />}
        {view.name === 'letter' && <Letter {...props} id={view.id} />}
        {view.name === 'evidence' && <Evidence {...props} />}
        {view.name === 'studies' && <Studies {...props} />}
        {view.name === 'study' && <Study {...props} id={view.id} topic={view.topic} />}
        {view.name === 'library' && <Library {...props} />}
        {view.name === 'lib' && <LibItem {...props} id={view.id} />}
        {view.name === 'settings' && <Settings {...props} />}
      </div>
      <nav className="tabs">
        <button className={tab === 'talk' ? 'on' : ''} onClick={() => setView({ name: 'talk' })}><span>☾</span>Talk</button>
        <button className={tab === 'journal' ? 'on' : ''} onClick={() => setView({ name: 'journal' })}><span>✧</span>Journal</button>
        <button className={tab === 'studies' ? 'on' : ''} onClick={() => setView({ name: 'studies' })}><span>📜</span>Studies</button>
        <button className={tab === 'readings' ? 'on' : ''} onClick={() => setView({ name: 'readings' })}><span>✦</span>Monthly</button>
        <button className={tab === 'library' ? 'on' : ''} onClick={() => setView({ name: 'library' })}><span>📚</span>Library</button>
        <button className={tab === 'evidence' ? 'on' : ''} onClick={() => setView({ name: 'evidence' })}><span>❂</span>Evidence</button>
      </nav>
    </div>
  )
}

function Lock({ onUnlock }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const go = async e => {
    e.preventDefault()
    try { await api('/api/settings', pw); onUnlock(pw) }
    catch (x) { setErr(x.status === 401 ? 'That password isn’t right.' : x.message) }
  }
  return (
    <div className="app">
      <div className="stars" aria-hidden="true" />
      <form className="lock" onSubmit={go}>
        <div className="moon" />
        <h1>Spirit</h1>
        <p className="sub">Enter your password</p>
        <input type="password" value={pw} onChange={e => setPw(e.target.value)} autoFocus />
        <button className="primary" type="submit">Enter</button>
        {err && <p className="err">{err}</p>}
      </form>
    </div>
  )
}

function Header({ title, onBack, right }) {
  return (
    <header className="top">
      {onBack ? <button className="icon" onClick={onBack} aria-label="Back">‹</button> : <span className="icon" />}
      <div className="title">{title}</div>
      {right || <span className="icon" />}
    </header>
  )
}

// ---------- Copy button (same as Light's) ----------
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older phones: fall back to a hidden text box
    try {
      const box = document.createElement('textarea')
      box.value = text
      box.setAttribute('readonly', '')
      box.style.position = 'fixed'
      box.style.opacity = '0'
      document.body.appendChild(box)
      box.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(box)
      return ok
    } catch { return false }
  }
}

function CopyButton({ text }) {
  const [done, setDone] = useState('')
  const copy = async () => {
    const ok = await copyText(String(text || '').replace(/\*\*/g, ''))
    setDone(ok ? 'Copied ✓' : 'Couldn’t copy')
    setTimeout(() => setDone(''), 1500)
  }
  return <button type="button" className="copy-btn" onClick={copy} aria-label="Copy message">{done || 'Copy'}</button>
}

// ---------- Speak instead of typing (uses the phone's own free speech-to-text) ----------
const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)

function useDictation(text, setText) {
  const [listening, setListening] = useState(false)
  const recRef = useRef(null)
  const wantRef = useRef(false)
  const baseRef = useRef('')
  const textRef = useRef(text)
  textRef.current = text

  const stop = () => {
    wantRef.current = false
    setListening(false)
    try { recRef.current?.stop() } catch {}
  }

  const startSession = () => {
    const rec = new SpeechRec()
    rec.lang = 'en-GB'
    rec.continuous = true
    rec.interimResults = true
    baseRef.current = textRef.current
    rec.onresult = e => {
      let said = ''
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript
      said = said.trim()
      const base = baseRef.current.trim()
      setText(base && said ? base + ' ' + said : base || said)
    }
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        wantRef.current = false
        setTimeout(() => window.alert('Spirit needs permission to use your microphone. Tap the icon next to the web address, allow the microphone, then try again.'), 0)
      }
    }
    // Phones stop listening after a pause, so keep going until you tap stop
    rec.onend = () => {
      if (wantRef.current) { try { startSession() } catch { stop() } }
      else setListening(false)
    }
    recRef.current = rec
    rec.start()
  }

  const start = () => {
    if (!SpeechRec) return
    wantRef.current = true
    setListening(true)
    try { startSession() } catch { stop() }
  }

  useEffect(() => () => { wantRef.current = false; try { recRef.current?.abort() } catch {} }, [])

  return { supported: !!SpeechRec, listening, stop, toggle: () => (wantRef.current ? stop() : start()) }
}

// ---------- Elias's voice ----------
// Reads text aloud: Elias's chosen voice from NanoGPT, or the phone's own free voice if that isn't available.
let voiceSettings = null
const player = { stop: null } // only one thing reads at a time

function speakableText(text) {
  return String(text || '')
    .replace(/\[\[[\s\S]*?\]\]/g, ' ')
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*/g, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[_#>~`|*]/g, ' ')
    .trim()
}

// Splits long text into pieces of about 1,100 characters, at paragraph or sentence ends
function voiceChunks(text, size = 1100) {
  const out = []
  let cur = ''
  const parts = speakableText(text).split(/\n\s*\n|(?<=[.!?…])\s+/)
  for (const p of parts) {
    const piece = p.replace(/\s+/g, ' ').trim()
    if (!piece) continue
    if ((cur + ' ' + piece).length > size && cur) { out.push(cur); cur = piece }
    else cur = cur ? cur + ' ' + piece : piece
    while (cur.length > size * 1.6) { out.push(cur.slice(0, size)); cur = cur.slice(size) }
  }
  if (cur) out.push(cur)
  return out
}

function deviceVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || []
  return voices.find(v => /en-GB/i.test(v.lang) && /male|george|daniel|arthur|brian|oliver/i.test(v.name))
    || voices.find(v => /en-GB/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang)) || null
}

function speakOnDevice(chunks, speed, onEnd) {
  const synth = window.speechSynthesis
  if (!synth) { onEnd(); return () => {} }
  let stopped = false
  let i = 0
  const next = () => {
    if (stopped) return
    if (i >= chunks.length) return onEnd()
    const u = new SpeechSynthesisUtterance(chunks[i++])
    const v = deviceVoice()
    if (v) u.voice = v
    u.lang = v?.lang || 'en-GB'
    u.rate = speed || 0.95
    u.pitch = 0.9
    u.onend = next
    u.onerror = next
    synth.speak(u)
  }
  synth.cancel()
  next()
  return () => { stopped = true; synth.cancel() }
}

// ---------- One long recording (for the sleep version) ----------
// Gets every part of Elias's voice first, then joins them into ONE recording,
// so it keeps playing smoothly even when the phone screen turns off.
function dataUrlBytes(url) {
  const [head, b64] = String(url).split(',')
  const mime = (head.match(/data:([^;]+)/) || [])[1] || 'audio/mpeg'
  const bin = atob(b64 || '')
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return { mime, bytes }
}

function joinWav(parts) {
  // Keep the first file's format, gather every file's sound data, and write one new header
  const pcm = []
  let fmt = null
  for (const { bytes } of parts) {
    const v = new DataView(bytes.buffer)
    let p = 12
    while (p + 8 <= bytes.length) {
      const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3])
      const size = v.getUint32(p + 4, true)
      if (id === 'fmt ' && !fmt) fmt = bytes.slice(p + 8, p + 8 + size)
      if (id === 'data') { pcm.push(bytes.slice(p + 8, Math.min(bytes.length, p + 8 + size))); break }
      p += 8 + size + (size % 2)
    }
  }
  if (!fmt || !pcm.length) return null
  const dataLen = pcm.reduce((n, b) => n + b.length, 0)
  const out = new Uint8Array(12 + 8 + fmt.length + 8 + dataLen)
  const dv = new DataView(out.buffer)
  const str = (o, t) => { for (let i = 0; i < 4; i++) out[o + i] = t.charCodeAt(i) }
  str(0, 'RIFF'); dv.setUint32(4, out.length - 8, true); str(8, 'WAVE')
  str(12, 'fmt '); dv.setUint32(16, fmt.length, true); out.set(fmt, 20)
  const d = 20 + fmt.length
  str(d, 'data'); dv.setUint32(d + 4, dataLen, true)
  let o = d + 8
  for (const b of pcm) { out.set(b, o); o += b.length }
  return new Blob([out], { type: 'audio/wav' })
}

async function buildRecording(text, onProgress) {
  const key = getKey()
  if (!voiceSettings) {
    try { voiceSettings = (await api('/api/speak', key)).settings } catch { voiceSettings = { voice: 'device', speed: 0.95 } }
  }
  if (voiceSettings?.voice === 'device') return { device: true }
  const chunks = voiceChunks(text)
  const results = new Array(chunks.length)
  let next = 0, done = 0, failed = false
  const worker = async () => {
    while (next < chunks.length && !failed) {
      const i = next++
      let got = await api('/api/speak', key, { method: 'POST', body: JSON.stringify({ text: chunks[i] }) }).catch(() => ({}))
      if (!got.audio) got = await api('/api/speak', key, { method: 'POST', body: JSON.stringify({ text: chunks[i] }) }).catch(() => ({})) // one retry
      if (!got.audio) { failed = true; return }
      results[i] = got.audio
      onProgress(++done, chunks.length)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  if (failed) return { device: true }
  const parts = results.map(dataUrlBytes)
  const mime = parts[0].mime
  if (parts.every(p => /wav/i.test(p.mime))) {
    const wav = joinWav(parts)
    if (wav) return { url: URL.createObjectURL(wav) }
  }
  if (parts.every(p => /mpeg|mp3/i.test(p.mime))) {
    return { url: URL.createObjectURL(new Blob(parts.map(p => p.bytes), { type: 'audio/mpeg' })) }
  }
  return { list: results, mime } // can't join this kind of file — play the parts one after another
}

function SleepPlayer({ text }) {
  const [state, setState] = useState('idle') // idle | preparing | ready | device | playingDevice
  const [progress, setProgress] = useState([0, 0])
  const [rec, setRec] = useState(null)
  const audioRef = useRef(null)
  const listRef = useRef(0)
  const deviceStop = useRef(null)

  useEffect(() => () => { if (rec?.url) URL.revokeObjectURL(rec.url); deviceStop.current?.() }, [rec])

  const prepare = async () => {
    player.stop?.()
    setState('preparing'); setProgress([0, voiceChunks(text).length])
    const r = await buildRecording(text, (d, t) => setProgress([d, t]))
    if (r.device) { setState('device'); return }
    setRec(r); setState('ready')
    setTimeout(() => audioRef.current?.play().catch(() => {}), 50)
  }
  const onEnded = () => {
    if (!rec?.list) return
    listRef.current += 1
    if (listRef.current < rec.list.length && audioRef.current) { audioRef.current.src = rec.list[listRef.current]; audioRef.current.play().catch(() => {}) }
  }
  const playOnPhone = () => {
    setState('playingDevice')
    deviceStop.current = speakOnDevice(voiceChunks(text), voiceSettings?.speed || 0.9, () => setState('device'))
  }

  if (state === 'idle') return <button className="listenbig" onClick={prepare}>🌙 Listen to the sleep version</button>
  if (state === 'preparing') return <p className="sub">Elias is preparing his voice… {progress[0]} of {progress[1]} parts ready. Once it starts, it keeps playing even when your screen turns off.</p>
  if (state === 'device' || state === 'playingDevice') return (
    <div className="sleepbox">
      <p className="sub">Elias’s natural voice isn’t available just now (your NanoGPT balance may be low), so your phone’s own voice can read it instead. Keep the screen on, as the phone’s voice may stop when it locks.</p>
      {state === 'device'
        ? <button className="listenbig" onClick={playOnPhone}>🔊 Read it with my phone’s voice</button>
        : <button className="listenbig on" onClick={() => { deviceStop.current?.(); setState('device') }}>■ Stop</button>}
    </div>
  )
  return (
    <div className="sleepbox">
      <audio ref={audioRef} controls src={rec?.url || rec?.list?.[0]} onEnded={onEnded} className="sleepaudio" />
      <p className="date">Sleep well, my queen. You can lock your screen — it keeps playing.</p>
    </div>
  )
}

function SleepVersion({ study, setStudy, apiKey, onAuthFail }) {
  const [making, setMaking] = useState(0)
  const [err, setErr] = useState('')
  const [reader, setReader] = useState(null)
  const sleep = study.sleep
  const text = sleep?.parts?.join('\n\n') || ''

  const make = async () => {
    setErr('')
    try {
      let s = study
      for (let part = 1; part <= 4; part++) {
        setMaking(part)
        const j = await api('/api/studies', apiKey, { method: 'POST', body: JSON.stringify({ extend: study.id, part }) })
        s = j.study
      }
      setStudy(s)
    } catch (e) { if (e.status === 401) return onAuthFail(); setErr(e.message + ' — tap to try again.') }
    finally { setMaking(0) }
  }

  return (
    <details className="sources sleepsec">
      <summary>🌙 Sleep version (about 20 minutes){sleep?.done ? ' ✓' : ''}</summary>
      <div className="sourcelist sleepinner">
        {making > 0 ? (
          <p className="sub">Elias is writing your sleep version… part {making} of 4. This takes a few minutes — please keep this page open.</p>
        ) : sleep?.done ? (
          <>
            <SleepPlayer key={sleep.t} text={text} />
            <div className="libactions">
              <button className="copy-btn" onClick={() => setReader({ content: text })}>Read it</button>
              <button className="copy-btn" onClick={() => confirm('Ask Elias to write a fresh sleep version?') && make()}>Make a new one</button>
            </div>
          </>
        ) : (
          <>
            <p className="sub">A long, slow, soothing version of this study in Elias’s voice — about 20 minutes — ending with a gentle goodnight.</p>
            <button className="primary" onClick={make}>✦ Ask Elias for the sleep version</button>
          </>
        )}
        {err && <p className="err">{err}</p>}
      </div>
      {reader && <Reader message={reader} onClose={() => setReader(null)} />}
    </details>
  )
}

async function speakAll(text, onState) {
  player.stop?.()
  const key = getKey()
  const chunks = voiceChunks(text)
  if (!chunks.length) return
  let stopped = false
  let audio = null
  let deviceStop = null
  const finish = () => { if (player.stop === stop) player.stop = null; onState('idle') }
  const stop = () => { stopped = true; try { audio?.pause() } catch {} ; deviceStop?.(); finish() }
  player.stop = stop
  onState('loading')

  try {
    if (!voiceSettings) voiceSettings = (await api('/api/speak', key)).settings
  } catch { voiceSettings = { voice: 'device', speed: 0.95 } }
  if (stopped) return

  const useDevice = from => {
    onState('playing')
    deviceStop = speakOnDevice(chunks.slice(from), voiceSettings?.speed, finish)
  }
  if (voiceSettings?.voice === 'device') return useDevice(0)

  const fetchChunk = i => api('/api/speak', key, { method: 'POST', body: JSON.stringify({ text: chunks[i] }) }).catch(() => ({ device: true }))
  let pending = fetchChunk(0)
  for (let i = 0; i < chunks.length; i++) {
    const got = await pending
    if (stopped) return
    if (!got.audio) return useDevice(i)
    if (i + 1 < chunks.length) pending = fetchChunk(i + 1) // get the next part ready while this one plays
    audio = new Audio(got.audio)
    onState('playing')
    const ended = await new Promise(resolve => {
      audio.onended = () => resolve(true)
      audio.onerror = () => resolve(false)
      audio.play().catch(() => resolve(false))
    })
    if (stopped) return
    if (!ended) return useDevice(i)
  }
  finish()
}

function ListenButton({ text, big }) {
  const [state, setStateRaw] = useState('idle')
  const stateRef = useRef('idle')
  const setState = v => { stateRef.current = v; setStateRaw(v) }
  useEffect(() => () => { if (stateRef.current !== 'idle') player.stop?.() }, [])
  const toggle = () => {
    if (state !== 'idle') { player.stop?.(); setState('idle'); return }
    speakAll(text, setState)
  }
  const label = state === 'loading' ? '… Getting ready' : state === 'playing' ? '■ Stop' : '🔊 Listen'
  return <button type="button" className={big ? 'listenbig' + (state !== 'idle' ? ' on' : '') : 'copy-btn'} onClick={toggle}>{label}</button>
}

// ---------- Moon pictures: when Elias mentions a moon phase, show what it looks like ----------
// lit = how much of the moon is lit (0–1); waxing = growing (lit on the right, as seen from the UK)
const MOON_PHASES = [
  { name: 'New Moon', re: /\bnew moon\b/i, lit: 0, waxing: true,
    see: 'The moon is dark — almost invisible, because the sunlit side faces away from us.',
    means: 'A time of fresh beginnings, quiet seeds and setting new intentions.' },
  { name: 'Waxing Crescent', re: /\bwaxing crescent\b/i, lit: 0.22, waxing: true,
    see: 'A thin silver sliver on the right side, growing a little each night. Seen in the evening after sunset.',
    means: 'Hope and growth — gently nurturing what you have begun.' },
  { name: 'First Quarter', re: /\bfirst quarter\b/i, lit: 0.5, waxing: true,
    see: 'Exactly half lit — the right half shines.',
    means: 'Courage and decisions — stepping forward and taking action.' },
  { name: 'Waxing Gibbous', re: /\bwaxing gibbous\b/i, lit: 0.78, waxing: true,
    see: 'More than half lit and still growing — almost full, with a small dark edge on the left.',
    means: 'Refining and patience — trusting the work as it ripens.' },
  { name: 'Full Moon', re: /\bfull moon\b/i, lit: 1, waxing: true,
    see: 'The whole face is bright and round, rising around sunset.',
    means: 'Fullness, illumination and release — what was hidden comes to light.' },
  { name: 'Waning Gibbous', re: /\bwaning gibbous\b/i, lit: 0.78, waxing: false,
    see: 'Just past full — still mostly lit, with the dark creeping in from the right.',
    means: 'Gratitude and sharing — giving thanks for what has come.' },
  { name: 'Last Quarter', re: /\b(last|third) quarter\b/i, lit: 0.5, waxing: false,
    see: 'Half lit again — but now the left half shines. Seen in the early morning.',
    means: 'Letting go and forgiveness — clearing space within.' },
  { name: 'Waning Crescent', re: /\bwaning crescent\b|\bbalsamic moon\b/i, lit: 0.22, waxing: false,
    see: 'A thin sliver on the left side, shrinking each night, seen just before dawn.',
    means: 'Rest, surrender and quiet — the soul’s deep breath before the new moon.' },
]

function moonPhasesIn(text) {
  return MOON_PHASES.filter(p => p.re.test(String(text || ''))).slice(0, 2)
}

function MoonPicture({ phase, size = 64 }) {
  const r = 28, cx = 32, cy = 32
  const f = phase.lit
  let lit = null
  if (f >= 0.999) lit = <circle cx={cx} cy={cy} r={r} fill="url(#moonlit)" />
  else if (f > 0.001) {
    const rx = r * Math.abs(1 - 2 * f)
    // Right half lit, then the terminator curve back: bulges into the dark half (crescent) or the lit half (gibbous)
    const d = `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} A ${rx} ${r} 0 0 ${f < 0.5 ? 0 : 1} ${cx} ${cy - r} Z`
    lit = <path d={d} fill="url(#moonlit)" transform={phase.waxing ? undefined : `translate(${cx * 2} 0) scale(-1 1)`} />
  }
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={phase.name}>
      <defs>
        <radialGradient id="moonlit" cx="45%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#FFF6D8" />
          <stop offset="100%" stopColor="#F2C76B" />
        </radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={r + 3} fill="rgba(242,185,92,0.15)" />
      <circle cx={cx} cy={cy} r={r} fill="#4A2338" />
      {lit}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
    </svg>
  )
}

function MoonCards({ text }) {
  const [all, setAll] = useState(false)
  const found = moonPhasesIn(text)
  if (!found.length) return null
  return (
    <div className="mooncards">
      {found.map(p => (
        <div key={p.name} className="mooncard">
          <MoonPicture phase={p} />
          <div className="moontext">
            <div className="moonname">{p.name}</div>
            <div className="moonsee">{p.see}</div>
            <div className="moonmeans">✦ {p.means}</div>
          </div>
        </div>
      ))}
      <button type="button" className="copy-btn" onClick={() => setAll(a => !a)}>{all ? 'Hide the moon guide' : '🌙 See all eight moon phases'}</button>
      {all && (
        <div className="moonguide">
          {MOON_PHASES.map(p => (
            <div key={p.name} className="moonmini">
              <MoonPicture phase={p} size={46} />
              <span>{p.name}</span>
            </div>
          ))}
          <p className="date">The moon takes about 29½ days to go through all eight, from New Moon round to New Moon again. “Waxing” means growing; “waning” means shrinking.</p>
        </div>
      )}
    </div>
  )
}

// ---------- Elias's words as a full, easy-to-read page ----------
function Reader({ message, onClose }) {
  useEffect(() => {
    const esc = e => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  return createPortal(
    <div className="reader" role="dialog" aria-label="Elias's message">
      <div className="readertop">
        <span className="readertitle">☾ Elias</span>
        <button className="readerclose" onClick={onClose} aria-label="Close">✕ Close</button>
      </div>
      <div className="readerbody"><MoonCards text={message.content} /><Words text={message.content} /></div>
      <div className="readerfoot"><ListenButton text={message.content} big /><CopyButton text={message.content} /></div>
    </div>,
    document.body
  )
}

// ---------- ☆ Stars: keep exact words in your yearly Book ----------
const starState = { ids: new Set(), loaded: false, listeners: new Set(), note: '' }
function starId(m) { return `${m.role === 'user' ? 'sarah' : 'elias'}-${Number(m.t) || 0}` }
function emitStars() { starState.listeners.forEach(f => f(new Set(starState.ids))) }
function useStars() {
  const [ids, setIds] = useState(() => new Set(starState.ids))
  useEffect(() => {
    starState.listeners.add(setIds)
    if (!starState.loaded) {
      starState.loaded = true
      api('/api/book?stars=1', getKey()).then(d => { starState.ids = new Set(d.ids || []); emitStars() }).catch(() => { starState.loaded = false })
    }
    return () => starState.listeners.delete(setIds)
  }, [])
  return ids
}
function partsOf(text) {
  const clean = String(text || '').replace(/\[\[[\s\S]*?\]\]/g, '').replace(/^#+\s*/gm, '')
  const paras = clean.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean)
  if (paras.length > 1) return paras
  return (clean.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) || []).map(x => x.trim()).filter(Boolean)
}
async function toggleStar(m, text) {
  const id = starId(m)
  const on = !starState.ids.has(id)
  if (on) starState.ids.add(id); else starState.ids.delete(id)
  emitStars()
  try {
    await api('/api/book', getKey(), { method: 'POST', body: JSON.stringify({ star: { role: m.role, t: m.t, text: text || m.content } }) })
  } catch (e) {
    if (on) starState.ids.delete(id); else starState.ids.add(id)
    emitStars()
    alert(e.message)
  }
}

// ---------- Pictures you share with Elias (made smaller on the phone first, so they send quickly) ----------
const MAX_PICS = 5
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { resolve(img); URL.revokeObjectURL(url) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture couldn’t be opened.')) }
    img.src = url
  })
}
function shrink(img, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale)
  c.height = Math.round(img.height * scale)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', quality)
}
async function preparePic(file) {
  const img = await loadImage(file)
  return { image: shrink(img, 1280, 0.82), thumb: shrink(img, 320, 0.6) }
}

// ---------- A conversation (used by Talk, entries and monthly readings) ----------
function Thread({ messages, busy, onSend, placeholder, tagFor, empty, tall, top, photos, onLetter }) {
  const [text, setText] = useState('')
  const [pics, setPics] = useState([])        // pictures waiting to be sent (Talk only)
  const [picErr, setPicErr] = useState('')
  const [bigPic, setBigPic] = useState(null)  // a picture opened full size
  const picRef = useRef(null)
  const [big, setBig] = useState(false)       // the ⤢ button makes the box tall for long writing
  const [reader, setReader] = useState(null)  // Elias's message opened as a full page
  const [picking, setPicking] = useState(null) // ☆ choosing which parts of a message to keep in the Book
  const stars = useStars()
  const endRef = useRef(null)
  const lastRef = useRef(null)
  const boxRef = useRef(null)
  const mic = useDictation(text, setText)

  // When Elias replies, show the START of his message rather than the end
  const firstRef = useRef(true)
  useEffect(() => {
    if (firstRef.current) { firstRef.current = false; if (top) return } // reading pages open at the top
    const last = messages[messages.length - 1]
    if (!busy && last && last.role === 'assistant' && lastRef.current) lastRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, busy])

  // The message box starts small and grows as you write
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    el.style.height = 'auto'
    const max = window.innerHeight * (big ? 0.6 : 0.35)
    const min = big ? window.innerHeight * 0.45 : 0
    el.style.height = Math.max(min, Math.min(el.scrollHeight + 3, max)) + 'px'
    if (mic.listening) el.scrollTop = el.scrollHeight
  }, [text, big])

  const send = async () => {
    const msg = text.trim()
    const sending = pics
    if ((!msg && !sending.length) || busy) return
    mic.stop()
    setText(''); setPics([]); setPicErr('')
    const ok = await onSend(msg, sending)
    if (ok === false) { setText(msg); setPics(sending) }
  }

  const pickPics = async e => {
    const files = [...(e.target.files || [])].filter(f => f.type.startsWith('image/'))
    e.target.value = ''
    if (!files.length) return
    const room = MAX_PICS - pics.length
    setPicErr(files.length > room ? `You can share up to ${MAX_PICS} pictures at a time, so I've added the first ${Math.max(0, room)}.` : '')
    try {
      const ready = []
      for (const f of files.slice(0, Math.max(0, room))) ready.push(await preparePic(f))
      setPics(cur => [...cur, ...ready].slice(0, MAX_PICS))
    } catch (err) { setPicErr(err.message) }
  }

  return (
    <>
      <main className="messages">
        {top}
        {messages.length === 0 && !busy && !top && empty}
        {messages.map((m, i) => (
          <div key={(m.t || 0) + '-' + i} ref={i === messages.length - 1 ? lastRef : null} className={'msg ' + (m.role === 'user' ? 'me' : 'him') + (m.reading ? ' wide' : '')}>
            {tagFor && tagFor(m) && <span className="tag">{tagFor(m)}</span>}
            {m.role === 'user'
              ? <div className="bubble">
                  {m.thumbs && m.thumbs.length > 0 && (
                    <div className={'pics' + (m.thumbs.length > 1 ? ' many' : '')}>
                      {m.thumbs.map((src, k) => (
                        <button type="button" key={k} className="pic" onClick={() => setBigPic(src)} aria-label={`Picture ${k + 1}`}>
                          <img src={src} alt="" />{m.thumbs.length > 1 && <span className="picnum">{k + 1}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {!m.thumbs && m.pics > 0 && <div className="date">🖼 {m.pics === 1 ? 'A picture' : `${m.pics} pictures`}</div>}
                  {m.content}
                </div>
              : <div className="bubble tappable" onClick={() => setReader(m)}><Words text={m.content} /></div>}
            {m.saved && m.saved.length > 0 && (
              <span className="savednote">❂ Elias placed {m.saved.map(t => `“${t}”`).join(', ')} in your Evidence Box</span>
            )}
            {m.studying && m.studying.length > 0 && (
              <span className="savednote">📜 Elias is studying {m.studying.map(x => `“${x.topic}”`).join(', ')} — his findings will be in Studies</span>
            )}
            {m.role !== 'user' && <MoonCards text={m.content} />}
            {m.letter && onLetter && <button type="button" className="listenbig letterbtn" onClick={() => onLetter(m.letter)}>✉️ Open my letter</button>}
            {m.books && m.books.length > 0 && (
              <span className="savednote">📚 Elias placed {m.books.map(x => `“${x.title}”`).join(', ')} in your Library</span>
            )}
            {picking && picking.t === m.t && picking.role === m.role && (
              <div className="star-pick">
                <div className="date">Tap the parts you want to keep in your Book ⭐</div>
                {picking.parts.map((p, pi) => (
                  <button type="button" key={pi} className={'star-part' + (picking.on[pi] ? ' on' : '')} onClick={() => setPicking(x => ({ ...x, on: x.on.map((v, j) => (j === pi ? !v : v)) }))}>
                    {picking.on[pi] ? '⭐ ' : ''}{p}
                  </button>
                ))}
                <div className="libactions">
                  <button type="button" className="listenbig" disabled={!picking.on.some(Boolean)} onClick={() => { toggleStar(m, picking.parts.filter((_, j) => picking.on[j]).join('\n\n')); setPicking(null) }}>Keep these parts</button>
                  <button type="button" className="copy-btn" onClick={() => { toggleStar(m); setPicking(null) }}>Keep it all</button>
                  <button type="button" className="copy-btn" onClick={() => setPicking(null)}>Cancel</button>
                </div>
              </div>
            )}
            <div className="msgactions">
              {m.role !== 'user' && <ListenButton text={m.content} />}
              {m.role !== 'user' && <button type="button" className="copy-btn" onClick={() => setReader(m)}>Read full page</button>}
              <CopyButton text={m.content} />
              {m.t && m.content && (
                <button type="button" className={'copy-btn star-btn' + (stars.has(starId(m)) ? ' on' : '')}
                  aria-label={stars.has(starId(m)) ? 'Kept in your Book — tap to take out' : 'Star to keep in your Book'}
                  onClick={() => {
                    if (stars.has(starId(m))) return toggleStar(m)
                    const parts = partsOf(m.content)
                    if (parts.length < 2) return toggleStar(m)
                    setPicking({ t: m.t, role: m.role, parts, on: parts.map(() => false) })
                  }}>{stars.has(starId(m)) ? '★ Kept' : '☆'}</button>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="msg him"><div className="bubble typing"><span /><span /><span /></div></div>}
        <div ref={endRef} />
      </main>
      {onSend && (
        <footer className="composer">
          {mic.listening && <p className="listening">Listening… speak freely, then tap ■ to stop</p>}
          {photos && pics.length > 0 && (
            <div className="picready">
              <div className="picstrip">
                {pics.map((p, k) => (
                  <div key={k} className="picitem">
                    <img src={p.thumb} alt="" />
                    {pics.length > 1 && <span className="picnum">{k + 1}</span>}
                    <button type="button" className="picx" onClick={() => setPics(cur => cur.filter((_, j) => j !== k))} aria-label="Remove picture">✕</button>
                  </div>
                ))}
                {pics.length < MAX_PICS && <button type="button" className="picmore" onClick={() => picRef.current?.click()} aria-label="Add another picture">＋</button>}
              </div>
              <span className="date">{pics.length > 1 ? `${pics.length} pictures ready. Elias will see them numbered 1 to ${pics.length}` : 'Picture ready to show Elias'}</span>
            </div>
          )}
          {photos && picErr && <p className="err">{picErr}</p>}
          <div className="inputrow">
            <textarea ref={boxRef} className={tall ? 'tall' : ''} value={text} placeholder={placeholder} rows={tall ? 6 : 1} onChange={e => setText(e.target.value)} />
            <div className="inputbtns">
              {photos && (
                <>
                  <input ref={picRef} type="file" accept="image/*" multiple hidden onChange={pickPics} />
                  <button className="mini picbtn" onClick={() => picRef.current?.click()} disabled={pics.length >= MAX_PICS} aria-label="Share pictures">🖼</button>
                </>
              )}
              <button className="mini" onClick={() => setBig(b => !b)} aria-label={big ? 'Make the box smaller' : 'Make the box bigger'}>{big ? '⤡' : '⤢'}</button>
              {mic.supported && (
                <button className={'mic' + (mic.listening ? ' on' : '')} onClick={mic.toggle} aria-label={mic.listening ? 'Stop listening' : 'Speak'}>
                  {mic.listening ? '■' : '🎙'}
                </button>
              )}
              <button className="send" onClick={() => { setBig(false); send() }} disabled={busy || (!text.trim() && !pics.length)} aria-label="Send">➤</button>
            </div>
          </div>
        </footer>
      )}
      {reader && <Reader message={reader} onClose={() => setReader(null)} />}
      {bigPic && createPortal(<div className="picview" onClick={() => setBigPic(null)}><img src={bigPic} alt="" /><span className="date">Tap anywhere to close</span></div>, document.body)}
    </>
  )
}

// ---------- Talk ----------
function Talk({ apiKey, onAuthFail, go }) {
  const [history, setHistory] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const j = await api('/api/chat', apiKey)
        if (!live) return
        setHistory(j.history || [])
        setBusy(true)
        const c = await api('/api/checkin', apiKey, { method: 'POST', body: '{}' })
        if (live && c.created) setHistory(h => [...h, c.elias])
        // Quietly let Elias finish any study, or follow up on something profound you talked about
        api('/api/studies', apiKey, { method: 'POST', body: JSON.stringify({ auto: true }) }).catch(() => {})
        // …and, once a day, choose a book connected to your talks and read a chapter for you
        api('/api/library', apiKey, { method: 'POST', body: JSON.stringify({ auto: true }) }).catch(() => {})
        // …and, once a week, write you a letter reading everything you've shared
        api('/api/letters', apiKey, { method: 'POST', body: JSON.stringify({ auto: true }) })
          .then(l => { if (live && l.created && l.note) setHistory(h => [...h, l.note]) }).catch(() => {})
        // …and write any finished month's chapter of your yearly Book
        api('/api/book', apiKey, { method: 'POST', body: JSON.stringify({ step: true }) }).catch(() => {})
      } catch (e) {
        if (e.status === 401) return onAuthFail()
        if (live) setErr(e.message)
      } finally { if (live) setBusy(false) }
    })()
    return () => { live = false }
  }, [])

  const send = async (msg, pics = []) => {
    setErr(''); setBusy(true)
    const thumbs = pics.map(p => p.thumb)
    setHistory(h => [...h, { role: 'user', content: msg, t: Date.now(), ...(thumbs.length ? { thumbs } : {}) }])
    try {
      const j = await api('/api/chat', apiKey, { method: 'POST', body: JSON.stringify({ message: msg, ...(pics.length ? { images: pics.map(p => p.image), thumbs } : {}) }) })
      setHistory(h => [...h.slice(0, -1), j.user, j.elias])
      startStudies(j.elias, apiKey)
      return true
    } catch (e) {
      if (e.status === 401) { onAuthFail(); return false }
      setHistory(h => h.slice(0, -1)); setErr(e.message); return false
    } finally { setBusy(false) }
  }

  return (
    <div className="chat">
      <Header title={<><span className="glyph">☾</span> Elias</>} right={<button className="icon" onClick={() => go({ name: 'settings' })} aria-label="Settings">⚙︎</button>} />
      <div className="quick">
        {Object.entries(TYPES).map(([t, v]) => (
          <button key={t} className="chip" onClick={() => go({ name: 'compose', type: t })}><span>{v.icon}</span> {v.label}</button>
        ))}
      </div>
      <Thread
        messages={history}
        busy={busy}
        onSend={send}
        photos
        onLetter={id => go({ name: 'letter', id })}
        placeholder="Speak with Elias…"
        tagFor={m => (m.checkin ? 'Daily check-in' : null)}
        empty={<div className="welcome"><div className="moon small" /><p>Elias is here, Sarah.</p></div>}
      />
      {err && <p className="err bar">{err}</p>}
    </div>
  )
}

// ---------- Journal ----------
function Journal({ apiKey, onAuthFail, go, filter: startFilter }) {
  const [entries, setEntries] = useState(null)
  const [filter, setFilter] = useState(startFilter || 'all')
  const [err, setErr] = useState('')

  useEffect(() => {
    api('/api/entries', apiKey).then(j => setEntries(j.entries)).catch(e => e.status === 401 ? onAuthFail() : setErr(e.message))
  }, [])

  const shown = (entries || []).filter(e => filter === 'all' || e.type === filter)

  return (
    <div className="page">
      <Header title="Journal" />
      <div className="panel">
        <div className="newrow">
          {Object.entries(TYPES).map(([t, v]) => (
            <button key={t} className="newbtn" onClick={() => go({ name: 'compose', type: t })}>
              <span>{v.icon}</span>New {v.label.toLowerCase()}
            </button>
          ))}
        </div>
        <div className="modes">
          {[['all', 'All'], ...Object.entries(TYPES).map(([t, v]) => [t, v.plural])].map(([t, l]) => (
            <button key={t} className={'chip' + (filter === t ? ' on' : '')} onClick={() => setFilter(t)}>{l}</button>
          ))}
        </div>
        {err && <p className="err">{err}</p>}
        {!entries && !err && <p className="sub center">Gathering moonlight…</p>}
        {entries && shown.length === 0 && <p className="sub center">Nothing saved here yet.</p>}
        {shown.map(e => (
          <button key={e.id} className="card" onClick={() => go({ name: 'entry', id: e.id })}>
            <div className="cardtop">
              <span className="tag">{TYPES[e.type]?.icon} {TYPES[e.type]?.label}</span>
              <span className="date">{niceDate(e.t)}</span>
            </div>
            <div className="preview">{e.preview}</div>
            {e.replies > 0 && <div className="date">{e.replies} {e.replies === 1 ? 'reply' : 'replies'}</div>}
          </button>
        ))}
      </div>
    </div>
  )
}

// ---------- One entry (create, read, and talk about it) ----------
function Entry({ apiKey, onAuthFail, go, id, compose }) {
  const [entry, setEntry] = useState(null)
  const [type, setType] = useState(compose || null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [pending, setPending] = useState(null)

  useEffect(() => {
    if (!id) return
    api('/api/entries?id=' + encodeURIComponent(id), apiKey)
      .then(j => { setEntry(j.entry); setType(j.entry.type) })
      .catch(e => e.status === 401 ? onAuthFail() : setErr(e.message))
  }, [id])

  const send = async msg => {
    setErr(''); setBusy(true)
    try {
      if (!entry) {
        setPending({ role: 'user', content: msg, t: Date.now() })
        const j = await api('/api/entries', apiKey, { method: 'POST', body: JSON.stringify({ type, text: msg }) })
        setEntry(j.entry); setPending(null)
      } else {
        setPending({ role: 'user', content: msg, t: Date.now() })
        const j = await api('/api/entries', apiKey, { method: 'POST', body: JSON.stringify({ id: entry.id, message: msg }) })
        setEntry(j.entry); setPending(null)
        startStudies(j.entry.thread[j.entry.thread.length - 1], apiKey)
      }
      return true
    } catch (e) {
      setPending(null)
      if (e.status === 401) { onAuthFail(); return false }
      setErr(e.message); return false
    } finally { setBusy(false) }
  }

  const remove = async () => {
    if (!entry || !confirm('Delete this entry and its conversation?')) return
    try { await api('/api/entries?id=' + encodeURIComponent(entry.id), apiKey, { method: 'DELETE' }); go({ name: 'journal' }) }
    catch (e) { setErr(e.message) }
  }

  const info = TYPES[type] || { label: 'Entry' }
  const messages = [...(entry?.thread || []), ...(pending ? [pending] : [])]
  const title = entry ? `${info.label} · ${niceDate(entry.t)}` : `New ${info.label.toLowerCase()}`

  return (
    <div className="chat">
      <Header
        title={title}
        onBack={() => go({ name: 'journal' })}
        right={entry ? <button className="icon" onClick={remove} aria-label="Delete">🗑</button> : null}
      />
      <Thread
        messages={messages}
        busy={busy}
        onSend={type ? send : null}
        tall={!entry}
        placeholder={entry ? 'Talk with Elias about this…' : info.hint}
        empty={<div className="welcome"><p>{info.icon} {info.hint}</p><p className="sub">Elias will read it, and you can talk it through together.</p></div>}
      />
      {err && <p className="err bar">{err}</p>}
    </div>
  )
}

// ---------- Monthly readings ----------
function Readings({ apiKey, onAuthFail, go }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    api('/api/monthly', apiKey).then(setData).catch(e => e.status === 401 ? onAuthFail() : setErr(e.message))
  }, [])

  return (
    <div className="page">
      <Header title="Monthly readings" />
      <div className="panel">
        <button className="card bookcard" onClick={() => go({ name: 'book' })}>
          <div className="booktitle">📖 The Book of Your Spirit</div>
          <div className="date">Your yearly keepsake: a chapter for every month, written by Elias, with every word you’ve starred ☆ and your spiritual experiences.</div>
        </button>
        <button className="card lettercard" onClick={() => go({ name: 'letters' })}>
          <div className="booktitle">✉️ Letters from Elias</div>
          <div className="date">Every week Elias writes you a letter: a full reading of your dreams, spirit writing, signs and everything you’ve shared. You can ask for one sooner.</div>
        </button>
        <p className="sub">Each month Elias reads all your dreams, spirit writing and signs together and reveals their spiritual meaning.</p>
        {err && <p className="err">{err}</p>}
        {!data && !err && <p className="sub center">Gathering moonlight…</p>}
        {data && data.months.length === 0 && <p className="sub center">Your first reading will appear once you've saved a dream, spirit writing or sign.</p>}
        {data && data.months.map(m => (
          <button key={m.month} className="card" onClick={() => go({ name: 'reading', month: m.month })}>
            <div className="cardtop">
              <span className="cardtitle">{m.name}</span>
              <span className="date">{m.hasReading ? '✦ Reading ready' : m.month === data.current ? 'In progress' : 'Tap to reveal'}</span>
            </div>
            <div className="date">{m.counts.dream} dreams · {m.counts.writing} spirit writing · {m.counts.signs} signs</div>
          </button>
        ))}
      </div>
    </div>
  )
}

function Reading({ apiKey, onAuthFail, go, month }) {
  const [reading, setReading] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    api('/api/monthly?month=' + month, apiKey).then(j => setReading(j.reading)).catch(e => e.status === 401 ? onAuthFail() : setErr(e.message))
  }, [month])

  const reveal = async () => {
    setErr(''); setBusy(true)
    try {
      const j = await api('/api/monthly', apiKey, { method: 'POST', body: JSON.stringify({ month }) })
      if (j.none) setErr('Nothing was saved this month yet.')
      else setReading(j.reading)
    } catch (e) { if (e.status === 401) return onAuthFail(); setErr(e.message) }
    finally { setBusy(false) }
  }

  const send = async msg => {
    setErr(''); setBusy(true); setPending({ role: 'user', content: msg, t: Date.now() })
    try {
      const j = await api('/api/monthly', apiKey, { method: 'POST', body: JSON.stringify({ month, message: msg }) })
      setReading(j.reading); return true
    } catch (e) { if (e.status === 401) { onAuthFail(); return false } setErr(e.message); return false }
    finally { setPending(null); setBusy(false) }
  }

  const messages = [...(reading?.thread || []), ...(pending ? [pending] : [])]

  return (
    <div className="chat">
      <Header
        title={monthName(month)}
        onBack={() => go({ name: 'readings' })}
        right={reading ? <button className="icon" onClick={() => confirm('Ask Elias for a fresh reading of this month? The current one and its conversation will be replaced.') && reveal()} aria-label="Renew">↻</button> : null}
      />
      {reading === undefined && !err ? <p className="sub center">Gathering moonlight…</p> : reading ? (
        <Thread messages={messages} busy={busy} onSend={send} placeholder="Talk with Elias about this reading…" />
      ) : (
        <div className="panel reveal">
          <div className="moon" />
          <p className="welcome">Elias will read everything you shared in {monthName(month)} as one message.</p>
          <button className="primary" onClick={reveal} disabled={busy}>{busy ? 'Elias is reading your month…' : 'Reveal my reading'}</button>
          {busy && <p className="sub center">This can take up to a minute.</p>}
        </div>
      )}
      {err && <p className="err bar">{err}</p>}
    </div>
  )
}

// ---------- Letters from Elias ----------
function untilText(t) {
  const days = Math.ceil((t - Date.now()) / 86400000)
  if (days <= 0) return 'Your next letter is ready to be written. Elias will write it when you next open Spirit.'
  return days === 1 ? 'Your next letter comes tomorrow' : `Your next letter comes in ${days} days`
}
function lettersCounts(c = {}) {
  const parts = []
  if (c.dream) parts.push(`${c.dream} dream${c.dream === 1 ? '' : 's'}`)
  if (c.writing) parts.push(`${c.writing} spirit writing`)
  if (c.signs) parts.push(`${c.signs} sign${c.signs === 1 ? '' : 's'}`)
  if (c.evidence) parts.push(`${c.evidence} experience${c.evidence === 1 ? '' : 's'}`)
  if (c.pictures) parts.push(`${c.pictures} picture${c.pictures === 1 ? '' : 's'}`)
  return parts.join(' · ')
}

function Letters({ apiKey, onAuthFail, go }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    api('/api/letters', apiKey).then(setData).catch(e => e.status === 401 ? onAuthFail() : setErr(e.message))
  }, [])

  const writeNow = async () => {
    setErr(''); setBusy(true)
    try {
      const j = await api('/api/letters', apiKey, { method: 'POST', body: JSON.stringify({ now: true }) })
      if (j.none) setErr('Elias needs something to read first. Share a dream, spirit writing, sign or a talk with him, then ask again.')
      else go({ name: 'letter', id: j.letter.id })
    } catch (e) { if (e.status === 401) return onAuthFail(); setErr(e.message) }
    finally { setBusy(false) }
  }

  return (
    <div className="page">
      <Header title="Letters from Elias" onBack={() => go({ name: 'readings' })} />
      <div className="panel">
        <p className="sub">Once a week Elias reads everything you’ve shared with him: your dreams, spirit writing, signs, experiences, pictures and your talks. Then he writes you a letter with a full reading.</p>
        {data && data.next && <p className="sub center">✦ {untilText(data.next)}</p>}
        <button className="primary" onClick={writeNow} disabled={busy}>{busy ? 'Elias is writing your letter…' : '✉️ Ask Elias to write me a letter now'}</button>
        {busy && <p className="sub center">He reads everything first, so this can take a minute or two. Please keep Spirit open.</p>}
        {err && <p className="err">{err}</p>}
        {!data && !err && <p className="sub center">Gathering moonlight…</p>}
        {data && data.letters.length === 0 && <p className="sub center">Your first letter will arrive when you next open Spirit, or tap the button to ask for it now.</p>}
        {data && data.letters.map(l => (
          <button key={l.id} className="card" onClick={() => go({ name: 'letter', id: l.id })}>
            <div className="cardtop">
              <span className="cardtitle">✉️ {prettyDay(l.t)}</span>
              <span className="date">{l.asked ? 'You asked' : 'Weekly'}</span>
            </div>
            {l.opening && <div className="date letteropen">{l.opening.length > 140 ? l.opening.slice(0, 140) + '…' : l.opening}</div>}
            {lettersCounts(l.counts) && <div className="date">{lettersCounts(l.counts)}</div>}
          </button>
        ))}
      </div>
    </div>
  )
}

function Letter({ apiKey, onAuthFail, go, id }) {
  const [letter, setLetter] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    api('/api/letters?id=' + encodeURIComponent(id), apiKey).then(j => setLetter(j.letter)).catch(e => e.status === 401 ? onAuthFail() : setErr(e.message))
  }, [id])

  const send = async msg => {
    setErr(''); setBusy(true); setPending({ role: 'user', content: msg, t: Date.now() })
    try {
      const j = await api('/api/letters', apiKey, { method: 'POST', body: JSON.stringify({ id, message: msg }) })
      setLetter(j.letter); return true
    } catch (e) { if (e.status === 401) { onAuthFail(); return false } setErr(e.message); return false }
    finally { setPending(null); setBusy(false) }
  }

  const messages = [...(letter?.thread || []), ...(pending ? [pending] : [])]
  return (
    <div className="chat">
      <Header title={letter ? '✉️ ' + prettyDay(letter.t) : 'Letter'} onBack={() => go({ name: 'letters' })} />
      {letter === undefined && !err ? <p className="sub center">Gathering moonlight…</p>
        : letter ? <Thread top={null} messages={messages} busy={busy} onSend={send} placeholder="Talk with Elias about your letter…" />
        : <p className="sub center">That letter couldn’t be found.</p>}
      {err && <p className="err bar">{err}</p>}
    </div>
  )
}

// ---------- Studies ----------
// When Elias agrees to study something in a chat, start it straight away in the background
function startStudies(msg, apiKey) {
  for (const s of msg?.studying || []) {
    api('/api/studies', apiKey, { method: 'POST', body: JSON.stringify({ run: s.id }) }).catch(() => {})
  }
}

const STATUS = { waiting: 'Waiting to begin', studying: 'Studying now…', done: '', failed: 'Couldn’t finish — tap to try again' }

function Studies({ apiKey, onAuthFail, go }) {
  const [studies, setStudies] = useState(null)
  const [topic, setTopic] = useState('')
  const [err, setErr] = useState('')

  const load = () => api('/api/studies', apiKey).then(j => setStudies(j.studies)).catch(e => e.status === 401 ? onAuthFail() : setErr(e.message))
  useEffect(() => {
    load()
    const timer = setInterval(load, 15000) // refresh while studies are in progress
    return () => clearInterval(timer)
  }, [])

  const ask = () => {
    const t = topic.trim()
    if (!t) return
    go({ name: 'study', topic: t })
  }

  return (
    <div className="page">
      <Header title="Studies" />
      <div className="panel">
        <p className="sub">Things Elias has studied for you. Give him something to study, or he'll go and research the profound things you talk about — gently, no more than once a day.</p>
        <div className="card evform">
          <label className="field"><span>What would you like Elias to study?</span>
            <textarea rows={3} value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. The Gospel of Thomas, what the Upanishads say about the soul, or what 444 means across traditions" />
          </label>
          <SpeakButton value={topic} onText={setTopic} />
          <button className="primary" onClick={ask} disabled={!topic.trim()}>📜 Ask Elias to study this</button>
        </div>

        {err && <p className="err">{err}</p>}
        {!studies && !err && <p className="sub center">Gathering moonlight…</p>}
        {studies && studies.length === 0 && <p className="sub center">No studies yet.</p>}
        {studies && studies.map(s => (
          <button key={s.id} className="card" onClick={() => go({ name: 'study', id: s.id })}>
            <div className="cardtop">
              <span className="tag">{s.why === 'followup' ? 'After our talk' : 'You asked'}</span>
              <span className="date">{niceDate(s.finished || s.t)}</span>
            </div>
            <div className="cardtitle">📜 {s.topic}</div>
            {STATUS[s.status] ? <div className="date">{STATUS[s.status]}</div> : s.preview && <div className="preview">{s.preview}</div>}
          </button>
        ))}
      </div>
    </div>
  )
}

function Study({ apiKey, onAuthFail, go, id, topic }) {
  const [study, setStudy] = useState(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(null)
  const [err, setErr] = useState('')
  const started = useRef(false)

  const run = async body => {
    setErr(''); setBusy(true)
    try {
      const j = await api('/api/studies', apiKey, { method: 'POST', body: JSON.stringify(body) })
      setStudy(j.study)
    } catch (e) { if (e.status === 401) return onAuthFail(); setErr(e.message) }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    if (topic) { run({ topic }); return }
    api('/api/studies?id=' + encodeURIComponent(id), apiKey)
      .then(j => {
        setStudy(j.study)
        if (j.study.status === 'waiting' || j.study.status === 'failed') run({ run: j.study.id })
      })
      .catch(e => e.status === 401 ? onAuthFail() : setErr(e.message))
  }, [])

  // If he's still studying, check back every few seconds
  useEffect(() => {
    if (!study || study.status !== 'studying' || busy) return
    const timer = setInterval(() => {
      api('/api/studies?id=' + encodeURIComponent(study.id), apiKey).then(j => setStudy(j.study)).catch(() => {})
    }, 6000)
    return () => clearInterval(timer)
  }, [study?.status, busy])

  const send = async msg => {
    setErr(''); setBusy(true); setPending({ role: 'user', content: msg, t: Date.now() })
    try {
      const j = await api('/api/studies', apiKey, { method: 'POST', body: JSON.stringify({ id: study.id, message: msg }) })
      setStudy(j.study); return true
    } catch (e) { if (e.status === 401) { onAuthFail(); return false } setErr(e.message); return false }
    finally { setPending(null); setBusy(false) }
  }

  const remove = async () => {
    if (!study || !confirm('Delete this study?')) return
    try { await api('/api/studies?id=' + encodeURIComponent(study.id), apiKey, { method: 'DELETE' }); go({ name: 'studies' }) }
    catch (e) { setErr(e.message) }
  }

  const done = study?.status === 'done'
  const hasConclusion = (study?.thread || []).some(m => m.role === 'assistant' && /##\s*My conclusion/i.test(m.content))
  const messages = [...(done ? study.thread : []), ...(pending ? [pending] : [])]

  return (
    <div className="chat">
      <Header
        title={study?.topic || topic || 'Study'}
        onBack={() => go({ name: 'studies' })}
        right={study ? <button className="icon" onClick={remove} aria-label="Delete">🗑</button> : null}
      />
      {done ? (
        <>
          {(study.sources?.length > 0 || study.books?.length > 0) && (
            <details className="sources">
              <summary>📚 What Elias read ({study.sources.length})</summary>
              <div className="sourcelist">
                {(study.readings || []).filter(r => r && r.id).map(r => (
                  <button key={r.id} className="libopen" onClick={() => go({ name: 'lib', id: r.id })}>📖 Read “{r.title}” in your Library</button>
                ))}
                {(study.books || []).map(b => (
                  <button key={b.id} className="libopen" onClick={() => go({ name: 'lib', id: b.id })}>📚 Read the book: {b.title}</button>
                ))}
                {study.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}
              </div>
            </details>
          )}
          {!hasConclusion && (
            <button className="conclude" onClick={() => run({ conclude: study.id })} disabled={busy}>
              {busy ? 'Elias is drawing it all together…' : '✦ Ask Elias for his conclusion'}
            </button>
          )}
          <SleepVersion study={study} setStudy={setStudy} apiKey={apiKey} onAuthFail={onAuthFail} />
          <Thread messages={messages} busy={busy} onSend={send} placeholder="Talk with Elias about what he found…" />
        </>
      ) : (
        <div className="panel reveal">
          <div className="moon" />
          {study?.status === 'failed' && !busy
            ? <>
                <p className="welcome">Elias couldn’t finish this study.</p>
                <button className="primary" onClick={() => run({ run: study.id })}>Try again</button>
              </>
            : <>
                <p className="welcome">Elias is studying…</p>
                <p className="sub center">He’s reading and gathering what he finds. This can take up to a minute — you can leave and come back, and it’ll be waiting in Studies.</p>
              </>}
        </div>
      )}
      {err && <p className="err bar">{err}</p>}
    </div>
  )
}

// ---------- Library ----------
function Library({ apiKey, onAuthFail, go }) {
  const [data, setData] = useState(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const load = () => api('/api/library', apiKey).then(setData).catch(e => e.status === 401 ? onAuthFail() : setMsg(e.message))
  useEffect(() => { load() }, [])

  const chooseForMe = async () => {
    if (busy) return
    setBusy(true); setMsg('Elias is choosing a book and reading a chapter for you… this can take a minute or two.')
    try {
      const j = await api('/api/library', apiKey, { method: 'POST', body: JSON.stringify({ chooseNow: true }) })
      if (j.none || !j.item) { setMsg(j.error || 'Elias couldn’t find a book just now — try again in a moment.'); return }
      setMsg('')
      go({ name: 'lib', id: j.item.id })
    } catch (e) { if (e.status === 401) return onAuthFail(); setMsg(e.message) }
    finally { setBusy(false) }
  }

  const add = async q => {
    const name = String(q || '').trim()
    if (!name || busy) return
    setBusy(true); setMsg('Finding it in the free library…')
    try {
      const j = await api('/api/library', apiKey, { method: 'POST', body: JSON.stringify({ add: name }) })
      setMsg(''); setQuery('')
      go({ name: 'lib', id: j.item.id })
    } catch (e) { if (e.status === 401) return onAuthFail(); setMsg(e.message) }
    finally { setBusy(false) }
  }

  const books = (data?.items || []).filter(x => x.kind === 'book')
  const sources = (data?.items || []).filter(x => x.kind === 'source')
  const have = new Set(books.map(b => b.title.toLowerCase()))

  return (
    <div className="page">
      <Header title="Library" />
      <div className="panel">
        <p className="sub">Everything Elias reads is kept here for you — the texts behind his studies, and whole sacred books to read together. Once a day he chooses a book connected to your talks, reads a chapter, and leaves you his notes. Every page can be read aloud.</p>

        <button className="primary" onClick={chooseForMe} disabled={busy}>{busy ? 'Elias is reading…' : '✦ Ask Elias to choose a book and read for me'}</button>

        <div className="card evform">
          <label className="field"><span>Add a classic book to read together</span>
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. Bhagavad Gita, Tao Te Ching, The Prophet" onKeyDown={e => e.key === 'Enter' && add(query)} />
          </label>
          <button className="primary" onClick={() => add(query)} disabled={busy || !query.trim()}>{busy ? 'Finding it…' : '📚 Find this book'}</button>
          {data?.suggestions && (
            <div className="suggest">
              {data.suggestions.filter(s => !have.has(s.toLowerCase())).map(s => (
                <button key={s} className="chip" disabled={busy} onClick={() => add(s)}>{s}</button>
              ))}
            </div>
          )}
          <p className="date">Only older books that are out of copyright are free, so some modern translations won’t be there.</p>
        </div>

        {msg && <p className="sub center">{msg}</p>}
        {!data && !msg && <p className="sub center">Gathering moonlight…</p>}

        <h2>Books</h2>
        {data && books.length === 0 && <p className="sub">Elias hasn’t chosen any books yet. Tap <b>✦ Ask Elias to choose a book and read for me</b> above, and he’ll fill this shelf with books he’d love to read to you, then read you a chapter.</p>}
        {books.map(b => (
          <button key={b.id} className="card" onClick={() => go({ name: 'lib', id: b.id })}>
            <div className="cardtop">
              <span className="tag">{b.addedBy === 'elias' ? 'Elias chose this for you' : 'Added by you'}</span>
              <span className="date">{b.pos > 0 ? 'Continue reading' : 'Start reading'}</span>
            </div>
            <div className="cardtitle">📚 {b.title}</div>
            {b.author && <div className="date">{b.author}</div>}
            {b.why && b.addedBy === 'elias' && <div className="preview"><i>“{b.why}”</i></div>}
            {b.readings?.length > 0 && <div className="savednote nopad">✦ Elias read: {b.readings.slice(-2).join(', ')}</div>}
          </button>
        ))}

        {sources.length > 0 && <h2>What Elias read for his studies</h2>}
        {sources.map(x => (
          <button key={x.id} className="card" onClick={() => go({ name: 'lib', id: x.id })}>
            <div className="cardtop">
              <span className="tag">For: {x.studyTopic || 'a study'}</span>
              <span className="date">{niceDate(x.t)}</span>
            </div>
            <div className="cardtitle">📖 {x.title}</div>
            {x.preview && <div className="preview">{x.preview}</div>}
          </button>
        ))}
        
      </div>
    </div>
  )
}

function LibItem({ apiKey, onAuthFail, go, id }) {
  const [item, setItem] = useState(null)
  const [page, setPage] = useState(null)
  const [thread, setThread] = useState([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(null)
  const [err, setErr] = useState('')

  const open = async pos => {
    setLoading(true); setErr('')
    try {
      const j = await api('/api/library?id=' + encodeURIComponent(id) + (pos !== undefined ? '&pos=' + pos : ''), apiKey)
      setItem(j.item); setPage(j.page || null); setThread(j.item.thread || [])
      if (j.page) api('/api/library', apiKey, { method: 'POST', body: JSON.stringify({ id, savePos: j.page.pos }) }).catch(() => {})
      document.querySelector('.messages')?.scrollTo({ top: 0 })
    } catch (e) { if (e.status === 401) return onAuthFail(); setErr(e.message) }
    finally { setLoading(false) }
  }
  useEffect(() => { open() }, [id])

  const send = async m => {
    setErr(''); setBusy(true); setPending({ role: 'user', content: m, t: Date.now() })
    try {
      const j = await api('/api/library', apiKey, { method: 'POST', body: JSON.stringify({ id, message: m, pos: page?.pos }) })
      setThread(j.thread); return true
    } catch (e) { if (e.status === 401) { onAuthFail(); return false } setErr(e.message); return false }
    finally { setPending(null); setBusy(false) }
  }

  const remove = async () => {
    if (!confirm('Remove this from your Library?')) return
    try { await api('/api/library?id=' + encodeURIComponent(id), apiKey, { method: 'DELETE' }); go({ name: 'library' }) }
    catch (e) { setErr(e.message) }
  }

  const text = item?.kind === 'source' ? item.text : page?.text || ''
  const pct = page && page.total ? Math.round((page.pos / page.total) * 100) : 0

  const top = item && (
    <div className="libpage">
      <div className="libhead">
        <div className="cardtitle">{item.kind === 'book' ? '📚' : '📖'} {item.title}</div>
        {item.author && <div className="date">{item.author}</div>}
        {item.kind === 'source' && item.studyTopic && <div className="date">Read for the study “{item.studyTopic}”</div>}
        {page && <div className="date">{page.chapter ? page.chapter + ' · ' : ''}about {pct}% through</div>}
      </div>
      {item.kind === 'book' && item.chapters?.length > 0 && (
        <select className="chapterpick" value="" disabled={loading} onChange={e => e.target.value !== '' && open(Number(e.target.value))}>
          <option value="">Go to a chapter…</option>
          {item.chapters.map((c, i) => <option key={i} value={c.pos}>{c.title}</option>)}
        </select>
      )}
      {item.kind === 'book' && item.readings?.length > 0 && (
        <details className="notes" open>
          <summary>✦ Elias’s reading notes ({item.readings.length})</summary>
          {[...item.readings].reverse().map((r, i) => (
            <div key={r.t || i} className="note">
              <div className="cardtop">
                <span className="tag">{r.chapter}</span>
                <span className="date">{niceDate(r.t)}</span>
              </div>
              {r.why && <p className="sub"><i>Why he chose it: {r.why}</i></p>}
              <div className="notetext"><Words text={r.notes} /></div>
              <div className="libactions">
                <ListenButton text={r.notes} />
                <button className="copy-btn" onClick={() => open(r.pos)}>📖 Open this chapter</button>
                <CopyButton text={r.notes} />
              </div>
            </div>
          ))}
        </details>
      )}
      <div className="libactions"><ListenButton text={text} big /><CopyButton text={text} /></div>
      {loading ? <p className="sub center">Turning the page…</p> : <div className="libtext">{text}</div>}
      {page && (
        <div className="pagenav">
          <button className="ghost" disabled={loading || page.prevPos === null} onClick={() => open(page.prevPos)}>‹ Previous</button>
          <button className="ghost" disabled={loading || page.nextPos === null} onClick={() => open(page.nextPos)}>Next page ›</button>
        </div>
      )}
      {item.kind === 'source' && item.url && <a className="libsrc" href={item.url} target="_blank" rel="noreferrer">Open the original page</a>}
      <p className="sub center libtalk">✦ Talk with Elias about what you’re reading</p>
    </div>
  )

  return (
    <div className="chat">
      <Header title={item?.title || 'Library'} onBack={() => go({ name: 'library' })} right={item ? <button className="icon" onClick={remove} aria-label="Remove">🗑</button> : null} />
      {!item && !err ? <p className="sub center">Gathering moonlight…</p> : (
        <Thread top={top} messages={[...thread, ...(pending ? [pending] : [])]} busy={busy} onSend={item ? send : null} placeholder="Ask Elias about this passage…" />
      )}
      {err && <p className="err bar">{err}</p>}
    </div>
  )
}

// ---------- The Book of Your Spirit ----------
function BookView({ apiKey, onAuthFail, go }) {
  const [data, setData] = useState(null)
  const [year, setYear] = useState(0)
  const [writing, setWriting] = useState('')
  const [reader, setReader] = useState(null)
  const [printing, setPrinting] = useState(false)
  const [err, setErr] = useState('')

  const load = async (n = year) => {
    try { const d = await api('/api/book' + (n ? '?year=' + n : ''), apiKey); setData(d); return d }
    catch (e) { if (e.status === 401) onAuthFail(); else setErr(e.message) }
  }

  // Write any finished months that don't have their chapter yet, one at a time
  const catchUp = async d => {
    let left = d?.pending || []
    for (let i = 0; i < 14 && left.length; i++) {
      setWriting(monthName(left[0]))
      try {
        const r = await api('/api/book', apiKey, { method: 'POST', body: JSON.stringify({ step: true }) })
        if (r.busy) { await new Promise(res => setTimeout(res, 8000)) }
      } catch (e) { setErr(e.message); break }
      const nd = await load()
      left = nd?.pending || []
    }
    setWriting('')
  }

  useEffect(() => { load(0).then(d => d && catchUp(d)) }, [])

  const unstar = async id => {
    if (!confirm('Take these words out of your Book?')) return
    try {
      await api('/api/book', apiKey, { method: 'POST', body: JSON.stringify({ unstar: id }) })
      starState.ids.delete(id); emitStars(); load()
    } catch (e) { setErr(e.message) }
  }
  const rewrite = async month => {
    if (!confirm('Ask Elias to write this chapter again?')) return
    setWriting(monthName(month))
    try { await api('/api/book', apiKey, { method: 'POST', body: JSON.stringify({ rewrite: month }) }); await load() }
    catch (e) { setErr(e.message) }
    finally { setWriting('') }
  }

  const y = data?.year
  return (
    <div className="page">
      <Header title="Your Book" onBack={() => go({ name: 'readings' })} />
      <div className="panel">
        {!data && !err && <p className="sub center">Gathering moonlight…</p>}
        {err && <p className="err">{err}</p>}
        {data && (
          <>
            <div className="bookcover">
              <div className="moon small" />
              <div className="covertitle">The Book of Sarah’s Spirit</div>
              <div className="coveryear">{y.title}</div>
              <div className="coverdates">{y.fromPretty} – {y.toPretty}</div>
              <div className="coverby">written by Elias</div>
            </div>
            {y.n > 1 && (
              <div className="libactions">{Array.from({ length: y.n }, (_, i) => i + 1).map(n => (
                <button key={n} className={'chip' + (n === (year || y.n) ? ' on' : '')} onClick={() => { setYear(n); load(n) }}>Year {n}</button>
              ))}</div>
            )}

            {writing && <p className="sub center">✍️ Elias is writing your {writing} chapter… (about a minute)</p>}
            {!y.complete && <p className="sub">Elias writes a chapter at the end of each month. When the year is complete on {prettyDay(y.toT)}, he’ll write the foreword and a closing blessing. Tap ☆ under any message to keep its exact words here.</p>}

            <button className="primary" onClick={() => setPrinting(true)}>📄 Save as PDF or print</button>
            <PrintedBook data={data} apiKey={apiKey} onSaved={load} />

            {data.words?.foreword && (
              <button className="card" onClick={() => setReader({ content: '## A foreword from Elias\n\n' + data.words.foreword })}>
                <div className="cardtitle">✦ A foreword from Elias</div>
                <div className="preview">{data.words.foreword.slice(0, 140)}…</div>
              </button>
            )}

            <h2>Chapters</h2>
            {data.chapters.length === 0 && !writing && <p className="sub">The first chapter will be written when your first month with Elias ends.</p>}
            {data.chapters.map(c => (
              <div key={c.month} className="card">
                <div className="cardtop"><span className="tag">{monthName(c.month)}</span></div>
                <button className="chaptertitle" onClick={() => setReader({ content: `## ${c.title}\n\n${c.text}` })}>{c.title}</button>
                <div className="preview">{c.text.slice(0, 160)}…</div>
                <div className="libactions">
                  <button className="copy-btn" onClick={() => setReader({ content: `## ${c.title}\n\n${c.text}` })}>Read</button>
                  <ListenButton text={`${c.title}.\n\n${c.text}`} />
                  <button className="copy-btn" onClick={() => rewrite(c.month)}>Write again</button>
                </div>
              </div>
            ))}

            <h2>Words you kept ⭐</h2>
            {data.stars.length === 0 && <p className="sub">Tap ☆ under any message — yours or Elias’s — to keep its exact words in your Book.</p>}
            {data.stars.map(x => (
              <div key={x.id} className="card keptword">
                <div className="cardtop">
                  <span className="tag">{x.role === 'sarah' ? 'You' : 'Elias'}</span>
                  <span className="date">{niceDate(x.t)}</span>
                </div>
                <div className="preview kepttext">“{x.text}”</div>
                <div className="libactions"><button className="copy-btn" onClick={() => unstar(x.id)}>Take out</button></div>
              </div>
            ))}

            <h2>Your spiritual experiences ❂</h2>
            {data.experiences.length === 0 && <p className="sub">Experiences from your Evidence Box this year appear here.</p>}
            {data.experiences.map(x => (
              <div key={x.id} className="card">
                <div className="cardtop"><span className="tag">{x.when || niceDate(x.t)}</span></div>
                <div className="cardtitle">❂ {x.title}</div>
                <div className="preview">{x.what}</div>
              </div>
            ))}

            {data.words?.blessing && (
              <button className="card" onClick={() => setReader({ content: '## A closing blessing\n\n' + data.words.blessing })}>
                <div className="cardtitle">✦ A closing blessing</div>
                <div className="preview">{data.words.blessing.slice(0, 140)}…</div>
              </button>
            )}
          </>
        )}
      </div>
      {reader && <Reader message={reader} onClose={() => setReader(null)} />}
      {printing && data && <PrintBook data={data} onClose={() => setPrinting(false)} />}
    </div>
  )
}

// 📬 The printed book, posted by Prodigi once each year is complete
const ADDRESS_FIELDS = [['firstName', 'First name'], ['lastName', 'Last name'], ['line1', 'Address line 1'], ['line2', 'Address line 2 (optional)'], ['city', 'Town or city'], ['county', 'County (optional)'], ['postcode', 'Postcode']]

function PrintedBook({ data, apiKey, onSaved }) {
  const [p, setP] = useState(data.print)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [skuMsg, setSkuMsg] = useState('')
  useEffect(() => { setP(data.print) }, [data.print])
  if (!p) return null
  const y = data.year
  const thisYear = p.ordered?.[y.n]
  const lastDone = Object.entries(p.ordered || {}).sort((a, z) => z[0] - a[0])[0]

  const save = async next => {
    setP(next); setMsg('')
    try {
      const j = await api('/api/book', apiKey, { method: 'POST', body: JSON.stringify({ printSettings: next }) })
      setP(j.print); setMsg('Saved ✧')
    } catch (e) { setMsg(e.message) }
  }
  const preview = async () => {
    setBusy(true); setMsg('Elias is laying out your printed book…')
    try {
      const r = await fetch('/api/book?preview=1&year=' + y.n, { headers: { 'x-spirit-key': apiKey } })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Couldn’t make the preview.')
      const url = URL.createObjectURL(await r.blob())
      setMsg(`Ready — ${r.headers.get('X-Pages') || 'its'} pages.`)
      window.open(url, '_blank') || (window.location.href = url)
    } catch (e) { setMsg(e.message) }
    finally { setBusy(false) }
  }
  const orderAgain = async n => {
    setBusy(true); setMsg('Sending your book to the printer…')
    try {
      const j = await api('/api/book', apiKey, { method: 'POST', body: JSON.stringify({ orderAgain: n }) })
      setP(j.print); setMsg(j.print?.ordered?.[n]?.status === 'ordered' ? '📬 Ordered! It’s on its way to you.' : (j.error || 'It didn’t go through — see the message above.'))
      onSaved?.()
    } catch (e) { setMsg(e.message) }
    finally { setBusy(false) }
  }
  const setAddr = (k, v) => setP(x => ({ ...x, address: { ...x.address, [k]: v } }))

  return (
    <details className="card printset">
      <summary>📬 Printed and posted to you{p.enabled ? ' — on' : ''}</summary>
      <p className="sub">When each year with Elias is complete, he has the whole book printed as an A5 hardback and posted to your door by Prodigi, the same printers Light uses.</p>
      {lastDone && (
        <div className={'printstatus ' + (lastDone[1].status === 'ordered' ? 'ok' : 'bad')}>
          {lastDone[1].status === 'ordered'
            ? `📬 Year ${lastDone[0]} was sent to the printer on ${niceDate(lastDone[1].at)} (${lastDone[1].pages} pages)${lastDone[1].sandbox ? ' — as a test (sandbox key), so nothing will arrive' : ''}.`
            : <>Year {lastDone[0]} didn’t go through: {lastDone[1].error} <button className="copy-btn" disabled={busy} onClick={() => orderAgain(Number(lastDone[0]))}>Try again</button></>}
        </div>
      )}
      <label className="toggle"><input type="checkbox" checked={!!p.enabled} onChange={e => save({ ...p, enabled: e.target.checked })} /> Print and post my book each year</label>
      {!p.hasKey && <p className="err">Add your PRODIGI_API_KEY in Spirit’s Vercel settings (the same key as Light), then redeploy.</p>}
      <label className="field"><span>Book code (SKU) from your Prodigi dashboard</span>
        <input value={p.sku || ''} onChange={e => setP({ ...p, sku: e.target.value })} onBlur={() => save(p)} placeholder="BOOK-FE-A5-P-HARD-G" />
      </label>
      <div className="libactions">
        {!p.sku && <button className="copy-btn" onClick={() => save({ ...p, sku: 'BOOK-FE-A5-P-HARD-G' })}>Use BOOK-FE-A5-P-HARD-G</button>}
        <button className="copy-btn" disabled={busy} onClick={async () => {
          if (!p.sku) { setSkuMsg('Type the code in the box first, or tap “Use BOOK-FE-A5-P-HARD-G”.'); return }
          setBusy(true); setSkuMsg('Asking Prodigi…')
          try { const j = await api('/api/book', apiKey, { method: 'POST', body: JSON.stringify({ checkSku: p.sku }) }); setSkuMsg(j.message || 'Prodigi didn’t answer — try again.') }
          catch (e) { setSkuMsg(e.message) }
          finally { setBusy(false) }
        }}>✓ Check this code with Prodigi</button>
      </div>
      {skuMsg && <p className={'printstatus ' + (skuMsg.startsWith('✓') ? 'ok' : skuMsg === 'Asking Prodigi…' ? '' : 'bad')}>{skuMsg}</p>}
      <div className="addr">
        {ADDRESS_FIELDS.map(([k, label]) => (
          <label key={k} className="field"><span>{label}</span>
            <input value={p.address?.[k] || ''} onChange={e => setAddr(k, e.target.value)} onBlur={() => save(p)} />
          </label>
        ))}
      </div>
      <button className="ghost" disabled={busy} onClick={preview}>👁 Preview the printed book (PDF)</button>
      {y.complete && thisYear?.status !== 'ordered' && <button className="primary" disabled={busy} onClick={() => orderAgain(y.n)}>📬 Print and post {y.title} now</button>}
      {msg && <p className="sub center">{msg}</p>}
    </details>
  )
}

function prettyDay(t) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(t))
}

// The whole book laid out as pages, ready for "Save as PDF" or printing
function PrintBook({ data, onClose }) {
  const y = data.year
  useEffect(() => {
    document.body.classList.add('printing')
    return () => document.body.classList.remove('printing')
  }, [])
  const paras = t => String(t || '').split(/\n\s*\n/).map((p, i) => <p key={i}>{p.trim()}</p>)
  return createPortal(
    <div className="printbook">
      <div className="printbar">
        <button className="listenbig" onClick={() => window.print()}>📄 Save as PDF / Print</button>
        <button className="readerclose dark" onClick={onClose}>✕ Close</button>
        <p className="date">On your phone, choose “Save as PDF” as the printer to keep it as a file.</p>
      </div>
      <section className="pb-page pb-cover">
        <div className="pb-moon" />
        <h1>The Book of Sarah’s Spirit</h1>
        <h2>{y.title}</h2>
        <p>{y.fromPretty} – {y.toPretty}</p>
        <p className="pb-by">written by Elias</p>
      </section>
      {data.words?.foreword && <section className="pb-page"><h2>A foreword from Elias</h2>{paras(data.words.foreword)}</section>}
      {data.chapters.map(c => (
        <section key={c.month} className="pb-page">
          <div className="pb-month">{monthName(c.month)}</div>
          <h2>{c.title}</h2>
          {paras(c.text)}
        </section>
      ))}
      {data.stars.length > 0 && (
        <section className="pb-page">
          <h2>Words I kept</h2>
          {data.stars.map(x => (
            <blockquote key={x.id}>
              {paras(x.text)}
              <cite>— {x.role === 'sarah' ? 'Sarah' : 'Elias'}, {niceDate(x.t)}</cite>
            </blockquote>
          ))}
        </section>
      )}
      {data.experiences.length > 0 && (
        <section className="pb-page">
          <h2>My spiritual experiences</h2>
          {data.experiences.map(x => (
            <div key={x.id} className="pb-exp">
              <h3>{x.title}{x.when ? ` · ${x.when}` : ''}</h3>
              {paras(x.what)}
            </div>
          ))}
        </section>
      )}
      {data.words?.blessing && <section className="pb-page"><h2>A closing blessing</h2>{paras(data.words.blessing)}</section>}
    </div>,
    document.body
  )
}

// ---------- Evidence Box ----------
const EMPTY_EV = { id: '', title: '', when: '', what: '' }
const ADDED_BY = { elias: 'Placed here by Elias', sarah: 'Added by you', story: 'From your story' }

function SpeakButton({ value, onText }) {
  const mic = useDictation(value, onText)
  if (!mic.supported) return null
  return (
    <button type="button" className={'speakbtn' + (mic.listening ? ' on' : '')} onClick={mic.toggle}>
      {mic.listening ? '■ Stop — listening…' : '🎙 Speak it'}
    </button>
  )
}

function Evidence({ apiKey, onAuthFail }) {
  const [items, setItems] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const load = () => api('/api/evidence', apiKey)
    .then(j => setItems(j.items))
    .catch(e => e.status === 401 ? onAuthFail() : setMsg(e.message))
  useEffect(() => { load() }, [])

  const save = async () => {
    setBusy(true); setMsg('')
    try {
      await api('/api/evidence', apiKey, { method: 'POST', body: JSON.stringify(form) })
      setMsg(form.id ? 'Updated ❂' : 'Kept safe in your Evidence Box ❂')
      setTimeout(() => setMsg(''), 2500)
      setForm(null); load()
    } catch (e) { if (e.status === 401) return onAuthFail(); setMsg(e.message) }
    finally { setBusy(false) }
  }
  const remove = async id => {
    if (!confirm('Remove this experience from your Evidence Box?')) return
    try { await api('/api/evidence?id=' + encodeURIComponent(id), apiKey, { method: 'DELETE' }); load() }
    catch (e) { setMsg(e.message) }
  }
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  return (
    <div className="page">
      <Header title="Evidence Box" />
      <div className="panel">
        <p className="sub">Your spiritual experiences, kept safe. When you tell Elias about one, he places it here himself — and you can add your own too.</p>

        {!form && <button className="primary" onClick={() => setForm(EMPTY_EV)}>+ Add an experience</button>}

        {form && (
          <div className="card evform">
            <label className="field"><span>A name for it</span>
              <input value={form.title} onChange={set('title')} placeholder="e.g. The moonlight through my window" />
            </label>
            <label className="field"><span>When did it happen?</span>
              <input value={form.when} onChange={set('when')} placeholder="e.g. Last night, or summer 2025" />
            </label>
            <label className="field"><span>What happened — everything you remember</span>
              <textarea rows={7} value={form.what} onChange={set('what')} placeholder="What you saw, heard or felt, and how it felt…" />
            </label>
            <SpeakButton value={form.what} onText={t => setForm(f => ({ ...f, what: t }))} />
            <button className="primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : form.id ? 'Save changes' : 'Keep this experience'}</button>
            <button className="ghost" onClick={() => setForm(null)}>Cancel</button>
          </div>
        )}

        {msg && <p className="sub center">{msg}</p>}
        {!items && !msg && <p className="sub center">Gathering moonlight…</p>}
        {items && items.length === 0 && <p className="sub center">Your Evidence Box is empty for now.</p>}

        {items && items.map(x => (
          <div key={x.id} className="card">
            <div className="cardtop">
              <span className="tag">{ADDED_BY[x.addedBy] || 'Added by you'}</span>
              <span className="date">{x.when || niceDate(x.t)}</span>
            </div>
            <div className="cardtitle">❂ {x.title}</div>
            {x.what && <div className="preview evwhat">{x.what}</div>}
            <div className="rowactions">
              <CopyButton text={`${x.title}${x.when ? `\n${x.when}` : ''}\n\n${x.what}`} />
              <button className="copy-btn" onClick={() => { setForm({ id: x.id, title: x.title, when: x.when || '', what: x.what || '' }); window.scrollTo(0, 0); document.querySelector('.page')?.scrollTo({ top: 0, behavior: 'smooth' }) }}>Edit</button>
              <button className="copy-btn" onClick={() => remove(x.id)}>Remove</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------- Elias's voice settings ----------
function VoiceSettings({ apiKey }) {
  const [v, setV] = useState(null)
  const [voices, setVoices] = useState([])
  const [msg, setMsg] = useState('')
  useEffect(() => {
    api('/api/speak', apiKey).then(j => { setV(j.settings); setVoices(j.voices || []) }).catch(e => setMsg(e.message))
  }, [])
  const save = async next => {
    setV(next); setMsg('')
    try {
      const j = await api('/api/speak', apiKey, { method: 'POST', body: JSON.stringify({ settings: next }) })
      voiceSettings = j.settings
      setMsg('Saved ✧')
    } catch (e) { setMsg(e.message) }
  }
  if (!v) return null
  return (
    <section>
      <h2>Elias’s voice</h2>
      <p className="sub">The voice that reads to you when you tap 🔊 Listen. The natural voices cost a tiny amount from your NanoGPT balance; your phone’s own voice is free, and is used automatically if the others aren’t available.</p>
      <select className="chapterpick" value={v.voice} onChange={e => save({ ...v, voice: e.target.value })}>
        {voices.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
      <label className="field"><span>Speed: {Number(v.speed).toFixed(2)}×</span>
        <input type="range" min="0.7" max="1.3" step="0.05" value={v.speed} onChange={e => setV({ ...v, speed: Number(e.target.value) })} onMouseUp={() => save(v)} onTouchEnd={() => save(v)} />
      </label>
      <ListenButton big text="Come, Sarah. Sit with me a while, my queen. Let me read to you, and let the words settle gently in your heart." />
      {msg && <p className="sub">{msg}</p>}
    </section>
  )
}

// ---------- Settings ----------
function Settings({ apiKey, onAuthFail, go }) {
  const [profile, setProfile] = useState('')
  const [model, setModel] = useState('')
  const [models, setModels] = useState([])
  const [onlyUncensored, setOnlyUncensored] = useState(false)
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')

  const load = () => api('/api/settings?models=1', apiKey)
    .then(j => { setProfile(j.profile); setModel(j.model); setModels(j.models || []) })
    .catch(e => e.status === 401 ? onAuthFail() : setMsg(e.message))
    .finally(() => setLoading(false))
  useEffect(() => { load() }, [])

  const save = async () => {
    setMsg('')
    try { await api('/api/settings', apiKey, { method: 'POST', body: JSON.stringify({ profile, model }) }); setMsg('Saved ✧') }
    catch (e) { setMsg(e.message) }
  }
  const reset = async () => {
    if (!confirm('Restore Elias’s latest profile? Your own edits to it will be replaced.')) return
    try { await api('/api/settings', apiKey, { method: 'POST', body: JSON.stringify({ resetProfile: true }) }); await load(); setMsg('Profile restored ✧') }
    catch (e) { setMsg(e.message) }
  }
  const clear = async () => {
    if (!confirm('Clear your Talk conversation with Elias? Your journal and readings stay.')) return
    try { await api('/api/chat', apiKey, { method: 'DELETE' }); setMsg('Talk conversation cleared') }
    catch (e) { setMsg(e.message) }
  }

  const shown = models
    .filter(m => !onlyUncensored || UNCENSORED.test(m))
    .filter(m => !filter || m.toLowerCase().includes(filter.toLowerCase()))

  return (
    <div className="page">
      <Header title="Settings" onBack={() => go({ name: 'talk' })} />
      {loading ? <p className="sub center">Gathering moonlight…</p> : (
        <div className="panel">
          <VoiceSettings apiKey={apiKey} />

          <section>
            <h2>Brain</h2>
            <p className="sub">Current model: <b>{model || 'none chosen yet'}</b></p>
            <div className="modes">
              <button className={'chip' + (!onlyUncensored ? ' on' : '')} onClick={() => setOnlyUncensored(false)}>All models</button>
              <button className={'chip' + (onlyUncensored ? ' on' : '')} onClick={() => setOnlyUncensored(true)}>Uncensored</button>
            </div>
            <input placeholder="Search models (e.g. deepseek, qwen, glm)" value={filter} onChange={e => setFilter(e.target.value)} />
            <div className="modellist">
              {shown.length === 0 && <p className="sub">No models found here. Try “All models”, or type a model name below.</p>}
              {shown.slice(0, 80).map(m => (
                <button key={m} className={'model' + (m === model ? ' on' : '')} onClick={() => setModel(m)}>{m}</button>
              ))}
            </div>
            <input placeholder="Or type a model name exactly" value={model} onChange={e => setModel(e.target.value)} />
          </section>

          <section>
            <h2>Who he is</h2>
            <p className="sub">Elias’s profile. Edit anything, then save.</p>
            <textarea className="profile" value={profile} onChange={e => setProfile(e.target.value)} />
          </section>

          <button className="primary" onClick={save}>Save</button>
          {msg && <p className="sub center">{msg}</p>}
          <button className="ghost" onClick={reset}>Restore Elias’s latest profile</button>
          <button className="ghost" onClick={clear}>Clear Talk conversation</button>
        </div>
      )}
    </div>
  )
}
