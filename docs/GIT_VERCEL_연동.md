# Git 저장소 + Vercel 연동 가이드

푸시만 하면 자동 배포되도록 설정하는 방법입니다.

---

## 1단계: GitHub에서 새 저장소 만들기

1. **https://github.com** 접속 후 로그인
2. 오른쪽 상단 **+** → **New repository**
3. 설정:
   - **Repository name**: `smilebank` (또는 원하는 이름)
   - **Public** 선택
   - **Add a README file** 체크 해제 (로컬에 이미 코드가 있음)
4. **Create repository** 클릭
5. 생성된 페이지에서 **저장소 URL** 복사  
   예: `https://github.com/내아이디/smilebank.git`

---

## 2단계: 로컬에서 Git 초기화 후 푸시

PowerShell을 **프로젝트 폴더**에서 연 뒤, 아래를 **한 줄씩** 실행하세요.

```powershell
cd E:\project\smilebank
git init
git add .
git commit -m "Initial commit: smilebank + kb-lite"
git branch -M main
git remote add origin https://github.com/내아이디/smilebank.git
git push -u origin main
```

- **`https://github.com/내아이디/smilebank.git`** 부분을 **1단계에서 복사한 URL**로 바꾸세요.
- `git push` 시 GitHub **로그인** 또는 **Personal Access Token** 입력이 필요할 수 있습니다.

---

## 3단계: Vercel에서 Git 저장소 연결

1. **https://vercel.com** 접속 후 로그인
2. **smilebank** 프로젝트 클릭
3. 상단 **Settings** 탭
4. 왼쪽 메뉴에서 **Git** 선택
5. **Connect Git Repository** 클릭
6. **GitHub** 선택 → 권한 허용 후 **smilebank** 저장소 선택
7. **Connect** 완료

- **Production Branch**: `main` (기본값 그대로 두면 됨)
- 연결이 끝나면 "Every push to `main` will trigger a production deployment" 메시지가 보입니다.

---

## 4단계: 동작 확인

1. 로컬에서 아무 파일이나 수정 (예: 주석 한 줄 추가)
2. 커밋 후 푸시:
   ```powershell
   git add .
   git commit -m "Test: auto deploy"
   git push
   ```
3. Vercel 대시보드 → **Deployments** 에서 새 배포가 자동으로 시작되는지 확인
4. 완료되면 Production URL에서 변경 사항 반영 여부 확인

---

## 이후 워크플로우

- **코드/데이터 수정** → **커밋** → **푸시** 만 하면 자동 배포됩니다.
- `npm run deploy:kb` 는 필요할 때만 수동으로 실행하면 됩니다.

```powershell
git add .
git commit -m "KB 시세 데이터 업데이트"
git push
```
