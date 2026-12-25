import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { sample, textRows } from '../src/imports.mjs'

// A five-page PDF with distinct colors lets us verify physical page order and the final odd spread.
function fixture() {
  const colors = ['1 0 0', '0 1 0', '0 0 1', '0 1 1', '1 0 1']
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 5 /Kids [3 0 R 5 0 R 7 0 R 9 0 R 11 0 R] >>',
  ]
  for (const color of colors) {
    const stream = color + ' rg 0 0 300 400 re f\n'
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << >> /Contents ' +
        (objects.length + 2) +
        ' 0 R >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
    )
  }
  let pdf = '%PDF-1.4\n'
  const offsets = ['0000000000 65535 f ']
  for (const object of objects) {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n ')
    pdf += offsets.length - 1 + ' 0 obj\n' + object + '\nendobj\n'
  }
  return Buffer.from(
    pdf +
      'xref\n0 ' +
      offsets.length +
      '\n' +
      offsets.join('\n') +
      '\ntrailer\n<< /Size ' +
      offsets.length +
      ' /Root 1 0 R >>\nstartxref\n' +
      pdf.length +
      '\n%%EOF',
  )
}

const server = spawn(process.execPath, ['server.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    HOST_IP: '127.0.0.1',
    PORT: '0',
    READ_ONLY: '0',
    BOOK_PASSWORD: '',
    DATA_DIR: mkdtempSync(join(tmpdir(), 'family-reader-')),
  },
})
let browser
try {
  const [out] = await once(server.stdout, 'data')
  const url = out.toString().trim().split(' ').at(-1)
  const rows = textRows(sample)
  rows[1].page = 2
  const book = {
    title: '测试谱',
    rows,
    intro: {
      chapters: [
        { title: '卷首', page: 1 },
        { title: '谱系', page: 4 },
      ],
    },
  }
  const response = await fetch(url + '/api/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ book, rev: 0, pdf: fixture().toString('base64') }),
  })
  assert.equal(response.status, 200)
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  const button = (title) => page.getByTitle(title, { exact: true })
  const current = (n) =>
    page.waitForFunction((n) => document.querySelector('input[aria-label="页码"]')?.value === String(n), n)
  const colors = async (left, right) =>
    page.waitForFunction(
      ([a, b]) => {
        const canvas = document.querySelector('.folioBinding canvas')
        if (!canvas) return false
        const color = (x) =>
          Array.from(canvas.getContext('2d').getImageData(x * canvas.width, canvas.height / 2, 1, 1).data)
            .slice(0, 3)
            .map((v) => Number(v > 150))
            .join('')
        return color(0.25) === a && color(0.75) === b
      },
      [left, right],
    )
  const go = async (n) => {
    const input = page.getByLabel('页码', { exact: true })
    await input.fill(String(n))
    await input.press('Enter')
  }
  await page.goto(url)
  await page.locator('nav').getByText('原谱阅览').click()
  await colors('010', '100')
  await button('本页族人').click()
  await page.locator('.folioMenu').getByText('陈云').click()
  await page.locator('dialog').waitFor()
  await page.keyboard.press('Escape')
  await button('关闭面板').click()
  const rect = await page.locator('.folioBinding canvas').boundingBox()
  await page.mouse.move(rect.x + 12, rect.y + rect.height - 15)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width * 0.43, rect.y + rect.height - 30, { steps: 6 })
  await page.mouse.up()
  await current(3)
  await colors('011', '001')
  await button('目录与书签').click()
  await page.locator('.folioMenu').getByText('谱系').click()
  await current(4)
  await button('添加书签').click()
  await button('下一页').click()
  await current(5)
  assert.ok(await button('下一页').isDisabled())
  await button('目录与书签').click()
  await page.locator('.folioMenu').getByText('第 4 页').click()
  await current(4)
  await button('右起阅读，切至左起').click()
  await colors('001', '011')
  await page.keyboard.press('ArrowLeft')
  await current(1)
  await colors('100', '010')
  await page.setViewportSize({ width: 320, height: 720 })
  await colors('100', '100')
  await go(2)
  await colors('010', '010')
  await button('放大原谱').click()
  await button('缩小原谱').click()
  await button('切换双页').click()
  await colors('100', '010')
  assert.ok(await page.locator('.folioReader').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await button('全屏阅读').click()
  await page.keyboard.press('Escape')
  await button('全屏阅读').waitFor()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button('下一页').click()
  await current(3)
  await colors('001', '011')
  assert.deepEqual(errors, [])
  console.log('双页顺序、真实拖页、目录、书签、族人、末页、反向阅读、单页、缩放、全屏及减少动画测试通过。')
} finally {
  await browser?.close()
  server.kill()
}
