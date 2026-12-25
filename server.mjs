import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
  existsSync,
  createReadStream,
  statSync,
} from 'node:fs'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash, timingSafeEqual } from 'node:crypto'
import { validate } from './src/model.mjs'
import { parseBook, itemsOf } from './src/book.mjs'
import { sanitizeBookForReadOnly } from './src/privacy.mjs'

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
if (!forceReadOnly) {
  db.exec('CREATE TABLE IF NOT EXISTS editions(rev INTEGER PRIMARY KEY, time INTEGER, body TEXT)')
  db.exec(`CREATE TABLE IF NOT EXISTS suggestions(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    time INTEGER NOT NULL,
    person_id TEXT NOT NULL DEFAULT '',
    person_name TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL,
    contact TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    resolution TEXT NOT NULL DEFAULT '',
    resolved_at INTEGER
  )`)
}
const suggestionKinds = new Set(['correction', 'addition', 'relation', 'other'])
const rateBuckets = new Map()
const maxTrackEntries = 10000
const clientIp = (req) => {
  const addr = req.socket.remoteAddress || 'local'
  if (
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr) &&
    typeof req.headers['x-real-ip'] === 'string' &&
    req.headers['x-real-ip'].trim()
  )
    return req.headers['x-real-ip'].trim().slice(0, 64)
  return addr
}
const pruneMap = (map, isExpired) => {
  for (const [k, v] of map) if (isExpired(v)) map.delete(k)
  while (map.size > maxTrackEntries) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}
