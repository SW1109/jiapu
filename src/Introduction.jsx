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
import { ArchiveLinks } from './ArchiveNav.jsx'
import { emptyIntro, inferFirstGen, poemChars, validateIntro } from './heritage.mjs'
import './introduction.css'

export function IntroEditor({ book, index, save, busy, close, copyForAi }) {
  const [draft, setDraft] = useState(() => {
    const current = { ...emptyIntro, ...book.intro }
    return { ...current, branchIds: current.branchIds.filter((id) => index.ids.has(id)) }
  })
  const [events, setEvents] = useState(() =>
    draft.timeline.map((t) => [t.date, t.title, t.note, t.page || ''].join(' | ')).join('\n'),
  )
  const [contents, setContents] = useState(() => draft.chapters.map((c) => c.page + ' ' + c.title).join('\n'))
  const [aiJson, setAiJson] = useState('')
  const [aiStatus, setAiStatus] = useState('')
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
  function applyAiJson() {
    report('')
    setAiStatus('')
    try {
      const cleaned = aiJson
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
      const parsed = JSON.parse(cleaned)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw Error('请粘贴合法的 JSON 对象')
      }
      const next = { ...draft }
      for (const k of ['subtitle', 'motto', 'summary', 'poem', 'generationNote', 'branchNote', 'rules']) {
        if (typeof parsed[k] === 'string' && parsed[k].trim()) next[k] = parsed[k].trim()
      }
      if (Number.isInteger(parsed.firstGen) && parsed.firstGen >= 1 && parsed.firstGen <= 200) {
        next.firstGen = parsed.firstGen
      }
      if (Number.isInteger(parsed.rulesPage) && parsed.rulesPage >= 1) {
        next.rulesPage = parsed.rulesPage
      }
      if (Array.isArray(parsed.timeline) && parsed.timeline.length) {
        setEvents(
          parsed.timeline
            .map((t) => [t.date || '', t.title || '', t.note || '', t.page || ''].join(' | '))
            .join('\n'),
        )
      }
      if (Array.isArray(parsed.chapters) && parsed.chapters.length) {
        setContents(parsed.chapters.map((c) => `${c.page} ${c.title}`).join('\n'))
      }
      setDraft(next)
      setAiStatus('已填入下方表单，请核对后点击“保存简介”。')
    } catch (e) {
      report('解析 AI JSON 失败：' + e.message)
    }
  }
  async function handleCopyAi() {
    if (!copyForAi) return
    report('')
    setAiStatus('正在整理原谱卷首原文…')
    try {
      await copyForAi()
      setAiStatus('已复制原谱卷首原文与提示词，发给 AI 生成 JSON 后粘贴到下方即可。')
    } catch (e) {
      setAiStatus('')
      report(e.message)
    }
  }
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
      <details className="aiAssist">
        <summary>AI 辅助精炼整理（推荐）</summary>
        <p className="muted">
          机械正则很难把长篇谱序与历次修谱概括精炼。可先复制原谱卷首原文与提示词，发给任意 AI 生成结构化 JSON，再粘贴到下方一键填入表单。
        </p>
        {book.source && copyForAi && (
          <button type="button" onClick={handleCopyAi}>
            复制原谱卷首原文与 AI 提示词
          </button>
        )}
        <textarea
          rows={5}
          aria-label="AI 整理后的 JSON"
          placeholder='粘贴 AI 返回的 JSON（支持自动去除 ```json 围栏）'
          value={aiJson}
          onChange={(e) => setAiJson(e.target.value)}
        />
        <button type="button" disabled={!aiJson.trim()} onClick={applyAiJson}>
          应用 AI 整理结果
        </button>
        {aiStatus && <p className="aiStatus">{aiStatus}</p>}
      </details>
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

