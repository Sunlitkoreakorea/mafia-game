import * as C from './core.js?v=1';
import { KILL, EXEC, SAVE, ARMOR } from './causes.js?v=3';
import * as fx from './fx.js?v=4';
const { fx: FX } = fx;

const { esc } = C;
const COL = 'mafia', MIN = 4, MAX = 15;
const ROLE = {
  mafia: '마피아', spy: '스파이', police: '경찰', doctor: '의사', soldier: '군인', reporter: '기자',
  politician: '정치인', medium: '영매', lover: '연인', thug: '건달', clown: '광대', citizen: '시민'
};
const EXTRA = ['soldier', 'reporter', 'politician', 'medium', 'lover', 'thug', 'spy', 'clown'];
const NIGHT_NEWS = ['kill', 'save', 'none', 'armor', 'report', 'threat'];
const app = document.getElementById('app');
const NAME_KEY = 'mafia-name', V3_KEY = 'mafia-3d';

const st = {
  me: null, R: null, code: '', key: '',
  role: null, myAct: null, team: null,
  msgs: { chat: [], mchat: [], lchat: [], gchat: [] },
  hostActs: {}, hostTeam: null, hidden: null, cause: {},
  subs: {}, retry: {}, done: new Set(), hold: false
};

const params = new URLSearchParams(location.search);
if (C.EMU) window.__st = st;

/* ---------- 시작 ---------- */

boot();

async function boot() {
  app.innerHTML = '<p class="dim pad">연결 중</p>';
  try {
    st.me = await C.signIn();
  } catch (e) {
    return home(C.errText(e));
  }
  const code = (params.get('r') || '').toUpperCase();
  if (C.CODE_RE.test(code)) {
    try {
      const seat = await C.hasSeat(COL, code, st.me);
      if (seat) {
        await C.joinRoom(COL, code, st.me, seat.name, MAX);
        return enter(code);
      }
    } catch (e) { /* 방이 없어졌으면 첫 화면으로 */ }
  }
  home('', code);
}

function setUrl(code) {
  const q = new URLSearchParams(location.search);
  if (code) q.set('r', code); else q.delete('r');
  const s = q.toString().replace(/emu=(&|$)/, 'emu$1');
  history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
}
const inviteLink = () => location.origin + location.pathname + '?r=' + st.code + (C.EMU ? '&emu' : '');

function theme(t) { document.body.className = t; }

/* ---------- 첫 화면 ---------- */

function home(err = '', code = '') {
  st.key = 'home';
  theme('night');
  if (V) V.unmount();
  const name = localStorage.getItem(NAME_KEY) || '';
  app.innerHTML = `
    <section class="home">
      <h1>마피아</h1>
      <label class="field"><span>이름</span>
        <input id="name" maxlength="12" autocomplete="off" value="${esc(name)}"></label>
      <div class="join">
        <input id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false"
          placeholder="방 코드" value="${esc(code)}">
        <button class="btn" data-act="join">입장</button>
      </div>
      <button class="btn line" data-act="create">방 만들기</button>
      <p class="err" id="err">${esc(err)}</p>
    </section>`;
  const codeIn = document.getElementById('code');
  codeIn.addEventListener('input', () => {
    const v = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (v !== codeIn.value) codeIn.value = v;
  });
  codeIn.addEventListener('keydown', e => { if (e.key === 'Enter') doJoin(); });
  document.getElementById('name').focus();
}

function readName() {
  const n = document.getElementById('name').value.trim().replace(/\s+/g, ' ');
  if (!n) { showErr('이름을 적어 주세요'); return null; }
  localStorage.setItem(NAME_KEY, n);
  return n;
}
function showErr(t) { const e = document.getElementById('err'); if (e) e.textContent = t; }

let homeBusy = false;
async function doCreate() {
  if (homeBusy || !st.me) return;
  const name = readName(); if (!name) return;
  homeBusy = true; showErr('');
  try {
    const set = { mafia: 1, police: true, doctor: true, night: 40, day: 120, vote: 30, reveal: false };
    EXTRA.forEach(k => { set[k] = false; });
    const code = await C.createRoom(COL, st.me, name, {
      set, order: [], d: 0, alive: {}, until: 0, news: [], res: null, muted: null
    });
    enter(code);
  } catch (e) { showErr(C.errText(e)); }
  homeBusy = false;
}

async function doJoin() {
  if (homeBusy || !st.me) return;
  const name = readName(); if (!name) return;
  const code = document.getElementById('code').value.trim().toUpperCase();
  if (!C.CODE_RE.test(code)) return showErr('방 코드 4자리를 확인해 주세요');
  homeBusy = true; showErr('');
  try {
    await C.joinRoom(COL, code, st.me, name, MAX);
    enter(code);
  } catch (e) { showErr(C.errText(e)); }
  homeBusy = false;
}

/* ---------- 방 ---------- */

function enter(code) {
  st.code = code;
  st.key = '';
  st.hidden = null;
  st.done.clear();
  setUrl(code);
  st.R = C.watchRoom(COL, code, st.me, onChange, e => toast(C.errText(e)), () => leftRoom('방에서 내보내졌습니다'));
  sub('chat', 'chat', () => C.onSnapshot(
    C.query(C.collection(C.db, COL, code, 'chat'), C.orderBy('at'), C.limitToLast(80)),
    s => { st.msgs.chat = s.docs.map(d => d.data()); fillChat('chat'); }, e => console.error('chat', e.code)));
}

function leftRoom(msg = '') {
  Object.keys(st.subs).forEach(k => sub(k, null));
  st.R = null;
  st.role = st.myAct = st.team = st.hostTeam = null;
  st.msgs = { chat: [], mchat: [], lchat: [], gchat: [] };
  st.hostActs = {};
  setUrl('');
  home(msg, '');
}

// 키가 바뀔 때만 다시 구독한다. 키가 null이면 구독을 끊는다.
function sub(name, key, make) {
  const cur = st.subs[name];
  if (cur && cur.key === key) return;
  if (cur) cur.off();
  delete st.subs[name];
  if (key !== null && make) st.subs[name] = { key, off: make() };
}

