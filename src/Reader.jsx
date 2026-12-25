import React, { useEffect, useLayoutEffect, useState, useRef } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  ArrowLeftRight,
  ArrowLeft,
  BookOpen,
  File,
  Bookmark,
  BookmarkCheck,
  List,
  Users,
  Maximize,
  Minimize,
  X,
} from 'lucide-react'
import { loadPDF } from './imports.mjs'
import { paint, renderSheet } from './readerPaint.js'
import './reader.css'

export default function Reader({ book, page, go, show, manage, back }) {
  const [pdf, setPdf] = useState(null)
  const [error, fail] = useState('')
  const [retry, again] = useState(0)
  useEffect(() => {
    if (!book.source) return
    const controller = new AbortController()
    let task
    setPdf(null)
    fail('')
    async function open() {
      const res = await fetch('/api/source/' + book.source, { signal: controller.signal })
      if (res.status === 401) {
        location.href = '/login'
        return
      }
      if (res.status === 403) throw Error('当前访问权限未开放原谱阅览')
      if (!res.ok) throw Error('未找到原谱文件，请重新关联 PDF')
      task = await loadPDF(await res.arrayBuffer())
      if (controller.signal.aborted) return task.destroy()
      const doc = await task.promise
      const first = await doc.getPage(1)
      const size = first.getViewport({ scale: 1 })
      if (!controller.signal.aborted) setPdf({ doc, ratio: size.width / size.height })
    }
    open().catch((e) => {
      if (!controller.signal.aborted) fail(e.message)
    })
    return () => {
      controller.abort()
      task?.destroy()
    }
  }, [book.source, retry])
  if (!book.source)
    return (
      <div className="sheet">
        <h1>尚未关联原谱</h1>
        {manage && (
          <button className="primary" onClick={manage}>
            前往修谱管理
          </button>
        )}
      </div>
    )
  if (error)
    return (
      <div className="sheet">
        <p role="alert">{error}</p>
        {back && <button onClick={back}>返回史料</button>}
        <button onClick={() => again(retry + 1)}>重新打开</button>
      </div>
    )
  if (!pdf)
    return (
      <p className="empty" role="status">
        正在打开原谱…
      </p>
    )
  return <Volume {...{ book, page, go, show, back, ...pdf }} />
}

