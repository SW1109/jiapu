import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync, writeFileSync, existsSync, createReadStream, statSync } from 'node:fs'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash, timingSafeEqual } from 'node:crypto'
import { validate } from './src/model.mjs'
import { parseBook, itemsOf } from './src/book.mjs'

const here = fileURLToPath(new URL('.', import.meta.url)),
  root = resolve(here, 'dist'),
  dir = resolve(here, process.env.DATA_DIR || 'data')
const forceReadOnly = process.env.READ_ONLY === '1'
const host = process.env.HOST_IP || '127.0.0.1',
  port = Number(process.env.PORT || 4177),
  password = process.env.BOOK_PASSWORD,
  adminPassword = process.env.ADMIN_PASSWORD
const dual = process.env.JIAPU_DUAL_AUTH === '1'
if (dual && (!password || password.length < 12 || !adminPassword || adminPassword.length < 12 || password === adminPassword))
  throw Error('请设置两个不同的访问密码，每个至少 12 位')
if (host !== '127.0.0.1' && (!password || password.length < 12))
  throw Error('开放网络访问前请设置至少 12 位的 BOOK_PASSWORD')
mkdirSync(dir, { recursive: true })
const db = new DatabaseSync(resolve(dir, 'family.sqlite'), { readOnly: forceReadOnly })
if (!forceReadOnly)
  db.exec('CREATE TABLE IF NOT EXISTS editions(rev INTEGER PRIMARY KEY, time INTEGER, body TEXT)')
const latest = () => db.prepare('SELECT * FROM editions ORDER BY rev DESC LIMIT 1').get()
const store = (book, rev, pdf) => {
  validate(book)
  if (!pdf && book.source && !existsSync(resolve(dir, book.source + '.pdf')))
    throw Error('缺少原谱 PDF，请先将对应的 PDF 备份放入 data 目录')
  if (pdf) {
    if (pdf.length > 40 * 1024 * 1024 || !pdf.subarray(0, 5).equals(Buffer.from('%PDF-')))
      throw Error('原谱仅支持 40 MB 以内 PDF')
    book.source = createHash('sha256').update(pdf).digest('hex')
    if (!existsSync(resolve(dir, book.source + '.pdf')))
      writeFileSync(resolve(dir, book.source + '.pdf'), pdf)
  }
  if (Buffer.byteLength(JSON.stringify(book)) > 40 * 1024 * 1024)
    throw Error('族谱超过 40 MB，无法完整备份，请减少照片或文字。')
  db.exec('BEGIN IMMEDIATE')
  try {
    if ((latest()?.rev || 0) !== rev) throw Error('族谱已有新版本，请刷新后再修改')
    db.prepare('INSERT INTO editions(time,body) VALUES(?,?)').run(Date.now(), JSON.stringify(book))
    db.exec('DELETE FROM editions WHERE rev <= (SELECT max(rev) FROM editions)-30;COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
if (process.argv[2] === '--import') {
  if (latest()) throw Error('此库已有记录，请在网页中预览后导入')
  const pdf = readFileSync(process.argv[3])
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0, useSystemFonts: true }).promise
  const pages = []
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n)
    pages.push({ items: itemsOf(p, await p.getTextContent()) })
  }
  const { rows, title } = parseBook(pages)
  if (!rows.length) throw Error('未找到可识别世系表，请从网页导入')
  store({ rows, title, sourcePages: doc.numPages }, 0, pdf)
  console.log({
    title,
    records: rows.length,
    partners: rows.reduce((s, p) => s + p.partners.length, 0),
    review: rows.filter((r) => r.review).length,
    links: rows.filter((r) => r.parent).length,
  })
  await doc.cleanup()
  db.close()
} else {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
    '.pdf': 'application/pdf',
    '.woff2': 'font/woff2',
  }
  const hash = (x) => createHash('sha256').update(x).digest()
  const login = (name, secret) => hash('Basic ' + Buffer.from(name + ':' + secret).toString('base64'))
  const family = password && login('family', password)
  const admin = dual && !forceReadOnly && login('admin', adminPassword)
  createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    )
    res.setHeader('Cache-Control', 'no-store')
    const send = (obj, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(obj))
    }
    try {
      const url = new URL(req.url, 'http://localhost')
      if (!password && !['localhost', '127.0.0.1'].includes(req.headers.host?.split(':')[0]))
        return send('无权访问', 403)
      const credentials = hash(req.headers.authorization || '')
      const isAdmin = admin && timingSafeEqual(credentials, admin)
      const readOnly = forceReadOnly || (dual && !isAdmin)
      if (password && !isAdmin && !timingSafeEqual(credentials, family)) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Family", charset="UTF-8"')
        return send('请登录', 401)
      }
      if (
        readOnly &&
        (req.method !== 'GET' || url.pathname === '/api/history' || url.searchParams.has('rev'))
      )
        return send('只读访问', 403)
      if (req.method === 'POST') {
        if (
          url.pathname !== '/api/book' ||
          req.headers['content-type'] !== 'application/json' ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
        )
          return send('请求无效', 403)
        let size = 0,
          parts = []
        for await (const part of req) {
          size += part.length
          if (size > 68 * 1024 * 1024) return send('文件过大', 413)
          parts.push(part)
        }
        const { book, rev, pdf } = JSON.parse(Buffer.concat(parts))
        store(book, rev, pdf ? Buffer.from(pdf, 'base64') : null)
      } else if (req.method !== 'GET') return send('', 405)
      if (url.pathname === '/api/book') {
        const rec = url.searchParams.has('rev')
          ? db.prepare('SELECT * FROM editions WHERE rev=?').get(Number(url.searchParams.get('rev')))
          : latest()
        if (!rec && url.searchParams.has('rev')) return send('历史版本已失效', 404)
        const book = rec ? JSON.parse(rec.body) : { title: '我的族谱', rows: [] }
        if (readOnly) {
          for (const p of book.rows) if (p.story && p.story.sharePortrait !== true) p.story.portrait = ''
        }
        return send({
          readOnly,
          book,
          rev: rec?.rev || 0,
          time: rec?.time,
        })
      }
      if (url.pathname === '/api/history')
        return send(db.prepare('SELECT rev,time FROM editions ORDER BY rev DESC').all())
      const src = /^\/api\/source\/([a-f0-9]{64})$/.exec(url.pathname)
      if (src && readOnly && JSON.parse(latest()?.body || '{}').source !== src[1])
        return send('只读访问', 403)
      const file = src
        ? resolve(dir, src[1] + '.pdf')
        : resolve(root, url.pathname === '/' ? 'index.html' : '.' + decodeURIComponent(url.pathname))
      if ((!src && !file.startsWith(root + sep)) || !existsSync(file) || !statSync(file).isFile())
        return send('文件不存在', 404)
      res.writeHead(200, {
        'Content-Type': mime[extname(file)] || 'application/octet-stream',
        'Content-Length': statSync(file).size,
      })
      createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res)
    } catch (e) {
      send(e.message, e.message.includes('新版本') ? 409 : 400)
    }
  }).listen(port, host, function () {
    console.log('族谱服务 http://' + host + ':' + this.address().port)
  })
}
