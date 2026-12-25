import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempDisposableSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { snapshot, inspect } from '../deploy/data.mjs'

const hash = (value) => createHash('sha256').update(value).digest('hex')
const dataDir = resolve(process.env.DATA_DIR || 'data')
function unpack(dir, name) {
  const bundle = readFileSync('tmp/linux/jiapu-' + name + '.run')
  const split = Buffer.from('\n__JIAPU_PAYLOAD__\n')
  const offset = bundle.indexOf(split)
  assert.ok(offset > 0)
  const payload = bundle.subarray(offset + split.length)
  assert.ok(bundle.subarray(0, offset).toString().includes(hash(payload)))
  writeFileSync(join(dir, 'payload.tgz'), payload)
  execFileSync('tar', ['-xzf', 'payload.tgz'], { cwd: dir })
  assert.equal(existsSync(join(dir, 'seed')), name === 'private')
  for (const file of [
    'install.sh',
    'app/server.mjs',
    'app/dist/index.html',
    'app/deploy/jiapu.service',
    'app/deploy/data.mjs',
    'node-x64.tar.xz',
    'node-arm64.tar.xz',
  ])
    assert.ok(existsSync(join(dir, file)), file)
  assert.equal(
    readdirSync(join(dir, 'app'), { recursive: true }).filter((n) => /\.(sqlite|pdf|run|env)$/.test(n))
      .length,
    0,
  )
}
const temp = mkdtempDisposableSync(join(tmpdir(), 'jiapu-private-'))
const update = mkdtempDisposableSync(join(tmpdir(), 'jiapu-update-'))
let server
try {
  unpack(temp.path, 'private')
  unpack(update.path, 'update')
  const source = join(temp.path, 'seed')
  const target = join(temp.path, 'cloud')
  const info = await snapshot(source, target)
  assert.deepEqual(info, inspect(dataDir))
  assert.equal(readdirSync(target).length, info.pdfs + 1)
  for (const file of readdirSync(target).filter((x) => x.endsWith('.pdf')))
    assert.equal(hash(readFileSync(join(target, file))), hash(readFileSync(join(dataDir, file))))
  const db = new DatabaseSync(join(dataDir, 'family.sqlite'), { readOnly: true })
  const restored = new DatabaseSync(join(target, 'family.sqlite'), { readOnly: true })
  try {
    const history = 'SELECT rev,time,body FROM editions ORDER BY rev'
    for (const record of db.prepare(history).iterate()) {
      const other = restored.prepare('SELECT time,body FROM editions WHERE rev=?').get(record.rev)
      assert.equal(other.time, record.time)
      assert.equal(hash(other.body), hash(record.body))
    }
  } finally {
    db.close()
    restored.close()
  }
  const admin = randomBytes(22).toString('hex')
  const family = randomBytes(22).toString('hex')
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: join(update.path, 'app'),
    windowsHide: true,
    env: {
      ...process.env,
      DATA_DIR: target,
      HOST_IP: '127.0.0.1',
      PORT: '0',
      JIAPU_DUAL_AUTH: '1',
      ADMIN_PASSWORD: admin,
      BOOK_PASSWORD: family,
      READ_ONLY: '0',
    },
  })
  server.stderr.on('data', (chunk) => process.stderr.write(chunk))
  const [msg] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('启动失败')
    }),
  ])
  const url = msg.toString().trim().split(' ').at(-1)
  const headers = (username, password) => ({
    authorization: 'Basic ' + Buffer.from(username + ':' + password).toString('base64'),
  })
  const visitor = headers('family', family)
  const editor = headers('admin', admin)
  const get = (path, h) => fetch(url + path, { headers: h })
  assert.equal((await get('/')).status, 401)
  assert.equal((await get('/api/book', headers('admin', family))).status, 401)
  assert.equal((await get('/', visitor)).status, 200)
  const view = await (await get('/api/book', visitor)).json()
  assert.equal(view.rev, info.rev)
  assert.equal(view.readOnly, true)
  assert.equal(view.book.rows.length, info.records)
  if (view.book.source) {
    const pdf = await get('/api/source/' + view.book.source, visitor)
    assert.equal(hash(Buffer.from(await pdf.arrayBuffer())), view.book.source)
  }
  assert.equal((await get('/api/history', visitor)).status, 403)
  assert.equal((await get('/api/book?rev=' + info.rev, visitor)).status, 403)
  const history = await (await get('/api/history', editor)).json()
  assert.equal(history.length, info.editions)
  const old = await (await get('/api/book?rev=' + history.at(-1).rev, editor)).json()
  assert.equal(old.readOnly, false)
  const post = (h) =>
    fetch(url + '/api/book', {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev: info.rev, book: old.book }),
    })
  assert.equal((await post(visitor)).status, 403)
  assert.equal((await post(editor)).status, 200)
  assert.equal((await (await get('/api/book', visitor)).json()).rev, info.rev + 1)
  const saved = await snapshot(target, join(temp.path, 'pre-update'))
  assert.equal(saved.rev, info.rev + 1)
  await assert.rejects(snapshot(source, target), /覆盖/)
  assert.equal(inspect(target).rev, saved.rev)
  console.log('私有包和更新包校验、全部历史记录比对、隔离恢复、双账号鉴权与防覆盖测试通过', info)
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit')
    server.kill()
    await stopped
  }
  update.remove()
  temp.remove()
}
