import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validate,
  indexRows,
  makeId,
  descendantIds,
  applyPersonEdit,
  analyzePersonRemoval,
  removePersonWithCleanup,
} from '../src/model.mjs'
import { parseBook, cn, int } from '../src/book.mjs'
import { textRows, sample } from '../src/imports.mjs'

const example = () => ({ title: '测试谱', rows: textRows(sample) })

test('世代数字和序数', () => {
  for (let i = 1; i <= 99; i++) assert.equal(int(cn(i)), i)
  assert.equal(int('八〇'), 80)
})
test('按编号关联，允许同名', () => {
  const book = example()
  book.rows[1].name = book.rows[0].name
  const index = indexRows(validate(book).rows)
  assert.equal(index.roots.length, 1)
  assert.equal(index.size.get('A1'), 2)
})
test('阻止悬空关联、同代循环和重复编号', () => {
  for (const change of [
    { parent: 'bad' },
    { id: 'A1' },
    { parent: 'A2' },
    { gen: 3 },
    { gen: NaN },
    { name: '' },
  ]) {
    const book = example()
    Object.assign(book.rows[1], change)
    assert.throws(() => validate(book))
  }
})
test('表头和字段，保留配偶及包含逗号的备注', () => {
  const rows = textRows('编号,姓名,世代,上代编号,配偶,生平\na,甲,第一世,,乙、丙,"1,2"')
  assert.equal(rows[0].partners.length, 2)
  assert.equal(rows[0].bio, '1,2')
  assert.throws(() => textRows('没有姓名,世代\n甲,一'))
})
test('竖排同名按上代页码和子女记载匹配，跨代嗣孙交人工复核', () => {
  const page = (num, gen, body) => ({
    items: [
      ['陈氏宗谱', 29, 85, 18],
      [num, 29, 705, 14],
      ['某公派下' + gen + '世', 29, 206, 14],
      [gen + '世', 510, 400, 16],
      ...body,
    ],
  })
  const rows = parseBook([
    page('一〇', '八', [
      ['江', 420, 135, 22],
      ['阳', 420, 230, 14],
      ['江', 320, 135, 22],
      ['云', 320, 230, 14],
    ]),
    page('一一', '九', [
      ['云', 300, 135, 22],
      ['上10', 291, 119, 8],
      ['江', 307, 98, 12],
      ['⻓女', 293, 84, 12],
    ]),
    page('一二', '十', [
      ['林', 300, 135, 22],
      ['上10', 291, 119, 8],
      ['江', 307, 98, 12],
      ['嗣孙', 293, 84, 12],
    ]),
  ]).rows
  assert.equal(rows[2].parent, 'p2')
  assert.equal(rows[2].rank, '长女')
  assert.match(rows[2].review, /同名/)
  assert.equal(rows[3].parent, '')
  assert.match(rows[3].review, /嗣孙/)
})

function sampleBook() {
  return {
    title: '模型测试谱',
    intro: { branchIds: ['p1', 'p2'] },
    rows: [
      { id: 'p1', name: '祖一', gen: 1, sex: '男', parent: '', rank: '始祖', bio: '', partners: [], review: '' },
      { id: 'p2', name: '父二', gen: 2, sex: '男', parent: 'p1', rank: '长子', bio: '', partners: [], review: '' },
      { id: 'p3', name: '子三', gen: 3, sex: '男', parent: 'p2', rank: '长子', bio: '', partners: [], review: '' },
      { id: 'p4', name: '孙四', gen: 4, sex: '男', parent: 'p3', rank: '长子', bio: '', partners: [], review: '' },
    ],
    relations: [
      { from: 'p2', to: 'p1', type: 'father', note: '' },
      { from: 'p3', to: 'p2', type: 'father', note: '' },
    ],
    atlas: {
      places: [
        {
          id: 'pl1',
          name: '祖居',
          region: '浙江',
          former: '',
          lat: null,
          lon: null,
          evidence: '谱载',
          date: '',
          note: '',
          pages: [],
          people: ['p1', 'p2'],
        },
      ],
      routes: [],
      articles: [{ id: 'a1', title: '父二传', person: 'p2', date: '', note: '', pages: [] }],
      events: [{ id: 'e1', title: '父二立业', person: 'p2', date: '', note: '', pages: [] }],
    },
  }
}

