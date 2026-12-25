import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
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
  const guest = await launch({ ...config, VIEWER_NAME: '访客', VIEWER_PASSWORD: pass })
  const guestHeaders = login('访客', pass)
  const view = await (await fetch(guest + '/api/book', { headers: guestHeaders })).json()
  assert.equal(view.readOnly, true)
  assert.equal(view.canSuggest, false)
  for (const [path, method] of [['history', 'GET'], ['book', 'POST'], ['suggestions', 'POST']])
    assert.equal((await fetch(guest + '/api/' + path, { method, headers: guestHeaders })).status, 403)
  for (let i = 0; i < 5; i++)
    assert.equal((await fetch(guest + '/', { headers: login('访客', 'wrong') })).status, 401)
  assert.equal((await fetch(guest + '/', { headers: guestHeaders })).status, 429)
  assert.equal((await fetch(guest + '/api/book', { headers: adminHeaders })).status, 200)
  const locked = await launch({ ...config, READ_ONLY: '1' })
  assert.equal((await fetch(locked + '/api/book', { headers: adminHeaders })).status, 401)
  assert.equal((await (await fetch(locked + '/api/book', { headers })).json()).readOnly, true)

  // 验证服务端只读响应对在世、私密、内部备注、待核对说明与原谱 PDF 的强制拦截
  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')
  const privateBook = {
    title: '隐私验收谱',
    sourcePages: 3,
    privacy: { hideLivingDetails: true, hideReviewNotes: true, hideSourcePdf: true },
    rows: [
      {
        id: 'r1',
        name: '周公开',
        gen: 1,
        sex: '男',
        parent: '',
        rank: '始祖',
        bio: '公开生平',
        partners: [],
        page: 1,
        review: '敏感校对注记',
        privateNote: '仅管理员可见秘密备注',
      },
      {
        id: 'r2',
        name: '周在世',
        gen: 2,
        sex: '男',
        parent: 'r1',
        rank: '长子',
        bio: '在世隐私生平',
        partners: [],
        page: 2,
        review: '',
        living: true,
      },
      {
        id: 'r3',
        name: '周绝密',
        gen: 2,
        sex: '女',
        parent: 'r1',
        rank: '长女',
        bio: '绝密人物生平',
        partners: [],
        page: 3,
        review: '',
        private: true,
      },
    ],
    atlas: {
      places: [],
      routes: [],
      articles: [{ id: 'a1', title: '周在世传', person: 'r2', date: '2000', note: '应隐藏传记', pages: [2] }],
      events: [],
    },
  }
  const latestRev = (await (await fetch(hosted + '/api/book', { headers: adminHeaders })).json()).rev
  const savedRes = await fetch(hosted + '/api/book', {
    method: 'POST',
    headers: { ...adminHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rev: latestRev, book: privateBook, pdf: pdfBytes.toString('base64') }),
  })
  assert.equal(savedRes.status, 200)
  const savedPayload = await savedRes.json()
  const sourceHash = savedPayload.book.source
  assert.ok(sourceHash)
  assert.equal((await fetch(hosted + '/api/source/' + sourceHash, { headers: adminHeaders })).status, 200)
  assert.equal((await fetch(hosted + '/api/source/' + sourceHash, { headers })).status, 403)
  const familyText = await (await fetch(hosted + '/api/book', { headers })).text()
  for (const leak of ['周在世', '在世隐私生平', '周绝密', '绝密人物生平', '仅管理员可见秘密备注', '敏感校对注记', '应隐藏传记']) {
    assert.ok(!familyText.includes(leak), '只读接口泄露了：' + leak)
  }

  // 验证族人纠错投稿与管理员审核流
  assert.equal((await (await fetch(hosted + '/api/book', { headers })).json()).canSuggest, true)
  const badSuggest = await fetch(hosted + '/api/suggestions', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'invalid', content: '测试' }),
  })
  assert.equal(badSuggest.status, 400)
  const shortSuggest = await fetch(hosted + '/api/suggestions', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'correction', content: '字' }),
  })
  assert.equal(shortSuggest.status, 400)

  const submitRes = await fetch(hosted + '/api/suggestions', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'correction',
      personId: 'r1',
      personName: '周公开',
      contact: '三房',
      content: '原页 1 生年应为 1901 年，请核对',
    }),
  })
  assert.equal(submitRes.status, 201)
  const created = await submitRes.json()
  assert.equal(created.status, 'pending')

  // 只读端禁止读取列表或审核建议
  assert.equal((await fetch(hosted + '/api/suggestions', { headers })).status, 403)
  assert.equal(
    (
      await fetch(hosted + '/api/suggestions/' + created.id, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'approved', resolution: '越权' }),
      })
    ).status,
    403,
  )

  // 管理员查看、采纳并删除
  const list = await (await fetch(hosted + '/api/suggestions', { headers: adminHeaders })).json()
  assert.equal(list.length, 1)
  assert.equal(list[0].personId, 'r1')
  const patchRes = await fetch(hosted + '/api/suggestions/' + created.id, {
    method: 'PATCH',
    headers: { ...adminHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'approved', resolution: '已对照原谱核实' }),
  })
  assert.equal(patchRes.status, 200)
  const patched = await patchRes.json()
  assert.equal(patched.status, 'approved')
  assert.equal(patched.resolution, '已对照原谱核实')
  assert.equal(
    (await fetch(hosted + '/api/suggestions/' + created.id, { method: 'DELETE', headers: adminHeaders }))
      .status,
    200,
  )

  // 文件只读模式（READ_ONLY=1）禁止提交建议
  assert.equal((await (await fetch(locked + '/api/book', { headers })).json()).canSuggest, false)
  assert.equal(
    (
      await fetch(locked + '/api/suggestions', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'other', content: '不应允许提交' }),
      })
    ).status,
    403,
  )

  // 验证历史版本单版删除、禁止删当前版、一键清空旧版及孤立 PDF 物理回收
  assert.equal((await fetch(hosted + '/api/history/1', { method: 'DELETE', headers })).status, 403)
  assert.equal((await fetch(hosted + '/api/history', { method: 'DELETE', headers })).status, 403)
  const historyBefore = await (await fetch(hosted + '/api/history', { headers: adminHeaders })).json()
  const curRevNow = historyBefore[0].rev
  assert.ok(historyBefore.length >= 3)
  assert.equal(
    (await fetch(hosted + '/api/history/' + curRevNow, { method: 'DELETE', headers: adminHeaders })).status,
    400,
  )
  const delOneRes = await fetch(hosted + '/api/history/1', { method: 'DELETE', headers: adminHeaders })
  assert.equal(delOneRes.status, 200)
  const afterDelOne = await delOneRes.json()
  assert.equal(afterDelOne.some((v) => v.rev === 1), false)

  // 保存一版去掉原谱引用，随后清空全部旧版，确认不再被引用的 PDF 文件已被磁盘回收
  assert.equal(existsSync(join(dir, sourceHash + '.pdf')), true)
  const noPdfRes = await fetch(hosted + '/api/book', {
    method: 'POST',
    headers: { ...adminHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rev: curRevNow, book: { title: '无原谱版', rows: textRows(sample) } }),
  })
  assert.equal(noPdfRes.status, 200)
  const clearRes = await fetch(hosted + '/api/history', { method: 'DELETE', headers: adminHeaders })
  assert.equal(clearRes.status, 200)
  const afterClear = await clearRes.json()
  assert.equal(afterClear.length, 1)
  assert.equal(existsSync(join(dir, sourceHash + '.pdf')), false)

  // 验证畸形 URL 解码返回 400
  assert.equal((await fetch(hosted + '/%E0%A4%A', { headers: adminHeaders })).status, 400)

  // 验证跨站 Sec-Fetch-Site 写操作被拦截（403）
  assert.equal(
    (
      await fetch(hosted + '/api/book', {
        method: 'POST',
        headers: { ...adminHeaders, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
        body: JSON.stringify({ rev: afterClear[0].rev, book: { title: '越权跨站', rows: textRows(sample) } }),
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await fetch(hosted + '/api/history', {
        method: 'DELETE',
        headers: { ...adminHeaders, 'Sec-Fetch-Site': 'cross-site' },
      })
    ).status,
    403,
  )

  // 验证反代 x-real-ip 下投稿限流按客户端隔离
  for (let i = 0; i < 15; i++) {
    const r = await fetch(hosted + '/api/suggestions', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.10' },
      body: JSON.stringify({ kind: 'other', content: '限流测试内容 ' + i }),
    })
    assert.equal(r.status, 201)
  }
  assert.equal(
    (
      await fetch(hosted + '/api/suggestions', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.10' },
        body: JSON.stringify({ kind: 'other', content: '超过上限的一条建议' }),
      })
    ).status,
    429,
  )
  assert.equal(
    (
      await fetch(hosted + '/api/suggestions', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.11' },
        body: JSON.stringify({ kind: 'other', content: '另一位族人的正常建议' }),
      })
    ).status,
    201,
  )

  // 验证只读缓存随版本更新立即失效，且 family 与 viewer 的 canSuggest 互不干扰
  const cacheIp = { 'x-real-ip': '203.0.113.20' }
  const cacheBook1 = await (
    await fetch(guest + '/api/book', { headers: { ...guestHeaders, ...cacheIp } })
  ).json()
  assert.equal(cacheBook1.canSuggest, false)
  assert.equal(cacheBook1.book.title, '无原谱版')
  const famBook1 = await (await fetch(guest + '/api/book', { headers: { ...headers, ...cacheIp } })).json()
  assert.equal(famBook1.canSuggest, true)
  assert.equal(famBook1.book.title, '无原谱版')
  const updRes = await fetch(guest + '/api/book', {
    method: 'POST',
    headers: { ...adminHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rev: afterClear[0].rev, book: { title: '缓存刷新后', rows: textRows(sample) } }),
  })
  assert.equal(updRes.status, 200)
  const cacheBook2 = await (
    await fetch(guest + '/api/book', { headers: { ...guestHeaders, ...cacheIp } })
  ).json()
  assert.equal(cacheBook2.book.title, '缓存刷新后')
  assert.equal(cacheBook2.canSuggest, false)

  // 验证常规双账号（无 VIEWER_NAME）下防爆破锁定：错 5 次后即使密码正确也返回 429
  for (let i = 0; i < 5; i++) {
    assert.equal(
      (
        await fetch(hosted + '/api/book', {
          headers: { ...login('admin', 'wrong-pass'), 'x-real-ip': '203.0.113.99' },
        })
      ).status,
      401,
    )
  }
  assert.equal(
    (
      await fetch(hosted + '/api/book', {
        headers: { ...adminHeaders, 'x-real-ip': '203.0.113.99' },
      })
    ).status,
    429,
  )

  // 验证浏览器/微信访问首页跳转至中式登录页、签名 Cookie 会话、HTTPS Secure 标记、防爆破与退出
  const htmlRedirect = await fetch(guest + '/', {
    redirect: 'manual',
    headers: { Accept: 'text/html,application/xhtml+xml' },
  })
  assert.equal(htmlRedirect.status, 302)
  assert.equal(htmlRedirect.headers.get('location'), '/login')

  const loginPageRes = await fetch(guest + '/login')
  assert.equal(loginPageRes.status, 200)
  assert.equal(loginPageRes.headers.get('www-authenticate'), null)
  const loginHtml = await loginPageRes.text()
  assert.match(loginHtml, /在线族谱/)
  assert.match(loginHtml, /管理修谱/)
  assert.match(loginHtml, /其他账号/)

  const loginJsRes = await fetch(guest + '/login.js')
  assert.equal(loginJsRes.status, 200)
  assert.match(loginJsRes.headers.get('content-type') || '', /javascript/)

  const cookieFrom = (res) => (res.headers.get('set-cookie') || '').split(';')[0]
  const adminLoginRes = await fetch(guest + '/api/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-real-ip': '203.0.113.30',
      'x-forwarded-proto': 'https',
    },
    body: JSON.stringify({ username: 'admin', password: admin }),
  })
  assert.equal(adminLoginRes.status, 200)
  const adminSetCookie = adminLoginRes.headers.get('set-cookie') || ''
  assert.match(adminSetCookie, /HttpOnly/)
  assert.match(adminSetCookie, /SameSite=Lax/)
  assert.match(adminSetCookie, /Secure/)
  const adminCookie = cookieFrom(adminLoginRes)
  const adminCookieBook = await (
    await fetch(guest + '/api/book', { headers: { Cookie: adminCookie } })
  ).json()
  assert.equal(adminCookieBook.readOnly, false)
  assert.equal(adminCookieBook.authEnabled, true)
  assert.equal((await fetch(guest + '/api/history', { headers: { Cookie: adminCookie } })).status, 200)

  const viewerLoginRes = await fetch(guest + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.31' },
    body: JSON.stringify({ username: '访客', password: pass }),
  })
  assert.equal(viewerLoginRes.status, 200)
  const viewerCookie = cookieFrom(viewerLoginRes)
  const viewerCookieBook = await (
    await fetch(guest + '/api/book', { headers: { Cookie: viewerCookie } })
  ).json()
  assert.equal(viewerCookieBook.readOnly, true)
  assert.equal(viewerCookieBook.canSuggest, false)
  assert.equal((await fetch(guest + '/api/history', { headers: { Cookie: viewerCookie } })).status, 403)

  // 单密码模式：不传 username 默认以 family 登录
  const singleLoginRes = await fetch(readonly + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.32' },
    body: JSON.stringify({ password: pass }),
  })
  assert.equal(singleLoginRes.status, 200)
  const singleCookie = cookieFrom(singleLoginRes)
  const singleBook = await (
    await fetch(readonly + '/api/book', { headers: { Cookie: singleCookie } })
  ).json()
  assert.equal(singleBook.readOnly, true)

  // 表单登录防爆破锁定：连续错 5 次后第 6 次正确密码也返回 429
  for (let i = 0; i < 5; i++) {
    assert.equal(
      (
        await fetch(guest + '/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.33' },
          body: JSON.stringify({ username: 'family', password: 'wrong' }),
        })
      ).status,
      401,
    )
  }
  assert.equal(
    (
      await fetch(guest + '/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.33' },
        body: JSON.stringify({ username: 'family', password: pass }),
      })
    ).status,
    429,
  )

  // 退出登录清除 Cookie 并写入退出标记，压制浏览器残留的旧 Basic Auth 缓存
  const logoutRes = await fetch(guest + '/api/logout', { method: 'POST', headers })
  assert.equal(logoutRes.status, 200)
  const logoutCookies = logoutRes.headers.getSetCookie()
  assert.ok(logoutCookies.some((c) => c.startsWith('jiapu_session=;') && c.includes('Max-Age=0')))
  assert.ok(logoutCookies.some((c) => c.startsWith('jiapu_logged_out=1')))
  assert.equal((await fetch(guest + '/api/book', { headers: { Cookie: 'jiapu_session=tampered.sig' } })).status, 401)

  // 携带旧 family Basic 头 + 退出标记 Cookie 时，/login 应正常返回 200，/ 应跳回 /login
  const ghostLoginRes = await fetch(guest + '/login', {
    redirect: 'manual',
    headers: { ...headers, Cookie: 'jiapu_logged_out=1', Accept: 'text/html' },
  })
  assert.equal(ghostLoginRes.status, 200)
  const ghostHomeRes = await fetch(guest + '/', {
    redirect: 'manual',
    headers: { ...headers, Cookie: 'jiapu_logged_out=1', Accept: 'text/html' },
  })
  assert.equal(ghostHomeRes.status, 302)
  assert.equal(ghostHomeRes.headers.get('location'), '/login')

  // 重新登录为 admin 后，即便仍携带旧 family Basic 头，也应优先识别为 admin
  const switchAdminRes = await fetch(guest + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.34' },
    body: JSON.stringify({ username: 'admin', password: admin }),
  })
  assert.equal(switchAdminRes.status, 200)
  const switchCookies = switchAdminRes.headers.getSetCookie()
  assert.ok(switchCookies.some((c) => c.startsWith('jiapu_logged_out=;') && c.includes('Max-Age=0')))
  const switchedSession = switchCookies.find((c) => c.startsWith('jiapu_session=')).split(';')[0]
  const mixedBook = await (
    await fetch(guest + '/api/book', { headers: { ...headers, Cookie: switchedSession } })
  ).json()
  assert.equal(mixedBook.readOnly, false)
  assert.equal(
    (await fetch(guest + '/api/history', { headers: { ...headers, Cookie: switchedSession } })).status,
    200,
  )
})
