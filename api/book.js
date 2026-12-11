// The Book of Sarah's Spirit — stars, chapters, each year's book, and the printed copy.
import { authed, readBody, P, setJSON } from './_lib.js'
import { getStars, toggleStar, removeStar, bookYear, bookStep, getChapters } from './_book.js'
import { getPrintSettings, savePrintSettings, hasPrintKey, buildBookPdf, orderStep, orderBook, orderedPdf, checkSku } from './_bookprint.js'

function printInfo(s) {
  const ordered = Object.fromEntries(Object.entries(s.ordered || {}).map(([n, r]) => [n, { status: r.status, error: r.error || '', at: r.at, pages: r.pages || 0, sandbox: !!r.sandbox }]))
  return { enabled: s.enabled, sku: s.sku, address: s.address, ordered, hasKey: hasPrintKey() }
}

export default async function handler(req, res) {
  try {
    const q = req.query || {}

    // The ordered book's PDF — Prodigi downloads it to print it (protected by its own secret, no password)
    if (req.method === 'GET' && q.pdf) {
      const pdf = await orderedPdf(String(q.pdf), String(q.s || ''))
      if (!pdf) return res.status(404).json({ error: 'Not found' })
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader('Content-Disposition', `inline; filename="book-of-sarahs-spirit-year-${String(q.pdf).replace(/\D/g, '')}.pdf"`)
      return res.status(200).send(pdf)
    }

    if (!authed(req, res)) return

    if (req.method === 'GET') {
      if (q.stars) return res.status(200).json({ ids: (await getStars()).map(x => x.id) })
      // A look at the printed book so far, as a PDF
      if (q.preview) {
        const { pdf, pages } = await buildBookPdf(Number(q.year) || 0)
        res.setHeader('Content-Type', 'application/pdf')
        res.setHeader('Content-Disposition', 'inline; filename="book-of-sarahs-spirit-preview.pdf"')
        res.setHeader('X-Pages', String(pages))
        res.setHeader('Access-Control-Expose-Headers', 'X-Pages')
        return res.status(200).send(pdf)
      }
      const [book, print] = await Promise.all([bookYear(Number(q.year) || 0), getPrintSettings()])
      return res.status(200).json({ ...book, print: printInfo(print) })
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    const body = readBody(req)

    if (body.star) return res.status(200).json(await toggleStar(body.star))
    if (body.unstar) { await removeStar(body.unstar); return res.status(200).json({ ok: true }) }

    // Write the next missing chapter (or a finished year's foreword); then, if a year is complete, post the book
    if (body.step) {
      const r = await bookStep()
      if (!r.wrote && !r.busy) r.print = (await orderStep().catch(e => ({ print: 'failed', error: e.message }))).print
      return res.status(200).json(r)
    }

    // Write a month's chapter again
    if (body.rewrite) {
      await setJSON(P + 'bookchapters', (await getChapters()).filter(c => c.month !== body.rewrite))
      return res.status(200).json(await bookStep())
    }

    // Printing settings
    if (body.printSettings) return res.status(200).json({ print: printInfo(await savePrintSettings(body.printSettings)) })
    // Ask Prodigi whether the book code is right
    if (body.checkSku !== undefined) return res.status(200).json(await checkSku(body.checkSku))

    // Try posting a completed year's book again (after fixing a problem)
    if (body.orderAgain) {
      const y = await bookYear(Number(body.orderAgain))
      if (!y.year.complete) return res.status(400).json({ error: 'That year isn’t complete yet — your book is posted once the year ends.' })
      const r = await orderBook(Number(body.orderAgain))
      return res.status(200).json({ ...r, print: printInfo(await getPrintSettings()) })
    }

    return res.status(400).json({ error: 'Unknown request' })
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Something went wrong' })
  }
}