function Volume({ book, page, go, show, doc, ratio, back }) {
  const total = doc.numPages
  const storage = 'reader-marks-' + book.source
  const [marks, setMarks] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(storage) || '[]').filter(
        (n) => Number.isInteger(n) && n >= 1 && n <= total,
      )
    } catch {
      return []
    }
  })
  const [box, size] = useState({ w: 0, h: 0 })
  const [layout, selectLayout] = useState(null)
  const [rtl, binding] = useState(true)
  const [scale, zoom] = useState(1)
  const [full, expand] = useState(false)
  const [menu, open] = useState('')
  const [num, input] = useState(page)
  const [error, fail] = useState('')
  const [retry, refresh] = useState(0)
  const [pending, setPending] = useState(null)
  const canvas = useRef(),
    view = useRef(),
    cache = useRef(new Map()),
    frame = useRef(),
    drag = useRef()
  const double = total > 1 && (layout ?? box.w >= 670)
  const count = double ? 2 : 1
  const current = Math.min(total, Math.max(1, page))
  const start = current - ((current - 1) % count)
  const end = Math.min(start + count - 1, total)
  const pageWidth = Math.max(
    1,
    Math.round(Math.min(Math.max(1, box.w - 44) / count, Math.max(1, box.h - 34) * ratio) * scale),
  )
  const pageHeight = Math.round(pageWidth / ratio)
  const maxArea = double ? 3700000 : 2200000
  const maxWidth = double ? 2300 : 1600
  const pixels = Math.max(
    1,
    Math.min(
      Math.round(pageWidth * Math.max(devicePixelRatio, 2)),
      Math.round(Math.sqrt(maxArea * ratio)),
      maxWidth,
    ),
  )
  const height = Math.max(1, Math.min(4096, Math.round(pixels / ratio)))
  const key = book.source + '-' + pixels + '-' + retry
  const chapters = (Array.isArray(book.intro?.chapters) ? book.intro.chapters : [])
    .filter((c) => c.page >= 1 && c.page <= total)
    .sort((a, b) => a.page - b.page)
  const chapter = [...chapters].reverse().find((c) => c.page <= current)
  const onSpread = (a) => a.page >= start && a.page <= end
  const cited = new Set((book.relations || []).filter(onSpread).flatMap((r) => [r.from, r.to]))
  const members = book.rows.filter((p) => cited.has(p.id) || onSpread(p) || p.partners.some(onSpread))
  useLayoutEffect(() => {
    const el = view.current
    const observer = new ResizeObserver(() => size({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (page !== current) go(current)
    input(current)
  }, [page, current])
  function draw(direction, progress, top) {
    if (!canvas.current) return false
    try {
      return paint(canvas.current, cache.current, start, double, rtl, direction, progress, top)
    } catch {
      fail('页面绘制失败，请重试。')
      return false
    }
  }
  function cancelTurn(repaint = true) {
    const turn = frame.current
    const pointer = drag.current
    if (!turn && !pointer) return
    frame.current = null
    drag.current = null
    if (turn) cancelAnimationFrame(turn.id)
    setPending(null)
    const el = canvas.current
    if (pointer && el?.hasPointerCapture(pointer.id)) el.releasePointerCapture(pointer.id)
    if (repaint) draw()
  }
  useLayoutEffect(() => {
    const reset = () => cancelTurn()
    window.addEventListener('blur', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      window.removeEventListener('blur', reset)
      document.removeEventListener('visibilitychange', reset)
      cancelTurn(false)
    }
  }, [current, double, rtl, key, box.w, box.h, scale, full])
  useLayoutEffect(() => {
    if (!box.w) return
    let disposed = false
    const here = cache.current
    const requested = [start]
    if (double) requested.push(start + 1)
    // Keep at most one adjacent spread on each side. Large zoom renders only the visible pair.
    if (scale <= 1.5)
      for (let i = 1; i <= count; i++) {
        if (end + i <= total + (double && total % 2 ? 1 : 0)) requested.push(end + i)
        if (start - i >= 1) requested.push(start - i)
      }
    function redraw() {
      if (disposed || frame.current || drag.current) return
      if (draw()) fail([start, end].some((n) => here.get(n)?.error) ? '页面读取失败，请重试。' : '')
    }
    for (const [n, job] of here) {
      if (!requested.includes(n) || job.key !== key) {
        job.stopped = true
        job.task?.cancel()
        here.delete(n)
      }
    }
    for (const n of requested) {
      if (!here.has(n)) {
        const job = { key }
        here.set(n, job)
        job.ready = renderSheet(doc, n, pixels, height, job)
          .then((c) => {
            if (!job.stopped) job.canvas = c
          })
          .catch((e) => {
            if (!job.stopped) {
              console.error('原谱页面渲染失败', n, e)
              job.error = e
            }
          })
      }
      if (n >= start && n < start + count) here.get(n).ready.then(redraw)
    }
    redraw()
    return () => {
      disposed = true
    }
  }, [current, double, rtl, key, box.w, box.h, scale, full])
  useEffect(() => {
    const here = cache.current
    return () => {
      for (const job of here.values()) {
        job.stopped = true
        job.task?.cancel()
      }
      here.clear()
    }
  }, [])
  useLayoutEffect(() => {
    const el = view.current
    el.scrollTo(rtl ? el.scrollWidth : 0, 0)
  }, [start, scale, rtl, double])
  function jump(n) {
    const target = Math.min(total, Math.max(1, Math.floor(Number(n) || 1)))
    cancelTurn(target === current)
    input(target)
    go(target)
    open('')
  }
  function canFlip(dir, from = start) {
    return from + dir * count >= 1 && from + dir * count <= total
  }
  function flip(dir, progress = 0, top = false, commit = true) {
    // Keep one animation for a burst of clicks. Each input changes its final
    // destination, and an explicit jump always takes precedence.
    const active = frame.current
    if (active) {
      if (commit && canFlip(dir, active.target)) {
        active.target += dir * count
        setPending(active.target)
        if (active.target === start) cancelTurn()
      }
      return
    }
    if (drag.current) cancelTurn()
    if (!canFlip(dir)) {
      draw()
      return
    }
    open('')
    const target = commit ? start + count * dir : start
    if (scale > 1.5 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (commit) jump(target)
      else draw()
      return
    }
    const turn = { target }
    frame.current = turn
    setPending(target)
    const t0 = performance.now()
    const run = (t) => {
      if (frame.current !== turn) return
      const f = Math.min(1, Math.max(0, (t - t0) / (commit ? 590 * (1 - progress * 0.65) : 250)))
      if (
        f >= 1 ||
        !draw(dir, progress + ((commit ? 1 : 0) - progress) * (0.5 - Math.cos(Math.PI * f) / 2), top)
      ) {
        if (turn.target !== start) jump(turn.target)
        else cancelTurn()
        return
      }
      turn.id = requestAnimationFrame(run)
    }
    turn.id = requestAnimationFrame(run)
  }
  useEffect(() => {
    function keyDown(e) {
      if (document.querySelector('dialog[open]') || e.target.matches('input,textarea,select')) return
      if (e.key === 'Escape') {
        cancelTurn()
        if (menu) open('')
        else expand(false)
        return
      }
      if (menu || drag.current) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        flip((e.key === 'ArrowRight') === rtl ? -1 : 1)
      }
    }
    window.addEventListener('keydown', keyDown)
    return () => window.removeEventListener('keydown', keyDown)
  })
  function down(e) {
    if (menu || scale !== 1 || drag.current || e.button || !e.isPrimary) return
    const rect = e.currentTarget.getBoundingClientRect()
    const from = frame.current?.target
    if (frame.current) cancelTurn()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id: e.pointerId,
      from,
      x: e.clientX,
      top: e.clientY < rect.top + rect.height / 2,
      dir: e.clientX < rect.left + rect.width / 2 === rtl ? 1 : -1,
      progress: 0,
    }
  }
  function move(e) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const dx = (e.clientX - d.x) * (rtl ? 1 : -1)
    if (!d.moved && Math.abs(dx) > 5) {
      d.moved = true
      d.dir = Math.sign(dx)
    }
    if (!d.moved || !canFlip(d.dir, d.from)) return
    d.progress = Math.max(0, Math.min(0.96, (dx * d.dir) / (pageWidth * 1.55)))
    if (
      d.from == null &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !draw(d.dir, d.progress, d.top)
    )
      cancelTurn()
  }
  function up(e) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    drag.current = null
    const commit = !d.moved || d.progress > 0.12
    if (d.from != null) {
      jump(commit && canFlip(d.dir, d.from) ? d.from + count * d.dir : d.from)
    } else flip(d.dir, d.progress, d.top, commit)
  }
  function lost(e) {
    if (drag.current?.id === e.pointerId) cancelTurn()
  }
  function toggle(name) {
    cancelTurn()
    open(name === menu ? '' : name)
  }
  function mark() {
    cancelTurn()
    const next = marks.includes(current)
      ? marks.filter((n) => n !== current)
      : [...marks, current].sort((a, b) => a - b)
    setMarks(next)
    try {
      localStorage.setItem(storage, JSON.stringify(next))
    } catch {
      fail('浏览器无法保存书签')
    }
  }
  function arrow(dir, left) {
    return (
      <button
        title={dir === 1 ? '下一页' : '上一页'}
        aria-label={dir === 1 ? '下一页' : '上一页'}
        onClick={() => flip(dir)}
        disabled={!canFlip(dir, pending ?? start)}
      >
        {left && <ChevronLeft />}
        <span>{dir === 1 ? '下一页' : '上一页'}</span>
        {!left && <ChevronRight />}
      </button>
    )
  }
  return (
    <div className={'folioReader' + (full ? ' expanded' : '')}>
      <div className="folioTop">
        {back && (
          <button title="返回史料" onClick={back}>
            <ArrowLeft />
            <span>返回史料</span>
          </button>
        )}
        <button aria-expanded={menu === '目录与书签'} title="目录与书签" onClick={() => toggle('目录与书签')}>
          <List />
          <span>目录</span>
        </button>
        <b>{chapter?.title || book.title}</b>
        <button title={marks.includes(current) ? '移除书签' : '添加书签'} onClick={mark}>
          {marks.includes(current) ? <BookmarkCheck /> : <Bookmark />}
        </button>
        <button
          title={double ? '切换单页' : '切换双页'}
          disabled={total < 2}
          onClick={() => {
            selectLayout(!double)
            zoom(1)
          }}
        >
          {double ? <BookOpen /> : <File />}
          <span>{double ? '双页' : '单页'}</span>
        </button>
        <button title={rtl ? '右起阅读，切至左起' : '左起阅读，切至右起'} onClick={() => binding(!rtl)}>
          <ArrowLeftRight />
          <span>{rtl ? '右起' : '左起'}</span>
        </button>
        <button title="缩小原谱" disabled={scale === 1} onClick={() => zoom(scale - 0.5)}>
          <ZoomOut />
        </button>
        <button title="恢复原始大小" className="folioScale" onClick={() => zoom(1)}>
          {scale * 100}%
        </button>
        <button title="放大原谱" disabled={scale >= 3} onClick={() => zoom(scale + 0.5)}>
          <ZoomIn />
        </button>
        <button title={full ? '退出全屏' : '全屏阅读'} onClick={() => expand(!full)}>
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div ref={view} className="folioView" onClick={() => open('')}>
        <div className="folioStage">
          <div
            className={'folioBinding' + (double ? ' spread' : '')}
            style={{ width: pageWidth * count, height: pageHeight }}
          >
            <canvas
              ref={canvas}
              width={pixels * count}
              height={height}
              aria-label={
                book.title + ' 原谱第 ' + start + (double && end !== start ? ' 至 ' + end : '') + ' 页'
              }
              style={{
                touchAction: scale === 1 ? 'pan-y pinch-zoom' : 'auto',
                cursor: scale === 1 ? 'grab' : 'auto',
              }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={lost}
              onLostPointerCapture={lost}
            />
          </div>
        </div>
      </div>
      {error && (
        <div role="alert" className="review">
          {error}
          <button onClick={() => refresh(retry + 1)}>重试</button>
        </div>
      )}
      <div className="folioFoot">
        <small aria-live="polite">
          {start}
          {end !== start ? ' – ' + end : ''} 页
        </small>
        <div>
          {arrow(rtl ? 1 : -1, true)}
          <input
            type="number"
            aria-label="页码"
            min="1"
            max={total}
            value={num}
            onChange={(e) => input(e.target.value)}
            onFocus={() => cancelTurn()}
            onBlur={() => {
              if (!num) input(current)
              else if (Number(num) !== current) jump(num)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
          <span>/ {total}</span>
          {arrow(rtl ? -1 : 1, false)}
        </div>
        <button
          aria-expanded={menu === '本页族人'}
          title="本页族人"
          disabled={!members.length}
          onClick={() => toggle('本页族人')}
        >
          <Users />
          <span>本页族人</span>
          {members.length}
        </button>
      </div>
      {menu && (
        <aside key={menu} className="folioMenu">
          <div>
            <h3>{menu}</h3>
            <button onClick={() => open('')} title="关闭面板">
              <X />
            </button>
          </div>
          {menu === '本页族人' ? (
            members.map((p) => (
              <button key={p.id} onClick={() => show(p)}>
                {p.name}
                <small>
                  {p.id} · 第 {p.gen} 世
                </small>
              </button>
            ))
          ) : (
            <>
              <h4>本机书签</h4>
              {!marks.length && <p>点顶部书签图标收藏当前页</p>}
              {marks.map((n) => (
                <button key={n} onClick={() => jump(n)}>
                  第 {n} 页<small>{[...chapters].reverse().find((c) => c.page <= n)?.title}</small>
                </button>
              ))}
              <h4>原谱目录</h4>
              {!chapters.length && (
                <button onClick={() => jump(1)}>
                  卷首<small>1</small>
                </button>
              )}
              {chapters.map((c, i) => (
                <button
                  key={i}
                  onClick={() => jump(c.page)}
                  aria-current={c === chapter ? 'page' : undefined}
                >
                  {c.title}
                  <small>{c.page}</small>
                </button>
              ))}
              <button onClick={() => jump(total)}>
                卷末<small>{total}</small>
              </button>
            </>
          )}
        </aside>
      )}
    </div>
  )
}
