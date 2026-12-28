import { firebaseConfig, MEMBERS } from './config.js';
import {
  MAX_COMMENT, MAX_NAME, MAX_TITLE, addDays, byNewest, canCancel, canEdit, dateKey, formatDate, formatWon, groupDigits,
  monthRange, monthStart, parseRule, pointsFor, recordId, shiftMonth, sumPoints, weekStart,
} from './logic.js';

const root = document.getElementById('app');
const toastEl = document.getElementById('toast');
const today = () => dateKey(new Date());

const state = {
  user: null,
  tab: 'home',
  rules: null,
  names: {},
  recent: null, // 이번 주와 이번 달 기록
  viewed: null, // 체크 또는 기록 화면이 보고 있는 기간의 기록
  totals: {},
  day: today(),
  target: 'child1',
  month: today().slice(0, 7),
  filter: 'all',
  loginAs: null,
  stamped: null,
  drafts: {}, // 체크 화면에서 아직 등록하지 않은 입력
};
let store;
let subscriptions = [];
let stopViewed = null;
let startedOn = today();

/* ---------- 공통 도구 ---------- */

// 문자열은 항상 텍스트 노드로 넣으므로 입력값이 HTML로 해석되지 않는다.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

const nameOf = (id) => state.names[id] || MEMBERS.find((m) => m.id === id)?.name || '알 수 없음';
const pointsTag = (n) =>
  h('span', { class: `pt ${n > 0 ? 'plus' : n < 0 ? 'minus' : ''}` }, `${formatWon(n)}`);

let toastTimer;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3500);
}

function errorText(e) {
  switch (e.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return '비밀번호가 맞지 않아요.';
    case 'auth/too-many-requests':
      return '여러 번 틀려서 잠시 막혔어요. 조금 뒤에 다시 해 주세요.';
    case 'auth/network-request-failed':
    case 'unavailable':
      return '인터넷 연결을 확인해 주세요.';
    case 'permission-denied':
      return '저장할 수 없어요. 권한이 없거나 그 사이 다른 가족이 먼저 바꿨어요.';
    case 'resource-exhausted':
      return '오늘 쓸 수 있는 무료 사용량을 넘었어요. 내일 다시 해 주세요.';
    default:
      return `문제가 생겼어요. (${e.code || e.message})`;
  }
}

/** 저장 작업을 실행하고 결과를 알린다. 성공하면 true. */
async function run(action, done) {
  if (!store.demo && !navigator.onLine) {
    toast('인터넷에 연결된 뒤에 다시 해 주세요.');
    return false;
  }
  try {
    await action();
    if (done) toast(done);
    return true;
  } catch (e) {
    console.error(e);
    toast(errorText(e));
    return false;
  }
}

/** 입력창 또는 확인창. submit이 Error를 던지면 창 안에 문구를 보여준다. */
function openDialog({ title, body = [], confirm, danger, submit }) {
  const error = h('p', { class: 'form-error', role: 'alert' });
  const ok = h('button', { class: `btn ${danger ? 'navy' : 'red'}` }, confirm);
  const dialog = h('dialog', { 'aria-label': title },
    h('form', {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        if (ok.disabled) return;
        error.textContent = '';
        ok.disabled = true;
        try {
          if (await submit(new FormData(e.target))) dialog.close();
        } catch (err) {
          error.textContent = err.message;
        }
        ok.disabled = false;
      },
    },
    h('h2', {}, title), body, error,
    h('div', { class: 'dialog-actions' },
      h('button', { type: 'button', class: 'btn ghost', onclick: () => dialog.close() }, '닫기'), ok)));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/* ---------- 데이터 구독 ---------- */

function watchError(e) {
  console.error(e);
  toast(e.code === 'permission-denied'
    ? '데이터를 볼 권한이 없어요. Firebase 보안 규칙 설정을 확인해 주세요.'
    : errorText(e));
}

let totalsTimer;
let totalsRun = 0;
function refreshTotals() {
  clearTimeout(totalsTimer);
  totalsTimer = setTimeout(async () => {
    const current = ++totalsRun;
    try {
      const sums = await Promise.all(MEMBERS.map((m) => store.getTotal(m.id)));
      if (current !== totalsRun || !state.user) return;
      state.totals = Object.fromEntries(MEMBERS.map((m, i) => [m.id, sums[i]]));
      renderQuietly();
    } catch (e) {
      if (state.user) watchError(e);
    }
  }, 400);
}

