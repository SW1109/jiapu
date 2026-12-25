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