function Generations({ info, stats, rows, directory }) {
  const chars = poemChars(info.poem)
  if (!chars.length) return null
  const generations = new Map(stats.generations)
  const effectiveFirstGen = info.firstGen || inferFirstGen(info.poem, rows)
  let latestGen = null
  let latestChar = ''
  if (effectiveFirstGen) {
    for (const [g] of stats.generations) {
      const idx = g - effectiveFirstGen
      if (idx >= 0 && idx < chars.length) {
        latestGen = g
        latestChar = chars[idx]
      }
    }
  }
  const firstRecorded = stats.generations[0]?.[0]
  const lastRecorded = stats.generations.at(-1)?.[0]
  return (
    <section className="poemBlock">
      <div className="poemHead">
        <h2>字辈排行</h2>
        {latestGen ? (
          <span className="genStatus">
            当前已录至第{cn(latestGen)}世 · “{latestChar}”字辈
          </span>
        ) : firstRecorded ? (
          <span className="genStatus">
            本谱已录第{cn(firstRecorded)}～{cn(lastRecorded)}世
          </span>
        ) : null}
      </div>
      <p>{info.generationNote || '点击已收录的世代查看名录。'}</p>
      <div className="poem">
        {chars.map((c, i) => {
          const gen = effectiveFirstGen ? effectiveFirstGen + i : null
          const count = generations.get(gen)
          const isCurrent = gen != null && gen === latestGen
          return (
            <button
              key={i}
              className={isCurrent ? 'currentGen' : undefined}
              disabled={!count}
              onClick={() => directory({ gen })}
              aria-label={
                c +
                (gen ? ' · 第' + cn(gen) + '世' : '') +
                (isCurrent ? ' · 当前最新辈' : '') +
                (count ? ' · ' + count + ' 条' : '')
              }
              title={count ? '查看第' + cn(gen) + '世的 ' + count + ' 条记录' : undefined}
            >
              {isCurrent && <span className="genTag">当前</span>}
              <b>{c}</b>
              {gen && gen <= 200 && <small>第{gen}世</small>}
              {count ? <em>{count}人</em> : null}
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function Introduction({
  book,
  stats,
  read,
  page,
  edit,
  nav,
  directory,
  readOnly,
  index,
  focus,
  extractIntro,
  extracting,
}) {
  const info = { ...emptyIntro, ...book.intro }
  const [expanded, more] = useState(false)
  const [fullSummary, setFullSummary] = useState(false)
  const first = stats.generations[0]?.[0],
    last = stats.generations.at(-1)?.[0]
  const title = book.title
  const open = () => (book.source ? read(page) : nav(0))
  const chapters = info.chapters
  const hasExplicitBranches = info.branchIds.some((id) => index.ids.has(id))
  const branches = hasExplicitBranches
    ? info.branchIds.map((id) => index.ids.get(id)).filter(Boolean)
    : index.roots.slice(0, 8)
  // 若尚未手动录入或提取原谱目录，自动生成各世代首次出现的原页索引
  const genPages = !chapters.length && book.source
    ? (() => {
        const seen = new Map()
        for (const r of book.rows) {
          if (r.page && (!seen.has(r.gen) || r.page < seen.get(r.gen))) seen.set(r.gen, r.page)
        }
        return [...seen.entries()]
          .sort(([a], [b]) => a - b)
          .map(([gen, p]) => ({ page: p, title: '第' + cn(gen) + '世世系' }))
      })()
    : []
  const displayChapters = chapters.length ? chapters : genPages
  const summaryText =
    info.summary ||
    (first
      ? '本谱已收录第' +
        cn(first) +
        '世至第' +
        cn(last) +
        '世的 ' +
        book.rows.length +
        ' 条世系记录。点击世系图谱，可从各支起点逐代查阅族人。'
      : '本谱尚未收录族人。')
  const isLongSummary = summaryText.length > 260 || summaryText.split(/\n/).length > 4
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
            {isLongSummary && !fullSummary ? summaryText.slice(0, 260).trimEnd() + '…' : summaryText}
          </p>
          {isLongSummary && (
            <button className="summaryToggle" onClick={() => setFullSummary(!fullSummary)}>
              {fullSummary ? '收起简介' : '展开全部简介'}
            </button>
          )}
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
          <Generations {...{ info, stats, rows: book.rows, directory }} />
          {!!branches.length && (
            <section className="clanBlock">
              <h2>{hasExplicitBranches ? '谱载房支' : '主要支系（自动归集）'}</h2>
              <p>
                {info.branchNote ||
                  (hasExplicitBranches ? '' : '当前未手动指定房支，先展示规模最大的支系起点，可在编辑简介中调整。')}
              </p>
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
          {book.source && displayChapters.length > 0 && (
            <section className="chapterBlock">
              <h2>
                <BookMarked />
                {chapters.length ? '原谱目录' : '世系原页索引'}
              </h2>
              {(expanded ? displayChapters : displayChapters.slice(0, 14)).map((c) => (
                <button key={c.page + '-' + c.title} onClick={() => read(c.page)}>
                  {c.title}
                  <i />
                  <span>{c.page}</span>
                </button>
              ))}
              {displayChapters.length > 14 && (
                <button className="moreChapters" onClick={() => more(!expanded)} aria-expanded={expanded}>
                  {expanded ? '收起目录' : '展开全部 ' + displayChapters.length + ' 节'}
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
