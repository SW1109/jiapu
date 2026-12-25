import test from 'node:test'
import assert from 'node:assert/strict'
import { validate, indexRows } from '../src/model.mjs'
import { analyze } from '../src/research.mjs'
import { chronicle } from '../src/archive.mjs'
import { validatePrivacy, sanitizeBookForReadOnly, maskName } from '../src/privacy.mjs'

function sampleBook() {
  return {
    title: '隐私测试谱',
    source: 'a'.repeat(64),
    sourcePages: 12,
    intro: {
      summary: '序言',
      rulesPage: 2,
      chapters: [{ page: 1, title: '卷首' }],
      timeline: [{ date: '1900', title: '修谱', note: '重修', page: 3 }],
    },
    privacy: {
      hideLivingDetails: true,
      hideReviewNotes: true,
      hideSourcePdf: true,
    },
    rows: [
      {
        id: 'p1',
        name: '陈远山',
        gen: 1,
        sex: '男',
        parent: '',
        rank: '始祖',
        bio: '生于1900年，迁居此地',
        partners: [{ name: '赵氏', kind: '配', bio: '配赵氏', page: 4 }],
        page: 4,
        folio: 1,
        review: '待核原页',
        verified: { time: 1700000000000, prevReview: '旧核对说明' },
        privateNote: '内部档案编号 88',
      },
      {
        id: 'p2',
        name: '陈明华',
        gen: 2,
        sex: '男',
        parent: 'p1',
        rank: '长子',
        bio: '现居杭州，在世详记',
        partners: [{ name: '林芳', kind: '配', bio: '配偶详记', page: 5 }],
        page: 5,
        folio: 2,
        ref: 1,
        review: '在世待核对',
        living: true,
        vital: { birthDate: '1978-05-01', calendar: '公历', burial: '不应外泄' },
        story: {
          alias: '明华',
          birthplace: '杭州',
          portrait: '',
          sharePortrait: false,
          events: [{ date: '1990', title: '立业', note: '在世事件', page: 5 }],
        },
      },
      {
        id: 'p3',
        name: '陈隐名',
        gen: 2,
        sex: '女',
        parent: 'p1',
        rank: '长女',
        bio: '绝密生平内容',
        partners: [],
        page: 6,
        review: '',
        private: true,
      },
    ],
    relations: [
      { from: 'p2', to: 'p1', type: 'father', note: '依据谱页 5', page: 5, pending: false },
      { from: 'p2', to: 'p1', type: 'adopt', note: '未核过继', page: 5, pending: true },
      { from: 'p3', to: 'p1', type: 'father', note: '私密关系', page: 6, pending: false },
    ],
    atlas: {
      places: [
        {
          id: 'pl1',
          name: '祖居',
          region: '杭州',
          former: '',
          lat: null,
          lon: null,
          evidence: '谱载',
          date: '1900',
          note: '旧地',
          pages: [4],
          people: ['p1', 'p2', 'p3'],
        },
      ],
      routes: [],
      articles: [
        { id: 'ar1', title: '远山公传', person: 'p1', date: '1920', note: '公开传记', pages: [4] },
        { id: 'ar2', title: '明华小传', person: 'p2', date: '1995', note: '在世传记', pages: [5] },
        { id: 'ar3', title: '隐名小传', person: 'p3', date: '1998', note: '私密传记', pages: [6] },
      ],
      events: [
        { id: 'ev1', title: '宗祠落成', person: 'p1', date: '1925', note: '公事', pages: [4] },
        { id: 'ev2', title: '在世私事', person: 'p2', date: '1999', note: '隐藏', pages: [5] },
      ],
    },
  }
}

test('validatePrivacy 校验隐私配置与人物标记边界', () => {
  const valid = sampleBook()
  assert.doesNotThrow(() => validatePrivacy(valid))
  assert.doesNotThrow(() => validate(valid))

  const badPrivacy = sampleBook()
  badPrivacy.privacy.hideLivingDetails = 'yes'
  assert.throws(() => validatePrivacy(badPrivacy), /隐私设置/)

  const unknownKey = sampleBook()
  unknownKey.privacy.extraFlag = true
  assert.throws(() => validatePrivacy(unknownKey), /隐私设置/)

  const badLiving = sampleBook()
  badLiving.rows[0].living = 1
  assert.throws(() => validatePrivacy(badLiving), /在世标记/)

  const badPrivate = sampleBook()
  badPrivate.rows[0].private = 'true'
  assert.throws(() => validatePrivacy(badPrivate), /私密标记/)

  const badNote = sampleBook()
  badNote.rows[0].privateNote = 'x'.repeat(2001)
  assert.throws(() => validatePrivacy(badNote), /内部备注/)

  const badVerified = sampleBook()
  badVerified.rows[0].verified = { time: 0 }
  assert.throws(() => validatePrivacy(badVerified), /核对记录/)
})

test('maskName 对私密与在世族人分别脱敏，保留占位称谓语义', () => {
  assert.equal(maskName({ name: '陈隐名', private: true }), '隐名族人')
  assert.equal(maskName({ name: '陈明华', living: true }), '陈某（在世）')
  assert.equal(maskName({ name: '长女', living: true }), '在世族人')
  assert.equal(maskName({ name: '王', living: true }), '在世族人')
})

