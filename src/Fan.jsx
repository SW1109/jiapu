import React, { useMemo, useRef, useState, useLayoutEffect } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  GitBranch,
  UserRound,
  Users,
  Search,
} from 'lucide-react'
import Portrait from './Portrait.jsx'
import { cn } from './book.mjs'
import { isAdopted, normalizeSearchText } from './research.mjs'
import { HALF_ARC, RADIAN, polar, sectorPath, sectorsFor, ancestorSectorsFor } from './fan-model.mjs'
import './fan.css'

function personLabel(p, size) {
  return p.name + ' · 第' + cn(p.gen) + '世' + (p.rank ? ' · ' + p.rank : '') + ' · 本支 ' + size + ' 人'
}

function Sector({ entry, step, active, choose, focus }) {
  const { p, size, depth, color, start, end } = entry
  const inner = 96 + depth * step
  const r = inner + step / 2
  const arc = (end - start) * RADIAN * (r - 18)
  const mid = (end + start) / 2
  const [x, y] = polar(r, mid)
  // Subpixel wedges stay available in the generation roster and on selection.
  if (!active && arc < 1.4) return null
  const label = p.name
  const len = Array.from(label).length
  const wide = arc > Math.max(98, len * 24 + 18) && len <= 4
  const radial = !wide && arc > 32 && step > len * 19 + 6
  const degrees = mid > 0 ? mid - 90 : mid + 90
  const tangent = mid > 90 ? mid - 180 : mid < -90 ? mid + 180 : mid
  return (
    <g
      className={'fanSegment fanTone' + color + ' ring' + depth + (active ? ' selected' : '')}
      role="button"
      aria-label={personLabel(p, size)}
      aria-pressed={active}
      onClick={() => choose(entry)}
      onDoubleClick={() => size > 1 && focus(p)}
      tabIndex={arc >= 44 ? 0 : -1}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          choose(entry)
        }
      }}
    >
      <title>{personLabel(p, size)}</title>
      <path className="fanSlice" d={sectorPath(start, end, inner, inner + step)} />
      {isAdopted(p) && <path className="fanAdopted" d={sectorPath(start, end, inner + 3, inner + 7)} />}
      {(wide || radial) && (
        <g
          transform={'translate(' + x + ',' + y + ') rotate(' + (radial ? degrees : tangent) + ')'}
          className="fanCaption"
        >
          <text y={wide ? -7 : 1} className={radial ? 'narrow' : ''}>
            {label}
          </text>
          {wide && (
            <text y="18" className="fanCount">
              {size.toLocaleString()} 人
            </text>
          )}
        </g>
      )}
    </g>
  )
}

function Chart({ root, index, rings, choose, selected, focus, show, mode }) {
  const step = 210 / (rings.length || 1)
  return (
    <div className="fanArt">
      <svg
        viewBox="-330 -330 660 600"
        role="group"
        aria-label={root.name + (mode === 'ancestors' ? '先祖回溯扇形谱' : '后代扇形谱，逐世名录可查看小扇区')}
      >
        <g aria-hidden="true">
          <path className="fanGuide" d={sectorPath(-HALF_ARC, HALF_ARC, 96, 306)} />
          <path className="fanGuide" d={sectorPath(-HALF_ARC, HALF_ARC, 314, 315)} />
          {Array.from({ length: 93 }, (_, i) => {
            const a = -HALF_ARC + i * 3
            const [x1, y1] = polar(316, a),
              [x2, y2] = polar(i % 4 === 0 ? 325 : 320, a)
            return <line className="fanTick" key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
          })}
          {rings.map((ring, i) => (
            <g key={i}>
              <text y={132 + 54 * i} className="fanGen">
                {mode === 'ancestors' ? '上溯' + cn(i + 1) + '代' : '第' + cn(root.gen + i + 1) + '世'}
              </text>
            </g>
          ))}
        </g>
        {rings.map((ring, i) => (
          <g key={i}>
            {ring.map((entry) => (
              <Sector
                key={entry.p.id}
                {...{ entry, step, choose, focus }}
                active={entry.p.id === selected.id}
              />
            ))}
          </g>
        ))}
      </svg>
      <button className="fanCore" onClick={() => show(root)} title={'查看' + root.name + '详情'}>
        <Portrait p={root} />
        <b>{root.name}</b>
        <span>第{cn(root.gen)}世</span>
      </button>
    </div>
  )
}

