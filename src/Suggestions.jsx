import React, { useEffect, useState } from 'react'
import { Check, MessageSquarePlus, Trash2, X } from 'lucide-react'

export const suggestionKinds = {
  correction: '资料纠错',
  addition: '补充族人',
  relation: '亲属关系',
  other: '其他建议',
}

const statusLabels = {
  pending: '待处理',
  approved: '已采纳',
  rejected: '已驳回',
}

const contactKey = 'jiapu-suggest-contact'

export function SuggestionForm({ person, request, close, onSubmitted }) {
  const [kind, setKind] = useState(person ? 'correction' : 'addition')
  const [contact, setContact] = useState(() => {
    try {
      return localStorage.getItem(contactKey) || ''
    } catch {
      return ''
    }
  })
  const [content, setContent] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const trimmedContact = contact.trim()
      await request('/api/suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          contact: trimmedContact,
          content: content.trim(),
          personId: person?.id || '',
          personName: person?.name || '',
        }),
      })
      try {
        if (trimmedContact) localStorage.setItem(contactKey, trimmedContact)
      } catch {
        // 忽略隐私模式下本地存储写入异常
      }
      onSubmitted?.()
      setDone(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <section className="suggestionDone" role="status">
        <p>已提交，待管理员对照原谱核对处理。</p>
        <button className="primary" onClick={close}>
          返回
        </button>
      </section>
    )
  }

  return (
    <form onSubmit={submit}>
      {person && (
        <p className="muted">
          关联族人：{person.name} · 编号 {person.id}
        </p>
      )}
      <label>
        建议类型
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(suggestionKinds).map(([key, label]) => (
            <option value={key} key={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        提议人称呼（可选）
        <input
          maxLength={40}
          placeholder="如 三房某人 / 联系电话"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
        />
      </label>
      <label>
        详细说明（请尽量附原页或依据）
        <textarea
          required
          minLength={2}
          maxLength={1000}
          rows={5}
          placeholder="说明需更正的字句、生卒日期、遗漏子女或亲属关系依据"
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
      </label>
      {error && (
        <p className="review" role="alert">
          {error}
        </p>
      )}
      <div className="row formEnd">
        <button type="button" onClick={close}>
          取消
        </button>
        <button className="primary" disabled={submitting}>
          <MessageSquarePlus />
          {submitting ? '提交中…' : '提交建议'}
        </button>
      </div>
    </form>
  )
}

export function SuggestionReview({ request, index, openPerson, onPendingChange }) {
  const [items, setItems] = useState([])
  const [filter, setFilter] = useState('pending')
  const [notes, setNotes] = useState({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    setError('')
    try {
      setItems(await request('/api/suggestions'))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const pendingCount = items.filter((it) => it.status === 'pending').length
  useEffect(() => {
    if (!loading) onPendingChange?.(pendingCount)
  }, [loading, pendingCount, onPendingChange])

  async function resolve(id, status) {
    setError('')
    try {
      const updated = await request('/api/suggestions/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, resolution: (notes[id] || '').trim() }),
      })
      setItems((prev) => prev.map((it) => (it.id === id ? updated : it)))
    } catch (err) {
      setError(err.message)
    }
  }

  async function remove(id) {
    if (!confirm('确认删除这条建议记录？')) return
    setError('')
    try {
      await request('/api/suggestions/' + id, { method: 'DELETE' })
      setItems((prev) => prev.filter((it) => it.id !== id))
    } catch (err) {
      setError(err.message)
    }
  }

  const visible = filter === 'all' ? items : items.filter((it) => it.status === filter)

  return (
    <section className="suggestionBox">
      <div className="row">
        <h3>族人纠错与补录建议（待处理 {pendingCount}）</h3>
        <button className="push" onClick={load} disabled={loading}>
          刷新
        </button>
      </div>
      <div className="suggestionFilters">
        {[
          ['pending', '待处理'],
          ['approved', '已采纳'],
          ['rejected', '已驳回'],
          ['all', '全部'],
        ].map(([k, label]) => (
          <button key={k} className={filter === k ? 'current' : ''} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p className="review" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="muted">正在加载建议列表…</p>}
      {!loading && !visible.length && <p className="muted">当前分类暂无记录。</p>}
      {visible.map((it) => {
        const linked = it.personId ? index.ids.get(it.personId) : null
        return (
          <article className="suggestionCard" key={it.id}>
            <div className="row suggestionHead">
              <span className={'suggestionStatus ' + it.status}>{statusLabels[it.status]}</span>
              <b>{suggestionKinds[it.kind] || it.kind}</b>
              <small className="muted">{new Date(it.time).toLocaleString('zh-CN')}</small>
              {it.contact && <small className="muted">· {it.contact}</small>}
              <button className="push" title="删除记录" onClick={() => remove(it.id)}>
                <Trash2 />
              </button>
            </div>
            {(linked || it.personName) && (
              <div className="suggestionPerson">
                {linked && openPerson ? (
                  <button className="text" onClick={() => openPerson(linked)}>
                    定位：{linked.name}（{linked.id}）
                  </button>
                ) : (
                  <small className="muted">
                    关联：{it.personName}
                    {it.personId ? `（${it.personId}）` : ''}
                  </small>
                )}
              </div>
            )}
            <p className="suggestionContent">{it.content}</p>
            {it.status === 'pending' ? (
              <div className="suggestionActions">
                <input
                  maxLength={300}
                  placeholder="处理说明（可选）"
                  value={notes[it.id] || ''}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [it.id]: e.target.value }))}
                />
                <button className="primary" onClick={() => resolve(it.id, 'approved')}>
                  <Check />
                  采纳
                </button>
                <button onClick={() => resolve(it.id, 'rejected')}>
                  <X />
                  驳回
                </button>
              </div>
            ) : (
              it.resolution && <p className="muted">处理说明：{it.resolution}</p>
            )}
          </article>
        )
      })}
    </section>
  )
}
