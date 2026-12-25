import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { exportGedcom } from '../src/gedcom.mjs'

function detectChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean)
  const found = candidates.find((p) => existsSync(p))
  if (!found) throw Error('未找到 Chrome，请设置 CHROME_PATH')
  return found
}

const dir = mkdtempSync(join(tmpdir(), 'jiapu-features-'))
const adminPass = randomBytes(12).toString('hex')
const familyPass = randomBytes(12).toString('hex')

const server = spawn(process.execPath, ['server.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    HOST_IP: '127.0.0.1',
    PORT: '0',
    DATA_DIR: dir,
    JIAPU_DUAL_AUTH: '1',
    ADMIN_PASSWORD: adminPass,
    BOOK_PASSWORD: familyPass,
    READ_ONLY: '0',
  },
})

let browser
try {
  const [out] = await once(server.stdout, 'data')
  const url = out.toString().trim().split(' ').at(-1)
  browser = await chromium.launch({ executablePath: detectChrome() })

  const basic = (name, pass) => 'Basic ' + Buffer.from(name + ':' + pass).toString('base64')
  const adminCtx = await browser.newContext({
    extraHTTPHeaders: { Authorization: basic('admin', adminPass) },
    viewport: { width: 1280, height: 860 },
  })
  const page = await adminCtx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  page.setDefaultTimeout(8000)
  const by = (t) => page.getByText(t, { exact: true }).first()

  // 1. 导入 CSV 测试谱（含繁体姓氏与生卒墓葬）
  const csv = [
    '编号,姓名,世代,性别,上代编号,排行,配偶,生平,字号,籍贯,出生日期,卒年,历法,墓葬',
    'T1,陳遠山,1,男,,始祖,趙氏,第一代祖,明遠,杭州,1900-01-01,1975,公历,祖山',
    'T2,陳明華,2,男,T1,长子,林芳,在世详记,,杭州,1970-05-01,,公历,',
    'T3,陳隱名,2,女,T1,长女,,绝密生平,,杭州,,,,',
  ].join('\n')
  await page.goto(url)
  // 0. 校验空库首页“导入族谱”与“新增族人”按钮水平对齐且等高
  const importBtnBox = await page.locator('.emptyActions button').nth(0).boundingBox()
  const addBtnBox = await page.locator('.emptyActions button').nth(1).boundingBox()
  assert.ok(importBtnBox && addBtnBox, '空态按钮应正常渲染')
  assert.ok(Math.abs(importBtnBox.y - addBtnBox.y) <= 1, '空态按钮应水平对齐')
  assert.ok(Math.abs(importBtnBox.height - addBtnBox.height) <= 1, '空态按钮应等高')

  await by('修谱管理').click()
  await page.locator('[type=file]').setInputFiles({
    name: 'features.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await by('确认导入').click()

  // 1.5 校验名录下拉框已使用同主题 base-select，且随主题切换配色
  await by('族人名录').click()
  const lightStyle = await page.locator('.filters select').first().evaluate((el) => {
    const s = getComputedStyle(el)
    return { appearance: s.appearance, bg: s.backgroundColor, color: s.color }
  })
  assert.equal(lightStyle.appearance, 'base-select')
  await page.getByTitle('暗色主题').click()
  await page.waitForSelector('html[data-theme="dark"]')
  await page.waitForFunction(
    (prevBg) => getComputedStyle(document.querySelector('.filters select')).backgroundColor !== prevBg,
    lightStyle.bg,
  )
  const darkStyle = await page.locator('.filters select').first().evaluate((el) => {
    const s = getComputedStyle(el)
    return { appearance: s.appearance, bg: s.backgroundColor, color: s.color }
  })
  assert.equal(darkStyle.appearance, 'base-select')
  assert.notEqual(darkStyle.bg, lightStyle.bg, '暗色主题下拉框背景应随主题切换')
  await page.getByTitle('水墨主题').click()
  await by('世系图谱').click()

  // 2. 世系树可见配偶摘要 & 切换先祖扇形谱
  await page.locator('.partnerBrief').first().waitFor()
  assert.match(await page.locator('.partnerBrief').first().textContent(), /趙氏/)
  await by('扇形谱').click()
  await by('先祖谱').click()
  await by('暂无已关联的谱系上代或生亲').waitFor()

  // 3. 繁简检索 + 编辑隐私标记、内部备注与核对留痕
  const search = page.getByPlaceholder('搜索族人姓名')
  await search.fill('陈明华')
  await page.locator('.results').getByText('陳明華').first().click()
  await by('编辑').click()
  await page.getByLabel('待核对说明').fill('生年待再查')
  await page.getByLabel('在世族人（开启在世保护时对只读端脱敏）').check()
  await page.getByLabel('仅管理员可见备注').fill('仅管理端可见秘密123')
  await by('保存族人').click()
  await by('在世').waitFor()
  await by('仅管理端可见秘密123').waitFor()
  await by('已核对').click()
  await page.locator('.verifiedLog summary').waitFor()
  await page.locator('.verifiedLog summary').click()
  await by('重新标为待核对').click()
  await page.locator('.review').getByText('生年待再查').waitFor()

  // 标记陳隱名為私密
  await page.keyboard.press('Escape')
  await search.fill('陈隐名')
  await page.locator('.results').getByText('陳隱名').first().click()
  await by('编辑').click()
  await page.getByLabel('标记为私密（只读端始终脱敏）').check()
  await by('保存族人').click()
  await by('私密').waitFor()
  await page.keyboard.press('Escape')

  // 4. 打印谱书预览
  await by('族谱概览').click()
  await by('打印谱书').click()
  await page.locator('.printSheet h1').waitFor()
  assert.match(await page.locator('.printSheet').textContent(), /逐世世系表/)
  // 默认开启脱敏，打印预览不应出现私密/在世原名
  const printText = await page.locator('.printSheet').textContent()
  assert.ok(!printText.includes('陳隱名'), '打印预览不应泄露私密族人')
  await by('返回').click()

  // 5. 修谱管理：开启只读共享隐私保护
  await by('修谱管理').click()
  await page.getByLabel(/保护在世族人详记/).check()
  await page.getByLabel(/隐藏校对说明与未核对关系/).check()
  await by('保存隐私设置').click()
  await page.getByRole('button', { name: '保存隐私设置' }).isDisabled()

  // 6. 历史版本差异对比 + 单条回滚（对比第 1 版，仅恢复陳隱名，保留陈明华修改）
  await page.getByText('对比差异', { exact: true }).last().click()
  await page.locator('.diffBox').waitFor()
  const diffText = await page.locator('.diffBox').textContent()
  assert.match(diffText, /陳隱名/)
  assert.match(diffText, /陳明華/)
  await page.locator('.diffItem').filter({ hasText: '陳隱名' }).getByText('仅恢复此人').click()
  await page.waitForTimeout(300)
  // 确认陈明华的最新改动仍保留在差异列表中
  assert.match(await page.locator('.diffBox').textContent(), /陳明華/)

  // 7. 只读端验证脱敏与提交纠错建议
  const familyCtx = await browser.newContext({
    extraHTTPHeaders: { Authorization: basic('family', familyPass) },
    viewport: { width: 1280, height: 860 },
  })
  const fPage = await familyCtx.newPage()
  fPage.on('pageerror', (e) => errors.push(e.message))
  await fPage.goto(url)
  const bookJson = await fPage.evaluate(async () => await (await fetch('/api/book')).text())
  assert.ok(!bookJson.includes('陳明華'), '只读接口不应包含在世族人全名')
  assert.ok(!bookJson.includes('在世详记'), '只读接口不应包含在世详记')
  assert.ok(!bookJson.includes('仅管理端可见秘密123'), '只读接口不应包含内部备注')
  await fPage.getByText('族人名录', { exact: true }).first().click()
  await fPage.getByText('提交补录建议', { exact: true }).first().click()
  await fPage.locator('dialog textarea').fill('三房补充一位族人，请核对')
  await fPage.getByText('提交建议', { exact: true }).first().click()
  await fPage.getByText('已提交，待管理员对照原谱核对处理。').waitFor()
  await familyCtx.close()

  // 8. 管理员审核采纳建议
  await page.getByText('刷新', { exact: true }).first().click()
  await page.getByText('三房补充一位族人，请核对').waitFor()
  await page.getByText('采纳', { exact: true }).first().click()
  await page.getByText('已采纳', { exact: true }).first().click()
  await page.getByText('三房补充一位族人，请核对').waitFor()

  // 9. 导入 GEDCOM 7 文件预览并确认导入
  const gedText = exportGedcom({
    title: 'GED测试谱',
    rows: [
      { id: 'G1', name: '林父', gen: 1, sex: '男', parent: '', rank: '', bio: '父亲', partners: [], review: '' },
      { id: 'G2', name: '林子', gen: 2, sex: '男', parent: 'G1', rank: '长子', bio: '子女', partners: [], review: '' },
    ],
  })
  await page.locator('[type=file]').setInputFiles({
    name: 'sample.ged',
    mimeType: 'text/plain',
    buffer: Buffer.from(gedText),
  })
  await page.getByText('导入预览 · GED测试谱').waitFor()
  await by('确认替换').click()
  await page.locator('.plaque').getByText('林父').waitFor()
  await page.locator('.plaque').getByText('林子').waitFor()

  assert.deepEqual(errors, [])
  console.log('features-check passed')
} finally {
  await browser?.close()
  server.kill()
  rmSync(dir, { recursive: true, force: true })
}
