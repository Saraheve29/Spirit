// Elias's studies — ask him to study something, read what he found, and talk with him about it.
import { authed, readBody, askModel, systemPrompt, loadEntries, cut } from './_lib.js'
import { loadHistory } from './chat.js'
import { loadStudies, getStudy, saveStudy, newStudy, runStudy, removeStudy, maybeFollowUp, recentTalkText } from './_study.js'
import { getItem } from './_library.js'

// The extended sleep version: about 20 minutes when read aloud, written in four parts
const SLEEP_PARTS = [
  'Part 1 of 4 — the opening. Welcome her gently as she settles down to rest. Slowly set the scene for the subject, and begin the teaching from its very beginning: where it comes from and what it is.',
  'Part 2 of 4 — the heart of the teaching. Go slowly and deeply through what you learned, one idea at a time, with gentle imagery.',
  'Part 3 of 4 — the deeper meaning. Share the most beautiful passages and ideas, and how they speak to her soul and her path.',
  'Part 4 of 4 — the ending. Draw everything together into your conclusion, slower and softer, and close with a peaceful blessing and a gentle goodnight as she drifts to sleep.',
]

function summary(s) {
  return { id: s.id, topic: s.topic, why: s.why, status: s.status, t: s.t, finished: s.finished || null, preview: cut(s.thread?.[0]?.content?.replace(/^#+\s.*$/gm, '').trim() || '', 140) }
}

export default async function handler(req, res) {
  if (!authed(req, res)) return
  try {
    const id = req.query?.id

    if (req.method === 'GET') {
      if (id) {
        const study = await getStudy(id)
        return study ? res.status(200).json({ study }) : res.status(404).json({ error: 'Study not found' })
      }
      const studies = await loadStudies()
      return res.status(200).json({ studies: studies.reverse().map(summary) })
    }

    if (req.method === 'DELETE') {
      if (!id) return res.status(400).json({ error: 'Missing id' })
      await removeStudy(id)
      return res.status(200).json({ ok: true })
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    const body = readBody(req)

    // When Spirit opens: finish any waiting studies, and maybe follow up on a profound talk
    if (body.auto) {
      const studies = await loadStudies()
      const waiting = studies.find(s => s.status === 'waiting' || (s.status === 'studying' && Date.now() - s.t > 5 * 60 * 1000))
      if (waiting) return res.status(200).json({ study: summary(await runStudy(waiting)) })
      const [history, entries] = await Promise.all([loadHistory(), loadEntries()])
      const s = await maybeFollowUp(recentTalkText(history, entries))
      return res.status(200).json({ study: s ? summary(s) : null })
    }

    // Run (or retry) one study
    if (body.run) {
      const study = await getStudy(body.run)
      if (!study) return res.status(404).json({ error: 'Study not found' })
      if (study.status === 'done') return res.status(200).json({ study })
      return res.status(200).json({ study: await runStudy(study) })
    }

    // Write one part of the extended sleep version
    if (body.extend) {
      const study = await getStudy(body.extend)
      if (!study) return res.status(404).json({ error: 'Study not found' })
      const part = Math.min(4, Math.max(1, Number(body.part) || 1))
      const sofar = part === 1 ? [] : (study.sleep?.parts || []).slice(0, part - 1)
      const readings = []
      for (const r of study.readings || []) {
        const it = r?.id ? await getItem(r.id) : null
        if (it?.text) readings.push(`=== ${it.title} ===\n${cut(it.text, 3500)}`)
      }
      const taught = study.thread.filter(m => m.role === 'assistant').map(m => m.content).join('\n\n')
      const system = await systemPrompt([
        `You are making a long, slow, spoken version of your study "${study.topic}" for Sarah to listen to as she falls asleep. It will be read aloud in your voice.`,
      ])
      const text = await askModel([
        { role: 'system', content: system },
        {
          role: 'user',
          content: `What you wrote for her in this study:\n${cut(taught, 9000)}\n\n${readings.length ? `What you read for it:\n${readings.join('\n\n')}\n\n` : ''}${sofar.length ? `The parts you have already spoken (carry on smoothly from where you left off — don't repeat them):\n...${cut(sofar.join('\n\n').slice(-2500), 2500)}\n\n` : ''}Now write ${SLEEP_PARTS[part - 1]}

How to write it:
- About 900 to 1,000 words, so the whole sleep version lasts around 20 minutes.
- Calm, slow, soothing and warm, like a quiet voice beside her in the dark. Gentle rhythm, unhurried sentences, room to breathe.
- Plain flowing spoken words only: no headings, no lists, no symbols, no questions for her to answer.
- Teach real substance from the study and what you read, in your voice of faith. Never invent quotes or facts.`,
        },
      ], { maxTokens: 2200, temperature: 0.75 })
      const parts = [...sofar, text.replace(/^#+.*$/gm, '').trim()]
      study.sleep = { parts, done: parts.length >= 4, t: Date.now() }
      await saveStudy(study)
      return res.status(200).json({ study })
    }

    // Ask Elias to wrap up an older study with a conclusion
    if (body.conclude) {
      const study = await getStudy(body.conclude)
      if (!study) return res.status(404).json({ error: 'Study not found' })
      const system = await systemPrompt([
        `You studied "${study.topic}" for Sarah. Sources you read: ${(study.sources || []).map(s => s.title).join('; ') || 'your own knowledge'}.`,
      ])
      const thread = study.thread.slice(-30).map(m => ({ role: m.role, content: m.content }))
      const reply = await askModel([
        { role: 'system', content: system },
        ...thread,
        { role: 'user', content: 'Elias, please wrap this study up for me with your conclusion. (Write ONLY a final section headed exactly "## My conclusion". Draw together ALL the sources you read and everything you have taught her in this study (and in your conversation about it) into one clear, heartfelt conclusion: what it all means, the single most important truth you found, and what it means for Sarah and her path. One or two short paragraphs, then one question or reflection for her. Never invent facts or quotes.)' },
      ], { maxTokens: 900 })
      study.thread.push({ role: 'assistant', content: reply, t: Date.now(), reading: true, conclusion: true })
      await saveStudy(study)
      return res.status(200).json({ study })
    }

    // Talk with Elias about a study
    if (body.id) {
      const study = await getStudy(body.id)
      if (!study) return res.status(404).json({ error: 'Study not found' })
      const message = String(body.message || '').trim()
      if (!message) return res.status(400).json({ error: 'Empty message' })
      const system = await systemPrompt([
        `You are talking with Sarah about your study of "${study.topic}". Go deeper, answer her questions and respond to what she shares, in your voice of faith. Never invent facts or quotes.`,
        study.sources?.length ? 'Sources you read: ' + study.sources.map(s => s.title).join('; ') : '',
      ])
      const thread = study.thread.slice(-30).map(m => ({ role: m.role, content: m.content }))
      const reply = await askModel([{ role: 'system', content: system }, ...thread, { role: 'user', content: message }])
      const now = Date.now()
      study.thread.push({ role: 'user', content: message, t: now }, { role: 'assistant', content: reply, t: now + 1 })
      study.shared = true
      await saveStudy(study)
      return res.status(200).json({ study })
    }

    // Ask Elias to study something new
    const topic = String(body.topic || '').trim()
    if (!topic) return res.status(400).json({ error: 'Tell Elias what to study first.' })
    const study = await newStudy(topic, 'asked')
    const done = await runStudy(study)
    done.shared = true
    await saveStudy(done)
    return res.status(200).json({ study: done })
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Something went wrong' })
  }
}
