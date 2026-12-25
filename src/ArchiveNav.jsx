import React, { useMemo } from 'react'
import { ArrowLeft, ChevronRight, MapPinned, BookUser, CalendarRange } from 'lucide-react'
import { chronicle, emptyAtlas } from './archive.mjs'
import './archive.css'

export const sections = [
  ['迁徙地图', MapPinned],
  ['人物纪传', BookUser],
  ['家族大事记', CalendarRange],
]

const types = { places: '地点', articles: '传记', events: '大事' }
export function archiveAction(section, item) {
  return { kind: (item ? '编辑' : '新增') + types[section], section, item }
}

export function ArchiveLinks({ book, nav, tab }) {
  const atlas = book.atlas || emptyAtlas
  const hints = useMemo(
    () =>
      tab
        ? []
        : [
            atlas.places.length ? atlas.places.length + ' 处地名 · 迁徙与联修' : '寻访故地与支派',
            atlas.articles.length ? atlas.articles.length + ' 篇传记 · 族人生平' : '族人生平与照片',
            chronicle(book).length + ' 条沿革与事迹',
          ],
    [tab, book, atlas],
  )
  return (
    <div className={tab ? 'archiveSwitch' : 'archiveLinks'}>
      {tab && (
        <button aria-label="返回卷首" onClick={() => nav(5)}>
          <ArrowLeft />
          <span>卷首</span>
        </button>
      )}
      {sections.map(([name, Icon], i) => (
        <button key={name} onClick={() => nav(i + 6)} aria-current={tab === i + 6 ? 'page' : undefined}>
          <Icon />
          <span>
            <b>{name}</b>
            {!tab && <small>{hints[i]}</small>}
          </span>
          {!tab && <ChevronRight />}
        </button>
      ))}
    </div>
  )
}
