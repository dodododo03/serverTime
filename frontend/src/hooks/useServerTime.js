import { useState, useCallback } from 'react'

/**
 * 서버 시간 동기화 훅 — 이중 RTT 보정 알고리즘
 *
 * ┌─────────────────────────────────────────────────────────────────┐
 * │  전체 지연 경로:                                                  │
 * │                                                                  │
 * │  [Browser]──p_before──>[Backend]──t1──>[Target Server]          │
 * │                                  <──t2── (Date 헤더: T_server)  │
 * │  [Browser]<──p_after──[Backend]                                  │
 * │                                                                  │
 * │  1차 보정 (백엔드):                                               │
 * │    backend_rtt = t2 - t1                                         │
 * │    corrected = T_server + backend_rtt / 2                        │
 * │    → t2 시점의 추정 서버 시각                                     │
 * │                                                                  │
 * │  2차 보정 (브라우저):                                             │
 * │    browser_rtt = p_after - p_before                              │
 * │    baseTimeMs = corrected + browser_rtt / 2                      │
 * │    → p_after 시점의 추정 서버 시각                                │
 * │                                                                  │
 * │  실시간 계산:                                                     │
 * │    현재 서버 시각 = baseTimeMs + (performance.now() - p_after)   │
 * └─────────────────────────────────────────────────────────────────┘
 *
 * VITE_API_URL이 설정되면 해당 백엔드를 사용, 없으면 동일 origin (vite proxy)
 */
const BACKEND = import.meta.env.VITE_API_URL ?? ''

export function useServerTime() {
  const [syncState, setSyncState] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const sync = useCallback(async (targetUrl) => {
    setLoading(true)
    setError(null)

    // ── 브라우저 RTT 측정 시작 ─────────────────────────────────────
    // performance.now(): 페이지 로드 기준 단조증가(monotonic) 고해상도 타이머
    //   - 마이크로초 단위 정밀도, 시스템 클럭 조정 영향 없음
    //   - Date.now()는 NTP 동기화나 사용자 시계 변경으로 역행 가능 → 부적합
    const p_before = performance.now()

    try {
      const res = await fetch(`${BACKEND}/api/server-time`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      })

      // 응답 수신 즉시 타임스탬프 기록 (JSON 파싱 전에 찍어야 정확)
      const p_after = performance.now()

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.detail ?? `HTTP ${res.status}`)
      }

      const data = await res.json()

      // ── 2차 보정: 브라우저 왕복 지연 반영 ─────────────────────────
      // data.corrected_time_ms: 백엔드가 계산한 [타겟 서버 RTT/2 보정 시각]
      //   이 값은 대략 p_before + browser_rtt/2 시점의 서버 시각임.
      // p_after 시점으로 맞추려면 browser_rtt/2를 추가.
      //   최종: p_after 기준 추정 서버 시각 = corrected + (p_after - p_before) / 2
      const browserRttMs = p_after - p_before
      const baseTimeMs = data.corrected_time_ms + browserRttMs / 2

      setSyncState({
        baseTimeMs,                       // p_after 기준 추정 서버 시각 (ms)
        syncedAt: p_after,                // performance.now() 동기화 기준점
        rttMs: data.rtt_ms,               // 백엔드 ↔ 타겟 RTT
        browserRttMs: Math.round(browserRttMs), // 브라우저 ↔ 백엔드 RTT
        targetUrl: data.target_url,
        rawDate: data.raw_date_header,
        syncedWallTime: Date.now(),       // 마지막 동기화 벽시계 시각 (표시용)
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  return { syncState, sync, loading, error }
}
