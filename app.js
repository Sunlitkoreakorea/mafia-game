import * as C from './core.js?v=2';
import { KILL, EXEC, SAVE, ARMOR, SAVE_HOW, KILL_EVENT } from './causes.js?v=7';
import * as fx from './fx.js?v=10';
import { app, esc, setUrl, toast, copyLink, setFill, onceIn, bindHold, barHtml, openSettings, startShell } from './shell.js?v=10';

const COL = 'mafia', MIN = 4, MAX = 30;
const ROLE = {
  mafia: '마피아', spy: '스파이', police: '경찰', doctor: '의사', soldier: '군인', reporter: '기자',
  politician: '정치인', medium: '영매', lover: '연인', thug: '건달', clown: '광대', citizen: '시민',
  gunner: '총잡이', detective: '탐정', ghoul: '물귀신', priest: '성직자', con: '사기꾼'
};
const EXTRA = ['soldier', 'reporter', 'politician', 'medium', 'lover', 'thug', 'spy', 'clown', 'gunner', 'detective', 'ghoul', 'priest', 'con'];
// 방 설정에서 직업에 마우스를 올리거나 누르면 뜨는 설명
const INFO = {
  police: '밤마다 한 명이 마피아인지 확인. 스파이와 사기꾼은 시민 편으로 나옴',
  doctor: '밤마다 한 명을 골라 습격에서 살림',
  soldier: '습격을 한 번 버팀',
  reporter: '게임 중 한 번, 밤에 고른 사람의 직업을 아침에 모두에게 공개',
  politician: '투표로 처형되지 않고, 표가 2표로 세어짐',
  medium: '밤마다 죽은 사람 한 명의 직업을 확인',
  lover: '무작위 두 명이 서로를 알고 밤마다 둘이서만 채팅함. 직업과 승리 조건은 그대로',
  thug: '밤마다 한 명을 골라 다음 날 투표를 막음',
  spy: '마피아 편. 밤마다 한 명의 직업을 확인하고, 마피아를 찾으면 합류',
  clown: '투표로 처형되면 혼자 승리',
  gunner: '게임 중 한 번, 낮에 한 명을 쏨. 마피아 편이 아니면 자기도 죽음',
  detective: '밤마다 한 명을 골라, 그 사람이 그날 밤 누구를 골랐는지 확인',
  ghoul: '죽으면 그날 밤에 고른 사람을 데려감',
  priest: '게임 중 한 번, 이미 죽은 사람 한 명을 밤에 되살림',
  con: '마피아 편이고 마피아가 누군지 앎. 밤마다 고른 사람이 경찰에게 마피아로 보임'
};
// 연인은 직업이 아니라 덧붙는 관계라 어느 직업과도 겹친다
const isNight = n => ['kill', 'save', 'none', 'armor', 'report', 'threat', 'revive'].includes(n.k) || (n.k === 'drag' && n.at === 'night');
const roleHtml = x => `<b class="role ${x.role}">${ROLE[x.role]}</b>${x.l ? ', <b class="role lover">연인</b>' : ''}`;
const roleText = x => ROLE[x.role] + (x.l ? ', 연인' : '');
const WIN = {
  mafia: { title: '마피아 승리', ev: 'mafia-mwin' },
  citizen: { title: '시민 승리', ev: 'mafia-cwin' },
  clown: { title: '광대 승리', ev: 'mafia-clown' }
};
const EVENTS = ['mafia-start', 'mafia-night', 'mafia-calm', 'mafia-mwin', 'mafia-cwin', 'mafia-clown', 'suspense', 'dead', 'rv', 'armor'];
const V3_KEY = 'mafia-3d';

const st = {
  me: null, R: null, code: '', key: '', ph: '', last: null,
  role: null, myAct: null, team: null,
  msgs: { chat: [], mchat: [], lchat: [], gchat: [] },
  hostActs: {}, hostTeam: null, hidden: null, cause: {},
  subs: {}, retry: {}, done: new Set(), hold: false, memoAt: null
};
if (C.EMU) window.__st = st;
const once = onceIn(st.done);

const theme = t => { document.body.className = t; };

const shell = startShell({
  col: COL, max: MAX, nameKey: 'mafia-name',
  hero: '<h1>마피아</h1>',
  init: () => {
    const set = { mafia: 1, police: true, doctor: true, night: 40, day: 120, vote: 30, reveal: false };
    EXTRA.forEach(k => { set[k] = false; });
    return { set, order: [], d: 0, alive: {}, until: 0, news: [], res: null, muted: null };
  },
  signedIn: u => { st.me = u; },
  enter,
  onHome: () => { st.key = 'home'; theme('night'); fx.bgm(null); fx.fx.clear(); if (V) V.unmount(); }
});
shell.boot();

/* ---------- 방 ---------- */

function enter(code) {
  Object.assign(st, { code, key: '', hidden: null, last: null, retry: {} });
  st.done.clear();
  setUrl(code);
  fx.fx.preload(EVENTS);
  st.R = C.watchRoom(COL, code, st.me, onChange, e => toast(C.errText(e)), () => leftRoom('방장이 내보냈습니다'));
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
  shell.home(msg, '');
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
    s => {
      st.retry[kind] = 0;
      const r = room();
      st.msgs[kind] = s.docs.map(d => d.data()).filter(m => r && m.g === r.g);
      fillChat(kind);
    },
    e => {
      // 방장 화면은 저장이 끝나기 전에 바뀐 상태를 먼저 보므로 한발 일찍 붙었다가 거절될 수 있다. 잠시 뒤 다시 붙인다.
      console.error(kind, e.code);
      const k = (st.retry[kind] || 0) + 1;
      st.retry[kind] = k;
      delete st.subs[kind];
      if (k <= 3) setTimeout(onChange, 1200 * k);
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
    sub('lchat', ro && ro.love ? g : null, chatSub('lchat', 60));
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

const SCREENS = {
  lobby: [lobbyHtml, fillLobby], night: [nightHtml, fillNight], day: [dayHtml, fillDay],
  vote: [voteHtml, fillVote], end: [endHtml, fillEnd]
};

function render() {
  if (!st.R) return;
  const r = room();
  if (!r) {
    if (st.key !== 'wait') { st.key = 'wait'; app.innerHTML = '<p class="dim pad">방을 불러오는 중</p>'; }
    return;
  }
  theme(r.phase === 'day' || r.phase === 'vote' ? 'day' : 'night');
  scenes(r);
  const scr = SCREENS[r.phase];
  if (!scr) return;
  const ro = myRole();
  const alive = isAlive(r, st.me);
  const key = [r.phase, r.g, r.d, ro ? ro.role : '-', ro && ro.joined ? 'J' : '', ro && ro.used ? 'U' : '', ro && ro.love ? 'L' : '',
    alive ? 'A' : 'D', r.muted === st.me ? 'M' : '', v3() ? '3' : ''].join(':');
  const was = st.key;
  let memoOn = false;
  if (key !== st.key) {
    st.key = key;
    // 단계가 바뀌면 맨 위부터 보이게
    const ph = `${r.phase}:${r.g}:${r.d || 0}`;
    if (st.ph !== ph) { st.ph = ph; st.memoAt = null; scrollTo(0, 0); }
    memoOn = !!(document.activeElement && document.activeElement.dataset.memo);
    const drafts = [...app.querySelectorAll('.chat input')].map(i => [i.dataset.kind, i.value, i === document.activeElement]);
    app.innerHTML = barHtml('마피아', st.code) + scr[0](r);
    bindHold(14);
    app.querySelectorAll('.chat input').forEach(inp => inp.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) sendChat(inp.dataset.kind);
    }));
    // 쓰던 글은 화면이 바뀌어도 남긴다
    drafts.forEach(([k, v, on]) => {
      const inp = app.querySelector(`.chat input[data-kind="${k}"]`);
      if (inp) { inp.value = v; if (on) inp.focus({ preventScroll: true }); }
    });
    Object.keys(st.msgs).forEach(fillChat);
    mountVillage();
  }
  scr[1](r);
  if (key !== was && memoOn) { const inp = app.querySelector('[data-memo]'); if (inp) inp.focus({ preventScroll: true }); }
  tick();
  feedVillage();
}

