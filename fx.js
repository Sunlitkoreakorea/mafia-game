// 사건 영상, 효과음, 진행자 목소리, 배경 음악. 라이어 게임과 마피아가 같이 쓴다.
// 영상은 소리 없이 재생하고, 소리는 Web Audio로 따로 낸다(휴대폰에서도 첫 탭 뒤엔 언제든 나게).

// own: 사인 영상. 효과음도 영상마다 따로 있다(sfx/<이름>-<번호>.mp3)
const HIT = {"liar-start":{"hit":18,"styles":[2],"n":1},"liar-vote":{"hit":66,"styles":[0],"n":1},"liar-caught":{"hit":30,"styles":[0,1,2],"n":3},"liar-wrong":{"hit":36,"styles":[0,1,2],"n":3},"liar-kill":{"hit":30,"styles":[0,1,2],"n":3},"liar-escape":{"hit":40,"styles":[0,1,2],"n":3},"mafia-start":{"hit":30,"styles":[2],"n":1},"mafia-night":{"hit":22,"styles":[2],"n":1},"mafia-calm":{"hit":28,"styles":[2],"n":1},"mafia-killed":{"hit":24,"styles":[0,1,2],"n":3},"mafia-exec":{"hit":40,"styles":[0,1,2],"n":3},"mafia-mwin":{"hit":20,"styles":[0,1,2],"n":3},"mafia-cwin":{"hit":20,"styles":[0,1,2],"n":3},"mafia-clown":{"hit":16,"styles":[0,1,2],"n":3},"x01":{"hit":34,"styles":[0],"n":1,"own":1},"k13":{"hit":40,"styles":[0],"n":1,"own":1},"k40":{"hit":58,"styles":[0],"n":1,"own":1},"k41":{"hit":66,"styles":[0],"n":1,"own":1},"shot":{"hit":58,"styles":[0],"n":1,"own":1},"drag":{"hit":60,"styles":[0],"n":1,"own":1},"up":{"hit":52,"styles":[0],"n":1,"own":1},"suspense":{"hit":0,"styles":[0],"n":1,"own":1},"dead":{"hit":14,"styles":[0],"n":1,"own":1},"armor":{"hit":24,"styles":[0],"n":1,"own":1},"x00":{"hit":26,"styles":[0],"n":1,"own":1},"x02":{"hit":44,"styles":[0],"n":1,"own":1},"x03":{"hit":34,"styles":[0],"n":1,"own":1},"x04":{"hit":52,"styles":[0],"n":1,"own":1},"x05":{"hit":24,"styles":[0],"n":1,"own":1},"x06":{"hit":50,"styles":[0],"n":1,"own":1},"x07":{"hit":50,"styles":[0],"n":1,"own":1},"x08":{"hit":38,"styles":[0],"n":1,"own":1},"x09":{"hit":30,"styles":[0],"n":1,"own":1},"x10":{"hit":32,"styles":[0],"n":1,"own":1},"rv":{"hit":64,"styles":[0,1,2],"n":3,"own":1},"x11":{"hit":30,"styles":[0],"n":1,"own":1},"x12":{"hit":30,"styles":[0],"n":1,"own":1},"x13":{"hit":24,"styles":[0],"n":1,"own":1},"x14":{"hit":30,"styles":[0],"n":1,"own":1},"x15":{"hit":46,"styles":[0],"n":1,"own":1},"x16":{"hit":30,"styles":[0],"n":1,"own":1},"x17":{"hit":30,"styles":[0],"n":1,"own":1},"x18":{"hit":44,"styles":[0],"n":1,"own":1},"x19":{"hit":30,"styles":[0],"n":1,"own":1},"k00":{"hit":44,"styles":[0],"n":1,"own":1},"k01":{"hit":42,"styles":[0],"n":1,"own":1},"k02":{"hit":34,"styles":[0],"n":1,"own":1},"k03":{"hit":42,"styles":[0],"n":1,"own":1},"k04":{"hit":44,"styles":[0],"n":1,"own":1},"k05":{"hit":40,"styles":[0],"n":1,"own":1},"k06":{"hit":30,"styles":[0],"n":1,"own":1},"k07":{"hit":26,"styles":[0],"n":1,"own":1},"k08":{"hit":40,"styles":[0],"n":1,"own":1},"k09":{"hit":46,"styles":[0],"n":1,"own":1},"k10":{"hit":50,"styles":[0],"n":1,"own":1},"k11":{"hit":40,"styles":[0],"n":1,"own":1},"k12":{"hit":52,"styles":[0],"n":1,"own":1},"k14":{"hit":56,"styles":[0],"n":1,"own":1},"k15":{"hit":48,"styles":[0],"n":1,"own":1},"k16":{"hit":44,"styles":[0],"n":1,"own":1},"k17":{"hit":50,"styles":[0],"n":1,"own":1},"k18":{"hit":44,"styles":[0],"n":1,"own":1},"k19":{"hit":44,"styles":[0],"n":1,"own":1},"k20":{"hit":52,"styles":[0],"n":1,"own":1},"k21":{"hit":50,"styles":[0],"n":1,"own":1},"k22":{"hit":54,"styles":[0],"n":1,"own":1},"k23":{"hit":58,"styles":[0],"n":1,"own":1},"k24":{"hit":34,"styles":[0],"n":1,"own":1},"k25":{"hit":30,"styles":[0],"n":1,"own":1},"k26":{"hit":52,"styles":[0],"n":1,"own":1},"k27":{"hit":54,"styles":[0],"n":1,"own":1},"k28":{"hit":48,"styles":[0],"n":1,"own":1},"k29":{"hit":56,"styles":[0],"n":1,"own":1},"k30":{"hit":52,"styles":[0],"n":1,"own":1},"k31":{"hit":50,"styles":[0],"n":1,"own":1},"k32":{"hit":54,"styles":[0],"n":1,"own":1},"k33":{"hit":58,"styles":[0],"n":1,"own":1},"k34":{"hit":36,"styles":[0],"n":1,"own":1},"k35":{"hit":46,"styles":[0],"n":1,"own":1},"k36":{"hit":32,"styles":[0],"n":1,"own":1},"k37":{"hit":22,"styles":[0],"n":1,"own":1},"k38":{"hit":38,"styles":[0],"n":1,"own":1},"k39":{"hit":34,"styles":[0],"n":1,"own":1}};
// [파일, 곡 이름]
const SETS = {'mafia-night': [['the-caspian-sea', 'The Caspian Sea'], ['velvet-ladder', 'Velvet Ladder'], ['pacing', 'Pacing'], ['grey-grey-joe', 'Grey Grey Joe'], ['spins-and-never-falls', 'Spins and Never Falls']], 'mafia-day': [['bangolet', 'Bangolet'], ['le-marais', 'Le Marais'], ['rue-severine', 'Rue Severine'], ['vernouillet', 'Vernouillet'], ['via-verre', 'Via Verre'], ['jat-poure', 'Jat Poure']]};
const base = new URL('./fx/', import.meta.url).href;
const get = k => localStorage.getItem(k) !== 'off';

