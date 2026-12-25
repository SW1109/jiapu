export const HALF_ARC = 138
export const RADIAN = Math.PI / 180

// Divide the available angle among siblings, preserving the recorded order.
export function sectorsFor(root, index, equal = false) {
  const rings = []
  function divide(p, start, end, depth, color) {
    const children = index.children.get(p.id)
    if (!children || depth >= 3) return
    const n = equal ? children.length : index.size.get(p.id) - 1
    let a = start
    for (const [i, child] of children.entries()) {
      const size = index.size.get(child.id)
      const b = i === children.length - 1 ? end : a + ((end - start) * (equal ? 1 : size)) / n
      const ring = (rings[depth] ??= [])
      const entry = { p: child, start: a, end: b, size, depth, color: color ?? i % 6 }
      ring.push(entry)
      divide(child, a, b, depth + 1, entry.color)
      a = b
    }
  }
  divide(root, -HALF_ARC, HALF_ARC, 0)
  return rings
}

// 向上追溯谱系上代与已核对生亲（父左母右）；仅有一位上代时占满当前弧度
export function ancestorSectorsFor(root, index, maxDepth = 4) {
  const rings = []
  function findParents(p, visited) {
    const out = []
    let hasFather = false
    for (const step of index.links?.get(p.id) || []) {
      if (!step.up || step.edge.pending) continue
      if (step.edge.type === 'father' || step.edge.type === 'mother') {
        const rel = index.ids.get(step.id)
        if (!rel || visited.has(rel.id) || out.some((x) => x.p.id === rel.id)) continue
        if (step.edge.type === 'father') hasFather = true
        out.push({ p: rel, relationLabel: step.edge.type === 'father' ? '生父' : '生母' })
      }
    }
    if (!hasFather && p.parent) {
      const parent = index.ids.get(p.parent)
      if (parent && !visited.has(parent.id) && !out.some((x) => x.p.id === parent.id)) {
        out.unshift({ p: parent, relationLabel: '谱系上代' })
      }
    }
    out.sort((a, b) => (a.relationLabel === '生母' ? 1 : 0) - (b.relationLabel === '生母' ? 1 : 0))
    return out
  }
  function climb(p, start, end, depth, color, visited) {
    if (depth >= maxDepth) return
    const parents = findParents(p, visited)
    if (!parents.length) return
    let a = start
    parents.forEach(({ p: rel, relationLabel }, i) => {
      const b = i === parents.length - 1 ? end : a + (end - start) / parents.length
      const ring = (rings[depth] ??= [])
      const entry = {
        p: rel,
        start: a,
        end: b,
        size: index.size.get(rel.id) || 1,
        depth,
        color: color ?? i % 6,
        relationLabel,
      }
      ring.push(entry)
      const nextVisited = new Set(visited)
      nextVisited.add(rel.id)
      climb(rel, a, b, depth + 1, entry.color, nextVisited)
      a = b
    })
  }
  climb(root, -HALF_ARC, HALF_ARC, 0, undefined, new Set([root.id]))
  return rings
}

export function polar(radius, angle) {
  return [radius * Math.sin(angle * RADIAN), -radius * Math.cos(angle * RADIAN)]
}

export function sectorPath(start, end, inner, outer) {
  const large = end - start > 180 ? 1 : 0
  return (
    'M' +
    polar(inner, start) +
    ' L' +
    polar(outer, start) +
    ' A' +
    outer +
    ' ' +
    outer +
    ' 0 ' +
    large +
    ' 1 ' +
    polar(outer, end) +
    ' L' +
    polar(inner, end) +
    ' A' +
    inner +
    ' ' +
    inner +
    ' 0 ' +
    large +
    ' 0 ' +
    polar(inner, start) +
    ' Z'
  )
}
