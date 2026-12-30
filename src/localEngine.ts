import type {Book, Entry, Notebook, Page, Part, Ref, Source} from './data'
import type {Card, Draft, Grade, ReviewData} from './revisionData'
import {makeSlideBoxes, parseBrowserFile} from './browserParser'

const STORAGE_KEY = 'folio-browser-db-v1'
const DAY = 86400
const GRADES: Grade[] = ['again', 'hard', 'good', 'easy']

const STOP = new Set(
  `i a an and the for from slide slides page pages ppt pdf say says lecture lectures file files
please me my in to with about what when why how which describe tell explain define compare between
does do is are was were be of this that those by on at as can could would should will using notes
give show important all source sources your it its their them they these material according find more
doesn't dont does what's simple terms vs exam question answer marks mark short detailed examples example
summarize summarise summary outline study guide topic topics only into work works use used`.split(/\s+/)
)

type StoredBook = {id: string, name: string, sample: number, subject: string, semester: string}
type StoredSource = Source & {book: string, pages: Page[]}
type StoredEntry = Entry & {book: string}
type StoredCard = Omit<Card, 'next'> & {book: string, ease: number}
type ReviewLog = {id: number, book: string, card: string, at: number, prev: string}
type StoredPlan = {goal: number, exam: string | null}

type Store = {
  books: StoredBook[]
  sources: StoredSource[]
  entries: StoredEntry[]
  plans: Record<string, StoredPlan>
  cards: StoredCard[]
  logs: ReviewLog[]
  nextLogId: number
  model: string
}

const uploadedBlobs = new Map<string, File>()

