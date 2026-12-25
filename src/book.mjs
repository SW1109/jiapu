import { inferFirstGen, poemChars } from './heritage.mjs'

const variants = Object.fromEntries(
  [...'⺠⻜⻙⻰⻔⻁⻨⻝⻚⻢⻛⻘⻩⻥⻬⺒⻓⻋'].map((c, i) => [c, '民飞韦龙门虎麦食页马风青黄鱼齐巳长车'[i]]),
)
export const clean = (str) =>
  str
    .normalize('NFKC')
    .replace(/\s|\0/g, '')
    .replace(/[⺀-⻿]/g, (c) => variants[c] || c)

const PUNCT_TOKEN = '\uE000'
const cleanKeepPunct = (str) => {
  const raw = String(str || '')
  if (raw.includes('\0')) {
    const replaced = raw.replace(/\0+/g, PUNCT_TOKEN)
    return replaced
      .normalize('NFKC')
      .replace(/\s/g, '')
      .replace(/[⺀-⻿]/g, (c) => variants[c] || c)
  }
  return clean(raw)
}

const nums = '〇一二三四五六七八九'
export function cn(n) {
  return n > 99
    ? String(n)
    : n < 10
      ? nums[n]
      : (n >= 20 ? nums[Math.floor(n / 10)] : '') + '十' + nums[n % 10].replace('〇', '')
}
export function int(s) {
  return Number(
    s
      .replace(/世/g, '')
      .replace(/^十/, '一十')
      .replace(/十$/, '十〇')
      .replace('十', '')
      .replace(/[〇一二三四五六七八九]/g, (c) => nums.indexOf(c)),
  )
}
export function itemsOf(page, layer) {
  return layer.items
    .filter((a) => a.str && (a.str.includes('\0') || a.str.trim()))
    .map(({ str, transform: t }) => [str, t[4], page.view[3] - t[5], Math.hypot(t[0], t[1])])
}

function normYear4(str) {
  return str
    .replace(/[零○]/g, '〇')
    .replace(/[〇一二三四五六七八九]{4}/g, (m) =>
      Array.from(m, (c) => '〇一二三四五六七八九'.indexOf(c)).join(''),
    )
}

// 从生平原文非破坏性地提取生卒、历法、墓葬、字号、迁居地与近现代在世状态（不修改 bio 原文）
export function enrichRowFromBio(row) {
  const rawBio = (row?.bio || '').trim()
  if (!rawBio) return row

  const compact = rawBio.replace(/\s+/g, '')
  const currentYear = new Date().getFullYear()

  // 1. 提取出生日期、卒年/享寿、历法与墓葬
  const dateTail =
    '(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])?(?:闰?[正一二三四五六七八九十冬腊0-9]{1,2}月(?:[初十廿卅一二三四五六七八九十0-9]{1,3}日?)?)?'
  const birthRe = new RegExp(`(?:^|[^子女妻夫父母])生[于於]([一二三四五六七八九〇零○0-9]{4}年${dateTail})`, 'u')
  const deathRe = new RegExp(`(?:殁|卒|故|逝|牺牲|自焚)[于於]([一二三四五六七八九〇零○0-9]{4}年${dateTail})`, 'u')
  const ageMatch = compact.match(/(享(?:寿|年)[一二三四五六七八九十百0-9]{1,4}岁)/u)
  const burialMatch = rawBio.match(/(?:合葬|安葬|归葬|葬)[于於]\s*([^，,。；\s]{2,32})/u)

  const birthRaw = compact.match(birthRe)?.[1] || ''
  const deathRaw = compact.match(deathRe)?.[1] || ''
  const birthDate = birthRaw ? normYear4(birthRaw).slice(0, 60) : ''
  const deathDate = deathRaw ? normYear4(deathRaw).slice(0, 60) : ageMatch ? ageMatch[1] : ''
  let burial = burialMatch ? burialMatch[1].replace(/[。，,；]+$/, '').trim() : ''
  if (/^(?:诸事|不详|失考|未详|无考)/.test(burial)) burial = ''

  const lunarHint =
    /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]|(?:正月|冬月|腊月|闰|[初廿卅][一二三四五六七八九十])/.test(
      birthDate + deathDate,
    )
  const calendar = lunarHint ? '农历' : ''

  let next = row
  if (birthDate || deathDate || burial) {
    const curVital = next.vital || {}
    const mergedVital = {
      ...curVital,
      ...(!curVital.birthDate && birthDate ? { birthDate } : {}),
      ...(!curVital.deathDate && deathDate ? { deathDate } : {}),
      ...(!curVital.calendar && calendar ? { calendar } : {}),
      ...(!curVital.burial && burial ? { burial } : {}),
    }
    if (Object.keys(mergedVital).length > Object.keys(curVital).length) {
      next = { ...next, vital: mergedVital }
    }
  }

  // 2. 提取字号与迁居地
  const ziMatch = rawBio.match(/(?:^|[，,。；\s])字([\u4e00-\u9fff]{1,3})(?=[，,。；\s]|号|$)/u)
  const haoMatch = rawBio.match(/(?:^|[，,。；\s])号([\u4e00-\u9fff]{1,4})(?=[，,。；\s]|$)/u)
  const zi = ziMatch && !/^[辈派样迹母典待不失无]/.test(ziMatch[1]) ? '字' + ziMatch[1] : ''
  const hao = haoMatch && !/^[码令召]/.test(haoMatch[1]) ? '号' + haoMatch[1] : ''
  const alias = [zi, hao].filter(Boolean).join(' · ')

  const moveMatch =
    rawBio.match(/迁居(?:至现|至)?\s*([^，,。；\s]{2,24})/u) ||
    rawBio.match(/在\s*([^，,。；\s]{2,16})\s*安家定居/u)
  let birthplace = moveMatch ? moveMatch[1].replace(/[。，,；]+$/, '').trim() : ''
  if (/^(?:异地|他乡|外地|不详|未详|失考)/.test(birthplace)) birthplace = ''

  if (alias || birthplace) {
    const curStory = next.story || { alias: '', birthplace: '', portrait: '', events: [] }
    const nextAlias = curStory.alias || alias
    const nextBirthplace = curStory.birthplace || birthplace
    if (nextAlias !== curStory.alias || nextBirthplace !== curStory.birthplace) {
      next = {
        ...next,
        story: {
          ...curStory,
          alias: nextAlias,
          birthplace: nextBirthplace,
        },
      }
    }
  }

  // 3. 智能推断近现代在世标记（无任何身故/墓葬词，且明确出生年在近 95 年内）
  if (next.living === undefined) {
    const hasDeathCue =
      Boolean(next.vital?.deathDate || next.vital?.burial) ||
      /(?:殁|卒|故|逝|享寿|享年|早夭|葬于|合葬|安葬|归葬|自焚|牺牲|殉)/.test(compact)
    if (!hasDeathCue) {
      const ym = (next.vital?.birthDate || birthDate).match(/^([12]\d{3})/)
      const yr = ym ? Number(ym[1]) : 0
      if (yr >= currentYear - 95 && yr <= currentYear) {
        next = { ...next, living: true }
      }
    }
  }

  return next
}