function stopAll() {
  subscriptions.forEach((stop) => stop());
  subscriptions = [];
  stopViewed?.();
  stopViewed = null;
}

function startAll() {
  stopAll();
  startedOn = today();
  const from = [weekStart(startedOn), monthStart(startedOn)].sort()[0];
  const into = (key) => (value) => { state[key] = value; renderQuietly(); };
  subscriptions = [
    store.watchRules(into('rules'), watchError),
    store.watchNames(into('names'), watchError),
    store.watchRecords(from, '9999-12-31', (records) => {
      state.recent = records;
      refreshTotals();
      renderQuietly();
    }, watchError),
  ];
  watchViewed();
}

function watchViewed() {
  stopViewed?.();
  stopViewed = null;
  state.viewed = null;
  const range = state.tab === 'check' ? [state.day, state.day]
    : state.tab === 'log' ? monthRange(state.month) : null;
  if (range) {
    stopViewed = store.watchRecords(...range, (records) => {
      state.viewed = records;
      renderQuietly();
    }, watchError);
  }
  render();
}

/* ---------- 화면 ---------- */

function loginView() {
  const picked = MEMBERS.find((m) => m.id === state.loginAs);
  return h('main', { class: 'login' },
    h('div', { class: 'seal', 'aria-hidden': 'true' }, h('b', {}, '참'), h('span', {}, '잘했어요')),
    h('h1', {}, '우리집 상벌점'),
    h('p', { class: 'lead' }, '누구인가요?'),
    h('div', { class: 'who' }, MEMBERS.map((m) =>
      h('button', {
        class: `who-btn m-${m.id}`, 'data-k': `who-${m.id}`, 'aria-pressed': String(m.id === state.loginAs),
        onclick: () => {
          if (store.demo) { run(() => store.login(m.id)); return; }
          state.loginAs = m.id;
          render();
          root.querySelector('#pw')?.focus();
        },
      }, m.name))),
    store.demo && h('p', { class: 'note' },
      '체험 모드입니다. 비밀번호 없이 들어갈 수 있고, 기록은 이 기기에만 저장돼요.'),
    picked && h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        const button = e.target.querySelector('.btn');
        button.disabled = true;
        if (!await run(() => store.login(picked.id, e.target.pw.value))) {
          button.disabled = false;
          e.target.pw.select();
        }
      },
    },
    h('input', { class: 'sr', type: 'text', name: 'id', autocomplete: 'username', value: picked.id, tabindex: '-1', 'aria-hidden': 'true', readonly: true }),
    h('label', { for: 'pw' }, `${picked.name} 비밀번호`),
    h('input', { id: 'pw', name: 'pw', type: 'password', autocomplete: 'current-password', required: true }),
    h('button', { class: 'btn red wide' }, '들어가기')));
}

function recordRow(r, { showDate } = {}) {
  return h('li', { class: 'row' },
    h('div', {},
      h('p', { class: 'row-title' }, h('b', { class: `who-name m-${r.memberId}` }, nameOf(r.memberId)), r.ruleTitle),
      h('p', { class: 'row-meta' },
        [showDate && formatDate(r.date), `${nameOf(r.createdBy)} 등록`, r.updatedBy && r.updatedBy !== r.createdBy && `${nameOf(r.updatedBy)} 수정`]
          .filter(Boolean).join(' · ')),
      r.comment && h('p', { class: 'comment' }, r.comment)),
    pointsTag(r.points),
    !showDate && canCancel(state.user, r) && h('button', {
      class: 'link', 'data-k': `del-${r.memberId}-${r.id}`,
      'aria-label': `${nameOf(r.memberId)}, ${r.ruleTitle} 기록 취소`,
      onclick: () => openDialog({
        title: '이 기록을 취소할까요?',
        body: h('p', {}, `${formatDate(r.date)}, ${nameOf(r.memberId)}, ${r.ruleTitle} (${formatWon(r.points)})`),
        confirm: '기록 취소', danger: true,
        submit: () => run(async () => { await store.removeRecord(r); refreshTotals(); }, '취소했어요.'),
      }),
    }, '취소'));
}

