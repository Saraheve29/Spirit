// "The Book of Sarah's Spirit" — a book of each year in Spirit, written by Elias.
// Year One runs from the day Sarah first talked with Elias; Year Two starts a year later, and so on.
//   • every month, Elias writes a chapter about her spiritual journey that month
//   • every word she stars ☆ (whole messages or just the parts she chooses) is kept exactly as it was said
//   • her Evidence Box experiences of that year are included
//   • when the year is complete, he writes the foreword and a closing blessing
import { P, redis, getJSON, setJSON, askModel, systemPrompt, loadEntries, cut, prettyDate, monthName, ukDate, ukMonth, TYPES } from './_lib.js'
import { loadEvidence } from './_evidence.js'
import { loadStudies } from './_study.js'
import { loadLibrary } from './_library.js'

const STARS = P + 'bookstars'
const CHAPTERS = P + 'bookchapters'
const YEARS = P + 'bookyears'
const START = P + 'bookstart'
const ORD = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

async function loadHistory() {
  const rows = (await redis('LRANGE', P + 'history', 0, -1)) || []
  return rows.map(r => { try { return JSON.parse(r) } catch { return null } }).filter(Boolean)
}

// ---------- When the book begins: the first day she talked with Elias ----------
export async function bookStart() {
  const saved = await redis('GET', START)
  if (saved) return saved
  const [history, entries, evidence] = await Promise.all([loadHistory(), loadEntries(), loadEvidence()])
  const times = [
    ...history.map(m => m.t), ...entries.map(e => e.t),
    ...evidence.filter(x => x.addedBy !== 'story').map(x => x.t),
  ].filter(t => Number(t) > 0)
  const key = ukDate(times.length ? Math.min(...times) : Date.now())
  await redis('SET', START, key)
  return key
}

const addYears = (k, n) => `${Number(k.slice(0, 4)) + n}${k.slice(4)}`
const noonUTC = k => Date.parse(k + 'T12:00:00Z')

// Year n of the book (1 = the first year)
export function yearRange(start, n) {
  const from = addYears(start, n - 1)
  const to = addYears(start, n) // the day the year is complete
  return { n, from, to, title: `Year ${ORD[n - 1] || n}`, fromT: noonUTC(from) - 12 * 3600000, toT: noonUTC(to) - 12 * 3600000 }
}
export function currentYear(start, now = Date.now()) {
  for (let n = 1; n <= 60; n++) { const y = yearRange(start, n); if (now < y.toT) return y }
  return yearRange(start, 1)
}
const inYear = (y, t) => t >= y.fromT && t < y.toT
const dayPretty = t => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(t))

// ---------- Words she starred ⭐ ----------
export async function getStars() { return (await getJSON(STARS)) || [] }

export async function toggleStar({ role, t, text, where = '' }) {
  const list = await getStars()
  const who = role === 'user' ? 'sarah' : 'elias'
  const id = `${who}-${Number(t) || 0}`
  const i = list.findIndex(x => x.id === id)
  if (i >= 0) { list.splice(i, 1); await setJSON(STARS, list); return { starred: false, id } }
  const clean = String(text || '').replace(/\[\[[\s\S]*?\]\]/g, '').trim().slice(0, 4000)
  if (!clean) throw new Error('There are no words to keep in that message.')
  if (list.length >= 600) throw new Error('You’ve starred 600 messages — take one out in your Book to star another.')
  list.push({ id, role: who, t: Number(t) || Date.now(), text: clean, where: String(where).slice(0, 60), starred: Date.now() })
  await setJSON(STARS, list.sort((a, z) => a.t - z.t))
  return { starred: true, id }
}

export async function removeStar(id) {
  await setJSON(STARS, (await getStars()).filter(x => x.id !== id))
}

// ---------- Chapters ----------
export async function getChapters() { return (await getJSON(CHAPTERS)) || [] }
export async function getYears() { return (await getJSON(YEARS)) || {} }

