import React, { useLayoutEffect, useRef, useState } from 'react'
import { select as d3Select } from 'd3-selection'
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom'
import { Minus, Plus, Scan } from 'lucide-react'
import { routeNames as kinds } from './archive.mjs'
import './migration.css'

const limit = 8

// Equirectangular projection with the standard parallel at the centre of the places.
function project(places, w, h, tr) {
  const lons = places.map((p) => p.lon)
  const lats = places.map((p) => p.lat)
  const west = Math.min(...lons),
    east = Math.max(...lons)
  const south = Math.min(...lats),
    north = Math.max(...lats)
  const lon = (west + east) / 2,
    lat = (north + south) / 2
  const cos = Math.max(0.15, Math.cos((lat * Math.PI) / 180))
  const padding = w < 500 ? 84 : 132
  const sy =
    tr.k *
    Math.min((w - padding) / Math.max(1, (east - west) * cos), (h - 111) / Math.max(1, north - south), 145)
  const sx = sy * cos
  const x = (v) => tr.applyX(w / 2) + (v - lon) * sx
  const y = (v) => tr.applyY(h / 2) - (v - lat) * sy
  return { x, y, sx, sy, west, east, north, south }
}

function Grid({ projection, w, h }) {
  const { x, y, sx, sy, west, east, north, south } = projection
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60].find((v) => v * sx >= 64) || 90
  const ticks = []
  for (let i = Math.ceil(-180 / step); i * step <= 180; i++) {
    const v = Math.round(i * step * 10) / 10
    if (x(v) >= 0 && x(v) <= w)
      ticks.push(
        <g key={'x' + v}>
          <path d={`M${x(v)} 0v${h}`} />
          {x(v) > 62 && x(v) < w - 36 && (
            <text x={x(v)} y={16} textAnchor="middle">
              {Math.abs(v)}°{v < 0 ? 'W' : 'E'}
            </text>
          )}
        </g>,
      )
    if (Math.abs(v) <= 90 && y(v) >= 0 && y(v) <= h)
      ticks.push(
        <g key={'y' + v}>
          <path d={`M0 ${y(v)}h${w}`} />
          {y(v) > 56 && y(v) < h - 50 && (
            <text x={8} y={y(v) - 4}>
              {Math.abs(v)}°{v < 0 ? 'S' : 'N'}
            </text>
          )}
        </g>,
      )
  }
  const distance = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((v) => (v * sy) / 111 > 36)
  return (
    <>
      {west >= 83 && east <= 142 && north <= 56 && south >= 15 && (
        <image
          className="mm-relief"
          href="/atlas-relief.webp"
          preserveAspectRatio="none"
          x={x(83)}
          y={y(56)}
          width={59 * sx}
          height={41 * sy}
        />
      )}
      <g className="mm-grid">{ticks}</g>
      <g transform="translate(33 37)" className="mm-north">
        <circle r="15" fill="none" stroke="currentColor" strokeWidth=".7" />
        <path d="M0 -20L6 9L0 4L-6 9Z" />
        <path d="M0 -16L4 6L0 3Z" fill="var(--paper)" />
        <text y="-22" textAnchor="middle">
          北
        </text>
      </g>
      {distance && (
        <g className="mm-distance" transform={`translate(18 ${h - 16})`}>
          <text y="-7">约 {distance} 公里</text>
          <path
            d={`M0 -4v4h${(distance * sy) / 111}v-4`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </g>
      )}
    </>
  )
}

function road(a, b, kind) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  const bend = Math.min(0.92, Math.max(23 / (length || 1), kind === 'branch' ? 0.42 : 0.24))
  const at = (t) => ({
    x: a.x + t * dx + 2 * (1 - t) * t * dy * bend,
    y: a.y + t * dy - 2 * (1 - t) * t * dx * bend,
  })
  const path = `M${a.x} ${a.y} Q${a.x + dx / 2 + dy * bend} ${a.y + dy / 2 - dx * bend} ${b.x} ${b.y}`
  const marker = `translate(${at(0.5).x} ${at(0.5).y}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`
  return { path, kind, at, marker, length }
}

function Road({ path, kind, marker, length }) {
  return (
    <g className={'mm-road ' + kind} fill="none" strokeLinecap="round">
      <path d={path} stroke="var(--paper)" strokeWidth="5" opacity=".65" />
      <path d={path} stroke="currentColor" strokeWidth="2.7" />
      {kind !== 'collaboration' && length > 29 && (
        <path transform={marker} d="M-6 -6L8 0L-6 6L-3 0Z" fill="currentColor" />
      )}
    </g>
  )
}

