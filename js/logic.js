// 화면이나 저장소에 의존하지 않는 계산 함수 모음

export const MAX_AMOUNT = 100000; // firestore.rules의 validPoints와 같아야 한다
export const MAX_TITLE = 40;
export const MAX_NAME = 10;
export const MAX_COMMENT = 200;

const pad = (n) => String(n).padStart(2, '0');

/** Date를 기기의 현지 날짜 'YYYY-MM-DD'로 바꾼다. */
export function dateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

/** 그 주의 월요일 */
export function weekStart(key) {
  return addDays(key, -((parseKey(key).getDay() + 6) % 7));
}

export function monthStart(key) {
  return `${key.slice(0, 7)}-01`;
}

export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  return dateKey(new Date(y, m - 1 + n, 1)).slice(0, 7);
}

/** 'YYYY-MM'의 첫날과 마지막 날 */
export function monthRange(month) {
  return [`${month}-01`, addDays(`${shiftMonth(month, 1)}-01`, -1)];
}

export function formatDate(key) {
  const d = parseKey(key);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
}

export function pointsFor(rule, result) {
  // 0 - x 로 계산해야 빼는 금액이 0일 때 -0이 되지 않는다.
  return result === 'kept' ? rule.reward : 0 - rule.penalty;
}

/** 금액을 부호와 함께 표시한다. 예: +1,500원 */
export function formatWon(n) {
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n).toLocaleString('ko-KR')}원`;
}

/** 입력 중인 금액에서 숫자만 남기고 콤마를 찍는다. 예: '12500' → '12,500' */
export function groupDigits(text) {
  const digits = String(text).replace(/\D/g, '');
  return digits && Number(digits).toLocaleString('ko-KR');
}

export function sumPoints(records, memberId, from, to) {
  return records
    .filter((r) => r.memberId === memberId && r.date >= from && r.date <= to)
    .reduce((sum, r) => sum + r.points, 0);
}

export function recordId(date, ruleId) {
  return `${date}_${ruleId}`;
}

/** 취소는 관리자라도 자기가 등록한 기록만 할 수 있다. */
export function canCancel(user, record) {
  return Boolean(user) && record.createdBy === user.id;
}

/** 결과와 코멘트는 등록한 본인과 관리자가 고칠 수 있다. */
export function canEdit(user, record) {
  return Boolean(user) && (Boolean(user.admin) || record.createdBy === user.id);
}

/** 입력값을 정리한다. 잘못되면 사용자에게 보여줄 문구로 Error를 던진다. */
export function parseRule({ title, reward, penalty }) {
  const t = String(title).trim();
  if (!t) throw new Error('규칙 이름을 적어 주세요.');
  if (t.length > MAX_TITLE) throw new Error(`규칙 이름은 ${MAX_TITLE}자까지 쓸 수 있어요.`);
  // 콤마와 '원'은 무시하고, 빈칸은 0원으로 본다.
  const toAmount = (v) => Number(String(v).replace(/[,\s원]/g, ''));
  const r = toAmount(reward);
  const p = toAmount(penalty);
  for (const n of [r, p]) {
    if (!Number.isInteger(n) || n < 0 || n > MAX_AMOUNT) {
      throw new Error(`금액은 0원부터 ${MAX_AMOUNT.toLocaleString('ko-KR')}원까지의 정수로 적어 주세요.`);
    }
  }
  if (r === 0 && p === 0) throw new Error('더하는 금액과 빼는 금액 중 하나는 1원 이상이어야 해요.');
  return { title: t, reward: r, penalty: p };
}

/** 최근 날짜 먼저, 같은 날은 늦게 등록한 것 먼저 */
export function byNewest(a, b) {
  return b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
}