// 이번 판 메시지만 받는 채팅 구독
function chatSub(kind, n) {
  return () => C.onSnapshot(
    C.query(C.collection(C.db, COL, st.code, kind), C.orderBy('at'), C.limitToLast(n)),
    s => { const r = room(); st.msgs[kind] = s.docs.map(d => d.data()).filter(m => r && m.g === r.g); fillChat(kind); },
    e => {
      // 방장 화면은 저장이 끝나기 전에 바뀐 상태를 먼저 보므로 한발 일찍 붙었다가 거절될 수 있다. 잠시 뒤 다시 붙인다.
      console.error(kind, e.code);
      const n = (st.retry[kind] || 0) + 1;
      st.retry[kind] = n;
      delete st.subs[kind];
      if (n <= 3) setTimeout(onChange, 1200 * n);
    });
}

const R = () => st.R;
const room = () => st.R && st.R.room;
const P = () => (st.R ? st.R.players : {});
const nameOf = u => (P()[u] ? P()[u].name : '나간 사람');
const isOut = u => !P()[u] || P()[u].out;
const amHost = () => !!st.R && st.R.isHost();
const inGame = () => (room().order || []).includes(st.me);
const isAlive = (r, u) => !!(r.alive && r.alive[u]);
const aliveList = r => r.order.filter(u => isAlive(r, u));
const myRole = () => (st.role && st.role.g === room().g ? st.role : null);
const cur = (x, r) => x && x.g === r.g && x.d === r.d;
const mafiaSide = ro => !!ro && (ro.role === 'mafia' || (ro.role === 'spy' && !!ro.joined));
const playing = r => r.phase !== 'lobby' && inGame();
const ghost = r => playing(r) && r.phase !== 'end' && !isAlive(r, st.me);

function onChange() {
  const r = room();
  // 방장이 시작을 저장하는 동안에는 새 구독을 붙이지 않는다 (저장이 끝난 뒤 붙인다)
  if (r && st.R && !st.hold) {
    const ref = (...p) => C.doc(C.db, COL, st.code, ...p);
    const on = playing(r);
    const g = `${r.g}`;
    sub('role', on ? g : null, () => C.onSnapshot(ref('roles', st.me),
      s => { st.role = s.exists() ? s.data() : null; onChange(); }, e => console.error('role', e.code)));
    sub('act', on ? g : null, () => C.onSnapshot(ref('acts', st.me),
      s => { st.myAct = s.exists() ? s.data() : null; render(); }, e => console.error('act', e.code)));
    const ro = on ? myRole() : null;
    sub('team', ro && ro.role === 'mafia' ? g : null, () => C.onSnapshot(ref('team', 'm'),
      s => { st.team = s.exists() ? s.data() : null; render(); }, e => console.error('team', e.code)));
    sub('mchat', mafiaSide(ro) ? g : null, chatSub('mchat', 60));
    sub('lchat', ro && ro.role === 'lover' ? g : null, chatSub('lchat', 60));
    sub('gchat', ghost(r) ? g : null, chatSub('gchat', 60));
    const host = amHost() && r.phase !== 'lobby';
    sub('hacts', host ? g : null, () => C.onSnapshot(C.collection(C.db, COL, st.code, 'acts'), s => {
      const a = {};
      s.forEach(d => { a[d.id] = d.data(); });
      st.hostActs = a;
      direct();
    }, e => toast(C.errText(e))));
    sub('hteam', host ? g : null, () => C.onSnapshot(ref('team', 'm'),
      s => { st.hostTeam = s.exists() ? s.data() : null; }, e => console.error('team', e.code)));
  }
  render();
  direct();
}

/* ---------- 그리기 ---------- */

function render() {
  if (!st.R) return;
  const r = room();
  if (!r) {
    if (st.key !== 'wait') { st.key = 'wait'; app.innerHTML = '<p class="dim pad">방을 불러오는 중</p>'; }
    return;
  }
  theme(r.phase === 'day' || r.phase === 'vote' ? 'day' : 'night');
  scenes(r);
  const ro = myRole();
  const alive = isAlive(r, st.me);
  const key = [r.phase, r.g, r.d, ro ? ro.role : '-', ro && ro.joined ? 'J' : '', ro && ro.used ? 'U' : '',
    alive ? 'A' : 'D', r.muted === st.me ? 'M' : '', v3() ? '3' : ''].join(':');
  if (key !== st.key) {
    st.key = key;
    // 단계가 바뀌면 맨 위부터 보이게
    const ph = `${r.phase}:${r.g}:${r.d || 0}`;
    if (st.ph !== ph) { st.ph = ph; scrollTo(0, 0); }
    app.innerHTML = bar() + ({ lobby: lobbyHtml, night: nightHtml, day: dayHtml, vote: voteHtml, end: endHtml }[r.phase] || (() => ''))(r);
    bindHold();
    app.querySelectorAll('.chat input').forEach(inp => inp.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) sendChat(inp.dataset.kind);
    }));
    Object.keys(st.msgs).forEach(fillChat);
    mountVillage();
  }
  fill(r);
  feedVillage();
}

function bar() {
  return `<header class="bar">
    <span class="brand">마피아</span>
    <button class="chip ghost${v3() ? ' on' : ''}" data-act="3d" aria-pressed="${v3()}">3D</button>
    <button class="chip ghost${FX.sound() ? ' on' : ''}" data-act="sound" aria-pressed="${FX.sound()}">소리</button>
    <button class="chip ghost${FX.scenes() ? ' on' : ''}" data-act="scene" aria-pressed="${FX.scenes()}">연출</button>
    <button class="chip" data-act="copy" title="초대 링크 복사">${esc(st.code)}</button>
    <button class="chip ghost" data-act="leave">나가기</button>
  </header>`;
}

function setFill(name, html) {
  const el = app.querySelector(`[data-fill="${name}"]`);
  if (el && el.__html !== html) { el.innerHTML = html; el.__html = html; }
}

function fill(r) {
  const f = { lobby: fillLobby, night: fillNight, day: fillDay, vote: fillVote, end: fillEnd }[r.phase];
  if (f) f(r);
  tick();
}

/* 3D 마을 */

let V = null, vLoad = null;
const v3 = () => localStorage.getItem(V3_KEY) !== 'off';
const stage = () => (v3() ? '<div class="stage" data-stage></div>' : '');

async function mountVillage() {
  if (!app.querySelector('[data-stage]')) { if (V) V.unmount(); return; }
  if (!vLoad) {
    vLoad = import('./village.js?v=3').then(m => m.createVillage()).catch(e => { console.error('village', e); return null; });
  }
  const v = await vLoad;
  const slot = app.querySelector('[data-stage]');
  if (!v) { if (slot) slot.remove(); return; }
  V = v;
  if (C.EMU) window.__v = v;
  if (slot) { V.mount(slot); feedVillage(); }
}

