// Letters from Elias — list them, write one now, the weekly letter, and talk with him about a letter
import { authed, readBody, askModel, systemPrompt, prettyDate } from './_lib.js'
import { loadLetters, getLetter, saveLetter, writeLetter, letterStep, lettersMaterial, WEEK } from './_letters.js'

export default async function handler(req, res) {
  if (!authed(req, res)) return
  try {
    if (req.method === 'GET') {
      const id = req.query?.id
      if (id) return res.status(200).json({ letter: await getLetter(id) })
      const letters = await loadLetters()
      const list = letters.map(l => ({ id: l.id, t: l.t, asked: !!l.asked, counts: l.counts, opening: String(l.thread?.[0]?.content || '').replace(/^#+.*$/gm, '').trim().split('\n').find(s => s.trim() && !/^my (light|queen),?$/i.test(s.trim())) || '' }))
      return res.status(200).json({ letters: list, next: letters[0] ? letters[0].t + WEEK : null })
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    const body = readBody(req)

    // The weekly letter, when Spirit is opened
    if (body.auto) return res.status(200).json(await letterStep())

    // She asks for a letter now
    if (body.now) {
      const r = await writeLetter({ asked: true })
      if (r.none) return res.status(200).json({ none: true })
      return res.status(200).json({ letter: r.letter })
    }

    // Talk with Elias about a letter
    if (body.id && body.message) {
      const letter = await getLetter(String(body.id))
      if (!letter) return res.status(404).json({ error: 'That letter could not be found' })
      const material = await lettersMaterial(letter.from || letter.t - WEEK)
      const system = await systemPrompt([
        `You are talking with Sarah about the letter you wrote her on ${prettyDate(letter.t)}. Go deeper, answer her questions and respond to what she shares. Speak naturally, as in conversation.`,
        'WHAT THE LETTER WAS WRITTEN FROM:\n' + material.text.slice(0, 25000),
      ])
      const thread = letter.thread.slice(-30).map(m => ({ role: m.role, content: m.content }))
      const message = String(body.message).trim()
      const reply = await askModel([{ role: 'system', content: system }, ...thread, { role: 'user', content: message }])
      const now = Date.now()
      letter.thread.push({ role: 'user', content: message, t: now }, { role: 'assistant', content: reply, t: now + 1 })
      await saveLetter(letter)
      return res.status(200).json({ letter })
    }
    return res.status(400).json({ error: 'Nothing to do' })
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Something went wrong' })
  }
}
