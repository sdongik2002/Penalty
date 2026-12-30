# 우리집 상벌점

가족이 규칙을 지키면 정해진 금액(원)을 더하고, 어기면 빼서 함께 보는 모바일용 사이트입니다.

- 가족 누구나 체크 화면의 **지켰어요** 또는 **어겼어요** 목록에서 규칙을 고르고, 원하면 코멘트를 쓴 뒤 **등록**을 누릅니다.
- 목록에는 금액이 있는 규칙만 나옵니다. 예를 들어 더하는 금액이 0원인 규칙은 지켰어요 목록에 없습니다.
- 같은 날 같은 규칙도 등록할 때마다 새 기록으로 추가됩니다.
- 등록한 기록은 본인만 취소할 수 있습니다. 고치려면 취소하고 다시 등록합니다.
- 규칙 추가, 수정, 제거와 가족 이름 변경은 관리자만 할 수 있습니다.

## 처음 설정하기

콘솔의 메뉴 이름과 위치는 조금 다를 수 있습니다.

### 1. Firebase 프로젝트 만들기
1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트를 만듭니다. 무료(Spark) 요금제면 됩니다. Google Analytics는 꺼도 됩니다.
2. 프로젝트 설정 > 내 앱에서 웹 앱(`</>`)을 추가합니다. "Firebase 호스팅"은 선택하지 않습니다.
3. 화면에 나온 `firebaseConfig` 값 중 `apiKey`, `authDomain`, `projectId`, `appId`를 [js/config.js](js/config.js)에 붙여 넣습니다. 이 값들은 공개되어도 됩니다. 데이터는 3번의 보안 규칙이 보호합니다.

### 2. 가족 계정 4개 만들기
**3번보다 먼저, 4개를 모두 만들어 주세요.** 빠진 계정이 있으면 다른 사람이 그 주소로 가입할 수 있습니다.

1. Authentication > 로그인 방법에서 **이메일/비밀번호**를 사용 설정합니다.
2. Authentication > 사용자 > 사용자 추가에서 아래 계정을 만듭니다. 실제 이메일이 아니라 로그인용 아이디이므로 그대로 입력하면 됩니다.

   | 이메일 | 사용자 |
   |---|---|
   | `dad@family.example.com` | 아빠(관리자) |
   | `mom@family.example.com` | 엄마 |
   | `child1@family.example.com` | 자녀1 |
   | `child2@family.example.com` | 자녀2 |

   비밀번호는 사람마다 다르게, 6자 이상으로 정합니다. 특히 관리자 비밀번호는 추측하기 어렵게 정해 주세요.
3. Authentication > 설정 > 사용자 작업에서 **만들기(가입) 사용 설정**을 끕니다. 외부인의 가입을 막습니다.

### 3. 데이터베이스와 보안 규칙
1. Firestore Database에서 데이터베이스를 만듭니다. 위치는 `asia-northeast3`(서울), 모드는 **프로덕션 모드**를 고릅니다.
2. **규칙** 탭의 내용을 모두 지우고 [firestore.rules](firestore.rules)의 내용을 붙여 넣은 뒤 **게시**합니다.

### 4. GitHub Pages에 올리기
1. GitHub에 저장소를 만들고 이 폴더의 파일을 올립니다. 무료 계정에서 Pages를 쓰려면 저장소가 공개(Public)여야 합니다.
2. 저장소의 Settings > Pages에서 Source는 **Deploy from a branch**, Branch는 `main`과 `/ (root)`를 고르고 저장합니다.
3. 잠시 뒤 `https://<GitHub 아이디>.github.io/<저장소 이름>/`에서 열립니다.

저장소는 누구나 볼 수 있으므로 `js/config.js`에는 실제 이름을 쓰지 마세요. 실제 이름은 로그인한 뒤 **규칙 관리 > 가족 이름**에서 바꾸면 Firebase에만 저장됩니다.

### 5. 휴대폰 홈 화면에 추가하기
- **iPhone (Safari):** 공유 버튼 > 홈 화면에 추가
- **Android (Chrome):** 메뉴(⋮) > 홈 화면에 추가

한 번 로그인하면 로그아웃할 때까지 유지됩니다.

## 비밀번호를 잊었을 때
가상 이메일이라 재설정 메일을 받을 수 없습니다. Authentication > 사용자에서 그 계정을 삭제하고 **같은 이메일로 바로 다시 만들어** 주세요. 기록은 그대로 남습니다.

## 내 PC에서 보기와 테스트
```
npm start        # http://localhost:5173 (config.js가 비어 있으면 체험 모드)
npm test         # 금액 계산 테스트
npm install      # 아래 권한 테스트에 필요
npm run test:rules   # 권한 테스트 (firebase-tools와 Java 필요)
```
권한 테스트에는 `firebase-tools`를 따로 설치해야 합니다. 16 버전은 Java 25 이상이 필요합니다. 한국어 Windows에서 테스트가 멈추면 환경 변수 `JAVA_TOOL_OPTIONS`를 `-Duser.language=en`으로 설정해 주세요.
