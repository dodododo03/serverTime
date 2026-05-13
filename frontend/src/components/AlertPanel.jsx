import { useEffect, useState } from 'react'

/**
 * 알림 설정 패널 + 카운트다운 표시
 *
 * currentTimeRef: App에서 Primary 카드의 RAF가 매 프레임 업데이트하는 ref
 *   → setState 없이 최신 서버 시각을 읽어 카운트다운 계산
 */
export default function AlertPanel({ config, onChange, currentTimeRef }) {
  const [countdown, setCountdown] = useState('')

  const update = (key, value) => onChange((prev) => ({ ...prev, [key]: value }))

  // ── 카운트다운 표시 (50ms 인터벌, ms 단위 표시) ────────────────
  useEffect(() => {
    const interval = setInterval(() => {
      const ms = currentTimeRef.current
      if (!ms) return

      const d = new Date(ms)
      let targetMs

      if (config.mode === 'hourly') {
        // 다음 정각 = 현재 시각을 1시간으로 올림 후 분·초·ms=0
        const next = new Date(ms)
        next.setMinutes(0, 0, 0)
        next.setHours(next.getHours() + 1)
        targetMs = next.getTime()
      } else {
        // custom: 오늘의 targetTime, 이미 지났으면 내일
        const [th, tm, ts] = config.targetTime.split(':').map(Number)
        const target = new Date(ms)
        target.setHours(th, tm, ts, 0)
        if (target.getTime() <= ms) target.setDate(target.getDate() + 1)
        targetMs = target.getTime()
      }

      const remaining = targetMs - ms
      if (remaining <= 0) {
        setCountdown('지금!')
        return
      }

      const mins = Math.floor(remaining / 60_000)
      const secs = Math.floor((remaining % 60_000) / 1_000)
      const msec = Math.floor(remaining % 1_000)

      if (mins >= 1) {
        setCountdown(`${mins}분 ${String(secs).padStart(2, '0')}초`)
      } else {
        setCountdown(`${secs}.${String(msec).padStart(3, '0')}초`)
      }
    }, 50)

    return () => clearInterval(interval)
  }, [config, currentTimeRef])

  return (
    <section className="bg-gray-900/40 border border-gray-800/50 rounded-2xl p-6">
      {/* 헤더 */}
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-medium text-gray-300 flex items-center gap-2">
          <span className="text-base">🔔</span> 알림 설정
        </h2>
        {/* 마스터 ON/OFF */}
        <Toggle
          on={config.enabled}
          onChange={(v) => update('enabled', v)}
          label={config.enabled ? '알림 ON' : '알림 OFF'}
          colorOn="yellow"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* ── 알림 모드 ──────────────────────────────────────── */}
        <div>
          <Label>알림 모드</Label>
          <div className="flex gap-2 mt-2">
            {[
              { value: 'hourly', text: '매 정각 (HH:00:00)' },
              { value: 'custom', text: '특정 시각' },
            ].map(({ value, text }) => (
              <button
                key={value}
                onClick={() => update('mode', value)}
                className={[
                  'text-sm px-4 py-2 rounded-xl border transition',
                  config.mode === value
                    ? 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                    : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-gray-600',
                ].join(' ')}
              >
                {text}
              </button>
            ))}
          </div>

          {config.mode === 'custom' && (
            <input
              type="time"
              step="1"
              value={config.targetTime}
              onChange={(e) => {
                // <input type="time" step="1"> returns "HH:MM:SS"
                update('targetTime', e.target.value)
              }}
              className="mt-3 bg-gray-800 border border-gray-700 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500/50 transition"
            />
          )}

          {/* 카운트다운 */}
          {currentTimeRef.current && (
            <div className="mt-4 text-sm text-gray-500">
              다음 알림까지{' '}
              <span className="font-mono text-blue-400 text-base">{countdown}</span>
            </div>
          )}
        </div>

        {/* ── 알림 시점 토글 ─────────────────────────────────── */}
        <div>
          <Label>알림 시점</Label>
          <div className="flex flex-col gap-3 mt-2">
            {[
              { key: 'oneMinute',   label: '1분 전',  note: 'XX:59:00' },
              { key: 'tenSeconds',  label: '10초 전', note: 'XX:59:50' },
              { key: 'onTime',      label: '정각',    note: 'XX:00:00' },
            ].map(({ key, label, note }) => (
              <label key={key} className="flex items-center gap-3 cursor-pointer group">
                <Toggle
                  on={config[key]}
                  onChange={(v) => update(key, v)}
                  colorOn="blue"
                />
                <span className="text-sm text-gray-400 group-hover:text-gray-300 transition">
                  {label}
                </span>
                <span className="text-xs text-gray-700 font-mono">{note}</span>
              </label>
            ))}
          </div>

          {/* TTS 토글 */}
          <div className="mt-4 pt-4 border-t border-gray-800/50">
            <label className="flex items-center gap-3 cursor-pointer group">
              <Toggle
                on={config.useTTS}
                onChange={(v) => update('useTTS', v)}
                colorOn="green"
              />
              <span className="text-sm text-gray-400 group-hover:text-gray-300 transition">
                음성 알림 (TTS, 한국어)
              </span>
            </label>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ── 재사용 컴포넌트 ──────────────────────────────────────────── */

function Label({ children }) {
  return (
    <p className="text-xs text-gray-600 uppercase tracking-widest">{children}</p>
  )
}

const COLOR_MAP = {
  blue:   { track: 'bg-blue-500/25 border-blue-500/40',   thumb: 'bg-blue-400' },
  green:  { track: 'bg-green-500/25 border-green-500/40', thumb: 'bg-green-400' },
  yellow: { track: 'bg-yellow-500/25 border-yellow-500/40', thumb: 'bg-yellow-400' },
}

function Toggle({ on, onChange, colorOn = 'blue', label }) {
  const c = COLOR_MAP[colorOn]
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={[
        'toggle-track',
        on ? `${c.track}` : 'bg-gray-800 border-gray-700',
      ].join(' ')}
      title={label}
    >
      <div
        className={[
          'toggle-thumb',
          on ? `left-5 ${c.thumb}` : 'left-0.5 bg-gray-600',
        ].join(' ')}
      />
    </button>
  )
}