function Descendants({ root, index, show, focus }) {
  const [mode, setMode] = useState('descendants'),
    [equal, setEqual] = useState(false),
    [id, select] = useState(''),
    [level, setLevel] = useState(0),
    [query, search] = useState('')
  const rings = useMemo(
    () => (mode === 'ancestors' ? ancestorSectorsFor(root, index) : sectorsFor(root, index, equal)),
    [root, index, equal, mode],
  )
  const selected = rings.flat().find((e) => e.p.id === id)?.p || root
  const current = Math.max(0, Math.min(level, rings.length - 1))
  const [page, turn] = useState(0)
  const needle = normalizeSearchText(query)
  const entries = (rings[current] || []).filter(
    ({ p }) =>
      !needle ||
      [p.name, p.id, index.ids.get(p.parent)?.name].some(
        (x) => x && normalizeSearchText(x).includes(needle),
      ),
  )
  const shown = Math.max(0, Math.min(page, Math.ceil(entries.length / 20) - 1))
  const picked = useRef()
  function choose(entry) {
    select(entry.p.id)
    search('')
    setLevel(entry.depth)
    turn(Math.floor(rings[entry.depth].indexOf(entry) / 20))
    picked.current.scrollIntoView({ block: 'nearest' })
  }
  return (
    <div className="fanGrid">
      <div className="fanGraph">
        <div className="fanScale" role="group" aria-label="扇形谱视角">
          <button
            aria-pressed={mode === 'descendants'}
            onClick={() => {
              setMode('descendants')
              setLevel(0)
              select('')
              turn(0)
            }}
          >
            后代谱
          </button>
          <button
            aria-pressed={mode === 'ancestors'}
            onClick={() => {
              setMode('ancestors')
              setLevel(0)
              select('')
              turn(0)
            }}
          >
            先祖谱
          </button>
          {mode === 'descendants' && !!rings.length && (
            <>
              <button aria-pressed={!equal} onClick={() => setEqual(false)}>
                按人数
              </button>
              <button aria-pressed={equal} onClick={() => setEqual(true)}>
                同辈均分
              </button>
            </>
          )}
        </div>
        {rings.length ? (
          <Chart {...{ root, index, rings, choose, selected, focus, show, mode }} />
        ) : (
          <div className="fanEmpty">
            <Portrait p={root} large />
            <h2>{root.name}</h2>
            <p>{mode === 'ancestors' ? '暂无已关联的谱系上代或生亲' : '本支暂无已关联的子女'}</p>
          </div>
        )}
        {!!rings.length && (
          <p className="fanHint">
            {mode === 'ancestors'
              ? '由中心向外回溯上代与已核对生亲（父左母右）'
              : equal
                ? '同一上代的子女平分扇区'
                : '按各支人数划分扇区，人数含本人'}
            {mode === 'descendants' && (
              <>
                <span> · </span>
                <i /> 嗣承
              </>
            )}
          </p>
        )}
      </div>
      <div className="fanInfo">
        <section className="fanPicked" ref={picked}>
          <div className="fanPerson" aria-live="polite">
            <Portrait p={selected} />
            <div>
              <h2>
                {selected.name}
                {isAdopted(selected) && <mark>嗣承</mark>}
                {selected.review && <mark>待核对</mark>}
              </h2>
              <small>
                第{cn(selected.gen)}世 · {selected.rank && selected.rank + ' · '}
                {selected.id}
              </small>
            </div>
          </div>
          <div className="fanMetrics">
            <div>
              <b>{index.size.get(selected.id).toLocaleString()}</b>本支人数
            </div>
            <div>
              <b>{index.children.get(selected.id)?.length || 0}</b>子女
            </div>
            <div>
              <b>{selected.partners.length}</b>配偶记载
            </div>
          </div>
          <div className="fanLinks">
            <button onClick={() => show(selected)}>
              <UserRound />
              族人详情
            </button>
            {selected !== root && (
              <button className="primary" onClick={() => focus(selected)}>
                <GitBranch />
                进入此支
              </button>
            )}
          </div>
        </section>
        {!!rings.length && (
          <section className="fanRoster">
            <div className="fanListHead">
              <h3>
                <Users />
                逐世名录
              </h3>
              <select
                aria-label="名录世代"
                value={current}
                onChange={(e) => {
                  setLevel(+e.target.value)
                  turn(0)
                  search('')
                }}
              >
                {rings.map((ring, i) => (
                  <option value={i} key={i}>
                    {mode === 'ancestors'
                      ? `上溯第${cn(i + 1)}代 · ${ring.length} 人`
                      : `第${cn(root.gen + i + 1)}世 · ${ring.length} 人`}
                  </option>
                ))}
              </select>
            </div>
            {(rings[current].length > 5 || query) && (
              <label className="fanSearch">
                <Search />
                <input
                  type="search"
                  aria-label="搜索本世族人"
                  placeholder="姓名、编号或上代姓名"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value)
                    turn(0)
                  }}
                />
              </label>
            )}
            {entries.slice(shown * 20, shown * 20 + 20).map(({ p, size, color, relationLabel }) => (
              <div className={'fanRecord fanTone' + color} key={p.id}>
                <button
                  aria-pressed={selected.id === p.id}
                  onClick={() => {
                    select(p.id)
                    picked.current.scrollIntoView({ block: 'nearest' })
                  }}
                >
                  <i />
                  <span>
                    <b>{p.name}</b> {relationLabel && <mark>{relationLabel}</mark>}{' '}
                    {isAdopted(p) && <mark>嗣承</mark>}
                    <small>
                      {index.ids.get(p.parent)?.name || '起点'} · {p.rank || '第' + cn(p.gen) + '世'} · {p.id}
                    </small>
                  </span>
                  {size.toLocaleString()} 人
                </button>
                <button
                  aria-label={p.name + (size > 1 ? '支系图' : '详情')}
                  title={size > 1 ? '进入此支' : '族人详情'}
                  onClick={() => (size > 1 ? focus(p) : show(p))}
                >
                  {size > 1 ? <GitBranch /> : <ChevronRight />}
                </button>
              </div>
            ))}
            {!entries.length && <p>本世未找到符合条件的记录</p>}
            {entries.length > 20 && (
              <div className="row center">
                <button disabled={!shown} onClick={() => turn(shown - 1)}>
                  上页
                </button>
                {shown + 1} / {Math.ceil(entries.length / 20)}
                <button disabled={(shown + 1) * 20 >= entries.length} onClick={() => turn(shown + 1)}>
                  下页
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

export default function Fan({ root, index, show, focus, branch, back, canBack }) {
  const scroller = useRef()
  useLayoutEffect(() => {
    scroller.current.scrollTop = 0
  }, [root.id])
  return (
    <section className="fanShell" aria-label="后代扇形谱">
      <div className="fanBar">
        {!!canBack && (
          <button aria-label="返回上次查看" title="返回上次查看" onClick={back}>
            <ArrowLeft />
          </button>
        )}
        {root.parent && (
          <button aria-label="向上查找" title="向上查找" onClick={() => focus(index.ids.get(root.parent))}>
            <ArrowUp />
          </button>
        )}
        <button aria-label="切换支系" title="切换支系" onClick={branch}>
          <span>{root.name}支系</span>
          <GitBranch className="fanBranchIcon" />
          <ChevronDown />
        </button>
      </div>
      <div className="fanBody" ref={scroller}>
        <Descendants key={root.id} {...{ root, index, show, focus }} />
      </div>
    </section>
  )
}
