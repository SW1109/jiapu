import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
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

const shotDir = process.env.MOBILE_SHOT_DIR || ''
if (shotDir) mkdirSync(shotDir, { recursive: true })

// 合法 2 页含文字 PDF（无外部依赖）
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
  title: '清河林氏宗谱',
  sourcePages: 2,
  privacy: { hideLivingDetails: true, hideReviewNotes: true, hideSourcePdf: false },
  intro: {
    subtitle: '江南清河堂重修本',
    summary: '本支始祖德渊公，明永乐年间迁居姑苏胥口，以耕读立家、敦睦乡里为本，历四世而支派繁衍。',
    motto: '耕读传家久，诗书继世长',
    poem: '德泽承先绪文光启后贤',
    firstGen: 1,
    generationNote: '自始祖起用德字辈。',
    branchIds: ['p2'],
    rules: '一、敬祖宗，重祀典。\n二、睦宗族，恤孤寡。',
    timeline: [{ date: '1412', title: '迁徙姑苏', note: '始祖定居胥口。', page: 1 }],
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
      bio: '明初迁居苏州胥口。',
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
      bio: '长房祖，迁居会稽。',
      partners: [],
      page: 1,
      review: '待核原页1',
      vital: { birthDate: '1415', deathDate: '1485', calendar: '公历', burial: '会稽北坡' },
      privateNote: '二世内部备注ABC',
    },
    {
      id: 'p3',
      name: '林澤明',
      gen: 2,
      sex: '男',
      parent: 'p1',
      rank: '次子',
      bio: '二房祖，迁居泉州。',
      partners: [],
      page: 2,
      review: '',
    },
    {
      id: 'p4',
      name: '林承礼',
      gen: 3,
      sex: '男',
      parent: 'p2',
      rank: '长子',
      bio: '三世在世测试。',
      partners: [],
      page: 2,
      review: '',
      living: true,
    },
    {
      id: 'p5',
      name: '林承义',
      gen: 3,
      sex: '男',
      parent: 'p3',
      rank: '长子',
      bio: '三世支脉。',
      partners: [],
      page: 2,
      review: '',
    },
  ],
  relations: [{ from: 'p2', to: 'p1', type: 'father', note: '谱载长房', page: 1, pending: false }],
  atlas: {
    places: [
      { id: 'pl1', name: '遷徙祖地', region: '廣東潮州', former: '光州固始', lat: 23.66, lon: 116.63, evidence: '谱载', date: '1412', note: '南迁起点', pages: [1], people: ['p1', 'p2'] },
      { id: 'pl2', name: '姑苏旧居', region: '江苏苏州', former: '', lat: 31.3, lon: 120.6, evidence: '谱载', date: '', note: '', pages: [], people: [] },
      { id: 'pl3', name: '会稽北坡', region: '浙江绍兴', former: '', lat: 30.0, lon: 120.58, evidence: '谱载', date: '', note: '', pages: [], people: [] },
      { id: 'pl4', name: '南安东山', region: '福建泉州', former: '', lat: 24.96, lon: 118.39, evidence: '谱载', date: '', note: '', pages: [], people: [] },
      { id: 'pl5', name: '固始祖籍', region: '河南固始', former: '', lat: 32.18, lon: 115.66, evidence: '谱载', date: '', note: '', pages: [], people: [] },
      { id: 'pl6', name: '新安旧宅', region: '安徽黄山', former: '', lat: 29.71, lon: 118.33, evidence: '谱载', date: '', note: '', pages: [], people: [] },
    ],
    routes: [
      { from: 'pl5', to: 'pl2', kind: 'settle' },
      { from: 'pl2', to: 'pl3', kind: 'branch' },
      { from: 'pl2', to: 'pl4', kind: 'branch' },
      { from: 'pl4', to: 'pl1', kind: 'settle' },
    ],
    articles: [{ id: 'ar1', title: '澤宏公傳', person: 'p2', date: '1485', note: '先贤传记正文。', pages: [1] }],
    events: [{ id: 'ev1', title: '合建義倉', person: 'p2', date: '1460', note: '三房共捐。', pages: [2] }],
  },
}

const dataDir = mkdtempSync(join(tmpdir(), 'jiapu-mobile-e2e-'))
const familyPass = 'family-pass-123456'
const adminPass = 'admin-pass-654321'

