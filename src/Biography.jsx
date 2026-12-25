import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, ChevronRight, Network, PenLine, UserRound, X, ZoomIn } from 'lucide-react'
import { cn } from './book.mjs'
import Portrait from './Portrait.jsx'
import { Relations } from './Relations.jsx'
import './biography.css'

function Picture({ p, readOnly }) {
  const [preview, setPreview] = useState(false)
  const dialogRef = useRef(null)
  useEffect(() => {
    const el = dialogRef.current
    if (preview && el && !el.open) el.showModal()
  }, [preview])
  const photo = !readOnly || p.story?.sharePortrait === true ? p.story?.portrait : ''
  return (
    <figure className="bioPicture">
      {photo ? (
        <>
          <button onClick={() => setPreview(true)} aria-label="放大照片">
            <img src={photo} alt={p.name + '的照片'} />
            <ZoomIn />
          </button>
          {preview && (
            <dialog
              className="bioLightbox"
              ref={dialogRef}
              aria-label={p.name + '的照片'}
              onClose={() => setPreview(false)}
              onClick={(e) => {
                if (e.target === e.currentTarget) e.currentTarget.close()
              }}
            >
              <img src={photo} alt={p.name + '的照片'} />
              <form method="dialog">
                <button aria-label="关闭照片">
                  <X />
                </button>
              </form>
            </dialog>
          )}
        </>
      ) : (
        <>
          <Portrait p={p.story?.portrait ? { ...p, story: undefined } : p} />
          <figcaption>示意画像</figcaption>
        </>
      )}
    </figure>
  )
}

function Relatives({ p, index, visit, cite, read }) {
  const parents = []
  for (let a = index.ids.get(p.parent); a; a = index.ids.get(a.parent)) parents.push(a)
  const children = index.children.get(p.id) || []
  const siblings = (index.children.get(p.parent) || []).filter((s) => s.id !== p.id)
  const link = (a) => (
    <button className="bioLink" key={a.id} onClick={() => visit(a)} title={'查看纪传 · ' + a.id}>
      <strong>{a.name}</strong>
      <span>
        第{cn(a.gen)}世{a.rank && ' · ' + a.rank}
        {a.review && ' · 待核对'}
      </span>
      <ChevronRight />
    </button>
  )
  return (
    <aside className="bioFamily">
      <h2>家属与世系</h2>
      <Relations p={p} index={index} show={visit} read={read} />
      <h3>上代</h3>
      {parents.length ? link(parents[0]) : <p>未关联上代</p>}
      {parents.length > 1 && (
        <details>
          <summary>继续上溯 {parents.length - 1} 代</summary>
          {parents.slice(1).map(link)}
        </details>
      )}
      {!!p.partners.length && (
        <>
          <h3>配偶记载</h3>
          {p.partners.map((partner, i) => (
            <div className="bioPartner" key={i}>
              <div className="row">
                <strong>
                  {partner.kind} {partner.name}
                </strong>
                {cite(partner.page)}
              </div>
              {partner.bio && <p>{partner.bio}</p>}
            </div>
          ))}
        </>
      )}
      {!!children.length && (
        <>
          <h3>子女 · {children.length} 人</h3>
          {children.map(link)}
        </>
      )}
      {!!siblings.length && (
        <details>
          <summary>同一上代的其他子女 · {siblings.length} 人</summary>
          {siblings.map(link)}
        </details>
      )}
    </aside>
  )
}

