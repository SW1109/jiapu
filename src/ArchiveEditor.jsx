import React, { useMemo, useState } from 'react'
import { Check, Plus, Trash2, X } from 'lucide-react'
import { emptyAtlas, evidenceTypes, routeNames, parsePages, updateAtlas } from './archive.mjs'
import { cn } from './book.mjs'
import { validate } from './model.mjs'
import { normalizeSearchText } from './research.mjs'

function PeopleField({ index, ids, change, multiple }) {
  const [q, search] = useState('')
  const [pickGen, setPickGen] = useState('')
  const gens = useMemo(
    () => [...new Set([...index.ids.values()].map((p) => p.gen))].sort((a, b) => a - b),
    [index],
  )
  const term = q.trim()
  const needle = normalizeSearchText(term)
  const matches =
    term || pickGen
      ? [...index.ids.values()]
          .filter(
            (p) =>
              !ids.includes(p.id) &&
              (!pickGen || p.gen === Number(pickGen)) &&
              (!needle ||
                normalizeSearchText(p.name).includes(needle) ||
                normalizeSearchText(p.id).includes(needle)),
          )
          .sort((a, b) => Number(b.id === term) - Number(a.id === term) || a.gen - b.gen)
      : []
  const options = matches.slice(0, 25)
  function name(p) {
    return p.name + ' · 第' + cn(p.gen) + '世 · ' + p.id
  }
  return (
    <div className="archivePeople">
      <label>关联族人</label>
      <div className="pickerRow">
        <input
          type="search"
          aria-label="关联族人"
          value={q}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault()
          }}
          placeholder="按姓名或编号查找，待考可留空"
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
      {(term || pickGen) && (
        <div className="choices">
          {options.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                change(multiple ? [...ids, p.id] : [p.id])
                search('')
              }}
            >
              {name(p)}
              {p.page ? ' · 第 ' + p.page + ' 页' : ''}
            </button>
          ))}
          {!options.length && <p>没有其他匹配记录</p>}
          {matches.length > 25 && (
            <p>显示前 25 / 共 {matches.length} 位，可按世代或姓名缩小范围。</p>
          )}
        </div>
      )}
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          className="source"
          onClick={() => change(ids.filter((v) => v !== id))}
          title="解除关联"
        >
          {index.ids.get(id) ? name(index.ids.get(id)) : '已移除族人 (' + id + ')'}
          <X />
        </button>
      ))}
    </div>
  )
}

function Connections({ all, id, links, setLinks }) {
  const others = all.filter((x) => x.id !== id)
  if (!others.length) return null
  const change = (i, r) => setLinks(links.map((a, j) => (i === j ? r : a)))
  return (
    <>
      <div className="row">
        <h3>与其他地点的关系</h3>
        <button
          type="button"
          className="push"
          onClick={() => setLinks([...links, { from: others[0].id, to: id, kind: 'branch' }])}
        >
          <Plus />
          连线
        </button>
      </div>
      <p>仅有目的地时可不连线。联修不指定方向。</p>
      {links.map((r, i) => {
        const incoming = r.to === id
        const relation = r.kind === 'collaboration' ? '联修' : r.kind + (incoming ? 'In' : 'Out')
        const other = incoming ? r.from : r.to
        return (
          <div className="connection" key={i}>
            <select
              aria-label="关系方向"
              value={relation}
              onChange={(e) => {
                const option = e.target.value
                const toHere = option.endsWith('In') || option === '联修'
                change(i, {
                  kind: option === '联修' ? 'collaboration' : option.replace(/(In|Out)$/, ''),
                  from: toHere ? other : id,
                  to: toHere ? id : other,
                })
              }}
            >
              <option value="settleIn">迁自</option>
              <option value="settleOut">迁往</option>
              <option value="branchIn">分迁自</option>
              <option value="branchOut">分迁至</option>
              <option value="联修">{routeNames.collaboration}</option>
            </select>
            <select
              aria-label="关联地点"
              value={other}
              onChange={(e) => change(i, { ...r, [incoming ? 'from' : 'to']: e.target.value })}
            >
              {others.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.name} · {o.region}
                </option>
              ))}
            </select>
            <button type="button" title="移除连线" onClick={() => setLinks(links.filter((_, j) => i !== j))}>
              <Trash2 />
            </button>
          </div>
        )
      })}
    </>
  )
}

