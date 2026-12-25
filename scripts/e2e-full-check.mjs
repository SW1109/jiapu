import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

function detectChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  for (const p of [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ]) {
    if (existsSync(p)) return p
  }
  return undefined
}

// 构造合法的 2 页含文字 PDF（无外部依赖）
const pdfContent = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >> endobj
4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >> endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
6 0 obj << /Length 48 >> stream
BT /F1 24 Tf 80 480 Td (Page 1 Test OK) Tj ET
endstream endobj
7 0 obj << /Length 48 >> stream
BT /F1 24 Tf 80 480 Td (Page 2 Test OK) Tj ET
endstream endobj
xref
0 8
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000121 00000 n 
0000000246 00000 n 
0000000371 00000 n 
0000000441 00000 n 
0000000540 00000 n 
trailer << /Size 8 /Root 1 0 R >>
startxref
639
%%EOF`
const pdfBytes = Buffer.from(pdfContent, 'latin1')

const seedBook = {
  title: '清河测试宗谱',
  sourcePages: 2,
  privacy: { hideLivingDetails: true, hideReviewNotes: true, hideSourcePdf: false },
  intro: {
    subtitle: '端到端验收本',
    summary: '始祖林德渊迁居姑苏，历四世而支系繁衍。',
    motto: '耕读传家',
    poem: '德泽承先',
    firstGen: 1,
    generationNote: '验收字辈',
    branchIds: ['p2'],
    rules: '一、敬祖宗。',
    timeline: [{ date: '1412', title: '迁徙姑苏', note: '始祖定居', page: 1 }],
    chapters: [
      { page: 1, title: '卷首' },
      { page: 2, title: '世系表' },
    ],
  },
  rows: [
    {
      id: 'p1',
      name: '林德渊',
      gen: 1,
      sex: '男',
      parent: '',
      rank: '始祖',
      bio: '明初迁居苏州。',
      partners: [{ name: '陳氏', kind: '配', bio: '', page: 1 }],
      page: 1,
      review: '',
      vital: { birthDate: '1386', deathDate: '1458', calendar: '公历', burial: '姑苏青山' },
      privateNote: '管理员秘密备注XYZ',
      story: { alias: '靜遠', birthplace: '河南固始', portrait: '', events: [] },
    },
    {
      id: 'p2',
      name: '林澤宏',
      gen: 2,
      sex: '男',
      parent: 'p1',
      rank: '长子',
      bio: '长房祖，迁居绍兴。',
      partners: [],
      page: 1,
      review: '待核原页1',
      vital: { birthDate: '1415', deathDate: '1485', calendar: '公历', burial: '会稽北坡' },
      privateNote: '二世内部备注ABC',
    },
    {
      id: 'p3',
      name: '林承礼',
      gen: 3,
      sex: '男',
      parent: 'p2',
      rank: '长子',
      bio: '三世在世测试甲。',
      partners: [],
      page: 2,
      review: '',
      living: true,
      vital: { birthDate: '1970-01-01', calendar: '公历', burial: '不应外泄' },
    },
    {
      id: 'p4',
      name: '林承义',
      gen: 3,
      sex: '男',
      parent: 'p2',
      rank: '次子',
      bio: '三世在世测试乙。',
      partners: [],
      page: 2,
      review: '',
      living: true,
    },
    {
      id: 'p5',
      name: '林隱名',
      gen: 3,
      sex: '女',
      parent: 'p2',
      rank: '长女',
      bio: '私密绝密生平。',
      partners: [],
      page: 2,
      review: '',
      private: true,
    },
  ],
  relations: [{ from: 'p2', to: 'p1', type: 'father', note: '谱载长房', page: 1, pending: false }],
  atlas: {
    places: [
      {
        id: 'pl1',
        name: '遷徙祖地',
        region: '廣東潮州',
        former: '光州固始',
        lat: 23.66,
        lon: 116.63,
        evidence: '谱载',
        date: '1412',
        note: '南迁起点',
        pages: [1],
        people: ['p1', 'p2'],
      },
      { id: 'pl2', name: '姑苏旧居', region: '江苏苏州', former: '', lat: 31.3, lon: 120.6, evidence: '谱载', date: '', note: '', pages: [], people: [] },
      { id: 'pl3', name: '会稽北坡', region: '浙江绍兴', former: '', lat: 30.0, lon: 120.58, evidence: '谱载', date: '', note: '', pages: [], people: [] },
      { id: 'pl4', name: '南安东山', region: '福建泉州', former: '', lat: 24.96, lon: 118.39, evidence: '谱载', date: '', note: '', pages: [], people: [] },
      { id: 'pl5', name: '固始祖籍', region: '河南固始', former: '', lat: 32.18, lon: 115.66, evidence: '谱载', date: '', note: '', pages: [], people: [] },
      { id: 'pl6', name: '新安旧宅', region: '安徽黄山', former: '', lat: 29.71, lon: 118.33, evidence: '谱载', date: '', note: '', pages: [], people: [] },
    ],
    routes: [],
    articles: [{ id: 'ar1', title: '澤宏公傳', person: 'p2', date: '1485', note: '先贤传记正文', pages: [1] }],
    events: [{ id: 'ev1', title: '合建義倉', person: 'p2', date: '1460', note: '三房共捐', pages: [2] }],
  },
}

const dataDir = mkdtempSync(join(tmpdir(), 'jiapu-e2e-full-'))
const familyPass = 'family-pass-123456'
const adminPass = 'admin-pass-654321'
const guestName = 'guest'
const guestPass = 'guest-pass-999999'

const server = spawn(process.execPath, ['server.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    HOST_IP: '127.0.0.1',
    PORT: '0',
    JIAPU_DUAL_AUTH: '1',
    BOOK_PASSWORD: familyPass,
    ADMIN_PASSWORD: adminPass,
    VIEWER_NAME: guestName,
    VIEWER_PASSWORD: guestPass,
    DATA_DIR: dataDir,
  },
})

let browser
try {
  const [out] = await once(server.stdout, 'data')
  const url = out.toString().trim().split(' ').at(-1)
  const basic = (u, p) => 'Basic ' + Buffer.from(u + ':' + p).toString('base64')

  const seedRes = await fetch(url + '/api/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: basic('admin', adminPass) },
    body: JSON.stringify({ rev: 0, book: seedBook, pdf: pdfBytes.toString('base64') }),
  })
  assert.equal(seedRes.status, 200, '写入初始测试谱失败')

  browser = await chromium.launch({ executablePath: detectChrome() })
  const attachErrorWatch = (page, errors, allowLogin401 = false) => {
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') {
        const text = m.text()
        const loc = m.location()?.url || ''
        if (allowLogin401 && loc.endsWith('/api/login') && text.includes('401')) return
        errors.push(`console.error: ${text} @ ${loc}`)
      }
    })
  }

  // ===== 链路 1：手机微信旧内核登录、原谱阅览、书签、脱敏统计、纠错称呼记忆与访客权限 =====
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const mPage = await mobileCtx.newPage()
  const mErrors = []
  attachErrorWatch(mPage, mErrors, true)
  mPage.setDefaultTimeout(10000)

  await mPage.addInitScript(() => {
    delete Map.prototype.getOrInsertComputed
    delete WeakMap.prototype.getOrInsertComputed
    delete Array.prototype.findLast
  })

  await mPage.goto(url, { waitUntil: 'networkidle' })
  assert.match(mPage.url(), /\/login$/)
  await mPage.locator('#password').fill('wrong-pass')
  await mPage.locator('#submitBtn').click()
  await mPage.getByText('账号或密码不正确').waitFor()

  // 族人登录
  await mPage.locator('#password').fill(familyPass)
  await mPage.locator('#submitBtn').click()
  await mPage.waitForURL(url + '/')
  await mPage.getByText('清河测试宗谱').first().waitFor()
  assert.equal(await mPage.getByRole('button', { name: '修谱管理' }).count(), 0)

  // 原谱阅览（旧内核下正常渲染真实文字像素、翻页、加书签不崩溃）
  await mPage.getByRole('button', { name: '原谱阅览' }).click()
  await mPage.locator('.folioBinding canvas').waitFor({ state: 'visible', timeout: 15000 })
  await mPage.waitForTimeout(1200)
  const mText = await mPage.locator('body').innerText()
  assert.ok(!mText.includes('页面读取失败'), '手机旧内核原谱读取失败')
  assert.ok(!mText.includes('页面绘制失败'), '手机旧内核原谱绘制失败')
  const hasInk = await mPage.evaluate(() => {
    const c = document.querySelector('.folioBinding canvas')
    if (!c || !c.width || !c.height) return false
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let dark = 0
    for (let i = 0; i < data.length; i += 40) {
      if (data[i] < 100 && data[i + 1] < 100 && data[i + 2] < 100) dark++
    }
    return dark > 20
  })
  assert.equal(hasInk, true, '手机旧内核 Canvas 未渲染出 PDF 文字')

  // 添加书签并打开书签面板（验证无 findLast 报错）
  await mPage.getByRole('button', { name: /书签/ }).first().click()
  const markListBtn = mPage.getByRole('button', { name: /目录|书签/ }).first()
  if (await markListBtn.isVisible()) await markListBtn.click().catch(() => {})

  // 验证脱敏占位名未污染「同名记录」与「姓名待补」，且私密与内部备注未泄露
  await mPage.getByRole('button', { name: '族谱概览' }).click()
  await mPage.getByText('同名记录').first().waitFor()
  const familyStats = await (await mPage.request.get(url + '/api/book')).text()
  assert.ok(!familyStats.includes('管理员秘密备注XYZ'))
  assert.ok(!familyStats.includes('林隱名'))
  assert.ok(!familyStats.includes('私密绝密生平'))
  // 断言「同名记录」为 0（两名林姓在世族人脱敏为「林某（在世）」后不得被计入同名异常）
  const sameCardText = await mPage.locator('button, a, li, div').filter({ hasText: /^同名记录/ }).last().innerText()
  assert.match(sameCardText, /\b0\b/, '脱敏在世族人不应计入同名记录，实际：' + sameCardText)

  // 族人端提交 2 条纠错建议并验证称呼自动记忆
  await mPage.getByRole('button', { name: '族人名录' }).click()
  await mPage.getByRole('button', { name: '提交补录建议' }).click()
  await mPage.getByPlaceholder('如 三房某人 / 联系电话').fill('二房林某')
  await mPage.getByPlaceholder(/说明需更正/).fill('第一条端到端补录建议')
  await mPage.getByRole('button', { name: '提交建议' }).click()
  await mPage.getByText(/已提交/).waitFor()
  await mPage.getByRole('button', { name: '返回' }).click()

  await mPage.getByRole('button', { name: '提交补录建议' }).click()
  assert.equal(await mPage.getByPlaceholder('如 三房某人 / 联系电话').inputValue(), '二房林某')
  await mPage.getByPlaceholder(/说明需更正/).fill('第二条端到端纠错建议')
  await mPage.getByRole('button', { name: '提交建议' }).click()
  await mPage.getByText(/已提交/).waitFor()
  await mPage.getByRole('button', { name: '返回' }).click()

  // 退出并切换访客账号（验证无投稿按钮）
  await mPage.getByTitle('切换主题').click()
  await mPage.getByRole('button', { name: /退出登录/ }).click()
  await mPage.waitForURL(/\/login$/)
  await mPage.getByRole('tab', { name: '其他账号' }).click()
  await mPage.locator('#username').fill(guestName)
  await mPage.locator('#password').fill(guestPass)
  await mPage.locator('#submitBtn').click()
  await mPage.waitForURL(url + '/')
  await mPage.getByRole('button', { name: '族人名录' }).click()
  assert.equal(await mPage.getByRole('button', { name: '提交补录建议' }).count(), 0)
  await mPage.getByTitle('切换主题').click()
  await mPage.getByRole('button', { name: /退出登录/ }).click()
  await mPage.waitForURL(/\/login$/)
  assert.deepEqual(mErrors, [], '手机端链路报错：' + mErrors.join('; '))
  await mobileCtx.close()
  console.log('✓ 链路 1：手机旧内核登录、原谱阅览、脱敏、称呼记忆与访客权限通过')

  // ===== 链路 2：桌面端残留旧 family Basic 认证头时退出并切换 admin =====
  const adminCtx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { Authorization: basic('family', familyPass) },
  })
  const page = await adminCtx.newPage()
  const errors = []
  const dialogs = []
  attachErrorWatch(page, errors)
  page.on('dialog', (d) => {
    dialogs.push(d.message())
    d.accept()
  })
  page.setDefaultTimeout(10000)
  const by = (t) => page.getByText(t, { exact: true }).first()

  await page.goto(url, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '退出登录' }).click()
  await page.waitForURL(/\/login$/)
  await page.getByRole('tab', { name: '管理修谱' }).click()
  await page.locator('#password').fill(adminPass)
  await page.locator('#submitBtn').click()
  await page.waitForURL(url + '/')
  const manageBtn = page.getByRole('button', { name: '修谱管理' })
  await manageBtn.waitFor()
  await page.locator('.navBadge').waitFor()
  assert.equal((await page.locator('.navBadge').innerText()).trim(), '2')
  console.log('✓ 链路 2：桌面端旧 Basic 缓存退出并切换管理端与角标 2 通过')

  // ===== 链路 3：纠错审核采纳/驳回与顶部角标实时联动 =====
  await manageBtn.click()
  await page.getByText('第一条端到端补录建议').waitFor()
  await page.getByRole('button', { name: '采纳', exact: true }).first().click()
  await page.waitForTimeout(300)
  assert.equal((await page.locator('.navBadge').innerText()).trim(), '1')
  await page.getByRole('button', { name: '驳回', exact: true }).first().click()
  await page.waitForTimeout(400)
  assert.equal(await page.locator('.navBadge').count(), 0)
  console.log('✓ 链路 3：纠错审核采纳/驳回与角标实时归零通过')

  // ===== 链路 4：表格追加记录直接挂接库中已有上代 =====
  const appendCsv = [
    '编号,姓名,世代,性别,上代编号,排行,生平',
    'p6,林文博,4,男,p3,长子,追加挂接已有三世上代',
  ].join('\n')
  await page.locator('[type=file]').setInputFiles({
    name: 'append.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(appendCsv),
  })
  await page.getByText(/引用了当前族谱中的已有上代/).waitFor()
  assert.equal(await page.getByRole('button', { name: '确认替换' }).count(), 0)
  await page.getByRole('button', { name: '追加记录' }).click()
  await page.getByRole('button', { name: '族人名录' }).click()
  await page.getByText('林文博').first().waitFor()
  console.log('✓ 链路 4：表格追加记录挂接已有上代通过')

  // ===== 链路 5：先祖世代联动平移（防死锁） =====
  await by('林德渊').click()
  await by('编辑').click()
  const genInput = page.locator('dialog form input[type=number]').first()
  await genInput.fill('3')
  await page.getByText(/同步调整其 5 位后代的世代（\+2 世）/).waitFor()
  await by('保存族人').click()
  await page.locator('dialog').getByText('第三世').first().waitFor()
  const afterShift = await (await page.request.get(url + '/api/book')).json()
  const genOf = (id) => afterShift.book.rows.find((r) => r.id === id)?.gen
  assert.deepEqual([genOf('p1'), genOf('p2'), genOf('p3'), genOf('p6')], [3, 4, 5, 6])
  await page.locator('dialog button[aria-label="关闭"]').click().catch(() => page.keyboard.press('Escape'))
  console.log('✓ 链路 5：先祖世代联动平移（+2 世同步 5 位后代）通过')

  // ===== 链路 6：个人纪传信息一致性 & 照片灯箱重复开关无报错 =====
  await page.getByRole('button', { name: '族人名录' }).click()
  await by('林澤宏').click()
  await by('人物纪传').click()
  await page.getByText('1415').first().waitFor()
  await page.getByText('会稽北坡').first().waitFor()
  await page.getByText('二世内部备注ABC').first().waitFor()
  // 上传一张最小合法 WebP 照片并反复打开/关闭灯箱
  const tinyWebp = Buffer.from(
    'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
    'base64',
  )
  await by('编辑纪传').click()
  await page.locator('dialog input[type=file]').setInputFiles({
    name: 'portrait.webp',
    mimeType: 'image/webp',
    buffer: tinyWebp,
  })
  await page.waitForTimeout(300)
  await by('保存纪传').click()
  await page.getByRole('button', { name: '放大照片' }).waitFor()
  await page.getByRole('button', { name: '放大照片' }).click()
  await page.locator('dialog.bioLightbox').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '关闭照片' }).click()
  await page.getByRole('button', { name: '放大照片' }).click()
  await page.locator('dialog.bioLightbox').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '关闭照片' }).click()
  console.log('✓ 链路 6：个人纪传生卒/墓葬/备注一致性与灯箱重复开关通过')

  // ===== 链路 7：全站繁简交叉检索与按世代选人器 =====
  await page.goto(url + '/#map', { waitUntil: 'networkidle' })
  await page.getByLabel('查找迁徙地点').fill('广东')
  await page.getByRole('heading', { name: '遷徙祖地' }).waitFor()

  await page.goto(url + '/#stories', { waitUntil: 'networkidle' })
  await page.getByPlaceholder(/检索篇名/).fill('泽宏公传')
  await page.getByText('澤宏公傳').first().waitFor()

  await page.goto(url + '/#chronicle', { waitUntil: 'networkidle' })
  await page.getByPlaceholder(/查找年代/).fill('义仓')
  await page.getByText('合建義倉').first().waitFor()

  await page.getByRole('button', { name: '世系图谱' }).click()
  await page.getByRole('button', { name: '切换到扇形谱' }).click()
  await page.locator('.fanInfo').getByText('林澤宏').first().waitFor()
  await page.getByRole('button', { name: '先祖谱' }).click()
  await page.getByLabel('搜索族人姓名').fill('泽宏')
  await page.locator('.results').getByText('林澤宏').first().waitFor()
  await page.keyboard.press('Escape')
  console.log('✓ 链路 7：迁徙地图/纪传/大事记/扇形谱与全局繁简交叉检索通过')

  // ===== 链路 8：删除保护与叶节点删除清理无白屏 =====
  await page.getByRole('button', { name: '族人名录' }).click()
  await by('林澤宏').click()
  assert.equal(await page.getByRole('button', { name: '删除此条目' }).count(), 0, '有子女族人不应直接开放删除')
  await page.locator('dialog button[aria-label="关闭"]').click().catch(() => page.keyboard.press('Escape'))

  await by('林文博').click()
  dialogs.length = 0
  await by('删除此条目').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.match(dialogs.at(-1) || '', /确认删除 林文博/)
  await page.goto(url + '/#map', { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '遷徙祖地' }).waitFor()
  await page.goto(url + '/#stories', { waitUntil: 'networkidle' })
  await page.getByText('澤宏公傳').first().waitFor()
  await page.goto(url + '/#chronicle', { waitUntil: 'networkidle' })
  await page.getByText('合建義倉').first().waitFor()
  console.log('✓ 链路 8：有子女删除保护、叶节点删除与档案页零白屏通过')

  // ===== 链路 9：打印谱书按起始/结束世代区间过滤 =====
  await page.getByRole('button', { name: '族谱概览' }).click()
  await page.getByRole('button', { name: '打印谱书' }).click()
  await page.getByLabel('起始世代').selectOption('5')
  await page.getByLabel('结束世代').selectOption('5')
  await page.getByText(/第五世至第五世/).waitFor()
  await page.getByRole('button', { name: '返回' }).click()
  console.log('✓ 链路 9：打印谱书起始/结束世代区间筛选通过')

  // ===== 链路 10：历史版本差异对比、单条找回、单版删除与清空旧版 =====
  await page.getByRole('button', { name: '修谱管理' }).click()
  await page.getByRole('button', { name: '对比差异' }).first().click()
  await page.getByText(/当前已删除/).first().waitFor()
  await page.getByRole('button', { name: '仅找回此人' }).first().click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /^删除第 \d+ 版$/ }).last().click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /清空旧版本/ }).click()
  await page.waitForTimeout(500)
  assert.equal(await page.getByRole('button', { name: /^删除第 \d+ 版$/ }).count(), 0)
  console.log('✓ 链路 10：版本对比、单条找回、删旧版与清空旧版通过')

  assert.deepEqual(errors, [], '桌面端链路存在报错：' + errors.join('; '))
  await adminCtx.close()
  console.log('\n🎉 全部 10 大全业务流程端到端测试零报错通过！')
} finally {
  await browser?.close()
  server.kill()
  rmSync(dataDir, { recursive: true, force: true })
}
