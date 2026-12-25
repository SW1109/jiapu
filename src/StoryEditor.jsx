import React, { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ImagePlus, Plus, Trash2 } from 'lucide-react'
import { photoBytes, photoLimit } from './archive.mjs'
import { cn } from './book.mjs'
import './story-editor.css'

async function preparePhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw Error('请选择 JPG、PNG 或 WebP 照片')
  if (file.size > 12 * 1024 * 1024) throw Error('原图不能超过 12 MB')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => {
      throw Error('照片无法读取，请检查文件是否完整')
    })
    const { naturalWidth: w, naturalHeight: h } = image
    if (!w || !h || w * h > 50000000) throw Error('请选用 5000 万像素以内的照片')
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    for (const side of [960, 720, 480, 320]) {
      const scale = Math.min(1, side / Math.max(w, h))
      canvas.width = Math.max(1, Math.round(w * scale))
      canvas.height = Math.max(1, Math.round(h * scale))
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.86, 0.72]) {
        const result = canvas.toDataURL('image/webp', quality)
        if (!result.startsWith('data:image/webp;base64,'))
          throw Error('浏览器无法保存 WebP，请改用 Chrome 或 Edge')
        if (result.length <= (photoLimit * 4) / 3 + 'data:image/webp;base64,'.length) {
          photoBytes(result)
          return result
        }
      }
    }
    throw Error('照片压缩后仍超过 180 KB，请先裁剪照片')
  } finally {
    URL.revokeObjectURL(url)
  }
}

export default function StoryEditor({ p, book, save, close, busy }) {
  const file = useRef()
  const [bio, setBio] = useState(p.bio)
  const [story, setStory] = useState({
    alias: '',
    birthplace: '',
    portrait: '',
    sharePortrait: false,
    ...p.story,
  })
  const [events, setEvents] = useState(() => (p.story?.events || []).map((item, key) => ({ key, item })))
  const nextKey = useRef(events.length)
  const [loading, setLoading] = useState(false)
  const [error, report] = useState('')
  const update = (fields) => setStory((s) => ({ ...s, ...fields }))
  async function upload(e) {
    const input = e.target.files[0]
    if (!input) return
    e.target.value = ''
    setLoading(true)
    report('')
    try {
      update({ portrait: await preparePhoto(input), sharePortrait: false })
    } catch (err) {
      report(err.message)
    } finally {
      setLoading(false)
    }
  }
  function add() {
    const item = { date: '', title: '', note: '', page: null }
    setEvents([...events, { key: nextKey.current++, item }])
  }
  function move(i, offset) {
    const next = events.slice()
    next.splice(i + offset, 0, next.splice(i, 1)[0])
    setEvents(next)
  }
  function field(i, name) {
    return {
      value: events[i].item[name] ?? '',
      onChange: (e) => {
        const next = events.slice()
        next[i] = { ...next[i], item: { ...next[i].item, [name]: e.target.value } }
        setEvents(next)
      },
    }
  }
  function submit(e) {
    e.preventDefault()
    if (busy || loading) return
    const updated = {
      ...story,
      alias: story.alias.trim(),
      birthplace: story.birthplace.trim(),
      sharePortrait: !!(story.portrait && story.sharePortrait),
      events: events.map(({ item }) => ({
        ...item,
        title: item.title.trim(),
        date: item.date.trim(),
        page: item.page ? Number(item.page) : null,
      })),
    }
    save({ ...book, rows: book.rows.map((row) => (row.id === p.id ? { ...row, story: updated, bio } : row)) })
  }
  return (
    <form className="storyEditor" onSubmit={submit}>
      <div className="row storyPerson">
        <strong>{p.name}</strong>
        <span className="muted">
          第{cn(p.gen)}世 · {p.id}
        </span>
      </div>
      <div className="storyPhoto">
        {story.portrait && <img src={story.portrait} alt={p.name + '的照片预览'} />}
        <div>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            ref={file}
            aria-label="选择照片"
            onChange={upload}
            hidden
          />
          <div className="row">
            <button type="button" disabled={loading || busy} onClick={() => file.current.click()}>
              <ImagePlus />
              {loading ? '压缩中…' : story.portrait ? '更换照片' : '上传照片'}
            </button>
            {story.portrait && (
              <button
                type="button"
                disabled={loading || busy}
                onClick={() => {
                  update({ portrait: '', sharePortrait: false })
                  report('')
                }}
              >
                移除照片
              </button>
            )}
          </div>
          <p>JPG、PNG 或 WebP，原图不超过 12 MB。照片在本机压缩至 180 KB 以内。</p>
        </div>
      </div>
      {error && (
        <p className="review" role="alert">
          {error}
        </p>
      )}
      {story.portrait && (
        <label className="storyShare">
          <input
            type="checkbox"
            checked={!!story.sharePortrait}
            disabled={loading || busy}
            onChange={(e) => update({ sharePortrait: e.target.checked })}
          />
          允许只读访客查看这张照片
        </label>
      )}
      <p>照片默认仅编辑者可见。只读访客仍可查看生平和事迹。</p>
      <div className="pair">
        <label>
          字号
          <input maxLength={80} value={story.alias} onChange={(e) => update({ alias: e.target.value })} />
        </label>
        <label>
          籍贯
          <input
            maxLength={120}
            value={story.birthplace}
            onChange={(e) => update({ birthplace: e.target.value })}
          />
        </label>
      </div>
      <label>
        生平记载
        <textarea rows={4} value={bio} onChange={(e) => setBio(e.target.value)} />
      </label>
      <h3>生平事迹 · {events.length} 条</h3>
      <p>纪传按下列顺序展示。年代可写年号或公历年份，出处填写 PDF 页码。</p>
      {events.map(({ key }, i) => (
        <section className="storyEvent" key={key} aria-label={'事迹 ' + (i + 1)}>
          <div className="row">
            <strong>事迹 {i + 1}</strong>
            <button
              className="push"
              type="button"
              title="上移事迹"
              disabled={i === 0}
              onClick={() => move(i, -1)}
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              title="下移事迹"
              disabled={i === events.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              title="删除事迹"
              onClick={() => setEvents(events.filter((e) => e.key !== key))}
            >
              <Trash2 />
            </button>
          </div>
          <label>
            事迹标题
            <input
              required
              pattern=".*\S.*"
              title="请填写事迹标题"
              maxLength={120}
              autoFocus={key >= (p.story?.events?.length || 0)}
              {...field(i, 'title')}
            />
          </label>
          <div className="pair">
            <label>
              年代
              <input maxLength={40} placeholder="可留空" {...field(i, 'date')} />
            </label>
            <label>
              原谱页码
              <input
                type="number"
                min={1}
                max={book.sourcePages ?? 100000}
                placeholder="可留空"
                {...field(i, 'page')}
              />
            </label>
          </div>
          <label>
            事迹说明
            <textarea rows={2} maxLength={2000} {...field(i, 'note')} />
          </label>
        </section>
      ))}
      <button type="button" className="storyAdd" onClick={add} disabled={events.length >= 200}>
        <Plus />
        {events.length >= 200 ? '已达 200 条上限' : '添加事迹'}
      </button>
      <div className="row formEnd">
        <button type="button" onClick={close}>
          取消
        </button>
        <button className="primary" disabled={busy || loading}>
          <Check />
          保存纪传
        </button>
      </div>
    </form>
  )
}
