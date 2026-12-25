import { DatabaseSync, backup } from 'node:sqlite'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  chmodSync,
  readFileSync,
  realpathSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validate } from '../src/model.mjs'

function digest(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

// Verify history as well as the current book. Only copy referenced PDFs.
export function inspect(dir, pdfDir = dir, output) {
  const file = join(dir, 'family.sqlite')
  const db = new DatabaseSync(file, { readOnly: true })
  const sources = new Set()
  let editions = 0,
    rev = 0,
    records = 0
  try {
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw Error('SQLite 完整性检查未通过')
    for (const row of db.prepare('SELECT rev,body FROM editions ORDER BY rev').iterate()) {
      const book = JSON.parse(row.body)
      if (book.source) {
        if (!/^[a-f0-9]{64}$/.test(book.source)) throw Error('原谱文件标识无效')
        sources.add(book.source)
      }
      editions++
      rev = row.rev
      records = book.rows.length
    }
    if (!editions) throw Error('数据库没有族谱记录')
    validate(JSON.parse(db.prepare('SELECT body FROM editions ORDER BY rev DESC LIMIT 1').get().body))
  } finally {
    db.close()
  }
  for (const id of sources) {
    const name = id + '.pdf'
    const src = join(pdfDir, name)
    if (!existsSync(src) || digest(src) !== id) throw Error('原谱缺失或校验失败 ' + name)
    if (output) {
      const dest = join(output, name)
      copyFileSync(src, dest)
      chmodSync(dest, 0o600)
      if (digest(dest) !== id) throw Error('原谱复制校验失败')
    }
  }
  return { rev, editions, records, pdfs: sources.size }
}

export async function snapshot(source, target) {
  target = resolve(target)
  if (existsSync(target)) throw Error('目标目录已存在，已停止以防覆盖 ' + basename(target))
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
  const tmp = mkdtempSync(join(dirname(target), '.snapshot-'))
  try {
    const db = new DatabaseSync(join(source, 'family.sqlite'), { readOnly: true })
    const file = join(tmp, 'family.sqlite')
    try {
      await backup(db, file)
    } finally {
      db.close()
    }
    chmodSync(file, 0o600)
    const info = inspect(tmp, source, tmp)
    if (existsSync(target)) throw Error('目标已存在')
    renameSync(tmp, target)
    return info
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true })
    throw e
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [, , cmd, dir, dest] = process.argv
  if (cmd === 'check') console.log(inspect(dir))
  else if (cmd === 'backup') console.log(await snapshot(dir, dest))
  else throw Error('请选择 check 或 backup')
}
