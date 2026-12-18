# 상담 정보 사전 수집 (consult-intake) — 1단계 MVP

설계사가 고객별 1회용 링크를 만들어 카카오톡으로 보내면, 고객이 모바일에서 3~5분 안에 상담 준비 정보를 입력하는 웹앱입니다.

- 스택: Next.js(웹앱) + Vercel(서울 리전) + 구글 시트(설계사 본인 드라이브) + Gmail 알림
- 개인정보 원칙: 최소수집, 필수·선택·민감 동의 분리, 필드 단위 암호화, 1회용 링크, 자동 파기, 접근 기록

## 1. 확정된 결정 사항 (2026-12-18)

| 항목 | 결정 |
|---|---|
| 계정 / 저장 | 개인 Gmail / 본인 구글 드라이브의 구글 시트 |
| 스택 | 처음부터 웹앱(Next.js + Vercel), 기본 URL(`*.vercel.app`) |
| 화면 표기 | "보험설계사 ○○○" + 연락처만 (회사명·로고·상품명 없음) |
| 준법 | 승인 없이 개인 업무 도구로 사용 → **운영 전 개인정보 처리 방식만 준법 부서에 확인 권장** |
| 1단계 모듈 | 공통 + 화재(매장·주택) + 화재 알릴의무 사전확인 + 태아 |
| 키·몸무게·음주·흡연 | 민감정보 별도 동의 후 선택 입력 |
| 출산예정일·임신주수 | 민감정보 별도 동의 후 수집 |
| 제3자 정보 | 사업주·명의자는 성함·관계만, 가족은 관계·출생연도만 |
| 상세주소 | 모두 선택 입력 |
| 파일 업로드 | 1단계 제외 |
| 링크 | 카톡 수동 복사, 유효기간 기본 7일, 1회 제출 후 만료 |
| 보관 / 파기 | 제출일로부터 180일 → 자동 삭제 + 파기 로그 |
| 알림 | 로그인 계정 메일로 발송, 본문에 개인정보 없음 |
| AI 에이전트 | (2단계) 비식별 요약만 별도 폴더에 저장, 에이전트에는 그 폴더만 공유 |

## 2. 화면 구성

| 경로 | 대상 | 내용 |
|---|---|---|
| `/admin` | 설계사 | 요청 목록(상태 탭·별칭 검색), 새 1회용 링크 생성(모달), 링크 재발급, 제출 내용 열람(오른쪽 서랍), 2단계 확인 후 즉시 파기. 열 때마다 보관기간 경과분 자동 파기 |
| `/admin/logs` | 설계사 | 생성·재발급·제출·열람·파기 기록 |
| `/admin/r/{id}` | 설계사 | 알림 메일 링크 → 목록 + 해당 건 서랍으로 연결 |
| `/f/{token}` | 고객 | 안내 → 동의(요약 + 자세히 보기) → 주제별 단계 입력 → 확인(섹션별 수정) → 완료 |

### UI/UX 기준 (2026-12-18 확정)

- 디자인 방향: 공공 신뢰형(GOV.UK·KRDS 패턴) + 핀테크형 입력 편의(큰 질문 제목, 하단 고정 버튼)
- 토큰: Primary `#1E3A5F`, 선택 배경 `#EEF4FA`/테두리 `#2B5B84`, 본문 17px, 입력창 52px·CTA 54px — `src/app/globals.css`의 `:root`
- 글꼴: Pretendard 상용 한글 서브셋을 자체 제공(`src/app/fonts`, OFL-1.1)
- 입력: 라벨 상단 고정, 선택 항목에만 "(선택)", 생년월일·전화번호는 숫자만 입력하면 자동 서식, 오류는 필드 아래 구체 문구 + 자동 스크롤(입력값 유지)
- 조건부 질문은 부모 질문 바로 아래 들여쓰기로 표시, 반복 항목은 "1건 입력 → 요약 카드" 방식
- 동의: 전체 동의는 필수·선택만 포함, 민감정보는 별도 강조·별도 체크
- 관리자: 링크 원문은 저장하지 않으므로 '복사' 대신 '재발급'(기존 링크 즉시 무효), 파기된 건은 목록에서 사라지고 기록에만 남음, 인쇄 미지원

## 3. 처음 설정하기 (약 30분, 1회)

> 모든 비밀값은 Vercel 환경변수에만 넣습니다. 코드·저장소·카톡에 붙여넣지 마세요.

1. **구글 시트 만들기**: 본인 드라이브에 빈 스프레드시트 생성 → 주소의 `/d/` 뒤 문자열이 `SHEETS_SPREADSHEET_ID`.
   탭(`requests`, `logs`)과 머리글은 앱이 처음 실행될 때 자동으로 만듭니다.
