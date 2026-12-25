import React, { useState } from 'react'
import {
  BookOpen,
  Network,
  PenLine,
  ChevronRight,
  ChartColumn,
  BookMarked,
  ArrowUpRight,
  Check,
} from 'lucide-react'
import { cn } from './book.mjs'
import { ArchiveLinks } from './Archive.jsx'
import { emptyIntro, poemChars, validateIntro } from './heritage.mjs'
import './introduction.css'

export function IntroEditor({ book, index, save, busy, close }) {
  const [draft, setDraft] = useState(() => {
    const current = { ...emptyIntro, ...book.intro }
    return { ...current, branchIds: current.branchIds.filter((id) => index.ids.has(id)) }
  })
  const [events, setEvents] = useState(() =>
    draft.timeline.map((t) => [t.date, t.title, t.note, t.page || ''].join(' | ')).join('\n'),
  )
  const [contents, setContents] = useState(() => draft.chapters.map((c) => c.page + ' ' + c.title).join('\n'))
  const [error, report] = useState('')
  const field = (k) => ({
    value: draft[k] ?? '',
    onChange: (e) => setDraft({ ...draft, [k]: e.target.value }),
  })
  const lines = (str) =>
    str
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  async function submit(e) {
    e.preventDefault()
    report('')
    try {
      const intro = {
        ...draft,
        rulesPage: draft.rulesPage ? Number(draft.rulesPage) : null,
        firstGen: draft.firstGen ? Number(draft.firstGen) : null,
        timeline: lines(events).map((line) => {
          const [date, title, note, page, ...extra] = line.split('|').map((s) => s.trim())
          if (extra.length || !date || !title || !note) throw Error('请按格式填写每一行沿革')
          return { date, title, note, page: page ? Number(page) : null }
        }),
        chapters: lines(contents).map((line) => {
          const m = line.match(/^(\d+)\s+(.+)$/)
          if (!m) throw Error('目录每行填写 PDF 页码和标题，用空格隔开')
          return { page: Number(m[1]), title: m[2] }
        }),
      }
      validateIntro(intro)
      await save({ ...book, intro })
    } catch (e) {
      report(e.message)
    }
  }
  return (
    <form onSubmit={submit} className="introEdit">
      <label>
        副题
        <input {...field('subtitle')} maxLength="100" placeholder="地区、堂号、版本" />
      </label>
      <label>
        卷首题辞
        <input {...field('motto')} maxLength="100" />
      </label>
      <label>
        族谱简介
        <textarea {...field('summary')} rows={6} maxLength="3000" />
      </label>
      <label>
        字辈诗
        <textarea {...field('poem')} maxLength="200" rows={3} />
      </label>
      <label>
        首字对应世代
        <input type="number" min={1} max={200} placeholder="未考定可留空" {...field('firstGen')} />
      </label>
      <label>
        字辈说明
        <textarea {...field('generationNote')} maxLength="300" rows={3} />
      </label>
      <label>
        房支说明
        <textarea {...field('branchNote')} maxLength="300" rows={3} />
      </label>
      <details>
        <summary>选取谱载房支 · 已选 {draft.branchIds.length} 支</summary>
        {index.roots.map((p) => (
          <label key={p.id} className="rootOption">
            <input
              type="checkbox"
              checked={draft.branchIds.includes(p.id)}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  branchIds: e.target.checked
                    ? [...draft.branchIds, p.id]
                    : draft.branchIds.filter((id) => id !== p.id),
                })
              }
            />
            {p.name} · 第{cn(p.gen)}世 · {p.id}
          </label>
        ))}
      </details>
      <label>
        家规家训
        <textarea {...field('rules')} rows={4} maxLength="1800" />
      </label>
      {book.source && (
        <label>
          家训原页
          <input type="number" min="1" max="100000" {...field('rulesPage')} />
        </label>
      )}
      <label>
        修谱沿革<small>每行一件事，用竖线分隔，末尾页码可省略。</small>
        <textarea
          rows={6}
          placeholder="年代 | 标题 | 说明 | PDF 页码"
          value={events}
          onChange={(e) => setEvents(e.target.value)}
        />
      </label>
      {book.source && (
        <label>
          原谱目录<small>按 PDF 页码递增，每行一个章节。</small>
          <textarea
            rows={6}
            placeholder="1 序言"
            value={contents}
            onChange={(e) => setContents(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p className="review" role="alert">
          {error}
        </p>
      )}
      <div className="row formEnd">
        <button type="button" onClick={close}>
          取消
        </button>
        <button disabled={busy} className="primary">
          <Check />
          保存简介
        </button>
      </div>
    </form>
  )
}

function Binding({ title }) {
  return (
    <div className="boundBook" aria-hidden="true">
      <div className="bookBoard">
        <span className="bookThreads">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="bookLabel" style={{ '--letter-size': title.length > 6 ? '0.095em' : '0.15em' }}>
          {title}
        </span>
        <span className="bookImprint">{title[0]}</span>
      </div>
    </div>
  )
}

