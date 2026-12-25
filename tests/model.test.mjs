import test from 'node:test'
import assert from 'node:assert/strict'
import { validate, indexRows } from '../src/model.mjs'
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
