import { useState, useRef, useEffect, useCallback } from 'react'
import ServerTimeCard from './components/ServerTimeCard'
import AddServerForm from './components/AddServerForm'
import AlertPanel from './components/AlertPanel'

let _nextId = 1

const DEFAULT_SERVERS = [
  { id: _nextId++, url: 'https://www.google.com',  label: 'Google'  },
  { id: _nextId++, url: 'https://www.naver.com',   label: 'Naver'   },
]

export default function App() {
  const [servers, setServers] = useState(DEFAULT_SERVERS)

  const [alertConfig, setAlertConfig] = useState({
    enabled:    true,
    mode:       'hourly',   // 'hourly' | 'custom'
    targetTime: '09:00:00', // custom 모드 타겟 시각 "HH:MM:SS"
    oneMinute:  true,
    tenSeconds: true,
    onTime:     true,
    useTTS:     true,
  })

  // Primary 카드의 RAF가 매 프레임 업데이트 (setState 없이 최신값 유지)
  const currentTimeRef = useRef(null)

  // 각 알림이 마지막으로 발동된 Unix 초 (중복 방지)
  const firedSecRef = useRef({ oneMinute: -1, tenSeconds: -1, onTime: -1 })

  // ── Web Audio API 비프음 생성 ──────────────────────────────────
  // 외부 오디오 파일 없이 프로그래매틱 합성 — 네트워크 의존 없음
  const playBeep = useCallback((type) => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)()

      // 단일 사인파 생성 헬퍼
      const beep = (freq, start, dur, vol = 0.25) => {
        const osc  = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.type           = 'sine'
        osc.frequency.value = freq
        // gain envelope: 급상승 → 점진 감쇠 (클릭 노이즈 방지)
        gain.gain.setValueAtTime(vol, start)
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur)
        osc.start(start)
        osc.stop(start + dur)
      }

      const t = ctx.currentTime
      if (type === 'oneMinute') {
        // 단일 경고음 (A5)
        beep(880, t, 0.5)
      } else if (type === 'tenSeconds') {
        // 3연속 단속음 (C6) — 긴박감 표현
        beep(1047, t,       0.12)
        beep(1047, t + 0.2, 0.12)
        beep(1047, t + 0.4, 0.12)
      } else if (type === 'onTime') {
        // 도·미·솔 화음 (C5·E5·G5) — 정각 도달 표시
        beep(523, t, 1.0, 0.18)
        beep(659, t, 1.0, 0.18)
        beep(784, t, 1.0, 0.18)
      }
    } catch {
      // AudioContext 미지원 환경 무시
    }
  }, [])

  // ── TTS 음성 알림 ─────────────────────────────────────────────
  const speak = useCallback((text) => {
    if (!window.speechSynthesis) return
    window.speechSynthesis.cancel() // 이전 발화 중단
    const utter  = new SpeechSynthesisUtterance(text)
    utter.lang   = 'ko-KR'
    utter.rate   = 1.1
    utter.volume = 1.0
    window.speechSynthesis.speak(utter)
  }, [])

  // ── 알림 발동 ─────────────────────────────────────────────────
  const fireAlert = useCallback((type) => {
    playBeep(type)
    if (alertConfig.useTTS) {
      if (type === 'oneMinute')  speak('1분 후 정각입니다')
      if (type === 'tenSeconds') speak('10, 9, 8')
      if (type === 'onTime')     speak('정각입니다!')
    }
  }, [alertConfig.useTTS, playBeep, speak])

  // ── 알림 체크 인터벌 (200ms) ──────────────────────────────────
  // setInterval 200ms: 초 단위 알림에 충분 + RAF보다 CPU 부담 적음
  // firedSecRef: 같은 Unix 초에 여러 번 발동되지 않도록 dedup
  useEffect(() => {
    const interval = setInterval(() => {
      const ms = currentTimeRef.current
      if (!ms || !alertConfig.enabled) return

      const d   = new Date(ms)
      const sec = Math.floor(ms / 1000) // dedup 키

      // ── remaining: 타겟 시각까지 남은 초 ─────────────────────
      let remaining
      if (alertConfig.mode === 'hourly') {
        // (3600 - 현재 시간 내 초) % 3600 → HH:00:00에서 정확히 0
        const secInHour = d.getMinutes() * 60 + d.getSeconds()
        remaining = (3600 - secInHour) % 3600
      } else {
        const [th, tm, ts] = alertConfig.targetTime.split(':').map(Number)
        const h = d.getHours()
        if (h !== th) return // 다른 시각대면 스킵 (오탐 방지)
        const nowAbsSec    = d.getMinutes() * 60 + d.getSeconds()
        const targetAbsSec = tm * 60 + ts
        remaining = targetAbsSec - nowAbsSec
        if (remaining < 0 || remaining > 3660) return
      }

      // ── 1분 전 (remaining === 60) ─────────────────────────────
      if (alertConfig.oneMinute && remaining === 60 && firedSecRef.current.oneMinute !== sec) {
        firedSecRef.current.oneMinute = sec
        fireAlert('oneMinute')
      }

      // ── 10초 전 (remaining === 10) ────────────────────────────
      if (alertConfig.tenSeconds && remaining === 10 && firedSecRef.current.tenSeconds !== sec) {
        firedSecRef.current.tenSeconds = sec
        fireAlert('tenSeconds')
      }

      // ── 정각 (remaining === 0) ────────────────────────────────
      if (alertConfig.onTime && remaining === 0 && firedSecRef.current.onTime !== sec) {
        firedSecRef.current.onTime = sec
        fireAlert('onTime')
      }
    }, 200)

    return () => clearInterval(interval)
  }, [alertConfig, fireAlert])

  // Primary 카드의 RAF에서 호출 — useCallback으로 참조 안정화
  const handleTimeUpdate = useCallback((ms) => {
    currentTimeRef.current = ms
  }, [])

  const addServer = (url, label) => {
    setServers((prev) => [...prev, { id: _nextId++, url, label }])
  }

  const removeServer = (id) => {
    setServers((prev) => prev.filter((s) => s.id !== id))
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {/* ── 상단 헤더 ─────────────────────────────────────────── */}
      <header className="sticky top-0 z-10 border-b border-gray-800/50 bg-gray-950/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-500/15 rounded-xl flex items-center justify-center border border-blue-500/20">
              <span className="text-xl">⚡</span>
            </div>
            <div>
              <h1 className="text-lg font-semibold leading-none">ServerTime</h1>
              <p className="text-[11px] text-gray-500 mt-0.5">
                고정밀 서버 시간 동기화 · ms 단위 보정
              </p>
            </div>
          </div>

          <a
            href="https://github.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-gray-600 hover:text-gray-400 transition"
          >
            GitHub ↗
          </a>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">
        {/* ── 서버 시간 카드 그리드 ──────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
          {servers.map((server, idx) => (
            <ServerTimeCard
              key={server.id}
              server={server}
              isPrimary={idx === 0}
              onRemove={servers.length > 1 ? () => removeServer(server.id) : undefined}
              // Primary 카드만 알림 시스템에 현재 시각 공급
              onTimeUpdate={idx === 0 ? handleTimeUpdate : undefined}
            />
          ))}
        </div>

        {/* ── 서버 추가 폼 ───────────────────────────────────── */}
        <AddServerForm onAdd={addServer} />

        {/* ── 알림 패널 ─────────────────────────────────────── */}
        <AlertPanel
          config={alertConfig}
          onChange={setAlertConfig}
          currentTimeRef={currentTimeRef}
        />

        {/* ── 기술 안내 풋노트 ───────────────────────────────── */}
        <footer className="mt-10 pt-6 border-t border-gray-800/40 text-xs text-gray-700 space-y-1">
          <p>• HTTP Date 헤더 기반 · 초(second) 단위 정밀도 · RTT/2 네트워크 지연 보정</p>
          <p>• requestAnimationFrame 기반 렌더링 · performance.now() 드리프트 없는 타이머</p>
          <p>• 브라우저 CORS 제한 우회 — FastAPI 백엔드 프록시 경유</p>
        </footer>
      </main>
    </div>
  )
}