2. **Google Cloud 프로젝트** (console.cloud.google.com, 무료)
   - Google Sheets API 사용 설정
   - 서비스 계정 생성 → 키(JSON) 다운로드 → `base64 -w0 key.json` 결과를 `GOOGLE_SERVICE_ACCOUNT_JSON_BASE64`에 입력 후 **키 파일은 삭제**
   - 1번 시트를 서비스 계정 이메일(`...@...iam.gserviceaccount.com`)에 **편집자**로 공유
   - OAuth 동의 화면(외부, 테스트 사용자에 본인 Gmail) → OAuth 클라이언트 ID(웹) 생성
     - 승인된 리디렉션 URI: `https://<앱주소>/api/auth/callback/google`
     - 값 → `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
3. **Gmail 앱 비밀번호**: 구글 계정 2단계 인증 켠 뒤 '앱 비밀번호' 생성 → `GMAIL_USER`, `GMAIL_APP_PASSWORD`
4. **Vercel**: 이 저장소를 가져오고 Root Directory를 `consult-intake`로 지정 → `.env.example`의 항목을 환경변수로 입력
   - `ENCRYPTION_KEY`, `NEXTAUTH_SECRET`, `CRON_SECRET`: 각각 `openssl rand -base64 32`
   - **`ENCRYPTION_KEY`는 비밀번호 관리자 등에 따로 백업**(분실 시 저장된 데이터 복호화 불가)
   - `STORE_DRIVER=sheets`, `DEV_ADMIN_BYPASS`는 넣지 않음
5. 배포 후 `/admin` 접속 → 본인 구글 계정으로 로그인 → 가상 고객(A고객)으로 링크를 만들어 직접 테스트

## 4. 로컬 개발

```bash
cd consult-intake
npm install
cp .env.example .env.local      # ENCRYPTION_KEY만 채우고 DEV_ADMIN_BYPASS=1, STORE_DRIVER=file
npm run dev                      # http://localhost:3000/admin
npm test                         # 단위 테스트(가상 데이터)
```

개발 모드는 `.data/`(git 제외)에 저장하고, 메일은 `.data/outbox.jsonl`에 기록만 합니다. **실제 고객 정보로 테스트하지 마세요.**

## 5. 모듈 추가 방법 (코드 수정 없음)

`modules/` 폴더에 YAML 파일 1개를 추가하고 배포하면 관리자 화면의 상담 유형과 고객 폼에 반영됩니다.
초안은 `modules/drafts/`(자동차·연금·법인)에 있으며, 상위 폴더로 옮기면 활성화됩니다.

```yaml
id: car                # 영문 고유 id
title: 자동차보험
version: 1             # 문항을 바꾸면 올리기
order: 40              # 표시 순서
description: 관리자 화면 설명
notice: 고객 화면 상단 안내(선택)
sections:
  - title: 차량 정보
    showIf: { field: 앞쪽필드id, equals: 예 }     # 선택: 조건부 섹션
    fields:
      - id: carModel
        label: 차종·연식
        type: text          # text|textarea|tel|email|date|month|number|radio|select|checkbox|yesno|repeat
        required: true      # 필수 동의 항목이 됨. false/생략이면 선택 동의 항목
        sensitive: false    # true면 민감정보 별도 동의 시에만 노출(필수 불가)
        purpose: 보험료 산출 # 수집 목적(필수)
        item: 차종           # 선택: 동의 화면에 보일 짧은 이름
        options: [...]      # radio/select/checkbox
        showIf: { field: hasCar, equals: 예 }
```

동의 문구는 `config/consent.yaml`에서 관리합니다. **문구를 바꾸면 `version`을 올리세요.** 제출 시 버전과 문구 해시가 함께 저장됩니다.

## 6. 보안 설계 요약

| 요건 | 구현 |
|---|---|
| 최소수집 | 주민번호·계좌·카드·증권번호·병력 필드 없음. 정의되지 않은 키는 서버에서 폐기 |
| 동의 | 필수/선택/민감 3단 분리, 미동의 범주의 필드는 화면 비표시 + 서버 폐기, 동의 일시·버전·문구 해시 저장 |
| 링크 | 256비트 랜덤 토큰, 저장은 HMAC만, 유효기간, 1회 제출 후 만료, IP별 요청 제한 |
| 저장 | AES-256-GCM 필드 단위 암호화(키는 환경변수), 시트에는 암호문만 |
| 접근 | 관리자 = 본인 구글 계정 1개만(이메일 인증 확인), 열람·파기 기록 |
| 전송·노출 | HTTPS(HSTS), Referrer 차단, 검색 차단, 캐시 금지, 메일·로그·URL 쿼리에 개인정보 없음 |
| 파기 | 매일 03:00(KST) 크론 + 관리자 화면 진입 시 이중 실행, 미제출 만료 링크는 만료 7일 후 정리 |
