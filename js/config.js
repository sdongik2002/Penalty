// Firebase 콘솔 > 프로젝트 설정 > 내 앱 에서 복사한 값을 채워 주세요.
// 이 값들은 공개되어도 되는 식별자입니다. 데이터는 firestore.rules가 보호합니다.
// 비워 두면 이 기기에만 저장되는 체험 모드로 동작합니다.
export const firebaseConfig = {
  apiKey: "AIzaSyAAcV9iWthF1W1kpfdF_oC3P54Qjza62uA",
  authDomain: "demerit-points.firebaseapp.com",
  projectId: "demerit-points",
  appId: '1:171953054991:web:48eaba9a0a9189d65fca7a',
};

// 가족 구성원. id를 바꾸려면 firestore.rules의 목록도 함께 바꿔야 합니다.
// 이 파일은 GitHub에 공개되므로 실제 이름 대신 호칭만 적어 주세요.
// 실제 이름은 로그인 후 '규칙 관리' 화면에서 바꿀 수 있습니다.
export const MEMBERS = [
  { id: 'dad', name: '아빠', admin: true },
  { id: 'mom', name: '엄마' },
  { id: 'child1', name: '공주' },
  { id: 'child2', name: '왕자' },
];

// 로그인용 가상 이메일 주소의 뒷부분 (예: mom@family.example.com)
export const EMAIL_DOMAIN = 'family.example.com';
