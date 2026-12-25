import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexRows, validate } from '../src/model.mjs'
import { analyze, filterRows, relationship } from '../src/research.mjs'
import { familyPath, partnerEntry, reindexEntries } from '../src/relations.mjs'

const p = (id, gen = 1, parent = '') => ({
  id,
  name: id[0] === 'm' ? '同名' : id,
  gen,
  parent,
  bio: '',
  rank: '',
  sex: '未详',
  partners: [],
  review: '',
})
const rows = [
  { ...p('f'), partners: [{ kind: '配', name: '同名', bio: '原记载', page: 2 }] },
  p('m1'),
  p('m2'),
  p('x', 2, 'f'),
  p('y', 2, 'f'),
  p('z', 2),
  p('h', 3),
  p('g'),
]
const edge = (from, to, type, pending = false) => ({ from, to, type, pending })
const book = { title: '测试', sourcePages: 10, rows }
const relations = [
  { ...edge('f', 'm1', 'spouse'), note: '初婚', page: 2 },
  edge('f', 'm2', 'spouse'),
  edge('x', 'f', 'father'),
  edge('x', 'm1', 'mother'),
  edge('y', 'f', 'father'),
  edge('y', 'm2', 'mother'),
  edge('z', 'm1', 'mother'),
  edge('m1', 'g', 'father'),
  edge('h', 'm1', 'heir'),
  edge('h', 'y', 'out'),
  edge('h', 'z', 'out'),
  edge('h', 'f', 'father', true),
]
const full = validate(JSON.parse(JSON.stringify({ ...book, relations })))
const index = indexRows(full.rows, full.relations)
const path = (a, b, mode = 'birth') => familyPath(index, a, b, mode)
test('移除同名配偶附记、修订称谓后关联仍跟随对应原条目，解除来源保留人物关系', () => {
  const before = { ...rows[0], partners: [...rows[0].partners, { ...rows[0].partners[0] }] }
  const [first, second] = before.partners.map((a) => partnerEntry(before, a))
  const linked = [
    { ...relations[0], entry: first },
    { ...relations[1], entry: second },
  ]
  const after = { ...before, partners: [{ ...before.partners[1], kind: '继配' }] }
  const result = reindexEntries(linked, before, after, [second])
  assert.deepEqual(result[0], relations[0])
  assert.equal(result[1].entry, partnerEntry(after, after.partners[0]))
  assert.doesNotThrow(() => validate({ ...book, rows: [after, ...rows.slice(1)], relations: result }))
  assert.throws(() => validate({ ...book, rows: [after, ...rows.slice(1)], relations: linked }), /来源/)
})
test('旧谱不推断生亲，配偶原文、同名编号、两次婚配和来源页可往返', () => {
  const old = indexRows(validate(book).rows)
  assert.equal(familyPath(old, 'f', 'x', 'birth'), null)
  assert.equal(familyPath(old, 'f', 'm1', 'all'), null)
  assert.deepEqual(full, { ...book, relations })
  assert.equal(index.links.get('f').filter((s) => s.edge.type === 'spouse').length, 2)
  assert.deepEqual(path('m2', 'f', 'all').labels, ['配偶'])
  assert.equal(path('f', 'm1'), null)
})
test('双亲向上寻找共同先祖，区分同父异母、同母与缺失记录，不能经子女反推父母血缘', () => {
  assert.equal(path('x', 'y').common.id, 'f')
  assert.equal(path('x', 'z').common.id, 'm1')
  assert.deepEqual(path('x', 'g').labels, ['生母', '生父'])
  assert.equal(path('y', 'm1'), null)
  assert.equal(path('x', 'm2'), null)
  assert.equal(relationship(index, 'x', 'z'), null)
  assert.equal(relationship(index, 'x', 'y').common.id, 'f')
})
test('出继两支、跨代嗣承均可双向追溯，待核对记录不参与，汇总按关系、名录按人计数', () => {
  assert.equal(path('h', 'f'), null)
  assert.equal(path('h', 'm1'), null)
  assert.deepEqual(path('h', 'm1', 'all').labels, ['嗣承自'])
  assert.deepEqual(path('h', 'y', 'all').labels, ['出继至'])
  assert.deepEqual(path('h', 'z', 'all').labels, ['出继至'])
  assert.equal(path('h', 'f', 'all').labels.length, 2)
  const stats = analyze(rows, relations)
  assert.deepEqual(
    stats.groups.map((g) => g.total),
    [6, 2, 3, 1],
  )
  assert.deepEqual(
    filterRows(rows, index, stats, { check: 'unchecked', q: '' }).map((p) => p.id),
    ['f', 'h'],
  )
  assert.equal(stats.groups[1].count, 3)
})
test('阻止悬空编号、自关联、重复婚配、双重生父、上下代冲突、混合环路和非法页码', () => {
  for (const r of [
    edge('missing', 'f', 'adopt'),
    edge('x', 'x', 'heir'),
    edge('m1', 'f', 'spouse'),
    edge('x', 'g', 'father'),
    edge('x', 'f', 'spouse'),
    edge('g', 'x', 'adopt'),
    { ...edge('z', 'g', 'adopt'), page: 11 },
    { ...edge('z', 'g', 'adopt'), pending: 'true' },
    edge('z', 'g', 'toString'),
  ]) {
    assert.throws(() => validate({ ...book, relations: [...relations, r] }))
  }
  assert.throws(() => validate({ ...book, relations: [edge('f', 'x', 'heir')] }), /循环/)
  assert.doesNotThrow(() => validate({ ...book, relations: [...relations, edge('x', 'g', 'father', true)] }))
})
