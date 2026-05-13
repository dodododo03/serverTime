"""
고정밀 서버 시간 조회 API
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
핵심 기능:
  1. CORS 프록시 브릿지: 브라우저 → 백엔드 → 타겟 서버 (CORS 우회)
  2. RTT 보정 알고리즘: 보정 시간 = Date 헤더 시간 + RTT/2
  3. HEAD → GET 폴백: 일부 서버가 HEAD의 Date 헤더를 생략하는 경우 대비

배포 환경 변수:
  ALLOWED_ORIGINS  콤마 구분 허용 도메인 (기본값: *)
                   예) https://yourapp.com,https://www.yourapp.com
  PORT             서버 포트 (기본값: 8000)
"""

import os
import time
from email.utils import parsedate_to_datetime
from typing import Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(
    title="ServerTime Precision API",
    description="HTTP Date 헤더 기반 고정밀 서버 시간 동기화 API",
    version="1.0.0",
)

# ┌─────────────────────────────────────────────────────────────────┐
# │  CORS 미들웨어                                                   │
# │  개발: ALLOWED_ORIGINS=* (기본값)                                │
# │  배포: ALLOWED_ORIGINS=https://your-frontend.com                 │
# └─────────────────────────────────────────────────────────────────┘
_raw_origins = os.getenv("ALLOWED_ORIGINS", "*")
ALLOWED_ORIGINS = [o.strip() for o in _raw_origins.split(",")]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# ─── 공통 브라우저 헤더 (차단 방지) ──────────────────────────────
_BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)
_REQUEST_HEADERS = {"User-Agent": _BROWSER_UA, "Accept": "*/*"}


# ─── 요청/응답 스키마 ────────────────────────────────────────────

class TimeRequest(BaseModel):
    url: str
    timeout: float = 5.0  # seconds, max wait for target server


class TimeResponse(BaseModel):
    target_url: str
    raw_date_header: str
    server_time_ms: int     # Date 헤더의 Unix 타임스탬프 (ms, 초 단위 정밀도)
    rtt_ms: float           # 백엔드 ↔ 타겟 서버 왕복 지연 (ms)
    corrected_time_ms: int  # RTT/2 보정 후 추정 현재 시각 (ms)
    status_code: int
    success: bool
    error: Optional[str] = None


# ─── 유틸리티 ────────────────────────────────────────────────────

def _normalize_url(raw: str) -> str:
    raw = raw.strip()
    if not raw.startswith(("http://", "https://")):
        raw = "https://" + raw
    return raw


def _parse_date_header(date_str: str) -> int:
    """HTTP Date 헤더(RFC 7231) → Unix 타임스탬프 (밀리초)
    예: 'Wed, 01 Jan 2025 12:00:00 GMT' → 1735732800000
    """
    dt = parsedate_to_datetime(date_str)
    return int(dt.timestamp() * 1000)


# ─── 핵심 엔드포인트 ─────────────────────────────────────────────

@app.post("/api/server-time", response_model=TimeResponse)
async def fetch_server_time(req: TimeRequest):
    """
    ┌─────────────────────────────────────────────────────────────────┐
    │  RTT 보정 알고리즘 상세                                          │
    │                                                                  │
    │  타임라인:                                                        │
    │  t1(ns) ──요청 발송──> [타겟 서버]                               │
    │                             │ Date 헤더 생성 ≈ T_server           │
    │  t2(ns) <──응답 수신── [타겟 서버]                               │
    │                                                                  │
    │  RTT = (t2 - t1) / 1,000,000  (나노초 → 밀리초)                 │
    │                                                                  │
    │  보정 근거:                                                       │
    │    - 타겟 서버는 응답 생성 시점(≈ t1 + RTT/2)에 Date를 기록      │
    │    - 백엔드가 응답 받을 때(t2)는 그로부터 RTT/2 경과              │
    │    - 따라서 t2 시점 추정 서버 시각 = T_server + RTT/2            │
    │                                                                  │
    │  HTTP Date 헤더는 초(second) 단위 정밀도이므로 최대 ±500ms 오차  │
    │  내재. RTT/2 보정으로 네트워크 지연의 절반을 상쇄함.             │
    └─────────────────────────────────────────────────────────────────┘
    """
    url = _normalize_url(req.url)
    date_header = ""
    status_code = 0
    t1_ns = t2_ns = 0

    async with httpx.AsyncClient(
        follow_redirects=True,
        verify=False,       # 자체 서명 인증서 포함 HTTPS 허용 (일부 학교 포털 대비)
        timeout=req.timeout,
    ) as client:

        # ── Phase 1: HEAD 요청 ────────────────────────────────────
        # HEAD = 응답 본문 없이 헤더만 수신 → 트래픽·지연 최소화
        # time.perf_counter_ns(): OS 레벨 고해상도 단조증가 타이머 (나노초)
        #   → time.time()보다 훨씬 정확한 인터벌 측정용
        try:
            t1_ns = time.perf_counter_ns()
            resp = await client.head(url, headers=_REQUEST_HEADERS)
            t2_ns = time.perf_counter_ns()
            date_header = resp.headers.get("date", "")
            status_code = resp.status_code
        except Exception:
            date_header = ""

        # ── Phase 2: HEAD에 Date 헤더 없으면 GET으로 폴백 ─────────
        # Cloudflare, CDN, 일부 대학 포털은 HEAD의 Date 헤더를 생략함
        if not date_header:
            try:
                t1_ns = time.perf_counter_ns()
                resp = await client.get(url, headers=_REQUEST_HEADERS)
                t2_ns = time.perf_counter_ns()
                date_header = resp.headers.get("date", "")
                status_code = resp.status_code
            except httpx.TimeoutException:
                raise HTTPException(status_code=408, detail="요청 시간 초과")
            except Exception as e:
                raise HTTPException(status_code=502, detail=f"연결 실패: {e}")

    if not date_header:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Date 헤더가 없습니다 (HTTP {status_code}). "
                "이 서버는 시간 동기화를 지원하지 않습니다."
            ),
        )

    # ── RTT 계산: 나노초 → 밀리초 ────────────────────────────────
    rtt_ms = (t2_ns - t1_ns) / 1_000_000

    # ── Date 헤더 파싱 ────────────────────────────────────────────
    try:
        server_time_ms = _parse_date_header(date_header)
    except Exception:
        raise HTTPException(
            status_code=422, detail=f"Date 헤더 파싱 실패: {date_header!r}"
        )

    # ── 핵심 보정: 추정 현재 시각 = T_server + RTT/2 ─────────────
    corrected_time_ms = server_time_ms + int(rtt_ms / 2)

    return TimeResponse(
        target_url=url,
        raw_date_header=date_header,
        server_time_ms=server_time_ms,
        rtt_ms=round(rtt_ms, 3),
        corrected_time_ms=corrected_time_ms,
        status_code=status_code,
        success=True,
    )


@app.get("/health")
async def health():
    return {"status": "ok", "server_time_ms": int(time.time() * 1000)}


@app.get("/")
async def root():
    return {
        "service": "ServerTime Precision API",
        "docs": "/docs",
        "health": "/health",
    }
