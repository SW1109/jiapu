import React, { useState } from 'react'
import { Check, ChevronRight, PenLine, Plus, Trash2 } from 'lucide-react'
import { Picker } from './Research.jsx'
import { partnerEntry, roles } from './relations.mjs'
import { makeId } from './model.mjs'
import './relations.css'

export function PartnerLink({ p, partner, index, show, change }) {
  const entry = partnerEntry(p, partner)
  const linked = index.links.get(p.id).find((s) => s.edge.entry === entry)
  if (linked) {
    const other = index.ids.get(linked.id)
    return (
      <button className="source" onClick={() => show(other)}>
        {linked.edge.pending ? '待核对' : '已关联'} · {other.name} · {other.id}
        <ChevronRight />
      </button>
    )
  }
  return change && <button onClick={() => change(p, null, partner)}>关联配偶档案</button>
}

export function Relations({ p, index, show, change, read }) {
  const links = index.links.get(p.id).filter((s) => s.edge.type !== 'lineage')
  if (!links.length && !change) return null
  return (
    <section className="familyLinks">
      <div className="row">
        <h3>亲属关系</h3>
        {change && (
          <button className="push" onClick={() => change(p)}>
            <Plus />
            登记亲属
          </button>
        )}
      </div>
      {!links.length && <p>可分别登记生父、生母、婚配、过继和嗣承。原有谱系上代保持不变。</p>}
      {links.map(({ id, label, edge }, i) => {
        const other = index.ids.get(id)
        return (
          <article key={i}>
            <div className="row">
              <button className="relative" onClick={() => show(other)}>
                <span>{label}</span>
                <span>
                  <b>{other.name}</b>
                  <small>
                    第 {other.gen} 世 · {id}
                  </small>
                </span>
                <ChevronRight />
              </button>
              {change && (
                <button title="编辑关系" onClick={() => change(p, edge)}>
                  <PenLine />
                </button>
              )}
            </div>
            {edge.pending && <mark>关系待核对</mark>}
            {edge.page &&
              (read ? (
                <button className="text" onClick={() => read(edge.page)}>
                  原谱第 {edge.page} 页
                </button>
              ) : (
                <small>原谱第 {edge.page} 页</small>
              ))}
            {edge.note && <p>{edge.note}</p>}
          </article>
        )
      })}
    </section>
  )
}

