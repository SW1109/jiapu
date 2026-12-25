import Papa from 'papaparse'
import { validate } from './model.mjs'
import { parseBook, extractBookExtras, buildAiPromptFromPages, enrichRowFromBio, itemsOf, int } from './book.mjs'
import { parseGedcom } from './gedcom.mjs'

export const sample =
  '编号,姓名,世代,性别,上代编号,排行,配偶,生平,字号,籍贯\nA1,陈远山,1,男,,,,,,\nA2,陈云,2,女,A1,长女,,,,'
export function tableRows(table) {
  const [keys, ...rows] = table.filter((row) => row.some((x) => String(x ?? '').trim()))
  const column = (key, alias) =>
    keys?.findIndex((k) => [key, alias].includes(String(k).trim().replace(/\s/g, '')))
  if (!keys || column('姓名', 'name') < 0 || column('世代', 'gen') < 0)
    throw Error('请按模板填写表头，至少包含姓名、世代。')
  return rows.map((row, n) => {
    const get = (k, alias) => String(row[column(k, alias)] ?? '').trim()
    const alias = get('字号', 'alias'),
      birthplace = get('籍贯', 'birthplace')
    const birthDate = get('出生日期', 'birthDate'),
      deathDate = get('卒年', 'deathDate'),
      calendar = get('历法', 'calendar'),
      burial = get('墓葬', 'burial')
    const hasVital = birthDate || deathDate || calendar || burial
    return enrichRowFromBio({
      ...(alias || birthplace ? { story: { alias, birthplace, portrait: '', events: [] } } : {}),
      ...(hasVital
        ? {
            vital: {
              ...(birthDate ? { birthDate } : {}),
              ...(deathDate ? { deathDate } : {}),
              ...(calendar ? { calendar } : {}),
              ...(burial ? { burial } : {}),
            },
          }
        : {}),
      id: get('编号', 'id') || 'n' + (n + 1),
      name: get('姓名', 'name'),
      sex: get('性别', 'sex') || '未详',
      gen: int(get('世代', 'gen').replace('第', '')),
      rank: get('排行', 'rank'),
      parent: get('上代编号', 'parent') || get('父亲编号', 'fatherId'),
      partners: get('配偶', 'partner')
        .split(/、|;|；/)
        .filter(Boolean)
        .map((name) => ({ name, kind: '配', bio: '' })),
      bio: get('生平', 'bio') || get('备注', 'notes'),
      review: '',
    })
  })
}
export function textRows(text) {
  const delimiter = text.includes(',') ? ',' : text.includes('\t') ? '\t' : ','
  return tableRows(Papa.parse(text.replace(/^\uFEFF/, ''), { delimiter, skipEmptyLines: 'greedy' }).data)
}
export async function loadPDF(data) {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  lib.GlobalWorkerOptions.workerSrc = worker.default
  return lib.getDocument({
    data,
    cMapUrl: '/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/standard_fonts/',
    wasmUrl: '/wasm/',
    withCredentials: true,
    isEvalSupported: false,
    verbosity: 0,
  })
}
export async function renderPage(doc, n, canvas, scale) {
  const page = await doc.getPage(n),
    viewport = page.getViewport({ scale })
  canvas.width = viewport.width
  canvas.height = viewport.height
  await page.render({ canvas, viewport }).promise
}
export async function extractFromPDF(data, rows = [], status = () => {}) {
  const task = await loadPDF(data)
  try {
    const doc = await task.promise
    const pages = []
    for (let n = 1; n <= doc.numPages; n++) {
      status('正在分析第 ' + n + ' / ' + doc.numPages + ' 页')
      const page = await doc.getPage(n)
      pages.push({ items: itemsOf(page, await page.getTextContent()) })
    }
    return extractBookExtras(pages, rows)
  } finally {
    await task.destroy()
  }
}
export async function extractRawPrefaceForAI(data, rows = [], title = '本谱', status = () => {}) {
  const task = await loadPDF(data)
  try {
    const doc = await task.promise
    const pages = []
    for (let n = 1; n <= doc.numPages; n++) {
      status('正在整理第 ' + n + ' / ' + doc.numPages + ' 页')
      const page = await doc.getPage(n)
      pages.push({ items: itemsOf(page, await page.getTextContent()) })
    }
    return buildAiPromptFromPages(pages, rows, title)
  } finally {
    await task.destroy()
  }
}
function validateImportedTable(title, rows, existingIds) {
  try {
    return { book: validate({ title, rows }), appendOnly: false }
  } catch (standaloneErr) {
    if (existingIds && existingIds.size > 0) {
      try {
        const book = validate({ title, rows }, { externalIds: existingIds })
        const localIds = new Set(rows.map((r) => r.id))
        const externalParents = rows.filter(
          (r) => r.parent && !localIds.has(r.parent) && existingIds.has(r.parent),
        ).length
        return { book, appendOnly: true, externalParents }
      } catch (appendErr) {
        if (appendErr.message.includes('重复')) throw appendErr
        throw standaloneErr
      }
    }
    throw standaloneErr
  }
}
export async function readFile(file, title, status, existingIds) {
  if (file.size > 40 * 1024 * 1024) throw Error('请选择 40 MB 以内的文件')
  const ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'json') return { book: validate(JSON.parse(await file.text())) }
  if (ext === 'ged') {
    const parsed = parseGedcom(await file.text(), title)
    return { book: validate(parsed.book), warnings: parsed.warnings }
  }
  if (ext === 'xlsx') {
    const { readSheet } = await import('read-excel-file/browser')
    return validateImportedTable(title, tableRows(await readSheet(file)), existingIds)
  }
  if (ext === 'csv' || ext === 'txt') return validateImportedTable(title, textRows(await file.text()), existingIds)
  if (ext !== 'pdf') throw Error('请选择 PDF、Excel、CSV、TXT、GEDCOM（.ged）或 JSON 文件')
  const task = await loadPDF(await file.arrayBuffer())
  let worker
  try {
    const doc = await task.promise,
      pages = [],
      text = []
    for (let n = 1; n <= doc.numPages; n++) {
      status('正在读取第 ' + n + ' / ' + doc.numPages + ' 页')
      const page = await doc.getPage(n)
      const items = itemsOf(page, await page.getTextContent())
      pages.push({ items })
      const lines = []
      for (const [s, x, y] of items) {
        let line = lines.find((l) => Math.abs(l.y - y) < 2)
        if (!line) {
          line = { y, fields: [] }
          lines.push(line)
        }
        line.fields.push({ x, s })
      }
      text.push(
        lines
          .sort((a, b) => a.y - b.y)
          .map((l) =>
            l.fields
              .sort((a, b) => a.x - b.x)
              .map((b) => b.s.trim())
              .join('\t'),
          )
          .join('\n'),
      )
    }
    const result = parseBook(pages)
    if (result.rows.length)
      return {
        book: validate({
          title: result.title,
          rows: result.rows,
          sourcePages: doc.numPages,
          ...(result.intro ? { intro: result.intro } : {}),
          ...(result.atlas ? { atlas: result.atlas } : {}),
        }),
        pdf: file,
      }
    if (pages.some((p) => !p.items.length)) {
      status('正在加载本地中文识别模型')
      const { createWorker } = await import('tesseract.js')
      worker = await createWorker('chi_sim', 1, {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr/tesseract-core-lstm.wasm.js',
        langPath: location.origin + '/ocr',
        workerBlobURL: false,
      })
      for (let i = 0; i < pages.length; i++)
        if (!pages[i].items.length) {
          status('正在识别扫描页 ' + (i + 1) + ' / ' + pages.length)
          const canvas = document.createElement('canvas')
          const page = await doc.getPage(i + 1)
          await renderPage(doc, i + 1, canvas, Math.min(2.5, 2100 / page.getViewport({ scale: 1 }).width))
          text[i] = (await worker.recognize(canvas)).data.text
        }
    }
    const extracted = text.join('\n').replace(/，/g, ',')
    if (worker) return { text: extracted, pdf: file, sourcePages: doc.numPages, ocr: true }
    try {
      return { book: validate({ title, rows: textRows(extracted), sourcePages: doc.numPages }), pdf: file }
    } catch {
      return { text: extracted, pdf: file, sourcePages: doc.numPages }
    }
  } finally {
    await worker?.terminate()
    await task.destroy()
  }
}
export function base64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result.split(',')[1])
    r.onerror = () => reject(Error('读取原谱失败'))
    r.readAsDataURL(file)
  })
}

export function exportList(rows) {
  return (
    '\ufeff' +
    Papa.unparse(
      [
        [
          '编号',
          '姓名',
          '世代',
          '性别',
          '上代编号',
          '排行',
          '配偶',
          '生平',
          '原页',
          '谱页',
          '待核对说明',
          '字号',
          '籍贯',
          '出生日期',
          '卒年',
          '历法',
          '墓葬',
        ],
        ...rows.map((p) => [
          p.id,
          p.name,
          p.gen,
          p.sex,
          p.parent,
          p.rank,
          p.partners.map((a) => a.name).join('、'),
          p.bio,
          p.page,
          p.folio,
          p.review,
          p.story?.alias,
          p.story?.birthplace,
          p.vital?.birthDate,
          p.vital?.deathDate,
          p.vital?.calendar,
          p.vital?.burial,
        ]),
      ],
      { escapeFormulae: true },
    )
  )
}