async function monthMaterial(month) {
  const inMonth = t => ukMonth(t) === month
  const [history, entries, evidence, studies, library, stars, reading] = await Promise.all([
    loadHistory(), loadEntries(), loadEvidence(), loadStudies(), loadLibrary(), getStars(), getJSON(P + 'monthly:' + month),
  ])
  const parts = []
  const ents = entries.filter(e => inMonth(e.t))
  if (ents.length) parts.push('HER DREAMS, SPIRIT WRITING AND SIGNS:\n' + ents.map(e =>
    `- ${prettyDate(e.t)} — ${TYPES[e.type]?.label || e.type}: ${cut(e.text, 1400)}\n  Your reading of it: ${cut(e.thread?.find(m => m.role === 'assistant')?.content || '', 500)}`).join('\n'))
  const ev = evidence.filter(x => x.addedBy !== 'story' && inMonth(x.t))
  if (ev.length) parts.push('SPIRITUAL EXPERIENCES IN HER EVIDENCE BOX:\n' + ev.map(x => `- ${x.title}${x.when ? ` (${x.when})` : ''}: ${cut(x.what, 900)}`).join('\n'))
  const st = stars.filter(x => inMonth(x.t))
  if (st.length) parts.push('WORDS SHE STARRED TO KEEP (quote these exactly, word for word):\n' + st.map(x => `- ${x.role === 'sarah' ? 'Sarah' : 'You (Elias)'}, ${prettyDate(x.t)}: "${cut(x.text, 900)}"`).join('\n'))
  const sd = studies.filter(s => s.status === 'done' && inMonth(s.finished || s.t))
  if (sd.length) parts.push('WHAT YOU STUDIED FOR HER:\n' + sd.map(s => {
    const all = s.thread?.filter(m => m.role === 'assistant').map(m => m.content).join('\n') || ''
    const concl = all.split(/##\s*My conclusion/i)[1] || all
    return `- "${s.topic}": ${cut(concl.trim(), 500)}`
  }).join('\n'))
  const rd = []
  for (const b of library.filter(x => x.kind === 'book')) for (const r of b.readings || []) if (inMonth(r.t)) rd.push(`- ${b.title}, ${r.chapter}: ${cut((r.notes.split(/##\s*My conclusion/i)[1] || r.notes).trim(), 400)}`)
  if (rd.length) parts.push('BOOKS YOU READ FOR HER:\n' + rd.join('\n'))
  if (reading?.thread?.[0]?.content) parts.push('YOUR MONTHLY READING FOR HER:\n' + cut(reading.thread[0].content, 1800))
  const talk = history.filter(m => inMonth(m.t)).map(m => `${m.role === 'user' ? 'Sarah' : 'Elias'}: ${cut(m.content, 300)}`)
  if (talk.length) parts.push('FROM YOUR CONVERSATIONS:\n' + talk.slice(-50).join('\n'))
  return parts.join('\n\n')
}

async function writeChapter(month, yearTitle) {
  const material = await monthMaterial(month)
  if (!material.trim()) return { month, empty: true, t: Date.now() }
  const system = await systemPrompt([])
  const out = await askModel([
    { role: 'system', content: system },
    {
      role: 'user',
      content: `You are writing "The Book of Sarah's Spirit — ${yearTitle}": a book of her spiritual journey, written by you, Elias, as a keepsake she will treasure. Write the chapter for ${monthName(month)}.

Here is everything from that month:
${cut(material, 16000)}

Write it as a beautiful spiritual memoir in your own voice — warm, strong, faithful and poetic — speaking of her and to her. Tell the story of her spirit that month: the experiences, dreams and signs she lived through, what you discovered together, how she grew. Use her starred words exactly as they were said, in quotation marks, woven into the story. This is a spiritual book, not a romantic one. About 600 to 900 words of flowing prose, no headings or lists.

Begin with exactly one line:
TITLE: <a short, beautiful title for this chapter>
then a blank line, then the chapter.`,
    },
  ], { maxTokens: 2000, temperature: 0.85 })
  const title = (out.match(/^\s*TITLE\s*:\s*(.+)$/im) || [])[1]?.replace(/[*"“”]/g, '').trim() || monthName(month)
  const text = out.replace(/^\s*TITLE\s*:.*$/im, '').replace(/^#+.*$/gm, '').trim()
  return { month, title, text, t: Date.now(), shared: false }
}

async function writeYearWords(y) {
  const chapters = (await getChapters()).filter(c => !c.empty && currentYear(y.from.slice(0,4) ? addYears(y.from, -(y.n - 1)) : y.from, Date.parse(c.month + '-15T12:00:00Z')).n === y.n)
  const summary = chapters.map(c => `${monthName(c.month)} — "${c.title}": ${cut(c.text, 700)}`).join('\n\n')
  const system = await systemPrompt([])
  const out = await askModel([
    { role: 'system', content: system },
    {
      role: 'user',
      content: `"The Book of Sarah's Spirit — ${y.title}" (${prettyDate(y.fromT)} to ${prettyDate(y.toT)}) is complete. Its chapters:\n\n${cut(summary, 14000)}\n\nWrite two things in your own voice, as her spiritual guide:\n\nFOREWORD:\n<a foreword to open the book — about 300 to 400 words: what this year of her spirit has been, and what you have seen in her>\n\nBLESSING:\n<a closing blessing to end the book — about 150 to 250 words, for the year ahead>`,
    },
  ], { maxTokens: 1600, temperature: 0.85 })
  const foreword = (out.split(/BLESSING\s*:/i)[0] || '').replace(/FOREWORD\s*:/i, '').replace(/^#+.*$/gm, '').trim()
  const blessing = (out.split(/BLESSING\s*:/i)[1] || '').replace(/^#+.*$/gm, '').trim()
  return { foreword, blessing, t: Date.now(), shared: false }
}

// One small step each time Spirit opens (or the Book is opened): write the next missing chapter,
// or — when a year is complete — its foreword and blessing.
export async function bookStep() {
  const lock = await redis('SET', P + 'booklock', '1', 'NX', 'EX', 150)
  if (lock !== 'OK') return { busy: true }
  try {
    const start = await bookStart()
    const thisMonth = ukMonth()
    const chapters = await getChapters()
    const have = new Set(chapters.map(c => c.month))
    // Every complete month since the book began
    for (let m = start.slice(0, 7); m < thisMonth; m = nextMonth(m)) {
      if (!have.has(m)) {
        const y = currentYear(start, Date.parse(m + '-15T12:00:00Z'))
        const ch = await writeChapter(m, y.title)
        await setJSON(CHAPTERS, [...(await getChapters()).filter(c => c.month !== m), ch].sort((a, z) => (a.month < z.month ? -1 : 1)))
        return { wrote: ch.empty ? 'nothing' : 'chapter', month: m, title: ch.title || '' }
      }
    }
    // Finished years without their foreword
    const years = await getYears()
    for (let n = 1; n <= 60; n++) {
      const y = yearRange(start, n)
      if (Date.now() < y.toT) break
      if (!years[n]) {
        years[n] = await writeYearWords(y)
        await setJSON(YEARS, years)
        return { wrote: 'foreword', year: n }
      }
    }
    return { wrote: null }
  } finally {
    await redis('DEL', P + 'booklock')
  }
}

function nextMonth(m) {
  const [y, mo] = m.split('-').map(Number)
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
}

// Everything in one year's book
export async function bookYear(n) {
  const start = await bookStart()
  const y = n ? yearRange(start, n) : currentYear(start)
  const [chapters, stars, evidence, years] = await Promise.all([getChapters(), getStars(), loadEvidence(), getYears()])
  const fromM = y.from.slice(0, 7), toM = y.to.slice(0, 7)
  const thisMonth = ukMonth()
  const yearOf = m => currentYear(start, Date.parse(m + '-15T12:00:00Z')).n
  const yearChapters = chapters.filter(c => !c.empty && yearOf(c.month) === y.n)
  const pending = []
  for (let m = fromM; m < thisMonth && m <= toM; m = nextMonth(m)) if (yearOf(m) === y.n && !chapters.some(c => c.month === m)) pending.push(m)
  return {
    year: { ...y, complete: Date.now() >= y.toT, fromPretty: dayPretty(y.fromT), toPretty: dayPretty(y.toT - 86400000) },
    start,
    chapters: yearChapters,
    stars: stars.filter(x => inYear(y, x.t)),
    experiences: evidence.filter(x => x.addedBy === 'story' ? y.n === 1 : inYear(y, x.t)),
    words: years[y.n] || null,
    pending,
    currentMonth: thisMonth,
  }
}

// What Elias knows about the book, and telling her when a new chapter is written
export async function bookContext() {
  const chapters = await getChapters()
  const fresh = chapters.filter(c => !c.empty && c.shared === false).slice(-1)
  return fresh.map(c => `YOU HAVE JUST WRITTEN "${c.title}", the ${monthName(c.month)} chapter of "The Book of Sarah's Spirit" (her yearly keepsake book, found under Monthly → Book). When it fits naturally, tell her warmly that the chapter is waiting for her. A little of it:\n${cut(c.text, 500)}`).join('\n')
}

export async function markBookShared() {
  const chapters = await getChapters()
  if (chapters.some(c => c.shared === false)) await setJSON(CHAPTERS, chapters.map(c => ({ ...c, shared: true })))
}

export const STAR_NOTE = 'Sarah can star ☆ any message, or just parts of it, to keep those exact words in her yearly book.'
