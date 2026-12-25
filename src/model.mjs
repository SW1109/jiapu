import { validateIntro } from './heritage.mjs'
import { validateHistory } from './archive.mjs'
import { relationIndex, validateRelations } from './relations.mjs'
import { validatePrivacy } from './privacy.mjs'
export function validate(book, options = {}) {
  const externalIds = options?.externalIds
  if (
    !book ||
    typeof book.title !== 'string' ||
    !book.title.trim() ||
    book.title.length > 40 ||
    !Array.isArray(book.rows) ||
    book.rows.length > 30000
  )
    throw Error('请检查族谱名称和条目数量（最多 30000 条）')
  if (book.source != null && (typeof book.source !== 'string' || !/^[a-f0-9]{64}$/.test(book.source)))
    throw Error('原谱标识无效')
  if (book.intro != null) validateIntro(book.intro)
  const ids = new Map()
  for (const r of book.rows) {
    if (
      !r ||
      typeof r.name !== 'string' ||
      !r.name.trim() ||
      r.name.length > 40 ||
      typeof r.id !== 'string' ||
      !r.id ||
      ids.has(r.id)
    )
      throw Error('姓名为空或编号重复，请检查 ' + (r?.name || r?.id || '空白行'))
    if (externalIds?.has(r.id))
      throw Error('编号 ' + r.id + '（' + r.name + '）与当前族谱已有族人重复，请修改编号后再追加')
    if (!Number.isInteger(r.gen) || r.gen < 1 || r.gen > 200)
      throw Error(r.name + ' 的世代应在 1 至 200 之间')
    if (
      !Array.isArray(r.partners) ||
      r.partners.some(
        (p) =>
          !p ||
          typeof p.name !== 'string' ||
          !p.name.trim() ||
          typeof p.kind !== 'string' ||
          typeof p.bio !== 'string',
      )
    )
      throw Error(r.name + ' 的配偶信息不完整')
    for (const k of ['bio', 'rank', 'parent', 'review', 'sex'])
      if (typeof r[k] !== 'string') throw Error('条目格式有误 ' + r.name)
    for (const k of ['page', 'folio', 'ref'])
      if (r[k] != null && (!Number.isInteger(r[k]) || r[k] < 0)) throw Error('页码有误')
    if (r.partners.some((p) => p.page != null && !Number.isInteger(p.page))) throw Error('配偶页码有误')
    if (r.vital !== undefined) {
      const v = r.vital
      const calendars = ['公历', '农历', '混合', '未详', '']
      if (
        !v ||
        typeof v !== 'object' ||
        Array.isArray(v) ||
        (v.birthDate !== undefined && (typeof v.birthDate !== 'string' || v.birthDate.length > 60)) ||
        (v.deathDate !== undefined && (typeof v.deathDate !== 'string' || v.deathDate.length > 60)) ||
        (v.burial !== undefined && (typeof v.burial !== 'string' || v.burial.length > 200)) ||
        (v.calendar !== undefined && !calendars.includes(v.calendar))
      )
        throw Error(r.name + ' 的生卒与墓葬信息格式有误')
    }
    ids.set(r.id, r)
  }
  for (const r of book.rows)
    if (r.parent) {
      const p = ids.get(r.parent) || externalIds?.get(r.parent)
      if (!p || p.gen !== r.gen - 1) throw Error(r.name + ' 的上代不存在或世代不相邻，请检查上代编号')
    }
  validateHistory(book, ids)
  validateRelations(book, ids)
  validatePrivacy(book)
  return book
}
export function makeId(existingIds, prefix = 'm') {
  const has = (id) => {
    if (!existingIds) return false
    if (typeof existingIds.has === 'function') return existingIds.has(id)
    return Array.isArray(existingIds) && existingIds.includes(id)
  }
  let id
  do {
    id = prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  } while (has(id))
  return id
}
export function descendantIds(rows, rootId) {
  const children = new Map()
  for (const r of rows) {
    if (!r.parent) continue
    if (!children.has(r.parent)) children.set(r.parent, [])
    children.get(r.parent).push(r.id)
  }
  const visited = new Set()
  const stack = [...(children.get(rootId) || [])]
  while (stack.length) {
    const cur = stack.pop()
    if (cur === rootId || visited.has(cur)) continue
    visited.add(cur)
    const next = children.get(cur)
    if (next) stack.push(...next)
  }
  return visited
}
export function applyPersonEdit(book, person) {
  const existing = book.rows.find((r) => r.id === person.id)
  if (!existing) return { ...book, rows: [...book.rows, person] }
  const desc = descendantIds(book.rows, person.id)
  if (person.parent && (person.parent === person.id || desc.has(person.parent)))
    throw Error('不能将本人或本人的后代设为上代')
  const delta = person.gen - existing.gen
  if (delta !== 0 && desc.size > 0) {
    for (const r of book.rows) {
      if (!desc.has(r.id)) continue
      const nextGen = r.gen + delta
      if (!Number.isInteger(nextGen) || nextGen < 1 || nextGen > 200)
        throw Error('同步调整 ' + desc.size + ' 位后代世代后将超出 1 至 200 世范围，请检查世代设置')
    }
  }
  const rows = book.rows.map((r) => {
    if (r.id === person.id) return person
    if (delta !== 0 && desc.has(r.id)) return { ...r, gen: r.gen + delta }
    return r
  })
  return { ...book, rows }
}
export function analyzePersonRemoval(book, personId) {
  return {
    childrenCount: book.rows.filter((r) => r.parent === personId).length,
    relationsCount: (book.relations || []).filter((r) => r.from === personId || r.to === personId).length,
    branchRef: Boolean(book.intro?.branchIds?.includes(personId)),
    placesCount: (book.atlas?.places || []).filter((p) => p.people?.includes(personId)).length,
    articlesCount: (book.atlas?.articles || []).filter((a) => a.person === personId).length,
    eventsCount: (book.atlas?.events || []).filter((e) => e.person === personId).length,
  }
}
export function removePersonWithCleanup(book, personId) {
  const next = {
    ...book,
    rows: book.rows
      .filter((r) => r.id !== personId)
      .map((r) => (r.parent === personId ? { ...r, parent: '' } : r)),
  }
  if (Array.isArray(book.relations)) {
    next.relations = book.relations.filter((r) => r.from !== personId && r.to !== personId)
  }
  if (Array.isArray(book.intro?.branchIds)) {
    next.intro = {
      ...book.intro,
      branchIds: book.intro.branchIds.filter((id) => id !== personId),
    }
  }
  if (book.atlas) {
    next.atlas = {
      ...book.atlas,
      places: book.atlas.places.map((p) =>
        Array.isArray(p.people) ? { ...p, people: p.people.filter((id) => id !== personId) } : p,
      ),
      articles: book.atlas.articles.map((a) => (a.person === personId ? { ...a, person: '' } : a)),
      events: book.atlas.events.map((e) => (e.person === personId ? { ...e, person: '' } : e)),
    }
  }
  return next
}
export function indexRows(rows, relations) {
  const ids = new Map(),
    children = new Map(),
    roots = []
  for (const p of rows) {
    ids.set(p.id, p)
    if (!p.parent) roots.push(p)
    else {
      if (!children.has(p.parent)) children.set(p.parent, [])
      children.get(p.parent).push(p)
    }
  }
  const size = new Map()
  const branch = new Map()
  function count(p, root) {
    branch.set(p.id, root.id)
    const n = 1 + (children.get(p.id) || []).reduce((s, c) => s + count(c, root), 0)
    size.set(p.id, n)
    return n
  }
  roots.forEach((root) => count(root, root))
  roots.sort((a, b) => size.get(b.id) - size.get(a.id))
  return { ids, roots, children, size, branch, links: relationIndex(rows, relations) }
}
