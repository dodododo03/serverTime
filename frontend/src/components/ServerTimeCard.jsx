import { useEffect, useRef } from 'react'
import { useServerTime } from '../hooks/useServerTime'

/**
 * 개별 서버 시간 카드
 *
 * 렌더링 전략:
 *   - 시간 표시(timeRef, msRef): requestAnimationFrame + 직접 DOM 조작
 *       → React setState 사용 시 60fps로 setState → 재렌더링 폭풍 발생
 *       → DOM 직접 업데이트로 React 협조 없이 부드러운 ms 표시 구현
 *   - 나머지 UI(로딩, 에러, RTT): 일반 React state (변경 빈도 낮음)
 */
export default function ServerTimeCard({ server, isPrimary, onRemove, onTimeUpdate }) {
  const { syncState, sync, loading, error } = useServerTime()

  // 시간 숫자를 직접 업데이트할 DOM 요소 참조
  const timeRef = useRef(null)  // "HH:MM:SS"
  const msRef   = useRef(null)  // ".mmm"
  const rafRef  = useRef(null)  // requestAnimationFrame ID

  // 컴포넌트 마운트 시 자동 동기화 + 60초마다 재동기화
  useEffect(() => {
    sync(server.url)
    const interval = setInterval(() => sync(server.url), 60_000)
    return () => clearInterval(interval)
  }, [server.url, sync])

  // ── 고정밀 RAF 타이머 루프 ─────────────────────────────────────
  // syncState가 갱신될 때마다 새 RAF 루프 시작 (이전 루프 정리)
  useEffect(() => {
    if (!syncState) return

    const { baseTimeMs, syncedAt } = syncState

    const tick = () => {
      // ── 현재 추정 서버 시각 계산 ─────────────────────────────
      // performance.now()는 탭 포커스 여부와 무관하게 계속 증가
      // setInterval은 브라우저 스로틀링(백그라운드 탭 1fps 제한) 적용받지만
      // performance.now() 자체는 항상 정확하므로, 다시 포커스되면 즉시 보정됨
      const nowMs = baseTimeMs + (performance.now() - syncedAt)

      // DOM 직접 업데이트 (React 재렌더링 우회)
      if (timeRef.current && msRef.current) {
        const d  = new Date(nowMs)
        const hh = String(d.getHours()).padStart(2, '0')
        const mm = String(d.getMinutes()).padStart(2, '0')
        const ss = String(d.getSeconds()).padStart(2, '0')
        const ms = String(d.getMilliseconds()).padStart(3, '0')

        timeRef.current.textContent = `${hh}:${mm}:${ss}`
        msRef.current.textContent   = `.${ms}`
      }

      // 알림 시스템용: Primary 카드만 부모에게 현재 시각 전달
      // onTimeUpdate는 useCallback으로 안정된 참조이므로 매 프레임 안전
      if (onTimeUpdate) onTimeUpdate(nowMs)

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)

    // 클린업: 동기화 갱신 또는 언마운트 시 기존 루프 취소
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [syncState, onTimeUpdate])

  const lastSyncText = syncState
    ? new Date(syncState.syncedWallTime).toLocaleTimeString('ko-KR')
    : null

  return (
    <div
      className={[
        'relative bg-gray-900 border rounded-2xl p-5 flex flex-col gap-4 transition-all duration-300',
        isPrimary
          ? 'border-blue-500/40 shadow-lg shadow-blue-500/5'
          : 'border-gray-800/60 hover:border-gray-700/60',
      ].join(' ')}
    >
      {/* ── 카드 헤더 ─────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {isPrimary && (
            <span className="inline-block text-[10px] px-2 py-0.5 bg-blue-500/15 text-blue-400 rounded-full border border-blue-500/25 mb-1.5 tracking-wider">
              PRIMARY
            </span>
          )}
          <p className="text-sm font-medium text-gray-200 truncate max-w-52">
            {server.label}
          </p>
          <p className="text-xs text-gray-600 truncate max-w-52 mt-0.5">
            {server.url}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => sync(server.url)}
            disabled={loading}
            title="재동기화"
            className="text-xs px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg border border-gray-700/50 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? (
              <span className="inline-block animate-spin">↻</span>
            ) : '↺ 동기화'}
          </button>
          {onRemove && (
            <button
              onClick={onRemove}
              title="제거"
              className="text-xs p-1.5 text-gray-600 hover:text-red-400 rounded-lg transition"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* ── 시간 표시 영역 ────────────────────────────────────── */}
      <div className="text-center py-2">
        {error ? (
          <div className="text-red-400 text-sm px-2">
            <span className="block text-2xl mb-1">⚠</span>
            {error}
          </div>
        ) : loading && !syncState ? (
          /* 초기 로딩 스켈레톤 */
          <div className="animate-pulse">
            <span className="time-display text-5xl font-light text-gray-700">--:--:--</span>
            <span className="time-display text-3xl font-light text-gray-800">.---</span>
          </div>
        ) : (
          /* 실시간 시간 표시 — textContent는 RAF에서 직접 업데이트 */
          <div>
            <span
              ref={timeRef}
              className="time-display text-5xl font-light text-white tracking-tight"
            >
              --:--:--
            </span>
            <span
              ref={msRef}
              className="time-display text-3xl font-light text-blue-400"
            >
              .---
            </span>
          </div>
        )}
      </div>

      {/* ── 동기화 메타데이터 ─────────────────────────────────── */}
      {syncState && (
        <div className="grid grid-cols-3 gap-1 text-center border-t border-gray-800/60 pt-3">
          <Stat label="백엔드 RTT" value={`${syncState.rttMs}ms`} />
          <Stat label="브라우저 RTT" value={`${syncState.browserRttMs}ms`} />
          <Stat label="마지막 동기화" value={lastSyncText} />
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div>
      <p className="text-[10px] text-gray-600 uppercase tracking-wider">{label}</p>
      <p className="text-xs text-gray-400 font-mono mt-0.5">{value}</p>
    </div>
  )
}
