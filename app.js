import * as C from './core.js?v=1';

const { esc } = C;
const COL = 'mafia', MIN = 4, MAX = 15;
const ROLE = { mafia: '마피아', police: '경찰', doctor: '의사', citizen: '시민' };
const app = document.getElementById('app');
const NAME_KEY = 'mafia-name';

const st = {
  me: null, R: null, code: '', key: '',
  role: null, myAct: null, team: null, chat: [], mchat: [],
  hostActs: {}, hostTeam: null, hidden: null,
  subs: {}, done: new Set(), hold: false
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
    const code = await C.createRoom(COL, st.me, name, {
      set: { mafia: 1, police: true, doctor: true, night: 40, day: 120, vote: 30, reveal: false },
      order: [], d: 0, alive: {}, until: 0, news: [], res: null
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
    s => { st.chat = s.docs.map(d => d.data()); fillChat('chat'); }, e => console.error("chat", e.code)));
}

function leftRoom(msg = '') {
  Object.keys(st.subs).forEach(k => sub(k, null));
  st.R = null;
  st.role = st.myAct = st.team = st.hostTeam = null;
  st.chat = []; st.mchat = []; st.hostActs = {};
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

function onChange() {
  const r = room();
  // 방장이 시작을 저장하는 동안에는 새 구독을 붙이지 않는다 (저장이 끝난 뒤 붙인다)
  if (r && st.R && !st.hold) {
    const ref = (...p) => C.doc(C.db, COL, st.code, ...p);
    const playing = r.phase !== 'lobby' && inGame();
    sub('role', playing ? `${r.g}` : null, () => C.onSnapshot(ref('roles', st.me),
      s => { st.role = s.exists() ? s.data() : null; onChange(); }, e => console.error("role", e.code)));
    sub('act', playing ? `${r.g}` : null, () => C.onSnapshot(ref('acts', st.me),
      s => { st.myAct = s.exists() ? s.data() : null; render(); }, e => console.error("act", e.code)));
    const mafia = playing && myRole() && myRole().role === 'mafia';
    sub('team', mafia ? `${r.g}` : null, () => C.onSnapshot(ref('team', 'm'),
      s => { st.team = s.exists() ? s.data() : null; render(); }, e => console.error("team", e.code)));
    sub('mchat', mafia ? `${r.g}` : null, () => C.onSnapshot(
      C.query(C.collection(C.db, COL, st.code, 'mchat'), C.orderBy('at'), C.limitToLast(60)),
      s => { st.mchat = s.docs.map(d => d.data()).filter(m => m.g === room().g); fillChat('mchat'); }, e => console.error("mchat", e.code)));
    const host = amHost() && r.phase !== 'lobby';
    sub('hacts', host ? `${r.g}` : null, () => C.onSnapshot(C.collection(C.db, COL, st.code, 'acts'), s => {
      const a = {};
      s.forEach(d => { a[d.id] = d.data(); });
      st.hostActs = a;
      direct();
    }, e => toast(C.errText(e))));
    sub('hteam', host ? `${r.g}` : null, () => C.onSnapshot(ref('team', 'm'),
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
  const role = myRole();
  const alive = isAlive(r, st.me);
  const key = [r.phase, r.g, r.d, role ? role.role : '-', alive ? 'A' : 'D'].join(':');
  if (key !== st.key) {
    st.key = key;
    app.innerHTML = bar() + ({ lobby: lobbyHtml, night: nightHtml, day: dayHtml, vote: voteHtml, end: endHtml }[r.phase] || (() => ''))(r);
    bindHold();
    app.querySelectorAll('.chat input').forEach(inp => inp.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) sendChat(inp.dataset.kind);
    }));
    fillChat('chat');
    fillChat('mchat');
  }
  fill(r);
}

function bar() {
  return `<header class="bar">
    <span class="brand">마피아</span>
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
  const list = kind === 'mchat' ? st.mchat
    : (r && r.phase !== 'lobby' ? st.chat.filter(m => m.g === r.g) : st.chat);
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
  if (n < MIN) return `${MIN}명부터 시작`;
  if (s.mafia * 2 >= n) return '마피아가 너무 많습니다';
  if (s.mafia + (s.police ? 1 : 0) + (s.doctor ? 1 : 0) > n) return '사람이 모자랍니다';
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
  const sw = (k, label) => `<div class="row"><span>${label}</span>
    ${host ? `<button class="switch${s[k] ? ' on' : ''}" data-act="toggle" data-k="${k}" role="switch" aria-checked="${!!s[k]}"><i></i></button>`
      : `<b class="ro">${s[k] ? '있음' : '없음'}</b>`}</div>`;
  const sec = v => (v >= 60 ? `${Math.floor(v / 60)}분${v % 60 ? ' ' + (v % 60) + '초' : ''}` : `${v}초`);
  setFill('settings', `<div class="rows">
    ${step('mafia', s.mafia, 1, 4, 1, v => `${v}명`)}
    ${sw('police', '경찰')}
    ${sw('doctor', '의사')}
    ${step('night', s.night, 20, 120, 10, sec)}
    ${step('day', s.day, 30, 300, 30, sec)}
    ${step('vote', s.vote, 15, 90, 15, sec)}
    <div class="row"><span>죽으면 직업 공개</span>
      ${host ? `<button class="switch${s.reveal ? ' on' : ''}" data-act="toggle" data-k="reveal" role="switch" aria-checked="${!!s.reveal}"><i></i></button>`
        : `<b class="ro">${s.reveal ? '공개' : '비공개'}</b>`}</div>
  </div>`);
  const prob = rulesProblem(r, act.length);
  setFill('start', host
    ? `<button class="btn" data-act="start" ${prob ? 'disabled' : ''}>${prob || '시작'}</button>`
    : '<p class="dim center">대기 중</p>');
}

/* 직업 카드: 누르고 있는 동안만 보인다 */

function cardHtml(r) {
  if (!inGame()) return '<div class="card spect"><span>관전 중</span></div>';
  return `<div class="card${isAlive(r, st.me) ? '' : ' dead'}" data-hold tabindex="0">
    <div class="back"><span>길게 눌러 직업 확인</span></div>
    <div class="face" data-fill="face"></div>
  </div>`;
}

function faceHtml() {
  const ro = myRole();
  if (!ro) return '<span class="dim">받는 중</span>';
  let extra = '';
  if (ro.role === 'mafia') extra = ro.mates.length ? `동료 ${ro.mates.map(u => esc(nameOf(u))).join(', ')}` : '동료 없음';
  if (ro.role === 'police') extra = (ro.checks || []).map(c => `${esc(nameOf(c.t))} ${c.m ? '<b class="red">마피아</b>' : '시민 편'}`).join('<br>');
  return `<span class="role ${ro.role}">${ROLE[ro.role]}</span>${extra ? `<small>${extra}</small>` : ''}`;
}

function bindHold() {
  const c = app.querySelector('[data-hold]');
  if (!c) return;
  const on = e => { e.preventDefault(); c.classList.add('open'); };
  const off = () => c.classList.remove('open');
  c.addEventListener('pointerdown', on);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => c.addEventListener(ev, off));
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
  if (ro.role === 'mafia') return { title: '죽일 사람', list: alive.filter(u => u !== st.me && !ro.mates.includes(u)) };
  if (ro.role === 'doctor') return { title: '살릴 사람', list: alive };
  if (ro.role === 'police') return { title: '조사할 사람', list: alive.filter(u => u !== st.me) };
  return { title: '의심 가는 사람', list: alive.filter(u => u !== st.me) };
}

function nightHtml(r) {
  const ro = myRole();
  const a = nightAction(r);
  const mafia = ro && ro.role === 'mafia' && isAlive(r, st.me);
  return `<section class="play">
    ${headHtml(`밤 ${r.d}`)}
    <div class="news" data-fill="news"></div>
    ${cardHtml(r)}
    ${a ? `<h2 class="label">${a.title}</h2><div class="grid" data-fill="targets"></div>`
        : `<p class="quiet">${inGame() ? '죽었습니다' : '관전 중'}</p>`}
    ${mafia ? `<h2 class="label">마피아끼리</h2>${chatHtml('mchat', true, '동료에게만 보입니다')}` : ''}
    <div class="foot" data-fill="host"></div>
  </section>`;
}

// 밤 화면 위에 바로 전 투표 결과를 띄운다
function lastVote(r) {
  const n = r.news.filter(x => x.d === r.d - 1 && (x.k === 'exec' || x.k === 'novote'));
  return n.map(x => `<p>${newsText(x)}</p>`).join('');
}

function fillNight(r) {
  setFill('news', lastVote(r));
  setFill('face', faceHtml());
  const a = nightAction(r);
  if (a) {
    const ro = myRole();
    const team = ro && ro.role === 'mafia' && cur(st.team, r) ? st.team : null;
    const mine = cur(st.myAct, r) ? st.myAct.t : null;
    const chosen = team ? team.t : mine;
    setFill('targets', a.list.map(u => `<button class="pick${chosen === u ? ' on' : ''}" data-act="night" data-u="${u}">
        ${esc(nameOf(u))}${team && team.t === u && team.by !== st.me ? `<small>${esc(nameOf(team.by))}</small>` : ''}</button>`).join(''));
  }
  setFill('host', amHost() ? '<button class="btn line" data-act="skip">밤 끝내기</button>' : '');
}

/* 낮 */

function newsText(n) {
  const who = esc(nameOf(n.u));
  const role = n.role ? ` <span class="dim">(${ROLE[n.role]})</span>` : '';
  if (n.k === 'kill') return `<b>${who}</b> 사망${role}`;
  if (n.k === 'save') return '습격이 있었지만 아무도 죽지 않음';
  if (n.k === 'none') return '조용한 밤';
  if (n.k === 'exec') return `<b>${who}</b> 처형${role}`;
  if (n.k === 'novote') return `처형 없음 <span class="dim">(${{ tie: '동점', skip: '기권이 많음', none: '표 없음' }[n.why] || ''})</span>`;
  if (n.k === 'left') return `<b>${who}</b> 나감`;
  return '';
}

function dayHtml(r) {
  return `<section class="play">
    ${headHtml(`낮 ${r.d}`)}
    <div class="news" data-fill="news"></div>
    ${cardHtml(r)}
    <h2 class="label">생존자</h2>
    <div class="alive" data-fill="alive"></div>
    <h2 class="label">토론</h2>
    ${chatHtml('chat', isAlive(r, st.me), '메시지')}
    <div class="foot" data-fill="host"></div>
  </section>`;
}

function morning(r) {
  const today = r.news.filter(n => n.d === r.d && (n.k === 'kill' || n.k === 'save' || n.k === 'none' || n.k === 'left'));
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

function voteHtml(r) {
  const can = isAlive(r, st.me);
  return `<section class="play">
    ${headHtml(`투표 ${r.d}`)}
    <p class="sub" data-fill="count"></p>
    ${cardHtml(r)}
    <div class="grid" data-fill="ballot"></div>
    ${can ? '<button class="btn line skipvote" data-act="ballot" data-u="skip" data-fill="skipbtn">기권</button>' : ''}
    <h2 class="label">토론</h2>
    ${chatHtml('chat', can, '메시지')}
    <div class="foot" data-fill="host"></div>
  </section>`;
}

function fillVote(r) {
  const alive = aliveList(r);
  const tally = {};
  let done = 0;
  alive.forEach(u => { const t = votedNow(r, u); if (t) { done++; tally[t] = (tally[t] || 0) + 1; } });
  setFill('count', `${done} / ${alive.length} 투표함`);
  setFill('face', faceHtml());
  const my = votedNow(r, st.me);
  const can = isAlive(r, st.me);
  setFill('ballot', alive.filter(u => u !== st.me).map(u => `<button class="pick${my === u ? ' on' : ''}" data-act="ballot" data-u="${u}" ${can ? '' : 'disabled'}>
      ${esc(nameOf(u))}<span class="votes">${tally[u] ? '●'.repeat(tally[u]) : ''}</span></button>`).join(''));
  const sk = app.querySelector('.skipvote');
  if (sk) sk.classList.toggle('on', my === 'skip');
  setFill('skipbtn', `기권${tally.skip ? ` ${tally.skip}` : ''}`);
  setFill('host', amHost() ? '<button class="btn line" data-act="skip">투표 마감</button>' : '');
}

/* 끝 */

function endHtml() {
  return `<section class="play">
    <div data-fill="res"></div>
    <div class="foot" data-fill="host"></div>
    <h2 class="label">채팅</h2>
    ${chatHtml('chat', true, '메시지')}
  </section>`;
}

function fillEnd(r) {
  const x = r.res;
  if (!x) return;
  const order = r.order.slice().sort((a, b) => (x.roles[a] === 'mafia' ? 0 : 1) - (x.roles[b] === 'mafia' ? 0 : 1));
  setFill('res', `
    <div class="verdict ${x.win}">${x.win === 'mafia' ? '마피아 승리' : '시민 승리'}</div>
    <ul class="roles">${order.map(u => `<li class="${isAlive(r, u) ? '' : 'gone'}">
      <span class="nm">${esc(nameOf(u))}${u === st.me ? ' <em>나</em>' : ''}</span>
      <span class="role ${x.roles[u]}">${ROLE[x.roles[u]]}</span></li>`).join('')}</ul>
    <h2 class="label">기록</h2>
    <ol class="log2">${r.news.map(n => `<li><span class="dim">${['kill', 'save', 'none'].includes(n.k) ? '밤' : (n.k === 'left' ? '' : '낮')} ${n.k === 'left' ? '' : n.d}</span> ${newsText(n)}</li>`).join('')}</ol>`);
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
    if (a === 'send') return await sendChat(b.dataset.kind);
    if (a === 'night') return await nightPick(b.dataset.u);
    if (a === 'ballot') {
      const r = room();
      if (r.phase !== 'vote' || !isAlive(r, st.me)) return;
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
  if (ro.role === 'mafia') await C.setDoc(R().ref('team', 'm'), { g: r.g, d: r.d, t: u, by: st.me });
  await C.setDoc(R().ref('acts', st.me), { g: r.g, d: r.d, t: u });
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

function winner(alive, roles) {
  const live = Object.keys(alive).filter(u => alive[u]);
  const m = live.filter(u => roles[u] === 'mafia').length;
  if (m === 0) return 'citizen';
  if (m >= live.length - m) return 'mafia';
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
    const all = aliveList(r).every(u => votedNow(r, u));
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
  while (deck.length < ps.length) deck.push('citizen');
  const dealt = C.shuffle(deck);
  const roles = {};
  ps.forEach((u, i) => { roles[u] = dealt[i]; });
  const mafias = ps.filter(u => roles[u] === 'mafia');
  const g = r.g + 1;
  const b = C.writeBatch(C.db);
  b.set(R().ref('hidden', 'state'), { g, roles });
  ps.forEach(u => b.set(R().ref('roles', u), {
    g, role: roles[u], mates: roles[u] === 'mafia' ? mafias.filter(x => x !== u) : [], checks: []
  }));
  const alive = {};
  ps.forEach(u => { alive[u] = true; });
  b.update(R().ref(), {
    g, phase: 'night', d: 1, order: C.shuffle(ps), alive, news: [], res: null,
    until: R().now() + s.night * 1000
  });
  st.hidden = { g, roles };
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
  if (win) Object.assign(up, { phase: 'end', until: 0, res: { win, roles: h.roles } });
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

async function resolveNight() {
  const r = room();
  if (r.phase !== 'night') return;
  const h = await hidden();
  // 마피아는 표적을 먼저 저장하고 '골랐음'을 나중에 남기므로, 모두 골랐다는 걸 본 시점엔 표적도 이미 와 있다
  const acts = st.hostActs, team = st.hostTeam;
  const roles = h.roles;
  const alive = { ...r.alive };
  const actOf = u => (cur(acts[u], r) ? acts[u].t : null);
  const find = role => r.order.find(u => roles[u] === role && alive[u]);

  const tm = cur(team, r) ? team : null;
  let target = tm ? tm.t : null;
  if (target && (!alive[target] || roles[target] === 'mafia' || !roles[tm.by] || roles[tm.by] !== 'mafia' || !alive[tm.by])) target = null;
  const doc = find('doctor');
  const saved = doc ? actOf(doc) : null;
  const pol = find('police');
  const checked = pol ? actOf(pol) : null;

  const news = r.news.slice();
  if (target && saved !== target) {
    alive[target] = false;
    news.push({ d: r.d, k: 'kill', u: target, ...(r.set.reveal ? { role: roles[target] } : {}) });
  } else if (target) {
    news.push({ d: r.d, k: 'save' });
  } else {
    news.push({ d: r.d, k: 'none' });
  }

  const b = C.writeBatch(C.db);
  if (pol && checked && checked !== pol && roles[checked]) {
    b.update(R().ref('roles', pol), { checks: C.arrayUnion({ d: r.d, t: checked, m: roles[checked] === 'mafia' }) });
  }
  b.update(R().ref(), advance(r, h, alive, news, { phase: 'day', until: R().now() + r.set.day * 1000 }));
  await b.commit();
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
  aliveList(r).forEach(u => {
    const t = votedNow(r, u);
    if (t === 'skip') skips++;
    else if (t && t !== u && alive[t]) tally[t] = (tally[t] || 0) + 1;
  });
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter(u => tally[u] === max);
  const news = r.news.slice();
  if (max > 0 && top.length === 1 && max > skips) {
    alive[top[0]] = false;
    news.push({ d: r.d, k: 'exec', u: top[0], ...(r.set.reveal ? { role: h.roles[top[0]] } : {}) });
  } else {
    news.push({ d: r.d, k: 'novote', why: max === 0 ? (skips ? 'skip' : 'none') : (top.length > 1 ? 'tie' : 'skip') });
  }
  await C.updateDoc(R().ref(), advance(r, h, alive, news, { phase: 'night', d: r.d + 1, until: R().now() + r.set.night * 1000 }));
}

async function toLobby() {
  const b = C.writeBatch(C.db);
  Object.entries(P()).forEach(([u, p]) => { if (p.out) b.delete(R().ref('players', u)); });
  b.update(R().ref(), { phase: 'lobby', until: 0 });
  await b.commit();
}
