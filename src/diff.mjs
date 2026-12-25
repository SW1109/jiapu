const comparableFields = [
  ['name', '姓名'],
  ['gen', '世代'],
  ['sex', '性别'],
  ['parent', '上代编号'],
  ['rank', '排行'],
  ['bio', '生平'],
  ['partners', '配偶'],
  ['vital', '生卒与墓葬'],
  ['review', '待核对说明'],
  ['living', '在世标记'],
  ['private', '私密标记'],
  ['privateNote', '内部备注'],
  ['story', '纪传'],
]

const serialize = (v) => {
  if (v === undefined || v === null || v === false || v === '') return ''
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

const previewValue = (v) => {
  if (v === undefined || v === null || v === '' || v === false) return '空'
  if (v === true) return '是'
  if (Array.isArray(v)) return `${v.length} 项`
  if (typeof v === 'object') {
    const summary = Object.entries(v)
      .filter(([, val]) => val !== '' && val !== null && val !== undefined)
      .map(([k, val]) => `${k}:${typeof val === 'object' ? JSON.stringify(val) : val}`)
      .join(' ')
    return summary.slice(0, 48) || '空'
  }
  const s = String(v).replace(/\s+/g, ' ').trim()
  return s.length > 36 ? s.slice(0, 36) + '…' : s
}

export function diffBooks(currentBook, targetBook) {
  const curMap = new Map((currentBook?.rows || []).map((r) => [r.id, r]))
  const oldMap = new Map((targetBook?.rows || []).map((r) => [r.id, r]))

  const changed = []
  const removedInCurrent = []
  const addedInCurrent = []

  for (const [id, oldRow] of oldMap.entries()) {
    const curRow = curMap.get(id)
    if (!curRow) {
      removedInCurrent.push({ id, name: oldRow.name, gen: oldRow.gen })
      continue
    }
    const fields = []
    for (const [key, label] of comparableFields) {
      if (serialize(curRow[key]) !== serialize(oldRow[key])) {
        fields.push({
          label,
          target: previewValue(oldRow[key]),
          current: previewValue(curRow[key]),
        })
      }
    }
    if (fields.length) {
      changed.push({ id, name: curRow.name, targetName: oldRow.name, fields })
    }
  }

  for (const [id, curRow] of curMap.entries()) {
    if (!oldMap.has(id)) {
      addedInCurrent.push({ id, name: curRow.name, gen: curRow.gen })
    }
  }

  const metaChanged = []
  if ((currentBook?.title || '') !== (targetBook?.title || '')) metaChanged.push('谱名')
  if (JSON.stringify(currentBook?.intro || null) !== JSON.stringify(targetBook?.intro || null))
    metaChanged.push('简介')
  if (JSON.stringify(currentBook?.privacy || null) !== JSON.stringify(targetBook?.privacy || null))
    metaChanged.push('隐私设置')
  if (JSON.stringify(currentBook?.atlas || null) !== JSON.stringify(targetBook?.atlas || null))
    metaChanged.push('家族史料')
  if (JSON.stringify(currentBook?.relations || []) !== JSON.stringify(targetBook?.relations || []))
    metaChanged.push('亲属关系')

  return { changed, removedInCurrent, addedInCurrent, metaChanged }
}

// 仅回滚或找回指定编号的单条记录，尽量保留其他成员的最新修改
export function restoreSingleRecord(currentBook, targetBook, personId) {
  const next = structuredClone(currentBook)
  const targetRow = (targetBook?.rows || []).find((r) => r.id === personId)
  const curIndex = next.rows.findIndex((r) => r.id === personId)

  if (targetRow) {
    const restored = structuredClone(targetRow)
    if (curIndex >= 0) next.rows[curIndex] = restored
    else next.rows.push(restored)

    const validIds = new Set(next.rows.map((r) => r.id))
    const keptRelations = (next.relations || []).filter((r) => r.from !== personId && r.to !== personId)
    const seen = new Set(keptRelations.map((r) => JSON.stringify([r.type, r.from, r.to])))
    for (const rel of targetBook?.relations || []) {
      if (rel.from !== personId && rel.to !== personId) continue
      if (!validIds.has(rel.from) || !validIds.has(rel.to)) continue
      const key = JSON.stringify([rel.type, rel.from, rel.to])
      if (seen.has(key)) continue
      seen.add(key)
      keptRelations.push(structuredClone(rel))
    }
    if (keptRelations.length || next.relations) next.relations = keptRelations
    return next
  }

  if (curIndex < 0) throw Error('未找到该族人记录')
  if (next.rows.some((r) => r.parent === personId)) {
    throw Error('该族人已有已关联子女，请先处理子女再撤销新增')
  }
  next.rows.splice(curIndex, 1)
  if (Array.isArray(next.relations)) {
    next.relations = next.relations.filter((r) => r.from !== personId && r.to !== personId)
  }
  if (next.atlas) {
    next.atlas.places = next.atlas.places.map((pl) =>
      Array.isArray(pl.people) ? { ...pl, people: pl.people.filter((id) => id !== personId) } : pl,
    )
    next.atlas.articles = next.atlas.articles.map((a) =>
      a.person === personId ? { ...a, person: '' } : a,
    )
    next.atlas.events = next.atlas.events.map((e) =>
      e.person === personId ? { ...e, person: '' } : e,
    )
  }
  return next
}
