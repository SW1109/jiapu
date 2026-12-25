import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { sample } from '../src/imports.mjs'
const dir = mkdtempSync(join(tmpdir(), 'genealogy-browser-'))
const server = spawn(process.execPath, ['server.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    HOST_IP: '127.0.0.1',
    PORT: '0',
    BOOK_PASSWORD: '',
    READ_ONLY: '0',
    DATA_DIR: dir,
  },
})
let browser
try {
  const [out] = await once(server.stdout, 'data')
  const url = out.toString().trim().split(' ').at(-1)
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  page.setDefaultTimeout(6000)
  const by = (t) => page.getByText(t, { exact: true }).first()
  await page.goto(url)
  await by('修谱管理').click()
  await page.locator('[type=file]').setInputFiles({
    name: 'test.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(sample),
  })
  await by('确认导入').click()
  await by('陈云').click()
  await by('添加子女').click()
  await page.locator('form input').first().fill('测试条目')
  await by('保存族人').click()
  await by('测试条目').waitFor()
  await by('编辑').click()
  await page.locator('form input').first().fill('修改条目')
  await by('保存族人').click()
  await by('修改条目').waitFor()
  await by('删除此条目').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  await by('修谱管理').click()
  await by('恢复').click()
  await by('修改条目').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  const changeTheme = async (theme) => {
    await page.getByTitle('切换主题').click()
    await page
      .locator('dialog')
      .getByTitle(theme + '主题')
      .click()
  }
  await changeTheme('星图')
  await page.waitForSelector('html[data-theme="sky"]')
  await page.reload()
  await page.waitForSelector('html[data-theme="sky"] .plaque')
  assert.equal(await page.locator('html').evaluate((el) => getComputedStyle(el).colorScheme), 'light')
  assert.equal(
    await page
      .locator('.portrait')
      .first()
      .evaluate((el) => getComputedStyle(el).filter),
    'none',
  )
  await by('修改条目').click()
  await page.locator('summary').click()
  assert.equal(await page.locator('details .list button').count(), 2)
  await page.keyboard.press('Escape')
  await changeTheme('暗色')
  await page.reload()
  await page.waitForSelector('html[data-theme="dark"] .plaque')
  assert.equal(await page.locator('html').evaluate((el) => getComputedStyle(el).colorScheme), 'dark')
  await page.getByTitle('查亲缘').click()
  await page.getByLabel('查找终点').fill('修改条目')
  await page.locator('.picker .choices button').click()
  assert.equal(await page.locator('.kinPath button').count(), 3)
  assert.match(await page.locator('.kin h3').innerText(), /直系.*2 代/)
  await page.locator('.kinPath button').nth(1).click()
  await page.getByTitle('返回亲缘路径').click()
  await by('交换两人').click()
  assert.match(await page.locator('.kinPath button').first().innerText(), /修改条目/)
  await page.keyboard.press('Escape')
  await by('族谱概览').click()
  await page.locator('.checks button').filter({ hasText: '未关联上代' }).click()
  assert.equal(await page.locator('.list button').count(), 1)
  await by('重置').click()
  await page.getByLabel('筛选支系').selectOption('A1')
  await page.getByLabel('筛选世代').selectOption('2')
  assert.equal(await page.locator('.list button').count(), 1)
  const download = page.waitForEvent('download')
  await by('导出名录').click()
  const csv = readFileSync(await (await download).path(), 'utf8')
  assert.ok(csv.includes('陈云') && !csv.includes('修改条目'))
  await by('陈云').click()
  await by('编辑').click()
  await page.getByLabel('待核对说明').fill('核实谱页')
  await by('保存族人').click()
  await page.locator('.review').waitFor()
  await page.keyboard.press('Escape')
  await by('修谱管理').click()
  await page.locator('.manage button').filter({ hasText: '待核对 1' }).click()
  await by('陈云').click()
  await by('已核对').click()
  await page.locator('dialog .review').waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await page.locator('.list .empty').waitFor()
  await by('世系图谱').click()
  await changeTheme('水墨')
  await page.waitForSelector('html[data-theme="ink"] .plaque')
  for (const width of [320, 360, 390, 768, 881, 1024, 1131, 1341, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    assert.ok(
      await page
        .locator('header, .brand, nav, .treeActions, .tools')
        .evaluateAll((els) =>
          els.every(
            (el) =>
              el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1,
          ),
        ),
      '导航栏溢出 ' + width,
    )
  }
  await page.getByTitle('暗色主题').click()
  await page.waitForSelector('html[data-theme="dark"] .plaque')
  await by('族谱简介').click()
  await by('编辑简介').click()
  await page.locator('form').getByLabel('族谱简介').fill('测试谱的编纂沿革')
  await page.getByLabel('字辈诗').fill('甲乙丙丁')
  await page.getByLabel('首字对应世代').fill('1')
  await page.getByLabel('修谱沿革').fill('清初 | 建村 | 口述')
  await page.getByLabel('家规家训').fill('勤俭')
  await page.locator('.introEdit summary').filter({ hasText: '选取谱载房支' }).click()
  await page.locator('.rootOption input').first().check()
  await by('保存简介').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.reload()
  await by('测试谱的编纂沿革').waitFor()
  await page.locator('.poem button').nth(1).click()
  assert.equal(await page.getByLabel('筛选世代').inputValue(), '2')
  await by('族谱简介').click()
  await page.locator('.clanBlock button').first().click()
  await page.getByTitle('扇形谱').click()
  assert.ok((await page.locator('.fanSegment').count()) >= 2)
  // The center of the segment's bounding box sits in the hole of a single-child ring.
  const chart = await page.locator('.fanArt > svg').boundingBox()
  await page.mouse.click(chart.x + chart.width/2, chart.y + chart.height*(330-145)/600)
  assert.equal(await page.locator('.fanSegment').first().getAttribute('aria-pressed'),'true')
  await page.getByTitle('世系树').click()
  await page.locator('.plaque').first().waitFor()
  await by('族谱概览').click()
  await page.locator('.sexChart button').nth(1).click()
  assert.equal(await page.getByLabel('录入性别').inputValue(), '女')
  const viewer = spawn(process.execPath, ['server.mjs'], {
    windowsHide: true,
    env: {
      ...process.env,
      HOST_IP: '127.0.0.1',
      PORT: '0',
      DATA_DIR: dir,
      READ_ONLY: '1',
      BOOK_PASSWORD: '',
    },
  })
  try {
    const [data] = await once(viewer.stdout, 'data')
    await page.goto(data.toString().trim().split(' ').at(-1))
    await page.setViewportSize({ width: 360, height: 740 })
    await by('测试谱的编纂沿革').waitFor()
    assert.equal(await page.getByText('编辑简介').count(), 0)
    await by('族谱概览').click()
    await by('全部名录').click()
    assert.equal(await page.getByText(/修谱管理|导出名录|新增族人/).count(), 0)
    await by('陈云').click()
    await page.locator('dialog').getByText('查亲缘').click()
    await page.getByLabel('查找终点').fill('A1')
    await page.locator('.picker .choices button').first().click()
    assert.equal(await page.locator('.kinPath button').count(), 2)
  } finally {
    viewer.kill()
  }
  assert.deepEqual(errors, [])
  console.log('导入、编辑、删除、回滚、查亲缘、概览、核查、筛选导出及三主题响应式测试通过。')
} finally {
  await browser?.close()
  server.kill()
}