function uid(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function nowSec(): number {
  return Date.now() / 1000
}

function localDayStr(ts: number): string {
  const d = new Date(ts * 1000)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function dayDiff(dateStr: string, ts: number): number {
  const target = new Date(dateStr + 'T12:00:00')
  const cur = new Date(localDayStr(ts) + 'T12:00:00')
  return Math.round((target.getTime() - cur.getTime()) / (DAY * 1000))
}

function seedStore(): Store {
  const bid = uid()
  const decks: Record<string, Array<[string, string]>> = {
    'Neural Networks.pptx': [
      ['Unit 1 · Neural networks', 'A neural network learns a mapping from inputs to outputs. Layers of neurons combine weighted inputs, add a bias and apply an activation function.'],
      ['Activation functions', 'ReLU returns the larger of zero and its input. A sigmoid maps a real value to a number between zero and one.'],
      ['Backpropagation', 'Backpropagation applies the chain rule to compute the gradient of the loss with respect to each weight. Gradient descent then adjusts the weights to reduce loss.'],
      ['Training and validation', 'Overfitting occurs when training accuracy improves while validation accuracy declines. Dropout randomly disables some activations during training to reduce overfitting.'],
    ],
    'CNN Architecture.pptx': [
      ['How a CNN works', 'A convolutional neural network (CNN) learns to recognize images by extracting features in stages, from simple edges to complex shapes and objects.'],
      ['Convolution', 'Filters scan the input image to detect patterns like edges and textures. Each filter produces a feature map.'],
      ['Pooling', 'Pooling reduces the size of feature maps while keeping the strongest signals. Max pooling selects the largest value in each window.'],
      ['Classification', 'Fully connected layers use the extracted features to predict a class label. A softmax layer converts scores into class probabilities.'],
      ['Weight sharing', 'The same filter weights are reused across the image. This reduces the number of learned parameters compared with a fully connected layer.'],
    ],
    'RNN & LSTM.pptx': [
      ['Recurrent neural networks', 'An RNN processes a sequence one step at a time. A hidden state carries information from earlier inputs to the current step.'],
      ['Vanishing gradients', 'During backpropagation through time, repeated multiplication by small derivatives can make gradients shrink. This makes it difficult for an RNN to learn long-range dependencies.'],
      ['Long short-term memory', 'LSTM is a recurrent architecture that uses a cell state and gates to remember information over long sequences. The cell state can provide a path for gradients to flow across many steps.'],
      ['LSTM gates', 'The forget gate controls what information is retained. The input gate controls new information written to memory. The output gate controls what is exposed as the hidden state.'],
    ],
    'Transformers.pdf': [
      ['Self-attention', 'Transformers use self-attention to relate tokens in a sequence. Each token combines information from other tokens using attention weights.'],
      ['Queries, keys and values', 'A query is compared with keys to compute attention scores. Softmax converts the scaled scores into weights for combining the values.'],
      ['Positional encoding', 'Positional encodings provide information about the order of tokens. Unlike a recurrent network, a Transformer can process input positions in parallel during training.'],
    ],
    'Previous Year Questions.pdf': [
      ['Practice paper A', '1. Explain CNN architecture with an example. (10 marks)\n2. Describe the role of LSTM gates. (5 marks)\n3. Define overfitting. (2 marks)'],
      ['Practice paper B', '1. Compare RNN and LSTM. (5 marks)\n2. Explain the role of pooling in a CNN. (5 marks)\n3. Describe self-attention in a Transformer. (10 marks)'],
    ],
  }

  const sources: StoredSource[] = []
  const sourceIds: string[] = []
  for (const [name, items] of Object.entries(decks)) {
    const sid = uid()
    sourceIds.push(sid)
    const isPdf = name.endsWith('.pdf')
    const pages: Page[] = items.map(([title, body], idx) => {
      const label = isPdf ? `TRANSFORMERS / ${String(idx + 1).padStart(2, '0')}` : `DEEP LEARNING     /     ${String(idx + 1).padStart(2, '0')}`
      return {
        title,
        text: `${title}\n${body}`,
        notes: title === 'LSTM gates' ? 'A forget gate value near zero removes most of the corresponding old memory.' : '',
        boxes: makeSlideBoxes(title, body, isPdf ? `PAGE ${String(idx + 1).padStart(2, '0')}` : label),
        ratio: isPdf ? 1.25 : 13.333 / 7.5,
        background: '#FFFFFF',
      }
    })
    sources.push({
      id: sid,
      book: bid,
      name,
      count: pages.length,
      gaps: [],
      preview: isPdf ? 'pdf' : 'pptx',
      unit: '',
      pages,
    })
  }

  const t = nowSec()
  const cnnParts: Part[] = decks['CNN Architecture.pptx'].slice(0, 4).map(([title, text], i) => ({
    text: text.split('. ')[0].replace(/\.$/, '') + '.',
    heading: i ? title : '',
    ref: {source: sourceIds[1], n: i + 1, field: 'text'},
  }))

  const entries: StoredEntry[] = [
    {
      id: uid(),
      book: bid,
      kind: 'chat',
      title: 'How does a CNN work?',
      parts: cnnParts,
      scope: sourceIds,
      mode: 'Illustrated example',
      created: t - 120,
    },
    {
      id: uid(),
      book: bid,
      kind: 'note',
      title: 'RNN vs. LSTM',
      parts: [{text: 'An RNN carries a hidden state through a sequence. An LSTM adds gated memory for longer dependencies. Review the input, forget and output gates before the exam.'}],
      scope: [],
      mode: '',
      created: t - 60,
    },
    {
      id: uid(),
      book: bid,
      kind: 'note',
      title: 'Neural network basics',
      parts: [{text: 'A neuron combines weighted inputs and a bias, then applies an activation function.\n\nTraining cycle\n1. Run a forward pass\n2. Compute the loss\n3. Backpropagate gradients\n4. Update weights'}],
      scope: [],
      mode: '',
      created: t,
    },
  ]

  return {
    books: [{id: bid, name: 'Deep Learning', sample: 1, subject: '', semester: ''}],
    sources,
    entries,
    plans: {},
    cards: [],
    logs: [],
    nextLogId: 1,
    model: 'In-browser retrieval',
  }
}

function loadStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch { /* re-seed on corrupt storage */ }
  const initial = seedStore()
  saveStore(initial)
  return initial
}

function saveStore(s: Store): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
}

function terms(text: string): Set<string> {
  const out = new Set<string>()
  for (const raw of text.toLowerCase().match(/[\w]+/g) || []) {
    if (STOP.has(raw) || raw.length <= 1 || /^\d+$/.test(raw)) continue
    out.add(raw.length > 4 && raw.endsWith('s') ? raw.slice(0, -1) : raw)
  }
  return out
}

type ChunkRow = {source: string, n: number, field: 'text' | 'notes', title: string, name: string, unit: string, body: string}

