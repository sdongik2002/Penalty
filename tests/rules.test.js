// Firestore 에뮬레이터에서 firestore.rules를 검증한다. 실행: npm run test:rules (firebase-tools 16은 Java 25, 15는 Java 21 필요)
import assert from 'node:assert/strict';
import test, { after, before, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getAggregateFromServer, getDoc, getDocs, serverTimestamp, setDoc, sum, updateDoc,
} from 'firebase/firestore';

let env;
const as = (id) => env.authenticatedContext(`uid-${id}`, { email: `${id}@family.example.com` }).firestore();
const rec = (db, member = 'child1', id = '2026-12-28_r1') => doc(db, 'members', member, 'records', id);
const record = (createdBy, extra = {}) => ({
  date: '2026-12-28', ruleId: 'r1', ruleTitle: '숙제', result: 'kept', points: 2,
  createdBy, createdAt: serverTimestamp(), ...extra,
});
const change = (by, extra = {}) => ({
  ruleTitle: '숙제', result: 'broken', points: -1, updatedBy: by, updatedAt: serverTimestamp(), ...extra,
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-family',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(() => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'rules/r1'), {
    title: '숙제', reward: 2, penalty: 1, createdAt: new Date(),
  }));
});

test('가족이 아니면 아무것도 읽거나 쓸 수 없다', async () => {
  for (const db of [
    env.unauthenticatedContext().firestore(),
    env.authenticatedContext('x', { email: 'stranger@family.example.com' }).firestore(),
    env.authenticatedContext('y', { email: 'dad@other.com' }).firestore(),
    env.authenticatedContext('z').firestore(),
  ]) {
    await assertFails(getDoc(doc(db, 'rules/r1')));
    await assertFails(getDocs(collection(db, 'members')));
    await assertFails(getDocs(collection(db, 'members/child1/records')));
    await assertFails(setDoc(rec(db), record('dad')));
  }
});

test('규칙은 관리자만 추가, 수정, 제거할 수 있다', async () => {
  const rule = { title: '새 규칙', reward: 1, penalty: 0, createdAt: serverTimestamp() };
  for (const id of ['mom', 'child1', 'child2']) {
    const db = as(id);
    await assertSucceeds(getDoc(doc(db, 'rules/r1')));
    await assertFails(setDoc(doc(db, 'rules/new'), rule));
    await assertFails(updateDoc(doc(db, 'rules/r1'), { reward: 5000 }));
    await assertFails(deleteDoc(doc(db, 'rules/r1')));
  }
  const admin = as('dad');
  await assertSucceeds(setDoc(doc(admin, 'rules/new'), rule));
  await assertSucceeds(updateDoc(doc(admin, 'rules/r1'), { reward: 100000 }));
  await assertFails(updateDoc(doc(admin, 'rules/r1'), { reward: 100001 }));
  await assertFails(updateDoc(doc(admin, 'rules/r1'), { reward: 0, penalty: 0 }));
  await assertSucceeds(deleteDoc(doc(admin, 'rules/r1')));
});

test('이름은 관리자만 바꿀 수 있다', async () => {
  await assertFails(setDoc(doc(as('child1'), 'members/child1'), { name: '왕' }));
  await assertSucceeds(setDoc(doc(as('dad'), 'members/child1'), { name: '첫째' }));
  await assertFails(setDoc(doc(as('dad'), 'members/dog'), { name: '멍멍이' }));
});

test('가족 누구나 자신과 남의 기록을 등록할 수 있다', async () => {
  await assertSucceeds(setDoc(rec(as('child1')), record('child1')));
  await assertSucceeds(setDoc(rec(as('child1'), 'mom'), record('child1', { result: 'broken', points: -1 })));
  await assertSucceeds(getAggregateFromServer(collection(as('child2'), 'members/child1/records'), { t: sum('points') }));
});

test('같은 날 같은 규칙도 여러 건 등록할 수 있다', async () => {
  const mine = collection(as('mom'), 'members/child1/records');
  await assertSucceeds(addDoc(mine, record('mom')));
  await assertSucceeds(addDoc(mine, record('mom', { comment: '또 잘했어' })));
  await assertSucceeds(addDoc(collection(as('child2'), 'members/child1/records'), record('child2', { result: 'broken', points: -1 })));
  const all = await getDocs(mine);
  assert.equal(all.size, 3);
  assert.equal(all.docs.reduce((s, d) => s + d.data().points, 0), 3);
});

