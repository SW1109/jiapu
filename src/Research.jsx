import Insights from './Insights.jsx'
import React, { useMemo, useState } from 'react'
import {
  ArrowUp,
  ArrowDown,
  ArrowLeftRight,
  ChevronRight,
  Search,
  GitBranch,
  Users,
  BookOpen,
  Layers3,
  Printer,
} from 'lucide-react'
import { cn } from './book.mjs'
import { chronicle } from './archive.mjs'
import { relationship, isAdopted, normalizeSearchText } from './research.mjs'
import { familyPath } from './relations.mjs'
import Portrait from './Portrait.jsx'

export function Overview({ book, index, stats, directory, focus, nav, printBook }) {
  const max = Math.max(1, ...stats.generations.map(([, n]) => n))
  return (
    <div className="sheet overview">
      <div className="row">
        <h1>族谱概览</h1>
        <div className="row push">
          {printBook && (
            <button onClick={printBook}>
              <Printer />
              打印谱书
            </button>
          )}
          <button onClick={() => directory({})}>
            全部名录
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="metrics">
        {[
          [Users, '世系记录', book.rows.length],
          [BookOpen, '配偶记载', stats.partners],
          [Layers3, '有记录的世代', stats.generations.length],
          [GitBranch, '独立起点', index.roots.length],
        ].map(([Icon, label, n]) => (
          <div key={label}>
            <span className="muted">
              <Icon />
              {label}
            </span>
            <strong>{n.toLocaleString()}</strong>
          </div>
        ))}
      </div>
      <Insights {...{ book, index, directory }} />
      <h3>家族史料</h3>
      <div className="checks">
        {[
          ['收录地点', book.atlas?.places.length || 0, 6, {}],
          ['传记篇数', book.atlas?.articles.length || 0, 7, {}],
          ['有照片的族人', book.rows.filter((p) => p.story?.portrait).length, 7, { filter: 'portrait' }],
          ['大事记条目', chronicle(book).length, 8, {}],
        ].map(([label, count, tab, params]) => (
          <button key={label} onClick={() => nav(tab, params)}>
            {label}
            <b className="push">{count}</b>
            <ChevronRight />
          </button>
        ))}
      </div>
      <h3>亲属关系</h3>
      <p>按登记的关系计数，待核对项单列。点击查看涉及的族人。配偶附记可在族人详情中关联独立档案。</p>
      <div className="checks">
        {stats.groups.map(({ id, label, total }) => (
          <button key={id} disabled={!total} onClick={() => directory({ check: id })}>
            {label}
            <b className="push">{total}</b>
            <ChevronRight />
          </button>
        ))}
      </div>
      <h3>修谱核查</h3>
      <p>点击查看对应记录。同名可能是不同族人。独立起点按未关联上代的记录计数，与原谱房支划分可能不同。</p>
      <div className="checks">
        {stats.checks.map(({ id, label, count }) => (
          <button key={id} disabled={!count} onClick={() => directory({ check: id })}>
            {label}
            <b className="push">{count}</b>
            <ChevronRight />
          </button>
        ))}
      </div>
      <div className="distribution">
        <section>
          <h3>各世记录</h3>
          {stats.generations.map(([gen, n]) => (
            <button className="bar" key={gen} onClick={() => directory({ gen })}>
              第{cn(gen)}世{' '}
              <i>
                <span style={{ width: (100 * n) / max + '%' }} />
              </i>
              <b>{n}</b>
            </button>
          ))}
        </section>
        <section>
          <h3>各支起点</h3>
          {index.roots.map((p) => (
            <div className="branchItem" key={p.id}>
              <button onClick={() => directory({ branch: p.id })}>
                <span>
                  {p.name}
                  <small>
                    第{cn(p.gen)}世 · {p.id}
                  </small>
                </span>
                <b className="push">{index.size.get(p.id)} 条</b>
              </button>
              <button onClick={() => focus(p)} aria-label={'查看' + p.name + '支系图'} title="查看支系图">
                <GitBranch />
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}

export function Picker({ index, selected, set, label, exclude, query = '' }) {
  const [q, search] = useState(query)
  const [pickGen, setPickGen] = useState('')
  const [open, toggle] = useState(!selected)
  const gens = useMemo(
    () => [...new Set([...index.ids.values()].map((p) => p.gen))].sort((a, b) => a - b),
    [index],
  )
  const value = q.trim()
  const needle = normalizeSearchText(value)
  const options = open
    ? [...index.ids.values()].filter(
        (p) =>
          p.id !== exclude &&
          (!pickGen || p.gen === Number(pickGen)) &&
          (!needle ||
            normalizeSearchText(p.name).includes(needle) ||
            normalizeSearchText(p.id).includes(needle)),
      )
    : []
  const exact = index.ids.get(value)
  if (open && exact && exact.id !== exclude) {
    const pos = options.indexOf(exact)
    if (pos > 0) options.unshift(...options.splice(pos, 1))
  }
  return (
    <div className="picker">
      <button type="button" className="source" aria-expanded={open} onClick={() => toggle(!open)}>
        <span className="pickerLabel">{label}</span>
        {selected ? (
          <>
            <Portrait p={selected} />
            <span>
              <b>{selected.name}</b>
              <small>
                第{cn(selected.gen)}世 · {selected.id}
              </small>
            </span>
          </>
        ) : (
          '选择族人'
        )}
        <Search />
      </button>
      {open && (
        <>
          <div className="pickerRow">
            <input
              aria-label={'查找' + label}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault()
              }}
              type="search"
              placeholder="输入族人姓名或编号"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            {gens.length > 1 && (
              <select
                aria-label="按世代筛选"
                value={pickGen}
                onChange={(e) => setPickGen(e.target.value)}
              >
                <option value="">全部世代</option>
                {gens.map((g) => (
                  <option key={g} value={g}>
                    第{cn(g)}世
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="choices">
            {options.slice(0, 25).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  set(p.id)
                  toggle(false)
                  search('')
                  setPickGen('')
                }}
              >
                <span>
                  <b>{p.name}</b> · 第{cn(p.gen)}世 · {p.id}
                  <small>
                    上代 {index.ids.get(p.parent)?.name || '未关联'}
                    {p.page ? ' · 原页 ' + p.page : ''}
                  </small>
                </span>
              </button>
            ))}
            {!options.length && <p>没有其他匹配的世系记录</p>}
            {options.length > 25 && (
              <p>显示前 25 / 共 {options.length} 位，可按世代或姓名缩小范围。</p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function Kinship({ index, initial, show }) {
  const [[a, b], pick] = useState(initial)
  const [mode, select] = useState(initial[2] || 'lineage')
  const lineage = mode === 'lineage'
  const result = b && (lineage ? relationship(index, a, b) : familyPath(index, a, b, mode))
  const inspect = (p) => show(p, [a, b, mode])
  return (
    <div className="kin">
      <div className="relationModes" role="group" aria-label="亲缘查询范围">
        {[
          ['lineage', '谱系'],
          ['birth', '生亲'],
          ['all', '全部亲属'],
        ].map(([key, title]) => (
          <button key={key} aria-pressed={mode === key} onClick={() => select(key)}>
            {title}
          </button>
        ))}
      </div>
      <p>
        {lineage
          ? '沿谱中上代追溯，保留嗣承记载。'
          : mode === 'birth'
            ? '只沿已核对的生父、生母上溯，查找共同先祖。'
            : '显示一条最短路径，包括谱系上代和已核对的亲属关系。婚配、嗣承不代表血缘。'}
      </p>
      <Picker index={index} label="起点" selected={index.ids.get(a)} set={(v) => pick([v, b])} exclude={b} />
      {b && (
        <button className="text swap" onClick={() => pick([b, a])}>
          <ArrowLeftRight />
          交换两人
        </button>
      )}
      <Picker index={index} label="终点" selected={index.ids.get(b)} set={(v) => pick([a, v])} exclude={a} />
      {b && !lineage && !result && (
        <section className="review" role="status">
          {mode === 'birth' ? '现有生父、生母记录未能连通两人。' : '暂未找到连接两人的亲属路径。'}
          配偶附记和待核对关系不参与计算。
        </section>
      )}
      {b && lineage && !result && (
        <section className="review" role="status">
          两人所在支系暂未连通，无法从现有记录确定亲缘。可回查两支起点的原谱记载。
          {[a, b].map((id) => {
            const p = index.ids.get(index.branch.get(id))
            return (
              <button key={id} onClick={() => inspect(p)}>
                {p.name} · 第{cn(p.gen)}世 <ChevronRight />
              </button>
            )
          })}
        </section>
      )}
      {result && !lineage && (
        <section aria-live="polite">
          <h3>
            {mode === 'birth' ? '生亲路径' : '亲属路径'} · {result.labels.length} 步
          </h3>
          {result.common && ![a, b].includes(result.common.id) && (
            <p>
              经共同先祖 {result.common.name} · {result.common.id}
            </p>
          )}
          {result.review && <p className="review">路径中有待核对的人物，请对照原谱。</p>}
          <div className="kinPath">
            {result.path.map((p, i) => (
              <React.Fragment key={p.id}>
                {i > 0 && (
                  <small>
                    <ArrowDown />
                    {result.labels[i - 1]}
                  </small>
                )}
                <button className={p === result.common ? 'common' : ''} onClick={() => inspect(p)}>
                  <Portrait p={p} />
                  <span>
                    <b>{p.name}</b>
                    <small>
                      第{cn(p.gen)}世 · {p.id}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              </React.Fragment>
            ))}
          </div>
        </section>
      )}
      {result && lineage && (
        <section aria-live="polite">
          <h3>
            {result.kind} ·{' '}
            {result.up === result.down ? '同辈' : '相差 ' + Math.abs(result.up - result.down) + ' 代'}
          </h3>
          <p>
            {result.up && result.down
              ? '最近共同先祖为 ' +
                result.common.name +
                '，从起点上溯 ' +
                result.up +
                ' 代，再下行 ' +
                result.down +
                ' 代。'
              : '从 ' +
                index.ids.get(a).name +
                (result.up ? ' 上溯 ' : ' 下行 ') +
                (result.up || result.down) +
                ' 代到 ' +
                index.ids.get(b).name +
                '。'}
          </p>
          {(result.adopted || result.review) && (
            <div className="review">
              {result.adopted && '路径含嗣承，不能据此确认血缘。'}
              {result.review && '路径有待核对记录，请对照原谱。'}
            </div>
          )}
          <div className="kinPath">
            {result.path.map((p, i) => {
              const edge = i <= result.up ? result.path[i - 1] : p
              return (
                <React.Fragment key={p.id}>
                  {i > 0 && (
                    <small>
                      {i <= result.up ? <ArrowUp /> : <ArrowDown />}
                      {isAdopted(edge) ? '嗣承 · ' : ''}
                      {edge.rank || (i <= result.up ? '上溯' : '下行')}
                    </small>
                  )}
                  <button onClick={() => inspect(p)} className={p === result.common ? 'common' : ''}>
                    <Portrait p={p} />
                    <span>
                      <b>{p.name}</b>
                      <small>
                        第{cn(p.gen)}世 · {p.id}
                      </small>
                    </span>
                    {p.review && <mark>待核对</mark>}
                    {p === result.common && !!result.up && !!result.down && <small>共同先祖</small>}
                    <ChevronRight />
                  </button>
                </React.Fragment>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