function feedVillage() {
  const r = room();
  if (!V || !r || !app.querySelector('[data-stage]')) return;
  const lobby = r.phase === 'lobby';
  const ids = lobby ? R().active() : r.order;
  const votes = {};
  if (r.phase === 'vote') aliveList(r).forEach(u => { const t = votedNow(r, u); if (t && t !== 'skip') votes[t] = (votes[t] || 0) + 1; });
  let event = null;
  const n = r.news || [];
  if (r.phase === 'day') {
    const k = n.find(x => x.d === r.d && x.k === 'kill');
    if (k) event = { key: `k${r.g}:${r.d}`, type: 'kill', u: k.u };
  } else if (r.phase === 'night' || r.phase === 'end') {
    const x = n.filter(y => y.k === 'exec').pop();
    if (x && (r.phase === 'end' || x.d === r.d - 1)) event = { key: `x${r.g}:${x.d}`, type: 'exec', u: x.u };
  }
  V.update({
    phase: r.phase,
    houses: ids.map(u => ({ u, name: nameOf(u), alive: lobby || isAlive(r, u), me: u === st.me })),
    votes, event: FX.busy() ? null : event
  });
}

/* 사건 영상과 소리 */

FX.onIdle(() => feedVillage());

function scenes(r) {
  const now = { code: st.code, g: r.g, phase: r.phase, d: r.d || 0 };
  const L = st.lastPh;
  const was = L && L.code === st.code && (L.g === r.g || L.phase === 'lobby') ? L : null;
  st.lastPh = now;
  fx.bgm({ lobby: 'mafia-day', night: 'mafia-night', day: 'mafia-day', vote: 'mafia-day' }[r.phase] || null);
  if (!st.pre) {
    st.pre = true;
    FX.preload(['mafia-start', 'mafia-night', 'mafia-killed', 'mafia-calm', 'mafia-exec', 'mafia-mwin', 'mafia-cwin', 'mafia-clown']);
  }
  if (!was || (was.phase === r.phase && was.d === now.d)) return;
  const n = r.news || [], seed = `${st.code}:${r.g}:${now.d}`;
  const find = (k, d) => n.find(x => x.k === k && x.d === d);
  const execAt = d => {
    const x = find('exec', d);
    if (x) fx.play({ ev: 'mafia-exec', seed, title: nameOf(x.u), sub: EXEC[x.c] || '처형', line: 'mafia-exec' });
    return x;
  };
  if (was.phase === 'lobby' && r.phase === 'night') return fx.play({ ev: 'mafia-start', seed, title: '밤 1', line: 'mafia-start', after: 'mafia-night' });
  if (was.phase === 'night' && r.phase === 'day') {
    const k = find('kill', now.d);
    if (k) return fx.play({ ev: 'mafia-killed', seed, title: nameOf(k.u), sub: KILL[k.c] || '사망', line: 'mafia-killed' });
    return fx.play({ ev: 'mafia-calm', seed, title: `낮 ${now.d}`, sub: '아무도 죽지 않았습니다', line: 'mafia-calm' });
  }
  if (was.phase === 'day' && r.phase === 'vote') return fx.voice('mafia-vote');
  if (was.phase === 'vote' && r.phase === 'night') {
    if (execAt(now.d - 1)) return fx.voice('mafia-night', 4.6);
    const im = find('immune', now.d - 1);
    return fx.play({ ev: 'mafia-night', seed, title: `밤 ${now.d}`, sub: im ? `${nameOf(im.u)}, 정치인이라 처형을 피함` : '처형 없음', line: 'mafia-novote', after: 'mafia-night' });
  }
  if (r.phase === 'end' && r.res) {
    if (was.phase === 'vote') execAt(now.d);
    if (was.phase === 'night') {
      const k = find('kill', now.d);
      if (k) fx.play({ ev: 'mafia-killed', seed, title: nameOf(k.u), sub: KILL[k.c] || '사망', line: 'mafia-killed' });
    }
    const w = r.res.win;
    fx.play({ ev: { mafia: 'mafia-mwin', citizen: 'mafia-cwin', clown: 'mafia-clown' }[w] || 'mafia-cwin', seed,
      title: { mafia: '마피아 승리', citizen: '시민 승리', clown: '광대 승리' }[w] || '', line: { mafia: 'mafia-mwin', citizen: 'mafia-cwin', clown: 'mafia-clown' }[w] });
  }
}

/* 남은 시간 */

function tick() {
  const r = room();
  const el = app.querySelector('[data-timer]');
  if (!r || !el) return;
  const left = Math.max(0, Math.ceil((r.until - R().now()) / 1000));
  const t = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  if (el.textContent !== t) el.textContent = t;
  el.classList.toggle('low', left <= 10);
}
setInterval(() => { if (st.R) { tick(); direct(); } }, 500);

/* 채팅 */

function chatHtml(kind, can, hint) {
  return `<div class="chat ${kind}">
    <div class="log" data-log="${kind}"></div>
    ${can ? `<div class="send"><input data-kind="${kind}" maxlength="200" autocomplete="off" placeholder="${esc(hint)}">
      <button data-act="send" data-kind="${kind}">보내기</button></div>` : ''}
  </div>`;
}

function fillChat(kind) {
  const log = app.querySelector(`[data-log="${kind}"]`);
  if (!log) return;
  const r = room();
  // 게임 중에는 이번 판 대화만 보인다
  const list = kind !== 'chat' ? st.msgs[kind]
    : (r && r.phase !== 'lobby' ? st.msgs.chat.filter(m => m.g === r.g) : st.msgs.chat);
  const near = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const html = list.map(m =>
    `<p class="${m.u === st.me ? 'mine' : ''}"><b>${esc(m.n)}</b>${esc(m.t)}</p>`).join('') || '<p class="dim">조용합니다</p>';
  if (log.__html === html) return;
  log.innerHTML = html;
  log.__html = html;
  if (near || !log.__seen) log.scrollTop = log.scrollHeight;
  log.__seen = true;
}

async function sendChat(kind) {
  const inp = app.querySelector(`.chat input[data-kind="${kind}"]`);
  const r = room();
  if (!inp || !r) return;
  const t = inp.value.trim();
  if (!t) return;
  inp.value = '';
  try {
    await C.addDoc(C.collection(C.db, COL, st.code, kind), {
      u: st.me, n: nameOf(st.me).slice(0, 12), t: t.slice(0, 200), at: C.serverTimestamp(), g: r.g
    });
  } catch (e) { inp.value = t; toast(C.errText(e)); }
}

/* 대기실 */