// Match each heading to its own vertical column. Use the printed folio, not
// the file page, for "上" references. Body text may continue on a new page.
export function parseBook(pages) {
  let rows = [],
    person,
    current,
    generation = 0,
    surname = '',
    changes = []
  for (const [i, page] of pages.entries()) {
    const items = page.items
      .map(([s, x, y, f]) => [clean(s), x, Math.round(y), Math.round(f)])
      .filter(([s]) => s)
    const title = items.find(([s, x, y, f]) => y === 85 && f === 18 && /氏宗谱$/.test(s))
    if (
      !title ||
      !items.some(([s, x, y, f]) => y === 206 && f === 14 && /派下[一二三四五六七八九十]+世$/.test(s))
    )
      continue
    surname = title[0].split('氏')[0]
    const folio = int(items.find(([s, x, y, f]) => x === title[1] && y > 680 && f === 14)?.[0] || '')
    const heads = []
    for (const [s, x, y, f] of items) {
      if (f === 8 && y === 119 && /^上\d+/.test(s)) heads.push({ x, page: Number(s.slice(1)), text: [] })
      if ((f === 12 || f === 10) && y < 110 && heads.length) heads.at(-1).text.push(s)
    }
    for (const [s, x, y, f] of items) {
      if (f === 16 && /世$/.test(s)) {
        generation = int(s)
        changes.push([i + 1, generation])
        continue
      }
      if (f === 22 && y === 135) {
        const head = heads.find((h) => Math.abs(x - h.x - 9) < 6)
        const rank = head?.text.at(-1) || '',
          father = head?.text.slice(0, -1).join('') || ''
        person = {
          id: 'p' + (rows.length + 1),
          name: /^名讳|^王氏$|^[长次三四五六七八九]?女$/.test(s) ? s : surname + s,
          raw: s,
          gen: generation,
          sex: rank.endsWith('女') ? '女' : '男',
          rank,
          father,
          ref: head?.page,
          folio,
          page: i + 1,
          parent: '',
          partners: [],
          bio: '',
          review: '',
        }
        rows.push(person)
        current = person
      } else if (f === 22 && y === 183 && person) {
        current = { name: s, kind: '配', bio: '', page: i + 1 }
        person.partners.push(current)
      } else if (f === 22 && y === 159 && current && current !== person) current.kind = s
      else if (f === 14 && x !== title[1] && s && current) {
        if (y === 175 && /^配[继原]$/.test(s) && current !== person) current.kind = s[1] + '配'
        else current.bio += (current.bio ? ' ' : '') + s
      }
    }
  }
  for (const r of rows) {
    if (!r.ref) continue
    let options = rows.filter((p) => p.gen === r.gen - 1 && p.raw === r.father && p.folio === r.ref)
    if (r.rank === '嗣孙') {
      r.review = '嗣孙跨代，回指谱页 ' + r.ref + '，请对照正文核实'
      continue
    }
    if (options.length > 1) {
      const exact = options.filter((p) => [p, ...p.partners].some((a) => a.bio.split(' ').includes(r.raw)))
      if (exact.length === 1) {
        options = exact
        r.review = '同页同名，已按子女记载匹配，请复核'
      }
    }
    if (options.length === 1) r.parent = options[0].id
    else
      r.review = '父名 ' + r.father + ' · 谱页 ' + r.ref + '，' + (options.length ? '同页同名' : '回指未匹配')
  }
  rows = rows.map(enrichRowFromBio)
  const extras = extractBookExtras(pages, rows)
  return { title: surname + '氏宗谱', rows, changes, ...extras }
}

const STAMP_NOISE = /^(校对专用稿|草稿|样本|百家有谱|·)$/
const isStamp = (s) => !s || STAMP_NOISE.test(s) || /^[·•・]+$/.test(s)

