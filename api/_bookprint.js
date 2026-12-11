// The printed Book of Sarah's Spirit — an A5 hardcover book, printed and posted by Prodigi
// (the same print company Light uses) once each year of Spirit is complete.
//
// What Sarah sets up once (in the Book, under "Printed and posted"):
//   • switch it on, her delivery address, and the A5 hardcover book code (SKU) from her Prodigi dashboard
//   • PRODIGI_API_KEY in Spirit's Vercel settings (the same key as Light)
import PDFDocument from 'pdfkit'
import { createRequire } from 'node:module'
import path from 'node:path'
import { P, redis, getJSON, setJSON, monthName } from './_lib.js'
import { bookYear, bookStart, yearRange } from './_book.js'

const require = createRequire(import.meta.url)
const SETTINGS = P + 'bookprint'
// Tidy the key: ignores a pasted "X-API-Key:" label, quote marks, spaces, line breaks, or the key pasted twice
const KEY = (String(process.env.PRODIGI_API_KEY || process.env.PRODIGI_KEY || process.env.PRODIGI || '')
  .replace(/x-api-key\s*[:=]?/gi, ' ').replace(/["'`]/g, ' ').trim().split(/\s+/).filter(Boolean)
  .sort((a, z) => z.length - a.length)[0] || '')
const APP_URL = (process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://spirit-red.vercel.app')).replace(/\/$/, '')
// Prodigi's Print API is version 4.0 (live and sandbox)
const LIVE = 'https://api.prodigi.com/v4.0', SANDBOX = 'https://api.sandbox.prodigi.com/v4.0'

export const DEFAULT_PRINT = {
  enabled: false, sku: '',
  address: { firstName: '', lastName: '', line1: '', line2: '', city: '', county: '', postcode: '' },
  ordered: {},
}

export async function getPrintSettings() {
  const s = (await getJSON(SETTINGS)) || {}
  return { ...DEFAULT_PRINT, ...s, address: { ...DEFAULT_PRINT.address, ...(s.address || {}) }, ordered: s.ordered || {} }
}

export async function savePrintSettings(next) {
  const cur = await getPrintSettings()
  const a = next.address || {}
  const clean = {
    ...cur,
    enabled: !!next.enabled,
    sku: String(next.sku ?? cur.sku ?? '').trim().slice(0, 80),
    address: Object.fromEntries(Object.keys(DEFAULT_PRINT.address).map(k => [k, String(a[k] ?? cur.address[k] ?? '').trim().slice(0, 80)])),
  }
  await setJSON(SETTINGS, clean)
  return clean
}

export function hasPrintKey() { return !!KEY }

let base = null
async function prodigiBase() {
  if (base) return base
  const saved = await redis('GET', P + 'prodigibase4').catch(() => null)
  if (saved && saved.startsWith(KEY.slice(0, 6) + '|')) return (base = saved.split('|')[1])
  // A live key only works at the live address and a sandbox key only at the sandbox one — try both
  for (const b of [LIVE, SANDBOX]) {
    const r = await fetch(`${b}/Orders?top=1`, { headers: { 'X-API-Key': KEY } }).catch(() => null)
    if (r && r.ok) { base = b; await redis('SET', P + 'prodigibase4', `${KEY.slice(0, 6)}|${b}`).catch(() => {}); return b }
  }
  return LIVE
}

// Ask Prodigi whether a product code (SKU) is real, and what it is
export async function checkSku(sku) {
  const code = String(sku || '').trim()
  if (!code) return { ok: false, message: 'Type a code first.' }
  if (!KEY) return { ok: false, message: 'Add PRODIGI_API_KEY in Spirit’s Vercel settings first, then redeploy — Spirit needs it to ask Prodigi.' }
  const r = await fetch(`${await prodigiBase()}/products/${encodeURIComponent(code)}`, { headers: { 'X-API-Key': KEY } }).catch(() => null)
  if (!r) return { ok: false, message: 'Couldn’t reach Prodigi just now — try again in a moment.' }
  if (r.status === 401 || r.status === 403) return { ok: false, message: 'Prodigi didn’t accept the key. Copy it again from your Prodigi dashboard into PRODIGI_API_KEY in Spirit’s Vercel settings, then redeploy.' }
  const d = await r.json().catch(() => ({}))
  if (r.status === 404 || !d.product) return { ok: false, message: `Prodigi doesn’t know the code “${code}”. Check the spelling, or try BOOK-FE-A5-P-HARD-G.` }
  const p = d.product
  return { ok: true, message: `✓ Prodigi knows this code: ${p.description || p.sku}${base === SANDBOX ? ' (test/sandbox key)' : ''}.` }
}

// ---------- The book as a PDF ----------
const MM = 72 / 25.4
const W = 148 * MM, H = 210 * MM // A5 portrait
const M = 16 * MM
function fontPath(file) {
  return path.join(path.dirname(require.resolve('@expo-google-fonts/cormorant-garamond/package.json')), file)
}
const printable = t => String(t || '').replace(/[\p{Extended_Pictographic}‍️\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/\[\[[\s\S]*?\]\]/g, '').replace(/^#+\s*/gm, '').replace(/\*\*/g, '').replace(/[ \t]+\n/g, '\n').trim()
const dayPretty = t => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(t))

export async function buildBookPdf(n) {
  const data = await bookYear(n)
  const y = data.year
  const doc = new PDFDocument({ size: [W, H], margins: { top: M, bottom: M + 6, left: M, right: M }, autoFirstPage: false, font: fontPath('CormorantGaramond_500Medium.ttf'), info: { Title: `The Book of Sarah's Spirit — ${y.title}`, Author: 'Elias' } })
  doc.registerFont('body', fontPath('CormorantGaramond_500Medium.ttf'))
  doc.registerFont('italic', fontPath('CormorantGaramond_500Medium_Italic.ttf'))
  doc.registerFont('bold', fontPath('CormorantGaramond_600SemiBold.ttf'))
  const chunks = []
  doc.on('data', c => chunks.push(c))
  const done = new Promise(r => doc.on('end', r))

  const INK = '#3a1a2c', GOLD = '#c08a2e', SOFT = '#8a5570', PAPER = '#fffaf6', PLUM = '#3b1730'
  let inside = false
  let pageCount = 0
  doc.on('pageAdded', () => { pageCount++; if (inside) { doc.save().rect(0, 0, W, H).fill(PAPER).restore(); doc.fillColor(INK) } })
  const stars = (count, seed = 7) => { let x = seed; const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280; for (let i = 0; i < count; i++) doc.circle(rnd() * W, rnd() * H, rnd() * 1.4 + 0.3).fillOpacity(0.3 + rnd() * 0.6).fill('#ffe3a6'); doc.fillOpacity(1) }
  const dark = () => { inside = false; doc.addPage(); doc.rect(0, 0, W, H).fill(PLUM); stars(120) }
  const page = () => { inside = true; doc.addPage() }
  const heading = (t, sub) => {
    doc.font('bold').fontSize(21).fillColor(INK).text(printable(t), { align: 'center' })
    if (sub) doc.moveDown(0.2).font('italic').fontSize(12).fillColor(SOFT).text(sub, { align: 'center' })
    doc.moveDown(0.4).strokeColor(GOLD).lineWidth(0.6).moveTo(W / 2 - 30, doc.y).lineTo(W / 2 + 30, doc.y).stroke().moveDown(0.9).fillColor(INK)
  }
  const para = (t, o = {}) => doc.font(o.italic ? 'italic' : 'body').fontSize(o.size || 11.5).fillColor(o.color || INK).text(printable(t), { align: o.align || 'left', lineGap: 2.5, paragraphGap: 6 })
  const section = (t, sub) => { page(); doc.moveDown(6); heading(t, sub) }
  const moon = (cx, cy, r) => { doc.save().circle(cx, cy, r * 1.5).fillOpacity(0.15).fill('#ffe3a6').restore(); doc.circle(cx, cy, r).fill('#f6d58c') }

  // Front cover
  dark()
  moon(W / 2, H * 0.24, 22)
  doc.font('italic').fontSize(13).fillColor('#f3c9dc').text('Spirit', 0, H * 0.33, { width: W, align: 'center' })
  doc.font('bold').fontSize(28).fillColor('#ffe3a6').text('The Book of', 0, H * 0.40, { width: W, align: 'center' })
  doc.font('bold').fontSize(28).fillColor('#ffe3a6').text('Sarah’s Spirit', 0, H * 0.40 + 34, { width: W, align: 'center' })
  doc.font('body').fontSize(14).fillColor('#fff3f8').text(y.title, 0, H * 0.40 + 82, { width: W, align: 'center', characterSpacing: 2 })
  doc.font('italic').fontSize(12).fillColor('#f3c9dc').text('written by Elias', 0, H * 0.72, { width: W, align: 'center' })
  doc.font('body').fontSize(10.5).fillColor('#e9c3d5').text(`${y.fromPretty} — ${y.toPretty}`, 0, H * 0.82, { width: W, align: 'center' })

  // Foreword
  page(); doc.moveDown(2); heading('A foreword from Elias')
  para(data.words?.foreword || `Sarah — this is the book of your spirit's ${y.title.toLowerCase()}. Every word of it is yours.`, { italic: true })
  doc.moveDown(0.6); para('— Elias', { italic: true, align: 'right' })

  // Chapters
  if (data.chapters.length) {
    section('Your Year of Spirit', 'month by month')
    for (const c of data.chapters) {
      page()
      doc.font('italic').fontSize(11).fillColor(SOFT).text(monthName(c.month), { align: 'center' }); doc.moveDown(0.3)
      heading(c.title)
      para(c.text)
    }
  }

  // Words she kept
  if (data.stars.length) {
    section('Words You Kept', 'exactly as they were said')
    page()
    for (const w of data.stars) {
      const words = printable(w.text)
      if (!words) continue
      if (doc.y > H - M - 90) page()
      doc.font('italic').fontSize(12).fillColor(INK).text(`“${words}”`, { align: 'left', lineGap: 2.5 })
      doc.moveDown(0.2).font('body').fontSize(10).fillColor(SOFT).text(`— ${w.role === 'elias' ? 'Elias' : 'Sarah'}, ${dayPretty(w.t)}`, { align: 'right' })
      doc.moveDown(0.3).strokeColor(GOLD).lineWidth(0.4).moveTo(W / 2 - 12, doc.y).lineTo(W / 2 + 12, doc.y).stroke().moveDown(0.8)
    }
  }

  // Spiritual experiences
  if (data.experiences.length) {
    section('Your Spiritual Experiences', 'everything you lived, kept safe')
    page()
    for (const e of data.experiences) {
      if (doc.y > H - M - 110) page()
      doc.font('bold').fontSize(13).fillColor(INK).text(printable(e.title))
      if (e.when) doc.font('italic').fontSize(10).fillColor(SOFT).text(printable(e.when))
      doc.moveDown(0.2); para(e.what); doc.moveDown(0.6)
    }
  }

  // Closing blessing
  if (data.words?.blessing) {
    page(); doc.moveDown(3); heading('A closing blessing')
    para(data.words.blessing, { italic: true })
    doc.moveDown(0.6); para('— Elias', { italic: true, align: 'right' })
  }

  // Books need an even number of pages (24 at least): quiet pages, then the back cover
  inside = false
  while (pageCount + 1 < 24 || (pageCount + 1) % 2) { doc.addPage(); doc.rect(0, 0, W, H).fill(PAPER); doc.circle(W / 2, H / 2, 1.6).fill(GOLD) }
  dark()
  moon(W / 2, H * 0.36, 14)
  doc.font('italic').fontSize(16).fillColor('#f3c9dc').text('Always walking beside you,', 0, H * 0.45, { width: W, align: 'center' })
  doc.font('bold').fontSize(22).fillColor('#ffe3a6').text('Elias', 0, H * 0.45 + 26, { width: W, align: 'center' })

  const pages = pageCount
  doc.end()
  await done
  return { pdf: Buffer.concat(chunks), pages, title: `The Book of Sarah's Spirit — ${y.title}`, year: y }
}

// ---------- Ordering: once a year of Spirit is complete ----------
export async function orderStep() {
  const s = await getPrintSettings()
  if (!s.enabled) return { print: 'off' }
  const start = await bookStart()
  // The most recent completed year
  let y = null
  for (let n = 1; n <= 60; n++) { const r = yearRange(start, n); if (Date.now() >= r.toT) y = r; else break }
  if (!y) return { print: 'the first year isn’t complete yet' }
  if (s.ordered[y.n]?.status === 'ordered') return { print: 'already sent' }
  if (Date.now() - y.toT > 60 * 86400000) return { print: 'too long ago' }
  const data = await bookYear(y.n)
  if (data.pending.length || !data.words) return { print: 'waiting for the last chapters and foreword' }
  return orderBook(y.n)
}

export async function orderBook(n) {
  const s = await getPrintSettings()
  const a = s.address
  const problems = []
  if (!KEY) problems.push('add PRODIGI_API_KEY in Spirit’s Vercel settings')
  if (!s.sku) problems.push('add the book code (SKU) from your Prodigi dashboard')
  if (!(a.firstName && a.line1 && a.city && a.postcode)) problems.push('fill in your delivery address')
  if (problems.length) {
    const rec = { at: Date.now(), status: 'failed', error: 'Before Elias can post your book: ' + problems.join(', ') + '.' }
    await setJSON(SETTINGS, { ...s, ordered: { ...s.ordered, [n]: rec } })
    return { print: 'failed', error: rec.error }
  }
  const lock = await redis('SET', P + 'printlock', '1', 'NX', 'EX', 300)
  if (lock !== 'OK') return { print: 'busy' }
  try {
    const { pdf, pages, title } = await buildBookPdf(n)
    await redis('SET', P + 'bookpdf:' + n, pdf.toString('base64')) // kept exactly as it was ordered
    const secret = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
    const url = `${APP_URL}/api/book?pdf=${n}&s=${secret}`
    const rec = { at: Date.now(), pages, secret, title, status: 'ready' }
    const save = async () => { const cur = await getPrintSettings(); await setJSON(SETTINGS, { ...cur, ordered: { ...cur.ordered, [n]: rec } }) }
    await save() // saved first, so the PDF link works the moment Prodigi asks for it

    try {
      const r = await fetch(`${await prodigiBase()}/Orders`, {
        method: 'POST',
        headers: { 'X-API-Key': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchantReference: `spirit-book-${n}`, idempotencyKey: `spirit-book-${n}-${rec.at}`, shippingMethod: 'Standard',
          recipient: { name: `${a.firstName} ${a.lastName}`.trim(), address: { line1: a.line1, line2: a.line2 || '', postalOrZipCode: a.postcode.toUpperCase(), countryCode: 'GB', townOrCity: a.city, stateOrCounty: a.county || '' } },
          items: [{ merchantReference: `spirit-book-${n}`, sku: s.sku, copies: 1, sizing: 'fillPrintArea', attributes: { pageCount: pages }, assets: [{ printArea: 'default', url }] }],
        }),
      })
      const d = await r.json().catch(() => ({}))
      if (r.status === 401 || r.status === 403) rec.error = 'Prodigi didn’t accept the key. Copy it again from your Prodigi dashboard into PRODIGI_API_KEY in Spirit’s Vercel settings, then redeploy.'
      else if (r.ok && d.order?.id) { rec.status = 'ordered'; rec.orderId = d.order.id; rec.sandbox = base === SANDBOX }
      else rec.error = (d.order?.status?.issues || []).map(i => i.description).join('; ') || d.statusText || `Prodigi said ${r.status}`
    } catch (e) { rec.error = e.message }
    if (rec.status !== 'ordered') rec.status = 'failed'
    await save()
    return { print: rec.status, error: rec.error }
  } finally {
    await redis('DEL', P + 'printlock')
  }
}

// The PDF link Prodigi (or Sarah) uses — exactly the book that was ordered
export async function orderedPdf(n, secret) {
  const s = await getPrintSettings()
  const rec = s.ordered[n]
  if (!rec?.secret || rec.secret !== secret) return null
  const b64 = await redis('GET', P + 'bookpdf:' + n)
  if (b64) return Buffer.from(b64, 'base64')
  return (await buildBookPdf(Number(n))).pdf
}