function buildRows(s: Store, scopeIds: string[]): ChunkRow[] {
  const rows: ChunkRow[] = []
  for (const src of s.sources) {
    if (!scopeIds.includes(src.id)) continue
    src.pages.forEach((p, idx) => {
      const n = idx + 1
      for (const field of ['text', 'notes'] as const) {
        const val = p[field].trim()
        if (!val) continue
        rows.push({source: src.id, n, field, title: p.title, name: src.name, unit: src.unit, body: val})
      }
    })
  }
  return rows
}

function cite(row: ChunkRow): Ref {
  return {source: row.source, n: row.n, field: row.field, quote: row.body}
}

function rankRows(query: string, rows: ChunkRow[]): ChunkRow[] {
  const keys = terms(query)
  if (!rows.length || !keys.size) return []
  const vocab = rows.map(r => terms(r.title + ' ' + r.body + ' ' + r.name))
  const df = new Map<string, number>()
  for (const v of vocab) for (const w of v) df.set(w, (df.get(w) || 0) + 1)
  const weights = new Map<string, number>()
  let totalWeight = 0
  for (const k of keys) {
    const w = Math.log(2 + rows.length / ((df.get(k) || 0) + 1))
    weights.set(k, w)
    totalWeight += w
  }
  const scored: Array<[number, ChunkRow]> = []
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    const words = vocab[i]
    const titleTerms = terms(r.title)
    let matchedWeight = 0
    let titleMatches = 0
    for (const k of keys) {
      if (words.has(k)) matchedWeight += weights.get(k) || 0
      if (titleTerms.has(k)) titleMatches++
    }
    if (matchedWeight === 0) continue
    const lexical = matchedWeight / (totalWeight || 1)
    const phraseBonus = r.body.toLowerCase().includes(query.toLowerCase()) ? 0.25 : 0
    const score = 0.72 * lexical + 0.18 * (titleMatches / keys.size) + phraseBonus
    scored.push([score, r])
  }
  scored.sort((a, b) => b[0] - a[0])
  if (!scored.length) return []
  const top = scored[0][0]
  return scored.filter(([sc]) => sc >= top * 0.4).slice(0, 8).map(([, r]) => r)
}

function answerRows(question: string, rows: ChunkRow[]): ChunkRow[] {
  if (/\b(pyqs?|previous year|past papers?|asked|exam papers?|question papers?|practice questions?)\b/i.test(question)) {
    return rows
  }
  return rows.filter(r => !/\b(pyqs?|past (?:exam )?papers?|previous year questions?|practice paper|question paper)\b/i.test((r.name + ' ' + r.title).replace(/_/g, ' ')))
}

function usefulLines(row: ChunkRow): string[] {
  const ls = row.body.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map(s => s.trim())
  const filtered = ls.filter(s => s.length > 10 && s !== row.title && !/\s\/\s*\d+$/.test(s))
  return filtered.length ? filtered : ls.filter(Boolean)
}

function excerpt(row: ChunkRow, q = ''): Part {
  const lines = usefulLines(row)
  const keys = terms(q)
  let best = lines[0] || row.body
  if (keys.size && lines.length) {
    let bestScore = -1
    for (const s of lines) {
      const st = terms(s)
      let hits = 0
      for (const k of keys) if (st.has(k)) hits++
      const score = hits + Math.min(1, s.length / 80)
      if (score > bestScore) {bestScore = score; best = s}
    }
  }
  return {text: best, ref: cite(row)}
}

function evidence(question: string, rows: ChunkRow[]): ChunkRow[] {
  const keys = terms(question)
  const named = new Set(
    rows.filter(r => {
      const stem = r.name.replace(/\.[^.]+$/, '')
      const st = terms(stem)
      return keys.size > 0 && st.size === keys.size && [...keys].every(k => st.has(k))
    }).map(r => r.source)
  )
  const pool = named.size ? rows.filter(r => named.has(r.source)) : rows
  let hits = rankRows(question, pool)
  const abbrs = (question.match(/\b[A-Z]{2,8}\b/g) || []).map(w => w.toLowerCase()).filter(w => !STOP.has(w))
  if (abbrs.length && !named.size) {
    hits = hits.filter(h => {
      const ht = terms(`${h.title} ${h.body} ${h.name}`)
      return abbrs.some(a => ht.has(a))
    })
  }
  if (named.size) {
    for (const r of pool) {
      if (hits.length >= 5) break
      if (!hits.includes(r)) hits.push(r)
    }
  }
  return hits
}