// 두 칸 배치: PC에서는 오른쪽에 채팅이 붙고, 휴대폰에서는 아래로 이어진다
const cols = (cls, main, side) => `<section class="${cls} cols"><div class="main">${main}</div><aside class="side">${side}</aside></section>`;

/* 3D 마을 */

let V = null, vLoad = null;
const v3 = () => localStorage.getItem(V3_KEY) !== 'off';
const stage = () => (v3() ? '<div class="stage" data-stage></div>' : '');

function flip3d() {
  localStorage.setItem(V3_KEY, v3() ? 'off' : 'on');
  st.key = '';
  render();
  return v3();
}

async function mountVillage() {
  if (!app.querySelector('[data-stage]')) { if (V) V.unmount(); return; }
  if (!vLoad) {
    vLoad = import('./village.js?v=4').then(m => m.createVillage()).catch(e => { console.error('village', e); return null; });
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
    const k = n.filter(x => x.d === r.d && (x.k === 'kill' || x.k === 'shot')).pop();
    if (k) event = { key: `${st.code}${k.k[0]}${r.g}:${r.d}`, type: 'kill', u: k.u };
  } else if (r.phase === 'night' || r.phase === 'end') {
    const x = n.filter(y => y.k === 'exec').pop();
    if (x && (r.phase === 'end' || x.d === r.d - 1)) event = { key: `${st.code}x${r.g}:${x.d}`, type: 'exec', u: x.u };
  }
  V.update({
    phase: r.phase,
    houses: ids.map(u => ({ u, name: nameOf(u), alive: lobby || isAlive(r, u), me: u === st.me })),
    // 영상이 나오는 동안에는 마을 연출을 미뤘다가 영상이 끝나면 보여 준다
    votes, event: fx.fx.busy() ? null : event
  });
}

/* 사건 영상과 소리 */

fx.fx.onIdle(() => feedVillage());

const two = i => String(i).padStart(2, '0');

// 곧 나올 수 있는 사인 영상을 미리 받아 둔다. 후보는 모두가 똑같이 계산하므로 누가 뭘 골랐는지는 드러나지 않는다.
function warm(r) {
  const key = `${st.code}:${r.g}:${r.d}:${r.phase}`;
  if (st.warm === key || !fx.fx.scenes()) return;
  st.warm = key;
  if (r.phase === 'night') fx.fx.preload([...causeOpts(r).map(i => `k${two(i)}`),
    ...[['gunner', 'shot'], ['ghoul', 'drag'], ['priest', 'up']].filter(([k]) => r.set[k]).map(x => x[1])]);
  if (r.phase === 'day') fx.fx.preload([`x${two(execCause(r))}`]);
}