// Coalesce neighbouring markers in the broad view. The detailed view keeps each exact point.
function groupPlaces(places, projection, scale, selected) {
  const positions = places.map((p) => ({
    id: p.id,
    name: p.name,
    x: projection.x(p.lon),
    y: projection.y(p.lat),
  }))
  const distance = positions.length <= 5 || scale >= limit ? 0 : scale < 2 ? 34 : 19
  const points = []
  const ids = new Map()
  for (const p of positions) {
    if (ids.has(p.id)) continue
    const group = { ...p, members: [p] }
    points.push(group)
    ids.set(p.id, group)
    if (distance) {
      for (const member of group.members) {
        for (const q of positions) {
          if (!ids.has(q.id) && Math.hypot(q.x - member.x, q.y - member.y) < distance) {
            ids.set(q.id, group)
            group.members.push(q)
          }
        }
      }
      const current = group.members.find((q) => q.id === selected)
      if (current) Object.assign(group, current)
      else
        for (const key of ['x', 'y'])
          group[key] = group.members.reduce((sum, q) => sum + q[key], 0) / group.members.length
    }
  }
  return { points, ids }
}

// Keep the selected place visible, suppressing lower-priority labels when there is no room.
function labelPoints(points, roads, w, h, selected) {
  const occupied = [
    { x: 28, y: 30, width: 56 },
    { x: 45, y: h - 24, width: 90 },
  ]
  const lines = roads.flatMap((r) => Array.from({ length: 11 }, (_, i) => r.at(i / 10)))
  const priority = [...points].sort((a, b) => Number(b.id === selected) - Number(a.id === selected))
  for (const p of priority) {
    if (p.members.length > 1 && p.id !== selected) continue
    if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue
    const width = Math.min(118, (w < 500 ? 15 : 18) * [...p.name].length + 22)
    const gap = width / 2 + (p.members.length > 1 ? 23 : 16)
    const side = p.x > w / 2 ? gap : -gap
    const dy0 = p.members.length > 1 ? 39 : 32
    const options = [
      [0, -dy0],
      [side, 0],
      [-side, 0],
      [0, dy0],
      [side, -30],
      [-side, 30],
      [side, 30],
      [-side, -30],
    ]
    const available = options.filter(([dx, dy]) => {
      const cx = p.x + dx,
        cy = p.y + dy
      return (
        cx > width / 2 + 4 &&
        cx < w - width / 2 - 4 &&
        cy > 18 &&
        cy < h - 18 &&
        !points.some(
          (q) =>
            Math.abs(q.x - cx) < width / 2 + (q.members.length > 1 ? 19 : 11) &&
            Math.abs(q.y - cy) < (q.members.length > 1 ? 35 : 29),
        ) &&
        !occupied.some((q) => Math.abs(q.x - cx) < (width + q.width) / 2 + 6 && Math.abs(q.y - cy) < 36)
      )
    })
    if (!available.length && p.id !== selected) continue
    const [dx, dy] =
      available.find(
        ([dx, dy]) =>
          !lines.some((q) => Math.abs(q.x - p.x - dx) < width / 2 + 7 && Math.abs(q.y - p.y - dy) < 21),
      ) ||
      available[0] ||
      options[0]
    p.label = { x: p.x + dx, y: p.y + dy, width }
    occupied.push(p.label)
  }
}