const allowSuggestion = (ip) => {
  const now = Date.now()
  const key = ip || 'local'
  if (rateBuckets.size > maxTrackEntries) pruneMap(rateBuckets, (list) => !list.some((t) => now - t < 60000))
  const recent = (rateBuckets.get(key) || []).filter((t) => now - t < 60000)
  if (recent.length >= 15) return false
  recent.push(now)
  rateBuckets.set(key, recent)
  return true
}
setInterval(() => {
  const now = Date.now()
  pruneMap(rateBuckets, (list) => !list.some((t) => now - t < 60000))
}, 5 * 60 * 1000).unref()
let readOnlyBookCache = null
const mapSuggestion = (r) => ({
  id: r.id,
  time: r.time,
  personId: r.person_id,
  personName: r.person_name,
  kind: r.kind,
  contact: r.contact,
  content: r.content,
  status: r.status,
  resolution: r.resolution,
  resolvedAt: r.resolved_at,
})
const readJsonBody = async (req, limit) => {
  let size = 0
  const parts = []
  for await (const part of req) {
    size += part.length
    if (size > limit) {
      const err = Error('文件过大')
      err.status = 413
      throw err
    }
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts))
}
const latest = () => db.prepare('SELECT * FROM editions ORDER BY rev DESC LIMIT 1').get()
const pruneOrphanPdfs = () => {
  if (forceReadOnly || !existsSync(dir)) return
  const referenced = new Set()
  for (const row of db.prepare('SELECT body FROM editions').iterate()) {
    try {
      const src = JSON.parse(row.body)?.source
      if (typeof src === 'string' && /^[a-f0-9]{64}$/.test(src)) referenced.add(src + '.pdf')
    } catch {
      // 忽略损坏快照解析异常
    }
  }
  for (const name of readdirSync(dir)) {
    if (/^[a-f0-9]{64}\.pdf$/.test(name) && !referenced.has(name)) {
      try {
        unlinkSync(resolve(dir, name))
      } catch {
        // 忽略并发占用删除异常
      }
    }
  }
}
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
  readOnlyBookCache = null
  pruneOrphanPdfs()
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
  const { rows, title, intro, atlas } = parseBook(pages)
  if (!rows.length) throw Error('未找到可识别世系表，请从网页导入')
  store(
    {
      rows,
      title,
      sourcePages: doc.numPages,
      ...(intro ? { intro } : {}),
      ...(atlas ? { atlas } : {}),
    },
    0,
    pdf,
  )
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
  const { VIEWER_NAME, VIEWER_PASSWORD } = process.env
  if (dual && (VIEWER_NAME || VIEWER_PASSWORD) &&
      (!VIEWER_NAME || !VIEWER_PASSWORD || VIEWER_NAME.includes(':') || ['admin', 'family'].includes(VIEWER_NAME)))
    throw Error('请设置独立的只读账号和密码')
  const viewer = dual && VIEWER_NAME && login(VIEWER_NAME, VIEWER_PASSWORD)
  const failures = new Map()
  const windowMs = 10 * 60 * 1000
  const basicUsername = (authHeader) => {
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Basic ')) return '_invalid'
    try {
      const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8')
      const idx = decoded.indexOf(':')
      const name = idx >= 0 ? decoded.slice(0, idx) : decoded
      return name ? name.slice(0, 80) : '_invalid'
    } catch {
      return '_invalid'
    }
  }
  const recordFailure = (key, now) => {
    if (failures.size > maxTrackEntries) pruneMap(failures, (entry) => entry.until <= now)
    let entry = failures.get(key)
    if (!entry || entry.until <= now) entry = { count: 0, until: now + windowMs }
    entry.count++
    failures.set(key, entry)
  }
  if (password)
    setInterval(() => {
      const now = Date.now()
      pruneMap(failures, (entry) => entry.until <= now)
    }, windowMs).unref()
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
      const isViewer = viewer && timingSafeEqual(credentials, viewer)
      const canSuggest = !forceReadOnly && !isViewer
      const needsLogin = password && !isAdmin && !timingSafeEqual(credentials, family)
      if (password && req.headers.authorization) {
        // 先校验锁定状态再放行认证，避免正确密码绕过防爆破冷却；仅信任本机反向代理传入的客户端地址。
        const ip = clientIp(req)
        const userKey = ip + ':u:' + basicUsername(req.headers.authorization)
        const ipKey = ip + ':*'
        const now = Date.now()
        const userEntry = failures.get(userKey)
        const ipEntry = failures.get(ipKey)
        const userLocked = userEntry?.until > now && userEntry.count >= 5
        const ipLocked = ipEntry?.until > now && ipEntry.count >= 20
        if (userLocked || ipLocked) {
          const until = Math.max(userLocked ? userEntry.until : 0, ipLocked ? ipEntry.until : 0)
          res.setHeader('Retry-After', Math.ceil((until - now) / 1000))
          return send('登录失败次数过多，请稍后再试', 429)
        }
        if (!needsLogin || isViewer) failures.delete(userKey)
        else {
          recordFailure(userKey, now)
          recordFailure(ipKey, now)
        }
      }
      if (needsLogin && !isViewer) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Family", charset="UTF-8"')
        return send('请登录', 401)
      }
      if (['POST', 'PATCH', 'DELETE'].includes(req.method)) {
        if (req.headers.origin) {
          let originHost = ''
          try {
            originHost = new URL(req.headers.origin).host
          } catch {
            return send('请求无效', 403)
          }
          if (originHost !== req.headers.host) return send('请求无效', 403)
        }
        const fetchSite = req.headers['sec-fetch-site']
        if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) return send('请求无效', 403)
      }
      const suggestItem = /^\/api\/suggestions\/(\d+)$/.exec(url.pathname)
      if (url.pathname === '/api/suggestions' && req.method === 'POST') {
        if (!canSuggest) return send('只读访问', 403)
        if (req.headers['content-type'] !== 'application/json') return send('请求无效', 403)
        if (!allowSuggestion(clientIp(req))) return send('提交过于频繁，请稍后再试', 429)
        const pendingCount = db.prepare("SELECT COUNT(*) AS n FROM suggestions WHERE status='pending'").get().n
        if (pendingCount >= 500) return send('待处理建议已满，请联系管理员处理后再提交', 429)
        const payload = await readJsonBody(req, 16 * 1024)
        const kind = typeof payload?.kind === 'string' && suggestionKinds.has(payload.kind) ? payload.kind : ''
        const content = typeof payload?.content === 'string' ? payload.content.trim() : ''
        const contact = typeof payload?.contact === 'string' ? payload.contact.trim() : ''
        const personId = typeof payload?.personId === 'string' ? payload.personId.trim() : ''
        const personName = typeof payload?.personName === 'string' ? payload.personName.trim() : ''
        if (!kind) return send('请选择建议类型', 400)
        if (content.length < 2 || content.length > 1000) return send('建议内容请填写 2 至 1000 字', 400)
        if (contact.length > 40 || personId.length > 80 || personName.length > 40)
          return send('联系人或关联族人信息过长', 400)
        const now = Date.now()
        const result = db
          .prepare(
            'INSERT INTO suggestions(time,person_id,person_name,kind,contact,content,status) VALUES(?,?,?,?,?,?,?)',
          )
          .run(now, personId, personName, kind, contact, content, 'pending')
        return send({ id: Number(result.lastInsertRowid), time: now, status: 'pending' }, 201)
      }
      if (url.pathname === '/api/suggestions' && req.method === 'GET') {
        if (readOnly) return send('只读访问', 403)
        return send(db.prepare('SELECT * FROM suggestions ORDER BY id DESC').all().map(mapSuggestion))
      }
      if (suggestItem && req.method === 'PATCH') {
        if (readOnly) return send('只读访问', 403)
        if (req.headers['content-type'] !== 'application/json') return send('请求无效', 403)
        const id = Number(suggestItem[1])
        const existing = db.prepare('SELECT * FROM suggestions WHERE id=?').get(id)
        if (!existing) return send('建议不存在', 404)
        const payload = await readJsonBody(req, 8 * 1024)
        const status = payload?.status
        const resolution = typeof payload?.resolution === 'string' ? payload.resolution.trim() : ''
        if (!['approved', 'rejected'].includes(status)) return send('审核状态无效', 400)
        if (resolution.length > 300) return send('处理说明最多 300 字', 400)
        const resolvedAt = Date.now()
        db.prepare('UPDATE suggestions SET status=?, resolution=?, resolved_at=? WHERE id=?').run(
          status,
          resolution,
          resolvedAt,
          id,
        )
        return send(mapSuggestion(db.prepare('SELECT * FROM suggestions WHERE id=?').get(id)))
      }
      if (suggestItem && req.method === 'DELETE') {
        if (readOnly) return send('只读访问', 403)
        const id = Number(suggestItem[1])
        const result = db.prepare('DELETE FROM suggestions WHERE id=?').run(id)
        if (!result.changes) return send('建议不存在', 404)
        return send({ ok: true })
      }
      const historyItem = /^\/api\/history\/(\d+)$/.exec(url.pathname)
      if ((url.pathname === '/api/history' || historyItem) && req.method === 'DELETE') {
        if (readOnly) return send('只读访问', 403)
        const curRev = latest()?.rev || 0
        if (historyItem) {
          const targetRev = Number(historyItem[1])
          if (targetRev === curRev) return send('不能删除当前正在使用的版本', 400)
          const res = db.prepare('DELETE FROM editions WHERE rev=?').run(targetRev)
          if (!res.changes) return send('该历史版本不存在', 404)
          readOnlyBookCache = null
          db.exec('VACUUM')
          pruneOrphanPdfs()
        } else if (curRev > 0) {
          const res = db.prepare('DELETE FROM editions WHERE rev < ?').run(curRev)
          if (res.changes > 0) {
            readOnlyBookCache = null
            db.exec('VACUUM')
            pruneOrphanPdfs()
          }
        }
        return send(db.prepare('SELECT rev,time FROM editions ORDER BY rev DESC').all())
      }
      if (
        readOnly &&
        (req.method !== 'GET' || url.pathname === '/api/history' || url.searchParams.has('rev'))
      )
        return send('只读访问', 403)
      if (req.method === 'POST') {
        if (url.pathname !== '/api/book' || req.headers['content-type'] !== 'application/json')
          return send('请求无效', 403)
        const { book, rev, pdf } = await readJsonBody(req, 68 * 1024 * 1024)
        store(book, rev, pdf ? Buffer.from(pdf, 'base64') : null)
      } else if (req.method !== 'GET') return send('', 405)
      if (url.pathname === '/api/book') {
        const rec = url.searchParams.has('rev')
          ? db.prepare('SELECT * FROM editions WHERE rev=?').get(Number(url.searchParams.get('rev')))
          : latest()
        if (!rec && url.searchParams.has('rev')) return send('历史版本已失效', 404)
        const curRev = rec?.rev || 0
        let book
        if (readOnly) {
          if (readOnlyBookCache?.rev === curRev) {
            book = readOnlyBookCache.book
          } else {
            book = sanitizeBookForReadOnly(rec ? JSON.parse(rec.body) : { title: '我的族谱', rows: [] })
            readOnlyBookCache = { rev: curRev, book }
          }
        } else {
          book = rec ? JSON.parse(rec.body) : { title: '我的族谱', rows: [] }
        }
        return send({
          readOnly,
          canSuggest,
          book,
          rev: curRev,
          time: rec?.time,
        })
      }
      if (url.pathname === '/api/history')
        return send(db.prepare('SELECT rev,time FROM editions ORDER BY rev DESC').all())
      const src = /^\/api\/source\/([a-f0-9]{64})$/.exec(url.pathname)
      const currentBook = readOnly && src ? JSON.parse(latest()?.body || '{}') : null
      if (src && readOnly && (currentBook.source !== src[1] || currentBook.privacy?.hideSourcePdf))
        return send('只读访问', 403)
      let decodedPath
      try {
        decodedPath = decodeURIComponent(url.pathname)
      } catch {
        return send('请求路径无效', 400)
      }
      const file = src
        ? resolve(dir, src[1] + '.pdf')
        : resolve(root, url.pathname === '/' ? 'index.html' : '.' + decodedPath)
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
      send(e.message, e.status || (e.message.includes('新版本') ? 409 : 400))
    }
  }).listen(port, host, function () {
    console.log('族谱服务 http://' + host + ':' + this.address().port)
  })
}