function pageTitle(items) {
  return items.find(([s, x, y, f]) => y === 85 && f === 18 && /氏宗谱$/.test(s))
}

function pageSection(items, title) {
  if (title) {
    const label = items
      .filter(
        ([s, x, y, f]) =>
          f < 40 && s !== PUNCT_TOKEN && Math.abs(x - title[1]) <= 4 && y > 120 && y < 600 && !isStamp(s),
      )
      .sort((a, b) => a[2] - b[2])
      .map((a) => a[0].replaceAll(PUNCT_TOKEN, ''))
      .join('')
      .trim()
    if (label && !isStamp(label)) return label
  }
  const heading = items
    .filter(([s, x, y, f]) => f >= 16 && f < 40 && s !== PUNCT_TOKEN && !isStamp(s))
    .slice(0, 6)
    .map((a) => a[0].replaceAll(PUNCT_TOKEN, ''))
    .join(' ')
    .replace(/校对专用稿/g, '')
    .trim()
  return isStamp(heading) ? '' : heading
}

function restorePunctuation(rawPara, isHeading) {
  if (!rawPara.includes(PUNCT_TOKEN)) return rawPara.trim()
  const parts = rawPara.split(PUNCT_TOKEN)
  let out = ''
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i]
    out += seg
    if (i === parts.length - 1) break
    const nextSeg = parts[i + 1] || ''
    const isEnd = !nextSeg.trim()
    if (isEnd || /[也矣焉哉]$/.test(seg)) {
      out += '。'
    } else if (
      seg.length >= 2 &&
      seg.length <= 3 &&
      nextSeg.length >= 2 &&
      nextSeg.length <= 3 &&
      !/[之于在自为与及或而乃则]$/.test(seg)
    ) {
      out += '、'
    } else {
      out += '，'
    }
  }
  out = out
    .replace(/^[，、。；]+/, '')
    .replace(/[，、]{2,}/g, '，')
    .replace(/[，、]。/g, '。')
    .replace(/。{2,}/g, '。')
    .trim()
  if (isHeading) return out.replace(/[，、。]+$/, '')
  return out
}

function verticalText(items, titleX) {
  const body = items.filter(
    ([s, x, , f]) =>
      f < 40 && !isStamp(s) && s !== '校对专用稿' && (titleX == null || Math.abs(x - titleX) > 4),
  )
  if (!body.length) return ''
  const mainBody = body.filter(([, , y, f]) => !(y > 680 && f <= 14 && body.length > 10))
  const list = mainBody.length ? mainBody : body
  const cols = []
  for (const it of list) {
    let col = cols.find((c) => Math.abs(c.x - it[1]) < 8)
    if (!col) {
      col = { x: it[1], items: [] }
      cols.push(col)
    }
    col.items.push(it)
  }
  cols.sort((a, b) => b.x - a.x)
  const colEntries = cols
    .map((c) => {
      const sorted = c.items.sort((a, b) => a[2] - b[2])
      const text = sorted
        .map((a) => a[0])
        .join('')
        .replace(/校对专用稿/g, '')
        .trim()
      const plain = text.replaceAll(PUNCT_TOKEN, '')
      const topY = sorted[0]?.[2] ?? 0
      const maxF = Math.max(...sorted.map((a) => a[3]))
      return { text, plain, topY, maxF }
    })
    .filter((c) => c.plain && !isStamp(c.plain))
  if (!colEntries.length) return ''

  const sortedTops = colEntries.map((c) => c.topY).sort((a, b) => a - b)
  const baseTopY = sortedTops[Math.floor(sortedTops.length * 0.25)] ?? sortedTops[0]
  const paragraphs = []
  let current = ''
  for (const col of colEntries) {
    const isHeading = col.maxF >= 16 && col.plain.length <= 24
    const isNewPara =
      col.topY - baseTopY >= 24 ||
      /^(?:[一二三四五六七八九十]+(?:[、.．]|首修|第[一二三四五六七八九十]+次|本届|重修|续修|联修|合修|义烈|儒行|乡德|家规|家训)|\d+\.)/.test(
        col.plain,
      )
    if (isHeading) {
      if (current) {
        paragraphs.push(restorePunctuation(current, false))
        current = ''
      }
      paragraphs.push(restorePunctuation(col.text, true))
    } else if (isNewPara && current) {
      paragraphs.push(restorePunctuation(current, false))
      current = col.text
    } else {
      current += col.text
    }
  }
  if (current) paragraphs.push(restorePunctuation(current, false))
  return paragraphs.filter(Boolean).join('\n')
}