function homeView() {
  if (!state.recent) return h('p', { class: 'empty' }, '불러오는 중…');
  const now = today();
  const latest = [...state.recent].sort(byNewest).slice(0, 8);
  return [
    h('h1', {}, '이번 주 금액'),
    h('ul', { class: 'cards' }, MEMBERS.map((m) => {
      const week = sumPoints(state.recent, m.id, weekStart(now), '9999-12-31');
      const month = sumPoints(state.recent, m.id, monthStart(now), '9999-12-31');
      const total = state.totals[m.id];
      return h('li', { class: `card m-${m.id}` },
        h('h2', {}, nameOf(m.id)),
        h('div', { class: `seal ${week < 0 ? 'navy' : week === 0 ? 'blank' : ''}` },
          h('b', { class: ['', 'long', 'longer'][(formatWon(week).length > 6) + (formatWon(week).length > 8)] }, formatWon(week)),
          h('span', {}, week > 0 ? '참 잘했어요' : week < 0 ? '힘내요' : '시작해요')),
        h('dl', {},
          h('div', {}, h('dt', {}, '이번 달'), h('dd', {}, formatWon(month))),
          h('div', {}, h('dt', {}, '전체'), h('dd', {}, total === undefined ? '…' : formatWon(total)))));
    })),
    h('h2', { class: 'section' }, '이번 달 최근 기록'),
    latest.length
      ? h('ul', { class: 'list' }, latest.map((r) => recordRow(r, { showDate: true })))
      : h('p', { class: 'empty' }, '아직 기록이 없어요. 체크에서 첫 도장을 찍어 보세요.'),
  ];
}

function checkView() {
  const setDay = (day) => {
    if (!day || day > today()) return;
    state.day = day;
    watchViewed();
  };
  return [
    h('h1', {}, '규칙 체크'),
    h('div', { class: 'stepper' },
      h('button', { 'data-k': 'prev', 'aria-label': '전날', onclick: () => setDay(addDays(state.day, -1)) }, '‹'),
      h('label', {}, h('span', {}, state.day === today() ? `오늘, ${formatDate(state.day)}` : formatDate(state.day)),
        h('input', {
          type: 'date', 'data-k': 'date', value: state.day, max: today(), 'aria-label': '날짜 고르기',
          onclick: (e) => { try { e.target.showPicker(); } catch { /* 지원하지 않는 브라우저 */ } },
          onchange: (e) => setDay(e.target.value),
        })),
      h('button', { 'data-k': 'next', 'aria-label': '다음 날', disabled: state.day >= today(), onclick: () => setDay(addDays(state.day, 1)) }, '›')),
    h('div', { class: 'chips', role: 'group', 'aria-label': '누구의 기록인가요' }, MEMBERS.map((m) =>
      h('button', {
        class: `chip m-${m.id}`, 'data-k': `t-${m.id}`, 'aria-pressed': String(state.target === m.id),
        onclick: () => { state.target = m.id; render(); },
      }, nameOf(m.id)))),
    !state.rules || !state.viewed ? h('p', { class: 'empty' }, '불러오는 중…')
      : state.rules.length === 0
        ? h('p', { class: 'empty' }, state.user.admin
          ? '아직 규칙이 없어요. 규칙 관리에서 먼저 추가해 주세요.'
          : '아직 규칙이 없어요. 관리자가 추가하면 여기에 나와요.')
        : h('ul', { class: 'rules' }, state.rules.map(checkRow)),
  ];
}

