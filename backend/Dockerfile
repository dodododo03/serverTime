# ── Stage: production image ──────────────────────────────────────
# python:3.11-slim: 보안 패치 포함, 불필요한 패키지 제거된 경량 이미지
FROM python:3.11-slim

WORKDIR /app

# 의존성을 먼저 복사해 Docker 레이어 캐시 최대 활용
# (코드만 변경 시 pip install 단계를 재실행하지 않음)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

# --host 0.0.0.0: 컨테이너 외부 접근 허용 (필수)
# --workers 1: 단일 프로세스 (Railway/Cloudtype 무료 티어 메모리 절약)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
