#!/bin/bash

# KB 시세 조회 앱 배포 스크립트
# 도메인: www.smilebank.ai.kr/kb

echo "🚀 KB 시세 조회 앱 배포 시작..."
echo "도메인: https://www.smilebank.ai.kr/kb"
echo ""

# Vercel CLI 설치 확인
if ! command -v vercel &> /dev/null; then
    echo "⚠️  Vercel CLI가 설치되어 있지 않습니다."
    echo "설치 중..."
    npm install -g vercel
fi

# 프로젝트 루트 확인
if [ ! -f "package.json" ]; then
    echo "❌ package.json을 찾을 수 없습니다. 프로젝트 루트에서 실행해주세요."
    exit 1
fi

# 의존성 설치
echo "📦 의존성 설치 중..."
npm install

# 배포 전 체크
echo ""
echo "✅ 배포 전 체크리스트:"
echo "  [ ] public/kb/logo.png 존재 확인"
echo "  [ ] public/kb/icon-192.png 존재 확인"
echo "  [ ] public/kb/icon-512.png 존재 확인"
echo "  [ ] upload/data/kb/KB_*.csv 파일 존재 확인"
echo ""

# Vercel 배포
echo "🚀 Vercel에 배포 중..."
vercel --prod

echo ""
echo "✅ 배포 완료!"
echo "📱 접속 URL: https://www.smilebank.ai.kr/kb"
echo ""
echo "⚠️  도메인 연결이 안 되어 있다면:"
echo "   1. Vercel 대시보드 → Settings → Domains"
echo "   2. 'www.smilebank.ai.kr' 도메인 추가"
echo "   3. DNS 설정 (CNAME 레코드)"
echo ""

