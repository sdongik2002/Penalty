// Firebase에 저장하는 실제 저장소. demo-store.js와 같은 함수를 제공한다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  getFirestore, collection, doc, query, where, onSnapshot, addDoc, setDoc, updateDoc, deleteDoc,
  serverTimestamp, getAggregateFromServer, sum, connectFirestoreEmulator,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { MEMBERS, EMAIL_DOMAIN } from './config.js';
import { pointsFor, recordId } from './logic.js';

export function createFirebaseStore(config, { emulator = false } = {}) {
  const app = initializeApp(emulator ? { apiKey: 'demo', projectId: 'demo-family' } : config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  const me = () => auth.currentUser.email.split('@')[0];
  const recordsOf = (memberId) => collection(db, 'members', memberId, 'records');
  const millis = (snap, field) => snap.get(field, { serverTimestamps: 'estimate' })?.toMillis() ?? 0;

  return {
    onUser(cb) {
      return onAuthStateChanged(auth, (u) => {
        const member = u && MEMBERS.find((m) => `${m.id}@${EMAIL_DOMAIN}` === u.email);
        if (u && !member) signOut(auth);
        cb(member || null);
      });
    },
    login: (memberId, password) =>
      signInWithEmailAndPassword(auth, `${memberId}@${EMAIL_DOMAIN}`, password),
    logout: () => signOut(auth),

    watchRules(cb, onError) {
      return onSnapshot(collection(db, 'rules'), (snap) => {
        cb(snap.docs
          .map((d) => ({ ...d.data(), id: d.id, createdAt: millis(d, 'createdAt') }))
          .sort((a, b) => a.createdAt - b.createdAt));
      }, onError);
    },
    watchNames(cb, onError) {
      return onSnapshot(collection(db, 'members'), (snap) => {
        cb(Object.fromEntries(snap.docs.map((d) => [d.id, d.data().name])));
      }, onError);
    },
    /** from~to 기간의 전원 기록. 네 명의 데이터가 모두 도착한 뒤부터 cb를 부른다. */
    watchRecords(from, to, cb, onError) {
      const parts = new Map();
      const stops = MEMBERS.map(({ id: memberId }) =>
        onSnapshot(
          query(recordsOf(memberId), where('date', '>=', from), where('date', '<=', to)),
          (snap) => {
            parts.set(memberId, snap.docs.map((d) => ({
              ...d.data(), id: d.id, memberId, createdAt: millis(d, 'createdAt'),
            })));
            if (parts.size === MEMBERS.length) cb([...parts.values()].flat());
          },
          onError,
        ));
      return () => stops.forEach((stop) => stop());
    },
    /** 전체 금액. 기록을 다 내려받지 않고 서버에서 합계만 받는다. */
    async getTotal(memberId) {
      const snap = await getAggregateFromServer(recordsOf(memberId), { total: sum('points') });
      return snap.data().total;
    },

    setRecord({ date, memberId, rule, result, existing }) {
      const ref = doc(recordsOf(memberId), recordId(date, rule.id));
      const values = { ruleTitle: rule.title, result, points: pointsFor(rule, result) };
      if (existing) {
        return updateDoc(ref, { ...values, updatedBy: me(), updatedAt: serverTimestamp() });
      }
      return setDoc(ref, {
        ...values, date, ruleId: rule.id, createdBy: me(), createdAt: serverTimestamp(),
      });
    },
    setComment: (r, comment) => updateDoc(doc(recordsOf(r.memberId), r.id), {
      comment, updatedBy: me(), updatedAt: serverTimestamp(),
    }),
    removeRecord: (r) => deleteDoc(doc(recordsOf(r.memberId), r.id)),

    addRule: (rule) => addDoc(collection(db, 'rules'), { ...rule, createdAt: serverTimestamp() }),
    updateRule: (id, rule) => updateDoc(doc(db, 'rules', id), rule),
    removeRule: (id) => deleteDoc(doc(db, 'rules', id)),
    setName: (memberId, name) => setDoc(doc(db, 'members', memberId), { name }),
  };
}
