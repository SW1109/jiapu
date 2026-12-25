/* Use StPageFlip's fold geometry directly. Its stock renderer keeps a frame loop
   running even after destroy(), and expects all pages to be mounted at once. */
import { FlipCalculation } from 'page-flip/src/Flip/FlipCalculation.ts'

export async function renderSheet(doc, num, width, height, job) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (num < 1 || num > doc.numPages) {
    ctx.fillStyle = '#faf3e3'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#725231'
    ctx.textAlign = 'center'
    ctx.font = 'bold ' + width / 19 + 'px KaiTi,serif'
    ctx.fillText('卷末 · 电子衬页', width / 2, height / 2, width * 0.8)
    return canvas
  }
  const page = await doc.getPage(num)
  if (job.stopped) return
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(width / base.width, height / base.height) })
  job.task = page.render({
    canvasContext: ctx,
    viewport,
    transform: [1, 0, 0, 1, (width - viewport.width) / 2, (height - viewport.height) / 2],
  })
  try {
    await job.task.promise
  } finally {
    page.cleanup()
    job.task = null
  }
  return canvas
}

function clip(ctx, points, cast = 0) {
  ctx.beginPath()
  for (const p of points) if (p) ctx.lineTo(p.x, p.y)
  ctx.closePath()
  if (cast) {
    ctx.save()
    ctx.shadowBlur = Math.min(24, cast)
    ctx.shadowColor = '#24170daf'
    ctx.shadowOffsetY = cast * 0.3
    ctx.fillStyle = '#ecdfcb'
    ctx.fill()
    ctx.restore()
  }
  ctx.clip()
}

// Normalized coordinates: spine at x=0, leaf turns from right to left.
// Reflect the entire fold for right binding, and reflect the glyphs back.
export function paint(canvas, cache, start, double, rtl, direction = 1, progress = 0, top = false) {
  // Near a flat leaf the fold can lose both shadow intersections. Snap the
  // last fraction of a pixel to a normal spread before asking for geometry.
  if (progress >= 0.9999) {
    start += direction * (double ? 2 : 1)
    progress = 0
  }
  try {
    paintSpread(canvas, cache, start, double, rtl, direction, progress, top)
    return true
  } catch (error) {
    // Reset the whole stack, including any nested clips and reflections.
    canvas.width = canvas.width
    if (!progress) throw error
    console.warn('翻页绘制中断，已恢复静态页', error)
    paintSpread(canvas, cache, start, double, rtl, 1, 0, false)
    return false
  }
}

function paintSpread(canvas, cache, start, double, rtl, direction, progress, top) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const w = canvas.width / (double ? 2 : 1),
    h = canvas.height
  const reverse = direction === 1 ? rtl : !rtl
  const source = start + (double && direction === 1 ? 1 : 0)
  const dest = source + direction * (double ? 2 : 1)
  function image(num) {
    const page = cache.get(num)?.canvas
    ctx.save()
    if (reverse) {
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
    }
    ctx.fillStyle = '#fcf8ed'
    ctx.fillRect(0, 0, w, h)
    if (page) {
      ctx.drawImage(page, 0, 0, w, h)
      ctx.fillStyle = '#d6b16410'
      ctx.fillRect(0, 0, w, h)
    } else {
      ctx.fillStyle = '#776444'
      ctx.font = '' + w / 24 + 'px serif'
      ctx.textAlign = 'center'
      ctx.fillText(cache.get(num)?.error ? '页面读取失败' : '正在展开…', w / 2, h / 2)
    }
    ctx.restore()
  }
  ctx.save()
  ctx.translate(double ? w : reverse ? w : 0, 0)
  if (reverse) ctx.scale(-1, 1)
  if (double) {
    ctx.save()
    ctx.translate(-w, 0)
    image(source - direction)
    ctx.restore()
  }
  image(source)
  if (double) {
    const shade = ctx.createLinearGradient(-w * 0.22, 0, w * 0.22, 0)
    for (const [t, c] of [
      [0, '#87693c00'],
      [0.32, '#87693c0e'],
      [0.455, '#4b371d32'],
      [0.5, '#2a1e0aaa'],
      [0.545, '#47301c3e'],
      [0.68, '#795d350a'],
      [1, '#795d3500'],
    ])
      shade.addColorStop(t, c)
    ctx.fillStyle = shade
    ctx.fillRect(-w * 0.22, 0, w * 0.44, h)
  }
  if (progress > 0.0001) {
    const calc = new FlipCalculation(0, top ? 'top' : 'bottom', String(w), String(h))
    const lift = Math.sin(progress * Math.PI)
    const arc = Math.min(h * 0.19, w * 0.26) * lift
    if (calc.calc({ x: w * (1 - 2 * progress), y: top ? arc : h - arc })) {
      const edge = calc.getShadowStartPoint(),
        angle = calc.getShadowAngle()
      const shadow = (size, colors) => {
        if (!edge || !Number.isFinite(angle)) return
        const gradient = ctx.createLinearGradient(
          edge.x,
          edge.y,
          edge.x + Math.sin(angle) * size,
          edge.y - Math.cos(angle) * size,
        )
        for (const [t, c] of colors) gradient.addColorStop(t, c)
        ctx.fillStyle = gradient
        ctx.fillRect(-w, 0, w * 2, h)
      }
      ctx.save()
      clip(ctx, calc.getBottomClipArea())
      image(dest)
      shadow(w * 0.22 * lift, [
        [0, '#34220eb0'],
        [0.23, '#3d2b1750'],
        [1, '#39271300'],
      ])
      ctx.restore()
      ctx.save()
      clip(ctx, calc.getFlippingClipArea(), lift * w * 0.028)
      const p = calc.getActiveCorner()
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(calc.getAngle())
      if (double) image(dest - direction)
      else {
        ctx.fillStyle = '#f5ecd6'
        ctx.fillRect(0, 0, w, h)
      }
      ctx.restore()
      shadow(-w * 0.4 * lift, [
        [0, '#47382799'],
        [0.16, '#9d876049'],
        [0.4, '#ffffff66'],
        [0.72, '#3e2a1518'],
        [1, '#46342100'],
      ])
      ctx.restore()
    }
  }
  ctx.restore()
}
