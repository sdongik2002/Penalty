import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, byNewest, canCancel, canEdit, dateKey, formatDate, formatWon, groupDigits, monthRange, parseRule, pointsFor,
  shiftMonth, sumPoints, weekStart,
} from '../js/logic.js';

test('날짜는 현지 시간 기준이다', () => {
  assert.equal(dateKey(new Date(2026, 0, 1, 0, 5)), '2026-01-01');
  assert.equal(formatDate('2026-12-28'), '12월 28일 월요일');
});

test('한 주는 월요일에 시작한다', () => {
  assert.equal(weekStart('2026-12-28'), '2026-12-28'); // 월
  assert.equal(weekStart('2027-01-03'), '2026-12-28'); // 일, 해가 바뀜
});

test('날짜와 달 이동', () => {
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.deepEqual(monthRange('2026-12'), ['2026-12-01', '2026-12-31']);
  assert.deepEqual(monthRange('2027-02'), ['2027-02-01', '2027-02-28']);
});

test('금액 계산과 표시', () => {
  const rule = { reward: 2, penalty: 3 };
  assert.equal(pointsFor(rule, 'kept'), 2);
  assert.equal(pointsFor(rule, 'broken'), -3);
  assert.ok(Object.is(pointsFor({ reward: 1, penalty: 0 }, 'broken'), 0));
  assert.deepEqual([500, 0, -12500].map(formatWon), ['+500원', '0원', '−12,500원']);
});

test('합계는 사람과 기간으로 거른다', () => {
  const records = [
    { memberId: 'a', date: '2026-12-01', points: 5 },
    { memberId: 'a', date: '2026-12-02', points: -2 },
    { memberId: 'a', date: '2026-11-30', points: 100 },
    { memberId: 'b', date: '2026-12-01', points: 100 },
  ];
  assert.equal(sumPoints(records, 'a', '2026-12-01', '2026-12-31'), 3);
});

test('등록한 사람과 관리자만 수정할 수 있다', () => {
  const record = { createdBy: 'mom' };
  assert.equal(canEdit({ id: 'mom' }, record), true);
  assert.equal(canEdit({ id: 'admin', admin: true }, record), true);
  assert.equal(canEdit({ id: 'child1' }, record), false);
  assert.equal(canEdit(null, record), false);
});

test('취소는 자기가 등록한 기록만 할 수 있다', () => {
  const record = { createdBy: 'mom' };
  assert.equal(canCancel({ id: 'mom' }, record), true);
  assert.equal(canCancel({ id: 'dad', admin: true }, record), false);
  assert.equal(canCancel({ id: 'child1' }, record), false);
  assert.equal(canCancel(null, record), false);
});

test('규칙 입력 검사', () => {
  assert.deepEqual(parseRule({ title: ' 숙제 ', reward: '2', penalty: '0' }), { title: '숙제', reward: 2, penalty: 0 });
  assert.deepEqual(parseRule({ title: '정리', reward: '', penalty: '1,000' }), { title: '정리', reward: 0, penalty: 1000 });
  assert.equal(parseRule({ title: '정리', reward: '100,000원', penalty: '0' }).reward, 100000);
  assert.deepEqual(['', '0500', '12500', '1,2345원'].map(groupDigits), ['', '500', '12,500', '12,345']);
  for (const bad of [
    { title: ' ', reward: 1, penalty: 1 },
    { title: 'x'.repeat(41), reward: 1, penalty: 1 },
    { title: 'x', reward: '', penalty: '' },
    { title: 'x', reward: 'abc', penalty: 1 },
    { title: 'x', reward: 1.5, penalty: 1 },
    { title: 'x', reward: -1, penalty: 1 },
    { title: 'x', reward: 100001, penalty: 1 },
    { title: 'x', reward: 0, penalty: 0 },
  ]) assert.throws(() => parseRule(bad));
});

test('최신 기록이 먼저 온다', () => {
  const list = [
    { date: '2026-12-01', createdAt: 9 }, { date: '2026-12-02', createdAt: 1 }, { date: '2026-12-02', createdAt: 2 },
  ];
  assert.deepEqual(list.sort(byNewest).map((r) => r.createdAt), [2, 1, 9]);
});
