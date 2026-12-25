export const emptyAtlas = { places: [], routes: [], articles: [], events: [] }
export const routeNames = { settle: '迁徙', branch: '分迁', collaboration: '联修' }
export const evidenceTypes = ['谱载', '口述', '推定', '待考']
export const photoLimit = 180 * 1024
const photoPrefix = 'data:image/webp;base64,'
const text = (s, n) => typeof s === 'string' && s.length <= n
const named = (s, n) => text(s, n) && s.trim()
const page = (n, total) => Number.isInteger(n) && n >= 1 && n <= total
const list = (a, n) => Array.isArray(a) && a.length <= n

// The browser re-encodes photos into WebP. Reject renamed or truncated files in JSON imports.
export function photoBytes(url) {
  if (url === '') return 0
  const fail = () => {
    throw Error('照片必须是 180 KB 以内的 WebP 图片')
  }
  if (!text(url, (photoLimit * 4) / 3 + photoPrefix.length) || !url.startsWith(photoPrefix)) fail()
  const data = url.slice(photoPrefix.length)
  if (data.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(data)) fail()
  const raw = atob(data)
  if (
    raw.length < 30 ||
    raw.slice(0, 4) !== 'RIFF' ||
    raw.slice(8, 15) !== 'WEBPVP8' ||
    !' XL'.includes(raw[15])
  )
    fail()
  const size =
    raw.charCodeAt(4) + raw.charCodeAt(5) * 256 + raw.charCodeAt(6) * 65536 + raw.charCodeAt(7) * 16777216
  if (size + 8 !== raw.length) fail()
  return raw.length
}
export function validateHistory(book, ids) {
  const total = book.sourcePages ?? 100000
  if (!page(total, 100000)) throw Error('请检查原谱总页数')
  let bytes = 0
  for (const p of book.rows) {
    const s = p.story
    if (s == null) continue
    if (
      !text(s.alias, 80) ||
      !text(s.birthplace, 120) ||
      !list(s.events, 200) ||
      (s.sharePortrait !== undefined && typeof s.sharePortrait !== 'boolean')
    )
      throw Error(p.name + ' 的纪传格式有误')
    bytes += photoBytes(s.portrait)
    if (bytes > 12 * 1024 * 1024) throw Error('全谱照片合计不能超过 12 MB')
    for (const e of s.events) {
      if (!e || !text(e.date, 40) || !named(e.title, 120) || !text(e.note, 2000))
        throw Error('请检查事迹标题、年代和说明')
      if (e.page != null && !page(e.page, total)) throw Error('事迹原谱页码无效')
    }
  }
  if (book.atlas == null) return
  const { places, routes, articles, events } = book.atlas
  if (!list(places, 300) || !list(routes, 1200) || !list(articles, 2000) || !list(events, 5000))
    throw Error('请检查地名、路线、传记和大事记列表')
  for (const group of [places, articles, events]) {
    const keys = new Set()
    for (const r of group) {
      if (!r || !named(r.id, 120) || keys.has(r.id)) throw Error('史料编号为空或重复')
      keys.add(r.id)
      if (
        !list(r.pages, 30) ||
        r.pages.some((n) => !page(n, total)) ||
        new Set(r.pages).size !== r.pages.length
      )
        throw Error('请检查史料原谱页码，不能重复或超出范围')
      if (!text(r.date, 40) || !text(r.note, group === articles ? 10000 : 2000))
        throw Error('请检查史料年代和说明')
      if (group === places) {
        if (r.extended !== undefined && typeof r.extended !== 'boolean') throw Error('请检查地点范围')
        if (
          r.people !== undefined &&
          (!list(r.people, 100) ||
            new Set(r.people).size !== r.people.length ||
            r.people.some((id) => !ids.has(id)))
        )
          throw Error('关联地点的族人重复或不存在，请先检查地志中的关联')
        if (
          !named(r.name, 40) ||
          !text(r.region, 100) ||
          !text(r.former, 100) ||
          !evidenceTypes.includes(r.evidence)
        )
          throw Error('请检查地名和依据')
        if (
          (r.lat !== null || r.lon !== null) &&
          (!Number.isFinite(r.lat) ||
            Math.abs(r.lat) > 90 ||
            !Number.isFinite(r.lon) ||
            Math.abs(r.lon) > 180)
        )
          throw Error('经纬度须同时填写或同时留空，经度在 ±180 内，纬度在 ±90 内')
      } else if (!named(r.title, 120)) throw Error('请填写传记或事件标题')
      if (r.person !== undefined && (!text(r.person, 200) || (r.person && !ids.has(r.person))))
        throw Error('史料关联的族人不存在，请先解除人物关联')
    }
  }
  const points = new Set(places.map((x) => x.id)),
    lines = new Set()
  for (const r of routes) {
    if (
      !r ||
      !points.has(r.from) ||
      !points.has(r.to) ||
      r.from === r.to ||
      typeof r.kind !== 'string' ||
      !Object.hasOwn(routeNames, r.kind)
    )
      throw Error('请检查连线的两地和关系类型')
    const ends = [r.from, r.to]
    if (r.kind === 'collaboration') ends.sort()
    const key = JSON.stringify([r.kind, ...ends])
    if (lines.has(key)) throw Error('地点连线重复')
    lines.add(key)
  }
}

export function parsePages(value) {
  const tokens = value
    .trim()
    .split(/[\s,，、]+/u)
    .filter(Boolean)
  if (tokens.some((n) => !/^\d+$/.test(n))) throw Error('页码请用数字填写，多页用逗号分隔')
  return tokens.map(Number)
}

// Only dates beginning with an explicit year enter the chronological sequence.
export function eventYear(date) {
  const match = date
    .trim()
    .match(/^([1-9]\d{3})(?:\s*年)?(?:\s*\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?|[-/.]\d{1,2}(?:[-/.]\d{1,2})?)?$/u)
  return match ? +match[1] : null
}
export function chronicle(book) {
  const atlas = book.atlas || emptyAtlas
  const rows = []
  function add(item, category, extra) {
    rows.push({
      date: item.date,
      title: item.title,
      note: item.note,
      category,
      pages: item.page ? [item.page] : [],
      year: eventYear(item.date),
      ...extra,
    })
  }
  for (const e of book.intro?.timeline || []) add(e, '沿革')
  for (const p of atlas.places)
    if (p.date.trim())
      add(p, '地志', {
        title: p.region || p.name,
        place: p.id,
        name: p.name,
        former: p.former,
        people: p.people,
        extended: p.extended,
        pages: p.pages,
      })
  for (const e of atlas.events) add(e, '族事', { event: e.id, person: e.person, pages: e.pages })
  for (const p of book.rows) for (const e of p.story?.events || []) add(e, '人物', { person: p.id })
  return rows.sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity))
}
export function updateAtlas(atlas = emptyAtlas, key, entry, links = [], remove = false) {
  const next = { ...atlas }
  const exists = atlas[key].some((x) => x.id === entry.id)
  next[key] = remove
    ? atlas[key].filter((x) => x.id !== entry.id)
    : exists
      ? atlas[key].map((x) => (x.id === entry.id ? entry : x))
      : [...atlas[key], entry]
  if (key === 'places') {
    next.routes = [
      ...atlas.routes.filter((x) => x.to !== entry.id && x.from !== entry.id),
      ...(remove ? [] : links),
    ]
  }
  return next
}