function checkRow(rule) {
  const { day, target } = state;
  const id = recordId(day, rule.id);
  const existing = state.viewed.find((r) => r.memberId === target && r.id === id);
  const locked = existing && !canEdit(state.user, existing);

  // 등록을 누르기 전까지의 입력은 drafts에만 있다.
  const key = `${target}/${id}`;
  const draft = state.drafts[key] || {};
  const edit = (change) => { state.drafts[key] = { ...state.drafts[key], ...change }; };
  const picked = draft.result ?? existing?.result;
  const savedComment = existing?.comment || '';
  const comment = draft.comment ?? savedComment;
  const isDirty = (text) => picked !== existing?.result || text.trim() !== savedComment;

  const choice = (result, label) => {
    const saved = existing?.result === result;
    const on = picked === result;
    const look = on ? (saved ? 'on' : 'picked') : '';
    return h('button', {
      class: `choice ${result} ${look} ${on && saved && state.stamped === key ? 'stamp' : ''}`,
      'data-k': `${result}-${rule.id}`, 'aria-pressed': String(on), disabled: locked,
      // 등록 전에 고른 것을 다시 누르면 선택을 푼다.
      onclick: () => { edit({ result: on ? undefined : result }); render(); },
    }, h('b', {}, label), h('span', {}, formatWon(saved ? existing.points : pointsFor(rule, result))));
  };

  const hint = h('span', {});
  const submit = h('button', { class: 'btn red', 'data-k': `save-${rule.id}`, 'aria-label': `${rule.title} 등록` }, '등록');
  const refresh = (text) => {
    const dirty = isDirty(text);
    submit.disabled = !dirty || Boolean(draft.saving);
    hint.textContent = draft.saving ? '저장하는 중…'
      : dirty && picked ? '등록을 눌러야 저장돼요'
      : existing ? `${nameOf(existing.createdBy)} 등록` : '';
  };
  refresh(comment);

  submit.addEventListener('click', async () => {
    const text = (state.drafts[key]?.comment ?? savedComment).trim();
    if (!picked) {
      toast('지켰어요나 어겼어요를 먼저 골라 주세요.');
      return;
    }
    document.activeElement?.blur();
    edit({ saving: true });
    state.stamped = picked !== existing?.result ? key : null;
    submit.disabled = true;
    const done = await run(async () => {
      if (picked !== existing?.result) {
        await store.setRecord({ date: day, memberId: target, rule, result: picked, existing });
        refreshTotals();
      }
      if (text !== savedComment) await store.setComment({ memberId: target, id }, text);
    }, `${nameOf(target)}, ${picked === 'kept' ? '지켰어요' : '어겼어요'} 등록했어요.`);
    if (done) delete state.drafts[key];
    else if (state.drafts[key]) edit({ saving: false });
    state.stamped = null;
    render();
  });

  return h('li', { class: 'rule' },
    h('h2', {}, rule.title),
    h('div', { class: 'choices' }, choice('kept', '지켰어요'), choice('broken', '어겼어요')),
    locked ? [
      savedComment && h('p', { class: 'comment' }, savedComment),
      h('p', { class: 'row-meta' }, `${nameOf(existing.createdBy)} 등록 · 등록한 사람과 관리자만 바꿀 수 있어요`),
    ] : [
      h('textarea', {
        'data-k': `comment-${rule.id}`, 'aria-label': `${rule.title} 코멘트`, rows: 2, maxlength: MAX_COMMENT,
        placeholder: '코멘트 (안 써도 돼요)', readonly: Boolean(draft.saving),
        oninput: (e) => { edit({ comment: e.target.value }); refresh(e.target.value); },
      }, comment),
      h('div', { class: 'row-meta check-meta' }, hint,
        existing && canCancel(state.user, existing) && h('button', {
          class: 'link', 'data-k': `undo-${rule.id}`, 'aria-label': `${rule.title} 체크 취소`,
          onclick: () => run(async () => {
            await store.removeRecord(existing);
            delete state.drafts[key];
            refreshTotals();
          }, '취소했어요.'),
        }, '체크 취소'),
        submit),
    ]);
}

function logView() {
  const thisMonth = today().slice(0, 7);
  const setMonth = (n) => { state.month = shiftMonth(state.month, n); watchViewed(); };
  const [y, m] = state.month.split('-').map(Number);
  const records = (state.viewed || [])
    .filter((r) => state.filter === 'all' || r.memberId === state.filter).sort(byNewest);
  const days = Map.groupBy ? Map.groupBy(records, (r) => r.date) : records.reduce(
    (map, r) => map.set(r.date, [...(map.get(r.date) || []), r]), new Map());
  return [
    h('h1', {}, '기록'),
    h('div', { class: 'stepper' },
      h('button', { 'data-k': 'prev', 'aria-label': '이전 달', onclick: () => setMonth(-1) }, '‹'),
      h('span', {}, `${y}년 ${m}월`),
      h('button', { 'data-k': 'next', 'aria-label': '다음 달', disabled: state.month >= thisMonth, onclick: () => setMonth(1) }, '›')),
    h('div', { class: 'chips', role: 'group', 'aria-label': '사람별로 보기' },
      [{ id: 'all' }, ...MEMBERS].map(({ id }) => h('button', {
        class: `chip m-${id}`, 'data-k': `f-${id}`, 'aria-pressed': String(state.filter === id),
        onclick: () => { state.filter = id; render(); },
      }, id === 'all' ? '모두' : nameOf(id)))),
    !state.viewed ? h('p', { class: 'empty' }, '불러오는 중…')
      : records.length === 0 ? h('p', { class: 'empty' }, '이 달에는 기록이 없어요.')
        : [...days].map(([day, rows]) => h('section', {},
          h('h2', { class: 'section' }, formatDate(day)),
          h('ul', { class: 'list' }, rows.map((r) => recordRow(r))))),
  ];
}