let ctx = null, master = null, musicGain = null, sfxGain = null, voiceGain = null;
let ducked = false, onSong = null;
// 음량은 0에서 100까지, 기기마다 기억한다
const vol = k => { const v = Number(localStorage.getItem('pfx-vol-' + k) ?? 100); return v >= 0 && v <= 100 ? v : 100; };
const musicOn = () => fx.sound() && vol('music') > 0;
const buffers = new Map(), blobs = new Map();
let music = null, musicName = null;
const queue = [];
let playing = null, onIdle = null;

export const fx = {
  sound: () => get('pfx-sound'),
  scenes: () => get('pfx-scene'),
  toggle(k) {
    const key = k === 'sound' ? 'pfx-sound' : 'pfx-scene';
    localStorage.setItem(key, get(key) ? 'off' : 'on');
    if (k === 'sound') { applyMute(); if (fx.sound()) unlock(); }
    if (k === 'scene' && !fx.scenes()) skip(true);
    return get(key);
  },
  busy: () => !!playing || queue.length > 0,
  onIdle(fn) { onIdle = fn; },
  clear: () => skip(true),
  preload,
  play,
  voice,
  bgm,
  vol,
  setVol(k, v) { localStorage.setItem('pfx-vol-' + k, v); applyVol(); },
  song: () => (music && music.on && musicOn() ? deck(music.on).list[deck(music.on).i][1] : ''),
  nextSong: () => { if (music && music.on) nextSong(); },
  onSong(fn) { onSong = fn; },
  pick
};

