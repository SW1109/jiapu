import React, { useLayoutEffect, useMemo, useState, useRef } from 'react'
import { calculateTree } from 'family-chart'
import { select } from 'd3-selection'
import { zoom, zoomIdentity } from 'd3-zoom'
import {
  Minus,
  Plus,
  ChevronDown,
  Maximize,
  Minimize,
  Scan,
  LocateFixed,
  Layers3,
  UserRoundPlus,
  ArrowUp,
  ArrowLeft,
  Route,
} from 'lucide-react'
import { cn } from './book.mjs'
import { isAdopted } from './research.mjs'
import Portrait from './Portrait.jsx'

const W = 182,
  H = 102,
  gap = 215
function layout(root, index, depth, toggles) {
  const data = []
  function walk(p, level) {
    const kids = index.children.get(p.id) || []
    const open = toggles[p.id] ?? level + 1 < depth
    data.push({
      id: p.id,
      data: { gender: p.sex === '女' ? 'F' : 'M', open },
      rels: { parents: level ? [p.parent] : [], children: open ? kids.map((k) => k.id) : [], spouses: [] },
    })
    if (open) kids.forEach((k) => walk(k, level + 1))
  }
  walk(root, 0)
  const tree = calculateTree(data, {
    main_id: root.id,
    single_parent_empty_card: false,
    node_separation: gap,
    level_separation: 200,
    sortChildrenFunction: () => 0,
  })
  const nodes = tree.data.map((d) => ({
    id: d.data.id,
    p: index.ids.get(d.data.id),
    open: d.data.data.open,
    x: d.x,
    y: d.y,
    level: d.depth,
  }))
  const left = Math.min(...nodes.map((d) => d.x)),
    right = Math.max(...nodes.map((d) => d.x))
  const mid = (left + right) / 2
  for (const n of nodes) n.x -= mid
  const top = nodes.find((n) => n.id === root.id)
  top.x = 0
  const first = nodes.filter((n) => n.level === 1)
  if (
    first.length === 2 &&
    nodes.length > 4 &&
    nodes.length <= 9 &&
    nodes.every((n) => n.level <= 2) &&
    first.every((n) => nodes.some((a) => a.p.parent === n.id))
  ) {
    first[0].x = -rightSpan() * 0.255
    first[1].x = rightSpan() * 0.255
  }
  function rightSpan() {
    return right - left + W
  }
  return { nodes, width: rightSpan(), levels: 1 + Math.max(...nodes.map((d) => d.level)) }
}
export default function Tree({
  root,
  index,
  show,
  branch,
  focus,
  add,
  back,
  canBack,
  readOnly,
  kin,
  viewSwitch,
}) {
  const [depth, setDepth] = useState(3),
    [changes, setChanges] = useState({}),
    [full, setFull] = useState(false)
  const [box, setBox] = useState({ w: 0, h: 0 }),
    [tr, setTr] = useState(zoomIdentity)
  const stage = useRef(),
    behavior = useRef(),
    anchor = useRef()
  const { nodes, width, levels } = useMemo(
    () => layout(root, index, depth, changes),
    [index, depth, changes, root],
  )
  const compact = box.w < 740
  const narrow = box.w <= 580 || (box.w <= 910 && box.h > box.w)
  const small =
    narrow &&
    levels === 3 &&
    nodes.filter((n) => n.level === 1).length <= 2 &&
    nodes.filter((n) => n.level === 2).length <= 6
  const visibleWidth = small ? 460 : width
  const space = Math.max(160, box.h - (compact ? 188 : 205))
  const step = levels === 3 ? Math.max(174, Math.min(230, (space - H - 26) / 2)) : 190
  const height = (levels - 1) * step + H + 18
  const pos = new Map(nodes.map((n) => [n.id, { ...n, y: n.level * step }]))
  if (small) {
    const second = [...pos.values()].filter((n) => n.level === 1).sort((a, b) => a.x - b.x)
    const last = [...pos.values()].filter((n) => n.level === 2).sort((a, b) => a.x - b.x)
    second.forEach((n, i) => (n.x = (i - (second.length - 1) / 2) * 244))
    last.forEach((n, i) => {
      n.x = (i - (last.length - 1) / 2) * 75
      n.slim = true
    })
    if (second.length === 2 && last.length >= 5 && last[0].p.parent !== last.at(-1).p.parent) {
      if (last[1].p.parent === second[1].id) second[0].x = -137
      if (last.at(-2).p.parent === second[0].id) second[1].x = 137
    }
  }
  function apply(t) {
    select(stage.current).call(behavior.current.transform, t)
  }
  function fit(all = false) {
    const k = Math.min(
      (box.w - (compact ? 20 : 235)) / visibleWidth,
      space / height,
      small ? (box.w > 620 ? 1.24 : 1) : 1.12,
    )
    const scale = Math.max(all || depth === 200 ? 0.004 : small ? 0.61 : compact ? 0.74 : 0.57, k)
    apply(
      zoomIdentity
        .translate(
          box.w / 2,
          (box.h - (compact ? 0 : 2)) / 2 - (height / 2 - H / 2) * scale + (small ? -13 : -6),
        )
        .scale(scale),
    )
  }
  function zoomBy(k) {
    select(stage.current).call(behavior.current.scaleBy, k)
  }
  useLayoutEffect(() => {
    const el = stage.current,
      observer = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    behavior.current = zoom()
      .scaleExtent([0.004, 2.8])
      .clickDistance(6)
      .on('zoom', (e) => setTr(e.transform))
    select(el).call(behavior.current).on('dblclick.zoom', null)
    const key = (e) => {
      if (e.key === 'Escape') setFull(false)
    }
    window.addEventListener('keydown', key)
    return () => {
      observer.disconnect()
      select(el).on('.zoom', null)
      window.removeEventListener('keydown', key)
    }
  }, [])
  useLayoutEffect(() => {
    if (!box.w || !box.h) return
    const target = pos.get(anchor.current)
    anchor.current = null
    if (target && !small && (width > box.w * 1.3 || height > space * 1.4)) {
      const k = Math.min(1.4, Math.max(compact ? 0.82 : 0.72, tr.k))
      const y = target.open ? Math.max(125, box.h * 0.32) : box.h / 2
      apply(zoomIdentity.translate(box.w / 2 - target.x * k, y - target.y * k).scale(k))
    } else fit()
  }, [box, depth, changes, root])
  const visible = [...pos.values()].filter(
    (n) =>
      Math.abs(n.x * tr.k + tr.x - box.w / 2) < box.w / 2 + W * tr.k &&
      Math.abs(n.y * tr.k + tr.y - box.h / 2) < box.h / 2 + H * tr.k,
  )
  return (
    <section className={'tree ' + (full ? 'full' : '')}>
      <div
        className="stage"
        tabIndex={0}
        aria-label="世系图，方向键平移，加减键缩放"
        ref={stage}
        onKeyDown={(e) => {
          const d = { ArrowLeft: [75, 0], ArrowRight: [-75, 0], ArrowDown: [0, -75], ArrowUp: [0, 75] }[e.key]
          if (d) {
            e.preventDefault()
            apply(tr.translate(d[0] / tr.k, d[1] / tr.k))
          }
          if (e.key === '+' || e.key === '-') zoomBy(e.key === '+' ? 1.2 : 1 / 1.2)
        }}
      >
        <div
          className="world"
          style={{ transform: 'translate(' + tr.x + 'px,' + tr.y + 'px) scale(' + tr.k + ')' }}
        >
          <svg className="links" width="1" height="1" overflow="visible" aria-hidden="true">
            {[...pos.values()].map((n) => {
              const p = pos.get(n.p.parent)
              if (!p) return null
              const middle = (n.y + p.y) / 2 + 5
              const r = Math.min(12, Math.abs(n.x - p.x) / 2),
                s = Math.sign(n.x - p.x)
              const path =
                'M' +
                p.x +
                ',' +
                (p.y + H / 2) +
                'V' +
                middle +
                'H' +
                (n.x - r * s) +
                'Q' +
                n.x +
                ',' +
                middle +
                ' ' +
                n.x +
                ',' +
                (middle + r) +
                'V' +
                (n.y - H / 2)
              return (
                <g key={n.id} className={isAdopted(n.p) ? 'adopted' : undefined}>
                  <path d={path} strokeDasharray={isAdopted(n.p) ? '6 5' : undefined} />
                  <rect
                    x={n.x - 4}
                    y={n.y - H / 2 - 4}
                    width="8"
                    height="8"
                    transform={'rotate(45 ' + n.x + ' ' + (n.y - H / 2) + ')'}
                  />
                </g>
              )
            })}
          </svg>
          {visible.map(({ p, x, y, open, slim }) => {
            const kids = index.children.get(p.id)?.length
            return (
              <div
                key={p.id}
                className={
                  'leaf ' +
                  (slim ? 'slim ' : '') +
                  (p.id === root.id ? 'ancestor ' : '') +
                  (p.sex === '女' ? 'female' : '')
                }
                style={{ left: x - (slim ? 32 : W / 2), top: y - H / 2 }}
              >
                <button className="plaque" onClick={() => show(p)}>
                  <i />
                  <Portrait p={p} />
                  <span className="inscription">
                    <b style={{ fontSize: p.name.length > 3 ? 19 : p.name.length === 3 ? 24 : 27 }}>
                      {p.name}
                    </b>
                    <small>
                      {p.id === root.id ? '第' + cn(p.gen) + '世' : p.rank || '第' + cn(p.gen) + '世'}
                    </small>
                    {!slim && p.partners.length > 0 && (
                      <em className="partnerBrief">
                        {p.partners[0].kind || '配'} {p.partners[0].name}
                        {p.partners.length > 1 ? ' 等' + p.partners.length + '人' : ''}
                      </em>
                    )}
                  </span>
                </button>
                {!!kids && (
                  <button
                    className="expand"
                    aria-label={(open ? '收起' : '展开') + p.name + '的子女'}
                    onClick={() => {
                      anchor.current = p.id
                      setChanges({ ...changes, [p.id]: !open })
                    }}
                  >
                    <span>
                      {open ? (
                        <Minus />
                      ) : (
                        <>
                          <Plus />
                          {kids}
                        </>
                      )}
                    </span>
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
      {!compact &&
        Array.from({ length: levels }, (_, i) => {
          const top = tr.y + i * step * tr.k
          return !visible.some((n) => n.level === i && (n.x - W / 2) * tr.k + tr.x < box.w * 0.035 + 70) &&
            top > 108 &&
            top < box.h - 86 &&
            tr.k > 0.34 ? (
            <div key={i} style={{ top }} className="generation">
              {cn(root.gen + i)}世
            </div>
          ) : null
        })}
      <div className="treeTitle">
        <button onClick={branch}>
          {root.name}
          {root.sex === '男' && !root.name.startsWith('名讳') ? '公' : ''}支系
          <ChevronDown size={21} />
        </button>
        <div className="subtitle">
          第{cn(root.gen)}世起 <em /> 支系 {index.size.get(root.id).toLocaleString()} 人
        </div>
      </div>
      <div className="treeActions">
        {viewSwitch}
        {canBack && (
          <button onClick={back} title="返回上次查看" aria-label="返回上次查看">
            <ArrowLeft />
          </button>
        )}
        {root.parent && (
          <button title="向上查找" aria-label="向上查找" onClick={() => focus(index.ids.get(root.parent))}>
            <ArrowUp />
            <span>上代</span>
          </button>
        )}
        <button onClick={() => kin(root)} title="查亲缘" aria-label="查亲缘">
          <Route />
          <span>查亲缘</span>
        </button>
        <label className="control">
          <Layers3 />
          <select
            aria-label="展示代数"
            value={depth}
            onChange={(e) => {
              setChanges({})
              setDepth(+e.target.value)
            }}
          >
            {[2, 3, 4, 5, 200].map((d) => (
              <option key={d} value={d}>
                {d === 200 ? '全部世代' : '展示' + cn(d) + '代'}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={readOnly ? 'tools readonly' : 'tools'}>
        <button title="缩小" onClick={() => zoomBy(0.83)}>
          <Minus />
        </button>
        <button className="scale" title="实际大小" onClick={() => zoomBy(1 / tr.k)}>
          {Math.round(tr.k * 100)}%
        </button>
        <button title="放大" onClick={() => zoomBy(1.2)}>
          <Plus />
        </button>
        <i />
        <button title="适应画布" onClick={() => fit(true)}>
          <Scan />
        </button>
        <button title="回到中心" onClick={() => fit()}>
          <LocateFixed />
        </button>
        <i />
        <button title={full ? '退出全屏' : '全屏浏览'} onClick={() => setFull(!full)}>
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      {!readOnly && (
        <button className="primary newMember" onClick={add} aria-label="新增族人">
          <UserRoundPlus />
          <span>新增族人</span>
        </button>
      )}
      <div className="legend">
        <i />
        直系 <i />
        嗣承
      </div>
    </section>
  )
}