function ruleDialog(rule) {
  const points = (name, label, value) => h('label', {}, label,
    h('input', {
      name, type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value: groupDigits(value),
      onfocus: (e) => e.target.select(),
      oninput: ({ target }) => {
        // 콤마가 늘거나 줄어도 커서 뒤의 숫자 개수를 유지한다.
        const after = target.value.slice(target.selectionStart).replace(/\D/g, '').length;
        target.value = groupDigits(target.value);
        let pos = target.value.length;
        for (let left = after; left > 0 && pos > 0; pos -= 1) if (/\d/.test(target.value[pos - 1])) left -= 1;
        target.setSelectionRange(pos, pos);
      },
    }));
  openDialog({
    title: rule ? '규칙 수정' : '새 규칙',
    confirm: rule ? '저장' : '추가',
    body: [
      h('label', {}, '규칙 이름',
        h('input', { name: 'title', maxlength: MAX_TITLE, value: rule?.title, placeholder: '예: 숙제 먼저 하고 놀기', autofocus: true })),
      h('div', { class: 'two' },
        points('reward', '지키면 더하기 (원)', rule?.reward ?? 500),
        points('penalty', '어기면 빼기 (원)', rule?.penalty ?? 500)),
      rule && h('p', { class: 'note' }, '이미 등록된 기록의 금액은 바뀌지 않아요.'),
    ],
    submit: (form) => {
      const values = parseRule(Object.fromEntries(form));
      return rule
        ? run(() => store.updateRule(rule.id, values), '규칙을 바꿨어요.')
        : run(() => store.addRule(values), '규칙을 추가했어요.');
    },
  });
}

function manageView() {
  return [
    h('div', { class: 'title-row' }, h('h1', {}, '규칙 관리'),
      h('button', { class: 'btn red', 'data-k': 'add', onclick: () => ruleDialog() }, '규칙 추가')),
    !state.rules ? h('p', { class: 'empty' }, '불러오는 중…')
      : state.rules.length === 0 ? h('p', { class: 'empty' }, '첫 규칙을 추가해 주세요.')
        : h('ul', { class: 'list' }, state.rules.map((rule) => h('li', { class: 'row' },
          h('div', {},
            h('p', { class: 'row-title' }, rule.title),
            h('p', { class: 'row-meta' }, pointsTag(rule.reward), ' / ', pointsTag(0 - rule.penalty))),
          h('button', { class: 'link', 'data-k': `edit-${rule.id}`, 'aria-label': `${rule.title} 수정`, onclick: () => ruleDialog(rule) }, '수정'),
          h('button', {
            class: 'link', 'data-k': `rm-${rule.id}`, 'aria-label': `${rule.title} 제거`,
            onclick: () => openDialog({
              title: '이 규칙을 제거할까요?',
              body: [h('p', {}, h('b', {}, rule.title)), h('p', { class: 'note' }, '체크 화면에서 사라져요. 이미 등록된 기록과 금액은 그대로 남아요.')],
              confirm: '제거', danger: true,
              submit: () => run(() => store.removeRule(rule.id), '규칙을 제거했어요.'),
            }),
          }, '제거')))),
    h('h2', { class: 'section' }, '가족 이름'),
    h('ul', { class: 'list' }, MEMBERS.map((m) => h('li', { class: 'row' },
      h('p', { class: 'row-title' }, h('b', { class: `who-name m-${m.id}` }, nameOf(m.id))),
      h('button', {
        class: 'link', 'data-k': `name-${m.id}`, 'aria-label': `${nameOf(m.id)} 이름 변경`,
        onclick: () => openDialog({
          title: '이름 변경', confirm: '저장',
          body: [
            h('label', {}, '보여줄 이름', h('input', { name: 'name', maxlength: MAX_NAME, value: nameOf(m.id), autofocus: true })),
            h('p', { class: 'note' }, `로그인 화면에는 계속 '${m.name}'(으)로 나와요.`),
          ],
          submit: (form) => {
            const name = form.get('name').trim();
            if (!name) throw new Error('이름을 적어 주세요.');
            return run(() => store.setName(m.id, name), '이름을 바꿨어요.');
          },
        }),
      }, '변경')))),
  ];
}

