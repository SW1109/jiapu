// A relation is stored once, from the descendant to the elder. Spouses are symmetric.
export const roles = {
  father: ['生父', '亲生子女'],
  mother: ['生母', '亲生子女'],
  spouse: ['配偶', '配偶'],
  adopt: ['过继至', '过继子女'],
  out: ['出继至', '入继本支'],
  heir: ['嗣承自', '嗣承人'],
}
const biological = (type) => type === 'father' || type === 'mother'

// Identify an unchanged entry without altering the imported text or joining by name.
export function partnerEntry(person, partner, position = person.partners.indexOf(partner)) {
  return JSON.stringify([person.id, position, partner.kind, partner.name, partner.page ?? null])
}

// When an earlier entry is deleted, keep each link with the same edited record.
export function reindexEntries(relations, before, after, positions) {
  const changes = new Map(before.partners.map((a, i) => [partnerEntry(before, a, i), null]))
  positions.forEach((old, i) => {
    if (old) changes.set(old, partnerEntry(after, after.partners[i], i))
  })
  return relations.map((r) => {
    if (!changes.has(r.entry)) return r
    const updated = { ...r, entry: changes.get(r.entry) }
    if (!updated.entry) delete updated.entry
    return updated
  })
}

export function validateRelations(book, ids) {
  if (book.relations === undefined) return
  if (!Array.isArray(book.relations) || book.relations.length > 120000) throw Error('亲属关系清单无效')
  const pairs = new Set(),
    entries = new Set(),
    parents = new Set(),
    spouses = new Set(),
    ancestors = new Set()
  const sourceEntries = new Map()
  const elders = new Map(),
    incoming = new Map()
  const pair = (a, b) => JSON.stringify([a, b].sort())
  for (const p of ids.values()) {
    elders.set(p.id, new Set(p.parent ? [p.parent] : []))
    incoming.set(p.id, 0)
    if (p.parent) ancestors.add(pair(p.id, p.parent))
    p.partners.forEach((partner, i) => sourceEntries.set(partnerEntry(p, partner, i), p.id))
  }
  for (const r of book.relations) {
    if (!r || typeof r.type !== 'string' || !Object.hasOwn(roles, r.type)) throw Error('亲属关系类型无效')
    const { from, to, type, pending, page, note } = r
    if (!ids.has(from) || !ids.has(to)) throw Error('亲属编号不存在，请先解除相关关系再删除族人')
    if (from === to) throw Error('不能与本人建立亲属关系')
    if (r.entry !== undefined) {
      if (type !== 'spouse' || ![from, to].includes(sourceEntries.get(r.entry)))
        throw Error('配偶附记来源无效')
      if (entries.has(r.entry)) throw Error('这条配偶附记已关联，请编辑已有关系')
      entries.add(r.entry)
    }
    if (
      (pending !== undefined && typeof pending !== 'boolean') ||
      (note !== undefined && (typeof note !== 'string' || note.length > 800))
    )
      throw Error('请检查关系核对状态和依据（最多 800 字）')
    if (
      page !== undefined &&
      (!Number.isSafeInteger(page) || page < 1 || page > (book.sourcePages || Number.MAX_SAFE_INTEGER))
    )
      throw Error('关系来源页超出原谱范围')
    const key = pair(from, to)
    const unique = JSON.stringify([biological(type) ? 'birth' : type, key])
    if (pairs.has(unique)) throw Error('两人的这项关系已登记，请编辑原关系')
    pairs.add(unique)
    if (pending) continue
    if (type === 'spouse') {
      spouses.add(key)
      continue
    }
    if (biological(type)) {
      const slot = JSON.stringify([from, type])
      if (parents.has(slot)) throw Error(ids.get(from).name + ' 已登记' + roles[type][0] + '，请先核对原关系')
      parents.add(slot)
    }
    elders.get(from).add(to)
    ancestors.add(key)
  }
  for (const key of spouses) if (ancestors.has(key)) throw Error('同一对族人不能同时登记为配偶与上下代')
  // Include the original lineage. Iterative traversal also handles deep or malformed imports.
  for (const targets of elders.values()) for (const id of targets) incoming.set(id, incoming.get(id) + 1)
  const queue = [...ids.keys()].filter((id) => !incoming.get(id))
  for (const id of queue)
    for (const next of elders.get(id)) {
      incoming.set(next, incoming.get(next) - 1)
      if (!incoming.get(next)) queue.push(next)
    }
  if (queue.length !== ids.size) throw Error('亲属关系形成上下代循环，请核对双方编号和方向')
}

export function relationIndex(rows, relations = []) {
  const links = new Map(rows.map((p) => [p.id, []]))
  function add(edge, forward, back) {
    const { from, to } = edge
    links.get(from).push({ id: to, label: forward, edge, up: true })
    links.get(to).push({ id: from, label: back, edge, up: false })
  }
  for (const r of relations) add(r, ...roles[r.type])
  for (const p of rows)
    if (p.parent) add({ from: p.id, to: p.parent, type: 'lineage' }, '谱系上代', '谱系下代')
  return links
}

export function relationStats(relations = []) {
  const groups = [
    ['birthLinks', '生亲', (r) => biological(r.type)],
    ['marriages', '婚配', (r) => r.type === 'spouse'],
    ['succession', '过继与嗣承', (r) => !biological(r.type) && r.type !== 'spouse'],
    ['unchecked', '关系待核对', () => true],
  ]
  return groups.map(([id, label, accept]) => {
    const people = new Set()
    let total = 0
    for (const r of relations)
      if (!!r.pending === (id === 'unchecked') && accept(r)) {
        people.add(r.from)
        people.add(r.to)
        total++
      }
    return { id, label, total, count: people.size, matches: (p) => people.has(p.id) }
  })
}

function walk(index, start, birthOnly) {
  const found = new Map([[start, { depth: 0 }]])
  for (const [id, { depth }] of found) {
    for (const step of index.links.get(id)) {
      if (step.edge.pending || found.has(step.id)) continue
      if (birthOnly && (!step.up || !biological(step.edge.type))) continue
      found.set(step.id, { depth: depth + 1, prev: id, step })
    }
  }
  return found
}

export function familyPath(index, a, b, mode) {
  if (!index.ids.has(a) || !index.ids.has(b)) return null
  const birth = mode === 'birth'
  const left = walk(index, a, birth)
  let common = b,
    right
  if (birth) {
    right = walk(index, b, true)
    let best = Infinity
    for (const [id, { depth }] of left) {
      if (!right.has(id)) continue
      const distance = depth + right.get(id).depth
      if (distance < best) {
        common = id
        best = distance
      }
    }
    if (!Number.isFinite(best)) return null
  } else if (!left.has(b)) return null
  const path = [],
    labels = []
  for (let id = common; id; id = left.get(id).prev) {
    path.push(index.ids.get(id))
    const step = left.get(id).step
    if (step) labels.push(step.label)
  }
  path.reverse()
  labels.reverse()
  if (birth) {
    for (let id = common; right.get(id).prev;) {
      const { prev, step } = right.get(id)
      labels.push('亲生子女（经' + step.label + '）')
      path.push(index.ids.get(prev))
      id = prev
    }
  }
  return { path, labels, common: birth ? index.ids.get(common) : null, review: path.some((p) => p.review) }
}