function truncateText(str, max) {
  const s = String(str || '').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

function parseCnCount(str) {
  if (!str) return 0
  if (/^\d+$/.test(str)) return Number(str)
  return int(str) || 0
}

function extractPoemFromText(texts) {
  const found = []
  const patterns = [
    /(?:定|续立|续增|新增|补立)([一二三四五六七八九十百〇零0-9]+)字[辈派]?[：:为，,]?([\u4e00-\u9fff]{4,100})/g,
    /(?:原有|原定)([一二三四五六七八九十百〇零0-9]+)字[辈派]?[：:为，,]([\u4e00-\u9fff]{4,100})/g,
  ]
  for (const txt of texts) {
    const flat = txt.replace(/[\s，、。：:“”"'（）()]/g, '')
    for (const pat of patterns) {
      pat.lastIndex = 0
      let m
      while ((m = pat.exec(flat))) {
        const before = flat.slice(Math.max(0, m.index - 18), m.index)
        const after = flat.slice(m.index, m.index + 120)
        if (/(?:废止|停用|作废)/.test(before) || /^(?:[^。]{0,30}已于[^。]{0,12}废止)/.test(after)) continue
        const expected = parseCnCount(m[1])
        let raw = m[2].split(/(?:今兹|后王村|原有|自兹|一脉|昭穆|皆|此为|以垂|至今|其后|四第四|五第五|六第六|七第七)/)[0]
        if (expected >= 4 && expected <= 80 && raw.length >= expected) {
          raw = raw.slice(0, expected)
        }
        if (raw.length >= 4 && !found.some((f) => f.includes(raw) || raw.includes(f))) {
          found.push(raw)
        }
      }
    }
  }
  // 若全文明确写“废止XXXX年所续N字辈”，剔除对应长度的旧续字辈
  const fullFlat = texts.join('').replace(/[\s，、。：:“”"'（）()]/g, '')
  const abolished = fullFlat.match(/废止[一二三四五六七八九〇零0-9]{4}年(?:所续|旧续)?([一二三四五六七八九十百0-9]+)字[辈派]?/)
  const abolishedLen = abolished ? parseCnCount(abolished[1]) : 0
  const filtered = abolishedLen ? found.filter((s) => s.length !== abolishedLen) : found
  return truncateText((filtered.length ? filtered : found).join('　'), 200)
}

function cleanTimelineTitle(raw) {
  let t = raw.replace(/^[一二三四五六七八九十]+[、.．，,\s]*/, '').trim()
  t = t
    .replace(/(?:公元)?[一二三四五六七八九〇零○0-9]{4}年(?:[一二三四五六七八九十0-9]+月)?/g, '')
    .replace(/民国[一二三四五六七八九十0-9]+年?/g, '')
    .replace(/^(?:正月|冬月|腊月|[一二三四五六七八九十0-9]+月)$/, '')
    .replace(/[，,。()（）]+$/g, '')
    .trim()
  const m = t.match(
    /^(首修|第[一二三四五六七八九十]+次(?:修订|联修|重修|续修|合修|[三两]地合修|本届重修)|重修|续修|联修|合修)(.+)$/,
  )
  if (m && m[2]) {
    const rest = m[2].replace(/^[：:，,\s]+|(?:正月|冬月|腊月)$/g, '').trim()
    t = rest && rest.length <= 16 ? `${m[1]}（${rest}）` : m[1]
  }
  return t || raw
}

function condenseTimelineNote(body, fallback) {
  if (!body) return fallback
  const cutRoster = body
    .replace(/(?:参与人员|编委名单|宗谱修纂理事会|理事长)[：:，,]?[\s\S]*?(?=主要成果|$)/g, '')
    .replace(/主要成果[：:，,]?/g, '主要成果：')
    .replace(/\n+/g, '')
    .trim()
  return truncateText(cutRoster || fallback, 160)
}

function extractTimelinePages(pagesWithText) {
  const items = []
  const sectionRe =
    /^(?:[一二三四五六七八九十]+[、.．，,]?(?:首修|第[一二三四五六七八九十]+次(?:修订|联修|重修|续修|合修|[三两]地合修|本届)|重修|续修|联修|合修))/
  const allBlocks = []
  for (const { page, text } of pagesWithText) {
    for (const para of text.split(/\n+/)) {
      const t = para.trim()
      if (!t || t.length < 4) continue
      const plain = t.replace(/[，、。]/g, '')
      if (sectionRe.test(plain)) {
        allBlocks.push({ page, rawTitle: t, plainTitle: plain, body: '' })
      } else if (allBlocks.length) {
        allBlocks.at(-1).body += (allBlocks.at(-1).body ? '\n' : '') + t
      }
    }
  }
  for (const blk of allBlocks.slice(0, 20)) {
    const pickYear = (str) => {
      const ar = str.match(/([12]\d{3})年/)
      if (ar) return ar[1] + '年'
      const cnY = str.match(/([一二三四五六七八九〇零○]{4})年/)
      if (cnY) return normYear4(cnY[1]) + '年'
      const era = str.match(
        /(明初|清初|乾隆[一二三四五六七八九十]+年|光绪[一二三四五六七八九十]+年|民国[一二三四五六七八九十]+年|宣统[一二三四五六七八九十]+年)/,
      )
      return era ? era[1] : ''
    }
    const date = pickYear(blk.rawTitle) || pickYear(blk.body.slice(0, 40)) || '纪年待考'
    const title = cleanTimelineTitle(blk.plainTitle)
    const note = condenseTimelineNote(blk.body, title)
    items.push({
      date: truncateText(date, 30),
      title: truncateText(title, 120),
      note: truncateText(note, 500),
      page: blk.page,
    })
  }
  return items
}

function formatRulesText(rawRules) {
  if (!rawRules) return ''
  return rawRules
    .replace(/^([一二三四五六七八九十]+)(家规|家训|族规)/gm, '$1、$2')
    .replace(/([^\n])(\d+\.)/g, '$1\n$2')
    .replace(/(\d+\.)\s*([\u4e00-\u9fff]{2,4})[，,：:]/g, '$1 $2：')
    .replace(/(\d+\.)(?=[\u4e00-\u9fff])/g, '$1 ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractSubtitleAndMotto(prefacePages, originPages, rulePages) {
  let subtitle = ''
  const firstPreface = prefacePages[0]?.text || ''
  const headLine = firstPreface.split('\n')[0] || ''
  const villageMatch =
    headLine.match(/^([\u4e00-\u9fff]{2,8}(?:村|庄|堂|镇))[\u4e00-\u9fff]{1,4}氏宗谱/) ||
    (originPages[0]?.text || '').match(/是为([\u4e00-\u9fff]{2,8}(?:村|庄))/)
  const hallMatch = (originPages[0]?.text + '\n' + firstPreface).match(/“([\u4e00-\u9fff]{2,5}堂)”/)
  const editionMatch = firstPreface.match(/今兹([一二三四五六七八九十]+修)/)
  const parts = [
    villageMatch?.[1] || hallMatch?.[1] || '',
    editionMatch ? editionMatch[1] + '宗谱' : /重修/.test(headLine) ? '重修宗谱' : '',
  ].filter(Boolean)
  subtitle = truncateText(parts.join(' · '), 60)

  let motto = ''
  const ruleText = rulePages.map((p) => p.text).join('\n')
  const mottoMatch =
    ruleText.match(/((?:敬祖尽孝|敦亲睦族|耕读传家|崇文重教)[，,、][\u4e00-\u9fff，,、]{7,24}?)(?=[。；\n]|$)/) ||
    firstPreface.match(/((?:敦孝悌|崇礼让|守忠义)[\u4e00-\u9fff，,、]{7,24}?)(?=[。；\n]|$)/)
  if (mottoMatch) {
    motto = mottoMatch[1].replace(/[，,、。]+$/, '').trim()
  }
  return { subtitle, motto }
}

function mergePageTexts(pagesList) {
  let out = ''
  for (const { text } of pagesList) {
    const t = text.trim()
    if (!t) continue
    if (!out) out = t
    else if (/[。！？：；]$/.test(out)) out += '\n' + t
    else out += t
  }
  return out
}

// 不用外部 AI：从卷首分句与实录数据自动提炼三段式精简简介（源流迁徙 + 修谱沿革 + 实录与字辈）
function synthesizeSummary({ prefacePages, originPages, timeline, rows, poem, firstGen, rules, articlesCount }) {
  const rawAll = [mergePageTexts(originPages), mergePageTexts(prefacePages)].filter(Boolean).join('\n')
  if (!rawAll.trim() && !rows.length) return ''
  // 若原文很短（如小测试样例 <= 140 字），直接返回清洗后的短序言
  if (rawAll.length > 0 && rawAll.length <= 140 && !originPages.length && timeline.length <= 1) {
    return rawAll.trim()
  }

  const sentences = rawAll
    .split(/(?<=[。！？])\s*|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10 && s.length <= 140)

  const skipBoilerplate =
    /盖闻|天地之大德|人伦维系|参与人员|诸公纂录|编委|理事|谨序|毋忝所生|读谱而知本|校对专用稿|草稿|传至[一二三四五六七八九十]+世.*尚待续考|年代绵远/
  const branchOriginFact =
    /吾支|吾族|先祖.*自|奉诏|东迁|南迁|北迁|初居|卜居|定居|开基|立村|分迁|事变|兵燹|古谱.*毁|旧谱.*毁|湮没/

  const para1Picked = []
  let para1Len = 0
  for (const s of sentences) {
    if (skipBoilerplate.test(s)) continue
    if (branchOriginFact.test(s) && !para1Picked.some((x) => x.slice(0, 10) === s.slice(0, 10))) {
      if (para1Len + s.length > 195) continue
      para1Picked.push(/[。！？]$/.test(s) ? s : s + '。')
      para1Len += s.length
      if (para1Picked.length >= 3) break
    }
  }

  // 第二段：修谱脉络
  let para2 = ''
  if (timeline.length >= 2) {
    const dated = timeline.filter((t) => /\d{4}年/.test(t.date))
    const first = dated[0] || timeline[0]
    const others = [...new Set(dated.slice(1).map((t) => t.date))].filter((d) => d !== first.date)
    const principle = /宁缺毋妄/.test(rawAll) ? '，恪守“宁缺毋妄”准则梳理世系与史料' : ''
    para2 =
      `现存谱系以${first.date}${first.title.replace(/（.*）/, '')}为蓝本` +
      (others.length ? `，历经${others.join('、')}等多次续修联修` : '') +
      `${principle}。`
  } else {
    const revSent = sentences.find((s) => !skipBoilerplate.test(s) && /修谱|重修|合修|续修|蓝本/.test(s))
    if (revSent) para2 = revSent.endsWith('。') ? revSent : revSent + '。'
  }

  // 第三段：本谱实录世代、人数与现传辈分
  let para3 = ''
  if (rows.length) {
    const gens = [...new Set(rows.map((r) => r.gen))].sort((a, b) => a - b)
    const partnersCount = rows.reduce((n, r) => n + (r.partners?.length || 0), 0)
    const chars = poemChars(poem)
    let poemDesc = ''
    if (chars.length && firstGen) {
      let latestGen = null
      for (const g of gens) {
        if (g >= firstGen && g < firstGen + chars.length) latestGen = g
      }
      const startChar = chars[0]
      const latestChar = latestGen != null ? chars[latestGen - firstGen] : ''
      poemDesc =
        `现行正统字辈共${chars.length}字，自第${firstGen}世“${startChar}”字起` +
        (latestChar ? `，目前已录至第${latestGen}世“${latestChar}”字辈` : '') +
        '。'
    } else if (chars.length) {
      poemDesc = `收录字辈共${chars.length}字。`
    }
    const extrasDesc = [rules && '家规家训', articlesCount > 0 && `${articlesCount}篇人物传记`]
      .filter(Boolean)
      .join('与')
    para3 =
      `本谱现录第${gens[0]}世至第${gens.at(-1)}世共${rows.length.toLocaleString()}条世系记录` +
      (partnersCount ? `、${partnersCount.toLocaleString()}条配偶记载` : '') +
      '。' +
      poemDesc +
      (extrasDesc ? `卷末兼录${extrasDesc}。` : '')
  }

  const combined = [para1Picked.join(''), para2, para3].filter(Boolean).join('\n\n')
  return truncateText(combined || rawAll, 2800)
}

// 内置常见谱牒迁徙地名县市示意坐标，未命中者保留 null 坐标同样合法入库
const KNOWN_COORDS = [
  ['洪洞', '山西临汾洪洞县', 36.26, 111.67],
  ['枣强', '河北衡水枣强县', 37.51, 115.72],
  ['后王村', '山东聊城阳谷县寿张镇', 36.02, 115.89],
  ['寿张', '山东聊城阳谷县寿张镇', 36.01, 115.85],
  ['阳谷', '山东聊城阳谷县', 36.11, 115.79],
  ['伟庄', '山东菏泽郓城县', 35.6, 115.94],
  ['郓城', '山东菏泽郓城县', 35.6, 115.94],
  ['小王庄', '江苏徐州新沂市棋盘镇', 34.37, 118.35],
  ['新沂', '江苏徐州新沂市', 34.37, 118.35],
  ['太原', '山西太原市', 37.87, 112.55],
  ['琅琊', '山东临沂市', 35.06, 118.35],
  ['麻城', '湖北黄冈麻城市', 31.17, 115.01],
  ['瓦屑坝', '江西九江鄱阳湖畔', 29.0, 116.68],
  ['珠玑巷', '广东韶关南雄市', 25.19, 114.35],
  ['固始', '河南信阳固始县', 32.17, 115.65],
  ['徽州', '安徽黄山市歙县', 29.87, 118.43],
]

function extractMigrationPlaces(sourcePages) {
  const places = []
  const routes = []
  const byName = new Map()

  const addPlace = (rawName, date, note, page, extended = false) => {
    const cleaned = rawName
      .replace(/^(?:吾族先祖|先祖|自|于|至|现|初居|卜居|定居|分迁|迁居)/g, '')
      .replace(/(?:奉诏|城东十二里|清初|明末|复迁|卜居|等地|等|宗亲|两地|三地).*$/g, '')
      .trim()
    if (cleaned.length < 2 || cleaned.length > 14) return null
    const hit = KNOWN_COORDS.find(([k]) => cleaned.includes(k))
    const key = hit ? hit[0] : cleaned
    if (byName.has(key)) {
      const existing = byName.get(key)
      if (page && !existing.pages.includes(page) && existing.pages.length < 10) existing.pages.push(page)
      return existing.id
    }
    const id = 'pl-' + (places.length + 1)
    const entry = {
      id,
      name: hit ? (cleaned.length <= 8 ? cleaned : hit[0]) : cleaned,
      region: hit ? hit[1] : '',
      former: cleaned,
      lat: hit ? hit[2] : null,
      lon: hit ? hit[3] : null,
      evidence: '谱载',
      date: date || '',
      note: truncateText(note, 300),
      pages: page ? [page] : [],
      people: [],
      ...(extended ? { extended: true } : {}),
    }
    places.push(entry)
    byName.set(key, entry)
    return id
  }

  const addRoute = (from, to, kind) => {
    if (!from || !to || from === to) return
    const ends = kind === 'collaboration' ? [from, to].sort() : [from, to]
    const dup = routes.some(
      (r) =>
        r.kind === kind &&
        (kind === 'collaboration'
          ? [r.from, r.to].sort().join(':') === ends.join(':')
          : r.from === from && r.to === to),
    )
    if (!dup) routes.push({ from, to, kind })
  }

  let originId = null
  let transitId = null
  let settleId = null

  for (const { page, text } of sourcePages) {
    const flat = text.replace(/\n+/g, '')
    const mFrom = flat.match(/(明初|清初|宋末|元末)?[^，。]{0,8}自([\u4e00-\u9fff]{2,8}?)(?:奉诏)?(?:东迁|南迁|北迁|西迁|迁出)/)
    if (mFrom) {
      originId = addPlace(mFrom[2], mFrom[1] || '明初', '谱载先祖迁出祖地。', page) || originId
    }
    const mMid = flat.match(/初居([\u4e00-\u9fff]{2,6}?)(?=[，,。]|清初|明末|复迁|卜居|定居)/)
    if (mMid) {
      transitId = addPlace(mMid[1], mFrom?.[1] || '明初', '谱载迁徙途中初居之地。', page) || transitId
    }
    const mSettle =
      flat.match(/(清初|明末|明初)?(?:复迁|卜居|定居)[^，。]{0,12}?是为([\u4e00-\u9fff]{2,8}(?:村|庄))/) ||
      flat.match(/(清初|明末|明初)?(?:卜居|定居)([\u4e00-\u9fff]{2,12}?)(?:[，,。]|耕读|辟土|开基)/)
    if (mSettle) {
      settleId = addPlace(mSettle[2], mSettle[1] || '清初', '谱载本支定居开基之地。', page) || settleId
    }
    const branchRe = /分迁([\u4e00-\u9fff]{2,8}?)(?:支脉|一支|等地|[，,。])/g
    let bm
    while ((bm = branchRe.exec(flat))) {
      const bid = addPlace(bm[1], '', '谱载分迁支脉所在地。', page)
      if (bid && (settleId || originId)) addRoute(settleId || originId, bid, 'branch')
    }
    const collabMatch = flat.match(/([一二三四五六七八九〇零0-9]{4}年)[^。]{0,24}?([\u4e00-\u9fff]{2,6}(?:村|庄))、([\u4e00-\u9fff]{2,8}(?:村|庄))[、与及]([\u4e00-\u9fff]{2,12}(?:村|庄))三地(?:宗亲)?合修/)
    if (collabMatch) {
      const yr = normYear4(collabMatch[1])
      const c3 = addPlace(collabMatch[4], yr, '谱载三地合修同源支派。', page)
      if (c3 && settleId) addRoute(settleId, c3, 'collaboration')
    }
  }

  if (originId && transitId) addRoute(originId, transitId, 'settle')
  if (transitId && settleId) addRoute(transitId, settleId, 'settle')
  else if (originId && settleId) addRoute(originId, settleId, 'settle')

  return { places, routes }
}

function extractArticlesFromPages(bioPages) {
  const articles = []
  const isBioHeading = (line) => {
    const plain = line.replace(/[，、。]/g, '').trim()
    return /^[^\n]{1,18}传$/.test(plain) && !/^[一二三四五六七八九十]+[、.]/.test(plain)
  }
  let cur = null
  for (const { page, text } of bioPages) {
    for (const rawLine of text.split(/\n+/)) {
      const line = rawLine.trim()
      if (!line) continue
      const plain = line.replace(/[，、。]/g, '')
      if (isBioHeading(line) || (plain.includes('公传') && plain.length <= 14)) {
        if (cur && cur.note.length >= 20) articles.push(cur)
        cur = {
          id: 'bio-' + (articles.length + 1),
          title: truncateText(plain, 120),
          person: '',
          date: '',
          note: '',
          pages: [page],
        }
      } else if (/^[一二三四五六七八九十]+[^\n]{1,6}类[。]?$/.test(line)) {
        // 跳过类别标题
      } else if (cur) {
        cur.note += (cur.note ? '\n' : '') + line
        if (!cur.pages.includes(page) && cur.pages.length < 30) cur.pages.push(page)
      }
    }
  }
  if (cur && cur.note.length >= 20) articles.push(cur)
  return articles.map((a) => ({ ...a, note: truncateText(a.note, 9900) }))
}

// 从已解析的 PDF 页面对象数组中自动精简提炼卷首简介、目录、字辈、沿革、家规、迁徙地志与先贤传
export function extractBookExtras(pages, rows = []) {
  const chapters = []
  const prefacePages = []
  const originPages = []
  const rulePages = []
  const timelinePages = []
  const poemSourcePages = []
  const bioPages = []
  let lastSec = ''

  for (const [idx, page] of pages.entries()) {
    const pageNum = idx + 1
    const items = page.items
      .map(([s, x, y, f]) => [cleanKeepPunct(s), x, Math.round(y), Math.round(f)])
      .filter(([s]) => s)
    const plainItems = items.map(([s, x, y, f]) => [s.replaceAll(PUNCT_TOKEN, ''), x, y, f]).filter(([s]) => s)
    const title = pageTitle(plainItems)
    const sec = pageSection(items, title)
    if (sec && sec !== lastSec && chapters.length < 500) {
      chapters.push({ page: pageNum, title: truncateText(sec, 120) })
      lastSec = sec
    }
    const label = sec || lastSec
    if (!label) continue
    const shouldRead = /谱序|总序|序言|简介|源流|家规|家训|家风|族规|沿革|修谱|凡例|字辈|字派|人物传|先贤|列传/.test(
      label,
    )
    if (!shouldRead) continue
    const text = verticalText(items, title?.[1])
    if (!text) continue
    if (/谱序|总序|序言|简介/.test(label)) prefacePages.push({ page: pageNum, text })
    if (/源流/.test(label) && !/沿革/.test(label)) originPages.push({ page: pageNum, text })
    if (/家规|家训|家风|族规/.test(label)) rulePages.push({ page: pageNum, text })
    if (/沿革|修谱/.test(label) && !/凡例|后记/.test(label)) timelinePages.push({ page: pageNum, text })
    if (/谱序|总序|序言|凡例|沿革|字辈|字派/.test(label)) poemSourcePages.push(text)
    if (/人物传|先贤|列传/.test(label)) bioPages.push({ page: pageNum, text })
  }

  const rules = truncateText(
    formatRulesText(rulePages.map((p) => p.text).join('\n\n')),
    1700,
  )
  const rulesPage = rulePages[0]?.page || null
  const poem = extractPoemFromText(poemSourcePages)
  const firstGen = poem ? inferFirstGen(poem, rows) : null
  const timeline = extractTimelinePages(timelinePages)
  const articles = extractArticlesFromPages(bioPages)
  const { places, routes } = extractMigrationPlaces([...originPages, ...prefacePages, ...timelinePages])
  const { subtitle, motto } = extractSubtitleAndMotto(prefacePages, originPages, rulePages)

  const summary = synthesizeSummary({
    prefacePages,
    originPages,
    timeline,
    rows,
    poem,
    firstGen,
    rules,
    articlesCount: articles.length,
  })

  // 自动归集规模最大的前 6 个独立支系作为房支快捷入口
  const sizeMap = new Map()
  const childMap = new Map()
  const roots = []
  for (const r of rows) {
    if (!r.parent) roots.push(r)
    else {
      if (!childMap.has(r.parent)) childMap.set(r.parent, [])
      childMap.get(r.parent).push(r)
    }
  }
  const calcSize = (id) => {
    if (sizeMap.has(id)) return sizeMap.get(id)
    const n = 1 + (childMap.get(id) || []).reduce((s, c) => s + calcSize(c.id), 0)
    sizeMap.set(id, n)
    return n
  }
  roots.forEach((r) => calcSize(r.id))
  roots.sort((a, b) => (sizeMap.get(b.id) || 0) - (sizeMap.get(a.id) || 0))
  const branchIds = roots.slice(0, 6).map((r) => r.id)

  const hasIntroContent =
    Boolean(summary || rules || poem || timeline.length) || chapters.length >= 2
  const intro = hasIntroContent
    ? {
        subtitle,
        motto,
        summary,
        poem,
        firstGen,
        generationNote: poem
          ? firstGen
            ? `已按谱中族人姓名自动对齐自第${firstGen}世起，点击下方辈字可直查该世名录。`
            : '自原谱自动提取字辈，可在编辑简介中设定首字对应世代。'
          : '',
        timeline,
        chapters,
        branchIds,
        branchNote: branchIds.length ? '按世系自动归集的主要支系，可在编辑简介中按原谱房支调整。' : '',
        rules,
        rulesPage,
      }
    : undefined

  const hasAtlas = places.length > 0 || articles.length > 0
  const atlas = hasAtlas ? { places, routes, articles, events: [] } : undefined

  return {
    ...(intro ? { intro } : {}),
    ...(atlas ? { atlas } : {}),
  }
}

// 组装可供任意大模型二次润色的卷首原文与结构化 JSON 提示词（保留作为可选高级辅助）
export function buildAiPromptFromPages(pages, rows = [], title = '本谱') {
  const sections = []
  let lastSec = ''
  for (const [idx, page] of pages.entries()) {
    const pageNum = idx + 1
    const items = page.items
      .map(([s, x, y, f]) => [cleanKeepPunct(s), x, Math.round(y), Math.round(f)])
      .filter(([s]) => s)
    const plainItems = items.map(([s, x, y, f]) => [s.replaceAll(PUNCT_TOKEN, ''), x, y, f]).filter(([s]) => s)
    const t = pageTitle(plainItems)
    const sec = pageSection(items, t)
    if (sec && sec !== lastSec) lastSec = sec
    const label = sec || lastSec
    if (!label || !/谱序|总序|序言|简介|源流|家规|家训|家风|族规|沿革|修谱|凡例|字辈|字派|后记|跋/.test(label))
      continue
    const text = verticalText(items, t?.[1])
    if (text) sections.push(`【第${pageNum}页 · ${label}】\n${text}`)
  }

  const surnameCounts = new Map()
  for (const r of rows) {
    const c = r?.name ? Array.from(r.name.trim())[0] : ''
    if (c && !/^[名不未长次三四五六七八九十之]/.test(c)) {
      surnameCounts.set(c, (surnameCounts.get(c) || 0) + 1)
    }
  }
  const surname = [...surnameCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const genStats = new Map()
  for (const r of rows) {
    if (!genStats.has(r.gen)) genStats.set(r.gen, new Map())
    const rest = surname && r.name.startsWith(surname) ? r.name.slice(surname.length) : ''
    if (rest.length >= 2 && !/^(名讳|不详|未详|长|次|三|四|五|六|七|八|九|之)/.test(rest)) {
      const m = genStats.get(r.gen)
      const ch = Array.from(rest)[0]
      m.set(ch, (m.get(ch) || 0) + 1)
    }
  }
  const genSummary = [...genStats.entries()]
    .sort(([a], [b]) => a - b)
    .map(([g, m]) => {
      const top = [...m.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([c, n]) => `${c}(${n})`)
        .join(' ')
      return `第${g}世: ${top || '无明显辈字'}`
    })
    .join('\n')

  const excerpt = truncateText(sections.join('\n\n'), 18000)
  return `请根据以下《${title}》原谱卷首原文与各世辈字统计，提炼出结构化 JSON（仅输出合法 JSON）：
{
  "subtitle": "地区 · 村落/堂号 · 修谱版次（30字内）",
  "motto": "精炼题辞（16-32字）",
  "summary": "分三段概括源流迁徙、历次修谱脉络、现录世代人数与字辈（300-450字，用\\n\\n分段）",
  "poem": "仅保留现行正统字辈汉字，剔除已废止旧字辈",
  "firstGen": 13,
  "generationNote": "简述字辈沿革与废立说明（100字内）",
  "rules": "排版清晰的家规家训（保留换行）",
  "rulesPage": 1,
  "timeline": [
    { "date": "1952年", "title": "精炼标题", "note": "50-100字摘要", "page": 5 }
  ]
}

=== 各世高频辈字统计（共 ${rows.length} 条记录） ===
${genSummary}

=== 原谱卷首节选 ===
${excerpt}`
}