export default function Biography({
  p,
  index,
  book,
  read,
  show,
  focus,
  edit,
  readOnly,
  back,
  visit,
  nav,
  backLabel = '返回纪传',
}) {
  const { alias, birthplace, events = [] } = p.story || {}
  const articles = (book.atlas?.articles || []).filter((a) => a.person === p.id)
  const places = (book.atlas?.places || []).filter((a) => a.people?.includes(p.id))
  const related = (book.atlas?.events || []).filter((a) => a.person === p.id)
  function cite(page) {
    if (!page) return null
    if (!book.source) return <span className="muted">原谱第 {page} 页</span>
    return (
      <button className="bioCite" onClick={() => read(page)}>
        <BookOpen />
        原谱第 {page} 页
      </button>
    )
  }
  return (
    <article className="biography">
      <div className="bioHero">
        <div className="row bioToolbar">
          <button onClick={() => back()}>
            <ArrowLeft />
            {backLabel}
          </button>
          {!readOnly && (
            <button className="push" onClick={() => edit(p)}>
              <PenLine />
              编辑纪传
            </button>
          )}
        </div>
        <div className="bioIdentity">
          <Picture p={p} readOnly={readOnly} />
          <div>
            <div className="bioByline">
              第{cn(p.gen)}世 · {p.sex}
              {p.rank && ' · ' + p.rank}
            </div>
            <h1>{p.name}</h1>
            {!readOnly && (p.living || p.private) && (
              <div className="badges">
                {p.living && <span className="badge">在世</span>}
                {p.private && <span className="badge secret">私密</span>}
              </div>
            )}
            <div className="bioFacts">
              {alias && <span>字号　{alias}</span>}
              {birthplace && <span>籍贯　{birthplace}</span>}
              <span>编号　{p.id}</span>
            </div>
          </div>
          <div className="row bioActions">
            <button className="primary" onClick={() => focus(p)}>
              <Network />
              查看支系
            </button>
            <button onClick={() => show(p)}>
              <UserRound />
              族人详情
            </button>
          </div>
        </div>
      </div>
      <div className="bioBody">
        <div>
          <section className="bioText">
            <div className="row">
              <h2>生平记载</h2>
              {cite(p.page)}
              {!!p.folio && <span className="muted">谱页 {p.folio}</span>}
            </div>
            {p.review && <p className="review">待核对 · {p.review}</p>}
            {p.vital && (p.vital.birthDate || p.vital.deathDate || p.vital.burial) && (
              <div className="vitalCard">
                {(p.vital.birthDate || p.vital.deathDate) && (
                  <div>
                    <strong>生卒</strong>
                    <span>
                      {[p.vital.birthDate && '生 ' + p.vital.birthDate, p.vital.deathDate && '卒 ' + p.vital.deathDate]
                        .filter(Boolean)
                        .join(' · ')}
                      {p.vital.calendar && p.vital.calendar !== '未详' ? `（${p.vital.calendar}）` : ''}
                    </span>
                  </div>
                )}
                {p.vital.burial && (
                  <div>
                    <strong>墓葬</strong>
                    <span>{p.vital.burial}</span>
                  </div>
                )}
              </div>
            )}
            {p.bio.trim() ? <p>{p.bio}</p> : <p className="muted">暂无生平记载</p>}
            {!readOnly && p.privateNote && (
              <div className="privateNote">
                <strong>内部备注（仅管理员可见）</strong>
                <p>{p.privateNote}</p>
              </div>
            )}
          </section>
          {(!!places.length || !!related.length) && (
            <section className="bioText">
              <h2>相关地志与族事</h2>
              {places.map((place) => (
                <button
                  className="bioLink"
                  key={place.id}
                  onClick={() => nav(6, { place: place.id, full: place.extended })}
                >
                  {place.region || place.name}
                  <span>{place.date}　查看地图</span>
                  <ChevronRight />
                </button>
              ))}
              {related.map((e) => (
                <button
                  className="bioLink"
                  key={e.id}
                  onClick={() => nav(8, { filter: '族事', q: e.title, highlight: e.id })}
                >
                  {e.title}
                  <span>{e.date}　大事记</span>
                  <ChevronRight />
                </button>
              ))}
            </section>
          )}
          {articles.map((a) => (
            <section className="bioText" key={a.id}>
              <h2>{a.title}</h2>
              <div className="row">
                {a.date && <b>{a.date}</b>}
                {a.pages.map((n) => (
                  <React.Fragment key={n}>{cite(n)}</React.Fragment>
                ))}
              </div>
              {a.note && <p>{a.note}</p>}
            </section>
          ))}
          {!!events.length && (
            <section className="bioTimeline">
              <h2>生平事迹</h2>
              <ol>
                {events.map((e, i) => (
                  <li key={i}>
                    <div className="row">
                      <b>{e.date || '年代未详'}</b>
                      {cite(e.page)}
                    </div>
                    <h3>{e.title}</h3>
                    {e.note && <p>{e.note}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
        <Relatives key={p.id} {...{ p, index, visit, cite }} read={book.source ? read : null} />
      </div>
    </article>
  )
}
