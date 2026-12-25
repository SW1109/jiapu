import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { sample, textRows } from '../src/imports.mjs'
const data = mkdtempDisposableSync(join(tmpdir(), 'relations-'))
const server = spawn(process.execPath, ['server.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    HOST_IP: '127.0.0.1',
    PORT: '0',
    READ_ONLY: '0',
    BOOK_PASSWORD: '',
    DATA_DIR: data.path,
  },
})
let browser
try {
  const [out] = await once(server.stdout, 'data')
  const url = out.toString().trim().split(' ').at(-1)
  const rows = textRows(sample)
  rows[0].partners = [{ kind: '配', name: '赵兰', page: 2, bio: '测试记载' }]
  const post = async (book, rev) =>
    fetch(url + '/api/book', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev, book }),
    })
  const get = async () => fetch(url + '/api/book').then((r) => r.json())
  const book = { title: '关系测试', rows, sourcePages: 3 }
  assert.equal((await post(book, 0)).status, 200)
  assert.equal(
    (await post({ ...book, relations: [{ from: 'A1', to: 'A2', type: 'mother' }] }, 1)).status,
    400,
  )
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => {
    if (d.type() !== 'confirm') errors.push(d.message())
    d.accept()
  })
  page.setDefaultTimeout(4500)
  const drawer = page.locator('dialog')
  const click = (name) => drawer.getByRole('button', { name, exact: true }).click()
  const go = (name) => page.locator('nav').getByText(name).click()
  const select = async (id) => {
    await drawer.getByLabel('查找关联族人').fill(id)
    await drawer.locator('.choices button').first().click()
  }
  const setConfirmed = () => drawer.getByRole('checkbox').check()
  const saved = async () => {
    await click('保存关系')
    await drawer.locator('.profile').waitFor()
  }
  const fit = async () => assert.ok(await drawer.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  const close = () => page.keyboard.press('Escape')
  await page.goto(url)
  await go('族人名录')
  await page.locator('.list').getByText('陈远山', { exact: true }).click()
  await click('关联配偶档案')
  await click('新建独立档案')
  await setConfirmed()
  await saved()
  const res = await get()
  assert.deepEqual(res.book.rows.slice(0, 2), rows)
  const spouse = res.book.rows[2]
  assert.equal(spouse.bio, '测试记载')
  assert.equal(spouse.page, 2)
  assert.equal(res.book.relations.length, 1)
  await drawer.getByText(/已关联 · 赵兰/).waitFor()
  assert.equal(await drawer.getByText('关联配偶档案').count(), 0)
  await drawer.locator('.relative').click()
  await drawer.locator('.relative').getByText('陈远山', { exact: true }).waitFor()
  await close()
  await page.setViewportSize({ width: 320, height: 740 })
  await page.locator('.list').getByText('陈云').click()
  await click('登记亲属')
  await drawer.getByLabel('关系类型').selectOption('mother')
  await select(spouse.id)
  await drawer.getByLabel('来源页码').fill('3')
  await drawer.getByLabel('关系依据').fill('核对手稿')
  await fit()
  if (process.env.CAPTURE_RELATIONS) await page.screenshot({ path: 'tmp/relations-create.png' })
  await saved()
  await drawer.getByText('关系待核对').waitFor()
  await fit()
  await click('查亲缘')
  await click('生亲')
  await drawer.getByLabel('查找终点').fill(spouse.id)
  await drawer.locator('.choices button').click()
  await drawer.getByText(/未能连通/).waitFor()
  await close()
  await go('族谱概览')
  await page.locator('.checks button').filter({ hasText: '关系待核对' }).click()
  assert.equal(await page.locator('.sheet .list button').count(), 2)
  await page.locator('.list').getByText('陈云').click()
  await drawer.getByTitle('编辑关系').click()
  await setConfirmed()
  await saved()
  assert.equal(await page.locator('.sheet .list button').count(), 0)
  await click('登记亲属')
  await select('A1')
  await setConfirmed()
  await saved()
  await fit()
  await click('查亲缘')
  await click('生亲')
  await drawer.getByLabel('查找终点').fill(spouse.id)
  await drawer.locator('.choices button').click()
  await drawer.locator('.kinPath').getByText('生母').waitFor()
  await drawer.locator('.kinPath button').last().click()
  await drawer.getByTitle('返回亲缘路径').click()
  assert.equal(await drawer.locator('.relationModes [aria-pressed=true]').innerText(), '生亲')
  await click('全部亲属')
  await fit()
  if (process.env.CAPTURE_RELATIONS) await page.screenshot({ path: 'tmp/relations-path.png' })
  await close()
  await page.reload()
  await go('族人名录')
  await page.locator('.list').getByText('赵兰', { exact: true }).click()
  await drawer.locator('article').filter({ hasText: '陈云' }).getByTitle('编辑关系').click()
  assert.equal(await drawer.getByLabel('关系类型').inputValue(), '-mother')
  await click('解除关系')
  await drawer.locator('.profile').waitFor()
  const end = await get()
  assert.equal(end.book.relations.length, 2)
  assert.deepEqual(end.book.rows, res.book.rows)
  assert.deepEqual(errors, [])
  console.log('独立配偶、双向编辑、待核对统计、双亲路径、手机布局和解除关系通过。')
} finally {
  await browser?.close()
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit')
    server.kill()
    await stopped
  }
  data.remove()
}
