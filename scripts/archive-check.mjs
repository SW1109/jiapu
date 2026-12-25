import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { sample, textRows } from '../src/imports.mjs'

// Both test servers use the same disposable database. Neither uses the running app.
const data = mkdtempDisposableSync(join(tmpdir(), 'genealogy-archive-'))
const servers = []
async function start(readOnly) {
  const child = spawn(process.execPath, ['server.mjs'], {
    windowsHide: true,
    env: {
      ...process.env,
      HOST_IP: '127.0.0.1',
      PORT: '0',
      READ_ONLY: readOnly ? '1' : '0',
      BOOK_PASSWORD: '',
      DATA_DIR: data.path,
    },
  })
  servers.push(child)
  child.stderr.pipe(process.stderr)
  const [output] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) })
  return output.toString().trim().split(' ').at(-1)
}
async function snapshot(url) {
  const response = await fetch(url + '/api/book')
  assert.ok(response.ok)
  return response.json()
}
let browser
try {
  const writer = await start(false)
  const viewer = await start(true)
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => {
    if (d.type() !== 'confirm') errors.push(d.message())
    return d.accept()
  })

  // Generate a four-page PDF and a placeholder photo without touching the family files.
  await page.setContent(
    '<style>p{break-before:page}body{background:#617b65}</style>1<p>2</p><p>3</p><p>4</p>',
  )
  const pdf = await page.pdf()
  const photo = await page.screenshot({ clip: { x: 50, y: 50, width: 1080, height: 540 } })
  const rows = textRows(sample)
  rows[1].page = 2
  const book = {
    title: '纪传测试谱',
    rows,
    sourcePages: 4,
    intro: { timeline: [{ date: '1910', title: '创修', note: '虚构测试数据', page: 1 }] },
  }
  const initial = await fetch(writer + '/api/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rev: 0, book, pdf: pdf.toString('base64') }),
  })
  if (!initial.ok) throw Error(await initial.text())

  const by = (name) => page.getByText(name, { exact: true })
  const form = page.locator('dialog form')
  const field = (name) => form.getByLabel(name)
  async function submit(name) {
    await form.getByRole('button', { name, exact: true }).click()
    await page.locator('dialog').waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
  }
  async function associate() {
    await field('关联族人').fill('A2')
    await form.locator('.choices button').filter({ hasText: '陈云' }).click()
  }
  async function checkPage(link, n) {
    await link.click()
    await page.locator('.folioBinding canvas').waitFor()
    assert.equal(await page.getByLabel('页码', { exact: true }).inputValue(), String(n))
    await page.getByTitle('返回史料').click()
  }
  async function upload() {
    await form
      .locator('[type=file]')
      .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: photo })
    await by('更换照片').waitFor()
    assert.equal(await field('允许只读访客').isChecked(), false)
  }
  await page.goto(writer)
  await by('人物纪传').click()
  assert.equal(new URL(page.url()).hash, '#stories')
  await page.reload()
  await page.locator('.archiveCards').getByText('陈云').click()
  await by('编辑纪传').click()
  await field('字号').fill('云初')
  await field('籍贯').fill('青竹乡')
  await field('生平记载').fill('参与修谱。')
  await upload()
  await by('添加事迹').click()
  await field('事迹标题').fill('访查旧谱')
  await field('年代').fill('1930')
  await field('事迹说明').fill('查阅乡中旧谱。')
  await field('原谱页码').fill('5')
  assert.equal(await field('原谱页码').evaluate((el) => el.checkValidity()), false)
  await field('原谱页码').fill('3')
  await by('添加事迹').click()
  await field('事迹标题').last().fill('整理笔记')
  await field('年代').last().fill('民国初年')
  await form.getByTitle('上移事迹').last().click()
  await by('添加事迹').click()
  await form.getByTitle('删除事迹').last().click()
  await submit('保存纪传')
  assert.deepEqual(await page.locator('.bioTimeline h3').allTextContents(), ['整理笔记', '访查旧谱'])
  const privateBook = await snapshot(writer)
  const image = privateBook.book.rows[1].story.portrait
  assert.match(image, /^data:image\/webp;base64,/)
  assert.equal((await snapshot(viewer)).book.rows[1].story.portrait, '')
  await page.getByLabel('放大照片').click()
  const dimensions = await page.locator('.bioLightbox img').evaluate(async (img) => {
    await img.decode()
    return [img.naturalWidth, img.naturalHeight]
  })
  assert.deepEqual(dimensions, [960, 480])
  await page.keyboard.press('Escape')
  await page.locator('.bioLightbox').waitFor({ state: 'detached' })
  await checkPage(page.locator('.bioTimeline .bioCite'), 3)
  await by('编辑纪传').click()
  assert.equal(await field('字号').inputValue(), '云初')
  assert.equal(await field('原谱页码').last().inputValue(), '3')
  await field('允许只读访客').check()
  await submit('保存纪传')
  const sharedBook = await snapshot(viewer)
  assert.equal(sharedBook.book.rows[1].story.portrait, image)
  await by('编辑纪传').click()
  await upload()
  await submit('保存纪传')
  assert.equal((await snapshot(viewer)).book.rows[1].story.portrait, '')
  assert.equal((await fetch(viewer + '/api/book?rev=' + sharedBook.rev)).status, 403)
  await by('返回纪传').click()
  await by('新增传记').click()
  await field('传记篇名').fill('陈云传')
  await field('传记正文').fill('整理旧谱，续录族事。')
  await field('原谱页码').fill('1，2')
  await associate()
  await submit('保存传记')
  await checkPage(page.locator('.articleCopy .archivePages button').last(), 2)
  await page
    .locator('.articleCopy')
    .getByText(/个人纪传/)
    .click()
  await page.locator('.bioText').getByText('陈云传').waitFor()
  await by('返回纪传').click()
  await page.getByLabel('检索人物纪传').fill('云初')
  await page.locator('.archiveCards button').filter({ hasText: '陈远山' }).waitFor({ state: 'detached' })
  assert.equal(await page.locator('.archiveCards button').count(), 1)

  await by('迁徙地图').click()
  async function place(name, lon, lat) {
    await by('新增地点').click()
    await field('地图简称').fill(name)
    await field('经度').fill(lon)
    await field('纬度').fill(lat)
    await field('原谱页码').fill('2')
  }
  await place('青竹乡', '113.2', '36.3')
  await submit('保存地点')
  await place('清河村', '117.5', '35.2')
  await field('年代').fill('民国初年')
  await associate()
  await by('连线').click()
  await field('关系方向').selectOption('settleIn')
  await submit('保存地点')
  await page.locator('.mm-road.settle').waitFor()
  await by('编辑地点').click()
  await field('关系方向').selectOption('branchOut')
  await submit('保存地点')
  await page.locator('.mm-road.branch').waitFor()
  const map = (await snapshot(writer)).book.atlas
  assert.deepEqual(map.routes, [{ from: map.places[1].id, to: map.places[0].id, kind: 'branch' }])
  await page.getByLabel('地图连线').selectOption('collaboration')
  assert.equal(await page.locator('.mm-road').count(), 0)
  await page.getByLabel('地图连线').selectOption('')
  await page.locator('.placeKin button').click()
  await page.locator('.biography h1').getByText('陈云').waitFor()
  await page.locator('.bioToolbar button').first().click()
  await page.locator('.gazetteer h2').getByText('清河村').waitFor()
  assert.equal(new URL(page.url()).hash, '#map')

  await by('家族大事记').click()
  assert.equal(new URL(page.url()).hash, '#chronicle')
  await by('新增大事').click()
  await field('事件标题').fill('合修告成')
  await field('年代').fill('1935')
  await field('原谱页码').fill('4')
  await associate()
  await submit('保存大事')
  await by('编辑大事').click()
  await field('记载与依据').fill('续修三卷。')
  await submit('保存大事')
  await checkPage(page.locator('.chronicle .archivePages button'), 4)
  await by('续修三卷。').waitFor()
  await page
    .locator('.chronicle')
    .getByText(/陈云.*纪传/)
    .click()
  await page.locator('.bioToolbar button').first().click()
  await page.getByLabel('大事记分类').selectOption('')
  assert.deepEqual((await page.locator('.chronicle time').allTextContents()).slice(0, 3), [
    '1910',
    '1930',
    '1935',
  ])
  await by('概略年代与未详记录').waitFor()
  await page.locator('.chronicle section').filter({ hasText: '清河村' }).getByText('查看地图').click()
  await page.locator('.gazetteer h2').getByText('清河村').waitFor()
  const saved = await snapshot(writer)
  await by('编辑地点').click()
  await submit('删除地点')
  const deleted = await snapshot(writer)
  assert.equal(deleted.book.atlas.places.length, 1)
  assert.deepEqual(deleted.book.atlas.routes, [])
  await page.locator('nav').getByText('修谱管理').click()
  await page
    .locator('.edition')
    .filter({ hasText: '第 ' + saved.rev + ' 版' })
    .getByText('恢复')
    .click()
  await page.locator('.introPage').waitFor()
  const restored = await snapshot(writer)
  assert.equal(restored.rev, deleted.rev + 1)
  assert.deepEqual(restored.book, saved.book)

  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto(viewer)
  await by('人物纪传').click()
  await page
    .locator('.articleCopy')
    .getByText(/个人纪传/)
    .click()
  await by('示意画像').waitFor()
  assert.equal(await by('编辑纪传').count(), 0)
  await by('返回纪传').click()
  await by('迁徙地图').click()
  await page.locator('.mm-road.branch').waitFor()
  assert.equal(await by('编辑地点').count(), 0)
  assert.ok(await page.locator('.scroll').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  assert.deepEqual(errors, [])
  console.log('迁徙地点与连线、纪传和照片权限、先贤传、大事记、原谱回查与版本恢复测试通过。')
} finally {
  await browser?.close()
  for (const child of servers) {
    if (child.exitCode !== null || child.signalCode !== null) continue
    const stopped = once(child, 'exit')
    child.kill()
    await stopped
  }
  data.remove()
}