function scheduleCard(card: StoredCard, grade: Grade, now: number, exam: string | null) {
  let ease = card.ease
  const old = card.interval
  let streak = card.streak
  let days = 0
  if (grade === 'again') {
    days = 0; ease -= 0.2; streak = 0
  } else if (grade === 'hard') {
    days = Math.max(1, Math.round(old * 1.15)); ease -= 0.12; streak = 0
  } else if (grade === 'good') {
    days = old ? Math.max(old + 1, Math.round(old * ease)) : 2; streak += 1
  } else {
    days = Math.max(4, Math.round(old * (ease + 0.65))); ease += 0.12; streak += 1
  }
  days = Math.min(365, days)
  const remaining = exam ? dayDiff(exam, now) : 0
  if (remaining > 0) days = Math.min(days, Math.max(1, remaining - 1))
  const due = now + (days ? days * DAY : 300)
  return {
    due,
    interval: days,
    ease: Math.round(Math.min(3.0, Math.max(1.3, ease)) * 100) / 100,
    streak,
    rating: grade,
    seen: card.seen + 1,
  }
}

function effectiveDue(due: number, interval: number, exam: string | null, now: number): number {
  if (exam && interval && dayDiff(exam, now) >= 0) {
    const d = new Date(exam + 'T00:00:00')
    d.setDate(d.getDate() - 1)
    const cutoff = d.getTime() / 1000
    const last = due - interval * DAY
    if (last < cutoff) return Math.min(due, cutoff)
  }
  return due
}

function reviewStatus(s: Store, bid: string, now: number): ReviewData {
  const plan = s.plans[bid] || {goal: 15, exam: null}
  const today = localDayStr(now)
  const cards: Card[] = s.cards.filter(c => c.book === bid).map(c => {
    const due = effectiveDue(c.due, c.interval, plan.exam, now)
    const next = {} as Record<Grade, number>
    for (const g of GRADES) {
      const sim = scheduleCard(c, g, now, plan.exam)
      next[g] = effectiveDue(sim.due, sim.interval, plan.exam, now)
    }
    return {
      id: c.id, front: c.front, back: c.back, topic: c.topic, source: c.source, n: c.n,
      field: c.field, quote: c.quote, seen: c.seen, due, interval: c.interval,
      streak: c.streak, rating: c.rating, paused: c.paused, version: c.version, next,
    }
  })
  const counts = new Map<string, number>()
  let last: ReviewData['last'] = null
  for (const log of s.logs) {
    if (log.book !== bid) continue
    const day = localDayStr(log.at)
    counts.set(day, (counts.get(day) || 0) + 1)
    last = {id: log.id, card: log.card, at: log.at}
  }
  let streak = 0
  const anchor = counts.get(today) ? now : now - DAY
  while (counts.get(localDayStr(anchor - streak * DAY))) streak++
  const history = Array.from({length: 7}, (_, idx) => counts.get(localDayStr(now - (6 - idx) * DAY)) || 0)
  return {cards, plan, today, now, history, streak, last}
}

function bookSummary(s: Store, b: StoredBook): Book {
  const bSources = s.sources.filter(src => src.book === b.id)
  const bEntries = s.entries.filter(e => e.book === b.id)
  const updated = bEntries.length ? Math.max(...bEntries.map(e => e.created)) : null
  return {
    ...b,
    files: bSources.length,
    pages: bSources.reduce((sum, src) => sum + src.count, 0),
    notes: bEntries.filter(e => e.kind !== 'chat').length,
    updated,
  }
}

function err(detail: string): never {
  throw new Error(detail)
}