function lobbyHtml() {
  return `<section class="lobby">
    ${stage()}
    <div class="bigcode"><span>${esc(st.code)}</span><button class="chip" data-act="copy">초대 링크 복사</button></div>
    <h2 class="label" data-fill="count"></h2>
    <ul class="people" data-fill="people"></ul>
    <div data-fill="settings"></div>
    <div class="foot" data-fill="start"></div>
    <h2 class="label">채팅</h2>
    ${chatHtml('chat', true, '메시지')}
  </section>`;
}

function rulesProblem(r, n) {
  const s = r.set;
  const need = s.mafia + (s.police ? 1 : 0) + (s.doctor ? 1 : 0)
    + EXTRA.reduce((a, k) => a + (s[k] ? (k === 'lover' ? 2 : 1) : 0), 0);
  if (n < MIN) return `${MIN}명부터 시작`;
  if ((s.mafia + (s.spy ? 1 : 0)) * 2 >= n) return '마피아가 너무 많습니다';
  if (need > n) return '사람이 모자랍니다';
  return '';
}

function fillLobby(r) {
  const act = R().active();
  setFill('count', `참가자 ${act.length}`);
  setFill('people', act.map(u => `<li>
      <span class="nm">${esc(nameOf(u))}</span>
      ${u === r.host ? '<span class="tag">방장</span>' : ''}
      ${u === st.me ? '<span class="tag dim">나</span>' : ''}
      ${amHost() && u !== st.me ? `<button class="kick" data-act="kick" data-u="${u}" aria-label="내보내기">×</button>` : ''}
    </li>`).join(''));
  const s = r.set, host = amHost();
  const step = (k, v, lo, hi, by, fmt) => `<div class="row"><span>${{ mafia: '마피아', night: '밤', day: '낮 토론', vote: '투표' }[k]}</span>
    ${host ? `<div class="stepper"><button data-act="step" data-k="${k}" data-d="${-by}" data-lo="${lo}" data-hi="${hi}" ${v <= lo ? 'disabled' : ''}>−</button>
      <b>${fmt(v)}</b><button data-act="step" data-k="${k}" data-d="${by}" data-lo="${lo}" data-hi="${hi}" ${v >= hi ? 'disabled' : ''}>+</button></div>`
      : `<b class="ro">${fmt(v)}</b>`}</div>`;
  const sw = (k, label, on = '있음', off = '없음') => `<div class="row"><span>${label}</span>
    ${host ? `<button class="switch${s[k] ? ' on' : ''}" data-act="toggle" data-k="${k}" role="switch" aria-checked="${!!s[k]}"><i></i></button>`
      : `<b class="ro">${s[k] ? on : off}</b>`}</div>`;
  const sec = v => (v >= 60 ? `${Math.floor(v / 60)}분${v % 60 ? ' ' + (v % 60) + '초' : ''}` : `${v}초`);
  const extras = EXTRA.filter(k => s[k]).map(k => ROLE[k] + (k === 'lover' ? ' 2명' : ''));
  setFill('settings', `<div class="rows">
    ${step('mafia', s.mafia, 1, 4, 1, v => `${v}명`)}
    ${sw('police', '경찰')}
    ${sw('doctor', '의사')}
    ${step('night', s.night, 20, 120, 10, sec)}
    ${step('day', s.day, 30, 300, 30, sec)}
    ${step('vote', s.vote, 15, 90, 15, sec)}
    ${sw('reveal', '죽으면 직업 공개', '공개', '비공개')}
  </div>
  ${host
    ? `<h2 class="label">추가 직업</h2><div class="rows">${EXTRA.map(k => sw(k, `<span class="role ${k}">${ROLE[k]}</span>${k === 'lover' ? ' <span class="dim">2명</span>' : ''}`)).join('')}</div>`
    : `<div class="rows"><div class="row"><span>추가 직업</span><b class="ro">${extras.length ? extras.join(', ') : '없음'}</b></div></div>`}`);
  const prob = rulesProblem(r, act.length);
  setFill('start', host
    ? `<button class="btn" data-act="start" ${prob ? 'disabled' : ''}>${prob || '시작'}</button>`
    : '<p class="dim center">대기 중</p>');
}

/* 직업 카드: 누르고 있는 동안만 보인다 */

function cardHtml(r) {
  if (!inGame()) return '<div class="card spect"><span>관전 중</span></div>';
  return `<div class="card${isAlive(r, st.me) ? '' : ' dead'}" data-hold tabindex="0">
    <div class="inner">
      <div class="back"><span>길게 눌러 직업 확인</span></div>
      <div class="face" data-fill="face"></div>
    </div>
  </div>`;
}

function roleNote(ro) {
  const list = (xs, f) => (xs || []).map(f).join('<br>');
  switch (ro.role) {
    case 'mafia': return ro.mates.length ? `동료 ${ro.mates.map(u => esc(nameOf(u))).join(', ')}` : '동료 없음';
    case 'police': return list(ro.checks, c => `${esc(nameOf(c.t))} ${c.m ? '<b class="red">마피아</b>' : '시민 편'}`);
    case 'doctor': return '밤마다 한 명을 살림';
    case 'soldier': return ro.used ? '방탄복을 이미 썼음' : '습격을 한 번 버팀';
    case 'reporter': return ro.used ? '특종을 이미 냈음' : '한 번, 고른 사람의 직업을 아침에 공개';
    case 'politician': return '투표로 처형되지 않음, 내 표는 2표';
    case 'medium': return list(ro.checks, c => `${esc(nameOf(c.t))} ${ROLE[c.role]}`) || '밤마다 죽은 사람 한 명의 직업 확인';
    case 'lover': return `연인 ${ro.mates.map(u => esc(nameOf(u))).join(', ')}`;
    case 'thug': return '고른 사람은 다음 날 투표 못 함';
    case 'spy': return (ro.joined ? '<b class="red">마피아와 합류함</b><br>' : '마피아 편, 마피아를 찾으면 합류<br>')
      + list(ro.checks, c => `${esc(nameOf(c.t))} ${ROLE[c.role]}`);
    case 'clown': return '투표로 처형되면 혼자 승리';
    default: return '';
  }
}

function faceHtml() {
  const ro = myRole();
  if (!ro) return '<span class="dim">받는 중</span>';
  const note = roleNote(ro);
  return `<span class="role ${ro.role}">${ROLE[ro.role]}</span>${note ? `<small>${note}</small>` : ''}`;
}

