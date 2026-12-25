import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Network,
  ScrollText,
  ChartPie,
  Users,
  BookOpen,
  Settings2,
  Search,
  X,
  Plus,
  Orbit,
  Mountain,
  Moon,
  Route,
  ChartColumn,
  FileDown,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  PenLine,
  Trash2,
  FileUp,
  Check,
  BookMarked,
  UserRoundPlus,
  MessageSquarePlus,
  LogOut,
} from 'lucide-react'
import { cn, enrichRowFromBio } from './book.mjs'
import {
  indexRows,
  validate,
  makeId,
  descendantIds,
  applyPersonEdit,
  analyzePersonRemoval,
  removePersonWithCleanup,
} from './model.mjs'
import Tree from './Tree.jsx'
import Fan from './Fan.jsx'
import { Introduction, IntroEditor } from './Introduction.jsx'
import { sections, archiveAction } from './ArchiveNav.jsx'
import { summarize } from './heritage.mjs'
import Portrait from './Portrait.jsx'
import { Overview, Kinship } from './Research.jsx'
import { Relations, RelationEditor, PartnerLink } from './Relations.jsx'
import { partnerEntry, reindexEntries } from './relations.mjs'
import { analyze, match, filterRows } from './research.mjs'
import { exportList, extractFromPDF, extractRawPrefaceForAI } from './imports.mjs'
import { Manage, download } from './library.jsx'
import { SuggestionForm } from './Suggestions.jsx'
import './site.css'

const Reader = lazy(() => import('./Reader.jsx'))
const PrintBook = lazy(() => import('./PrintBook.jsx'))
const Archive = lazy(() => import('./Archive.jsx'))
const ArchiveEditor = lazy(() => import('./ArchiveEditor.jsx'))
const Biography = lazy(() => import('./Biography.jsx'))
const StoryEditor = lazy(() => import('./StoryEditor.jsx'))