function scenes(r) {
  fx.bgm({ lobby: 'mafia-day', night: 'mafia-night', day: 'mafia-day', vote: 'mafia-day' }[r.phase] || null);
  const now = { code: st.code, g: r.g, phase: r.phase, d: r.d || 0, shot: (r.news || []).some(x => x.k === 'shot') };
  // 게임을 시작하면 판 번호가 오르므로, 대기실에서 넘어온 경우는 판 번호가 달라도 같은 흐름으로 본다
  const L = st.last;
  const was = L && L.code === st.code && (L.g === r.g || L.phase === 'lobby') ? L : null;
  st.last = now;
  warm(r);
  const n = r.news || [], seed = `${st.code}:${r.g}:${now.d}`;
  const find = (k, d) => n.find(x => x.k === k && x.d === d);
  const play = (ev, title, sub, line = ev, after) => fx.play({ ev, seed, title, sub, line, after });
  const clip = (ev, title, sub, line, v) => fx.play({ ev, seed, title, sub, line, v, low: true });
  // 밤 습격: 누가 당했는지 숨긴 채 사인 영상 → 뜸 → 결과
  const attack = c => {
    const i = Number.isInteger(c) && KILL_EVENT[c] ? c : 13;
    clip(`k${two(i)}`, '누군가가', KILL_EVENT[i], 'mafia-attack');
    clip('suspense', '', '', null);
  };
  const killed = d => {
    const k = find('kill', d);
    if (k) {
      attack(k.c);
      clip('dead', nameOf(k.u), k.role ? `희생자 (${roleText(k)})` : '희생자', 'mafia-dead');
      return k;
    }
    const s = find('save', d);
    if (s) {
      attack(s.kc);
      clip('rv', '의사가 해결', SAVE_HOW[s.c] || SAVE_HOW[0], 'mafia-revive', SAVE_HOW[s.c] ? s.c : 0);
      return s;
    }
    const a = find('armor', d);
    if (a) {
      attack(a.kc);
      clip('armor', '방탄복이 막음', '', 'mafia-armor');
      return a;
    }
    return null;
  };
  const executed = d => {
    const x = find('exec', d);
    if (x) {
      const i = Number.isInteger(x.c) && EXEC[x.c] ? x.c : 1;
      clip(`x${two(i)}`, nameOf(x.u), EXEC[i] + (x.role ? ` (${roleText(x)})` : ''), 'mafia-exec');
    }
    return x;
  };
  const dragged = (d, at) => {
    const x = n.find(y => y.k === 'drag' && y.d === d && y.at === at);
    if (x) clip('drag', nameOf(x.u), `물귀신 ${nameOf(x.by)}의 길동무${x.role ? ` (${roleText(x)})` : ''}`, 'mafia-drag');
  };
  const revived = d => {
    const x = find('revive', d);
    if (x) clip('up', nameOf(x.u), '되살아남', 'mafia-up');
  };
  // 낮에 쏜 총은 단계가 그대로여도 바로 보여 준다
  if (was && was.g === r.g && !was.shot && now.shot) {
    const x = n.find(y => y.k === 'shot');
    clip('shot', nameOf(x.u), `${nameOf(x.by)}의 총에 맞음${x.role ? ` (${roleText(x)})` : ''}`, 'mafia-shot');
    dragged(x.d, 'day');
    if (find('guilt', x.d)) clip('dead', nameOf(x.by), '엉뚱한 사람을 쏜 죄', 'mafia-dead');
  }
  if (!was || (was.phase === r.phase && was.d === now.d)) return;
  if (was.phase === 'lobby' && r.phase === 'night') return play('mafia-start', '밤 1', '', 'mafia-start', 'mafia-night');
  if (was.phase === 'night' && r.phase === 'day') {
    if (!killed(now.d)) play('mafia-calm', `낮 ${now.d}`, '아무도 죽지 않았습니다');
    dragged(now.d, 'night');
    revived(now.d);
    return;
  }
  if (was.phase === 'day' && r.phase === 'vote') return fx.voice('mafia-vote');
  if (was.phase === 'vote' && r.phase === 'night') {
    if (executed(now.d - 1)) { dragged(now.d - 1, 'vote'); return fx.voice('mafia-night', 4.6); }
    const im = find('immune', now.d - 1);
    return play('mafia-night', `밤 ${now.d}`, im ? `${nameOf(im.u)}, 정치인이라 처형을 피함` : '처형 없음', 'mafia-novote', 'mafia-night');
  }
  if (r.phase === 'end' && r.res) {
    if (was.phase === 'vote') { executed(now.d); dragged(now.d, 'vote'); }
    if (was.phase === 'night') { killed(now.d); dragged(now.d, 'night'); revived(now.d); }
    const w = WIN[r.res.win] || WIN.citizen;
    play(w.ev, w.title);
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
  const send = () => C.addDoc(C.collection(C.db, COL, st.code, kind), {
    u: st.me, n: nameOf(st.me).slice(0, 12), t: t.slice(0, 200), at: C.serverTimestamp(), g: r.g
  });
  try {
    try { await send(); } catch (e) {
      // 거절되면 로그인을 새로 받아 한 번만 더 보낸다
      if (!/permission-denied/.test(e.code)) throw e;
      console.error('chat', kind, e.code, r.phase, C.auth.currentUser && C.auth.currentUser.uid === st.me);
      if (!C.auth.currentUser || C.auth.currentUser.uid !== st.me) throw new Error('로그인이 바뀌었습니다. 새로고침해 주세요');
      await C.auth.currentUser.getIdToken(true);
      await new Promise(ok => setTimeout(ok, 700));
      const now = room();
      if (!now || now.g !== r.g || now.phase !== r.phase) throw new Error('단계가 바뀌어 보내지 못했습니다');
      await send();
    }
  } catch (e) {
    const box = app.querySelector(`.chat input[data-kind="${kind}"]`);
    if (box && !box.value) box.value = t;
    toast(C.errText(e));
  }
}

const ghostHtml = () => `<h2 class="label">유령끼리</h2>${chatHtml('gchat', true, '죽은 사람에게만 보입니다')}`;

/* 대기실 */

function lobbyHtml() {
  return cols('lobby', `
    ${stage()}
    <div class="bigcode"><span>${esc(st.code)}</span><button class="chip" data-act="copy">초대 링크 복사</button></div>
    <h2 class="label" data-fill="count"></h2>
    <ul class="people" data-fill="people"></ul>
    <div data-fill="settings"></div>
    <div class="foot" data-fill="start"></div>`, `
    <h2 class="label">채팅</h2>
    ${chatHtml('chat', true, '메시지')}`);
}

function rulesProblem(r, n) {
  const s = r.set;
  const need = s.mafia + (s.police ? 1 : 0) + (s.doctor ? 1 : 0)
    + EXTRA.reduce((a, k) => a + (s[k] && k !== 'lover' ? 1 : 0), 0);
  if (n < MIN) return `${MIN}명부터 시작`;
  if ((s.mafia + (s.spy ? 1 : 0) + (s.con ? 1 : 0)) * 2 >= n) return '마피아가 너무 많습니다';
  if (need > n) return '사람이 모자랍니다';
  return '';
}

const STEP_LABEL = { mafia: '마피아', night: '밤', day: '낮 토론', vote: '투표' };
const sec = v => (v >= 60 ? `${Math.floor(v / 60)}분${v % 60 ? ' ' + (v % 60) + '초' : ''}` : `${v}초`);

const tipName = (k, cls = '') => `<span class="tipn ${cls}" tabindex="0">${ROLE[k]}</span>`;

// 직업 설명 풍선. 화면을 다시 그려도 남도록 body에 하나만 둔다
let tip = null;
function hideTip() { if (tip) { clearInterval(tip.timer); tip.el.remove(); tip = null; } }
function placeTip() {
  const a = tip.row.querySelector('.tipn').getBoundingClientRect(), e = tip.el;
  if (a.bottom < 0 || a.top > innerHeight) return hideTip();
  const below = a.bottom + 6 + e.offsetHeight <= innerHeight - 8;
  e.style.left = `${Math.max(12, Math.min(a.left, innerWidth - e.offsetWidth - 12))}px`;
  e.style.top = `${below ? a.bottom + 6 : a.top - 6 - e.offsetHeight}px`;
}
function showTip(row, mouse = false) {
  if (tip && tip.row === row) return;
  hideTip();
  const el = document.createElement('div'), k = row.dataset.tip;
  el.className = 'tip'; el.setAttribute('role', 'status'); el.textContent = INFO[k];
  document.body.appendChild(el);
  tip = { row, el, mouse };
  placeTip();
  // 방장이 설정을 바꾸면 줄이 새로 그려진다
  tip.timer = setInterval(() => {
    if (tip.row.isConnected) return;
    const again = document.querySelector(`[data-tip="${k}"]`);
    if (again) { tip.row = again; placeTip(); } else hideTip();
  }, 200);
}
const tipRow = e => (e.target.closest ? e.target.closest('[data-tip]') : null);
const hover = e => { const row = tipRow(e); if (row) showTip(row, true); else hideTip(); };
// 손가락이나 키보드로 연 설명은 가만히 있는 마우스가 바꾸지 못하게 한다
document.addEventListener('pointerover', e => { if (e.pointerType === 'mouse' && !(tip && !tip.mouse)) hover(e); });
document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && tip && !tip.mouse && (e.movementX || e.movementY)) hover(e); });
document.addEventListener('pointerdown', e => { if (!tipRow(e)) hideTip(); });
document.addEventListener('click', e => {
  const row = tipRow(e);
  if (!row || e.target.closest('button')) return;
  if (tip && tip.row === row && e.pointerType !== 'mouse') hideTip(); else showTip(row);
});
document.addEventListener('focusin', e => { const row = tipRow(e); if (row && e.target.matches('.tipn:focus-visible')) showTip(row); });
document.addEventListener('focusout', e => {
  if (!e.target.matches('.tipn')) return;
  // 화면을 다시 그려서 포커스가 풀린 것이면 그대로 둔다
  setTimeout(() => { if (tip && e.target.isConnected && tip.row.contains(e.target)) hideTip(); });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
document.addEventListener('scroll', () => { if (tip) placeTip(); }, true);

// 방 설정. 모두에게 똑같이 보이고 방장만 누를 수 있다
function setHtml(s, can) {
  const off = can ? '' : 'disabled';
  const step = (k, lo, hi, by, fmt) => {
    const v = s[k];
    const btn = (d, end) => `<button data-act="step" data-k="${k}" data-d="${d}" data-lo="${lo}" data-hi="${hi}" ${end ? 'disabled' : off} aria-label="${STEP_LABEL[k]} ${d < 0 ? '줄이기' : '늘리기'}">${d < 0 ? '−' : '+'}</button>`;
    return `<div class="row"><span>${STEP_LABEL[k]}</span><div class="stepper">${btn(-by, v <= lo)}<b>${fmt(v)}</b>${btn(by, v >= hi)}</div></div>`;
  };
  const sw = (k, label) => `<div class="row"${INFO[k] ? ` data-tip="${k}"` : ''}><span>${label}</span><button class="switch${s[k] ? ' on' : ''}" data-act="toggle" data-k="${k}" role="switch" aria-checked="${!!s[k]}" aria-label="${ROLE[k] || '죽으면 직업 공개'}" ${off}><i></i></button></div>`;
  return `<div class="rows${can ? '' : ' locked'}">
    ${step('mafia', 1, 8, 1, v => `${v}명`)}
    ${sw('police', tipName('police'))}
    ${sw('doctor', tipName('doctor'))}
    ${step('night', 20, 120, 10, sec)}
    ${step('day', 30, 300, 30, sec)}
    ${step('vote', 15, 90, 15, sec)}
    ${sw('reveal', '죽으면 직업 공개')}
  </div>
  <h2 class="label">추가 직업</h2>
  <div class="rows extra${can ? '' : ' locked'}">${EXTRA.map(k => sw(k, tipName(k, `role ${k}`) + `${k === 'lover' ? ' <span class="dim">2명, 직업과 겹침</span>' : ''}`)).join('')}</div>`;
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
  const host = amHost();
  setFill('settings', setHtml(r.set, host));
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
  const names = us => (us || []).map(u => esc(nameOf(u))).join(', ');
  const list = (xs, f) => (xs || []).length ? `<span class="found">${xs.map(c => `<span>${f(c)}</span>`).join('')}</span>` : '';
  switch (ro.role) {
    case 'mafia': return ro.mates.length ? `동료 ${names(ro.mates)}` : '동료 없음';
    case 'police': return list(ro.checks, c => `${esc(nameOf(c.t))} ${c.m ? '<b class="red">마피아</b>' : '시민 편'}`);
    case 'doctor': return '밤마다 한 명을 살림';
    case 'soldier': return ro.used ? '방탄복을 이미 썼음' : '습격을 한 번 버팀';
    case 'reporter': return ro.used ? '특종을 이미 냈음' : '한 번, 고른 사람의 직업을 아침에 공개';
    case 'politician': return '투표로 처형되지 않음, 내 표는 2표';
    case 'medium': return list(ro.checks, c => `${esc(nameOf(c.t))} ${roleHtml(c)}`) || '밤마다 죽은 사람 한 명의 직업 확인';
    case 'gunner': return ro.used ? '총알이 없음' : '낮에 한 번, 생존자 이름을 누르고 쏘기<br>마피아 편이 아니면 나도 죽음';
    case 'detective': return list(ro.checks, c => `${esc(nameOf(c.t))} → ${c.v ? esc(nameOf(c.v)) : '안 고름'}`) || '고른 사람이 그날 밤 누구를 골랐는지 봄';
    case 'ghoul': return '죽으면 그날 밤에 고른 사람을 데려감';
    case 'priest': return ro.used ? '이미 한 명을 되살림' : '한 번, 죽은 사람을 되살림';
    case 'con': return `마피아 편, 고른 사람이 경찰에게 마피아로 보임<br>마피아 ${names(ro.mates)}`;
    case 'thug': return '고른 사람은 다음 날 투표 못 함';
    case 'spy': return (ro.joined ? '<b class="red">마피아와 합류함</b>' : '마피아 편, 마피아를 찾으면 합류')
      + list(ro.checks, c => `${esc(nameOf(c.t))} ${roleHtml(c)}`);
    case 'clown': return '투표로 처형되면 혼자 승리';
    default: return '';
  }
}

function faceHtml() {
  const ro = myRole();
  if (!ro) return '<span class="dim">받는 중</span>';
  const note = roleNote(ro);
  return `<span class="role ${ro.role}">${ROLE[ro.role]}</span>${ro.love ? `<small><b class="role lover">연인</b> ${esc(nameOf(ro.love))}</small>` : ''}${note ? `<small>${note}</small>` : ''}`;
}

const headHtml = title => `<div class="head"><h1>${title}</h1><span class="timer" data-timer></span></div>`;

/* 밤 */

function nightAction(r) {
  const ro = myRole();
  if (!inGame() || !isAlive(r, st.me)) return null;
  if (!ro) return { title: '', list: [] };
  const others = aliveList(r).filter(u => u !== st.me);
  const dead = r.order.filter(u => !isAlive(r, u));
  switch (ro.role) {
    case 'mafia': return { title: '죽일 사람', list: others.filter(u => !ro.mates.includes(u)) };
    case 'doctor': return { title: '살릴 사람', list: aliveList(r) };
    case 'police': return { title: '조사할 사람', list: others };
    case 'reporter': if (!ro.used) return { title: '특종 낼 사람', list: others }; break;
    case 'medium': if (dead.length) return { title: '불러낼 사람', list: dead }; break;
    case 'thug': return { title: '협박할 사람', list: others };
    case 'detective': return { title: '뒤쫓을 사람', list: others };
    case 'ghoul': return { title: '죽으면 데려갈 사람', list: others };
    case 'priest': {
      const back = dead.filter(u => !isOut(u));
      if (!ro.used && back.length) return { title: '되살릴 사람', list: back };
      break;
    }
    case 'con': return { title: '누명 씌울 사람', list: others.filter(u => !(ro.mates || []).includes(u)) };
    case 'spy': return { title: '알아볼 사람', list: others.filter(u => !(ro.mates || []).includes(u)) };
  }
  return { title: '의심 가는 사람', list: others };
}

function nightHtml(r) {
  const ro = myRole();
  const a = nightAction(r);
  const alive = isAlive(r, st.me);
  return cols('play', `
    ${headHtml(`밤 ${r.d}`)}
    ${stage()}
    <div class="news" data-fill="news"></div>
    ${cardHtml(r)}
    ${ro && ro.role === 'mafia' && alive ? '<h2 class="label">사인</h2><div class="causes" data-fill="causes"></div>' : ''}
    ${a ? `<h2 class="label">${a.title}</h2><div class="grid" data-fill="targets"></div>`
        : `<p class="quiet">${inGame() ? '죽었습니다' : '관전 중'}</p>`}
    <div class="foot" data-fill="host"></div>`, `
    ${mafiaSide(ro) && alive ? `<h2 class="label">마피아끼리</h2>${chatHtml('mchat', true, '같은 편에게만 보입니다')}` : ''}
    ${ro && ro.love && alive ? `<h2 class="label">연인끼리</h2>${chatHtml('lchat', true, '연인에게만 보입니다')}` : ''}
    ${ghost(r) ? ghostHtml() : ''}`);
}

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
const execCause = r => Math.floor(seeded(`${st.code}:${r.g}:${r.d}:x`)() * EXEC.length);
function chosenCause(r) {
  const opts = causeOpts(r);
  const team = cur(st.team, r) ? st.team : null;
  if (team && opts.includes(team.c)) return team.c;
  const mine = st.cause[`${r.g}:${r.d}`];
  return opts.includes(mine) ? mine : opts[0];
}

// 밤 화면 위에 바로 전 투표 결과를 띄운다
function lastVote(r) {
  return r.news.filter(x => x.d === r.d - 1 && (['exec', 'novote', 'immune'].includes(x.k) || (x.k === 'drag' && x.at === 'vote')))
    .map(x => `<p>${newsText(x)}</p>`).join('');
}

function fillNight(r) {
  const ro = myRole();
  const a = nightAction(r);
  setFill('news', lastVote(r));
  setFill('face', faceHtml());
  if (ro && ro.role === 'mafia' && isAlive(r, st.me)) {
    const c = chosenCause(r);
    setFill('causes', causeOpts(r).map(i => `<button class="cause${i === c ? ' on' : ''}" data-act="cause" data-i="${i}">${esc(KILL[i])}</button>`).join(''));
  }
  if (a) {
    const team = ro && ro.role === 'mafia' && cur(st.team, r) ? st.team : null;
    const chosen = team ? team.t : (cur(st.myAct, r) ? st.myAct.t : null);
    const m = memos(r);
    setFill('targets', a.list.map(u => `<button class="pick${chosen === u ? ' on' : ''}${isAlive(r, u) ? '' : ' gone'}" data-act="night" data-u="${u}">
        <span>${esc(nameOf(u))}${knownHtml(r, u)}</span>${team && team.t === u && team.by !== st.me ? `<small>${esc(nameOf(team.by))}</small>` : ''}${memoHtml(m, u)}</button>`).join(''));
  }
  setFill('host', amHost() ? '<button class="btn line" data-act="skip">밤 끝내기</button>' : '');
}

/* 메모: 이 기기에만 저장되고 새 판이 시작되면 비워진다 */

const MEMO_KEY = 'mafia-memo';
const memoId = r => `${st.code}:${r.g}`;
function memos(r) {
  try { const x = JSON.parse(localStorage.getItem(MEMO_KEY)); return x && x.id === memoId(r) ? x.m : {}; } catch (e) { return {}; }
}
function saveMemo(u, t) {
  const r = room(), m = memos(r);
  if (t.trim()) m[u] = t.trim(); else delete m[u];
  localStorage.setItem(MEMO_KEY, JSON.stringify({ id: memoId(r), m }));
}
const memoHtml = (m, u) => m[u] ? `<small class="mm">${esc(m[u])}</small>` : '';

/* 알아낸 직업: 모두에게 공개된 것은 모두에게, 내가 알아낸 것은 나에게만 이름 옆에 보인다 */

const KN_KEY = 'mafia-known';
const knownOn = () => localStorage.getItem(KN_KEY) !== 'off';
function flipKnown() {
  localStorage.setItem(KN_KEY, knownOn() ? 'off' : 'on');
  render();
  return knownOn();
}
function publicJob(r, u) {
  let x = null;
  r.news.forEach(n => {
    if (n.u === u && n.role) x = { role: n.role, l: n.l || (x && x.l) };
    else if (x) return;
    else if (n.k === 'immune' && n.u === u) x = { role: 'politician' };
    else if (n.k === 'shot' && n.by === u) x = { role: 'gunner' };
    else if (n.k === 'drag' && n.by === u) x = { role: 'ghoul' };
  });
  return x;
}
function knownHtml(r, u) {
  const tag = (cls, t) => `<small class="kn role ${cls}">${t}</small>`;
  const x = publicJob(r, u), ro = myRole();
  let job = x ? tag(x.role, ROLE[x.role]) : '', love = !!(x && x.l);
  if (ro && knownOn() && u !== st.me) {
    const c = (ro.checks || []).filter(y => y.t === u).pop();
    if (c && c.l) love = true;
    if (ro.love === u) love = true;
    if (!job && c && c.role) job = tag(c.role, ROLE[c.role]);
    if (!job && (ro.mates || []).includes(u)) job = tag('mafia', ro.role === 'mafia' ? '동료' : '마피아');
    if (!job && c && ro.role === 'police') job = c.m ? tag('mafia', '마피아') : tag('citizen', '시민 편');
  }
  return job + (love ? tag('lover', '연인') : '');
}

function fillAlive(r) {
  const m = memos(r), u = st.memoAt;
  setFill('alive', r.order.map(x => `<button class="who${isAlive(r, x) ? '' : ' gone'}${u === x ? ' on' : ''}" data-act="memo" data-u="${x}" ${x === st.me ? 'disabled' : ''}><span class="nm">${esc(nameOf(x))}</span>${knownHtml(r, x)}${memoHtml(m, x)}</button>`).join(''));
  setFill('memo', u ? `<input data-memo="${u}" maxlength="20" autocomplete="off" enterkeyhint="done" placeholder="${esc(nameOf(u))} 메모" aria-label="${esc(nameOf(u))} 메모">${canShoot(r, u) ? `<button class="btn" data-act="shoot" data-u="${u}">쏘기</button>` : ''}` : '');
  const inp = app.querySelector('[data-memo]');
  if (inp && inp !== document.activeElement) inp.value = m[u] || '';
}

function openMemo(u) {
  st.memoAt = st.memoAt === u ? null : u;
  fillAlive(room());
  const inp = app.querySelector('[data-memo]');
  if (inp) inp.focus({ preventScroll: true });
}

app.addEventListener('input', e => {
  const u = e.target.dataset.memo;
  if (u && st.R && room()) { saveMemo(u, e.target.value); fillAlive(room()); }
});
app.addEventListener('keydown', e => {
  if (e.target.dataset.memo && e.key === 'Enter' && !e.isComposing) openMemo(e.target.dataset.memo);
});

/* 낮 */

// 마피아가 고른 사인. 안 골랐으면 아무거나
const killCause = tm => (Number.isInteger(tm.c) && KILL[tm.c] ? tm.c : rand(KILL.length));

function newsText(n) {
  const who = `<b>${esc(nameOf(n.u))}</b>`;
  const role = n.role ? ` <span class="dim">(${roleText(n)})</span>` : '';
  const by = n.by ? `<b>${esc(nameOf(n.by))}</b>` : '';
  switch (n.k) {
    case 'kill': return `${who}, ${esc(KILL[n.c] || '사망')}${role}`;
    case 'save': return esc(SAVE[n.c] || SAVE[0]);
    case 'armor': return esc(ARMOR[n.c] || ARMOR[0]);
    case 'none': return '조용한 밤';
    case 'report': return `특종! ${who}의 직업은 ${roleHtml(n)}`;
    case 'threat': return `${who}, 건달에게 협박받아 오늘 투표 못 함`;
    case 'exec': return `${who}, ${esc(EXEC[n.c] || '처형')}${role}`;
    case 'immune': return `${who}, 정치인이라 처형을 피함`;
    case 'novote': return `처형 없음 <span class="dim">(${{ tie: '동점', skip: '기권이 많음', none: '표 없음' }[n.why] || ''})</span>`;
    case 'shot': return `${who}, ${by}의 총에 맞음${role}`;
    case 'guilt': return `${who}, 엉뚱한 사람을 쏴서 함께 사망`;
    case 'drag': return `${who}, 물귀신 ${by}에게 끌려감${role}`;
    case 'revive': return `${who} 되살아남`;
    case 'left': return `${who} 나감`;
  }
  return '';
}

function dayHtml(r) {
  return cols('play', `
    ${headHtml(`낮 ${r.d}`)}
    ${stage()}
    <div class="news" data-fill="news"></div>
    ${cardHtml(r)}
    <h2 class="label">생존자</h2>
    <div class="alive" data-fill="alive"></div>
    <div class="memo" data-fill="memo"></div>
    <div class="foot" data-fill="host"></div>`, `
    <h2 class="label">토론</h2>
    ${chatHtml('chat', isAlive(r, st.me), '메시지')}
    ${ghost(r) ? ghostHtml() : ''}`);
}

function morning(r) {
  return r.news.filter(n => n.d === r.d && (isNight(n) || ['left', 'shot', 'guilt'].includes(n.k) || (n.k === 'drag' && n.at === 'day')))
    .map(n => `<p>${newsText(n)}</p>`).join('') || '<p>조용한 밤</p>';
}

function fillDay(r) {
  setFill('news', morning(r));
  setFill('face', faceHtml());
  fillAlive(r);
  setFill('host', amHost() ? '<button class="btn line" data-act="skip">바로 투표</button>' : '');
}

/* 투표 */

function votedNow(r, u) {
  const v = P()[u] && P()[u].vote;
  return v && v.g === r.g && v.d === r.d ? v.t : null;
}
const voters = r => aliveList(r).filter(u => u !== r.muted);
const canVote = r => isAlive(r, st.me) && r.muted !== st.me;

function voteHtml(r) {
  return cols('play', `
    ${headHtml(`투표 ${r.d}`)}
    ${stage()}
    <p class="sub" data-fill="count"></p>
    ${cardHtml(r)}
    <div class="grid" data-fill="ballot"></div>
    ${canVote(r) ? '<button class="btn line skipvote" data-act="ballot" data-u="skip" data-fill="skipbtn">기권</button>' : ''}
    ${r.muted === st.me && isAlive(r, st.me) ? '<p class="quiet">협박받아 오늘은 투표 못 함</p>' : ''}
    <div class="foot" data-fill="host"></div>`, `
    <h2 class="label">토론</h2>
    ${chatHtml('chat', isAlive(r, st.me), '메시지')}
    ${ghost(r) ? ghostHtml() : ''}`);
}

function fillVote(r) {
  const vs = voters(r);
  const tally = {};
  let done = 0;
  vs.forEach(u => { const t = votedNow(r, u); if (t) { done++; tally[t] = (tally[t] || 0) + 1; } });
  setFill('count', `${done} / ${vs.length} 투표함`);
  setFill('face', faceHtml());
  const my = votedNow(r, st.me);
  const can = canVote(r), m = memos(r);
  setFill('ballot', aliveList(r).map(u => `<button class="pick${my === u ? ' on' : ''}" data-act="ballot" data-u="${u}" ${can ? '' : 'disabled'}>
      <span>${esc(nameOf(u))}${knownHtml(r, u)}</span>${u === st.me ? '<small>나</small>' : memoHtml(m, u)}<span class="votes">${tally[u] > 8 ? `● ${tally[u]}` : '●'.repeat(tally[u] || 0)}</span></button>`).join(''));
  const sk = app.querySelector('.skipvote');
  if (sk) sk.classList.toggle('on', my === 'skip');
  setFill('skipbtn', `기권${tally.skip ? ` ${tally.skip}` : ''}`);
  setFill('host', amHost() ? '<button class="btn line" data-act="skip">투표 마감</button>' : '');
}

/* 끝 */

function endHtml() {
  return cols('play', `
    ${stage()}
    <div data-fill="res"></div>
    <div class="foot" data-fill="host"></div>`, `
    <div data-fill="endlog"></div>
    <h2 class="label">채팅</h2>
    ${chatHtml('chat', true, '메시지')}`);
}

const SIDE = { mafia: 0, spy: 0, con: 0, clown: 1 };

function fillEnd(r) {
  const x = r.res;
  if (!x) return;
  const order = r.order.slice().sort((a, b) => (SIDE[x.roles[a]] ?? 2) - (SIDE[x.roles[b]] ?? 2));
  setFill('res', `
    <div class="verdict ${x.win}">${(WIN[x.win] || WIN.citizen).title}</div>
    ${x.win === 'clown' ? `<p class="sub">${esc(nameOf(x.clown))}, 처형당하는 데 성공</p>` : ''}
    <ul class="roles">${order.map(u => `<li class="${isAlive(r, u) ? '' : 'gone'}">
      <span class="nm">${esc(nameOf(u))}${u === st.me ? ' <em>나</em>' : ''}</span>
      <span>${roleHtml({ role: x.roles[u], l: (x.lovers || []).includes(u) })}</span></li>`).join('')}</ul>`);
  setFill('endlog', `<h2 class="label">기록</h2>
    <ol class="log2">${r.news.map(n => `<li><span class="dim">${n.k === 'left' ? '' : (isNight(n) ? '밤' : '낮') + ' ' + n.d}</span> ${newsText(n)}</li>`).join('')}</ol>`);
  setFill('host', amHost() ? '<button class="btn" data-act="lobby">다시 하기</button>' : '<p class="dim center">대기 중</p>');
}

/* ---------- 버튼 ---------- */

app.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled || !st.R) return;
  const a = b.dataset.act;
  try {
    if (a === 'settings') {
      const r = room();
      return openSettings([{ key: '3d', label: '3D 마을', on: v3, flip: flip3d }, { key: 'known', label: '알아낸 직업 표시', on: knownOn, flip: flipKnown }], r && r.phase !== 'lobby' ? setHtml(r.set, false) : '');
    }
    if (a === 'copy') return await copyLink(b, st.code);
    if (a === 'leave') return await leave();
    if (a === 'send') return await sendChat(b.dataset.kind);
    if (a === 'night') return await nightPick(b.dataset.u);
    if (a === 'memo') return openMemo(b.dataset.u);
    if (a === 'shoot') return await shoot(b.dataset.u);
    if (a === 'cause') return await causePick(Number(b.dataset.i));
    if (a === 'ballot') {
      const r = room();
      if (r.phase !== 'vote' || !canVote(r)) return;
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
    if (a === 'skip') return nextPhase(r);
    if (a === 'lobby') return await toLobby();
  } catch (err) { toast(C.errText(err)); }
});