function applyMute() {
  if (master) master.gain.value = fx.sound() ? 1 : 0;
  applyVol();
}

function applyVol() {
  if (!ctx) return;
  sfxGain.gain.value = vol('sfx') / 100;
  voiceGain.gain.value = vol('voice') / 100;
  duck(ducked);
  if (music && music.on) {
    if (!musicOn()) music.el.pause();
    else if (music.el.paused) music.el.play().catch(() => {});
  }
  if (onSong) onSong();
}

// 오디오는 하나만 만든다. 휴대폰은 첫 탭 전엔 멈춰 있다가 첫 탭에 깨어난다.
function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.connect(master);
  sfxGain = ctx.createGain(); sfxGain.connect(master);
  voiceGain = ctx.createGain(); voiceGain.connect(master);
  applyMute();
  return ctx;
}

function unlock() {
  if (!ensureCtx()) return;
  if (ctx.state === 'suspended') ctx.resume();
  const m = musicEl();
  if (musicName && !m.on) turnMusic();
  else if (m.on && m.el.paused && musicOn()) m.el.play().catch(() => {});
}
addEventListener('pointerdown', unlock, { capture: true });
addEventListener('keydown', unlock, { capture: true });

async function audio(path) {
  if (buffers.has(path)) return buffers.get(path);
  const p = (async () => {
    const res = await fetch(base + path);
    if (!res.ok) throw new Error(path);
    const ab = await res.arrayBuffer();
    if (!ensureCtx()) throw new Error('no audio');
    return await ctx.decodeAudioData(ab);
  })();
  buffers.set(path, p);
  p.catch(() => buffers.delete(path));
  return p;
}

async function video(name) {
  if (blobs.has(name)) return blobs.get(name);
  const p = fetch(`${base}v/${name}.mp4`).then(r => { if (!r.ok) throw new Error(name); return r.blob(); }).then(b => URL.createObjectURL(b));
  blobs.set(name, p);
  p.catch(() => blobs.delete(name));
  return p;
}

