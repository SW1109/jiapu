import React, { useMemo, useDeferredValue, useRef } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  MapPinned,
  BookUser,
  CalendarRange,
  PenLine,
  Plus,
  MapPin,
  NotebookPen,
} from 'lucide-react'
import MigrationMap from './MigrationMap.jsx'
import Portrait from './Portrait.jsx'
import { cn } from './book.mjs'
import { chronicle, routeNames, emptyAtlas } from './archive.mjs'
import './archive.css'

export const sections = [
  ['迁徙地图', MapPinned],
  ['人物纪传', BookUser],
  ['家族大事记', CalendarRange],
]
export function ArchiveLinks({ book, nav, tab }) {
  const atlas = book.atlas || emptyAtlas
  const hints = useMemo(
    () =>
      tab
        ? []
        : [
            atlas.places.length ? atlas.places.length + ' 处地名 · 迁徙与联修' : '寻访故地与支派',
            atlas.articles.length ? atlas.articles.length + ' 篇传记 · 族人生平' : '族人生平与照片',
            chronicle(book).length + ' 条沿革与事迹',
          ],
    [tab, book, atlas],
  )
  return (
    <div className={tab ? 'archiveSwitch' : 'archiveLinks'}>
      {tab && (
        <button aria-label="返回卷首" onClick={() => nav(5)}>
          <ArrowLeft />
          <span>卷首</span>
        </button>
      )}
      {sections.map(([name, Icon], i) => (
        <button key={name} onClick={() => nav(i + 6)} aria-current={tab === i + 6 ? 'page' : undefined}>
          <Icon />
          <span>
            <b>{name}</b>
            {!tab && <small>{hints[i]}</small>}
          </span>
          {!tab && <ChevronRight />}
        </button>
      ))}
    </div>
  )
}

function Pages({ pages, book, read }) {
  if (!pages?.length) return null
  return (
    <div className="archivePages">
      {pages.map((n) =>
        book.source ? (
          <button key={n} onClick={() => read(n)}>
            第 {n} 页<ArrowUpRight />
          </button>
        ) : (
          <small key={n}>第 {n} 页</small>
        ),
      )}
    </div>
  )
}

