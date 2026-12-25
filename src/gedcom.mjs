const sexToGedcom = (sex) => (sex === '男' ? 'M' : sex === '女' ? 'F' : 'U')
const gedcomToSex = (sex) => (sex === 'M' ? '男' : sex === 'F' ? '女' : '未详')

function pushText(lines, level, tag, value) {
  if (value === undefined || value === null || value === '') return
  const parts = String(value).replace(/\r\n?/g, '\n').split('\n')
  const escapeAt = (s) => (s.startsWith('@') ? '@' + s : s)
  lines.push(`${level} ${tag} ${escapeAt(parts[0])}`)
  for (let i = 1; i < parts.length; i++) {
    lines.push(`${level + 1} CONT ${escapeAt(parts[i])}`)
  }
}

// 导出符合 GEDCOM 7.0 规范的 UTF-8 文本；未关联独立档案的配偶附记生成辅助 INDI 避免丢失
export function exportGedcom(book) {
  const lines = [
    '0 HEAD',
    '1 GEDC',
    '2 VERS 7.0',
    '1 SOUR JIAPU',
    '2 NAME 在线族谱',
  ]
  pushText(lines, 1, 'NOTE', book.title)

  const rowIds = new Map()
  book.rows.forEach((r, i) => rowIds.set(r.id, `@I${i + 1}@`))
  let nextIndi = book.rows.length + 1

  const auxIndis = []
  const fams = []
  const famcMap = new Map()
  const famsMap = new Map()
  const addFams = (id, famId) => {
    if (!famsMap.has(id)) famsMap.set(id, new Set())
    famsMap.get(id).add(famId)
  }

  // 合并父母与配偶关系到家庭单元（FAM）
  const famByParents = new Map()
  const spousePairs = new Set()
  const verifiedRelations = (book.relations || []).filter((r) => !r.pending)
  const pairKey = (a, b) => JSON.stringify([a, b].sort())

  for (const r of verifiedRelations) {
    if (r.type === 'spouse') spousePairs.add(pairKey(r.from, r.to))
  }

  const getOrCreateFam = (husbId, wifeId) => {
    const key = JSON.stringify([husbId || '', wifeId || ''])
    if (famByParents.has(key)) return famByParents.get(key)
    const fam = { id: `@F${fams.length + 1}@`, husb: husbId || '', wife: wifeId || '', children: [] }
    fams.push(fam)
    famByParents.set(key, fam)
    if (husbId) addFams(husbId, fam.id)
    if (wifeId) addFams(wifeId, fam.id)
    return fam
  }

  const childParents = new Map()
  const rowMap = new Map(book.rows.map((r) => [r.id, r]))

  for (const r of verifiedRelations) {
    if (r.type === 'father' || r.type === 'mother') {
      const slot = childParents.get(r.from) || { father: '', mother: '' }
      slot[r.type] = r.to
      childParents.set(r.from, slot)
    }
  }
  for (const p of book.rows) {
    if (!p.parent) continue
    const slot = childParents.get(p.id) || { father: '', mother: '' }
    const parentSex = rowMap.get(p.parent)?.sex
    if (!slot.father && !slot.mother) {
      if (parentSex === '女') slot.mother = p.parent
      else slot.father = p.parent
    }
    childParents.set(p.id, slot)
  }

  for (const [childId, slot] of childParents.entries()) {
    const fam = getOrCreateFam(slot.father, slot.mother)
    if (!fam.children.includes(childId)) fam.children.push(childId)
    famcMap.set(childId, fam.id)
  }

  for (const key of spousePairs) {
    const [a, b] = JSON.parse(key)
    const rowA = rowMap.get(a)
    const rowB = rowMap.get(b)
    if (!rowA || !rowB) continue
    const husb = rowA.sex === '女' && rowB.sex !== '女' ? b : a
    const wife = husb === a ? b : a
    getOrCreateFam(husb, wife)
  }

  // 为未关联独立档案的配偶附记生成辅助 INDI
  const linkedEntries = new Set(
    verifiedRelations.filter((r) => r.type === 'spouse' && r.entry).map((r) => r.entry),
  )
  for (const p of book.rows) {
    p.partners.forEach((partner, pos) => {
      const entryKey = JSON.stringify([p.id, pos, partner.kind, partner.name, partner.page ?? null])
      if (linkedEntries.has(entryKey)) return
      const auxId = `aux:${p.id}:${pos}`
      const xref = `@I${nextIndi++}@`
      rowIds.set(auxId, xref)
      auxIndis.push({
        id: auxId,
        xref,
        name: partner.name,
        sex: p.sex === '男' ? '女' : p.sex === '女' ? '男' : '未详',
        note: [partner.kind, partner.bio].filter(Boolean).join(' '),
      })
      const husb = p.sex === '女' ? auxId : p.id
      const wife = p.sex === '女' ? p.id : auxId
      getOrCreateFam(husb, wife)
    })
  }

  for (const p of book.rows) {
    const xref = rowIds.get(p.id)
    lines.push(`0 ${xref} INDI`)
    pushText(lines, 1, 'NAME', p.name)
    lines.push(`1 SEX ${sexToGedcom(p.sex)}`)
    pushText(lines, 1, 'REFN', p.id)
    if (p.story?.alias) pushText(lines, 1, 'NICK', p.story.alias)
    if (p.vital?.birthDate || p.story?.birthplace) {
      lines.push('1 BIRT')
      if (p.vital?.birthDate) pushText(lines, 2, 'DATE', p.vital.birthDate)
      if (p.story?.birthplace) pushText(lines, 2, 'PLAC', p.story.birthplace)
    }
    if (p.vital?.deathDate) {
      lines.push('1 DEAT')
      pushText(lines, 2, 'DATE', p.vital.deathDate)
    }
    if (p.vital?.burial) {
      lines.push('1 BURI')
      pushText(lines, 2, 'PLAC', p.vital.burial)
    }
    const notes = [
      `世代：第${p.gen}世`,
      p.rank ? `排行：${p.rank}` : '',
      p.vital?.calendar && p.vital.calendar !== '未详' ? `历法：${p.vital.calendar}` : '',
      p.bio || '',
    ].filter(Boolean)
    if (notes.length) pushText(lines, 1, 'NOTE', notes.join('\n'))
    if (famcMap.has(p.id)) lines.push(`1 FAMC ${famcMap.get(p.id)}`)
    if (famsMap.has(p.id)) {
      for (const famId of famsMap.get(p.id)) lines.push(`1 FAMS ${famId}`)
    }
  }

  for (const aux of auxIndis) {
    lines.push(`0 ${aux.xref} INDI`)
    pushText(lines, 1, 'NAME', aux.name)
    lines.push(`1 SEX ${sexToGedcom(aux.sex)}`)
    pushText(lines, 1, 'NOTE', aux.note || '配偶附记')
    if (famsMap.has(aux.id)) {
      for (const famId of famsMap.get(aux.id)) lines.push(`1 FAMS ${famId}`)
    }
  }

  for (const fam of fams) {
    lines.push(`0 ${fam.id} FAM`)
    if (fam.husb && rowIds.has(fam.husb)) lines.push(`1 HUSB ${rowIds.get(fam.husb)}`)
    if (fam.wife && rowIds.has(fam.wife)) lines.push(`1 WIFE ${rowIds.get(fam.wife)}`)
    for (const child of fam.children) {
      if (rowIds.has(child)) lines.push(`1 CHIL ${rowIds.get(child)}`)
    }
  }

  lines.push('0 TRLR')
  return lines.join('\n') + '\n'
}

