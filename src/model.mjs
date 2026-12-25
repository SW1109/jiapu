import { validateIntro } from './heritage.mjs'
import { validateHistory } from './archive.mjs'
import { relationIndex, validateRelations } from './relations.mjs'
export function validate(book) {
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
    ids.set(r.id, r)
  }
  for (const r of book.rows)
    if (r.parent) {
      const p = ids.get(r.parent)
      if (!p || p.gen !== r.gen - 1) throw Error(r.name + ' 的上代不存在或世代不相邻，请检查上代编号')
    }
  validateHistory(book, ids)
  validateRelations(book, ids)
  return book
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