test('sanitizeBookForReadOnly 完整裁剪敏感信息且不修改原始对象', () => {
  const raw = sampleBook()
  const snapshot = JSON.stringify(raw)
  const sanitized = sanitizeBookForReadOnly(raw)
  assert.equal(JSON.stringify(raw), snapshot)

  assert.equal(sanitized.privacy, undefined)
  assert.equal(sanitized.source, undefined)
  assert.equal(sanitized.sourcePages, undefined)
  assert.equal(sanitized.intro.rulesPage, null)
  assert.deepEqual(sanitized.intro.chapters, [])
  assert.equal(sanitized.intro.timeline[0].page, null)

  const [p1, p2, p3] = sanitized.rows
  // 普通公开人物：剥离内部备注、核对记录、待核对说明与原页码
  assert.equal(p1.name, '陈远山')
  assert.equal(p1.privateNote, undefined)
  assert.equal(p1.verified, undefined)
  assert.equal(p1.review, '')
  assert.equal(p1.page, undefined)
  assert.equal(p1.folio, undefined)

  // 在世族人：脱敏姓名、清空详记、保留谱系位置 parent
  assert.equal(p2.name, '陈某（在世）')
  assert.equal(p2.parent, 'p1')
  assert.equal(p2.bio, '')
  assert.deepEqual(p2.partners, [])
  assert.equal(p2.story, undefined)
  assert.equal(p2.vital, undefined)
  assert.equal(p2.living, undefined)
  assert.equal(p2.page, undefined)

  // 私密族人：隐名并剔除所有关系边
  assert.equal(p3.name, '隐名族人')
  assert.equal(p3.bio, '')
  assert.equal(p3.private, undefined)
  assert.equal(sanitized.relations.length, 1)
  assert.equal(sanitized.relations[0].from, 'p2')
  assert.equal(sanitized.relations[0].note, '')
  assert.equal(sanitized.relations[0].page, undefined)

  // 史料关联与原页同步裁剪
  assert.deepEqual(sanitized.atlas.places[0].people, ['p1'])
  assert.deepEqual(sanitized.atlas.places[0].pages, [])
  assert.deepEqual(
    sanitized.atlas.articles.map((a) => a.id),
    ['ar1'],
  )
  assert.deepEqual(sanitized.atlas.articles[0].pages, [])
  assert.deepEqual(
    sanitized.atlas.events.map((e) => e.id),
    ['ev1'],
  )

  // 序列化响应中不得出现任何敏感原文
  const json = JSON.stringify(sanitized)
  for (const secret of [
    '陈明华',
    '在世详记',
    '林芳',
    '陈隐名',
    '绝密生平内容',
    '内部档案编号',
    '旧核对说明',
    '待核原页',
    '在世传记',
    '私密传记',
    '在世私事',
    '未核过继',
    '私密关系',
    '依据谱页 5',
    '1978-05-01',
    '不应外泄',
  ]) {
    assert.ok(!json.includes(secret), '响应仍包含敏感信息：' + secret)
  }

  // 裁剪后仍可被核心查询与统计模块安全读取
  const idx = indexRows(sanitized.rows, sanitized.relations)
  const stats = analyze(sanitized.rows, sanitized.relations)
  assert.equal(idx.size.get('p1'), 3)
  assert.equal(stats.checks.find((c) => c.id === 'protected').count, 0)
  assert.ok(chronicle(sanitized).length >= 2)
})

test('未开启 hideLivingDetails 时仍始终隐藏 private 人物与 privateNote', () => {
  const raw = sampleBook()
  raw.privacy = { hideLivingDetails: false, hideReviewNotes: false, hideSourcePdf: false }
  const sanitized = sanitizeBookForReadOnly(raw)
  assert.equal(sanitized.rows[1].name, '陈明华')
  assert.equal(sanitized.rows[2].name, '隐名族人')
  assert.equal(sanitized.rows[0].privateNote, undefined)
  assert.equal(sanitized.rows[0].verified, undefined)
  assert.equal(sanitized.source, 'a'.repeat(64))
  assert.equal(
    sanitized.relations.some((r) => r.from === 'p3' || r.to === 'p3'),
    false,
  )
})

test('脱敏占位名不会污染同名记录或姓名待补统计', () => {
  const raw = {
    title: '王氏脱敏统计测试',
    privacy: { hideLivingDetails: true, hideReviewNotes: false, hideSourcePdf: false },
    rows: [
      { id: 'w1', name: '王太公', gen: 1, sex: '男', parent: '', rank: '始祖', bio: '', partners: [], review: '' },
      { id: 'w2', name: '王甲', gen: 2, sex: '男', parent: 'w1', rank: '长子', bio: '', partners: [], review: '', living: true },
      { id: 'w3', name: '王乙', gen: 2, sex: '男', parent: 'w1', rank: '次子', bio: '', partners: [], review: '', living: true },
      { id: 'w4', name: '王丙', gen: 2, sex: '男', parent: 'w1', rank: '三子', bio: '', partners: [], review: '', private: true },
      { id: 'w5', name: '王丁', gen: 2, sex: '男', parent: 'w1', rank: '四子', bio: '', partners: [], review: '', private: true },
      { id: 'w6', name: '长女', gen: 2, sex: '女', parent: 'w1', rank: '长女', bio: '', partners: [], review: '', living: true },
      { id: 'w7', name: '次女', gen: 2, sex: '女', parent: 'w1', rank: '次女', bio: '', partners: [], review: '', living: true },
    ],
  }
  const sanitized = sanitizeBookForReadOnly(raw)
  const stats = analyze(sanitized.rows, sanitized.relations)
  assert.equal(stats.checks.find((c) => c.id === 'same').count, 0)
  assert.equal(stats.checks.find((c) => c.id === 'unknown').count, 0)
})
