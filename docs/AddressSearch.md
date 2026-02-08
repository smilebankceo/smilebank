# 주소 검색 연동 가이드 (다음/카카오)

## 개요
- 목적: 도로명/지번 검색 및 자동완성, 표준 주소/법정동코드/좌표 확보
- API: 카카오 로컬 REST API, 주소검색/좌표변환 사용

## 준비
- 카카오 개발자 계정, 앱 키(REST)
- 호출 헤더: `Authorization: KakaoAK {REST_API_KEY}`

## 엔드포인트
- 주소검색: `GET https://dapi.kakao.com/v2/local/search/address.json?query={query}`
- 키워드 검색(건물/아파트명): `GET https://dapi.kakao.com/v2/local/search/keyword.json?query={query}`

## 응답 필드 매핑(예)
- `road_address.address_name` → 도로명주소
- `address.address_name` → 지번주소
- `address.b_code` → 법정동코드
- `x`,`y` → 경도/위도

## 저장 권장 필드
- `road_addr`, `jibun_addr`, `bjd_code`, `lat`, `lng`
- 파생: `address_std`(표준화 문자열), `dong`, `ho`(사용자 입력/추출)

## 사용 예 (curl)
```
curl -H "Authorization: KakaoAK {KEY}" "https://dapi.kakao.com/v2/local/search/address.json?query=서울 강남구 역삼동 123"
```

## 요금/쿼터
- 기본 무료 쿼터 존재, 고사용량 시 유료 전환 검토

## 프런트 연동(요약)
- 검색 입력 → 디바운스(300ms) → 자동완성 목록 → 선택 시 표준주소/좌표 저장
- 동·호 입력 분리 컴포넌트 제공