// 解析 GEDCOM 7 / 5.5.1 文本为站内族谱结构，并返回映射与异常处理提示
export function parseGedcom(text, fallbackTitle = '导入族谱') {
  const rawLines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/)
  const records = []
  const stack = []
  const warnings = []

  const unescapeAt = (s) => (s.startsWith('@@') ? s.slice(1) : s)

  for (const line of rawLines) {
    if (!line.trim()) continue
    const m = line.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([A-Z0-9_]+)(?:\s(.*))?$/)
    if (!m) {
      warnings.push('已忽略无法识别的行：' + line.slice(0, 40))
      continue
    }
    const level = Number(m[1])
    const xref = m[2] || ''
    const tag = m[3]
    const value = unescapeAt(m[4] ?? '')

    if ((tag === 'CONT' || tag === 'CONC') && stack.length > 0 && level === stack.at(-1).level + 1) {
      const parent = stack.at(-1)
      parent.value = tag === 'CONT' ? parent.value + '\n' + value : parent.value + value
      continue
    }

    const node = { level, xref, tag, value, children: [] }
    while (stack.length && stack.at(-1).level >= level) stack.pop()
    if (level === 0) records.push(node)
    else if (stack.length) stack.at(-1).children.push(node)
    stack.length = level
    stack[level] = node
  }

  const head = records.find((r) => r.tag === 'HEAD')
  const titleNote = head?.children.find((c) => c.tag === 'NOTE')?.value.trim()
  const title = (titleNote || fallbackTitle || '导入族谱').slice(0, 40)

  const indiNodes = records.filter((r) => r.tag === 'INDI' && r.xref)
  const famNodes = records.filter((r) => r.tag === 'FAM')
  if (!indiNodes.length) throw Error('未在 GEDCOM 文件中找到任何人物（INDI）记录')

  const xrefToId = new Map()
  const usedIds = new Set()
  const nameCount = new Map()
  const rows = []
  const rowMap = new Map()

  const ensureUniqueId = (candidate, fallback) => {
    let base = (candidate || fallback).trim().replace(/\s+/g, '') || fallback
    if (!usedIds.has(base)) {
      usedIds.add(base)
      return base
    }
    let idx = 2
    while (usedIds.has(`${base}_${idx}`)) idx++
    const unique = `${base}_${idx}`
    usedIds.add(unique)
    return unique
  }

  const knownIndiTags = new Set(['NAME', 'SEX', 'REFN', 'NICK', 'BIRT', 'DEAT', 'BURI', 'NOTE', 'FAMC', 'FAMS'])
  const ignoredTags = new Set()

  indiNodes.forEach((node, idx) => {
    const get = (t) => node.children.find((c) => c.tag === t)
    for (const c of node.children) {
      if (!knownIndiTags.has(c.tag)) ignoredTags.add(c.tag)
    }
    const rawName = (get('NAME')?.value || '').replace(/\//g, '').trim() || '名讳待考'
    const sex = gedcomToSex(get('SEX')?.value.trim().toUpperCase())
    const refn = get('REFN')?.value.trim()
    const id = ensureUniqueId(refn, 'g' + (idx + 1))
    xrefToId.set(node.xref, id)

    const nick = (get('NICK')?.value || '').trim().slice(0, 80)
    const birt = get('BIRT')
    const deat = get('DEAT')
    const buri = get('BURI')
    const birthDate = (birt?.children.find((c) => c.tag === 'DATE')?.value || '').trim().slice(0, 60)
    const birthplace = (birt?.children.find((c) => c.tag === 'PLAC')?.value || '').trim().slice(0, 120)
    const deathDate = (deat?.children.find((c) => c.tag === 'DATE')?.value || '').trim().slice(0, 60)
    const burial = (buri?.children.find((c) => c.tag === 'PLAC')?.value || '').trim().slice(0, 200)

    const noteLines = node.children
      .filter((c) => c.tag === 'NOTE')
      .map((c) => c.value)
      .join('\n')
      .split('\n')
    let rank = ''
    let calendar = ''
    const bioLines = []
    for (const ln of noteLines) {
      const t = ln.trim()
      if (!t) continue
      if (t.startsWith('排行：') && !rank) rank = t.slice(3).trim()
      else if (t.startsWith('历法：') && ['公历', '农历', '混合', '未详'].includes(t.slice(3).trim())) {
        calendar = t.slice(3).trim()
      } else if (t.startsWith('世代：')) {
        // 世代按谱系图重新推算以保证父子相邻一致
      } else bioLines.push(ln)
    }

    const row = {
      id,
      name: rawName.slice(0, 40),
      sex,
      gen: 1,
      parent: '',
      rank,
      bio: bioLines.join('\n'),
      partners: [],
      review: '',
      ...(nick || birthplace ? { story: { alias: nick, birthplace, portrait: '', events: [] } } : {}),
      ...(birthDate || deathDate || burial || calendar
        ? {
            vital: {
              ...(birthDate ? { birthDate } : {}),
              ...(deathDate ? { deathDate } : {}),
              ...(calendar ? { calendar } : {}),
              ...(burial ? { burial } : {}),
            },
          }
        : {}),
    }
    nameCount.set(row.name, (nameCount.get(row.name) || 0) + 1)
    rows.push(row)
    rowMap.set(id, row)
  })

  if (ignoredTags.size) {
    warnings.push('已跳过暂未映射的 GEDCOM 标签：' + [...ignoredTags].join('、'))
  }
  const dupNames = [...nameCount.entries()].filter(([, n]) => n > 1).map(([name]) => name)
  if (dupNames.length) {
    warnings.push('发现同名人物，已保留独立编号：' + dupNames.slice(0, 8).join('、'))
  }

  const relations = []
  const relationKeys = new Set()
  const addRelation = (from, to, type) => {
    if (!from || !to || from === to || !rowMap.has(from) || !rowMap.has(to)) return
    const pair = [from, to].sort()
    const key = JSON.stringify([type === 'father' || type === 'mother' ? 'birth' : type, pair])
    if (relationKeys.has(key)) return
    if (type === 'father' || type === 'mother') {
      const slotKey = JSON.stringify([from, type])
      if (relationKeys.has(slotKey)) return
      relationKeys.add(slotKey)
    }
    relationKeys.add(key)
    relations.push({ from, to, type, note: '自 GEDCOM 导入', pending: false })
  }

  for (const fam of famNodes) {
    const husbXref = fam.children.find((c) => c.tag === 'HUSB')?.value.trim()
    const wifeXref = fam.children.find((c) => c.tag === 'WIFE')?.value.trim()
    const husbId = husbXref ? xrefToId.get(husbXref) : ''
    const wifeId = wifeXref ? xrefToId.get(wifeXref) : ''
    const childIds = fam.children
      .filter((c) => c.tag === 'CHIL')
      .map((c) => xrefToId.get(c.value.trim()))
      .filter(Boolean)

    if (husbId && wifeId) addRelation(husbId, wifeId, 'spouse')
    for (const cid of childIds) {
      if (husbId) addRelation(cid, husbId, 'father')
      if (wifeId) addRelation(cid, wifeId, 'mother')
      const child = rowMap.get(cid)
      if (child && !child.parent) {
        child.parent = husbId || wifeId || ''
      }
    }
  }

  // 检查并断开 parent 环路，再自顶向下推算世代（保证满足 parent.gen === child.gen - 1）
  const visited = new Set()
  const onStack = new Set()
  const checkCycle = (id) => {
    visited.add(id)
    onStack.add(id)
    const row = rowMap.get(id)
    if (row.parent) {
      if (onStack.has(row.parent) || !rowMap.has(row.parent)) {
        warnings.push(`检测到异常上代循环，已断开 ${row.name}（${row.id}）的上代关联`)
        row.review = (row.review ? row.review + '；' : '') + 'GEDCOM 导入检测到上代循环，已待核对'
        row.parent = ''
      } else if (!visited.has(row.parent)) {
        checkCycle(row.parent)
      }
    }
    onStack.delete(id)
  }
  for (const r of rows) if (!visited.has(r.id)) checkCycle(r.id)

  const depthMemo = new Map()
  const calcGen = (id) => {
    if (depthMemo.has(id)) return depthMemo.get(id)
    const row = rowMap.get(id)
    const g = row.parent ? calcGen(row.parent) + 1 : 1
    depthMemo.set(id, g)
    return g
  }
  for (const r of rows) {
    r.gen = Math.min(200, calcGen(r.id))
  }

  // 若关系清单因环路或配偶冲突未通过校验，转为待核对状态并提示
  const spousePairs = new Set(
    relations.filter((r) => r.type === 'spouse').map((r) => JSON.stringify([r.from, r.to].sort())),
  )
  const ancestorPairs = new Set(
    rows.filter((r) => r.parent).map((r) => JSON.stringify([r.id, r.parent].sort())),
  )
  for (const rel of relations) {
    if (rel.type === 'spouse' && ancestorPairs.has(JSON.stringify([rel.from, rel.to].sort()))) {
      rel.pending = true
      warnings.push('发现与上下代冲突的配偶关系，已标记为待核对')
    }
  }
  // 检查附加生亲关系是否引入混合环路
  const elders = new Map(rows.map((r) => [r.id, new Set(r.parent ? [r.parent] : [])]))
  const canReach = (start, target) => {
    const stackNodes = [start]
    const seen = new Set()
    while (stackNodes.length) {
      const cur = stackNodes.pop()
      if (cur === target) return true
      if (seen.has(cur)) continue
      seen.add(cur)
      for (const next of elders.get(cur) || []) stackNodes.push(next)
    }
    return false
  }
  for (const rel of relations) {
    if (rel.pending || rel.type === 'spouse') continue
    if (spousePairs.has(JSON.stringify([rel.from, rel.to].sort()))) {
      rel.pending = true
      continue
    }
    if (rel.to !== rowMap.get(rel.from)?.parent && canReach(rel.to, rel.from)) {
      rel.pending = true
      warnings.push('发现亲属关系环路，已将冲突关系标记为待核对')
    } else {
      elders.get(rel.from)?.add(rel.to)
    }
  }

  return {
    book: { title, rows, ...(relations.length ? { relations } : {}) },
    warnings,
  }
}