test('조작된 기록은 거부된다', async () => {
  const db = as('child1');
  await assertFails(setDoc(rec(db), record('mom'))); // 등록자 사칭
  await assertFails(setDoc(rec(db), record('child1', { points: 99 })));
  await assertFails(setDoc(rec(db), record('child1', { result: 'broken' }))); // 어겼는데 더하는 금액
  await assertFails(setDoc(rec(db), record('child1', { ruleTitle: '가짜' })));
  await assertFails(setDoc(rec(db), record('child1', { createdAt: new Date(2020, 1, 1) })));
  await assertFails(setDoc(rec(db), record('child1', { memo: 'x' })));
  await assertFails(setDoc(rec(db), record('child1', { comment: 'x'.repeat(201) })));
  await assertFails(setDoc(rec(db), record('child1', { comment: 1 })));
  await assertFails(setDoc(rec(db, 'child1', '2026-12-28_zz'), record('child1', { ruleId: 'zz' }))); // 없는 규칙
  await assertFails(setDoc(rec(db, 'dog'), record('child1')));
});

test('고치기는 등록한 사람과 관리자, 취소는 등록한 사람만 할 수 있다', async () => {
  await assertSucceeds(setDoc(rec(as('mom')), record('mom')));
  await assertFails(updateDoc(rec(as('child1')), change('child1')));
  await assertFails(setDoc(rec(as('child1')), record('child1'))); // 덮어쓰기
  await assertFails(deleteDoc(rec(as('child1'))));
  await assertSucceeds(updateDoc(rec(as('mom')), change('mom')));
  await assertSucceeds(updateDoc(rec(as('dad')), change('dad')));
  await assertFails(updateDoc(rec(as('dad')), change('mom'))); // 수정자 사칭
  await assertFails(updateDoc(rec(as('mom')), change('mom', { createdBy: 'child1' })));
  await assertFails(deleteDoc(rec(as('dad')))); // 관리자도 남의 기록은 취소할 수 없다
  await assertSucceeds(deleteDoc(rec(as('mom'))));
  await assertSucceeds(setDoc(rec(as('dad')), record('dad')));
  await assertSucceeds(deleteDoc(rec(as('dad'))));
});

test('규칙이 제거된 뒤에도 기록은 남고 취소할 수 있다', async () => {
  await assertSucceeds(setDoc(rec(as('mom')), record('mom')));
  await assertSucceeds(deleteDoc(doc(as('dad'), 'rules/r1')));
  await assertSucceeds(getDoc(rec(as('child1'))));
  await assertSucceeds(deleteDoc(rec(as('mom'))));
});

test('코멘트는 등록한 사람과 관리자만 쓸 수 있다', async () => {
  const comment = (by, extra = {}) => ({ comment: '잘했어', updatedBy: by, updatedAt: serverTimestamp(), ...extra });
  await assertSucceeds(setDoc(rec(as('mom')), record('mom')));
  await assertFails(updateDoc(rec(as('child1')), comment('child1')));
  await assertSucceeds(updateDoc(rec(as('mom')), comment('mom')));
  await assertSucceeds(updateDoc(rec(as('mom')), change('mom'))); // 코멘트가 있어도 결과를 바꿀 수 있다
  await assertFails(updateDoc(rec(as('mom')), comment('mom', { points: 99999 }))); // 금액 끼워넣기
  await assertFails(updateDoc(rec(as('mom')), comment('dad'))); // 수정자 사칭
  await assertFails(updateDoc(rec(as('mom')), comment('mom', { comment: 'x'.repeat(201) })));
  await assertFails(updateDoc(rec(as('mom')), comment('mom', { comment: 1 })));
  await assertSucceeds(deleteDoc(doc(as('dad'), 'rules/r1')));
  await assertSucceeds(updateDoc(rec(as('dad')), comment('dad', { comment: '' }))); // 규칙이 제거된 뒤
});
