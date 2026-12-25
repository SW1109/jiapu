import { birthYear, sexKey } from './heritage.mjs'
import { relationStats } from './relations.mjs'
export const isAdopted = (p) => p.rank.startsWith('嗣')
const unnamed = (p) =>
  /^(名讳(不详|待考|未详)|不详|未详|[长次三四五六七八九十之]?[子女])$/.test(p.name.trim())

// Each record has one lineage parent. Paths include both endpoints and the common ancestor.
export function relationship(index, from, to) {
  function lineage(id) {
    const path = []
    for (let p = index.ids.get(id); p; p = index.ids.get(p.parent)) path.push(p)
    return path
  }
  const a = lineage(from),
    b = lineage(to)
  let common
  while (a.length && b.length && a.at(-1).id === b.at(-1).id) {
    common = a.pop()
    b.pop()
  }
  if (!common) return null
  const up = a.length,
    down = b.length
  const path = [...a, common, ...b.reverse()]
  return {
    common,
    up,
    down,
    path,
    kind: !up && !down ? '同一条记录' : !up || !down ? '直系' : up === 1 && down === 1 ? '同一上代' : '旁系',
    adopted: path.some((p) => p !== common && isAdopted(p)),
    review: path.some((p) => p.review),
  }
}

export function analyze(rows, relations) {
  const generations = new Map(),
    names = new Map()
  for (const p of rows) {
    generations.set(p.gen, (generations.get(p.gen) || 0) + 1)
    if (!unnamed(p)) names.set(p.name.trim(), (names.get(p.name.trim()) || 0) + 1)
  }
  const checks = [
    ['review', '待核对', (p) => !!p.review],
    ['same', '同名记录', (p) => names.get(p.name.trim()) > 1],
    ['unknown', '姓名待补', unnamed],
    ['adopt', '嗣承记载', isAdopted],
    ['root', '未关联上代', (p) => !p.parent],
    ['bio', '未录生平', (p) => !p.bio.trim()],
  ].map(([id, label, matches]) => ({ id, label, matches, count: rows.filter(matches).length }))
  const groups = relationStats(relations)
  return {
    groups,
    checks,
    generations: [...generations].sort(([a], [b]) => a - b),
    partners: rows.reduce((n, p) => n + p.partners.length, 0),
  }
}

export function filterRows(rows, index, stats, { gen, branch, check, q, sex, decade }) {
  const test = [...stats.checks, ...stats.groups].find((c) => c.id === check)?.matches
  const matches = rows.filter(
    (p) =>
      (!gen || p.gen === gen) &&
      (!sex || sexKey(p) === sex) &&
      (!decade || Math.floor(birthYear(p) / 10) * 10 === decade) &&
      (!branch || index.branch.get(p.id) === branch) &&
      (!test || test(p)) &&
      match(p, q),
  )
  if (check === 'same') matches.sort((a, b) => a.name.trim().localeCompare(b.name.trim(), 'zh-CN'))
  return matches
}

export function match(p, q) {
  return [
    p.name,
    p.id,
    p.story?.alias || '',
    p.story?.birthplace || '',
    ...p.partners.map((a) => a.name),
  ].some((x) => x.includes(q.trim()))
}
