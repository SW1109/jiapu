import React from 'react'
/** Decorative portraits are stylized illustrations, never photographs. */
export default function Portrait({ p, large = false }) {
  if (p.story?.portrait)
    return (
      <img
        className={'portrait ' + (large ? 'large' : '')}
        style={{ objectFit: 'cover' }}
        src={p.story.portrait}
        alt=""
      />
    )
  if (p.sex !== '男' && p.sex !== '女')
    return (
      <svg className={'portrait ' + (large ? 'large' : '')} viewBox="0 0 100 100" aria-hidden="true">
        <rect width="100" height="100" fill="#ebe1cc" />
        <circle cx="50" cy="50" r="42" fill="none" stroke="#bca678" strokeWidth="2" />
        <text x="50" y="67" textAnchor="middle" fontFamily="var(--serif)" fontSize="50" fill="#704838">
          {Array.from(p.name)[0]}
        </text>
      </svg>
    )
  const n = [...p.id].reduce((a, c) => a + c.charCodeAt(0), 0)
  const f = p.sex === '女',
    old = p.gen <= 9,
    beard = !f && (old || n % 3 !== 0) && p.gen < 17
  const ink = '#343632',
    hair = old && n % 2 === 0 ? '#8a8577' : ink
  const coat = (
    f ? ['#ab7966', '#b7837c', '#997254'] : ['#496057', '#82654a', '#4f6268', '#6d6c54', '#60676b']
  )[n % (f ? 3 : 5)]
  return (
    <svg className={'portrait ' + (large ? 'large' : '')} viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" fill={f ? '#f5e1cc' : '#ebe1cc'} />
      <circle cx="62" cy="38" r="35" fill="#f6eddc" />
      <g
        transform={n % 2 ? 'translate(100 0) scale(-1 1)' : ''}
        stroke={ink}
        strokeLinejoin="round"
        strokeWidth="1.4"
      >
        <path fill={coat} d="M-4 110Q-1 83 16 78L33 70L38 62H62L69 71Q97 79 102 95V110Z" />
        <path d="M7 95L31 76M14 101L25 86M88 103L81 86M88 90L95 100" opacity=".65" fill="none" />
        <path fill="#ead4b4" d="M36 53V72L53 87L65 72L61 53Z" />
        <path d="M32 64L54 82L71 65L75 74L56 102L24 73Z" fill="#faf5e7" />
        <path fill={coat} d="M24 70L56 95L49 101L18 75ZM74 69L40 104H56L81 75Z" />
        {f ? (
          <path fill={ink} d="M27 62Q8 36 31 23Q17 0 51 7Q70 7 66 21Q93 24 76 61Z" />
        ) : (
          <path fill={ink} d="M26 52Q15 16 52 19Q79 19 73 53Z" />
        )}
        <path
          d="M30 44Q19 37 24 54L30 57Q36 70 50 73Q63 74 71 54Q78 43 71 43L68 30Q41 33 32 29Z"
          fill="#f3dabc"
        />
        <path d="M32 36Q37 61 47 69Q26 58 32 36" fill="#ddae8a" stroke="none" />
        {f ? (
          <>
            <path fill={ink} d="M26 47L22 32Q26 20 50 17Q79 21 72 46L57 28Q48 37 30 40Z" />
            <path d="M18 18L77 26M25 19L53 14" stroke="#bd9757" strokeWidth="3" />
            <circle cx="27" cy="56" r="3" fill="#9c3825" />
          </>
        ) : n % 3 === 0 ? (
          <>
            <path d="M26 35Q19 13 40 13L41 6H59L60 13Q78 15 72 36Z" fill={coat} />
            <path d="M25 32Q49 27 74 32V38Q45 33 25 39Z" fill={ink} />
            <path d="M48 14L47 28M56 14L61 27M34 18L31 27" stroke="#d2b78a" />
          </>
        ) : (
          <>
            <path fill={ink} d="M24 36L27 18L34 16L36 9Q52 4 66 12L69 20L74 24L73 36Z" />
            <path d="M26 29Q45 24 72 29M30 20Q45 14 68 20M26 33Q49 28 73 33" stroke="#b19b76" fill="none" />
            <rect x="46" y="26" width="8" height="8" rx="2" fill="#ccb57c" />
          </>
        )}
        <g fill="none" strokeLinecap="round">
          <path strokeWidth={old ? 2.6 : 1.9} stroke={hair} d="M36 44L42 42L49 44M57 44Q63 40 67 43" />
          <path d="M38 49Q42 47 48 49M58 49Q62 47 66 49M54 47L56 55L51 56" />
          <path d="M44 49h1M62 49h1" strokeWidth="2.8" />
          <path d="M48 62Q54 63 58 61" stroke={f ? '#b04933' : '#7e533a'} strokeWidth="2" />
          {old && <path strokeWidth=".8" d="M36 52L43 53M63 53L68 52M45 55L40 60M60 55L64 59M43 39L60 38" />}
        </g>
        {beard && (
          <>
            <path
              fill={hair}
              strokeWidth=".7"
              d={'M31 52Q39 67 48 65L57 66Q66 64 70 53Q70 72 54 ' + (old ? 92 : 80) + 'Q37 74 31 52Z'}
            />
            <path fill={hair} d="M53 58Q42 56 39 66L53 60Q63 66 66 64Q64 58 53 58Z" />
            <path d="M44 68L51 78M53 68L54 79M60 68L57 76" stroke="#eee4ca" strokeWidth=".8" />
          </>
        )}
      </g>
    </svg>
  )
}