const types = { places: '地点', articles: '传记', events: '大事' }
export function archiveAction(section, item) {
  return { kind: (item ? '编辑' : '新增') + types[section], section, item }
}

export default function ArchiveEditor({ section, item, book, index, busy, save, close, after }) {
  const atlas = book.atlas || emptyAtlas
  const place = section === 'places'
  const [row, set] = useState(
    () =>
      item || {
        id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        pages: [],
        date: '',
        note: '',
        ...(place
          ? {
              name: '',
              region: '',
              former: '',
              lat: null,
              lon: null,
              evidence: '谱载',
              people: [],
              extended: false,
            }
          : { title: '', person: '' }),
      },
  )
  const [pages, print] = useState(row.pages.join('，'))
  const [links, setLinks] = useState(() =>
    place ? atlas.routes.filter((r) => r.from === row.id || r.to === row.id) : [],
  )
  const [error, warn] = useState('')
  const field = (key) => ({ value: row[key] ?? '', onChange: (e) => set({ ...row, [key]: e.target.value }) })
  async function submit(remove) {
    if (
      remove &&
      !confirm(
        '删除“' + (row.name || row.title) + '”' + (place ? '及相关连线' : '') + '？原有族人和原谱将保留。',
      )
    )
      return
    try {
      warn('')
      const record = remove ? item : { ...row, pages: parsePages(pages) }
      if (place && !remove) {
        for (const k of ['lon', 'lat']) record[k] = row[k] === '' || row[k] == null ? null : Number(row[k])
        record.name = row.name.trim()
      }
      const next = validate({ ...book, atlas: updateAtlas(atlas, section, record, links, remove) })
      if (await save(next)) after?.(remove ? null : record)
    } catch (e) {
      warn(e.message)
    }
  }
  return (
    <form
      className="archiveForm"
      onSubmit={(e) => {
        e.preventDefault()
        submit(false)
      }}
    >
      {place ? (
        <>
          <div className="pair">
            <label>
              地图简称
              <input required maxLength={40} placeholder="如 苏州" {...field('name')} />
            </label>
            <label>
              依据
              <select {...field('evidence')}>
                {evidenceTypes.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            今名与地区
            <input maxLength={100} {...field('region')} />
          </label>
          <label>
            旧称或谱载地名
            <input maxLength={100} {...field('former')} />
          </label>
          <div className="pair">
            <label>
              经度
              <input type="number" min={-180} max={180} step="any" {...field('lon')} />
            </label>
            <label>
              纬度
              <input type="number" min={-90} max={90} step="any" {...field('lat')} />
            </label>
          </div>
          <p>使用县市中心作示意。两项留空可只收录地名。</p>
          <label>
            地图范围
            <select
              value={row.extended ? 'more' : 'core'}
              onChange={(e) => set({ ...row, extended: e.target.value === 'more' })}
            >
              <option value="core">源流主图与全部足迹</option>
              <option value="more">仅全部足迹</option>
            </select>
          </label>
        </>
      ) : (
        <label>
          {section === 'articles' ? '传记篇名' : '事件标题'}
          <input required maxLength={120} {...field('title')} />
        </label>
      )}
      <label>
        年代
        <input maxLength={40} placeholder="如 1960 年、清初，失考可留空" {...field('date')} />
      </label>
      <label>
        {section === 'articles' ? '传记正文' : '记载与依据'}
        <textarea
          rows={section === 'articles' ? 8 : 4}
          maxLength={section === 'articles' ? 10000 : 2000}
          {...field('note')}
        />
      </label>
      <label>
        原谱页码
        <input placeholder="PDF 页码，多页用逗号分隔" value={pages} onChange={(e) => print(e.target.value)} />
      </label>
      <PeopleField
        index={index}
        multiple={place}
        ids={place ? row.people || [] : row.person ? [row.person] : []}
        change={(ids) => set({ ...row, ...(place ? { people: ids } : { person: ids[0] || '' }) })}
      />
      {place && <Connections all={atlas.places} id={row.id} links={links} setLinks={setLinks} />}
      {item && (
        <button type="button" className="danger" disabled={busy} onClick={() => submit(true)}>
          <Trash2 />
          删除{types[section]}
        </button>
      )}
      <div className="formEnd row">
        {error && (
          <p className="review" role="alert">
            {error}
          </p>
        )}
        <button type="button" onClick={close}>
          取消
        </button>
        <button className="primary" disabled={busy}>
          <Check />
          保存{types[section]}
        </button>
      </div>
    </form>
  )
}
