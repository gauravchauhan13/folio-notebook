import type {Page} from './data'

const td = new TextDecoder('utf-8', {fatal: false})

async function inflate(bytes: Uint8Array, format: 'deflate-raw' | 'deflate'): Promise<Uint8Array> {
  const ds = new DecompressionStream(format)
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const stream = new Blob([copy]).stream().pipeThrough(ds)
  const buf = await new Response(stream).arrayBuffer()
  return new Uint8Array(buf)
}

async function unzipTextEntries(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {eocd = i; break}
  }
  if (eocd < 0) throw new Error('Could not read PPTX archive.')
  const total = view.getUint16(eocd + 10, true)
  let off = view.getUint32(eocd + 16, true)
  const out = new Map<string, string>()
  for (let n = 0; n < total && off + 46 <= bytes.length; n++) {
    if (view.getUint32(off, true) !== 0x02014b50) break
    const method = view.getUint16(off + 10, true)
    const compSize = view.getUint32(off + 20, true)
    const nameLen = view.getUint16(off + 28, true)
    const extraLen = view.getUint16(off + 30, true)
    const commentLen = view.getUint16(off + 32, true)
    const localOff = view.getUint32(off + 42, true)
    const name = td.decode(bytes.subarray(off + 46, off + 46 + nameLen))
    off += 46 + nameLen + extraLen + commentLen
    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue
    if (view.getUint32(localOff, true) !== 0x04034b50) continue
    const lName = view.getUint16(localOff + 26, true)
    const lExtra = view.getUint16(localOff + 28, true)
    const dataStart = localOff + 30 + lName + lExtra
    const slice = bytes.subarray(dataStart, dataStart + compSize)
    try {
      const raw = method === 0 ? slice : method === 8 ? await inflate(slice, 'deflate-raw') : null
      if (raw) out.set(name, td.decode(raw))
    } catch { /* skip unreadable XML entry */ }
  }
  return out
}

function xmlParagraphs(xml: string): string[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const paras: string[] = []
  const pNodes = Array.from(doc.getElementsByTagName('*')).filter(el => el.localName === 'p')
  for (const p of pNodes) {
    const runs = Array.from(p.getElementsByTagName('*'))
      .filter(el => el.localName === 't')
      .map(el => el.textContent || '')
      .join('')
      .trim()
    if (runs) paras.push(runs)
  }
  return paras
}

export function makeSlideBoxes(title: string, body: string, pageLabel: string, bg = '#FFFFFF'): Page['boxes'] {
  const boxes: Page['boxes'] = []
  if (pageLabel) boxes.push({x: 6.7, y: 7.5, w: 85.5, h: 9, text: pageLabel, size: 1.55, bold: true, color: '#6852D9'})
  boxes.push({x: 6.7, y: 17, w: 85.5, h: 14, text: title, size: 2.9, bold: true, color: '#212136'})
  if (body) boxes.push({x: 6.7, y: 34, w: 85.5, h: 56, text: body, size: 1.85, bold: false, color: '#404055'})
  void bg
  return boxes
}

async function parsePptx(buffer: ArrayBuffer): Promise<{pages: Page[], preview: 'pptx'}> {
  const files = await unzipTextEntries(buffer)
  const slides = [...files.keys()]
    .map(k => ({key: k, m: k.match(/^ppt\/slides\/slide(\d+)\.xml$/)})).filter(x => x.m)
    .sort((a, b) => Number(a.m![1]) - Number(b.m![1]))
  if (!slides.length) throw new Error('No slides found in this presentation.')
  const pages: Page[] = []
  for (const {key, m} of slides) {
    const num = m![1]
    const paras = xmlParagraphs(files.get(key) || '')
    const title = (paras[0] || `Slide ${num}`).slice(0, 120)
    const body = paras.slice(1).join('\n') || (paras[0] && paras.length === 1 ? '' : '')
    const text = [title, body].filter(Boolean).join('\n').trim()
    let notes = ''
    const rels = files.get(`ppt/slides/_rels/slide${num}.xml.rels`)
    if (rels) {
      const target = rels.match(/Target="([^"]*notesSlide\d+\.xml)"/)?.[1]
      if (target) {
        const norm = target.replace(/^(\.\.\/)+/, 'ppt/').replace(/^ppt\/ppt\//, 'ppt/')
        const nXml = files.get(norm) || files.get(`ppt/notesSlides/notesSlide${num}.xml`)
        if (nXml) notes = xmlParagraphs(nXml).filter(l => !/^\d+$/.test(l)).join('\n')
      }
    }
    pages.push({
      title,
      text: text || '',
      notes,
      boxes: makeSlideBoxes(title, body || text, `SLIDE ${num.padStart(2, '0')}`),
      ratio: 16 / 9,
      background: '#FFFFFF',
    })
  }
  return {pages, preview: 'pptx'}
}

function decodePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
}

