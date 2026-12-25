import test from 'node:test'
import assert from 'node:assert/strict'
import { indexRows } from '../src/model.mjs'
import { sectorsFor, ancestorSectorsFor, HALF_ARC, sectorPath } from '../src/fan-model.mjs'
const r = (id, parent = '') => ({ id, parent })
const root = r('A')
const index = indexRows([root, r('B', 'A'), r('C', 'A'), r('D', 'B'), r('E', 'D'), r('F', 'E'), r('G')])

test('扇形谱按各支含本人总数划分，仅显示当前支系后三圈', () => {
  const rings = sectorsFor(root, index)
  assert.deepEqual(
    rings.map((r) => r.map((e) => e.p.id)),
    [['B', 'C'], ['D'], ['E']],
  )
  const [b, c] = rings[0]
  assert.equal(b.start, -HALF_ARC)
  assert.equal(b.end, c.start)
  assert.equal(c.end, HALF_ARC)
  assert.ok(Math.abs((b.end - b.start) / (c.end - c.start) - 4) < 1e-8)
  assert.equal(rings[2][0].end, b.end)
  assert.equal(rings[2][0].size, 2)
  assert.equal(rings[2][0].color, b.color)
  assert.notEqual(c.color, b.color)
})

test('扇区均分只改变显示角度，进入子支可继续追溯，末代为空', () => {
  const rings = sectorsFor(root, index, true)
  assert.equal(rings[0][0].end, 0)
  assert.equal(rings[0][0].size, 4)
  assert.equal(sectorsFor(index.ids.get('B'), index)[2][0].p.id, 'F')
  assert.deepEqual(sectorsFor(index.ids.get('F'), index), [])
  assert.match(sectorPath(-HALF_ARC, HALF_ARC, 88, 158), /A158 158 0 1 1 /)
  assert.match(sectorPath(-23, 12, 88, 158), /A158 158 0 0 1 /)
})

test('先祖扇形谱支持单线回溯、双亲均分弧度与无上代为空', () => {
  const family = [
    { id: 'gf', parent: '', gen: 1 },
    { id: 'f', parent: 'gf', gen: 2 },
    { id: 'm', parent: '', gen: 2 },
    { id: 'me', parent: 'f', gen: 3 },
  ]
  const rels = [
    { from: 'me', to: 'f', type: 'father', pending: false },
    { from: 'me', to: 'm', type: 'mother', pending: false },
  ]
  const idx = indexRows(family, rels)
  const rings = ancestorSectorsFor(idx.ids.get('me'), idx)
  assert.equal(rings.length, 2)
  assert.deepEqual(
    rings[0].map((e) => [e.p.id, e.relationLabel]),
    [
      ['f', '生父'],
      ['m', '生母'],
    ],
  )
  assert.equal(rings[0][0].end, 0)
  assert.equal(rings[0][1].start, 0)
  assert.equal(rings[1][0].p.id, 'gf')
  assert.equal(rings[1][0].end, 0)
  assert.deepEqual(ancestorSectorsFor(idx.ids.get('gf'), idx), [])
})