function bindHold() {
  const c = app.querySelector('[data-hold]');
  if (!c) return;
  const on = e => { e.preventDefault(); c.classList.add('open'); };
  const off = () => { c.classList.remove('open'); c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); };
  c.addEventListener('pointerdown', on);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => c.addEventListener(ev, off));
  // 누른 채 움직이면 카드가 따라 기운다
  c.addEventListener('pointermove', e => {
    const b = c.getBoundingClientRect();
    c.style.setProperty('--ry', `${((e.clientX - b.left) / b.width - 0.5) * 14}deg`);
    c.style.setProperty('--rx', `${-((e.clientY - b.top) / b.height - 0.5) * 14}deg`);
  });
  c.addEventListener('contextmenu', e => e.preventDefault());
  c.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); c.classList.add('open'); } });
  c.addEventListener('keyup', off);
  c.addEventListener('blur', off);
}

function headHtml(title) {
  return `<div class="head"><h1>${title}</h1><span class="timer" data-timer></span></div>`;
}

/* 밤 */

function nightAction(r) {
  const ro = myRole();
  if (!inGame()) return null;
  if (!isAlive(r, st.me)) return null;
  if (!ro) return { title: '', list: [] };
  const alive = aliveList(r);
  const others = alive.filter(u => u !== st.me);
  const dead = r.order.filter(u => !isAlive(r, u));
  switch (ro.role) {
    case 'mafia': return { title: '죽일 사람', list: others.filter(u => !ro.mates.includes(u)) };
    case 'doctor': return { title: '살릴 사람', list: alive };
    case 'police': return { title: '조사할 사람', list: others };
    case 'reporter': if (!ro.used) return { title: '특종 낼 사람', list: others }; break;
    case 'medium': if (dead.length) return { title: '불러낼 사람', list: dead }; break;
    case 'thug': return { title: '협박할 사람', list: others };
    case 'spy': return { title: '알아볼 사람', list: others.filter(u => !(ro.mates || []).includes(u)) };
  }
  return { title: '의심 가는 사람', list: others };
}

function nightHtml(r) {
  const ro = myRole();
  const a = nightAction(r);
  const alive = isAlive(r, st.me);
  const killer = ro && ro.role === 'mafia' && alive;
  return `<section class="play">
    ${headHtml(`밤 ${r.d}`)}
    ${stage()}
    <div class="news" data-fill="news"></div>
    ${cardHtml(r)}
    ${killer ? '<h2 class="label">사인</h2><div class="causes" data-fill="causes"></div>' : ''}
    ${a ? `<h2 class="label">${a.title}</h2><div class="grid" data-fill="targets"></div>`
        : `<p class="quiet">${inGame() ? '죽었습니다' : '관전 중'}</p>`}
    ${mafiaSide(ro) && alive ? `<h2 class="label">마피아끼리</h2>${chatHtml('mchat', true, '같은 편에게만 보입니다')}` : ''}
    ${ro && ro.role === 'lover' && alive ? `<h2 class="label">연인끼리</h2>${chatHtml('lchat', true, '연인에게만 보입니다')}` : ''}
    ${ghost(r) ? ghostHtml() : ''}
    <div class="foot" data-fill="host"></div>
  </section>`;
}

const ghostHtml = () => `<h2 class="label">유령끼리</h2>${chatHtml('gchat', true, '죽은 사람에게만 보입니다')}`;