const TABS = [
  ['home', '홈', homeView],
  ['check', '체크', checkView],
  ['log', '기록', logView],
  ['manage', '규칙 관리', manageView],
];

function appView() {
  const tabs = TABS.filter(([id]) => id !== 'manage' || state.user.admin);
  const view = tabs.find(([id]) => id === state.tab)[2];
  return [
    h('header', {},
      h('span', { class: 'brand' }, '우리집 상벌점'),
      h('span', { class: 'me' }, nameOf(state.user.id)),
      h('button', { class: 'link', 'data-k': 'logout', onclick: () => run(() => store.logout()) }, store.demo ? '사람 바꾸기' : '로그아웃')),
    store.demo && h('p', { class: 'banner' }, '체험 모드: 기록이 이 기기에만 저장돼요.'),
    h('main', {}, view()),
    h('nav', { 'aria-label': '메뉴' }, tabs.map(([id, label]) => h('button', {
      'data-k': `tab-${id}`, 'aria-current': id === state.tab ? 'page' : false,
      onclick: () => {
        // 다른 화면으로 가면 등록하지 않은 입력은 비운다.
        if (id !== state.tab) state.drafts = {};
        state.tab = id;
        if (id === 'check') state.day = today();
        watchViewed();
        window.scrollTo(0, 0);
      },
    }, label))),
  ];
}

function render() {
  renderPending = false;
  const active = root.contains(document.activeElement) ? document.activeElement : null;
  const key = active?.dataset.k;
  const caret = active?.tagName === 'TEXTAREA' ? [active.selectionStart, active.selectionEnd] : null;
  root.replaceChildren(...[state.user ? appView() : loginView()].flat(Infinity).filter(Boolean));
  if (!key) return;
  const next = root.querySelector(`[data-k="${CSS.escape(key)}"]`);
  next?.focus({ preventScroll: true });
  if (caret && next) next.setSelectionRange(...caret);
}

// 코멘트를 쓰는 동안 다시 그리면 한글 조합과 휴대폰 키보드가 끊긴다. 입력이 끝난 뒤로 미룬다.
let renderPending = false;
const isTyping = () => root.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA';
function renderQuietly() {
  if (isTyping()) renderPending = true;
  else render();
}
root.addEventListener('focusout', () => {
  // 입력칸에서 바로 버튼을 누른 경우 그 클릭이 먼저 처리되도록 잠시 기다린다.
  setTimeout(() => { if (renderPending && !isTyping()) render(); }, 400);
});

/* ---------- 시작 ---------- */

async function start() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const emulator = local && new URLSearchParams(location.search).has('emulator');
  if (emulator || firebaseConfig.projectId) {
    const { createFirebaseStore } = await import('./firebase-store.js');
    store = createFirebaseStore(firebaseConfig, { emulator });
  } else {
    const { createDemoStore } = await import('./demo-store.js');
    store = createDemoStore();
  }
  store.onUser((user) => {
    stopAll();
    document.querySelectorAll('dialog').forEach((d) => d.close());
    Object.assign(state, {
      user, tab: 'home', rules: null, names: {}, recent: null, viewed: null, totals: {}, loginAs: null, drafts: {},
    });
    if (user) startAll();
    render();
  });
}

// 홈 화면 앱은 며칠씩 열려 있을 수 있다. 오래 숨어 있다가 돌아오면 최신 화면을 다시 불러온다.
const STALE_MS = 30 * 60 * 1000;
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    return;
  }
  const writing = Object.keys(state.drafts).length > 0 || document.querySelector('dialog');
  if (hiddenAt && Date.now() - hiddenAt > STALE_MS && navigator.onLine && !writing) {
    location.reload();
    return;
  }
  // 자정을 넘겼으면 '오늘'과 집계 기간을 새로 맞춘다.
  if (!state.user || startedOn === today()) return;
  state.day = today();
  state.month = today().slice(0, 7);
  startAll();
});

navigator.serviceWorker?.register('sw.js').catch((e) => console.warn('sw.js 등록 실패', e));

start().catch((e) => {
  console.error(e);
  root.replaceChildren(h('p', { class: 'empty' }, '사이트를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'));
});