export default function MigrationMap({ places, routes, selected, select }) {
  const stage = useRef(),
    behavior = useRef()
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [tr, setTr] = useState(zoomIdentity)
  const { w, h } = box
  function reset() {
    d3Select(stage.current).call(behavior.current.transform, zoomIdentity)
  }
  function zoomBy(factor) {
    d3Select(stage.current).call(behavior.current.scaleBy, factor)
  }
  useLayoutEffect(() => {
    const el = stage.current
    const observer = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    behavior.current = zoom()
      .scaleExtent([1, limit])
      .clickDistance(6)
      .filter((e) =>
        e.type === 'wheel'
          ? e.ctrlKey
          : !e.button && !e.target.closest('button') && (zoomTransform(el).k > 1 || e.touches?.length > 1),
      )
      .on('zoom', (e) => setTr(e.transform))
    d3Select(el).call(behavior.current).on('dblclick.zoom', null)
    return () => {
      observer.disconnect()
      d3Select(el).on('.zoom', null)
    }
  }, [])
  useLayoutEffect(() => {
    behavior.current.translateExtent([
      [0, 0],
      [w, h],
    ])
    reset()
  }, [w, h, places.length])

  const projection = w > 130 && h > 120 && places.length ? project(places, w, h, tr) : null
  const { points, ids } = groupPlaces(projection ? places : [], projection, tr.k, selected)
  const roads = routes
    .filter((r) => ids.has(r.from) && ids.has(r.to) && ids.get(r.from) !== ids.get(r.to))
    .map((r) => road(ids.get(r.from), ids.get(r.to), r.kind))
  labelPoints(points, roads, w, h, selected)
  function expand(p) {
    const [x, y] = tr.invert([p.x, p.y])
    d3Select(stage.current).call(behavior.current.scaleBy, 2.75).call(behavior.current.translateTo, x, y)
  }
  useLayoutEffect(() => {
    const p = ids.get(selected)
    if (p && (p.x < 40 || p.x > w - 40 || p.y < 45 || p.y > h - 45)) reset()
  }, [selected])

  return (
    <div className="migration-map">
      <div
        className={'mm-stage' + (tr.k > 1 ? ' is-zoomed' : '')}
        ref={stage}
        tabIndex="0"
        role="group"
        aria-label="迁徙示意图，按加减键缩放，方向键平移，按零复位"
        onKeyDown={(e) => {
          const move = { ArrowLeft: [65, 0], ArrowRight: [-65, 0], ArrowUp: [0, 65], ArrowDown: [0, -65] }[
            e.key
          ]
          if (move) {
            e.preventDefault()
            d3Select(stage.current).call(behavior.current.translateBy, move[0] / tr.k, move[1] / tr.k)
          }
          if (e.key === '+' || e.key === '-') zoomBy(e.key === '+' ? 1.5 : 1 / 1.5)
          if (e.key === '0') reset()
        }}
      >
        {projection && (
          <svg aria-hidden="true" width={w} height={h}>
            <Grid {...{ projection, w, h }} />
            {roads.map((r, i) => (
              <Road key={i} {...r} />
            ))}
            {points.map((p) => (
              <g
                key={p.id}
                className="mm-pin"
                onClick={() => (p.members.length > 1 ? expand(p) : select(p.id))}
              >
                <title>{p.members.map((q) => q.name).join('、')}</title>
                {p.label && <path d={`M${p.x} ${p.y} L${p.label.x} ${p.label.y}`} stroke="currentColor" />}
                {p.id === selected && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r="12"
                    fill="currentColor"
                    fillOpacity=".24"
                    stroke="currentColor"
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={p.id === selected ? 7 : 5}
                  fill="currentColor"
                  stroke="var(--paper)"
                  strokeWidth="2"
                />
                <circle cx={p.x} cy={p.y} r="11" fill="transparent" />
              </g>
            ))}
          </svg>
        )}
        {points
          .filter((p) => p.label)
          .map((p) => (
            <button
              type="button"
              key={p.id}
              title={p.name}
              className="mm-label"
              style={{ left: p.label.x, top: p.label.y, width: p.label.width }}
              aria-pressed={selected === p.id}
              onClick={() => select(p.id)}
            >
              <span>{p.name}</span>
            </button>
          ))}
        {points
          .filter((p) => p.members.length > 1 && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h)
          .map((p) => {
            const title = '放大查看' + p.members.map((q) => q.name).join('、')
            return (
              <button
                type="button"
                key={p.id}
                className="mm-cluster"
                style={{ left: p.x, top: p.y }}
                title={title}
                aria-label={title}
                onClick={() => expand(p)}
              >
                {p.members.length}
              </button>
            )
          })}
        {!places.length && <span>暂无定位地点</span>}
      </div>
      <div className="mm-footer">
        <div className="mm-legend">
          {Object.entries(kinds).map(([kind, name]) => (
            <span className={kind} key={kind}>
              <i />
              {name}
            </span>
          ))}
        </div>
        <div className="mm-actions">
          <button
            type="button"
            title="缩小地图"
            aria-label="缩小地图"
            disabled={tr.k <= 1}
            onClick={() => zoomBy(1 / 1.5)}
          >
            <Minus />
          </button>
          <button
            type="button"
            title="放大地图"
            aria-label="放大地图"
            disabled={tr.k >= limit}
            onClick={() => zoomBy(1.5)}
          >
            <Plus />
          </button>
          <button type="button" title="查看全图" aria-label="查看全图" disabled={tr.k === 1} onClick={reset}>
            <Scan />
          </button>
        </div>
      </div>
    </div>
  )
}
