import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from '../src/model.mjs'
import { sample, textRows, exportList } from '../src/imports.mjs'
import { match } from '../src/research.mjs'
import { parsePages, updateAtlas, chronicle, eventYear, photoBytes } from '../src/archive.mjs'

function fixture() {
  const rows = textRows(sample)
  rows[0].story = {
    alias: '青竹',
    birthplace: '江南',
    portrait: '',
    events: [{ date: '1900 年', title: '修桥', note: '', page: 5 }],
  }
  const place = {
    id: 'a',
    name: '古村',
    date: '清初',
    note: '谱载',
    pages: [1],
    region: '甲县',
    former: '甲邑',
    evidence: '谱载',
    lat: 35,
    lon: 110,
    people: ['A1'],
  }
  const next = { ...place, id: 'b', name: '新村', lat: null, lon: null, date: '' }
  return {
    title: '测试谱',
    sourcePages: 8,
    rows,
    intro: { timeline: [{ date: '1930', title: '重修', note: '', page: 2 }] },
    atlas: {
      places: [place, next],
      routes: [
        { from: 'a', to: 'b', kind: 'branch' },
        { from: 'b', to: 'a', kind: 'collaboration' },
      ],
      articles: [{ id: 'p', title: '传文', date: '', note: '记述', person: 'A1', pages: [6, 7] }],
      events: [{ id: 't', title: '建祠', date: '1905 年 4 月', note: '', pages: [4], person: 'A2' }],
    },
  }
}
test('史料随 JSON 往返，旧谱没有新增字段也能阅读', () => {
  const book = fixture()
  assert.deepEqual(validate(JSON.parse(JSON.stringify(book))), book)
  assert.deepEqual(chronicle(validate({ title: '空谱', rows: [] })), [])
  assert.deepEqual(parsePages('3、5，7  8'), [3, 5, 7, 8])
  assert.throws(() => parsePages('1.2,3'))
})
test('谱载地名可暂缺坐标，禁止半组或越界坐标、失联编号和超页', () => {
  for (const change of [
    (a) => (a.places[1].lon = 30),
    (a) => (a.places[0].lon = -181),
    (a) => (a.places[0].lat = 91),
    (a) => (a.places[0].id = 'b'),
    (a) => (a.places[0].people = ['A3']),
    (a) => (a.articles[0].person = 'A3'),
    (a) => (a.events[0].pages = [1, 1]),
    (a) => (a.articles[0].pages = [9]),
    (a) => (a.events[0].pages = [0]),
    (a) => (a.routes[0].to = 'a'),
    (a) => (a.routes[0].kind = 'constructor'),
    (a) => (a.routes[0].from = 'c'),
    (a) => a.routes.push({ kind: 'collaboration', from: 'a', to: 'b' }),
  ]) {
    const b = fixture()
    change(b.atlas)
    assert.throws(() => validate(b), Error)
  }
})
test('修改与删除地点同时维护两端连线，不改旧快照或相关人物传', () => {
  const b = fixture(),
    a = b.atlas
  const changed = updateAtlas(a, 'places', { ...a.places[0], name: '甲庄' }, a.routes)
  assert.equal(changed.places[0].name, '甲庄')
  assert.equal(a.places[0].name, '古村')
  const removed = updateAtlas(changed, 'places', a.places[1], [], true)
  assert.equal(removed.places.length, 1)
  assert.deepEqual(removed.routes, [])
  assert.equal(a.routes.length, 2)
  assert.deepEqual(removed.articles, a.articles)
  validate({ ...b, atlas: removed })
})
test('大事记只按明示公历年份排列，朝代、约年、范围留在单独分区', () => {
  const b = fixture()
  const times = chronicle(b)
  assert.deepEqual(
    times.map((e) => e.category),
    ['人物', '族事', '沿革', '地志'],
  )
  assert.deepEqual(
    times.map((e) => e.pages),
    [[5], [4], [2], [1]],
  )
  assert.equal(times[0].person, 'A1')
  assert.equal(times[3].place, 'a')
  for (const date of ['民国初年', '2000 年后', '约 1938 年', '1901–1930', ''])
    assert.equal(eventYear(date), null)
  for (const date of ['1928', '1928年', '1928 年 3 月', '1928-02-04']) assert.equal(eventYear(date), 1928)
})
test('照片、共享标记与生平事迹逐项验证', () => {
  for (const change of [
    (s) => (s.sharePortrait = 'false'),
    (s) => (s.events[0].page = 9),
    (s) => (s.events[0].title = ' '),
    (s) => (s.events[0].note = 1),
    (s) => (s.events = null),
  ]) {
    const b = fixture()
    change(b.rows[0].story)
    assert.throws(() => validate(b))
  }
  for (const url of [
    'https://invalid.example/photo',
    'data:image/png;base64,YQ==',
    'data:image/webp;base64,YQ==',
    'data:image/webp;base64,' + 'A'.repeat(256000),
  ])
    assert.throws(() => photoBytes(url))
})
test('字号、籍贯可以检索和往返名录，表格不携带照片和事迹正文', () => {
  const b = fixture()
  const csv = exportList(b.rows)
  assert.ok(!csv.includes('修桥'))
  const p = textRows(csv)[0]
  assert.equal(p.story.alias, '青竹')
  assert.equal(p.story.birthplace, '江南')
  assert.ok(match(p, '青竹') && match(p, '江南'))
})