test('makeId 生成唯一编号并避开已有编号', () => {
  const existing = new Set()
  for (let i = 0; i < 200; i++) {
    const id = makeId(existing)
    assert.ok(id.startsWith('m'))
    assert.equal(existing.has(id), false)
    existing.add(id)
  }
})

test('descendantIds 正确收集多代后代', () => {
  const book = sampleBook()
  assert.deepEqual([...descendantIds(book.rows, 'p2')].sort(), ['p3', 'p4'])
  assert.equal(descendantIds(book.rows, 'p4').size, 0)
})

test('applyPersonEdit 联动平移后代世代并阻止成环与越界', () => {
  const book = sampleBook()
  const updated = applyPersonEdit(book, { ...book.rows[1], gen: 4, parent: '' })
  validate(updated)
  assert.equal(updated.rows.find((r) => r.id === 'p2').gen, 4)
  assert.equal(updated.rows.find((r) => r.id === 'p3').gen, 5)
  assert.equal(updated.rows.find((r) => r.id === 'p4').gen, 6)
  assert.equal(updated.rows.find((r) => r.id === 'p1').gen, 1)

  assert.throws(
    () => applyPersonEdit(book, { ...book.rows[1], parent: 'p4' }),
    /本人或本人的后代/,
  )
  assert.throws(
    () => applyPersonEdit(book, { ...book.rows[1], gen: 199, parent: '' }),
    /超出 1 至 200 世范围/,
  )
})

test('analyzePersonRemoval 与 removePersonWithCleanup 清理全部关联并通过校验', () => {
  const book = sampleBook()
  const refs = analyzePersonRemoval(book, 'p2')
  assert.deepEqual(refs, {
    childrenCount: 1,
    relationsCount: 2,
    branchRef: true,
    placesCount: 1,
    articlesCount: 1,
    eventsCount: 1,
  })
  const cleaned = removePersonWithCleanup(book, 'p2')
  validate(cleaned)
  assert.equal(cleaned.rows.find((r) => r.id === 'p2'), undefined)
  assert.equal(cleaned.rows.find((r) => r.id === 'p3').parent, '')
  assert.equal(cleaned.relations.length, 0)
  assert.deepEqual(cleaned.intro.branchIds, ['p1'])
  assert.deepEqual(cleaned.atlas.places[0].people, ['p1'])
  assert.equal(cleaned.atlas.articles[0].person, '')
  assert.equal(cleaned.atlas.events[0].person, '')
})

test('validate 支持 externalIds 增量追加校验', () => {
  const existingIds = new Map(sampleBook().rows.map((r) => [r.id, r]))
  const appendBatch = {
    title: '增量表',
    rows: [
      { id: 'p5', name: '玄五', gen: 5, sex: '男', parent: 'p4', rank: '长子', bio: '', partners: [], review: '' },
    ],
  }
  assert.throws(() => validate(appendBatch), /上代不存在/)
  assert.doesNotThrow(() => validate(appendBatch, { externalIds: existingIds }))

  const dupIdBatch = {
    title: '重复编号表',
    rows: [
      { id: 'p4', name: '新四', gen: 5, sex: '男', parent: 'p3', rank: '', bio: '', partners: [], review: '' },
    ],
  }
  assert.throws(() => validate(dupIdBatch, { externalIds: existingIds }), /已有族人重复/)

  const badGenBatch = {
    title: '世代不相邻表',
    rows: [
      { id: 'p6', name: '玄六', gen: 6, sex: '男', parent: 'p4', rank: '', bio: '', partners: [], review: '' },
    ],
  }
  assert.throws(() => validate(badGenBatch, { externalIds: existingIds }), /世代不相邻/)
})
