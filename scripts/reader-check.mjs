import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { sample, textRows } from '../src/imports.mjs'

// Page colors identify the spread. The black mark in each top left corner detects mirroring.
function fixture() {
  const colors = ['1 0 0', '0 1 0', '0 0 1', '0 1 1', '1 0 1']
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 5 /Kids [3 0 R 5 0 R 7 0 R 9 0 R 11 0 R] >>',
  ]
  for (const color of colors) {
    const stream = color + ' rg 0 0 300 400 re f\n0 g 30 300 30 60 re f\n'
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

const data = mkdtempDisposableSync(join(tmpdir(), 'family-reader-'))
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
  const page = await browser.newPage({ hasTouch: true })
  // A folded page can rotate. A negative determinant means its contents were reflected.
  await page.addInitScript(() => {
    window.mirroredPages = 0
    const drawImage = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      if (this.canvas.matches('.folioBinding canvas') && image instanceof HTMLCanvasElement) {
        const { a, b, c, d } = this.getTransform()
        if (a * d - b * c < 0) window.mirroredPages++
      }
      return drawImage.call(this, image, ...args)
    }
  })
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
        const color = (x, y) =>
          Array.from(canvas.getContext('2d').getImageData(x * canvas.width, y * canvas.height, 1, 1).data)
            .slice(0, 3)
            .map((v) => Number(v > 150))
            .join('')
        const upright = (x, w) => color(x + 0.15 * w, 0.2) === '000' && color(x + 0.85 * w, 0.2) !== '000'
        if (color(0.25, 0.5) !== a || color(0.75, 0.5) !== b) return false
        return a === b ? upright(0, 1) : upright(0, 0.5) && upright(0.5, 0.5)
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
  const canvas = page.locator('.folioBinding canvas')
  const rect = await canvas.boundingBox()
  await page.mouse.move(rect.x + 12, rect.y + rect.height - 15)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width * 0.43, rect.y + rect.height - 30, { steps: 6 })
  await page.mouse.up()
  await current(3)
  await colors('011', '001')
  // A jump within the current spread must supersede the pending turn to page 5.
  await button('下一页').click()
  await button('目录与书签').click()
  await page.locator('.folioMenu').getByText('谱系').click()
  await current(4)
  await button('目录与书签').click()
  await page.waitForTimeout(800) // Let any stale animation finish before checking both states.
  assert.equal(await page.getByLabel('页码', { exact: true }).inputValue(), '4')
  assert.ok(await page.locator('.folioMenu').isVisible())
  await colors('011', '001')
  await button('关闭面板').click()
  await button('添加书签').click()
  await button('下一页').click()
  await current(5)
  assert.ok(await button('下一页').isDisabled())
  await button('目录与书签').click()
  await page.locator('.folioMenu').getByText('第 4 页').click()
  await current(4)
  // Interrupt a reflected fold mid-paint. Its clip, transform and frame lock must all be released.
  await go(1)
  await colors('010', '100')
  await canvas.evaluate((el) => {
    const ctx = el.getContext('2d')
    ctx.clip = () => {
      delete ctx.clip
      throw Error('模拟翻页绘制中断')
    }
  })
  await button('下一页').click()
  await current(3)
  assert.ok(await canvas.evaluate((el) => !Object.hasOwn(el.getContext('2d'), 'clip')))
  await colors('011', '001')
  await button('右起阅读，切至左起').click()
  await colors('001', '011')
  await page.keyboard.press('ArrowLeft')
  await current(1)
  await colors('100', '010')
  // Browser takes over a drag, so pointerup lands outside the canvas.
  await page.mouse.move(rect.x + rect.width - 12, rect.y + 15)
  await page.mouse.down()
  await canvas.evaluate((el) => {
    el.addEventListener('pointermove', (e) => el.releasePointerCapture(e.pointerId), { once: true })
  })
  await page.mouse.move(rect.x + rect.width * 0.65, rect.y + 30)
  await page.mouse.move(0, 0)
  await page.mouse.up()
  await page.keyboard.press('ArrowRight')
  await current(3)
  await colors('001', '011')
  await go(1)
  await colors('100', '010')
  await button('下一页').dblclick()
  await current(5)
  await go(1)
  await colors('100', '010')
  await button('下一页').click()
  await page.waitForTimeout(100)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.waitForTimeout(650)
  assert.equal(await page.getByLabel('页码', { exact: true }).inputValue(), '1')
  await colors('100', '010')
  await page.setViewportSize({ width: 320, height: 720 })
  await colors('100', '100')
  // Touch the same corner in both bindings. Its direction changes with the binding.
  const single = await canvas.boundingBox()
  const corner = { x: single.width * 0.8, y: single.height * 0.2 }
  await canvas.tap({ position: corner })
  await current(2)
  await colors('010', '010')
  await button('左起阅读，切至右起').click()
  await canvas.tap({ position: corner })
  await current(1)
  await colors('100', '100')
  await button('右起阅读，切至左起').click()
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
  assert.equal(await page.evaluate(() => window.mirroredPages), 0, '翻页时出现了镜像的原谱内容')
  assert.deepEqual(errors, [])
  console.log(
    '连续翻页、拖页中断、切换目录、绘制恢复、文字方向、书签、族人、末页、单双页、缩放、全屏及减少动画测试通过。',
  )
} finally {
  await browser?.close()
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit')
    server.kill()
    await stopped
  }
  data.remove()
}