const server = spawn(process.execPath, ['server.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    HOST_IP: '127.0.0.1',
    PORT: '0',
    JIAPU_DUAL_AUTH: '1',
    BOOK_PASSWORD: familyPass,
    ADMIN_PASSWORD: adminPass,
    VIEWER_NAME: 'guest',
    VIEWER_PASSWORD: 'guest-pass-999999',
    DATA_DIR: dataDir,
  },
})

async function assertNoOverflow(page, label) {
  const { scrollW, innerW, culprits } = await page.evaluate(() => {
    const innerW = window.innerWidth
    const scrollW = document.documentElement.scrollWidth
    const culprits = []
    if (scrollW > innerW + 1) {
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.right > innerW + 2) {
          culprits.push(`${el.tagName}.${el.className?.toString?.().slice(0, 30) || ''}(r=${Math.round(r.right)}/${innerW})`)
          if (culprits.length >= 5) break
        }
      }
    }
    return { scrollW, innerW, culprits }
  })
  assert.ok(
    scrollW <= innerW + 1,
    `[${label}] 手机端出现横向溢出：scrollWidth=${scrollW} > innerWidth=${innerW}，疑似元素：${culprits.join(', ')}`,
  )
}

async function shot(page, name) {
  if (!shotDir) return
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shotDir, name) })
}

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
  assert.equal(seedRes.status, 200)

  browser = await chromium.launch({ executablePath: detectChrome() })
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const text = m.text()
      const loc = m.location()?.url || ''
      if (loc.endsWith('/api/login') && text.includes('401')) return
      errors.push(`console.error: ${text} @ ${loc}`)
    }
  })
  page.on('dialog', (d) => d.accept())
  page.setDefaultTimeout(10000)

  // 模拟微信旧版内核
  await page.addInitScript(() => {
    delete Map.prototype.getOrInsertComputed
    delete WeakMap.prototype.getOrInsertComputed
    delete Array.prototype.findLast
  })

  const by = (t) => page.getByText(t, { exact: true }).first()

  // 场景 1：手机登录、族人端权限校验与切换管理端
  await page.goto(url, { waitUntil: 'networkidle' })
  assert.match(page.url(), /\/login$/)
  await assertNoOverflow(page, '登录页')
  await page.locator('#password').fill(familyPass)
  await page.locator('#submitBtn').click()
  await page.waitForURL(url + '/')
  await page.getByText('清河林氏宗谱').first().waitFor()
  assert.equal(await page.getByRole('button', { name: '修谱管理' }).count(), 0)
  // 族人端提交 1 条补录建议（便于管理端验证手机导航角标）
  await page.getByRole('button', { name: '族人名录' }).click()
  await page.getByRole('button', { name: '提交补录建议' }).click()
  await page.getByPlaceholder('如 三房某人 / 联系电话').fill('手机测试人')
  await page.getByPlaceholder(/说明需更正/).fill('手机端提交的纠错建议')
  await page.getByRole('button', { name: '提交建议' }).click()
  await page.getByText(/已提交/).waitFor()
  await page.getByRole('button', { name: '返回' }).click()
  // 退出切换管理修谱
  await page.getByTitle('切换主题').click()
  await page.getByRole('button', { name: /退出登录/ }).click()
  await page.waitForURL(/\/login$/)
  await page.getByRole('tab', { name: '管理修谱' }).click()
  await page.locator('#password').fill(adminPass)
  await page.locator('#submitBtn').click()
  await page.waitForURL(url + '/')
  await page.getByRole('button', { name: '修谱管理' }).waitFor()
  console.log('✓ 场景 1：手机登录、族人投稿与切换管理端通过')

  // 场景 2：手机首页卷首与编辑简介
  await assertNoOverflow(page, '首页卷首')
  await shot(page, 'm-01-home.png')
  await by('编辑简介').click()
  await assertNoOverflow(page, '编辑简介抽屉')
  await page.locator('dialog form input').first().fill('江南清河堂手机修订版')
  await page.getByRole('button', { name: '保存简介' }).click()
  await page.getByText('江南清河堂手机修订版').waitFor()
  console.log('✓ 场景 2：手机首页卷首与编辑简介通过')

  // 场景 3：手机世系树、世代联动平移与查亲缘
  await page.getByRole('button', { name: '世系图谱' }).click()
  await page.getByText('林德渊').first().waitFor()
  await assertNoOverflow(page, '世系树')
  await shot(page, 'm-02-tree.png')
  await by('林德渊').click()
  await assertNoOverflow(page, '族人详情抽屉')
  await by('编辑').click()
  await page.locator('dialog form input[type=number]').first().fill('2')
  await page.getByText(/同步调整其 4 位后代的世代/).waitFor()
  await by('保存族人').click()
  await page.locator('dialog').getByText('第二世').first().waitFor()
  await page.locator('dialog').getByText('查亲缘', { exact: true }).click()
  await assertNoOverflow(page, '查亲缘抽屉')
  await page.locator('dialog button[aria-label="关闭"]').click().catch(() => page.keyboard.press('Escape'))
  console.log('✓ 场景 3：手机世系树、世代平移与查亲缘通过')

  // 场景 4：手机扇形谱双视角
  await page.getByRole('button', { name: '切换到扇形谱' }).click()
  await page.getByText('后代谱').waitFor()
  await assertNoOverflow(page, '扇形谱-后代')
  await shot(page, 'm-03-fan.png')
  await page.getByRole('button', { name: '同辈均分' }).click()
  await page.getByRole('button', { name: '先祖谱' }).click()
  await assertNoOverflow(page, '扇形谱-先祖')
  console.log('✓ 场景 4：手机扇形谱双视角通过')

  // 场景 5：手机原谱阅览、书签、本页族人与全屏对照校对
  await page.getByRole('button', { name: '原谱阅览' }).click()
  await page.locator('.folioBinding canvas').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(1000)
  await assertNoOverflow(page, '原谱阅览')
  const readerText = await page.locator('body').innerText()
  assert.ok(!readerText.includes('页面读取失败'), '手机端原谱读取失败')
  const hasInk = await page.evaluate(() => {
    const c = document.querySelector('.folioBinding canvas')
    if (!c || !c.width || !c.height) return false
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let dark = 0
    for (let i = 0; i < data.length; i += 40) {
      if (data[i] < 100 && data[i + 1] < 100 && data[i + 2] < 100) dark++
    }
    return dark > 20
  })
  assert.equal(hasInk, true, '手机端原谱画布未渲染出文字')
  await shot(page, 'm-04-reader.png')
  // 打开族人详情 -> 同屏对照校对（手机下全屏覆盖面板）
  await page.getByRole('button', { name: '族人名录' }).click()
  await by('林澤宏').click()
  await by('同屏对照校对').click()
  await page.locator('.proofPanel').waitFor({ state: 'visible' })
  await assertNoOverflow(page, '手机对照校对面板')
  await page.getByRole('button', { name: '关闭校对栏' }).click()
  console.log('✓ 场景 5：手机原谱阅览、画布渲染与全屏对照校对通过')

  // 场景 6：手机族人名录与繁简检索
  await page.getByRole('button', { name: '族人名录' }).click()
  await assertNoOverflow(page, '族人名录')
  await page.locator('input[type=search]').last().fill('泽宏')
  await page.getByText('林澤宏').first().waitFor()
  console.log('✓ 场景 6：手机族人名录与繁简检索通过')

  // 场景 7：手机迁徙地图与繁简搜索
  await page.goto(url + '/#map', { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '遷徙祖地' }).waitFor()
  await assertNoOverflow(page, '迁徙地图')
  await shot(page, 'm-05-map.png')
  await page.getByLabel('查找迁徙地点').fill('广东')
  await page.getByRole('heading', { name: '遷徙祖地' }).waitFor()
  console.log('✓ 场景 7：手机迁徙地图与繁简检索通过')

  // 场景 8：手机人物纪传、个人纪传页与照片灯箱
  await page.goto(url + '/#stories', { waitUntil: 'networkidle' })
  await assertNoOverflow(page, '人物纪传列表')
  await page.getByPlaceholder(/检索篇名/).fill('泽宏')
  await page.getByText('澤宏公傳').first().waitFor()
  await page.getByRole('button', { name: /林澤宏/ }).first().click()
  await page.getByText('1415').first().waitFor()
  await assertNoOverflow(page, '个人纪传页')
  const tinyWebp = Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=', 'base64')
  await by('编辑纪传').click()
  await page.locator('dialog input[type=file]').setInputFiles({ name: 'p.webp', mimeType: 'image/webp', buffer: tinyWebp })
  await page.waitForTimeout(300)
  await by('保存纪传').click()
  await page.getByRole('button', { name: '放大照片' }).click()
  await page.locator('dialog.bioLightbox').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '关闭照片' }).click()
  console.log('✓ 场景 8：手机人物纪传与照片灯箱通过')

  // 场景 9：手机家族大事记
  await page.goto(url + '/#chronicle', { waitUntil: 'networkidle' })
  await assertNoOverflow(page, '家族大事记')
  await page.getByPlaceholder(/查找年代/).fill('义仓')
  await page.getByText('合建義倉').first().waitFor()
  console.log('✓ 场景 9：手机家族大事记通过')

  // 场景 10：手机族谱概览与打印谱书
  await page.getByRole('button', { name: '族谱概览' }).click()
  await page.getByText('打印谱书').first().waitFor()
  await assertNoOverflow(page, '族谱概览')
  await page.getByRole('button', { name: '打印谱书' }).click()
  await page.getByText('逐世世系表').first().waitFor()
  await assertNoOverflow(page, '手机打印谱书')
  await page.getByLabel('起始世代').selectOption('3')
  await page.getByLabel('结束世代').selectOption('3')
  await page.getByText(/第三世至第三世/).waitFor()
  await shot(page, 'm-06-print.png')
  await page.getByRole('button', { name: '返回' }).click()
  console.log('✓ 场景 10：手机族谱概览与打印谱书通过')

  // 场景 11：手机修谱管理全流程（角标、审核、追加导入、版本对比、清空旧版）
  await page.locator('.navBadge').waitFor()
  assert.equal((await page.locator('.navBadge').innerText()).trim(), '1')
  await page.getByRole('button', { name: '修谱管理' }).click()
  await assertNoOverflow(page, '修谱管理')
  await shot(page, 'm-07-manage.png')
  await page.getByRole('button', { name: '采纳', exact: true }).first().click()
  await page.waitForTimeout(400)
  assert.equal(await page.locator('.navBadge').count(), 0)
  const appendCsv = ['编号,姓名,世代,性别,上代编号,排行,生平', 'p6,林文博,5,男,p4,长子,手机追加测试'].join('\n')
  await page.locator('[type=file]').setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(appendCsv) })
  await page.getByText(/引用了当前族谱中的已有上代/).waitFor()
  await page.getByRole('button', { name: '追加记录' }).click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: '修谱管理' }).click()
  await page.getByRole('button', { name: '对比差异' }).first().click()
  await page.waitForTimeout(300)
  await assertNoOverflow(page, '手机版本对比')
  await page.getByRole('button', { name: /清空旧版本/ }).click()
  await page.waitForTimeout(400)
  assert.equal(await page.getByRole('button', { name: /^删除第 \d+ 版$/ }).count(), 0)
  console.log('✓ 场景 11：手机修谱管理全流程通过')

  // 场景 12：375×667 小屏遍历 + 三主题切换 + 退出登录
  await page.setViewportSize({ width: 375, height: 667 })
  for (const label of ['族谱简介', '世系图谱', '族人名录', '族谱概览', '修谱管理']) {
    await page.getByRole('button', { name: label }).click()
    await page.waitForTimeout(200)
    await assertNoOverflow(page, `小屏375-${label}`)
  }
  for (const tName of ['星图', '暗色', '水墨']) {
    await page.getByTitle('切换主题').click()
    await page.locator('dialog').getByText(tName, { exact: true }).click()
    await page.waitForTimeout(150)
  }
  await page.getByTitle('切换主题').click()
  await page.getByRole('button', { name: /退出登录/ }).click()
  await page.waitForURL(/\/login$/)
  console.log('✓ 场景 12：375×667 小屏全站遍历、三主题与退出登录通过')

  assert.deepEqual(errors, [], '手机端全场景存在运行时报错：' + errors.join('; '))
  await ctx.close()
  console.log('\n🎉 手机端 12 大全场景触控端到端测试零报错通过！')
} finally {
  await browser?.close()
  server.kill()
  rmSync(dataDir, { recursive: true, force: true })
}