function PlaceView({ atlas, view, update, book, read, index, visit, edit }) {
  const detail = useRef(null)
  const core = atlas.places.filter((p) => !p.extended)
  const term = (view.placeSearch || '').trim()
  const full = !!term || view.full || !core.length
  const places = full ? atlas.places : core
  const hits = term
    ? places.filter((p) =>
        [p.name, p.region, p.former, p.note, ...(p.people || []).map((id) => index.ids.get(id)?.name)].some(
          (text) => text?.includes(term),
        ),
      )
    : places
  const active =
    hits.find((p) => p.id === view.place) || hits[0] || places.find((p) => p.id === view.place) || places[0]
  const points = places.filter((p) => p.lat != null)
  const ids = new Set(points.map((p) => p.id))
  const routes = atlas.routes.filter(
    (r) => ids.has(r.from) && ids.has(r.to) && (!view.line || view.line === r.kind),
  )
  const get = (id) => atlas.places.find((x) => x.id === id)
  const select = (id) => {
    update({
      place: id,
      full: full || !!get(id)?.extended,
      placeSearch: hits.some((p) => p.id === id) ? term : '',
    })
    if (matchMedia('(max-width: 760px)').matches)
      requestAnimationFrame(() => {
        const sheet = detail.current
        if (!sheet) return
        const scroller = sheet.closest('.scroll')
        const y = sheet.getBoundingClientRect().top - scroller.getBoundingClientRect().top
        // Keep a portion of the map visible above the selected record.
        const goal = Math.max(0, scroller.clientHeight - 330)
        if (y > goal || y < 0) scroller.scrollBy({ top: y - (y < 0 ? 12 : goal) })
      })
  }
  const connected = atlas.routes.filter((r) => r.from === active?.id || r.to === active?.id)
  const change = (item) =>
    edit('places', item, (r) =>
      update({ place: r?.id, full: full || !!r?.extended, line: '', placeSearch: '' }),
    )
  return (
    <>
      <div className="archiveTitle">
        <div>
          <h1>迁徙地图</h1>
          <p>位置约至县市，连线仅示意两地关系。{full ? '点击数字放大相邻地点。' : '点击地名查阅原谱。'}</p>
        </div>
        {edit && (
          <button onClick={() => change()}>
            <Plus />
            新增地点
          </button>
        )}
      </div>
      {active ? (
        <>
          <div className="archiveFilters">
            {core.length > 0 && core.length < atlas.places.length && (
              <div className="archiveGroup">
                <button aria-pressed={!full} onClick={() => update({ full: false, placeSearch: '' })}>
                  源流主图
                </button>
                <button aria-pressed={!!full} onClick={() => update({ full: true, placeSearch: '' })}>
                  全部足迹 · {atlas.places.length}
                </button>
              </div>
            )}
            <select
              aria-label="地图连线"
              value={view.line || ''}
              onChange={(e) => update({ line: e.target.value })}
            >
              <option value="">全部连线</option>
              {Object.entries(routeNames).map(([k, n]) => (
                <option value={k} key={k}>
                  {n}
                </option>
              ))}
            </select>
            {atlas.places.length > 5 && (
              <input
                className="placeQuery"
                type="search"
                aria-label="查找迁徙地点"
                value={view.placeSearch || ''}
                placeholder="按地名、旧称或族人查找"
                onChange={(e) => update({ placeSearch: e.target.value })}
              />
            )}
          </div>
          <div className="mapLayout">
            <div>
              <MigrationMap
                key={full ? 'full' : 'core'}
                places={points}
                routes={routes}
                selected={active.id}
                select={select}
              />
              <div className="placeList">
                {!hits.length && <p role="status">未找到相关地点，地图仍显示全部足迹。</p>}
                {hits.map((p) => (
                  <button key={p.id} aria-pressed={p === active} onClick={() => select(p.id)}>
                    <small>{String(places.indexOf(p) + 1).padStart(2, '0')}</small>
                    {p.name}
                    {p.lat == null && ' · 未定位'}
                  </button>
                ))}
              </div>
            </div>
            <aside ref={detail} className="gazetteer" aria-live="polite">
              <div className="row">
                <span className="archiveStamp">{active.evidence}</span>
                {active.date || '迁年未详'}
                {edit && (
                  <button className="push" onClick={() => change(active)}>
                    <PenLine />
                    编辑地点
                  </button>
                )}
              </div>
              <h2>{active.name}</h2>
              {active.region && (
                <strong>
                  <MapPin />
                  {active.region}
                </strong>
              )}
              {active.former && <p>谱载地名　{active.former}</p>}
              {active.lat == null && <p>尚未定位，仅录地名。</p>}
              <p className="placeText">{active.note}</p>
              <Pages pages={active.pages} {...{ book, read }} />
              {!!active.people?.length && (
                <div className="placeKin">
                  <h3>相关族人</h3>
                  {active.people.map((id) => (
                    <button key={id} onClick={() => visit(index.ids.get(id))}>
                      {index.ids.get(id).name}
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              )}
              {!!connected.length && (
                <div className="placeRelations">
                  <h3>相关地点</h3>
                  {connected.map((r, i) => {
                    const to = r.from === active.id,
                      other = get(to ? r.to : r.from)
                    const type =
                      r.kind === 'collaboration'
                        ? '联修'
                        : r.kind === 'branch'
                          ? to
                            ? '分迁至'
                            : '分迁自'
                          : to
                            ? '迁往'
                            : '迁自'
                    return (
                      <button key={i} onClick={() => select(other.id)}>
                        <span>{type}</span>
                        {other.name}
                        <ChevronRight />
                      </button>
                    )
                  })}
                </div>
              )}
            </aside>
          </div>
        </>
      ) : (
        <p className="empty">尚未收录迁徙地点。{edit && '可先填写谱载地名，考定坐标后再连线。'}</p>
      )}
    </>
  )
}

function More({ total, view, update }) {
  const count = view.count || 18
  return total > count ? (
    <button className="archiveMore" onClick={() => update({ count: count + 18 })}>
      继续查看 · 余 {total - count} 条
    </button>
  ) : null
}

function Biographies({ book, atlas, index, visit, edit, view, update, read }) {
  const term = useDeferredValue(view.q || '').trim()
  const filter = view.filter || ''
  const articles = atlas.articles.filter((a) =>
    [a.title, a.note, a.date, index.ids.get(a.person)?.name].some((t) => t?.includes(term)),
  )
  const active = articles.find((a) => a.id === view.article) || articles[0]
  const change = (a) => edit('articles', a, (r) => update({ article: r?.id, q: '' }))
  const rows = useMemo(() => {
    const refs = new Set(atlas.articles.map((a) => a.person))
    return book.rows
      .filter((p) => {
        const s = p.story
        if (filter === 'bio' && !p.bio.trim() && !refs.has(p.id) && !s?.events.length) return false
        if (filter === 'portrait' && !s?.portrait) return false
        if (filter === 'event' && !s?.events.length) return false
        return (
          !term ||
          [p.name, p.id, p.bio, s?.alias, s?.birthplace].some((t) => t?.includes(term)) ||
          s?.events.some((e) => e.note.includes(term) || e.title.includes(term))
        )
      })
      .sort(
        (a, b) =>
          Number(refs.has(b.id)) - Number(refs.has(a.id)) ||
          (b.story?.events.length || 0) - (a.story?.events.length || 0) ||
          b.bio.length - a.bio.length,
      )
  }, [book, atlas, filter, term])
  return (
    <>
      <div className="archiveTitle">
        <div>
          <h1>人物纪传</h1>
          <p>按篇选读传记，按姓名查找族人。点页码核对传记与世系表的记载。</p>
        </div>
        {edit && (
          <button onClick={() => change()}>
            <Plus />
            新增传记
          </button>
        )}
      </div>
      <div className="archiveFilters">
        <input
          aria-label="检索人物纪传"
          type="search"
          value={view.q || ''}
          onChange={(e) => update({ q: e.target.value, count: 18 })}
          placeholder="检索篇名、姓名、字号、籍贯或事迹"
        />
      </div>
      {active && (
        <div className="articleLayout">
          <div className="articleIndex">
            <h2>
              <NotebookPen />
              传记选读 <small>共 {articles.length} 篇</small>
            </h2>
            <div>
              {articles.map((a, i) => (
                <button key={a.id} onClick={() => update({ article: a.id })} aria-pressed={a === active}>
                  <small>{String(i + 1).padStart(2, '0')}</small>
                  {a.title}
                  <ChevronRight />
                </button>
              ))}
            </div>
          </div>
          <section className="articleCopy">
            <div className="row">
              <h2>{active.title}</h2>
              {edit && (
                <button className="push" onClick={() => change(active)}>
                  <PenLine />
                  编辑传记
                </button>
              )}
            </div>
            <b>{active.date}</b>
            <p>{active.note}</p>
            <div className="row">
              <Pages pages={active.pages} {...{ book, read }} />
              {active.person && (
                <button className="push" onClick={() => visit(index.ids.get(active.person))}>
                  {index.ids.get(active.person).name} · 个人纪传
                  <ChevronRight />
                </button>
              )}
            </div>
          </section>
        </div>
      )}
      <div className="row storyHeading">
        <h2>族人生平</h2>
        <span className="muted">{rows.length.toLocaleString()} 条</span>
        <select
          aria-label="筛选纪传"
          className="push"
          value={filter}
          onChange={(e) => update({ filter: e.target.value, count: 18 })}
        >
          <option value="">全部族人</option>
          <option value="bio">有生平或传记</option>
          <option value="event">有事迹</option>
          <option value="portrait">有照片</option>
        </select>
      </div>
      <div className="archiveCards">
        {rows.slice(0, view.count || 18).map((p) => (
          <button key={p.id} onClick={() => visit(p)}>
            <Portrait p={p} />
            <span>
              <b>{p.name}</b>
              <small>
                第{cn(p.gen)}世 · {p.id}
              </small>
              <span>{p.story?.alias || p.story?.events[0]?.title || p.bio.trim() || '生平待补'}</span>
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      {!rows.length && <p className="empty">没有符合条件的族人</p>}
      <More total={rows.length} {...{ view, update }} />
    </>
  )
}

function Chronicle({ book, index, read, visit, edit, view, update, nav, atlas }) {
  const data = useMemo(() => chronicle(book), [book])
  const term = useDeferredValue(view.q || '').trim()
  const rows = data.filter(
    (e) =>
      (!view.filter || e.category === view.filter) &&
      [
        e.date,
        e.title,
        e.note,
        e.name,
        e.former,
        index.ids.get(e.person)?.name,
        ...(e.people || []).map((id) => index.ids.get(id)?.name),
      ].some((t) => t?.includes(term)),
  )
  const known = rows.filter((e) => e.year != null).length
  const change = (e) =>
    edit('events', e, (r) =>
      update({
        q: '',
        filter: r ? '族事' : '',
        count: Math.max(view.count || 18, atlas.events.length + 1),
        highlight: r?.id,
      }),
    )
  React.useLayoutEffect(() => {
    if (view.highlight) document.querySelector('.chronicle .isNew')?.scrollIntoView({ block: 'nearest' })
  }, [view.highlight, atlas])
  return (
    <>
      <div className="archiveTitle">
        <div>
          <h1>家族大事记</h1>
          <p>合览修谱沿革、地志和人物事迹。按年份排列，概略年代与失考记录另列。</p>
        </div>
        {edit && (
          <button onClick={() => change()}>
            <Plus />
            新增大事
          </button>
        )}
      </div>
      <div className="archiveFilters">
        <input
          aria-label="检索大事记"
          type="search"
          value={view.q || ''}
          onChange={(e) => update({ q: e.target.value, count: 18 })}
          placeholder="查找年代、事件、地点或人物"
        />
        <select
          aria-label="大事记分类"
          value={view.filter || ''}
          onChange={(e) => update({ filter: e.target.value, count: 18 })}
        >
          <option value="">全部类别</option>
          {['沿革', '地志', '人物', '族事'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="archiveCount">
        共 {rows.length} 条　明确年份 {known} 条　其他 {rows.length - known} 条
      </div>
      <div className="chronicle">
        {rows.slice(0, view.count || 18).map((e, i) => (
          <React.Fragment key={i}>
            {i === known && <h2>概略年代与未详记录</h2>}
            <section className={e.event && e.event === view.highlight ? 'isNew' : ''}>
              <time>{e.date || '年代未详'}</time>
              <div>
                <div className="row">
                  <span className="archiveStamp">{e.category}</span>
                  <h3>{e.title}</h3>
                </div>
                <p>{e.note}</p>
                <div className="row">
                  <Pages pages={e.pages} {...{ book, read }} />
                  {e.place && (
                    <button onClick={() => nav(6, { place: e.place, full: e.extended })}>
                      <MapPin />
                      查看地图
                    </button>
                  )}
                  {e.person && (
                    <button onClick={() => visit(index.ids.get(e.person))}>
                      {index.ids.get(e.person).name} · 纪传
                      <ChevronRight />
                    </button>
                  )}
                  {e.event && edit && (
                    <button
                      className="push"
                      onClick={() => change(atlas.events.find((a) => a.id === e.event))}
                    >
                      <PenLine />
                      编辑大事
                    </button>
                  )}
                </div>
              </div>
            </section>
          </React.Fragment>
        ))}
      </div>
      {!rows.length && <p className="empty">尚无匹配的记录</p>}
      <More total={rows.length} {...{ view, update }} />
    </>
  )
}

export default function Archive(props) {
  const { book, tab, nav } = props
  const View = tab === 6 ? PlaceView : tab === 7 ? Biographies : Chronicle
  return (
    <article className="archive">
      <ArchiveLinks {...{ book, nav, tab }} />
      <View {...props} atlas={book.atlas || emptyAtlas} />
    </article>
  )
}
