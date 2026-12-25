import React, { useEffect, useMemo, useRef, useState } from 'react'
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
} from 'lucide-react'
import { cn } from './book.mjs'
import { indexRows, validate } from './model.mjs'
import Tree from './Tree.jsx'
import Fan from './Fan.jsx'
import { Introduction, IntroEditor } from './Introduction.jsx'
import Archive, { sections } from './Archive.jsx'
import ArchiveEditor, { archiveAction } from './ArchiveEditor.jsx'
import Biography from './Biography.jsx'
import StoryEditor from './StoryEditor.jsx'
import { summarize } from './heritage.mjs'
import Portrait from './Portrait.jsx'
import { Overview, Kinship } from './Research.jsx'
import { Relations, RelationEditor, PartnerLink } from './Relations.jsx'
import { partnerEntry, reindexEntries } from './relations.mjs'
import { analyze, match, filterRows } from './research.mjs'
import { exportList } from './imports.mjs'
import { Manage, Reader, download } from './library.jsx'
import './site.css'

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
const blank = (parent) => ({
  id: 'm' + Date.now(),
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
function Directory({ book, index, stats, show, initial, add, readOnly }) {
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
function Detail({ p, index, edit, show, focus, read, source, remove, verify, readOnly, kin, visit, change }) {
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
      {p.page && source && (
        <button className="source" onClick={() => read(p.page)}>
          <BookMarked />
          查看原谱第 {p.page} 页{p.folio ? '（谱页 ' + p.folio + '）' : ''}
          <ChevronRight />
        </button>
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
      <p>{p.bio || '暂无记载'}</p>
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
          <button className="push" onClick={() => edit(blank(p))}>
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
function Editor({ initial, index, save, cancel }) {
  const positions = useRef(initial.partners.map((a) => partnerEntry(initial, a)))
  const [p, set] = useState(structuredClone(initial)),
    [q, query] = useState(''),
    [picking, pick] = useState(false)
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
        save({ ...p, name: p.name.trim() }, positions.current)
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
      <label>上代</label>
      <button type="button" className="source" onClick={() => pick(!picking)}>
        {index.ids.get(p.parent)?.name || '未关联'} {p.parent}
        <Search />
      </button>
      {picking && (
        <>
          <input
            type="search"
            placeholder="查找上代姓名或编号"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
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
            {[...index.ids.values()]
              .filter((a) => a.id !== p.id && match(a, q))
              .slice(0, 25)
              .map((a) => (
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
          </div>
        </>
      )}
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
    [busy, spin] = useState(false)
  const [theme, setTheme] = useState(() =>
    themes.some(([k]) => k === localStorage.theme) ? localStorage.theme : 'ink',
  )
  const ThemeIcon = themes.find(([key]) => key === theme)[2]
  const book = state?.book,
    index = useMemo(() => indexRows(book?.rows || [], book?.relations), [book])
  const stats = useMemo(() => analyze(book?.rows || [], book?.relations), [book])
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
  const root = index.ids.get(history.at(-1)) || index.roots[0]
  const close = () => {
    setModal(null)
    search('')
  }
  function nav(i, filters = {}) {
    close()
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
  const add = () => edit(blank())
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
    const rows = index.ids.has(p.id) ? book.rows.map((a) => (a.id === p.id ? p : a)) : [...book.rows, p]
    const next = { ...book, rows }
    if (positions && book.relations && index.ids.has(p.id))
      next.relations = reindexEntries(book.relations, index.ids.get(p.id), p, positions)
    if (await save(next)) show(p)
  }
  const remove = (p) => {
    if (confirm('确认删除 ' + p.name + ' 的条目和附带的配偶记载？可从修谱管理恢复历史版本。'))
      save({ ...book, rows: book.rows.filter((a) => a.id !== p.id) })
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
                aria-current={Math.min(tab, 5) === i ? 'page' : undefined}
                className={Math.min(tab, 5) === i ? 'active' : ''}
                onClick={() => nav(i)}
              >
                <Icon />
                <span>{t}</span>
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
            <button className="primary" onClick={() => nav(4)}>
              <FileUp />
              导入族谱
            </button>{' '}
            <button onClick={add}>新增族人</button>
          </div>
        ))}
      {tab !== 0 && (
        <div className="scroll" ref={viewport} key={tab === 1 ? tab + '-' + JSON.stringify(preset) : tab}>
          {tab === 1 && <Directory initial={preset} {...{ book, index, stats, show, add, readOnly }} />}
          {tab === 2 && (
            <Reader
              go={goPage}
              {...{ book, page, show }}
              manage={readOnly ? null : () => nav(4)}
              back={preset.from ? () => back(preset.from) : null}
            />
          )}
          {tab === 3 && (
            <Overview {...{ book, index, stats, focus, nav }} directory={(filters) => nav(1, filters)} />
          )}
          {tab === 5 && (
            <Introduction
              {...{ book, stats, read, nav, readOnly, page, index, focus }}
              directory={(filters) => nav(1, filters)}
              edit={() => setModal({ kind: '编辑族谱简介' })}
            />
          )}
          {tab === 4 && (
            <Manage {...{ book, save, state, request, busy }} review={() => nav(1, { check: 'review' })} />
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
        </div>
      )}
      {modal && (
        <Drawer
          key={modal.kind + (modal.p?.id || '')}
          title={modal.kind}
          close={close}
          back={modal.returnPair ? () => setModal({ kind: '查亲缘', pair: modal.returnPair }) : null}
        >
          {modal.relation && !readOnly ? (
            <RelationEditor {...modal} {...{ book, index, save, busy }} done={() => show(modal.p)} />
          ) : modal.section && !readOnly ? (
            <ArchiveEditor {...modal} {...{ book, index, save, busy, close }} />
          ) : modal.kind === '编辑纪传' && !readOnly ? (
            <StoryEditor p={modal.p} {...{ book, save, busy, close }} />
          ) : modal.kind === '编辑族谱简介' && !readOnly ? (
            <IntroEditor {...{ book, index, save, busy, close }} />
          ) : modal.kind === '切换主题' ? (
            <div className="themeOptions">
              <ThemeButtons
                theme={theme}
                select={(t) => {
                  setTheme(t)
                  close()
                }}
              />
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
            <Editor initial={modal.edit} index={index} save={put} cancel={close} />
          ) : (
            <Detail
              readOnly={readOnly}
              p={modal.p}
              {...{ index, edit, show, focus, read, remove, kin, visit, change }}
              source={book.source}
              verify={(p) => put({ ...p, review: '' })}
            />
          )}
        </Drawer>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<App />)
