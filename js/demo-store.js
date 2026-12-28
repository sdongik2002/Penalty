// Firebase 설정 전에 써볼 수 있는 체험용 저장소. 이 브라우저에만 저장된다.
import { MEMBERS } from './config.js';
import { pointsFor, recordId } from './logic.js';

const KEY = 'family-points-demo';

export function createDemoStore() {
  const initial = {
    user: null,
    names: {},
    rules: [
      { id: 'r1', title: '숙제 먼저 하고 놀기', reward: 1000, penalty: 500, createdAt: 1 },
      { id: 'r2', title: '밤 10시 전에 잠자리 들기', reward: 500, penalty: 500, createdAt: 2 },
      { id: 'r3', title: '식사 중 휴대폰 보지 않기', reward: 500, penalty: 1000, createdAt: 3 },
    ],
    records: [],
  };
  let data;
  try { data = JSON.parse(localStorage.getItem(KEY)) || initial; } catch { data = initial; }

  const listeners = new Set();
  const watch = (fn) => {
    listeners.add(fn);
    queueMicrotask(() => listeners.has(fn) && fn());
    return () => listeners.delete(fn);
  };
  const commit = async () => {
    localStorage.setItem(KEY, JSON.stringify(data));
    [...listeners].forEach((fn) => fn());
  };
  const same = (r, memberId, id) => r.memberId === memberId && r.id === id;

  return {
    demo: true,
    onUser: (cb) => {
      let last;
      return watch(() => {
        if (data.user === last) return;
        last = data.user;
        cb(MEMBERS.find((m) => m.id === data.user) || null);
      });
    },
    login: (memberId) => { data.user = memberId; return commit(); },
    logout: () => { data.user = null; return commit(); },
    watchRules: (cb) => watch(() => cb([...data.rules])),
    watchNames: (cb) => watch(() => cb({ ...data.names })),
    watchRecords: (from, to, cb) =>
      watch(() => cb(data.records.filter((r) => r.date >= from && r.date <= to))),
    getTotal: async (memberId) =>
      data.records.filter((r) => r.memberId === memberId).reduce((s, r) => s + r.points, 0),
    setRecord({ date, memberId, rule, result }) {
      const id = recordId(date, rule.id);
      const values = { ruleTitle: rule.title, result, points: pointsFor(rule, result) };
      const old = data.records.find((r) => same(r, memberId, id));
      if (old) Object.assign(old, values, { updatedBy: data.user });
      else {
        data.records.push({
          ...values, id, memberId, date, ruleId: rule.id, createdBy: data.user, createdAt: Date.now(),
        });
      }
      return commit();
    },
    setComment(rec, comment) {
      Object.assign(data.records.find((r) => same(r, rec.memberId, rec.id)), { comment, updatedBy: data.user });
      return commit();
    },
    removeRecord(rec) {
      data.records = data.records.filter((r) => !same(r, rec.memberId, rec.id));
      return commit();
    },
    addRule(rule) {
      const now = Date.now();
      data.rules.push({ ...rule, id: `r${now}`, createdAt: now });
      return commit();
    },
    updateRule(id, rule) {
      Object.assign(data.rules.find((r) => r.id === id), rule);
      return commit();
    },
    removeRule(id) {
      data.rules = data.rules.filter((r) => r.id !== id);
      return commit();
    },
    setName(memberId, name) { data.names[memberId] = name; return commit(); },
  };
}