// 같은 방, 같은 밤이면 마피아 모두에게 같은 사인 3개가 보인다
function seeded(str) {
  let h = 1779033703 ^ str.length;
  for (const ch of str) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
function causeOpts(r) {
  const rnd = seeded(`${st.code}:${r.g}:${r.d}`);
  const s = new Set();
  while (s.size < 3) s.add(Math.floor(rnd() * KILL.length));
  return [...s];
}
function chosenCause(r) {
  const opts = causeOpts(r);
  const team = cur(st.team, r) ? st.team : null;
  if (team && opts.includes(team.c)) return team.c;
  const mine = st.cause[`${r.g}:${r.d}`];
  return opts.includes(mine) ? mine : opts[0];
}

// 밤 화면 위에 바로 전 투표 결과를 띄운다
function lastVote(r) {
  const n = r.news.filter(x => x.d === r.d - 1 && (x.k === 'exec' || x.k === 'novote' || x.k === 'immune'));
  return n.map(x => `<p>${newsText(x)}</p>`).join('');
}

function fillNight(r) {
  setFill('news', lastVote(r));
  setFill('face', faceHtml());
  const a = nightAction(r);
  const ro = myRole();
  if (ro && ro.role === 'mafia' && isAlive(r, st.me)) {
    const c = chosenCause(r);
    setFill('causes', causeOpts(r).map(i => `<button class="cause${i === c ? ' on' : ''}" data-act="cause" data-i="${i}">${esc(KILL[i])}</button>`).join(''));
  }
  if (a) {
    const team = ro && ro.role === 'mafia' && cur(st.team, r) ? st.team : null;
    const mine = cur(st.myAct, r) ? st.myAct.t : null;
    const chosen = team ? team.t : mine;
    setFill('targets', a.list.map(u => `<button class="pick${chosen === u ? ' on' : ''}${isAlive(r, u) ? '' : ' gone'}" data-act="night" data-u="${u}">
        ${esc(nameOf(u))}${team && team.t === u && team.by !== st.me ? `<small>${esc(nameOf(team.by))}</small>` : ''}</button>`).join(''));
  }
  setFill('host', amHost() ? '<button class="btn line" data-act="skip">밤 끝내기</button>' : '');
}

/* 낮 */

function newsText(n) {
  const who = `<b>${esc(nameOf(n.u))}</b>`;
  const role = n.role ? ` <span class="dim">(${ROLE[n.role]})</span>` : '';
  switch (n.k) {
    case 'kill': return `${who}, ${esc(KILL[n.c] || '사망')}${role}`;
    case 'save': return esc(SAVE[n.c] || SAVE[0]);
    case 'armor': return esc(ARMOR[n.c] || ARMOR[0]);
    case 'none': return '조용한 밤';
    case 'report': return `특종! ${who}의 직업은 <b class="role ${n.role}">${ROLE[n.role]}</b>`;
    case 'threat': return `${who}, 건달에게 협박당해 오늘 투표 못 함`;
    case 'exec': return `${who}, ${esc(EXEC[n.c] || '처형')}${role}`;
    case 'immune': return `${who}, 정치인이라 처형을 피함`;
    case 'novote': return `처형 없음 <span class="dim">(${{ tie: '동점', skip: '기권이 많음', none: '표 없음' }[n.why] || ''})</span>`;
    case 'left': return `${who} 나감`;
  }
  return '';
}

function dayHtml(r) {
  return `<section class="play">
    ${headHtml(`낮 ${r.d}`)}
    ${stage()}
    <div class="news" data-fill="news"></div>
    ${cardHtml(r)}
    <h2 class="label">생존자</h2>
    <div class="alive" data-fill="alive"></div>
    <h2 class="label">토론</h2>
    ${chatHtml('chat', isAlive(r, st.me), '메시지')}
    ${ghost(r) ? ghostHtml() : ''}
    <div class="foot" data-fill="host"></div>
  </section>`;
}

function morning(r) {
  const today = r.news.filter(n => n.d === r.d && (NIGHT_NEWS.includes(n.k) || n.k === 'left'));
  return today.map(n => `<p>${newsText(n)}</p>`).join('') || '<p>조용한 밤</p>';
}

function aliveHtml(r) {
  return r.order.map(u => `<span class="who${isAlive(r, u) ? '' : ' gone'}">${esc(nameOf(u))}</span>`).join('');
}

function fillDay(r) {
  setFill('news', morning(r));
  setFill('face', faceHtml());
  setFill('alive', aliveHtml(r));
  setFill('host', amHost() ? '<button class="btn line" data-act="skip">바로 투표</button>' : '');
}

/* 투표 */

function votedNow(r, u) {
  const v = P()[u] && P()[u].vote;
  return v && v.g === r.g && v.d === r.d ? v.t : null;
}
const voters = r => aliveList(r).filter(u => u !== r.muted);

function voteHtml(r) {
  const can = isAlive(r, st.me) && r.muted !== st.me;
  return `<section class="play">
    ${headHtml(`투표 ${r.d}`)}
    ${stage()}
    <p class="sub" data-fill="count"></p>
    ${cardHtml(r)}
    <div class="grid" data-fill="ballot"></div>
    ${can ? '<button class="btn line skipvote" data-act="ballot" data-u="skip" data-fill="skipbtn">기권</button>' : ''}
    ${r.muted === st.me && isAlive(r, st.me) ? '<p class="quiet">협박당해 오늘은 투표 못 함</p>' : ''}
    <h2 class="label">토론</h2>
    ${chatHtml('chat', isAlive(r, st.me), '메시지')}
    ${ghost(r) ? ghostHtml() : ''}
    <div class="foot" data-fill="host"></div>
  </section>`;
}

function fillVote(r) {
  const vs = voters(r);
  const tally = {};
  let done = 0;
  vs.forEach(u => { const t = votedNow(r, u); if (t) { done++; tally[t] = (tally[t] || 0) + 1; } });
  setFill('count', `${done} / ${vs.length} 투표함`);
  setFill('face', faceHtml());
  const my = votedNow(r, st.me);
  const can = isAlive(r, st.me) && r.muted !== st.me;
  setFill('ballot', aliveList(r).filter(u => u !== st.me).map(u => `<button class="pick${my === u ? ' on' : ''}" data-act="ballot" data-u="${u}" ${can ? '' : 'disabled'}>
      ${esc(nameOf(u))}<span class="votes">${tally[u] ? '●'.repeat(tally[u]) : ''}</span></button>`).join(''));
  const sk = app.querySelector('.skipvote');
  if (sk) sk.classList.toggle('on', my === 'skip');
  setFill('skipbtn', `기권${tally.skip ? ` ${tally.skip}` : ''}`);
  setFill('host', amHost() ? '<button class="btn line" data-act="skip">투표 마감</button>' : '');
}

/* 끝 */

function endHtml() {
  return `<section class="play">
    ${stage()}
    <div data-fill="res"></div>
    <div class="foot" data-fill="host"></div>
    <h2 class="label">채팅</h2>
    ${chatHtml('chat', true, '메시지')}
  </section>`;
}

const SIDE = { mafia: 0, spy: 0, clown: 1 };

function fillEnd(r) {
  const x = r.res;
  if (!x) return;
  const order = r.order.slice().sort((a, b) => (SIDE[x.roles[a]] ?? 2) - (SIDE[x.roles[b]] ?? 2));
  const title = { mafia: '마피아 승리', citizen: '시민 승리', clown: '광대 승리' }[x.win];
  setFill('res', `
    <div class="verdict ${x.win}">${title}</div>
    ${x.win === 'clown' ? `<p class="sub">${esc(nameOf(x.clown))}, 처형당하는 데 성공</p>` : ''}
    <ul class="roles">${order.map(u => `<li class="${isAlive(r, u) ? '' : 'gone'}">
      <span class="nm">${esc(nameOf(u))}${u === st.me ? ' <em>나</em>' : ''}</span>
      <span class="role ${x.roles[u]}">${ROLE[x.roles[u]]}</span></li>`).join('')}</ul>
    <h2 class="label">기록</h2>
    <ol class="log2">${r.news.map(n => `<li><span class="dim">${n.k === 'left' ? '' : (NIGHT_NEWS.includes(n.k) ? '밤' : '낮') + ' ' + n.d}</span> ${newsText(n)}</li>`).join('')}</ol>`);
  setFill('host', amHost() ? '<button class="btn" data-act="lobby">다시 하기</button>' : '<p class="dim center">대기 중</p>');
}

/* ---------- 버튼 ---------- */

app.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const a = b.dataset.act;
  try {
    if (a === 'create') return await doCreate();
    if (a === 'join') return await doJoin();
    if (a === 'copy') return await copyLink(b);
    if (a === 'leave') return await leave();
    if (a === 'sound' || a === 'scene') {
      const on = FX.toggle(a);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      return;
    }
    if (a === '3d') {
      localStorage.setItem(V3_KEY, v3() ? 'off' : 'on');
      st.key = '';
      return render();
    }
    if (a === 'send') return await sendChat(b.dataset.kind);
    if (a === 'night') return await nightPick(b.dataset.u);
    if (a === 'cause') return await causePick(Number(b.dataset.i));
    if (a === 'ballot') {
      const r = room();
      if (r.phase !== 'vote' || !isAlive(r, st.me) || r.muted === st.me) return;
      return await C.updateDoc(R().ref('players', st.me), { vote: { g: r.g, d: r.d, t: b.dataset.u } });
    }
    if (!amHost()) return;
    const r = room();
    if (a === 'kick') return await R().kick(b.dataset.u);
    if (a === 'step') {
      const k = b.dataset.k;
      const v = Math.max(Number(b.dataset.lo), Math.min(Number(b.dataset.hi), r.set[k] + Number(b.dataset.d)));
      return await C.updateDoc(R().ref(), { ['set.' + k]: v });
    }
    if (a === 'toggle') return await C.updateDoc(R().ref(), { ['set.' + b.dataset.k]: !r.set[b.dataset.k] });
    if (a === 'start') return await start();
    if (a === 'skip') return await skipPhase();
    if (a === 'lobby') return await toLobby();
  } catch (err) { toast(C.errText(err)); }
});