async function nightPick(u) {
  const r = room(), ro = myRole();
  if (r.phase !== 'night' || !ro || !isAlive(r, st.me)) return;
  if (ro.role !== 'mafia') return await C.setDoc(R().ref('acts', st.me), { g: r.g, d: r.d, t: u });
  // 마피아는 같이 쓰는 표적과 자기 선택을 같은 시각으로 한 번에 저장한다
  const pick = { g: r.g, d: r.d, t: u, c: chosenCause(r), at: C.serverTimestamp() };
  const b = C.writeBatch(C.db);
  b.set(R().ref('team', 'm'), { ...pick, by: st.me });
  b.set(R().ref('acts', st.me), pick);
  await b.commit();
}

// 총잡이: 낮에 생존자 이름을 누르면 쏘기 버튼이 나온다. 결과는 방장 화면이 처리한다
function canShoot(r, u) {
  const ro = myRole();
  return r.phase === 'day' && !!ro && ro.role === 'gunner' && !ro.used && isAlive(r, st.me) && u !== st.me && isAlive(r, u)
    && !(cur(st.myAct, r) && st.myAct.shot);
}
async function shoot(u) {
  const r = room();
  if (!canShoot(r, u)) return;
  if (!confirm(`${nameOf(u)}, 이 사람을 쏠까요?`)) return;
  if (room().phase !== 'day') return toast('낮이 끝났습니다');
  await C.setDoc(R().ref('acts', st.me), { g: r.g, d: r.d, t: u, shot: true });
}

