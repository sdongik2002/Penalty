# 가족 상벌점 사이트 설계

2026-12-28 승인. 같은 날 점수를 원 단위 금액으로 변경(DB 필드 이름 points는 유지)

## 목적
가족 4명(관리자, 엄마, 자녀1, 자녀2)이 규칙을 지키면 금액을 더하고 어기면 빼며 각자 휴대폰에서 같은 금액을 본다.

## 결정 사항
- 화면은 GitHub Pages, 로그인과 데이터는 Firebase(Authentication, Firestore)를 쓴다. 빌드 과정은 없다.
- 이름을 고르고 비밀번호로 로그인한다. 내부적으로는 `dad@family.example.com` 같은 가상 이메일을 쓴다.
- 가족 누구나 자신을 포함한 누구에게든 등록할 수 있고 금액에 바로 반영된다.
- 같은 날 같은 규칙도 등록할 때마다 새 기록으로 추가된다.
- 취소는 등록한 사람만 할 수 있다. 화면에서 고치는 기능은 없고, 취소한 뒤 다시 등록한다.
- 규칙 추가, 수정, 제거와 이름 변경은 관리자만 할 수 있다.
- 규칙을 바꾸거나 제거해도 기존 기록은 등록 당시의 규칙 이름과 금액을 유지한다.
- 미래 날짜는 화면에서 고를 수 없다. 한 주는 월요일에 시작한다.

## 데이터
| 경로 | 필드 |
|---|---|
| `rules/{id}` | `title`, `reward`(0~100000원), `penalty`(0~100000원), `createdAt` |
| `members/{memberId}` | `name` (memberId: dad, mom, child1, child2) |
| `members/{memberId}/records/{id}` | `date`, `ruleId`, `ruleTitle`, `result`(kept/broken), `points`, `createdBy`, `createdAt`, `updatedBy`, `updatedAt`, `comment`(선택, 200자) |

기록을 구성원 아래에 두는 이유: 전체 금액을 Firestore 합계 쿼리로 구해, 기록이 쌓여도 무료 한도를 거의 쓰지 않고 별도 색인도 필요 없다.

## 권한
`firestore.rules`가 서버에서 강제한다. 등록된 이메일 4개만 읽을 수 있고, 기록의 금액은 현재 규칙의 금액과 일치해야 하며, 등록자를 다른 사람으로 꾸밀 수 없다.

## 범위 밖
보상 교환, 알림.