app.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing && e.target.id === 'name' && st.key === 'home') {
    const c = document.getElementById('code');
    if (c && c.value.trim()) doJoin(); else doCreate();
  }
});

async function nightPick(u) {
  const r = room(), ro = myRole();
  if (r.phase !== 'night' || !ro || !isAlive(r, st.me)) return;
  // 마피아는 표적을 먼저 저장하고, 그다음에 '골랐음'을 남긴다
  if (ro.role === 'mafia') await C.setDoc(R().ref('team', 'm'), { g: r.g, d: r.d, t: u, by: st.me, c: chosenCause(r) });
  await C.setDoc(R().ref('acts', st.me), { g: r.g, d: r.d, t: u });
}

async function causePick(i) {
  const r = room(), ro = myRole();
  if (r.phase !== 'night' || !ro || ro.role !== 'mafia' || !isAlive(r, st.me) || !causeOpts(r).includes(i)) return;
  st.cause[`${r.g}:${r.d}`] = i;
  const team = cur(st.team, r) ? st.team : null;
  if (team) await C.setDoc(R().ref('team', 'm'), { ...team, c: i });
  else render();
}

async function copyLink(b) {
  const link = inviteLink();
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    prompt('초대 링크', link);
    return;
  }
  const t = b.textContent;
  b.textContent = '복사됨';
  setTimeout(() => { b.textContent = t; }, 1200);
}

async function leave() {
  const r = room();
  if (r && r.phase !== 'lobby' && r.phase !== 'end' && inGame() && !confirm('게임에서 나갈까요?')) return;
  const c = st.R;
  try { await c.leave(); } catch (e) { c.stop(); }
  leftRoom('');
}

let toastT;
function toast(t) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = t;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ---------- 방장 진행 ---------- */

async function hidden() {
  const r = room();
  if (st.hidden && st.hidden.g === r.g) return st.hidden;
  const s = await C.getDoc(R().ref('hidden', 'state'));
  st.hidden = s.exists() ? s.data() : null;
  if (!st.hidden || st.hidden.g !== r.g) throw new Error('게임 정보를 읽지 못했습니다');
  return st.hidden;
}

function once(key, fn) {
  if (st.done.has(key)) return;
  st.done.add(key);
  Promise.resolve().then(fn).catch(e => { st.done.delete(key); toast(C.errText(e)); });
}

// 마피아가 다 죽으면 시민 승리, 마피아 편(스파이 포함)이 나머지 이상이면 마피아 승리
function winner(alive, roles) {
  const live = Object.keys(alive).filter(u => alive[u]);
  const m = live.filter(u => roles[u] === 'mafia').length;
  const team = m + live.filter(u => roles[u] === 'spy').length;
  if (m === 0) return 'citizen';
  if (team >= live.length - team) return 'mafia';
  return null;
}

function direct() {
  if (!amHost()) return;
  const r = room();
  if (!r || r.phase === 'lobby' || r.phase === 'end') return;
  const gone = r.order.filter(u => isAlive(r, u) && isOut(u));
  if (gone.length) return once(`left${r.g}:${r.phase}:${r.d}:${gone.join(',')}`, () => markLeft(gone));
  const now = R().now();
  const key = `${r.phase}${r.g}:${r.d}`;
  if (r.phase === 'night') {
    const all = aliveList(r).every(u => cur(st.hostActs[u], r));
    if (now >= r.until || all) once(key, resolveNight);
  } else if (r.phase === 'day') {
    if (now >= r.until) once(key, startVote);
  } else if (r.phase === 'vote') {
    const all = voters(r).every(u => votedNow(r, u));
    if (now >= r.until || all) once(key, resolveVote);
  }
}

function skipPhase() {
  const r = room();
  const key = `${r.phase}${r.g}:${r.d}`;
  if (r.phase === 'night') once(key, resolveNight);
  else if (r.phase === 'day') once(key, startVote);
  else if (r.phase === 'vote') once(key, resolveVote);
}

async function start() {
  const r = room();
  const ps = R().active();
  if (rulesProblem(r, ps.length)) return;
  const s = r.set;
  const deck = [];
  for (let i = 0; i < s.mafia; i++) deck.push('mafia');
  if (s.police) deck.push('police');
  if (s.doctor) deck.push('doctor');
  EXTRA.forEach(k => { if (s[k]) { deck.push(k); if (k === 'lover') deck.push(k); } });
  while (deck.length < ps.length) deck.push('citizen');
  const dealt = C.shuffle(deck);
  const roles = {};
  ps.forEach((u, i) => { roles[u] = dealt[i]; });
  const mafias = ps.filter(u => roles[u] === 'mafia');
  const lovers = ps.filter(u => roles[u] === 'lover');
  const g = r.g + 1;
  const b = C.writeBatch(C.db);
  const hid = { g, roles, used: { armor: false, report: false }, joined: false };
  b.set(R().ref('hidden', 'state'), hid);
  ps.forEach(u => {
    const mates = roles[u] === 'mafia' ? mafias.filter(x => x !== u) : roles[u] === 'lover' ? lovers.filter(x => x !== u) : [];
    b.set(R().ref('roles', u), { g, role: roles[u], mates, checks: [], used: false, joined: false });
  });
  const alive = {};
  ps.forEach(u => { alive[u] = true; });
  b.update(R().ref(), {
    g, phase: 'night', d: 1, order: C.shuffle(ps), alive, news: [], res: null, muted: null,
    until: R().now() + s.night * 1000
  });
  st.hidden = hid;
  st.hold = true;
  try {
    await b.commit();
  } finally {
    st.hold = false;
    onChange();
  }
}

// 게임이 끝났으면 끝 화면으로, 아니면 다음 단계로
function advance(r, h, alive, news, next) {
  const win = winner(alive, h.roles);
  const up = { alive, news };
  if (win) Object.assign(up, { phase: 'end', until: 0, muted: null, res: { win, roles: h.roles } });
  else Object.assign(up, next);
  return up;
}