// 같은 방의 모두가 같은 영상을 보게 방 코드와 판 번호로 고른다
export function pick(ev, seed) {
  const n = HIT[ev]?.n || 1;
  let h = 2166136261;
  for (const c of `${seed}:${ev}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return `${ev}-${HIT[ev].styles[(h >>> 0) % n]}`;
}

function preload(events) {
  const idle = window.requestIdleCallback || (f => setTimeout(f, 300));
  idle(async () => {
    for (const ev of events) {
      if (!HIT[ev]) continue;
      for (const s of HIT[ev].styles) await video(`${ev}-${s}`).catch(() => {});
      for (const s of HIT[ev].own ? HIT[ev].styles : []) await audio(`sfx/${ev}-${s}.mp3`).catch(() => {});
      if (!HIT[ev].own) await audio(`sfx/${ev}.mp3`).catch(() => {});
    }
  });
}

function playBuf(buf, when = 0, gain = 1, out = sfxGain) {
  if (!ctx || !buf) return null;
  const s = ctx.createBufferSource(); s.buffer = buf;
  const g = ctx.createGain(); g.gain.value = gain;
  s.connect(g); g.connect(out);
  s.start(ctx.currentTime + when);
  return s;
}

export async function voice(line, delay = 0) {
  try { const b = await audio(`voice/${line}.mp3`); playBuf(b, delay, 1, voiceGain); } catch {}
}

// 배경 음악: 곡을 섞어 차례로 튼다. 길어서 통째로 풀지 않고 <audio>로 흘려 듣는다.
// 밤낮이 바뀌면 그 묶음에서 듣던 곡을 이어서 튼다.
const decks = {};
function deck(name) {
  if (!decks[name]) {
    const list = SETS[name].slice();
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    decks[name] = { list, i: 0, t: 0 };
  }
  return decks[name];
}

function musicEl() {
  if (music) return music;
  const el = new Audio(); el.preload = 'auto';
  const g = ctx.createGain(); g.gain.value = 0;
  ctx.createMediaElementSource(el).connect(g); g.connect(musicGain);
  music = { el, g, on: null, fails: 0 };
  el.addEventListener('ended', nextSong);
  el.addEventListener('error', () => { if (music.on && ++music.fails < 5) nextSong(); });
  el.addEventListener('playing', () => { music.fails = 0; });
  // 휴대폰은 탭하는 순간에 한 번 틀어 둬야 나중에도 틀 수 있다
  if (!musicName) { el.src = songUrl(Object.keys(SETS)[0]); el.play().then(() => { if (!music.on) el.pause(); }).catch(() => {}); }
  return music;
}
const songUrl = name => { const d = deck(name); return `${base}bgm/${d.list[d.i][0]}.mp3`; };

function nextSong() {
  if (!music.on) return;
  const d = deck(music.on); d.i = (d.i + 1) % d.list.length; d.t = 0;
  startSong();
}

function startSong() {
  const { el, g, on } = music, d = deck(on), url = songUrl(on);
  if (el.src !== url) el.src = url;
  if (Math.abs(el.currentTime - d.t) > 0.5) el.currentTime = d.t;
  if (musicOn()) el.play().catch(() => {});
  if (onSong) onSong();
  g.gain.cancelScheduledValues(ctx.currentTime);
  g.gain.setTargetAtTime(1, ctx.currentTime, 0.5);
}

let turn = 0;
export function bgm(name) {
  if (name && !SETS[name]) name = null;
  if (name === musicName) return;
  musicName = name;
  if (ctx) turnMusic();
}

function turnMusic() {
  const m = musicEl(), my = ++turn;
  const go = () => {
    if (my !== turn) return;
    if (m.on) deck(m.on).t = m.el.currentTime;
    m.on = musicName;
    if (m.on) startSong(); else { m.el.pause(); if (onSong) onSong(); }
  };
  if (!m.on) return go();
  m.g.gain.cancelScheduledValues(ctx.currentTime);
  m.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
  setTimeout(go, 800);
}

function duck(on) {
  ducked = on;
  if (!ctx || !musicGain) return;
  musicGain.gain.setTargetAtTime((on ? 0.12 : 0.55) * vol('music') / 100, ctx.currentTime, on ? 0.08 : 0.3);
}

// item: { ev, seed, title, sub, line, after, v(영상 번호를 직접 고를 때), low(글자를 아래쪽에) }
export function play(item) {
  if (!fx.scenes()) { if (item.line) voice(item.line); if (item.after) voice(item.after, 2.2); return; }
  queue.push(item);
  if (!playing) next();
}

function skip(all) {
  if (all) queue.length = 0;
  if (playing) playing.end();
}

async function next() {
  const item = queue.shift();
  if (!item) { playing = null; duck(false); if (onIdle) onIdle(); return; }
  if (!HIT[item.ev]) return next();
  const name = Number.isInteger(item.v) ? `${item.ev}-${item.v}` : pick(item.ev, item.seed);
  const hit = HIT[item.ev].hit / 30;
  const el = document.createElement('div');
  el.className = 'pfx';
  el.innerHTML = `<video muted playsinline preload="auto"></video>
    <div class="pfx-t"><b></b><span></span></div>`;
  el.querySelector('b').textContent = item.title || '';
  el.querySelector('span').textContent = item.sub || '';
  if (item.tone) el.dataset.tone = item.tone;
  if (item.low) el.classList.add('low');
  const v = el.querySelector('video');
  let done = false, timer = 0;
  const srcs = [];
  const end = () => {
    if (done) return; done = true;
    clearTimeout(timer);
    srcs.forEach(s => { try { s.stop(); } catch {} });
    el.classList.add('out');
    setTimeout(() => { el.remove(); next(); }, 260);
  };
  playing = { end };
  el.addEventListener('pointerdown', end);
  document.body.appendChild(el);
  duck(true);
  let url = null;
  try { url = await Promise.race([video(name), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 2500))]); } catch {}
  if (done) return;
  if (url) {
    v.src = url;
    v.addEventListener('ended', end);
    v.play().catch(() => {});
  } else el.classList.add('novideo');
  el.classList.add('in');
  setTimeout(() => el.classList.add('hit'), hit * 1000);
  try { const b = await audio(`sfx/${HIT[item.ev].own ? name : item.ev}.mp3`); if (!done) srcs.push(playBuf(b, 0, 0.9)); } catch {}
  if (item.line) audio(`voice/${item.line}.mp3`).then(b => { if (!done) srcs.push(playBuf(b, Math.max(0, hit - 0.15), 1, voiceGain)); }).catch(() => {});
  if (item.after) voice(item.after, 3.4);
  timer = setTimeout(end, url ? 4500 : 2600);
}

const css = document.createElement('style');
css.textContent = `
.pfx{position:fixed;inset:0;z-index:50;background:#000;display:grid;place-items:center;opacity:0;transition:opacity .18s;cursor:pointer;touch-action:manipulation}
.pfx.low{place-items:end center;padding-bottom:13vh}
.pfx.in{opacity:1}.pfx.out{opacity:0;transition:opacity .25s}
.pfx video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.pfx.novideo{background:radial-gradient(circle,#3a0d0d,#000 70%)}
.pfx-t{position:relative;display:grid;gap:6px;justify-items:center;text-align:center;padding:14px 28px;max-width:92vw;
  background:rgba(0,0,0,.62);color:#fff;transform:scale(1.6);opacity:0;transition:transform .32s cubic-bezier(.2,1.6,.4,1),opacity .12s}
.pfx.hit .pfx-t{transform:none;opacity:1}
.pfx-t b{font-size:clamp(34px,11vw,64px);font-weight:900;letter-spacing:-.02em;line-height:1.05;word-break:keep-all}
.pfx-t span{font-size:clamp(15px,4.4vw,20px);font-weight:600;opacity:.9;word-break:keep-all}
.pfx-t span:empty,.pfx-t b:empty{display:none}
.pfx-t:has(b:empty):has(span:empty){display:none}
/* 영상은 모두 세로(9:16)다. 가로 화면에서는 늘려 자르지 않고 세로 그대로 가운데에 띄운다 */
@media (min-aspect-ratio:3/4){
  .pfx{--h:min(92vh,900px);background:rgba(0,0,0,.8)}
  .pfx video{inset:auto;left:50%;top:50%;height:var(--h);width:calc(var(--h)*9/16);transform:translate(-50%,-50%);border-radius:16px}
  .pfx-t{max-width:calc(var(--h)*9/16 - 28px);padding:12px 20px}
  .pfx-t b{font-size:clamp(26px,calc(var(--h)*.062),52px)}
  .pfx-t span{font-size:clamp(14px,calc(var(--h)*.023),19px)}
}
@media (prefers-reduced-motion:reduce){.pfx-t{transition:none;transform:none}}`;
document.head.appendChild(css);
