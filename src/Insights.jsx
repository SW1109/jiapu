import React, { useMemo, useState } from 'react'
import { cn } from './book.mjs'
import { summarize } from './heritage.mjs'
import { ChartNoAxesColumn } from 'lucide-react'
import './insights.css'

export default function Insights({ book, index, directory }) {
  const [branch, choose] = useState(''),
    [mode, switchMode] = useState('gen')
  const rows = useMemo(
    () => (branch ? book.rows.filter((p) => index.branch.get(p.id) === branch) : book.rows),
    [index, branch, book],
  )
  const s = useMemo(() => summarize(rows), [rows])
  if (!book.rows.length) return null
  const total = rows.length
  const percent = (n) => (total ? ((n * 100) / total).toFixed(1) + '%' : '0%')
  const bars = mode === 'gen' ? s.generations : s.decades
  const max = Math.max(1, ...bars.map(([, n]) => n))
  const label = (value) => (mode === 'gen' ? cn(value) + '世' : value + '年代')
  const start = percent(s.sex['男']),
    end = percent(s.sex['男'] + s.sex['女'])
  return (
    <section className="insights">
      <div className="row">
        <h3>
          <ChartNoAxesColumn />
          族人分布
        </h3>
        <select
          aria-label="统计支系"
          value={branch}
          className="push"
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">全谱 · {book.rows.length} 条</option>
          {index.roots.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name} · {index.size.get(p.id)} 条 · {p.id}
            </option>
          ))}
        </select>
      </div>
      <div className="charts">
        <div className="columnPanel">
          <div className="chartToggle">
            <button aria-pressed={mode === 'gen'} onClick={() => switchMode('gen')}>
              按世代
            </button>
            <button aria-pressed={mode === 'decade'} onClick={() => switchMode('decade')}>
              按出生年代
            </button>
          </div>
          {bars.length ? (
            <div className="barViewport">
              <div className="columns">
                {bars.map(([key, n]) => (
                  <button
                    key={key}
                    onClick={() => directory({ branch, [mode]: key })}
                    aria-label={label(key) + ' · ' + n + ' 条'}
                    title={label(key) + ' · ' + n + ' 条'}
                  >
                    <span
                      style={{ height: (n / max) * 100 + '%', '--barLength': (n / max) * 100 + '%' }}
                      data-peak={n === max}
                    >
                      <b>{n}</b>
                    </span>
                    <small>{mode === 'gen' ? key + '世' : key}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="empty">本支暂无明确出生年份</p>
          )}
          <p>
            {mode === 'gen'
              ? '各世按世系条目计数，点击柱形可查名录。'
              : '按生平中明确写出的出生年份统计。已识别 ' +
                s.dated +
                ' 条，未计入 ' +
                (total - s.dated) +
                ' 条。'}
          </p>
        </div>
        <div className="sexChart">
          <b>录入性别</b>
          <div
            className="donut"
            style={{
              background:
                'conic-gradient(var(--chartA) 0 ' +
                start +
                ',var(--chartB) ' +
                start +
                ' ' +
                end +
                ',var(--line) ' +
                end +
                ' 100%)',
            }}
          >
            <strong>
              {total.toLocaleString()}
              <small>世系记录</small>
            </strong>
          </div>
          {Object.entries(s.sex).map(([sex, n]) => (
            <button key={sex} disabled={!n} onClick={() => directory({ sex, branch })}>
              <i />
              {sex}
              <b className="push">{n}</b>
              <span>{percent(n)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="coverage">
        {[
          [s.linked, '已关联上代'],
          [s.withPartner, '有配偶记载'],
          [s.withBio, '有生平记载'],
          [s.withPage, '有原页标注'],
        ].map(([n, label]) => (
          <div key={label}>
            {label}
            <b>{n} 条</b>
            <i>
              <span style={{ width: percent(n) }} />
            </i>
          </div>
        ))}
      </div>
      <p>以上统计仅含世系记录，不含配偶附记。性别按录入值汇总，旧谱收录与自动识别可能有偏差。</p>
    </section>
  )
}