async function markLeft(gone) {
  const r = room(), h = await hidden();
  const alive = { ...r.alive };
  const news = r.news.slice();
  gone.forEach(u => { alive[u] = false; news.push({ d: r.d, k: 'left', u }); });
  await C.updateDoc(R().ref(), advance(r, h, alive, news, {}));
}

const rand = n => C.randInt(n);

async function resolveNight() {
  const r = room();
  if (r.phase !== 'night') return;
  const h = await hidden();
  // 마피아는 표적을 먼저 저장하고 '골랐음'을 나중에 남기므로, 모두 골랐다는 걸 본 시점엔 표적도 이미 와 있다
  const acts = st.hostActs, team = st.hostTeam;
  const roles = h.roles;
  const used = { armor: false, report: false, ...(h.used || {}) };
  let joined = !!h.joined;
  const was = r.alive;                       // 밤이 시작될 때 살아 있던 사람
  const alive = { ...r.alive };
  const actOf = u => (cur(acts[u], r) ? acts[u].t : null);
  const find = role => r.order.find(u => roles[u] === role && was[u]);
  const b = C.writeBatch(C.db);
  const news = r.news.slice();

  // 습격
  const tm = cur(team, r) ? team : null;
  let target = tm ? tm.t : null;
  if (target && (!was[target] || roles[target] === 'mafia' || roles[tm.by] !== 'mafia' || !was[tm.by])) target = null;
  const doc = find('doctor');
  const saved = doc ? actOf(doc) : null;
  if (target && saved === target) {
    news.push({ d: r.d, k: 'save', c: rand(SAVE.length) });
  } else if (target && roles[target] === 'soldier' && !used.armor) {
    used.armor = true;
    b.update(R().ref('roles', target), { used: true });
    news.push({ d: r.d, k: 'armor', c: rand(ARMOR.length) });
  } else if (target) {
    alive[target] = false;
    const c = Number.isInteger(tm.c) && KILL[tm.c] ? tm.c : rand(KILL.length);
    news.push({ d: r.d, k: 'kill', u: target, c, ...(r.set.reveal ? { role: roles[target] } : {}) });
  } else {
    news.push({ d: r.d, k: 'none' });
  }

  // 경찰
  const pol = find('police');
  const checked = pol ? actOf(pol) : null;
  if (pol && checked && checked !== pol && roles[checked]) {
    b.update(R().ref('roles', pol), { checks: C.arrayUnion({ d: r.d, t: checked, m: roles[checked] === 'mafia' }) });
  }
  // 기자: 한 번만
  const rep = find('reporter');
  const scoop = rep && !used.report ? actOf(rep) : null;
  if (scoop && scoop !== rep && was[scoop]) {
    used.report = true;
    b.update(R().ref('roles', rep), { used: true });
    news.push({ d: r.d, k: 'report', u: scoop, role: roles[scoop] });
  }
  // 영매: 밤이 시작될 때 이미 죽어 있던 사람만
  const med = find('medium');
  const called = med ? actOf(med) : null;
  if (called && r.order.includes(called) && !was[called]) {
    b.update(R().ref('roles', med), { checks: C.arrayUnion({ d: r.d, t: called, role: roles[called] }) });
  }
  // 스파이: 마피아를 찾으면 합류
  const spy = find('spy');
  const peek = spy ? actOf(spy) : null;
  if (peek && peek !== spy && roles[peek]) {
    const up = { checks: C.arrayUnion({ d: r.d, t: peek, role: roles[peek] }) };
    if (roles[peek] === 'mafia' && !joined) {
      joined = true;
      const mafias = r.order.filter(u => roles[u] === 'mafia');
      Object.assign(up, { joined: true, mates: mafias });
      mafias.forEach(u => b.update(R().ref('roles', u), { mates: C.arrayUnion(spy) }));
    }
    b.update(R().ref('roles', spy), up);
  }
  // 건달: 다음 날 투표를 막는다
  const thug = find('thug');
  const threat = thug ? actOf(thug) : null;
  let muted = null;
  if (threat && threat !== thug && alive[threat]) {
    muted = threat;
    news.push({ d: r.d, k: 'threat', u: threat });
  }

  const hu = h.used || {};
  if (used.armor !== !!hu.armor || used.report !== !!hu.report || joined !== !!h.joined) {
    b.update(R().ref('hidden', 'state'), { used, joined });
  }
  b.update(R().ref(), advance(r, h, alive, news, { phase: 'day', muted, until: R().now() + r.set.day * 1000 }));
  await b.commit();
  st.hidden = { ...h, used, joined };
}

async function startVote() {
  const r = room();
  if (r.phase !== 'day') return;
  await C.updateDoc(R().ref(), { phase: 'vote', until: R().now() + r.set.vote * 1000 });
}

async function resolveVote() {
  const r = room();
  if (r.phase !== 'vote') return;
  const h = await hidden();
  const alive = { ...r.alive };
  const tally = {};
  let skips = 0;
  voters(r).forEach(u => {
    const t = votedNow(r, u);
    const w = h.roles[u] === 'politician' ? 2 : 1;
    if (t === 'skip') skips += w;
    else if (t && t !== u && alive[t]) tally[t] = (tally[t] || 0) + w;
  });
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter(u => tally[u] === max);
  const news = r.news.slice();
  const next = { phase: 'night', d: r.d + 1, muted: null, until: R().now() + r.set.night * 1000 };
  if (max > 0 && top.length === 1 && max > skips) {
    const u = top[0];
    if (h.roles[u] === 'politician') {
      news.push({ d: r.d, k: 'immune', u });
    } else {
      alive[u] = false;
      news.push({ d: r.d, k: 'exec', u, c: rand(EXEC.length), ...(r.set.reveal ? { role: h.roles[u] } : {}) });
      if (h.roles[u] === 'clown') {
        return C.updateDoc(R().ref(), { alive, news, phase: 'end', until: 0, muted: null, res: { win: 'clown', clown: u, roles: h.roles } });
      }
    }
  } else {
    news.push({ d: r.d, k: 'novote', why: max === 0 ? (skips ? 'skip' : 'none') : (top.length > 1 ? 'tie' : 'skip') });
  }
  await C.updateDoc(R().ref(), advance(r, h, alive, news, next));
}

async function toLobby() {
  const b = C.writeBatch(C.db);
  Object.entries(P()).forEach(([u, p]) => { if (p.out) b.delete(R().ref('players', u)); });
  b.update(R().ref(), { phase: 'lobby', until: 0, muted: null });
  await b.commit();
}