async function causePick(i) {
  const r = room(), ro = myRole();
  if (r.phase !== 'night' || !ro || ro.role !== 'mafia' || !isAlive(r, st.me) || !causeOpts(r).includes(i)) return;
  st.cause[`${r.g}:${r.d}`] = i;
  const team = cur(st.team, r) ? st.team : null;
  if (team) await C.setDoc(R().ref('team', 'm'), { ...team, at: team.at || C.serverTimestamp(), c: i });
  else render();
}

async function leave() {
  const r = room();
  if (r && r.phase !== 'lobby' && r.phase !== 'end' && inGame() && !confirm('게임에서 나갈까요?')) return;
  const c = st.R;
  try { await c.leave(); } catch { c.stop(); }
  leftRoom('');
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

// 마피아가 다 죽으면 시민 승리, 마피아 편(스파이, 사기꾼 포함)이 나머지 이상이면 마피아 승리
function winner(alive, roles) {
  const live = Object.keys(alive).filter(u => alive[u]);
  const m = live.filter(u => roles[u] === 'mafia').length;
  const team = m + live.filter(u => roles[u] === 'spy' || roles[u] === 'con').length;
  if (m === 0) return 'citizen';
  if (team >= live.length - team) return 'mafia';
  return null;
}

// 단계마다 할 일. 시간이 다 되거나 모두 고르면 방장 화면이 다음으로 넘긴다.
const PHASE_STEP = { night: () => resolveNight, day: () => startVote, vote: () => resolveVote };

function nextPhase(r) {
  const f = PHASE_STEP[r.phase];
  if (f) once(`${r.phase}${r.g}:${r.d}`, f());
}

function direct() {
  if (!amHost()) return;
  const r = room();
  if (!r || !R().ready || !PHASE_STEP[r.phase]) return;
  const gone = r.order.filter(u => isAlive(r, u) && isOut(u));
  if (gone.length) {
    const key = `left${r.g}:${r.phase}:${r.d}:${gone.join(',')}`;
    return once(key, async () => { if (!await markLeft(gone)) st.done.delete(key); });
  }
  if (r.phase === 'day' && !r.news.some(x => x.k === 'shot')) {
    const u = r.order.find(x => isAlive(r, x) && cur(st.hostActs[x], r) && st.hostActs[x].shot);
    const key = u && `shot${r.g}:${u}:${st.hostActs[u].t}`;
    if (u && !st.done.has(key)) return once(key, () => resolveShot(u));
  }
  const late = R().now() >= r.until;
  const all = r.phase === 'night' ? aliveList(r).every(u => cur(st.hostActs[u], r))
    : r.phase === 'vote' ? voters(r).every(u => votedNow(r, u)) : false;
  if (late || all) nextPhase(r);
}

async function start() {
  const r = room();
  const ps = R().active();
  if (r.phase !== 'lobby') return;
  if (rulesProblem(r, ps.length)) return;
  const s = r.set;
  const deck = [];
  for (let i = 0; i < s.mafia; i++) deck.push('mafia');
  if (s.police) deck.push('police');
  if (s.doctor) deck.push('doctor');
  EXTRA.forEach(k => { if (s[k] && k !== 'lover') deck.push(k); });
  while (deck.length < ps.length) deck.push('citizen');
  const dealt = C.shuffle(deck);
  const roles = {};
  ps.forEach((u, i) => { roles[u] = dealt[i]; });
  const mafias = ps.filter(u => roles[u] === 'mafia');
  const lovers = s.lover ? C.shuffle(ps).slice(0, 2) : [];
  const g = r.g + 1;
  const b = C.writeBatch(C.db);
  const hid = { g, roles, lovers, used: {}, joined: false };
  b.set(R().ref('hidden', 'state'), hid);
  ps.forEach(u => {
    const mates = roles[u] === 'mafia' ? mafias.filter(x => x !== u) : roles[u] === 'con' ? mafias : [];
    const love = lovers.includes(u) ? lovers.find(x => x !== u) : null;
    b.set(R().ref('roles', u), { g, role: roles[u], mates, love, checks: [], used: false, joined: false });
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
function advance(h, alive, news, next) {
  const win = winner(alive, h.roles);
  const up = { alive, news };
  if (win) Object.assign(up, { phase: 'end', until: 0, muted: null, res: { win, roles: h.roles, lovers: h.lovers || [] } });
  else Object.assign(up, next);
  return up;
}

async function markLeft(gone) {
  const h = await hidden();
  const r = room();
  gone = gone.filter(u => r && isAlive(r, u) && isOut(u));
  if (!gone.length) return false;
  const alive = { ...r.alive };
  const news = r.news.slice();
  gone.forEach(u => { alive[u] = false; news.push({ d: r.d, k: 'left', u }); });
  await C.updateDoc(R().ref(), advance(h, alive, news, {}));
  return true;
}

const rand = n => C.randInt(n);

// 공개되는 직업. 연인이면 표시도 같이 남긴다
const jobOf = (h, u) => ({ role: h.roles[u], ...((h.lovers || []).includes(u) ? { l: true } : {}) });
const shown = (r, h, u) => (r.set.reveal ? jobOf(h, u) : {});

// 물귀신이 죽으면 그날 밤에 고른 사람도 죽는다
function drag(h, r, alive, news, u, at) {
  if (h.roles[u] !== 'ghoul') return;
  const a = st.hostActs[u], t = cur(a, r) ? a.t : null;
  if (!t || t === u || !alive[t]) return;
  alive[t] = false;
  news.push({ d: r.d, k: 'drag', u: t, by: u, at, ...shown(r, h, t) });
}

async function resolveShot(u) {
  const h = await hidden();
  const r = room(), a = st.hostActs[u];
  if (!r || r.phase !== 'day' || h.roles[u] !== 'gunner' || !isAlive(r, u) || !cur(a, r) || !a.shot) return;
  const t = a.t;
  if (t === u || !isAlive(r, t) || r.news.some(x => x.k === 'shot')) return;
  const alive = { ...r.alive, [t]: false }, news = r.news.slice();
  news.push({ d: r.d, k: 'shot', u: t, by: u, ...shown(r, h, t) });
  drag(h, r, alive, news, t, 'day');
  if (alive[u] && !['mafia', 'spy', 'con'].includes(h.roles[t])) {
    alive[u] = false;
    news.push({ d: r.d, k: 'guilt', u });
  }
  const b = C.writeBatch(C.db);
  b.update(R().ref('roles', u), { used: true });
  b.update(R().ref(), advance(h, alive, news, {}));
  await b.commit();
}

// 방장이 받아 둔 표적이 드물게 지난 값에 머문다. 마피아 각자의 선택이 더 최근이면 그쪽을 쓴다
const when = x => (x.at && x.at.toMillis ? x.at.toMillis() : (x.at === null ? Infinity : 0));
function lastTarget(r, h, team, acts) {
  let best = cur(team, r) ? team : null;
  r.order.filter(u => h.roles[u] === 'mafia' && r.alive[u] && cur(acts[u], r)).forEach(u => {
    if (!best || when(acts[u]) > when(best)) best = { ...acts[u], by: u };
  });
  return best;
}

async function resolveNight() {
  const h = await hidden();
  // 표적은 서버에서 한 번 더 확인한다. 못 읽으면 받아 둔 것을 쓴다
  const fresh = await C.getDoc(R().ref('team', 'm')).then(s => (s.exists() ? s.data() : null), () => st.hostTeam);
  const r = room();
  if (!r || r.phase !== 'night') return;
  const acts = st.hostActs, team = fresh;
  const roles = h.roles;
  const used = { ...(h.used || {}) };
  let joined = !!h.joined;
  const was = r.alive;                       // 밤이 시작될 때 살아 있던 사람
  const alive = { ...r.alive };
  const actOf = u => (cur(acts[u], r) ? acts[u].t : null);
  const find = role => r.order.find(u => roles[u] === role && was[u]);
  const b = C.writeBatch(C.db);
  const news = r.news.slice();

  // 습격
  const tm = lastTarget(r, h, team, acts);
  let target = tm ? tm.t : null;
  if (target && (!was[target] || roles[target] === 'mafia' || roles[tm.by] !== 'mafia' || !was[tm.by])) target = null;
  const doc = find('doctor');
  const saved = doc ? actOf(doc) : null;
  if (target && saved === target) {
    news.push({ d: r.d, k: 'save', c: rand(SAVE.length), kc: killCause(tm) });
  } else if (target && roles[target] === 'soldier' && !used.armor) {
    used.armor = true;
    b.update(R().ref('roles', target), { used: true });
    news.push({ d: r.d, k: 'armor', c: rand(ARMOR.length), kc: killCause(tm) });
  } else if (target) {
    alive[target] = false;
    const c = killCause(tm);
    news.push({ d: r.d, k: 'kill', u: target, c, ...shown(r, h, target) });
    drag(h, r, alive, news, target, 'night');
  } else {
    news.push({ d: r.d, k: 'none' });
  }

  // 경찰. 사기꾼이 누명을 씌운 사람은 마피아로 보인다
  const con = find('con');
  const framed = con ? actOf(con) : null;
  const pol = find('police');
  const checked = pol ? actOf(pol) : null;
  if (pol && checked && checked !== pol && roles[checked]) {
    b.update(R().ref('roles', pol), { checks: C.arrayUnion({ d: r.d, t: checked, m: roles[checked] === 'mafia' || checked === framed }) });
  }
  // 탐정: 고른 사람이 오늘 밤 누구를 골랐는지
  const det = find('detective');
  const tail = det ? actOf(det) : null;
  if (tail && tail !== det && roles[tail]) {
    b.update(R().ref('roles', det), { checks: C.arrayUnion({ d: r.d, t: tail, v: actOf(tail) }) });
  }
  // 기자: 한 번만
  const rep = find('reporter');
  const scoop = rep && !used.report ? actOf(rep) : null;
  if (scoop && scoop !== rep && was[scoop]) {
    used.report = true;
    b.update(R().ref('roles', rep), { used: true });
    news.push({ d: r.d, k: 'report', u: scoop, ...jobOf(h, scoop) });
  }
  // 영매: 밤이 시작될 때 이미 죽어 있던 사람만
  const med = find('medium');
  const called = med ? actOf(med) : null;
  if (called && r.order.includes(called) && !was[called]) {
    b.update(R().ref('roles', med), { checks: C.arrayUnion({ d: r.d, t: called, ...jobOf(h, called) }) });
  }
  // 스파이: 마피아를 찾으면 합류
  const spy = find('spy');
  const peek = spy ? actOf(spy) : null;
  if (peek && peek !== spy && roles[peek]) {
    const up = { checks: C.arrayUnion({ d: r.d, t: peek, ...jobOf(h, peek) }) };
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

  // 성직자: 한 번, 밤이 시작될 때 이미 죽어 있던 사람을 되살린다
  const pri = find('priest');
  const back = pri && !used.revive ? actOf(pri) : null;
  if (back && r.order.includes(back) && !was[back] && !isOut(back)) {
    used.revive = true;
    alive[back] = true;
    b.update(R().ref('roles', pri), { used: true });
    news.push({ d: r.d, k: 'revive', u: back });
  }

  if (JSON.stringify(used) !== JSON.stringify(h.used || {}) || joined !== !!h.joined) {
    b.update(R().ref('hidden', 'state'), { used, joined });
  }
  b.update(R().ref(), advance(h, alive, news, { phase: 'day', muted, until: R().now() + r.set.day * 1000 }));
  await b.commit();
  st.hidden = { ...h, used, joined };
}

async function startVote() {
  const r = room();
  if (r.phase !== 'day') return;
  await C.updateDoc(R().ref(), { phase: 'vote', until: R().now() + r.set.vote * 1000 });
}

async function resolveVote() {
  const h = await hidden();
  const r = room();
  if (!r || r.phase !== 'vote') return;
  const alive = { ...r.alive };
  const tally = {};
  let skips = 0;
  voters(r).forEach(u => {
    const t = votedNow(r, u);
    const w = h.roles[u] === 'politician' ? 2 : 1;
    if (t === 'skip') skips += w;
    else if (t && alive[t]) tally[t] = (tally[t] || 0) + w;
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
      news.push({ d: r.d, k: 'exec', u, c: execCause(r), ...shown(r, h, u) });
      drag(h, r, alive, news, u, 'vote');
      if (h.roles[u] === 'clown') {
        return C.updateDoc(R().ref(), { alive, news, phase: 'end', until: 0, muted: null, res: { win: 'clown', clown: u, roles: h.roles, lovers: h.lovers || [] } });
      }
    }
  } else {
    news.push({ d: r.d, k: 'novote', why: max === 0 ? (skips ? 'skip' : 'none') : (top.length > 1 ? 'tie' : 'skip') });
  }
  await C.updateDoc(R().ref(), advance(h, alive, news, next));
}

async function toLobby() {
  const b = C.writeBatch(C.db);
  Object.entries(P()).forEach(([u, p]) => { if (p.out) b.delete(R().ref('players', u)); });
  b.update(R().ref(), { phase: 'lobby', until: 0, muted: null });
  await b.commit();
}
