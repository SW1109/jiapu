export const defaultPrivacy = {
  hideLivingDetails: false,
  hideReviewNotes: false,
  hideSourcePdf: false,
}

const privacyKeys = new Set(Object.keys(defaultPrivacy))
const placeholderPattern = /^(名讳|不详|未详|[长次三四五六七八九十之]?[子女])/
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

export function validatePrivacy(book) {
  if (book.privacy !== undefined) {
    if (!isPlainObject(book.privacy)) throw Error('请检查隐私设置格式')
    for (const [k, v] of Object.entries(book.privacy)) {
      if (!privacyKeys.has(k) || typeof v !== 'boolean') throw Error('请检查隐私设置格式')
    }
  }
  for (const r of book.rows) {
    if (r.living !== undefined && typeof r.living !== 'boolean')
      throw Error(r.name + ' 的在世标记有误')
    if (r.private !== undefined && typeof r.private !== 'boolean')
      throw Error(r.name + ' 的私密标记有误')
    if (
      r.privateNote !== undefined &&
      (typeof r.privateNote !== 'string' || r.privateNote.length > 2000)
    )
      throw Error(r.name + ' 的内部备注过长或格式有误（最多 2000 字）')
    if (r.verified !== undefined) {
      if (
        !isPlainObject(r.verified) ||
        !Number.isInteger(r.verified.time) ||
        r.verified.time <= 0 ||
        (r.verified.prevReview !== undefined &&
          (typeof r.verified.prevReview !== 'string' || r.verified.prevReview.length > 2000))
      )
        throw Error(r.name + ' 的核对记录格式有误')
    }
  }
}

export function isHiddenFromReadOnly(book, row) {
  return row.private === true || (book.privacy?.hideLivingDetails === true && row.living === true)
}

export function maskName(row) {
  if (row.private === true) return '隐名族人'
  const name = row.name.trim()
  const chars = Array.from(name)
  if (!placeholderPattern.test(name) && chars.length >= 2) return chars[0] + '某（在世）'
  return '在世族人'
}

// 服务端按只读策略深拷贝并裁剪响应，确保敏感字段、私密关系与受限原页不会下发至只读端
export function sanitizeBookForReadOnly(book) {
  const next = structuredClone(book)
  const privacy = { ...defaultPrivacy, ...(next.privacy || {}) }
  delete next.privacy

  const privateIds = new Set()
  const hiddenIds = new Set()
  for (const r of book.rows) {
    if (r.private === true) privateIds.add(r.id)
    if (isHiddenFromReadOnly(book, r)) hiddenIds.add(r.id)
  }

  for (const r of next.rows) {
    delete r.privateNote
    delete r.verified
    if (hiddenIds.has(r.id)) {
      r.name = maskName(r)
      r.bio = ''
      r.partners = []
      r.review = ''
      delete r.page
      delete r.folio
      delete r.ref
      delete r.story
      delete r.vital
      delete r.living
      delete r.private
    } else {
      delete r.living
      delete r.private
      if (privacy.hideReviewNotes) r.review = ''
      if (r.story && r.story.sharePortrait !== true) r.story.portrait = ''
      if (privacy.hideSourcePdf) {
        delete r.page
        delete r.folio
        delete r.ref
        if (Array.isArray(r.story?.events)) {
          for (const e of r.story.events) e.page = null
        }
      }
    }
  }

  if (Array.isArray(next.relations)) {
    next.relations = next.relations
      .filter((r) => {
        if (privateIds.has(r.from) || privateIds.has(r.to)) return false
        const involvesHidden = hiddenIds.has(r.from) || hiddenIds.has(r.to)
        if ((privacy.hideReviewNotes || involvesHidden) && r.pending) return false
        return true
      })
      .map((r) => {
        const involvesHidden = hiddenIds.has(r.from) || hiddenIds.has(r.to)
        if (privacy.hideReviewNotes || involvesHidden) {
          r.note = ''
          delete r.entry
        }
        if (privacy.hideSourcePdf || involvesHidden) {
          delete r.page
        }
        return r
      })
  }

  if (next.atlas) {
    next.atlas.places = next.atlas.places.map((place) => ({
      ...place,
      ...(Array.isArray(place.people)
        ? { people: place.people.filter((id) => !hiddenIds.has(id)) }
        : {}),
      ...(privacy.hideSourcePdf ? { pages: [] } : {}),
    }))
    next.atlas.articles = next.atlas.articles
      .filter((a) => !a.person || !hiddenIds.has(a.person))
      .map((a) => (privacy.hideSourcePdf ? { ...a, pages: [] } : a))
    next.atlas.events = next.atlas.events
      .filter((e) => !e.person || !hiddenIds.has(e.person))
      .map((e) => (privacy.hideSourcePdf ? { ...e, pages: [] } : e))
  }

  if (privacy.hideSourcePdf) {
    delete next.source
    delete next.sourcePages
    if (next.intro) {
      next.intro.rulesPage = null
      next.intro.chapters = []
      if (Array.isArray(next.intro.timeline)) {
        next.intro.timeline = next.intro.timeline.map((item) => ({ ...item, page: null }))
      }
    }
  }

  return next
}