export async function localRequest<T>(url: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
  const s = loadStore()
  const path = url.split('?')[0]

  if (path === '/books' && method === 'GET') {
    return {
      books: s.books.map(b => bookSummary(s, b)),
      ai: false,
      models: ['In-browser retrieval'],
      model: 'In-browser retrieval',
      rerank: false,
    } as T
  }

  if (path === '/books' && method === 'POST') {
    const d = (body || {}) as {name?: string, subject?: string, semester?: string}
    const id = uid()
    s.books.push({
      id,
      name: (d.name || '').trim() || 'Untitled',
      sample: 0,
      subject: (d.subject || '').trim(),
      semester: (d.semester || '').trim(),
    })
    saveStore(s)
    return {id} as T
  }

  if (path === '/model' && method === 'PUT') {
    return undefined as T
  }

  let m = path.match(/^\/books\/([^/]+)$/)
  if (m) {
    const bid = m[1]
    const book = s.books.find(b => b.id === bid)
    if (!book) err('This item no longer exists.')
    if (method === 'GET') {
      const sources = s.sources.filter(src => src.book === bid).map(({book: _b, pages: _p, ...rest}) => rest)
      const entries = s.entries.filter(e => e.book === bid).map(({book: _b, ...rest}) => rest)
      return {...bookSummary(s, book), sources, entries} as T
    }
    if (method === 'PATCH') {
      const d = (body || {}) as {name?: string, subject?: string, semester?: string}
      book.name = (d.name || '').trim() || 'Untitled'
      book.subject = (d.subject || '').trim()
      book.semester = (d.semester || '').trim()
      saveStore(s)
      return undefined as T
    }
    if (method === 'DELETE') {
      s.books = s.books.filter(b => b.id !== bid)
      s.sources = s.sources.filter(src => src.book !== bid)
      s.entries = s.entries.filter(e => e.book !== bid)
      s.cards = s.cards.filter(c => c.book !== bid)
      s.logs = s.logs.filter(l => l.book !== bid)
      delete s.plans[bid]
      if (!s.books.length) {
        s.books.push({id: uid(), name: 'My notebook', sample: 0, subject: '', semester: ''})
      }
      saveStore(s)
      return undefined as T
    }
  }

  m = path.match(/^\/sources\/([^/]+)$/)
  if (m) {
    const sid = m[1]
    const src = s.sources.find(x => x.id === sid)
    if (!src) err('This item no longer exists.')
    if (method === 'PATCH') {
      src.unit = String(((body || {}) as {unit?: string}).unit || '').trim()
      saveStore(s)
      return undefined as T
    }
    if (method === 'DELETE') {
      s.entries = s.entries.filter(e => !(e.book === src.book && e.scope.includes(sid)))
      s.sources = s.sources.filter(x => x.id !== sid)
      s.cards = s.cards.filter(c => c.source !== sid)
      uploadedBlobs.delete(sid)
      saveStore(s)
      return undefined as T
    }
  }

  m = path.match(/^\/sources\/([^/]+)\/outline$/)
  if (m && method === 'GET') {
    const src = s.sources.find(x => x.id === m![1])
    if (!src) err('This item no longer exists.')
    return src.pages.map((p, idx) => ({n: idx + 1, title: p.title})) as T
  }

  m = path.match(/^\/sources\/([^/]+)\/pages\/(\d+)$/)
  if (m && method === 'GET') {
    const src = s.sources.find(x => x.id === m![1])
    const page = src?.pages[Number(m[2]) - 1]
    if (!page) err('Page not found.')
    return page as T
  }

  m = path.match(/^\/books\/([^/]+)\/sources$/)
  if (m && method === 'POST') {
    const bid = m[1]
    const book = s.books.find(b => b.id === bid)
    if (!book) err('This item no longer exists.')
    const file = body instanceof FormData ? body.get('file') : null
    if (!(file instanceof File)) err('Choose a PPTX, PDF, TXT or MD file.')
    const parsed = await parseBrowserFile(file)
    const currentPages = s.sources.filter(x => x.book === bid).reduce((acc, x) => acc + x.count, 0)
    if (currentPages + parsed.pages.length > 2000) {
      err('This notebook would exceed 2,000 pages. Try a new notebook.')
    }
    const sid = uid()
    const gaps = parsed.pages.map((p, i) => (!p.text && !p.notes ? i + 1 : 0)).filter(Boolean)
    s.sources.push({
      id: sid,
      book: bid,
      name: file.name.slice(0, 240),
      count: parsed.pages.length,
      gaps,
      preview: parsed.preview,
      unit: '',
      pages: parsed.pages,
    })
    book.sample = 0
    uploadedBlobs.set(sid, file)
    saveStore(s)
    return {id: sid} as T
  }

  m = path.match(/^\/books\/([^/]+)\/study\/([^/]+)$/)
  if (m && method === 'POST') {
    const [, bid, action] = m
    const book = s.books.find(b => b.id === bid)
    if (!book) err('This item no longer exists.')
    const req = (body || {}) as {question?: string, sources?: string[], marks?: number}
    const scope = req.sources || []
    const allowed = new Set(s.sources.filter(x => x.book === bid).map(x => x.id))
    if (!scope.length || !scope.every(id => allowed.has(id))) {
      err('Sources changed. Refresh and try again.')
    }
    const rows = buildRows(s, scope)
    const q = (req.question || '').trim()

    if (action === 'search') {
      return rankRows(q, rows).map(r => ({text: r.body, heading: r.title, ref: cite(r)})) as T
    }

    let title = q
    let mode = 'Excerpts'
    let parts: Part[] = []

    if (action === 'chat' && q) {
      const pool = answerRows(q, rows)
      let hits = evidence(q, pool)
      if (!hits.length) hits = rankRows(q, rows)
      if (req.marks) {
        const counts: Record<number, number> = {2: 1, 5: 3, 10: 5, 15: 7}
        const limit = counts[req.marks]
        if (!limit) err('Choose 2, 5, 10 or 15 marks.')
        mode = `Exam practice · ${req.marks} marks · Excerpts`
        parts = hits.slice(0, limit).map((r, i) => ({
          ...excerpt(r, q),
          heading: i === 0 ? (req.marks === 2 ? 'Short answer' : 'Core idea') : `Point ${i}`,
        }))
        if (parts.length && parts.length < limit) mode += ' · Limited evidence'
      } else {
        parts = hits.slice(0, 4).map(r => ({...excerpt(r, q), heading: r.title}))
      }
      if (!parts.length) {
        parts = [{text: "I couldn't find an answer in the selected sources. Try a different term or include more sources."}]
      }
    } else if (action === 'summary' || action === 'guide') {
      title = action === 'summary' ? 'Source summary' : 'Study guide'
      mode = action === 'summary' ? 'Page highlights' : 'Reading notes'
      const seen = new Set<string>()
      for (const r of rows) {
        const key = `${r.source}:${r.n}`
        if (action === 'summary' && seen.has(key)) continue
        seen.add(key)
        const p = action === 'guide'
          ? {text: r.body.startsWith(r.title) ? r.body.slice(r.title.length).trim() || r.body : r.body, ref: cite(r)}
          : excerpt(r)
        parts.push({...p, heading: r.title.slice(0, 85)})
      }
    } else if (action === 'map') {
      title = 'Mind map'; mode = 'Semantic topics'
      const bySource = new Map<string, ChunkRow[]>()
      const seen = new Set<string>()
      for (const r of rows) {
        const key = `${r.source}:${r.n}`
        if (seen.has(key)) continue
        seen.add(key)
        const list = bySource.get(r.source) || []
        list.push(r)
        bySource.set(r.source, list)
      }
      let branch = 0
      for (const group of bySource.values()) {
        const topic = (group[0].unit || group[0].name.replace(/\.[^.]+$/, '')).slice(0, 64)
        for (const r of group) {
          parts.push({...excerpt(r), heading: r.title.slice(0, 80), topic, branch})
        }
        branch++
      }
    } else if (action === 'formulas') {
      title = 'Formula sheet'; mode = 'Equations and context'
      for (const r of rows) {
        for (const line of r.body.split('\n')) {
          const inline = [...line.matchAll(/\$\$?([^$]+)\$\$?/g)].map(x => x[1])
          const exprs = inline.length ? inline : (/[=≈≡∝≤≥∑∫√]|\\(?:frac|sum|sqrt|int)\b/.test(line) ? [line] : [])
          for (const expr of exprs) {
            if (!/[\w\\]/.test(expr) || expr.trim().length < 3) continue
            parts.push({text: expr.trim(), formula: true, context: r.title, ref: cite(r)})
          }
        }
      }
      if (!parts.length) err('No readable equations found. Equations inside pictures need manual review.')
    } else if (action === 'cards' || action === 'quiz') {
      title = action === 'cards' ? 'Flashcards' : 'Practice quiz'
      mode = 'Fill in the blank'
      const seen = new Set<string>()
      for (const r of rows) {
        for (const line of usefulLines(r)) {
          if (line.length < 24 || seen.has(line)) continue
          const words = (line.match(/\b[A-Za-z][\w-]{2,}\b/g) || []).filter(w =>
            terms(w).size > 0 && !/^(has|have|not|than|also|each|may|such|through|where|other|these|most|two|layer)$/i.test(w)
          )
          if (words.length) {
            const word = words.sort((a, b) => b.length - a.length)[0]
            parts.push({
              text: line.replace(new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '____'),
              answer: word,
              ref: cite(r),
            })
            seen.add(line)
            break
          }
        }
        if (parts.length >= 20) break
      }
    } else {
      err('Choose a study tool or ask a question.')
    }

    if (!parts.length) err("There isn't enough readable text for this tool. Select another source.")
    const created: StoredEntry = {id: uid(), book: bid, kind: action, title, parts, scope, mode, created: nowSec()}
    s.entries.push(created)
    saveStore(s)
    const {book: _b, ...publicEntry} = created
    return publicEntry as T
  }

  m = path.match(/^\/books\/([^/]+)\/notes$/)
  if (m && method === 'POST') {
    const bid = m[1]
    if (!s.books.some(b => b.id === bid)) err('This item no longer exists.')
    const req = (body || {}) as {title: string, text?: string, entry?: string}
    let created: StoredEntry
    if (req.entry) {
      const old = s.entries.find(e => e.id === req.entry && e.book === bid)
      if (!old) err('This item no longer exists.')
      if (old.kind !== 'note') {
        created = {id: uid(), book: bid, kind: 'note', title: req.title, parts: old.parts, scope: old.scope, mode: 'Saved answer', created: nowSec()}
      } else {
        s.entries = s.entries.filter(e => e.id !== req.entry)
        created = {id: req.entry, book: bid, kind: 'note', title: req.title, parts: [{text: req.text || ''}], scope: [], mode: '', created: nowSec()}
      }
    } else {
      created = {id: uid(), book: bid, kind: 'note', title: req.title, parts: [{text: req.text || ''}], scope: [], mode: '', created: nowSec()}
    }
    s.entries.push(created)
    saveStore(s)
    const {book: _b, ...publicEntry} = created
    return publicEntry as T
  }

  m = path.match(/^\/entries\/([^/]+)$/)
  if (m && method === 'DELETE') {
    s.entries = s.entries.filter(e => e.id !== m![1])
    saveStore(s)
    return undefined as T
  }

  // Revision routes
  m = path.match(/^\/books\/([^/]+)\/revision$/)
  if (m && method === 'GET') {
    const bid = m[1]
    if (!s.books.some(b => b.id === bid)) err('This item no longer exists.')
    return reviewStatus(s, bid, nowSec()) as T
  }

  m = path.match(/^\/books\/([^/]+)\/revision\/plan$/)
  if (m && method === 'PUT') {
    const bid = m[1]
    if (!s.books.some(b => b.id === bid)) err('This item no longer exists.')
    const req = (body || {}) as {goal?: number, exam?: string | null}
    s.plans[bid] = {goal: Math.max(1, Math.min(200, Number(req.goal) || 15)), exam: req.exam || null}
    saveStore(s)
    return reviewStatus(s, bid, nowSec()) as T
  }

  m = path.match(/^\/books\/([^/]+)\/revision\/suggest$/)
  if (m && method === 'POST') {
    const bid = m[1]
    const req = (body || {}) as {sources?: string[], count?: number}
    const existing = new Set(s.cards.filter(c => c.book === bid).map(c => c.front.trim().toLowerCase()))
    const rows = answerRows('', buildRows(s, req.sources || []))
    const drafts: Draft[] = []
    const seen = new Set(existing)
    for (const r of rows) {
      for (const raw of r.body.split(/\n|(?<=[.!?])\s+/)) {
        const line = raw.replace(/^[•◦▪\s–-]+/, '').trim()
        if (line.length < 32 || line.length > 260 || line.split(/\s+/).length < 6 || /[?:]$/.test(line) || line.includes('|') || line.includes('____')) continue
        const words = (line.match(/\b[A-Za-z][\w-]{2,}\b/g) || []).filter(w => terms(w).size > 0)
        if (!words.length) continue
        const word = words.sort((a, b) => b.length - a.length)[0]
        const front = line.replace(new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '____')
        if (seen.has(front.toLowerCase())) continue
        seen.add(front.toLowerCase())
        drafts.push({front, back: word, topic: r.title, source: r.source, n: r.n, field: r.field, quote: r.body})
        break
      }
      if (drafts.length >= (req.count || 6)) break
    }
    return drafts as T
  }

  m = path.match(/^\/books\/([^/]+)\/revision\/cards$/)
  if (m && method === 'POST') {
    const bid = m[1]
    const req = (body || {}) as {cards?: Draft[]}
    const existing = new Set(s.cards.filter(c => c.book === bid).map(c => c.front.trim().toLowerCase()))
    let added = 0
    const t = nowSec()
    for (const c of req.cards || []) {
      const front = c.front.trim()
      const back = c.back.trim()
      if (!front || !back || existing.has(front.toLowerCase())) continue
      existing.add(front.toLowerCase())
      s.cards.push({
        id: uid(), book: bid, front, back, topic: c.topic || '',
        source: c.source || null, n: c.n ?? null, field: c.field || 'text', quote: c.quote || '',
        seen: 0, due: t, interval: 0, ease: 2.3, streak: 0, rating: null, paused: 0, version: 1,
      })
      added++
    }
    saveStore(s)
    return {added} as T
  }

  m = path.match(/^\/books\/([^/]+)\/revision\/cards\/([^/]+)$/)
  if (m && (method === 'PATCH' || method === 'DELETE')) {
    const [, bid, cid] = m
    const card = s.cards.find(c => c.id === cid && c.book === bid)
    if (!card) err('This card was already updated.')
    if (method === 'DELETE') {
      s.cards = s.cards.filter(c => c.id !== cid)
      s.logs = s.logs.filter(l => l.card !== cid)
      saveStore(s)
      return reviewStatus(s, bid, nowSec()) as T
    }
    const req = (body || {}) as {version: number, paused?: boolean, content?: Draft}
    if (card.version !== req.version) err('Card changed in another tab. Reloading.')
    if (req.paused !== undefined) card.paused = req.paused ? 1 : 0
    if (req.content) {
      card.front = req.content.front.trim()
      card.back = req.content.back.trim()
      card.topic = (req.content.topic || '').trim()
    }
    card.version += 1
    saveStore(s)
    return reviewStatus(s, bid, nowSec()) as T
  }

  m = path.match(/^\/books\/([^/]+)\/revision\/cards\/([^/]+)\/rate$/)
  if (m && method === 'POST') {
    const [, bid, cid] = m
    const card = s.cards.find(c => c.id === cid && c.book === bid)
    if (!card) err('This card was already updated.')
    const req = (body || {}) as {grade: Grade, version: number}
    if (card.version !== req.version) err('Card changed in another tab. Reloading.')
    const t = nowSec()
    const plan = s.plans[bid] || {goal: 15, exam: null}
    const prev = JSON.stringify({
      due: card.due, interval: card.interval, ease: card.ease,
      streak: card.streak, rating: card.rating, seen: card.seen,
    })
    Object.assign(card, scheduleCard(card, req.grade, t, plan.exam))
    card.version += 1
    s.logs.push({id: s.nextLogId++, book: bid, card: cid, at: t, prev})
    saveStore(s)
    return reviewStatus(s, bid, t) as T
  }

  m = path.match(/^\/books\/([^/]+)\/revision\/undo\/(\d+)$/)
  if (m && method === 'POST') {
    const [, bid, evId] = m
    const last = [...s.logs].reverse().find(l => l.book === bid)
    if (!last || last.id !== Number(evId)) err('Only the latest rating can be undone.')
    const card = s.cards.find(c => c.id === last.card && c.book === bid)
    if (card) {
      Object.assign(card, JSON.parse(last.prev))
      card.version += 1
    }
    s.logs = s.logs.filter(l => l.id !== last.id)
    saveStore(s)
    return reviewStatus(s, bid, nowSec()) as T
  }

  err('Not found')
}

export function downloadLocalSource(sid: string): void {
  const s = loadStore()
  const src = s.sources.find(x => x.id === sid)
  if (!src) return
  const original = uploadedBlobs.get(sid)
  const blob = original || new Blob(
    [src.pages.map((p, i) => `# ${src.name} — Page ${i + 1}: ${p.title}\n\n${p.text}${p.notes ? `\n\nNotes: ${p.notes}` : ''}`).join('\n\n---\n\n')],
    {type: 'text/plain;charset=utf-8'}
  )
  const filename = original ? src.name : src.name.replace(/\.[^.]+$/, '') + '.txt'
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 5000)
}
