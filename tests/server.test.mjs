import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { textRows, sample } from '../src/imports.mjs'
test('隔离库验证版本冲突、授权、只读和历史访问限制', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'family-test-'))
  async function launch(opts) {
    const proc = spawn(process.execPath, ['server.mjs'], {
      env: {
        ...process.env,
        DATA_DIR: dir,
        PORT: '0',
        HOST_IP: '127.0.0.1',
        BOOK_PASSWORD: '',
        JIAPU_DUAL_AUTH: '0',
        READ_ONLY: '0',
        ...opts,
      },
      windowsHide: true,
    })
    t.after(() => proc.kill())
    const [data] = await Promise.race([
      once(proc.stdout, 'data'),
      once(proc, 'exit').then(() => {
        throw Error('启动失败')
      }),
    ])
    return data.toString().split(' ').at(-1).trim()
  }
  const url = await launch({})
  const options = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ book: { title: '测试', rows: textRows(sample) }, rev: 0 }),
  }
  const write = await fetch(url + '/api/book', options)
  assert.equal(write.status, 200)
  assert.equal((await write.json()).rev, 1)
  assert.equal((await fetch(url + '/api/book', options)).status, 409)
  const intro = { summary: '校对本', chapters: [{ page: 1, title: '卷首' }] }
  const edit = (intro) =>
    fetch(url + '/api/book', {
      ...options,
      body: JSON.stringify({ rev: 1, book: { title: '测试', rows: textRows(sample), intro } }),
    })
  const invalid = await edit({ ...intro, chapters: [{ page: 0, title: '无效页' }] })
  assert.equal(invalid.status, 400)
  assert.match(await invalid.json(), /页码/)
  assert.equal((await (await edit(intro)).json()).rev, 2)
  assert.equal((await (await fetch(url + '/api/book?rev=1')).json()).book.intro, undefined)
  const pass = randomBytes(12).toString('hex')
  const readonly = await launch({ READ_ONLY: '1', BOOK_PASSWORD: pass })
  const headers = { Authorization: 'Basic ' + Buffer.from('family:' + pass).toString('base64') }
  assert.equal((await fetch(readonly + '/api/book')).status, 401)
  const current = await (await fetch(readonly + '/api/book', { headers })).json()
  assert.equal(current.readOnly, true)
  assert.deepEqual(current.book.intro, intro)
  assert.equal(current.book.rows.length, 2)
  for (const endpoint of ['/api/history', '/api/book?rev=1'])
    assert.equal((await fetch(readonly + endpoint, { headers })).status, 403)
  assert.equal((await fetch(readonly + '/api/book', { ...options, headers })).status, 403)
  const admin = randomBytes(18).toString('hex')
  const config = { JIAPU_DUAL_AUTH: '1', ADMIN_PASSWORD: admin, BOOK_PASSWORD: pass }
  const hosted = await launch(config)
  const login = (name, key) => ({ Authorization: 'Basic ' + Buffer.from(name + ':' + key).toString('base64') })
  const adminHeaders = login('admin', admin)
  for (const bad of [login('admin', pass), login('family', admin), {}])
    assert.equal((await fetch(hosted + '/api/book', { headers: bad })).status, 401)
  const access = async (h) => (await (await fetch(hosted + '/api/book', { headers: h })).json()).readOnly
  assert.equal(await access(adminHeaders), false)
  assert.equal(await access(headers), true)
  assert.equal((await fetch(hosted + '/api/history', { headers })).status, 403)
  assert.equal((await fetch(hosted + '/api/history', { headers: adminHeaders })).status, 200)
  const locked = await launch({ ...config, READ_ONLY: '1' })
  assert.equal((await fetch(locked + '/api/book', { headers: adminHeaders })).status, 401)
  assert.equal((await (await fetch(locked + '/api/book', { headers })).json()).readOnly, true)
})