// Link to archive sections without exposing names, identifiers or searches in the address.
const archivePaths = ['#map', '#stories', '#chronicle']
const tabs = [
  ['世系图谱', Network],
  ['族人名录', Users],
  ['原谱阅览', BookOpen],
  ['族谱概览', ChartColumn],
  ['修谱管理', Settings2],
  ['族谱简介', ScrollText],
  ...sections,
]
function readerPosition(book) {
  if (!book.source) return 1
  const n = Number(localStorage.getItem('last-page-' + book.source))
  return Number.isSafeInteger(n) && n > 0 ? n : 1
}
const blank = (parent, existingIds) => ({
  id: makeId(existingIds),
  name: '',
  gen: parent ? parent.gen + 1 : 1,
  parent: parent?.id || '',
  sex: '男',
  rank: '',
  bio: '',
  partners: [],
  review: '',
})
async function request(url, opts) {
  const response = await fetch(url, opts)
  if (response.status === 401 && typeof location !== 'undefined') {
    location.href = '/login'
    throw Error('登录状态已失效，正在跳转登录页')
  }
  const result = await response.json()
  if (!response.ok) throw Error(result)
  return result
}
const themes = [
  ['ink', '水墨', Mountain],
  ['sky', '星图', Orbit],
  ['dark', '暗色', Moon],
]
function ThemeButtons({ theme, select }) {
  return themes.map(([key, label, Icon]) => (
    <button
      key={key}
      className={key === theme ? 'current' : ''}
      onClick={() => select(key)}
      title={label + '主题'}
      aria-label={label + '主题'}
      aria-pressed={theme === key}
    >
      <Icon />
      <span>{label}</span>
    </button>
  ))
}
function desc(p, index) {
  const parent = index.ids.get(p.parent)
  return (
    '第' +
    cn(p.gen) +
    '世' +
    (parent ? ' · ' + parent.name + ' ' + (p.rank || '子女') : '') +
    (p.page ? ' · 原页 ' + p.page : '')
  )
}
function PersonList({ rows, index, choose, branch = false }) {
  return (
    <div className="list">
      {rows.map((p) => (
        <button key={p.id} onClick={() => choose(p)}>
          <Portrait p={p} />
          <span>
            <strong>{p.name}</strong>
            <small>
              {desc(p, index)} · {p.id}
            </small>
          </span>
          {branch ? <small>{index.size.get(p.id)} 人</small> : p.review ? <mark>待核对</mark> : null}
          <ChevronRight />
        </button>
      ))}
      {!rows.length && <p className="empty">没有符合条件的族人</p>}
    </div>
  )
}
function Directory({ book, index, stats, show, initial, add, readOnly, canSuggest, suggest }) {
  const cleared = { q: '', gen: 0, branch: '', check: '', sex: '', decade: 0 }
  const decades = useMemo(() => summarize(book.rows).decades, [book])
  const [filters, setFilters] = useState({ ...cleared, ...initial }),
    [page, setPage] = useState(0)
  const rows = useMemo(() => filterRows(book.rows, index, stats, filters), [book, index, stats, filters])
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 30) - 1))
  function field(key) {
    return {
      value: filters[key],
      onChange: (e) => {
        setFilters({
          ...filters,
          [key]: key === 'gen' || key === 'decade' ? +e.target.value : e.target.value,
        })
        setPage(0)
      },
    }
  }
  return (
    <div className="sheet">
      <div className="row">
        <h1>族人名录</h1>
        <span className="muted">{rows.length} 条</span>
        {readOnly && canSuggest && (
          <button className="push" onClick={() => suggest(null)}>
            <MessageSquarePlus />
            提交补录建议
          </button>
        )}
        {!readOnly && (
          <div className="row push">
            <button
              disabled={!rows.length}
              onClick={() => download(book.title + '-筛选名录.csv', exportList(rows))}
            >
              <FileDown />
              导出名录
            </button>
            <button className="primary" onClick={add}>
              <UserRoundPlus />
              新增族人
            </button>
          </div>
        )}
      </div>
      <div className="filters">
        <input type="search" placeholder="姓名、字号、籍贯、配偶或编号" {...field('q')} />
        <select aria-label="筛选支系" {...field('branch')}>
          <option value="">全部支系</option>
          {index.roots.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name} · {p.id}
            </option>
          ))}
        </select>
        <select aria-label="筛选世代" {...field('gen')}>
          <option value="0">全部世代</option>
          {stats.generations.map(([n]) => (
            <option value={n} key={n}>
              第{cn(n)}世
            </option>
          ))}
        </select>
        <select aria-label="录入性别" {...field('sex')}>
          <option value="">全部性别</option>
          <option>男</option>
          <option>女</option>
          <option>未详</option>
        </select>
        {!!decades.length && (
          <select aria-label="出生年代" {...field('decade')}>
            <option value="0">出生年代</option>
            {decades.map(([n]) => (
              <option key={n} value={n}>
                {n} 年代
              </option>
            ))}
          </select>
        )}
        <select aria-label="核查分类" {...field('check')}>
          <option value="">全部记录</option>
          {[...stats.checks, ...stats.groups].map((c) => (
            <option value={c.id} key={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => {
            setFilters(cleared)
            setPage(0)
          }}
        >
          重置
        </button>
      </div>
      <PersonList rows={rows.slice(current * 30, current * 30 + 30)} index={index} choose={show} />
      <div className="row center">
        <button disabled={!current} onClick={() => setPage(current - 1)}>
          <ChevronLeft />
          上一页
        </button>
        {current + 1} / {Math.max(1, Math.ceil(rows.length / 30))}
        <button disabled={(current + 1) * 30 >= rows.length} onClick={() => setPage(current + 1)}>
          下一页
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}
function Detail({
  p,
  index,
  edit,
  show,
  focus,
  read,
  source,
  remove,
  verify,
  readOnly,
  kin,
  visit,
  change,
  proof,
  reopenReview,
  canSuggest,
  suggest,
}) {
  const parent = index.ids.get(p.parent),
    kids = index.children.get(p.id) || []
  const siblings = (index.children.get(p.parent) || []).filter((a) => a.id !== p.id)
  const ancestors = []
  for (let a = parent; a; a = index.ids.get(a.parent)) ancestors.unshift(a)
  return (
    <>
      <div className="profile">
        <Portrait p={p} large />
        <h1>{p.name}</h1>
        <span>
          {p.sex} · 第{cn(p.gen)}世 {p.rank && ' · ' + p.rank}
        </span>
        {!readOnly && (p.living || p.private) && (
          <div className="badges">
            {p.living && <span className="badge">在世</span>}
            {p.private && <span className="badge secret">私密</span>}
          </div>
        )}
        <small>
          编号 {p.id} · {p.story?.portrait ? '收录照片' : '示意画像'}
        </small>
      </div>
      <div className="row center">
        <button className="primary" onClick={() => focus(p)}>
          <Network />
          查看支系
        </button>
        <button onClick={() => kin(p)}>
          <Route />
          查亲缘
        </button>
        {canSuggest && suggest && (
          <button onClick={() => suggest(p)}>
            <MessageSquarePlus />
            提纠错
          </button>
        )}
        {!readOnly && (
          <button onClick={() => edit(p)}>
            <PenLine />
            编辑
          </button>
        )}
      </div>
      {p.review && (
        <section className="review">
          {p.review}
          {p.ref && source && (
            <button
              onClick={() => {
                const match = [...index.ids.values()].find((a) => a.folio === p.ref)
                if (match) read(match.page)
                else alert('未找到对应谱页')
              }}
            >
              回查谱页 {p.ref}
            </button>
          )}
          {!readOnly && (
            <button onClick={() => verify(p)}>
              <Check />
              已核对
            </button>
          )}
        </section>
      )}
      {!readOnly && !p.review && p.verified && (
        <details className="verifiedLog">
          <summary>核对记录 · {new Date(p.verified.time).toLocaleString('zh-CN')}</summary>
          {p.verified.prevReview && <p>原核对说明：{p.verified.prevReview}</p>}
          {reopenReview && (
            <button onClick={() => reopenReview(p)}>重新标为待核对</button>
          )}
        </details>
      )}
      {p.page && source && (
        <div className="row sourceActions">
          <button className="source" onClick={() => read(p.page)}>
            <BookMarked />
            查看原谱第 {p.page} 页{p.folio ? '（谱页 ' + p.folio + '）' : ''}
            <ChevronRight />
          </button>
          {!readOnly && proof && (
            <button onClick={() => proof(p)}>同屏对照校对</button>
          )}
        </div>
      )}
      <div className="row">
        <h3>生平记载</h3>
        <button className="push" onClick={() => visit(p)}>
          <ScrollText />
          人物纪传
          <ChevronRight />
        </button>
      </div>
      {(p.story?.alias || p.story?.birthplace) && (
        <p>
          {[p.story.alias && '字号 ' + p.story.alias, p.story.birthplace && '籍贯 ' + p.story.birthplace]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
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
      <p>{p.bio || '暂无记载'}</p>
      {!readOnly && p.privateNote && (
        <section className="privateNoteBox">
          <h3>仅管理员可见备注</h3>
          <p>{p.privateNote}</p>
        </section>
      )}
      <Relations {...{ p, index, show }} change={readOnly ? null : change} read={source ? read : null} />
      <h3>谱系上代</h3>
      {parent ? <PersonList rows={[parent]} index={index} choose={show} /> : <p>未关联上代</p>}
      {ancestors.length > 1 && (
        <details>
          <summary>追溯先祖 · 共 {ancestors.length} 代</summary>
          <PersonList rows={ancestors} index={index} choose={show} />
        </details>
      )}
      {!!siblings.length && (
        <details>
          <summary>同一上代的其他子女 · {siblings.length} 人</summary>
          <PersonList rows={siblings} index={index} choose={show} />
        </details>
      )}
      <h3>配偶记载</h3>
      {!p.partners.length && <p>暂无记载</p>}
      {p.partners.map((a, i) => (
        <div key={i}>
          <b>
            {a.kind} {a.name}
          </b>
          {source && a.page && (
            <button className="text" onClick={() => read(a.page)}>
              原页 {a.page}
            </button>
          )}
          <p>{a.bio}</p>
          <PartnerLink {...{ p, index, show }} partner={a} change={readOnly ? null : change} />
        </div>
      ))}
      <div className="row">
        <h3>子女 · {kids.length}</h3>
        {!readOnly && (
          <button className="push" onClick={() => edit(blank(p, index.ids))}>
            <Plus />
            添加子女
          </button>
        )}
      </div>
      {!!kids.length && <PersonList rows={kids} index={index} choose={show} />}
      {!readOnly &&
        !kids.length &&
        (index.links.get(p.id).some((s) => s.edge.type !== 'lineage') ? (
          <p className="muted">删除此人前，请先解除已登记的亲属关系。</p>
        ) : (
          <button className="danger" onClick={() => remove(p)}>
            <Trash2 />
            删除此条目
          </button>
        ))}
    </>
  )
}
function Editor({ initial, index, rows, save, cancel }) {
  const positions = useRef(initial.partners.map((a) => partnerEntry(initial, a)))
  const [p, set] = useState(structuredClone(initial)),
    [q, query] = useState(''),
    [pickGen, setPickGen] = useState(''),
    [picking, pick] = useState(false)
  const descIds = useMemo(
    () => (initial.id && index.ids.has(initial.id) ? descendantIds(rows || [...index.ids.values()], initial.id) : new Set()),
    [rows, index, initial.id],
  )
  const gens = useMemo(
    () => [...new Set([...index.ids.values()].map((a) => a.gen))].sort((a, b) => a - b),
    [index],
  )
  const parentCandidates = picking
    ? [...index.ids.values()]
        .filter(
          (a) =>
            a.id !== p.id &&
            !descIds.has(a.id) &&
            (!pickGen || a.gen === Number(pickGen)) &&
            match(a, q),
        )
        .sort(
          (a, b) =>
            Number(b.gen === p.gen - 1) - Number(a.gen === p.gen - 1) || a.gen - b.gen,
        )
    : []
  const genDelta = initial.id && index.ids.has(initial.id) ? p.gen - initial.gen : 0
  function field(k) {
    return {
      value: p[k],
      onChange: (e) => set({ ...p, [k]: k === 'gen' ? +e.target.value : e.target.value }),
    }
  }
  function change(i, change) {
    const partners = p.partners.slice()
    if (change) partners[i] = { ...partners[i], ...change }
    else {
      partners.splice(i, 1)
      positions.current.splice(i, 1)
    }
    set({ ...p, partners })
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const cleaned = { ...p, name: p.name.trim() }
        if (cleaned.living) cleaned.living = true
        else delete cleaned.living
        if (cleaned.private) cleaned.private = true
        else delete cleaned.private
        const note = (cleaned.privateNote || '').trim()
        if (note) cleaned.privateNote = note
        else delete cleaned.privateNote
        if (cleaned.vital) {
          const birthDate = (cleaned.vital.birthDate || '').trim()
          const deathDate = (cleaned.vital.deathDate || '').trim()
          const calendar = cleaned.vital.calendar || ''
          const burial = (cleaned.vital.burial || '').trim()
          if (birthDate || deathDate || burial) {
            cleaned.vital = {
              ...(birthDate ? { birthDate } : {}),
              ...(deathDate ? { deathDate } : {}),
              ...(calendar ? { calendar } : {}),
              ...(burial ? { burial } : {}),
            }
          } else delete cleaned.vital
        }
        save(cleaned, positions.current)
      }}
    >
      <div className="pair">
        <label>
          姓名
          <input required maxLength="40" {...field('name')} />
        </label>
        <label>
          性别
          <select {...field('sex')}>
            <option>男</option>
            <option>女</option>
            <option>未详</option>
          </select>
        </label>
        <label>
          世代
          <input type="number" required min="1" max="200" {...field('gen')} />
        </label>
        <label>
          排行或称谓
          <input placeholder="如 长子、次女" {...field('rank')} />
        </label>
      </div>
      {genDelta !== 0 && descIds.size > 0 && (
        <p className="review">
          保存时将同步调整其 {descIds.size} 位后代的世代（{genDelta > 0 ? '+' : ''}
          {genDelta} 世）
        </p>
      )}
      <label>上代</label>
      <button type="button" className="source" onClick={() => pick(!picking)}>
        {index.ids.get(p.parent)?.name || '未关联'} {p.parent}
        <Search />
      </button>
      {picking && (
        <>
          <div className="pickerRow">
            <input
              type="search"
              placeholder="查找上代姓名或编号"
              value={q}
              onChange={(e) => query(e.target.value)}
            />
            {gens.length > 1 && (
              <select
                aria-label="按世代筛选上代"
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
          <button
            type="button"
            onClick={() => {
              pick(false)
              set({ ...p, parent: '' })
            }}
          >
            解除关联
          </button>
          <div className="choices">
            {parentCandidates.slice(0, 25).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  set({ ...p, parent: a.id, gen: a.gen + 1 })
                  pick(false)
                }}
              >
                {a.name} · {desc(a, index)} · {a.id}
              </button>
            ))}
            {parentCandidates.length > 25 && (
              <small className="muted">
                显示前 25 / 共 {parentCandidates.length} 位，可按世代或姓名缩小范围
              </small>
            )}
          </div>
        </>
      )}
      <div className="pair">
        <label>
          出生日期
          <input
            maxLength={60}
            placeholder="如 1928-06-18 或 戊辰年五月初一"
            value={p.vital?.birthDate || ''}
            onChange={(e) => set({ ...p, vital: { ...p.vital, birthDate: e.target.value } })}
          />
        </label>
        <label>
          卒年 / 忌日
          <input
            maxLength={60}
            placeholder="如 2005 或 乙酉年"
            value={p.vital?.deathDate || ''}
            onChange={(e) => set({ ...p, vital: { ...p.vital, deathDate: e.target.value } })}
          />
        </label>
        <label>
          历法口径
          <select
            value={p.vital?.calendar || '未详'}
            onChange={(e) => set({ ...p, vital: { ...p.vital, calendar: e.target.value } })}
          >
            <option>未详</option>
            <option>公历</option>
            <option>农历</option>
            <option>混合</option>
          </select>
        </label>
        <label>
          墓葬地点
          <input
            maxLength={200}
            placeholder="可选，如 祖山南坡"
            value={p.vital?.burial || ''}
            onChange={(e) => set({ ...p, vital: { ...p.vital, burial: e.target.value } })}
          />
        </label>
      </div>
      <label>
        生平记载
        <textarea rows={4} {...field('bio')} />
      </label>
      <div className="row">
        <h3>配偶</h3>
        <button
          type="button"
          className="push"
          onClick={() => set({ ...p, partners: [...p.partners, { name: '', kind: '配', bio: '' }] })}
        >
          <Plus />
          添加配偶
        </button>
      </div>
      {p.partners.map((a, i) => (
        <section key={i}>
          <div className="row">
            <input
              aria-label="配偶称谓"
              style={{ width: 70 }}
              value={a.kind}
              onChange={(e) => change(i, { kind: e.target.value })}
            />
            <input
              required
              aria-label="配偶姓名"
              placeholder="配偶姓名"
              value={a.name}
              onChange={(e) => change(i, { name: e.target.value })}
            />
            <button type="button" title="移除配偶" onClick={() => change(i, null)}>
              <Trash2 />
            </button>
          </div>
          <textarea
            aria-label="配偶记载"
            placeholder="配偶记载"
            value={a.bio}
            onChange={(e) => change(i, { bio: e.target.value })}
          />
        </section>
      ))}
      <label>
        待核对说明
        <textarea placeholder="填写后加入待核对清单" {...field('review')} />
      </label>
      <div className="privacyFields">
        <label className="checkRow">
          <input
            type="checkbox"
            checked={!!p.living}
            onChange={(e) => set({ ...p, living: e.target.checked })}
          />
          <span>在世族人（开启在世保护时对只读端脱敏）</span>
        </label>
        <label className="checkRow">
          <input
            type="checkbox"
            checked={!!p.private}
            onChange={(e) => set({ ...p, private: e.target.checked })}
          />
          <span>标记为私密（只读端始终脱敏）</span>
        </label>
      </div>
      <label>
        仅管理员可见备注
        <textarea
          maxLength={2000}
          placeholder="仅管理端可见，只读端不返回此内容"
          value={p.privateNote || ''}
          onChange={(e) => set({ ...p, privateNote: e.target.value })}
        />
      </label>
      <div className="row formEnd">
        <button type="button" onClick={cancel}>
          取消
        </button>
        <button className="primary">
          <Check />
          保存族人
        </button>
      </div>
    </form>
  )
}
function Drawer({ title, close, children, back }) {
  const dialog = useRef()
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="drawer">
        <div className="row drawerTop">
          {back && (
            <button title="返回亲缘路径" aria-label="返回亲缘路径" onClick={back}>
              <ArrowLeft />
            </button>
          )}
          <h2>{title}</h2>
          <button className="push" title="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function App() {
  const viewport = useRef()
  const [state, setState] = useState(),
    [error, fail] = useState(''),
    [tab, setTab] = useState(0),
    [fan, setFan] = useState(false),
    [modal, setModal] = useState(null),
    [history, trail] = useState([]),
    [preset, setPreset] = useState({}),
    [q, search] = useState(''),
    [page, go] = useState(1),
    [proof, setProof] = useState(null),
    [printing, setPrinting] = useState(false),
    [extracting, setExtracting] = useState(''),
    [pendingSuggestions, setPendingSuggestions] = useState(0),
    [busy, spin] = useState(false)
  const [theme, setTheme] = useState(() =>
    themes.some(([k]) => k === localStorage.theme) ? localStorage.theme : 'ink',
  )
  const ThemeIcon = themes.find(([key]) => key === theme)[2]
  const book = state?.book,
    authEnabled = Boolean(state?.authEnabled),
    index = useMemo(() => indexRows(book?.rows || [], book?.relations), [book])
  const logout = async () => {
    try {
      await fetch('/api/logout', { method: 'POST' })
    } finally {
      location.href = '/login'
    }
  }
  const stats = useMemo(() => analyze(book?.rows || [], book?.relations), [book])
  function refreshPendingSuggestions() {
    request('/api/suggestions')
      .then((list) => setPendingSuggestions(list.filter((it) => it.status === 'pending').length))
      .catch(() => {})
  }
  useEffect(() => {
    if (state && !state.readOnly) refreshPendingSuggestions()
  }, [state?.readOnly, state?.rev])
  useEffect(() => {
    request('/api/book')
      .then((data) => {
        setState(data)
        go(readerPosition(data.book))
        const route = archivePaths.indexOf(location.hash)
        if (route >= 0) setTab(route + 6)
        else if (data.book.intro || data.book.source || data.book.atlas) setTab(5)
      })
      .catch((e) => fail(e.message))
  }, [])
  useEffect(() => {
    function openSection() {
      const index = archivePaths.indexOf(location.hash)
      if (index < 0 && location.hash) return
      setModal(null)
      search('')
      setPreset({})
      setTab(index < 0 ? 5 : index + 6)
    }
    window.addEventListener('hashchange', openSection)
    return () => window.removeEventListener('hashchange', openSection)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.theme = theme
  }, [theme])
  useEffect(() => {
    if (book) document.title = book.title + ' · ' + tabs[tab][0]
  }, [book, tab])
  React.useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = preset.top || 0
  }, [tab, preset.person])
  if (!book) return <p className="empty">{error || '正在打开族谱…'}</p>
  const readOnly = state.readOnly
  const canSuggest = !!state.canSuggest
  const root = index.ids.get(history.at(-1)) || index.roots[0]
  const close = () => {
    setModal(null)
    search('')
  }
  function nav(i, filters = {}) {
    close()
    setPrinting(false)
    if (i !== 2) setProof(null)
    const hash = archivePaths[i - 6] || ''
    if (hash !== location.hash && (hash || archivePaths.includes(location.hash)))
      window.history.replaceState(null, '', location.pathname + location.search + hash)
    setPreset(filters)
    setTab(i)
  }
  const update = (change) => setPreset((v) => ({ ...v, ...change }))
  const here = () => ({ tab, params: { ...preset, top: viewport.current?.scrollTop || 0 } })
  const back = (from) => (from ? nav(from.tab, from.params) : nav(7))
  const visit = (p) =>
    nav(7, { person: p.id, from: tab === 7 && preset.person ? preset.from : tab >= 6 ? here() : null })
  const person = tab === 7 && index.ids.get(preset.person)
  const editArchive = (section, item, after) => setModal({ ...archiveAction(section, item), after })
  const show = (p) => setModal({ kind: '族人详情', p })
  const suggest = (p) => setModal({ kind: p ? '提交纠错建议' : '提交补录建议', suggestPerson: p })
  const change = (p, original, partner) =>
    setModal({
      kind: original ? '编辑关系' : partner ? '关联配偶档案' : '登记亲属',
      p,
      original,
      partner,
      relation: true,
    })
  const kin = (p) => setModal({ kind: '查亲缘', pair: [p.id, ''] })
  const edit = (p) => setModal({ kind: index.ids.has(p.id) ? '编辑族人' : '新增族人', edit: p })
  const add = () => edit(blank(null, index.ids))
  function focus(p) {
    if (p !== root) trail([...history, p.id])
    nav(0)
  }
  function goPage(n) {
    go(n)
    if (book.source) localStorage.setItem('last-page-' + book.source, String(n))
  }
  function read(n) {
    goPage(n)
    nav(2, tab >= 6 ? { from: here() } : {})
  }
  function openProof(p, editing = false) {
    if (p.page) goPage(p.page)
    close()
    setTab(2)
    setPreset({})
    setProof({ id: p.id, editing })
  }
  const verify = (p) =>
    put({
      ...p,
      review: '',
      verified: {
        time: Date.now(),
        ...(p.review ? { prevReview: p.review } : {}),
      },
    })
  const reopenReview = (p) => {
    const prev = p.verified?.prevReview || '待复核'
    put({ ...p, review: prev })
  }
  const proofPerson = tab === 2 && !readOnly && proof ? index.ids.get(proof.id) : null
  async function copyForAi() {
    if (!book.source) throw Error('当前族谱尚未关联原谱 PDF')
    const res = await fetch('/api/source/' + book.source)
    if (!res.ok) throw Error('未找到原谱 PDF 文件')
    const prompt = await extractRawPrefaceForAI(await res.arrayBuffer(), book.rows, book.title)
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(prompt)
    } else {
      throw Error('当前浏览器不支持自动复制，请在 HTTPS 或本机地址下使用')
    }
  }
  async function extractIntro() {
    if ((!book.source && !book.rows.length) || busy || extracting) return
    setExtracting('正在精简提取…')
    try {
      let enrichedCount = 0
      const nextRows = book.rows.map((r) => {
        const enriched = enrichRowFromBio(r)
        if (enriched !== r) enrichedCount++
        return enriched
      })
      let extras = {}
      if (book.source) {
        const res = await fetch('/api/source/' + book.source)
        if (!res.ok) throw Error('未找到原谱 PDF 文件')
        extras = await extractFromPDF(await res.arrayBuffer(), nextRows, (m) => setExtracting(m))
      }
      const curIntro = book.intro || {}
      const extIntro = extras.intro || {}
      const mergedIntro = Object.keys(extIntro).length
        ? {
            ...extIntro,
            ...Object.fromEntries(
              Object.entries(curIntro).filter(([, v]) =>
                Array.isArray(v) ? v.length > 0 : v !== '' && v != null,
              ),
            ),
          }
        : book.intro
      const curAtlas = book.atlas || { places: [], routes: [], articles: [], events: [] }
      const existingTitles = new Set(curAtlas.articles.map((a) => a.title))
      const newArticles = (extras.atlas?.articles || []).filter((a) => !existingTitles.has(a.title))
      const needPlaces = !curAtlas.places.length && extras.atlas?.places?.length > 0
      const mergedAtlas =
        newArticles.length || needPlaces
          ? {
              ...curAtlas,
              ...(needPlaces ? { places: extras.atlas.places, routes: extras.atlas.routes || [] } : {}),
              ...(newArticles.length ? { articles: [...curAtlas.articles, ...newArticles] } : {}),
            }
          : book.atlas

      const parts = [
        enrichedCount > 0 && `${enrichedCount} 条族人生卒/字号/在世状态`,
        !curIntro.summary && mergedIntro?.summary && '精简三段简介',
        !curIntro.chapters?.length && mergedIntro?.chapters?.length && `${mergedIntro.chapters.length} 节目录`,
        !curIntro.poem && mergedIntro?.poem && '现行字辈与世次对齐',
        !curIntro.timeline?.length && mergedIntro?.timeline?.length && `${mergedIntro.timeline.length} 条精简沿革`,
        !curIntro.rules && mergedIntro?.rules && '家规家训',
        needPlaces && `${extras.atlas.places.length} 处迁徙地志`,
        newArticles.length && `${newArticles.length} 篇先贤传记`,
      ].filter(Boolean)

      if (!parts.length) {
        alert('当前族谱卷首与族人生平结构化字段均已提取完备，无需重复提取。')
        return
      }
      if (
        !confirm(
          `自动精简提取到：${parts.join('、')}。\n仅补全当前空白字段（不覆盖已手工填写内容，也不删改生平原文），是否保存为新版本？`,
        )
      )
        return
      await save({
        ...book,
        rows: nextRows,
        ...(mergedIntro ? { intro: mergedIntro } : {}),
        ...(mergedAtlas ? { atlas: mergedAtlas } : {}),
      })
    } catch (e) {
      alert(e.message)
    } finally {
      setExtracting('')
    }
  }
  async function save(next, pdf, replace = false) {
    if (busy) return false
    spin(true)
    try {
      validate(next)
      const res = await request('/api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rev: state.rev, book: next, pdf }),
      })
      setState(res)
      close()
      if (replace) {
        trail([])
        setFan(false)
        go(readerPosition(res.book))
        nav(res.book.intro || res.book.source || res.book.atlas ? 5 : 0)
      }
      return res
    } catch (e) {
      alert(e.message)
      return false
    } finally {
      spin(false)
    }
  }
  async function put(p, positions) {
    let next
    try {
      next = applyPersonEdit(book, p)
    } catch (e) {
      alert(e.message)
      return
    }
    if (positions && book.relations && index.ids.has(p.id))
      next.relations = reindexEntries(book.relations, index.ids.get(p.id), p, positions)
    if (await save(next)) {
      if (proof?.id === p.id && tab === 2) setProof({ id: p.id, editing: false })
      else show(p)
    }
  }
  const remove = (p) => {
    const refs = analyzePersonRemoval(book, p.id)
    const impacts = []
    if (refs.childrenCount) impacts.push(`${refs.childrenCount} 位直系子女（将解除上代关联）`)
    if (refs.relationsCount) impacts.push(`${refs.relationsCount} 条亲属关系`)
    if (refs.branchRef) impacts.push('房支代表引用')
    if (refs.placesCount) impacts.push(`${refs.placesCount} 处迁徙地点关联`)
    if (refs.articlesCount) impacts.push(`${refs.articlesCount} 篇传记关联`)
    if (refs.eventsCount) impacts.push(`${refs.eventsCount} 条大事记关联`)
    const tip = impacts.length
      ? `\n将一并解除或清理：${impacts.join('、')}。`
      : ''
    if (confirm(`确认删除 ${p.name} 的条目和附带的配偶记载？${tip}\n可从修谱管理恢复历史版本。`))
      save(removePersonWithCleanup(book, p.id))
  }
  const Chart = fan ? Fan : Tree
  const switchChart = (
    <button
      aria-label={fan ? '切换到世系树' : '切换到扇形谱'}
      title={fan ? '世系树' : '扇形谱'}
      className="changeChart"
      onClick={() => setFan(!fan)}
    >
      {fan ? <Network /> : <ChartPie />}
      <span>{fan ? '世系树' : '扇形谱'}</span>
    </button>
  )
  const found = q ? book.rows.filter((p) => match(p, q)) : []
  return (
    <main>
      <header>
        <button
          className="brand"
          onClick={() => {
            trail([])
            nav(5)
          }}
        >
          <span className="seal">{book.title[0]}</span>
          {book.title}
        </button>
        <nav>
          {[5, 0, 1, 2, 3, ...(readOnly ? [] : [4])].map((i) => {
            const [t, Icon] = tabs[i]
            return (
              <button
                key={t}
                aria-label={t}
                title={i === 4 && pendingSuggestions > 0 ? `修谱管理（${pendingSuggestions} 条待处理建议）` : undefined}
                aria-current={Math.min(tab, 5) === i ? 'page' : undefined}
                className={Math.min(tab, 5) === i ? 'active' : ''}
                onClick={() => nav(i)}
              >
                <Icon />
                <span>{t}</span>
                {i === 4 && pendingSuggestions > 0 && (
                  <em className="navBadge" aria-hidden="true">
                    {pendingSuggestions > 99 ? '99+' : pendingSuggestions}
                  </em>
                )}
              </button>
            )
          })}
        </nav>
        <div className="search">
          <Search />
          <input
            value={q}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') search('')
              if (e.key === 'Enter' && found[0]) {
                show(found[0])
                search('')
              }
            }}
            placeholder="搜索族人姓名"
            type="search"
            aria-label="搜索族人姓名"
          />
          {q && (
            <>
              <div className="dismiss" onClick={() => search('')} />
              <section className="results">
                <PersonList
                  rows={found.slice(0, 40)}
                  index={index}
                  choose={(p) => {
                    show(p)
                    search('')
                  }}
                />
              </section>
            </>
          )}
        </div>
        <div className="themes">
          <ThemeButtons theme={theme} select={setTheme} />
        </div>
        {authEnabled && (
          <button
            className="logoutBtn"
            title="退出登录 / 切换账号"
            aria-label="退出登录"
            onClick={logout}
          >
            <LogOut />
          </button>
        )}
        <button
          className="themeMenu"
          title="切换主题"
          aria-label="切换主题"
          onClick={() => setModal({ kind: '切换主题' })}
        >
          <ThemeIcon />
        </button>
      </header>
      {tab === 0 &&
        (root ? (
          <div className="chartFrame">
            {fan && switchChart}
            <Chart
              viewSwitch={switchChart}
              readOnly={readOnly}
              key={root.id}
              {...{ root, index, show, focus, add, kin }}
              branch={() => setModal({ kind: '切换支系' })}
              canBack={!!history.length}
              back={() => trail(history.slice(0, -1))}
            />
          </div>
        ) : readOnly ? (
          <p className="empty">暂无记录</p>
        ) : (
          <div className="empty">
            <h1>开始修谱</h1>
            <div className="row center emptyActions">
              <button className="primary" onClick={() => nav(4)}>
                <FileUp />
                导入族谱
              </button>
              <button onClick={add}>
                <UserRoundPlus />
                新增族人
              </button>
            </div>
          </div>
        ))}
      {tab !== 0 && (
        <div className="scroll" ref={viewport} key={tab === 1 ? tab + '-' + JSON.stringify(preset) : tab}>
          <Suspense fallback={<p className="empty">正在加载页面…</p>}>
          {printing ? (
            <PrintBook book={book} index={index} readOnly={readOnly} close={() => setPrinting(false)} />
          ) : (
            <>
              {tab === 1 && (
                <Directory
                  initial={preset}
                  {...{ book, index, stats, show, add, readOnly, canSuggest, suggest }}
                />
              )}
              {tab === 2 && (
                <div className={'readerSplit' + (proofPerson ? ' open' : '')}>
                  <Reader
                    go={goPage}
                    {...{ book, page }}
                    show={(p) => {
                      if (!readOnly && proofPerson) setProof({ id: p.id, editing: false })
                      else show(p)
                    }}
                    manage={readOnly ? null : () => nav(4)}
                    back={preset.from ? () => back(preset.from) : null}
                  />
                  {proofPerson && (
                    <aside className="proofPanel" aria-label="同屏对照校对">
                      <div className="row proofHead">
                        <h3>对照校对 · {proofPerson.name}</h3>
                        <div className="row push">
                          <button onClick={() => setProof({ id: proofPerson.id, editing: !proof.editing })}>
                            {proof.editing ? '查看' : '编辑'}
                          </button>
                          <button title="关闭校对栏" aria-label="关闭校对栏" onClick={() => setProof(null)}>
                            <X />
                          </button>
                        </div>
                      </div>
                      <div className="proofBody">
                        {proof.editing ? (
                          <Editor
                            key={proofPerson.id}
                            initial={proofPerson}
                            index={index}
                            rows={book.rows}
                            save={put}
                            cancel={() => setProof({ id: proofPerson.id, editing: false })}
                          />
                        ) : (
                          <Detail
                            readOnly={readOnly}
                            p={proofPerson}
                            {...{
                              index,
                              show,
                              focus,
                              read,
                              remove,
                              kin,
                              visit,
                              change,
                              verify,
                              reopenReview,
                              canSuggest,
                              suggest,
                            }}
                            edit={(p) => setProof({ id: p.id, editing: true })}
                            source={book.source}
                          />
                        )}
                      </div>
                    </aside>
                  )}
                </div>
              )}
              {tab === 3 && (
                <Overview
                  {...{ book, index, stats, focus, nav }}
                  directory={(filters) => nav(1, filters)}
                  printBook={() => setPrinting(true)}
                />
              )}
              {tab === 5 && (
                <Introduction
                  {...{ book, stats, read, nav, readOnly, page, index, focus, extractIntro, extracting }}
                  directory={(filters) => nav(1, filters)}
                  edit={() => setModal({ kind: '编辑族谱简介' })}
                />
              )}
              {tab === 4 && (
                <Manage
                  {...{ book, save, state, request, busy, index, extractIntro, extracting }}
                  onPendingChange={setPendingSuggestions}
                  openPerson={show}
                  printBook={() => setPrinting(true)}
                  review={(check = 'review') => nav(1, { check })}
                />
              )}
              {tab >= 6 &&
                (person ? (
                  <Biography
                    key={person.id}
                    p={person}
                    {...{ book, index, read, show, focus, readOnly, visit, nav }}
                    edit={(p) => setModal({ kind: '编辑纪传', p })}
                    backLabel={
                      preset.from?.tab === 6 ? '返回地图' : preset.from?.tab === 8 ? '返回大事记' : undefined
                    }
                    back={() => back(preset.from)}
                  />
                ) : (
                  <Archive
                    {...{ book, index, tab, nav, read, visit, update }}
                    view={preset}
                    edit={readOnly ? null : editArchive}
                  />
                ))}
            </>
          )}
          </Suspense>
        </div>
      )}
      {modal && (
        <Drawer
          key={modal.kind + (modal.p?.id || '')}
          title={modal.kind}
          close={close}
          back={modal.returnPair ? () => setModal({ kind: '查亲缘', pair: modal.returnPair }) : null}
        >
          <Suspense fallback={<p className="empty">正在加载…</p>}>
          {modal.suggestPerson !== undefined ? (
            <SuggestionForm
              person={modal.suggestPerson}
              request={request}
              close={close}
              onSubmitted={() => !readOnly && refreshPendingSuggestions()}
            />
          ) : modal.relation && !readOnly ? (
            <RelationEditor {...modal} {...{ book, index, save, busy }} done={() => show(modal.p)} />
          ) : modal.section && !readOnly ? (
            <ArchiveEditor {...modal} {...{ book, index, save, busy, close }} />
          ) : modal.kind === '编辑纪传' && !readOnly ? (
            <StoryEditor p={modal.p} {...{ book, save, busy, close }} />
          ) : modal.kind === '编辑族谱简介' && !readOnly ? (
            <IntroEditor {...{ book, index, save, busy, close, copyForAi }} />
          ) : modal.kind === '切换主题' ? (
            <div className="themeOptions">
              <ThemeButtons
                theme={theme}
                select={(t) => {
                  setTheme(t)
                  close()
                }}
              />
              {authEnabled && (
                <button className="logoutDrawerBtn" onClick={logout}>
                  <LogOut />
                  退出登录 / 切换账号
                </button>
              )}
            </div>
          ) : modal.kind === '查亲缘' ? (
            <Kinship
              index={index}
              initial={modal.pair}
              show={(p, returnPair) => setModal({ kind: '族人详情', p, returnPair })}
            />
          ) : modal.kind === '切换支系' ? (
            <>
              <p>按原谱中可独立追溯的支系排列。另可搜索族人，以其为起点查看子孙。</p>
              <PersonList rows={index.roots} index={index} choose={focus} branch />
            </>
          ) : modal.edit ? (
            <Editor initial={modal.edit} index={index} rows={book.rows} save={put} cancel={close} />
          ) : (
            <Detail
              readOnly={readOnly}
              p={modal.p}
              {...{ index, edit, show, focus, read, remove, kin, visit, change, verify, reopenReview, canSuggest, suggest }}
              proof={openProof}
              source={book.source}
            />
          )}
          </Suspense>
        </Drawer>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<App />)