export function RelationEditor({ p, original, partner, index, book, save, done, busy }) {
  const reverse = original && original.from !== p.id && original.type !== 'spouse'
  const [role, choose] = useState((reverse ? '-' : '') + (original?.type || (partner ? 'spouse' : 'father')))
  const [other, select] = useState(original ? (original.from === p.id ? original.to : original.from) : '')
  const [create, toggle] = useState(false)
  const [name, rename] = useState(partner?.name || '')
  const [gen, generation] = useState(p.gen)
  const [sex, setSex] = useState('未详')
  const [note, record] = useState(original?.note ?? (partner ? partner.kind + ' ' + partner.name : ''))
  const [page, cite] = useState(original?.page || partner?.page || '')
  const [confirmed, check] = useState(original ? !original.pending : false)
  const type = role.replace('-', ''),
    up = !role.startsWith('-')
  const relative = create ? name : index.ids.get(other)?.name
  const subject = up ? p.name : relative,
    target = up ? relative : p.name
  const text = relative
    ? type === 'spouse'
      ? p.name + ' 与 ' + relative + ' 为配偶'
      : type === 'mother' || type === 'father'
        ? target + ' 是 ' + subject + ' 的' + roles[type][0]
        : subject + ' ' + roles[type][0] + ' ' + target
    : ''
  const duplicate = create && [...index.ids.values()].some((a) => a.name === name.trim() && a.id !== p.id)
  async function commit(remove = false) {
    if (remove && !confirm('解除这项关系？双方的独立档案和原谱记载都会保留。')) return
    const next = { ...book, relations: (book.relations || []).filter((r) => r !== original) }
    if (!remove) {
      let id = other
      if (create) {
        id = makeId(index.ids)
        next.rows = [
          ...book.rows,
          {
            id,
            name: name.trim(),
            gen: Number(gen),
            sex,
            bio: partner.bio,
            rank: '',
            review: '',
            partners: [],
            parent: '',
            ...(partner.page ? { page: partner.page } : {}),
          },
        ]
      }
      const samePeople = original && (original.from === id || original.to === id)
      const entry = partner ? partnerEntry(p, partner) : samePeople && original.entry
      next.relations.push({
        from: up ? p.id : id,
        to: up ? id : p.id,
        type,
        ...(type === 'spouse' && entry ? { entry } : {}),
        note: note.trim(),
        pending: !confirmed,
        ...(page ? { page: Number(page) } : {}),
      })
    }
    if (await save(next)) done()
  }
  return (
    <form
      className="kin familyForm"
      onSubmit={(e) => {
        e.preventDefault()
        commit()
      }}
    >
      <div className="familyHeading">
        <b>{p.name}</b>
        <small>
          第 {p.gen} 世 · {p.id}
        </small>
      </div>
      {partner ? (
        <>
          <h3>原谱配偶记载</h3>
          <p>
            {partner.kind} {partner.name}　{partner.bio}
          </p>
          <div className="relationModes">
            <button type="button" aria-pressed={!create} onClick={() => toggle(false)}>
              关联已有族人
            </button>
            <button type="button" aria-pressed={create} onClick={() => toggle(true)}>
              新建独立档案
            </button>
          </div>
        </>
      ) : (
        <label>
          关系类型
          <select value={role} onChange={(e) => choose(e.target.value)}>
            {Object.entries(roles).map(([key, [label]]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
            <optgroup label="从长辈一方登记">
              <option value="-father">本人是对方生父</option>
              <option value="-mother">本人是对方生母</option>
              <option value="-adopt">对方过继至本人</option>
              <option value="-out">对方出继至本人</option>
              <option value="-heir">对方嗣承本人</option>
            </optgroup>
          </select>
        </label>
      )}
      {create ? (
        <>
          <div className="pair">
            <label>
              档案姓名
              <input required maxLength="40" value={name} onChange={(e) => rename(e.target.value)} />
            </label>
            <label>
              世代
              <input
                required
                type="number"
                min="1"
                max="200"
                value={gen}
                onChange={(e) => generation(e.target.value)}
              />
            </label>
          </div>
          {duplicate && <div className="review">已有同名族人，请先核对编号，确认是不同人后再建档。</div>}
          <label>
            性别
            <select value={sex} onChange={(e) => setSex(e.target.value)}>
              <option>未详</option>
              <option>女</option>
              <option>男</option>
            </select>
          </label>
          <p>将新增 1 条独立记录，复制原记载与页码。原配偶附记保留，不会自动关联子女。</p>
        </>
      ) : (
        <Picker
          index={index}
          selected={index.ids.get(other)}
          set={select}
          label="关联族人"
          exclude={p.id}
          query={partner?.name}
        />
      )}
      {text && (
        <div className="familyPreview" role="status">
          {text}
        </div>
      )}
      <label>
        来源页码
        <input
          type="number"
          min="1"
          max={book.sourcePages || undefined}
          placeholder="PDF 实际页码，可留空"
          value={page}
          onChange={(e) => cite(e.target.value)}
        />
      </label>
      <label>
        关系依据
        <textarea
          rows="3"
          maxLength="800"
          placeholder="原文、访谈或待核对事项"
          value={note}
          onChange={(e) => record(e.target.value)}
        />
      </label>
      <label className="familyCheck">
        <input type="checkbox" checked={confirmed} onChange={(e) => check(e.target.checked)} />
        已核对关系，计入亲缘查询
      </label>
      <small>未勾选时列入关系待核对清单。登记关系不会改动谱系上代。</small>
      {original && (
        <button type="button" className="danger" disabled={busy} onClick={() => commit(true)}>
          <Trash2 />
          解除关系
        </button>
      )}
      <div className="row formEnd">
        <button type="button" onClick={done} disabled={busy}>
          取消
        </button>
        <button className="primary" disabled={busy || !(create ? name.trim() : other)}>
          <Check />
          保存关系
        </button>
      </div>
    </form>
  )
}