function Generations({ info, stats, directory }) {
  const chars = poemChars(info.poem)
  if (!chars.length) return null
  const generations = new Map(stats.generations)
  return (
    <section className="poemBlock">
      <h2>字辈排行</h2>
      <p>{info.generationNote || '点击已收录的世代查看名录。'}</p>
      <div className="poem">
        {chars.map((c, i) => {
          const gen = info.firstGen ? info.firstGen + i : null
          const count = generations.get(gen)
          return (
            <button
              key={i}
              disabled={!count}
              onClick={() => directory({ gen })}
              aria-label={c + (gen ? ' · 第' + cn(gen) + '世' : '') + (count ? ' · ' + count + ' 条' : '')}
              title={count ? '查看第' + cn(gen) + '世的 ' + count + ' 条记录' : undefined}
            >
              <b>{c}</b>
              {gen && gen <= 200 && <small>{gen} 世</small>}
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function Introduction({ book, stats, read, page, edit, nav, directory, readOnly, index, focus }) {
  const info = { ...emptyIntro, ...book.intro }
  const [expanded, more] = useState(false)
  const first = stats.generations[0]?.[0],
    last = stats.generations.at(-1)?.[0]
  const title = book.title
  const open = () => (book.source ? read(page) : nav(0))
  const chapters = info.chapters
  const branches = info.branchIds.map((id) => index.ids.get(id)).filter(Boolean)
  return (
    <article className="introPage">
      <div className="introHero">
        <section>
          <div className="introKicker">
            <span>族谱简介</span>
            {info.subtitle && (
              <>
                <i />
                {info.subtitle}
              </>
            )}
          </div>
          <h1>{title}</h1>
          {info.motto && <h2>{info.motto}</h2>}
          <p>
            {info.summary ||
              (first
                ? '本谱已收录第' +
                  cn(first) +
                  '世至第' +
                  cn(last) +
                  '世的 ' +
                  book.rows.length +
                  ' 条世系记录。点击世系图谱，可从各支起点逐代查阅族人。'
                : '本谱尚未收录族人。')}
          </p>
          <div className="row">
            {book.source && (
              <button onClick={open} className="primary">
                <BookOpen />
                {page > 1 ? '续读第 ' + page + ' 页' : '翻阅原谱'}
              </button>
            )}
            <button onClick={() => nav(0)} className={!book.source ? 'primary' : ''}>
              <Network />
              查看世系
            </button>
            {!readOnly && (
              <button className="editIntro" onClick={edit}>
                <PenLine />
                编辑简介
              </button>
            )}
          </div>
        </section>
        <button onClick={open} className="volume" aria-label={book.source ? '打开原谱' : '打开图谱'}>
          <Binding title={title} />
        </button>
      </div>
      <ArchiveLinks {...{ book, nav }} />
      <button className="introNumbers" onClick={() => nav(3)}>
        <span>
          <strong>{book.rows.length.toLocaleString()}</strong>世系记录
        </span>
        <span>
          <strong>{stats.partners.toLocaleString()}</strong>配偶记载
        </span>
        <span>
          <strong>{stats.generations.length}</strong>收录世代
        </span>
        <span>
          <ChartColumn />
          查看统计
          <ChevronRight />
        </span>
      </button>
      <div className="introColumns">
        <div>
          <Generations {...{ info, stats, directory }} />
          {!!branches.length && (
            <section className="clanBlock">
              <h2>谱载房支</h2>
              <p>{info.branchNote}</p>
              <div>
                {branches.map((p) => (
                  <button key={p.id} onClick={() => focus(p)} title={'打开' + p.name + '支系图'}>
                    <b>{p.name}</b>
                    <small>
                      第{cn(p.gen)}世起 · {index.size.get(p.id)} 条
                    </small>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            </section>
          )}
          {!!info.timeline.length && (
            <section className="timeBlock">
              <h2>源流与修谱沿革</h2>
              <ol>
                {info.timeline.map((t, i) => (
                  <li key={i}>
                    <time>{t.date}</time>
                    <div>
                      <b>{t.title}</b>
                      <p>{t.note}</p>
                    </div>
                    {book.source && t.page && (
                      <button onClick={() => read(t.page)} title={'查阅原谱第 ' + t.page + ' 页'}>
                        第 {t.page} 页<ArrowUpRight />
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
        <aside>
          {book.source && chapters.length > 0 && (
            <section className="chapterBlock">
              <h2>
                <BookMarked />
                原谱目录
              </h2>
              {(expanded ? chapters : chapters.slice(0, 10)).map((c) => (
                <button key={c.page} onClick={() => read(c.page)}>
                  {c.title}
                  <i />
                  <span>{c.page}</span>
                </button>
              ))}
              {chapters.length > 10 && (
                <button className="moreChapters" onClick={() => more(!expanded)} aria-expanded={expanded}>
                  {expanded ? '收起目录' : '展开全部 ' + chapters.length + ' 节'}
                </button>
              )}
            </section>
          )}
          {info.rules && (
            <section className="houseRules">
              <h2>家规家训</h2>
              <p>{info.rules}</p>
              {book.source && info.rulesPage && (
                <button onClick={() => read(info.rulesPage)}>
                  读原文 · 第 {info.rulesPage} 页<ArrowUpRight />
                </button>
              )}
            </section>
          )}
        </aside>
      </div>
    </article>
  )
}
