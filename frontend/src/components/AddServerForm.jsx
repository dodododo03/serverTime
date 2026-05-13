import { useState } from 'react'

const PRESETS = [
  { label: 'Google', url: 'https://www.google.com' },
  { label: 'Naver', url: 'https://www.naver.com' },
  { label: 'Daum', url: 'https://www.daum.net' },
  { label: 'Interpark 티켓', url: 'https://tickets.interpark.com' },
  { label: 'YES24 티켓', url: 'https://ticket.yes24.com' },
  { label: 'Melon 티켓', url: 'https://ticket.melon.com' },
]

export default function AddServerForm({ onAdd }) {
  const [expanded, setExpanded] = useState(false)
  const [url, setUrl] = useState('')
  const [label, setLabel] = useState('')

  const handleAdd = (e) => {
    e.preventDefault()
    const trimUrl = url.trim()
    if (!trimUrl) return
    onAdd(trimUrl, label.trim() || trimUrl)
    setUrl('')
    setLabel('')
    setExpanded(false)
  }

  return (
    <section className="mb-8">
      <h2 className="text-xs text-gray-600 uppercase tracking-widest mb-3">서버 추가</h2>

      {/* 프리셋 빠른 추가 */}
      <div className="flex flex-wrap gap-2 mb-3">
        {PRESETS.map((p) => (
          <button
            key={p.url}
            onClick={() => onAdd(p.url, p.label)}
            className="text-xs px-3 py-1.5 bg-gray-900 hover:bg-gray-800 text-gray-400 hover:text-gray-200 rounded-full border border-gray-800 hover:border-gray-700 transition"
          >
            + {p.label}
          </button>
        ))}
        <button
          onClick={() => setExpanded((v) => !v)}
          className="text-xs px-3 py-1.5 bg-blue-500/10 hover:bg-blue-500/15 text-blue-400 rounded-full border border-blue-500/25 hover:border-blue-500/40 transition"
        >
          {expanded ? '✕ 닫기' : '+ 직접 입력'}
        </button>
      </div>

      {/* URL 직접 입력 폼 */}
      {expanded && (
        <form
          onSubmit={handleAdd}
          className="flex gap-2 p-4 bg-gray-900/50 border border-gray-800/50 rounded-xl"
        >
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="URL  예) https://portal.university.ac.kr"
            autoFocus
            className="flex-1 bg-gray-900 border border-gray-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500/50 transition"
          />
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="별칭 (선택)"
            className="w-36 bg-gray-900 border border-gray-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500/50 transition"
          />
          <button
            type="submit"
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white rounded-xl text-sm font-medium transition"
          >
            추가
          </button>
        </form>
      )}
    </section>
  )
}