function extractPdfStrings(content: string): string[] {
  const blocks: string[] = []
  const btRegex = /BT\b([\s\S]*?)\bET/g
  let bm: RegExpExecArray | null
  while ((bm = btRegex.exec(content)) !== null) {
    const seg = bm[1]
    const parts: string[] = []
    const opRegex = /\(((?:\\.|[^\\()])*)\)\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ/g
    let om: RegExpExecArray | null
    while ((om = opRegex.exec(seg)) !== null) {
      if (om[1] !== undefined) {
        parts.push(decodePdfLiteral(om[1]))
      } else if (om[2] !== undefined) {
        const inner = om[2].matchAll(/\(((?:\\.|[^\\()])*)\)/g)
        let line = ''
        for (const piece of inner) line += decodePdfLiteral(piece[1])
        if (line.trim()) parts.push(line)
      }
    }
    const joined = parts.join(' ').replace(/\s+/g, ' ').trim()
    if (joined) blocks.push(joined)
  }
  return blocks
}

async function parsePdf(buffer: ArrayBuffer): Promise<{pages: Page[], preview: 'pdf'}> {
  const rawBytes = new Uint8Array(buffer)
  const latin1 = new TextDecoder('latin1').decode(rawBytes)
  const pageCountMatches = latin1.match(/\/Type\s*\/Page\b(?!s)/g)?.length || 0
  const streamChunks: string[] = []
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n/g
  let sm: RegExpExecArray | null
  while ((sm = streamRegex.exec(latin1)) !== null) {
    const dict = sm[1]
    const start = sm.index + sm[0].length
    const endIdx = latin1.indexOf('endstream', start)
    if (endIdx < 0) continue
    let end = endIdx
    while (end > start && (rawBytes[end - 1] === 10 || rawBytes[end - 1] === 13)) end--
    const slice = rawBytes.subarray(start, end)
    let text = ''
    if (/\/FlateDecode\b/.test(dict)) {
      try {
        const out = await inflate(slice, 'deflate')
        text = td.decode(out)
      } catch {
        try {
          const out = await inflate(slice, 'deflate-raw')
          text = td.decode(out)
        } catch { continue }
      }
    } else {
      text = td.decode(slice)
    }
    if (text.includes('BT') && (text.includes('Tj') || text.includes('TJ'))) {
      const extracted = extractPdfStrings(text)
      if (extracted.length) streamChunks.push(extracted.join('\n'))
    }
  }
  const pageCount = Math.max(pageCountMatches, streamChunks.length, 1)
  const pages: Page[] = []
  if (streamChunks.length) {
    const count = Math.max(streamChunks.length, pageCountMatches || streamChunks.length)
    for (let i = 0; i < count; i++) {
      const chunk = streamChunks[i] || ''
      const lines = chunk.split('\n').map(s => s.trim()).filter(Boolean)
      const title = (lines[0] || `Page ${i + 1}`).slice(0, 120)
      const body = lines.slice(1).join('\n')
      pages.push({
        title,
        text: [title, body].filter(Boolean).join('\n'),
        notes: '',
        boxes: makeSlideBoxes(title, body || (chunk ? '' : 'Scanned or image-based PDF page.'), `PAGE ${String(i + 1).padStart(2, '0')}`),
        ratio: 1.25,
        background: '#FFFFFF',
      })
    }
  } else {
    for (let i = 0; i < pageCount; i++) {
      pages.push({
        title: `Page ${i + 1}`,
        text: '',
        notes: '',
        boxes: makeSlideBoxes(`Page ${i + 1}`, 'No extractable text found in this PDF page (scanned or compressed font encoding). Run Folio locally for OCR/full pypdfium2 rendering.', `PAGE ${String(i + 1).padStart(2, '0')}`),
        ratio: 1.25,
        background: '#FFFFFF',
      })
    }
  }
  return {pages: pages.slice(0, 300), preview: 'pdf'}
}

function parsePlainText(name: string, raw: string): {pages: Page[], preview: 'pptx'} {
  const clean = raw.replace(/\r\n/g, '\n').trim()
  if (!clean) throw new Error('This file is empty.')
  const sections = clean.split(/\n(?=#+\s)|\n{3,}/).map(s => s.trim()).filter(Boolean)
  const chunks = sections.length > 1 ? sections : (clean.match(/[\s\S]{1,1400}(?:\n|$)/g) || [clean])
  const pages: Page[] = chunks.slice(0, 300).map((chunk, i) => {
    const lines = chunk.split('\n').map(l => l.trim()).filter(Boolean)
    const title = (lines[0]?.replace(/^#+\s*/, '') || `${name} · Section ${i + 1}`).slice(0, 120)
    const body = lines.slice(1).join('\n')
    return {
      title,
      text: [title, body].filter(Boolean).join('\n'),
      notes: '',
      boxes: makeSlideBoxes(title, body || title, `SECTION ${String(i + 1).padStart(2, '0')}`),
      ratio: 16 / 9,
      background: '#FFFFFF',
    }
  })
  return {pages, preview: 'pptx'}
}

export async function parseBrowserFile(file: File): Promise<{pages: Page[], preview: 'pdf' | 'pptx' | 'outline'}> {
  if (!file.size || file.size > 50 * 1024 * 1024) {
    throw new Error('Choose a nonempty file up to 50 MB.')
  }
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.pptx')) return parsePptx(await file.arrayBuffer())
  if (lower.endsWith('.pdf')) return parsePdf(await file.arrayBuffer())
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return parsePlainText(file.name, await file.text())
  if (lower.endsWith('.ppt')) {
    throw new Error('Legacy binary .ppt files require the local Python backend (LibreOffice). Save as .pptx or .pdf to import in the browser.')
  }
  throw new Error('Choose a PPTX, PDF, TXT or MD file.')
}
