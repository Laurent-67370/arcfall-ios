// ARCFALL — run-and-gun d'exploration, original, rendu 100 % procédural.
'use strict';
(() => {
const W = 400, H = 225, T = 16;
const GRAV = 1400;

// ---------------------------------------------------------------- canvases
const cvs = document.getElementById('game');
const out = cvs.getContext('2d');
const buf = document.createElement('canvas'); buf.width = W; buf.height = H;
const g = buf.getContext('2d');
const glow = document.createElement('canvas');
const gg = glow.getContext('2d');
// La fenêtre de référence (400 × 225, coin en OX, OY) règle la caméra, les combats et les menus, identiques sur tous les écrans.
// Autour, l'image est prolongée jusqu'aux bords : elle va de VL à VR et de VT à VB, au plus 512 × 301.
const MARGX = 56, MARGY = 38;
let VL = 0, VR = W, VT = 0, VB = H, VW = W, VH = H, VX = 0, VY = 0, HX0 = 0, HY0 = 0; // HX0, HY0 : décalage des jauges vers les coins
let S = 1, OX = 0, OY = 0, DPR = 1, vignette = null, viewW = 0, viewH = 0;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  viewW = innerWidth; viewH = innerHeight; // surface réellement visible : la même pour l'affichage et pour le tactile
  cvs.style.width = viewW + 'px'; cvs.style.height = viewH + 'px';
  cvs.width = Math.floor(viewW * DPR);
  cvs.height = Math.floor(viewH * DPR);
  S = Math.min(cvs.width / W, cvs.height / H);
  const hand = !!window.ArcfallNative || matchMedia('(pointer: coarse)').matches;
  if (S >= 2 && !hand) S = Math.floor(S); // échelle entière au bureau, plein écran sur mobile
  OX = Math.floor((cvs.width - W * S) / 2);
  OY = Math.floor((cvs.height - H * S) / 2);
  const mx = Math.min(MARGX, OX / S), my = Math.min(MARGY, OY / S), ex = 2 * Math.ceil(mx / 2), ey = 2 * Math.ceil(my / 2); // marges paires : la lumière est calculée à demi-résolution
  VL = -ex; VR = W + ex; VT = -ey; VB = H + ey; VW = VR - VL; VH = VB - VT; VX = OX + VL * S; VY = OY + VT * S;
  HX0 = hand ? Math.max(0, mx - 14) : mx; HY0 = hand ? Math.max(0, my - 8) : my; // au doigt, on reste à l'écart des coins arrondis et de la caméra
  if (buf.width !== VW || buf.height !== VH) { buf.width = VW; buf.height = VH; g.translate(-VL, -VT); glow.width = VW / 2; glow.height = Math.ceil(VH / 2); gg.translate(-VL / 2, -VT / 2); }
  vignette = document.createElement('canvas');
  vignette.width = cvs.width; vignette.height = cvs.height;
  const v = vignette.getContext('2d');
  const r = Math.max(cvs.width, cvs.height);
  const grd = v.createRadialGradient(cvs.width / 2, cvs.height / 2, r * 0.3, cvs.width / 2, cvs.height / 2, r * 0.75);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.55)');
  v.fillStyle = grd; v.fillRect(0, 0, cvs.width, cvs.height);
}
glow.width = 0; buf.width = 0; addEventListener('resize', resize); resize();
// position d'un doigt ou de la souris en pixels du canvas, quelle que soit la façon dont le navigateur l'affiche
function evPos(t) { const q = cvs.getBoundingClientRect(); return { x: (t.clientX - q.left) * cvs.width / q.width, y: (t.clientY - q.top) * cvs.height / q.height }; }
const toGame = t => { const q = evPos(t); return { x: (q.x - OX) / S, y: (q.y - OY) / S }; };

// ---------------------------------------------------------------- utils
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const R = (a, b) => a + Math.random() * (b - a);
const approach = (v, t, d) => v < t ? Math.min(v + d, t) : Math.max(v - d, t);
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const ptIn = (px, py, b, m = 0) => px > b.x - m && px < b.x + b.w + m && py > b.y - m && py < b.y + b.h + m;
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------------------------------------------------------------- audio
const AU = (() => {
  let ac = null, master, musicGain, sfxGain, noiseBuf, muted = false;
  let arcOsc = null, arcGain = null;
  function unlock() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    ac = new C();
    master = ac.createGain(); master.gain.value = 0.8; const lim = ac.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 12; lim.attack.value = 0.003; master.connect(lim); lim.connect(ac.destination); // limiteur
    musicGain = ac.createGain(); musicGain.gain.value = 1.15 * vm * vm; musicGain.connect(master);
    sfxGain = ac.createGain(); sfxGain.gain.value = 0.85 * vs * vs; sfxGain.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    arcOsc = ac.createOscillator(); arcOsc.type = 'sawtooth'; arcOsc.frequency.value = 70;
    const lfo = ac.createOscillator(); lfo.frequency.value = 23; const lg = ac.createGain(); lg.gain.value = 40;
    lfo.connect(lg); lg.connect(arcOsc.frequency); lfo.start();
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
    arcGain = ac.createGain(); arcGain.gain.value = 0;
    arcOsc.connect(f); f.connect(arcGain); arcGain.connect(sfxGain); arcOsc.start();
    Music.start();
  }
  function tone(type, f0, f1, dur, vol, when = 0) {
    if (!ac || muted) return;
    const t = ac.currentTime + when;
    const o = ac.createOscillator(), gn = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(gn); gn.connect(sfxGain); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, f0, f1, when = 0) {
    if (!ac || muted) return;
    const t = ac.currentTime + when;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const gn = ac.createGain(); gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(gn); gn.connect(sfxGain); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const sfx = {
    spread() { tone('square', 900, 420, 0.06, 0.05); },
    laser() { tone('sawtooth', 1500, 500, 0.08, 0.05); },
    bounce() { tone('triangle', 500, 900, 0.08, 0.09); },
    jump() { tone('square', 260, 520, 0.09, 0.05); },
    hit() { noise(0.05, 0.12, 3000, 800); },
    tink() { tone('square', 1800, 1700, 0.03, 0.03); },
    boom(big) { noise(big ? 0.9 : 0.4, big ? 0.6 : 0.35, 2400, 60); tone('sine', big ? 120 : 160, 30, big ? 0.6 : 0.3, 0.5); },
    pickup() { [0, 4, 7, 12].forEach((n, i) => tone('square', 660 * 2 ** (n / 12), 660 * 2 ** (n / 12), 0.07, 0.05, i * 0.05)); },
    power() { [0, 7, 12, 16, 19, 24].forEach((n, i) => tone('sawtooth', 330 * 2 ** (n / 12), 330 * 2 ** (n / 12), 0.1, 0.05, i * 0.06)); },
    shard() { tone('sine', 1760, 2640, 0.08, 0.07); },
    hurt() { tone('sawtooth', 240, 70, 0.3, 0.12); noise(0.15, 0.15, 1500, 200); },
    nova() { noise(1.2, 0.5, 8000, 100); tone('sine', 80, 30, 1.0, 0.6); },
    roll() { tone('triangle', 200, 600, 0.12, 0.08); },
    shot() { tone('square', 500, 300, 0.07, 0.03); },
    check() { [0, 5, 9, 12].forEach((n, i) => tone('triangle', 523 * 2 ** (n / 12), 523 * 2 ** (n / 12), 0.12, 0.08, i * 0.07)); },
    warn() { tone('square', 220, 220, 0.12, 0.06); tone('square', 220, 220, 0.12, 0.06, 0.2); },
    slam() { noise(0.6, 0.5, 900, 50); tone('sine', 90, 25, 0.5, 0.6); },
  };
  function arc(on) { if (arcGain) arcGain.gain.setTargetAtTime(on && !muted ? 0.13 : 0, ac.currentTime, 0.03); }
  function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.8; return muted; }
  let vm = 0.7, vs = 0.8;
  function setVol(a, b) { vm = a; vs = b; if (musicGain) { musicGain.gain.value = 1.15 * vm * vm; sfxGain.gain.value = 0.85 * vs * vs; } }
  return { unlock, sfx, arc, toggleMute, setVol, get ac() { return ac; }, get musicGain() { return musicGain; }, get muted() { return muted; } };
})();

// ---------------------------------------------------------------- music (compositions originales)
// Chaque morceau est fait de sections de 8 mesures (accords + mélodie écrite note:durée en doubles croches)
// jouées dans l'ordre indiqué, avec nappe, arpège, basse, batterie à relances et écho.
const Music = (() => {
  const mf = n => 440 * 2 ** ((n - 69) / 12);
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const parseNote = s => { let n = NOTE[s[0]], i = 1; if (s[1] === '#') { n++; i++; } else if (s[1] === 'b') { n--; i++; } return n + 12 * (+s.slice(i) + 1); };
  const line = s => { const out = []; for (const tk of s.trim().split(/\s+/)) { if (tk === '|') continue; const [n, l] = tk.split(':'); const len = +(l || 1); out.push(n === '.' ? null : { n: parseNote(n), len }); for (let i = 1; i < len; i++) out.push(null); } return out; };
  const chord = s => { const m = /^([A-G][#b]?)(m?)$/.exec(s); const r = parseNote(m[1] + '2'); return [r, r + (m[2] ? 3 : 4), r + 7]; };
  const sec = (chords, lead, o = {}) => Object.assign({ chords: chords.split(' ').map(chord), lead: line(lead), drums: 'K.h.S.h.K.hKS.hh', bass: 'r.R.r.fRr.R.fRfr', arp: 1, pad: 1, lv: 1 }, o);
  const STAGE = {
    I: sec('Am Am F G Am Am F E', 'A4:16 | .:16 | C5:16 | B4:16 | A4:8 E5:8 | .:16 | F5:8 C5:8 | B4:8 G#4:8', { drums: 'K...h...K...h.h.', bass: 'r...r...r...f.f.', lv: 0.7 }),
    A: sec('Am F C G Am F G E', `A4:3 C5:3 E5:4 D5:2 C5:2 B4:2 | C5:6 A4:2 F4:4 A4:2 C5:2 | E5:3 D5:3 C5:4 G4:2 C5:2 E5:2 | D5:6 B4:2 G4:4 .:4 |
      A4:3 C5:3 E5:4 A5:2 G5:2 E5:2 | F5:6 E5:2 C5:4 A4:2 C5:2 | D5:3 E5:3 D5:2 B4:4 D5:2 G5:2 | E5:8 G#5:4 B5:4`),
    B: sec('F G Am Am F G C E', `A5:6 G5:2 F5:4 C5:4 | B5:6 A5:2 G5:4 D5:4 | C6:4 B5:2 A5:2 E5:4 A5:4 | A5:8 .:2 E5:2 G5:2 A5:2 |
      C6:6 A5:2 F5:4 A5:4 | D6:6 B5:2 G5:4 B5:4 | E6:4 D6:2 C6:2 G5:4 C6:4 | B5:8 G#5:4 E5:4`, { drums: 'K.hhS.hKK.hKS.hh' }),
    C: sec('Dm Am Bb F Dm Am E E', `D5:8 F5:8 | E5:12 C5:4 | D5:8 F5:4 Bb5:4 | A5:12 .:4 | F5:8 A5:8 | E5:8 C5:4 A4:4 | B4:8 E5:8 | G#5:16`, { drums: 'K.......S.....h.', bass: 'r.....r.r...f...', pad: 1.7, lv: 0.85 }),
    D: sec('Am G F E Am G F E', `A5:1 E5:1 C5:1 E5:1 A5:2 B5:2 C6:2 B5:2 A5:2 G5:2 | G5:1 D5:1 B4:1 D5:1 G5:2 A5:2 B5:2 A5:2 G5:2 D5:2 |
      F5:1 C5:1 A4:1 C5:1 F5:2 G5:2 A5:2 G5:2 F5:2 C5:2 | E5:2 G#5:2 B5:2 E6:2 D6:2 B5:2 G#5:2 E5:2 | C6:3 A5:3 E5:2 C6:3 A5:3 E5:2 | B5:3 G5:3 D5:2 B5:3 G5:3 D5:2 |
      A5:3 F5:3 C5:2 A5:2 C6:2 F6:4 | E6:6 D6:2 B5:4 G#5:4`, { drums: 'K.hKS.hhK.hKS.hS' }),
  };
  const BOSS = {
    A: sec('Dm Dm Bb A Dm Dm Gm A', `D5:2 .:1 D5:1 F5:2 D5:2 A5:4 G#5:4 | A5:6 F5:2 D5:4 .:4 | Bb5:3 A5:3 F5:2 D5:4 F5:4 | E5:4 G5:4 C#5:8 |
      D5:2 .:1 D5:1 F5:2 A5:2 D6:4 C#6:4 | D6:6 A5:2 F5:4 D5:4 | G5:3 Bb5:3 D6:2 Bb5:4 G5:4 | A5:8 C#6:4 E6:4`, { drums: 'KhSKKhShKhSKKSSh', bass: 'rrRrrRrfrrRrfRfr' }),
    B: sec('Bb C Dm Dm Gm Bb A A', `D6:4 C6:2 Bb5:2 F5:4 Bb5:4 | E6:4 D6:2 C6:2 G5:4 C6:4 | F6:8 E6:4 D6:4 | A5:12 .:4 | G5:2 Bb5:2 D6:2 G6:2 F6:4 D6:4 |
      D6:4 Bb5:4 F5:8 | E6:3 C#6:3 A5:2 E6:3 C#6:3 A5:2 | C#6:16`, { drums: 'K.hKS.hKK.hKS.hS', bass: 'r.R.r.fRr.R.fRfr' }),
    C: sec('Dm Dm Eb Eb Dm Dm A A', `D4:1 D4:1 F4:1 D4:1 G#4:2 G4:2 F4:2 D4:2 C4:2 D4:2 | D4:1 D4:1 F4:1 D4:1 A4:2 G#4:2 F4:2 D4:2 F4:2 G4:2 |
      Eb4:1 Eb4:1 G4:1 Eb4:1 Bb4:2 A4:2 G4:2 Eb4:2 D4:2 Eb4:2 | G4:4 Bb4:4 Eb5:4 D5:4 | D4:1 D4:1 F4:1 D4:1 G#4:2 G4:2 F4:2 D4:2 C4:2 D4:2 | A4:4 G#4:4 F4:4 D4:4 |
      C#5:4 E5:4 G5:4 A5:4 | A5:4 Bb5:4 C#6:8`, { drums: 'K.KhS.KhK.KhS.SS', bass: 'rrrrRrrrrrrrfrRr', arp: 0.5 }),
  };
  // Givre : lent et cristallin
  const ICE_S = {
    I: sec('Em Em C C Em Em D D', 'E5:16 | .:16 | G5:16 | .:8 D5:8 | E5:16 | .:8 B4:8 | F#5:16 | D5:16', { drums: '........h.......', bass: 'r...............', lv: 0.7, pad: 1.6 }),
    A: sec('Em C G D Em C Am B', `E5:6 F#5:2 G5:4 B5:4 | G5:12 E5:4 | D5:6 E5:2 D5:4 B4:4 | A4:12 D5:4 | E5:6 F#5:2 G5:4 B5:4 | C6:8 B5:4 G5:4 | A5:6 G5:2 E5:4 C5:4 | D#5:8 F#5:4 B5:4`, { drums: 'K..h..h.S..h..o.', bass: 'r.....r.f...r...', h: 1 }),
    B: sec('C D Em Em C D G B', `E5:3 G5:3 C6:6 B5:2 A5:2 | A5:3 F#5:3 D5:6 E5:2 F#5:2 | G5:8 B5:4 E6:4 | D6:4 B5:4 G5:8 | E6:6 D6:2 C6:4 G5:4 | F#5:6 A5:2 D6:4 A5:4 | B5:8 D6:4 G5:4 | F#5:8 D#5:4 B4:4`, { drums: 'K..hK.h.S..hK.o.', bass: 'r..r..f.r..r..R.', h: 1 }),
    C: sec('Am Em C G Am Em F B', `C5:12 E5:4 | B4:12 .:4 | G4:4 C5:4 E5:4 G5:4 | D5:16 | A5:8 G5:4 E5:4 | G5:8 E5:8 | F5:8 A5:4 C6:4 | B5:16`, { drums: 'K.......P.......', bass: 'r.......f.......', pad: 1.8, lv: 0.85 }),
    D: sec('Em D C B Em D C B', `E5:2 B4:2 E5:2 F#5:2 G5:2 E5:2 B4:4 | D5:2 A4:2 D5:2 E5:2 F#5:2 D5:2 A4:4 | C5:2 G4:2 C5:2 D5:2 E5:2 C5:2 G4:4 | B4:4 D#5:4 F#5:8 | G5:2 E5:2 G5:2 A5:2 B5:2 G5:2 E5:4 | F#5:2 D5:2 F#5:2 G5:2 A5:2 F#5:2 D5:4 | E5:2 C5:2 E5:2 F#5:2 G5:2 E5:2 C5:4 | D#5:4 F#5:4 B5:8`, { drums: 'K.hhS.hhK.hhS.ho', bass: 'r.r.R.r.r.r.f.R.' }),
  };
  // Forge : lourd et mécanique
  const RF1 = 'C4:2 C4:1 C4:1 Eb4:2 C4:2 F4:2 Eb4:2 C4:4', RF2 = 'C4:2 C4:1 C4:1 Eb4:2 C4:2 G4:2 F4:2 Eb4:4';
  const FORGE_S = {
    I: sec('Cm Cm Cm Db Cm Cm Ab G', `${RF1} | ${RF2} | ${RF1} | Db4:4 F4:4 Ab4:8 | ${RF1} | ${RF2} | Ab4:4 C5:4 Eb5:8 | D5:4 B4:4 G4:8`, { drums: 'K..KS..KK..KS.TT', bass: 'r.rrR.r.r.rrR.f.', arp: 0, lv: 1.1 }),
    A: sec('Cm Ab Bb Cm Cm Ab Fm G', `G5:4 .:2 Eb5:2 C5:4 G4:4 | Ab4:4 C5:4 Eb5:6 D5:2 | F5:6 D5:2 Bb4:4 F5:4 | Eb5:12 .:4 | G5:4 .:2 Eb5:2 C6:4 G5:4 | Ab5:6 G5:2 Eb5:4 C5:4 | F5:4 Ab5:4 C6:4 Ab5:4 | G5:8 B5:4 D6:4`, { drums: 'K.hKS.h.K.hKS.ho', bass: 'r.rrR.rrf.rrR.fR' }),
    B: sec('Ab Bb Cm Eb Ab Bb G G', `C6:4 Bb5:2 Ab5:2 Eb5:8 | D6:4 C6:2 Bb5:2 F5:8 | Eb6:6 D6:2 C6:4 G5:4 | Bb5:8 G5:4 Eb5:4 | C6:3 Eb6:3 C6:2 Ab5:4 Eb5:4 | D6:3 F6:3 D6:2 Bb5:4 F5:4 | B5:4 D6:4 G5:8 | G5:4 B5:4 D6:4 F6:4`, { drums: 'K.hhS.hKK.KhS.ho', bass: 'r.R.r.R.r.R.f.R.', h: 1 }),
    C: sec('Fm Cm Db Ab Fm Cm Db G', `Ab4:8 C5:8 | G4:8 Eb5:8 | F5:8 Db5:4 Ab4:4 | C5:12 Eb5:4 | F5:8 Ab5:8 | G5:8 Eb5:4 C5:4 | Db5:4 F5:4 Ab5:8 | G5:8 B4:8`, { drums: 'K.....T.S.....T.', bass: 'r.......f...r...', pad: 1.7, lv: 0.85 }),
    D: sec('Cm Db Cm Bb Cm Db Eb G', `C5:1 .:1 C5:1 .:1 Eb5:2 G5:2 .:2 C6:2 G5:4 | Db5:1 .:1 Db5:1 .:1 F5:2 Ab5:2 .:2 Db6:2 Ab5:4 | C5:1 .:1 C5:1 .:1 Eb5:2 G5:2 .:2 C6:2 G5:4 | Bb4:1 .:1 Bb4:1 .:1 D5:2 F5:2 .:2 Bb5:2 F5:4 | C5:1 .:1 C5:1 .:1 Eb5:2 G5:2 .:2 C6:2 G5:4 | Db5:1 .:1 Db5:1 .:1 F5:2 Ab5:2 .:2 Db6:2 Ab5:4 | Eb5:2 G5:2 Bb5:2 Eb6:2 D6:4 Bb5:4 | B5:4 G5:4 D5:4 G5:4`, { drums: 'K.K.S..KK.K.S.PP', bass: 'r.r.R..rr.r.R.f.', h: 1 }),
  };
  // Nexus : course de nuit au néon
  const NEON_S = {
    I: sec('F#m F#m D E F#m F#m D C#', `F#4:16 | .:8 A4:8 | D5:16 | E5:16 | C#5:16 | .:8 F#5:8 | A5:16 | G#5:16`, { drums: 'K...K...K...K.h.', bass: 'r.r.r.r.r.r.r.r.', lv: 0.75 }),
    A: sec('F#m D A E F#m D Bm C#', `C#5:3 F#5:3 A5:6 G#5:2 F#5:2 | F#5:6 E5:2 D5:4 A4:4 | C#5:3 E5:3 A5:6 B5:2 A5:2 | G#5:8 E5:4 B4:4 | C#5:3 F#5:3 A5:6 G#5:2 A5:2 | F#5:4 A5:4 D6:4 A5:4 | B5:6 A5:2 F#5:4 D5:4 | F5:8 G#5:4 C#6:4`, { drums: 'K.h.S.h.K.h.S.o.', bass: '.rRr.rRr.rRr.rRr' }),
    B: sec('D E F#m A D E C# C#', `A5:4 F#5:4 D6:6 C#6:2 | B5:4 G#5:4 E6:6 D6:2 | C#6:8 A5:4 F#5:4 | E6:6 C#6:2 A5:4 E5:4 | F#5:2 A5:2 D6:4 C#6:2 A5:2 F#5:4 | G#5:2 B5:2 E6:4 D6:2 B5:2 G#5:4 | C#6:4 G#5:4 F5:8 | F5:4 G#5:4 C#6:4 F6:4`, { drums: 'K.hhS.hhK.hKS.oh', bass: '.rRr.rRr.rRr.fRf', h: 1 }),
    C: sec('Bm F#m D A Bm F#m G C#', `D5:8 F#5:8 | C#5:12 A4:4 | F#5:8 A5:8 | E5:16 | B5:8 F#5:8 | A5:8 C#6:8 | B5:4 G5:4 D5:8 | C#5:8 G#5:8`, { drums: 'K.......P.....h.', bass: 'r.......r...f...', pad: 1.8, lv: 0.85 }),
    D: sec('F#m E D C# F#m E D C#', `F#5:1 C#5:1 A4:1 C#5:1 F#5:2 G#5:2 A5:2 G#5:2 F#5:4 | E5:1 B4:1 G#4:1 B4:1 E5:2 F#5:2 G#5:2 F#5:2 E5:4 | D5:1 A4:1 F#4:1 A4:1 D5:2 E5:2 F#5:2 E5:2 D5:4 | C#5:4 F5:4 G#5:8 | A5:3 F#5:3 C#5:2 A5:3 F#5:3 C#5:2 | G#5:3 E5:3 B4:2 G#5:3 E5:3 B4:2 | F#5:3 D5:3 F#5:2 D6:4 A5:4 | G#5:6 F5:2 C#6:8`, { drums: 'K.hKP.h.K.hKP.oh', bass: 'r.Rrr.Rrr.Rrr.fR', h: 1 }),
  };
  // Cité engloutie : ample et flottant
  const TIDE_S = {
    I: sec('Dm G Dm G Bb C Dm Dm', `D5:12 F5:4 | B4:16 | A4:12 C5:4 | D5:16 | F5:12 D5:4 | E5:12 G5:4 | A5:16 | .:16`, { drums: '', bass: 'r.......f.......', pad: 1.8, lv: 0.75 }),
    A: sec('Dm C Bb F Dm C G A', `A5:6 G5:2 F5:4 D5:4 | E5:8 G5:4 C5:4 | D5:6 F5:2 Bb5:4 A5:4 | A5:12 C5:4 | D5:4 F5:4 A5:4 D6:4 | C6:6 B5:2 G5:4 E5:4 | D5:4 G5:4 B5:8 | A5:8 C#5:4 E5:4`, { drums: 'K..h..h.P..h.K.h', bass: 'r.....r...f.r...', h: 1 }),
    B: sec('Bb F C Dm Bb F G A', `D6:8 Bb5:4 F5:4 | C6:8 A5:4 F5:4 | E5:4 G5:4 C6:4 E6:4 | D6:12 A5:4 | F6:6 D6:2 Bb5:8 | C6:4 A5:4 F5:4 C6:4 | B5:6 D6:2 G5:8 | C#6:8 E6:4 A5:4`, { drums: 'K..hK.h.S..h.Koh', bass: 'r..r..r.f..f..R.', h: 1, pad: 1.4 }),
    C: sec('Gm Dm Eb Bb Gm Dm Eb A', `Bb4:12 D5:4 | A4:12 F5:4 | G5:8 Eb5:8 | D5:16 | G5:8 Bb5:8 | A5:8 F5:4 D5:4 | Eb5:4 G5:4 Bb5:8 | A5:8 E5:4 C#5:4`, { drums: 'K.......h.......', bass: 'r.......f.......', pad: 1.9, lv: 0.85 }),
    D: sec('Dm Dm C C Bb Bb A A', `D5:2 F5:2 A5:2 F5:2 D5:2 F5:2 C6:2 A5:2 | D5:2 F5:2 A5:2 D6:2 A5:4 F5:4 | C5:2 E5:2 G5:2 E5:2 C5:2 E5:2 B5:2 G5:2 | C5:2 E5:2 G5:2 C6:2 G5:4 E5:4 | Bb4:2 D5:2 F5:2 D5:2 Bb4:2 D5:2 A5:2 F5:2 | Bb4:2 D5:2 F5:2 Bb5:2 F5:4 D5:4 | A4:2 C#5:2 E5:2 A5:2 G5:4 E5:4 | C#5:4 E5:4 A5:8`, { drums: 'K.h.S.h.K.hKS.h.', bass: 'r...r.R.r...f.R.' }),
  };
  // Orbite : fanfare de vol
  const VOID_S = {
    I: sec('Em Em C D Em Em C B', `E4:3 B4:3 E5:10 | .:8 D5:4 B4:4 | C5:3 G4:3 C5:10 | D5:8 F#5:8 | E5:3 B5:3 E6:10 | .:8 D6:4 B5:4 | C6:3 G5:3 E5:10 | F#5:8 D#5:8`, { drums: 'K..KK.T.K..KS.TT', bass: 'r..rr.r.r..rf.R.' }),
    A: sec('Em C G D Em C D B', `B5:3 E5:3 G5:2 B5:4 A5:2 G5:2 | E5:3 G5:3 C6:6 B5:2 G5:2 | D6:4 B5:4 G5:4 B5:4 | A5:8 F#5:4 D5:4 | B5:3 E5:3 G5:2 B5:4 D6:2 B5:2 | C6:3 G5:3 E6:6 D6:2 C6:2 | A5:4 D6:4 F#6:4 D6:4 | B5:8 D#6:4 F#6:4`, { drums: 'K.hKS.hhK.hKS.oh', bass: 'r.rRr.rRr.rRr.fR', h: 1 }),
    B: sec('C D G Em C D B B', `E6:6 D6:2 C6:4 G5:4 | F#6:6 E6:2 D6:4 A5:4 | G6:8 D6:4 B5:4 | E6:8 B5:4 G5:4 | C6:4 E6:4 G6:4 E6:4 | D6:4 F#6:4 A5:4 D6:4 | D#6:8 B5:4 F#5:4 | B5:4 D#6:4 F#6:8`, { drums: 'K.hhSKhhK.KhS.oh', bass: 'rrRrrrRrrrRrffRf', h: 1 }),
    C: sec('Am Em F C Am Em F# B', `C5:8 E5:8 | B4:8 G5:8 | A5:8 F5:4 C5:4 | E5:12 G5:4 | A5:8 C6:8 | B5:8 G5:4 E5:4 | F#5:4 A#5:4 C#6:8 | B5:16`, { drums: 'K.....K.S.......', bass: 'r.....r.f.......', pad: 1.7, lv: 0.85 }),
    D: sec('Em D C B Em D C B', `E5:1 G5:1 B5:1 G5:1 E6:2 D6:2 B5:2 A5:2 G5:4 | D5:1 F#5:1 A5:1 F#5:1 D6:2 C6:2 A5:2 G5:2 F#5:4 | C5:1 E5:1 G5:1 E5:1 C6:2 B5:2 G5:2 F#5:2 E5:4 | D#5:2 F#5:2 B5:4 A5:4 F#5:4 | E6:3 B5:3 G5:2 E6:3 B5:3 G5:2 | D6:3 A5:3 F#5:2 D6:3 A5:3 F#5:2 | C6:3 G5:3 E5:2 C6:2 E6:2 G6:4 | F#6:6 E6:2 D#6:4 B5:4`, { drums: 'K.hKS.hKK.hKS.SS', bass: 'r.r.R.r.r.r.R.fR' }),
  };
  // deuxième et troisième thèmes de boss
  const B21 = 'E5:2 E5:1 E5:1 G5:2 E5:2', L21 = 'E4:1 E4:1 .:1 E4:1 G4:2 E4:2 Bb4:2 A4:2 G4:2 E4:2', L22 = 'E4:1 E4:1 .:1 E4:1 G4:2 E4:2 B4:2 A4:2 G4:4';
  const BOSS2 = {
    A: sec('Em F Em F Em F G B', `${B21} B5:4 Bb5:4 | F5:4 A5:4 C6:8 | ${B21} D6:4 B5:4 | A5:6 G5:2 F5:8 | E5:2 E5:1 E5:1 G5:2 B5:2 E6:4 D6:4 | C6:6 A5:2 F5:4 C6:4 | B5:4 D6:4 G5:8 | F#5:4 B5:4 D#6:8`, { drums: 'K.KKS.KhK.KKS.TT', bass: 'rrRrrrRrrrRrrfRf' }),
    B: sec('C D Em Em Am C F# B', `G5:4 C6:4 E6:4 D6:2 C6:2 | A5:4 D6:4 F#6:4 E6:2 D6:2 | E6:8 B5:4 G5:4 | B5:6 A5:2 G5:4 E5:4 | C6:3 A5:3 E5:2 C6:3 A5:3 E5:2 | E6:3 C6:3 G5:2 E6:3 C6:3 G5:2 | C#6:4 A#5:4 F#5:8 | D#6:8 F#6:8`, { drums: 'K.hKS.hKK.hKS.oS', bass: 'r.Rrr.Rrr.Rrr.fR', h: 1 }),
    C: sec('Em Em F F Em Em B B', `${L21} | ${L22} | F4:1 F4:1 .:1 F4:1 A4:2 F4:2 C5:2 B4:2 A4:2 F4:2 | A4:4 C5:4 F5:8 | ${L21} | ${L22} | D#5:4 F#5:4 B5:8 | F#5:4 D#5:4 B4:8`, { drums: 'KK.KS..KKK.KS.PP', bass: 'rr.rR..rrr.rR.f.', arp: 0.5 }),
  };
  const L31 = 'G4:1 G4:1 Bb4:1 G4:1 D5:2 G4:2 C#5:2 C5:2 Bb4:2 G4:2', L32 = 'G4:1 G4:1 Bb4:1 G4:1 D5:2 C5:2 Bb4:4 G4:4';
  const BOSS3 = {
    A: sec('Gm Eb F Gm Gm Eb Cm D', `G5:3 D5:3 Bb5:2 A5:2 G5:2 D5:4 | Eb5:3 G5:3 Bb5:6 A5:2 G5:2 | F5:3 A5:3 C6:6 Bb5:2 A5:2 | Bb5:6 A5:2 G5:8 | G5:3 D5:3 Bb5:2 D6:4 Bb5:4 | Eb6:6 D6:2 Bb5:4 G5:4 | C6:4 Eb6:4 G5:4 C6:4 | D6:4 A5:4 F#5:8`, { drums: 'K..KS.K.K..KS.KS', bass: 'r.rrR.rrr.rrR.fR' }),
    B: sec('Eb F Gm Bb Eb F D D', `G5:4 Bb5:4 Eb6:8 | A5:4 C6:4 F6:8 | D6:6 C6:2 Bb5:4 G5:4 | F6:6 D6:2 Bb5:8 | Eb6:3 Bb5:3 G5:2 Eb6:3 Bb5:3 G5:2 | F6:3 C6:3 A5:2 F6:3 C6:3 A5:2 | F#6:8 D6:4 A5:4 | A5:4 D6:4 F#6:8`, { drums: 'K.hKSKhKK.hKS.oS', bass: 'rrRrrrRrrrRrffRf', h: 1 }),
    C: sec('Gm Gm Ab Ab Gm Gm D D', `${L31} | ${L32} | Ab4:1 Ab4:1 C5:1 Ab4:1 Eb5:2 Ab4:2 D5:2 C5:2 Bb4:2 Ab4:2 | C5:4 Eb5:4 Ab5:8 | ${L31} | ${L32} | A4:4 D5:4 F#5:8 | D5:4 F#5:4 A5:8`, { drums: 'K.TKS.TKK.TKS.SS', bass: 'rrrrRrrrrrrrfrRr', arp: 0.5 }),
  };
  const song = (secs, order, bpm, o = {}) => Object.assign({ secs, order, bpm, tr: 0, wave: 'sawtooth', arpW: 'triangle', cut: 2600 }, o);
  const SONGS = {
    title: song({ A: sec('Am Am F G Am C F E', 'E5:8 C5:4 D5:4 | E5:12 A4:4 | F5:8 E5:4 C5:4 | D5:16 | C5:8 B4:4 A4:4 | E5:8 G5:8 | A5:12 G5:4 | E5:16', { drums: '', bass: 'r.......f.......', pad: 1.8, lv: 0.8 }), C: Object.assign({}, STAGE.C, { drums: 'K.......h.......' }),
      B: sec('F G Am Em F G E E', 'A4:8 C5:8 | B4:8 D5:8 | C5:4 E5:4 A5:8 | G5:8 E5:8 | F5:8 A5:4 C6:4 | B5:8 G5:8 | G#5:8 E5:8 | B4:16', { drums: 'K.......P.....h.', bass: 'r...r...f...r...', pad: 1.7, h: 1, lv: 0.85 }) }, 'ACAB', 88, { wave: 'triangle', cut: 3000 }),
    stage: song(Object.assign({}, STAGE, { B: Object.assign({}, STAGE.B, { h: 1 }) }), 'IABACDBAC', 128),
    stage2: song(ICE_S, 'IABACDBC', 104, { wave: 'triangle', arpW: 'sine', cut: 4200, fig: [0, 2, 1, 2, 3, 2, 1, 2], bell: 1 }),
    stage3: song(FORGE_S, 'IABIDCAB', 138, { wave: 'sawtooth', arpW: 'square', cut: 2100, fig: [0, 0, 3, 0, 1, 0, 2, 0], grit: 1 }),
    stage4: song(NEON_S, 'IABDCABD', 126, { wave: 'square', arpW: 'sawtooth', cut: 2400, fig: [0, 1, 2, 3, 2, 1, 0, 2] }),
    stage5: song(TIDE_S, 'IADBCABD', 100, { wave: 'triangle', arpW: 'triangle', cut: 3400, fig: [0, 1, 2, 3, 4, 3, 2, 1], bell: 1 }),
    stage6: song(VOID_S, 'IABDCAB', 146, { wave: 'sawtooth', arpW: 'square', cut: 3200, fig: [0, 2, 3, 2, 1, 2, 3, 2] }),
    pass1: song(ICE_S, 'IDABCDAB', 118, { tr: -3, wave: 'sawtooth', arpW: 'triangle', cut: 2200, fig: [0, 2, 3, 1, 2, 0, 3, 2] }),
    pass2: song(TIDE_S, 'IBADCBAD', 116, { tr: 4, wave: 'square', arpW: 'sine', cut: 3000, bell: 1, fig: [0, 1, 3, 2, 4, 2, 3, 1] }),
    pass3: song(NEON_S, 'DIABDCAB', 134, { tr: -5, wave: 'sawtooth', arpW: 'square', cut: 1900, grit: 1, fig: [0, 0, 1, 0, 2, 0, 3, 1] }),
    pass4: song(STAGE, 'CABDCAB', 112, { tr: 5, wave: 'triangle', arpW: 'square', cut: 3600, bell: 1, fig: [0, 2, 1, 3, 2, 4, 3, 1] }),
    pass5: song(VOID_S, 'CIABCDAB', 132, { tr: 3, wave: 'triangle', arpW: 'sawtooth', cut: 4000, bell: 1, fig: [0, 1, 2, 4, 3, 2, 1, 2] }),
    pass6: song(VOID_S, 'IDABCBDA', 140, { tr: -4, wave: 'square', arpW: 'triangle', cut: 3600, bell: 1, fig: [0, 3, 1, 2, 4, 2, 3, 1] }),
    boss: song(BOSS, 'CABACB', 150, { grit: 1 }),
    boss2: song(BOSS2, 'CABCAB', 146, { tr: -2, wave: 'square', grit: 1 }),
    boss3: song(BOSS3, 'CABACB', 156, { grit: 1 }),
    boss4: song(BOSS, 'BACBAC', 162, { tr: 3, wave: 'square', cut: 3400, fig: [0, 1, 2, 3, 2, 1, 0, 2] }),
    boss5: song(BOSS2, 'ABCABC', 152, { tr: 1, wave: 'triangle', cut: 3800, bell: 1 }),
    boss6: song(BOSS3, 'BACBAC', 164, { tr: -3, wave: 'square', cut: 3200, grit: 1 }),
    win: song({ A: sec('C F G C', 'C5:2 E5:2 G5:2 C6:4 B5:2 G5:4 | F5:2 A5:2 C6:2 A5:4 .:2 F5:4 | G5:2 B5:2 D6:2 B5:4 .:2 D5:4 | C6:12 .:4', { drums: 'K...S...K.K.S...', bass: 'r...f...R...f...' }) }, 'A', 110),
  };
  let cur = null, name0 = null, step = 0, nextT = 0, timer = null, echo = null, hatBuf = null, bus = null, low = null, rev = null, under = false, hot = false;
  function play(name) { hot = false; if (name0 === name && cur) return; name0 = name; cur = SONGS[name] || null; step = 0; if (AU.ac) nextT = AU.ac.currentTime + 0.08; }
  function deep(on) { if (on === under) return; under = on; if (low) low.frequency.setTargetAtTime(on ? 1500 : 15000, AU.ac.currentTime, on ? 0.35 : 0.6); } // sous terre, la musique s'étouffe
  const heat = on => { hot = on; }; // deuxième phase d'un boss : le tempo monte
  function setup() {
    const ac = AU.ac; if (echo) return;
    bus = ac.createGain(); low = ac.createBiquadFilter(); low.type = 'lowpass'; low.Q.value = 0.5; low.frequency.value = under ? 1500 : 15000; bus.connect(low); low.connect(AU.musicGain);
    echo = ac.createGain(); const d = ac.createDelay(1), fb = ac.createGain(), f = ac.createBiquadFilter();
    d.delayTime.value = 0.35; fb.gain.value = 0.36; f.type = 'lowpass'; f.frequency.value = 2400; echo.delay = d;
    echo.connect(d); d.connect(f); f.connect(fb); fb.connect(d); f.connect(bus);
    const n = Math.floor(ac.sampleRate * 1.7), ir = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); let v = 0; for (let i = 0; i < n; i++) { v += (Math.random() * 2 - 1 - v) * (0.75 - 0.55 * i / n); b[i] = v * Math.pow(1 - i / n, 2.6); } } // salle calculée, sans fichier
    rev = ac.createConvolver(); rev.buffer = ir; const rg = ac.createGain(); rg.gain.value = 0.75; rev.connect(rg); rg.connect(bus);
    hatBuf = ac.createBuffer(1, 16384, ac.sampleRate); const b = hatBuf.getChannelData(0); for (let i = 0; i < b.length; i++) b[i] = Math.random() * 2 - 1;
  }
  const send = (node, v) => { if (v && !lowQ) { const s = AU.ac.createGain(); s.gain.value = v; node.connect(s); s.connect(rev); } };
  function voice(type, freq, t, dur, vol, o = {}) {
    const ac = AU.ac, gn = ac.createGain(), n = o.uni || 1; let dest = gn;
    if (o.cut) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, o.cut * (o.fall || 0.4)), t + dur); f.connect(gn); dest = f; }
    const at = o.at || 0.008;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(vol, t + at); gn.gain.setValueAtTime(vol, t + Math.max(at, dur * 0.6)); gn.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (let i = 0; i < n; i++) {
      const os = ac.createOscillator(); os.type = type; os.frequency.value = freq; os.detune.value = n > 1 ? (i - (n - 1) / 2) * 14 : 0;
      if (o.vib && dur > 0.3) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5.5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(12, t + dur * 0.7); l.connect(lg); lg.connect(os.detune); l.start(t); l.stop(t + dur + 0.02); }
      os.connect(dest); os.start(t); os.stop(t + dur + 0.03);
    }
    let end = gn; if (o.pan && ac.createStereoPanner) { end = ac.createStereoPanner(); end.pan.value = o.pan; gn.connect(end); }
    end.connect(bus); send(end, o.rev); if (o.echo) { const s = ac.createGain(); s.gain.value = o.echo; end.connect(s); s.connect(echo); }
  }
  function drum(ch, t, v = 1) {
    const ac = AU.ac;
    if (ch === 'K' || ch === 'T') { const hi = ch === 'T' ? 220 : 150, lo = ch === 'T' ? 90 : 40; const o = ac.createOscillator(), gn = ac.createGain(); o.frequency.setValueAtTime(hi, t); o.frequency.exponentialRampToValueAtTime(lo, t + 0.12); gn.gain.setValueAtTime(0.8 * v, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(gn); gn.connect(bus); o.start(t); o.stop(t + 0.22); if (ch === 'T') send(gn, 0.3); return; }
    if (ch === 'P') { for (const q of [0, 0.011, 0.024]) hiss(t + q, 'bandpass', 1500, 0.34 * v, q ? 0.13 : 0.03, 0.35); return; } // claquement de mains
    if (ch === 'S') { const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.08); gn.gain.setValueAtTime(0.32 * v, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.12); o.connect(gn); gn.connect(bus); o.start(t); o.stop(t + 0.14); hiss(t, 'bandpass', 2100, 0.46 * v, 0.17, 0.22); return; }
    hiss(t, 'highpass', ch === 'C' ? 4500 : 7500, (ch === 'C' ? 0.32 : ch === 'o' ? 0.13 : 0.14) * v, ch === 'C' ? 0.3 : ch === 'o' ? 0.18 : 0.04, ch === 'C' ? 0.3 : 0);
  }
  function hiss(t, type, fq, vol, dur, wet) {
    const ac = AU.ac;
    const s = ac.createBufferSource(); s.buffer = hatBuf;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = fq;
    const gn = ac.createGain(); gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(gn); gn.connect(bus); send(gn, wet); s.start(t); s.stop(t + dur + 0.02);
  }
  const FILL = ['SSTSTSTT', 'K.SSK.TT', 'S.S.TTTT', 'KSKSPPSS'];
  const below = (n, ch) => { for (let k = n - 3; k > n - 11; k--) if (ch.some(c => (k - c) % 12 === 0)) return k; return n - 12; }; // seconde voix : la note de l'accord juste dessous
  const near = (n, a) => { while (n < a) n += 12; while (n >= a + 12) n -= 12; return n; };
  function tick() { const ac = AU.ac; if (!ac || !cur || ac.state !== 'running') return; if (nextT < ac.currentTime - 0.5) nextT = ac.currentTime + 0.05; sched(ac.currentTime + 0.14); }
  function sched(until) {
    const sd = 60 / (cur.bpm * (hot ? 1.06 : 1)) / 4; echo.delay.delayTime.value = Math.min(0.9, sd * 3);
    while (nextT < until) {
      const names = cur.order; let k = 0, st = step;
      while (st >= cur.secs[names[k]].chords.length * 16) { st -= cur.secs[names[k]].chords.length * 16; k++; if (k >= names.length) { k = 0; st = step = 0; } }
      const s = cur.secs[names[k]], bar = st >> 4, s16 = st & 15, ch = s.chords[bar], tr = cur.tr, last = bar === s.chords.length - 1;
      const bs = s.bass[s16]; if (bs && bs !== '.') { const f = mf(tr + ch[0] + (bs === 'R' ? 12 : bs === 'f' ? 7 : 0)); voice('sawtooth', f, nextT, sd * 1.1, 0.2, { cut: cur.grit ? 1900 : 1200, q: cur.grit ? 7 : 4, fall: 0.25 }); voice('sine', f / (f > 90 ? 2 : 1), nextT, sd * 1.3, 0.2); }
      const L = s.lead[st]; if (L) {
        const v = 0.062 * s.lv, d = sd * L.len * 0.96, o = { cut: cur.cut, fall: 0.6, vib: 1, echo: 0.4, rev: 0.3, at: 0.012 };
        voice(cur.wave, mf(L.n + tr), nextT, d, v, { ...o, uni: 2 });
        if (cur.bell) voice('sine', mf(L.n + tr + 12), nextT, Math.min(d, 0.5), v * 0.55, { fall: 0.3, at: 0.003, rev: 0.6, cut: 6000 });
        if (s.h && L.len >= 2) voice(cur.wave, mf(below(L.n, ch) + tr), nextT, d, v * 0.5, { ...o, vib: 0, pan: -0.35 });
      }
      if (s16 === 0) ch.forEach((n, i) => voice('sawtooth', mf(tr + near(n, 55 + (i === 0 ? -5 : 0))), nextT, sd * 16.5, 0.016 * s.pad, { uni: 2, cut: 900, fall: 1.7, at: 0.18, pan: (i - 1) * 0.6, rev: 0.5 }));
      if (s.arp) { const ar = (cur.fig || [0, 1, 2, 1, 0, 2, 1, 2])[s16 & 7]; voice(cur.arpW, mf(tr + ch[ar % 3] + 36 + (ar > 2 ? 12 : 0)), nextT, sd * 0.8, (cur.arpW === 'triangle' || cur.arpW === 'sine' ? 0.036 : 0.012) * s.arp * (s16 & 3 ? 0.8 : 1.15), { pan: s16 & 1 ? 0.5 : -0.5, echo: 0.25, rev: 0.2 }); }
      if (s.drums) {
        if (last && s16 >= 8) { const d = FILL[(k * 5 + names.length) % 4][s16 - 8]; if (d !== '.') drum(d, nextT, 0.6 + (s16 - 8) * 0.05); } // relance, différente d'une section à l'autre
        else { const d = s.drums[s16]; if (d && d !== '.') drum(d, nextT, d === 'h' && s16 & 1 ? 0.7 : 1); if (hot && !(s16 & 1)) drum('h', nextT, 0.8); }
        if (st === 0) drum('C', nextT);
      }
      nextT += sd; step++;
    }
  }
  function start() { setup(); if (!timer) timer = setInterval(tick, 25); nextT = AU.ac.currentTime + 0.1; }
  return { play, start, deep, heat, sched, skip(n) { step = n; }, SONGS };
})();

// ---------------------------------------------------------------- input
const keys = {}, keyHit = {}; // keyHit : un appui très bref compte quand même pour une image
addEventListener('keydown', e => {
  AU.unlock(); capName(e.code, e.key); if (grab) { grabKey(e); return; }
  keys[e.code] = true; if (!e.repeat) keyHit[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) || (state === 'play' && boundKey(e.code))) e.preventDefault();
  if (e.code === 'KeyM' && !boundKey('KeyM')) AU.toggleMute();
  if (e.code === 'KeyF' && !boundKey('KeyF')) toggleFullscreen();
  if (state !== 'play' && ['Escape', 'Backspace', 'Enter'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (state === 'play') state = 'pause'; });
function toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); }

const mouse = { x: 0, y: 0, active: false, l: false, r: false, t: 0 };
cvs.addEventListener('mousemove', e => { Object.assign(mouse, toGame(e)); mouse.active = true; mouse.t = 4; mouse.moved = true; });
cvs.addEventListener('mousedown', e => {
  AU.unlock(); if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; mouse.active = true; mouse.t = 4;
  Object.assign(mouse, toGame(e));
  if (e.button === 0) mouse.click = { x: mouse.x, y: mouse.y };
});
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
cvs.addEventListener('contextmenu', e => e.preventDefault());

// tactile
const NATIVE = window.ArcfallNative || null; // pont fourni par l'application Android
const native = { btn: {}, pad: {}, aimX: 0, aimY: 0 };
window.__nativeKey = (b, down) => { native.btn[b] = down; AU.unlock(); };
window.__nativePad = (i, down) => { native.pad[i] = down; AU.unlock(); }; // bouton numéroté comme dans l'API Gamepad
window.__nativeAim = (x, y) => { native.aimX = x; native.aimY = y; };
window.__nativePause = () => { if (state === 'play') { state = 'pause'; AU.arc(false); } };
// bouton Retour d'Android : pause, reprise, retour au menu, et quitte depuis l'écran titre
window.__nativeBack = () => {
  if (state === 'play') { state = 'pause'; AU.arc(false); }
  else if (state === 'pause') resume();
  else if (grab) grab = null;
  else if (story) endStory();
  else if (isSub()) closeHelp();
  else if (state === 'title') quitGame();
  else goTitle();
};
function vibrate(ms) { if (!save.vib) return; try { if (NATIVE) NATIVE.vibrate(ms); else if (touch.on && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* pas de vibreur */ } }
const touch = { on: !!NATIVE || matchMedia('(pointer: coarse)').matches, stick: null, btn: {}, tap: false, latch: {}, click: null };
let padOn = false, padWas = false; // la manette a servi en dernier : les boutons tactiles s'effacent, les conseils nomment ses boutons
function setPad(v) { if (v === padOn) return; padOn = v; touch.stick = null; touch.btn = {}; touch.latch = {}; trC.clear(); }
addEventListener('gamepaddisconnected', () => setPad(false));
addEventListener('keydown', () => { if (!touch.on) setPad(false); });
const TBTN = [
  { id: 'jump', label: 'SAUT', rx: 0.90, ry: 0.80, r: 0.075 },
  { id: 'fire', label: 'TIR', rx: 0.76, ry: 0.86, r: 0.065 },
  { id: 'arc', label: 'ARC', rx: 0.74, ry: 0.64, r: 0.055 },
  { id: 'roll', label: 'GYRO', rx: 0.90, ry: 0.56, r: 0.05 },
  { id: 'nova', label: 'NOVA', rx: 0.62, ry: 0.86, r: 0.048 },
  { id: 'swap', label: 'ARME', rx: 0.62, ry: 0.66, r: 0.046 },
  { id: 'dash', label: 'DASH', rx: 0.77, ry: 0.43, r: 0.05 }, // seulement une fois acheté à l'atelier
  { id: 'pause', label: 'II', rx: 0.95, ry: 0.08, r: 0.035 },
];
const tbtns = () => state === 'play' && ship() ? TBTN.filter(b => b.id !== 'dash' && b.id !== 'roll') : save.up.dash ? TBTN : TBTN.filter(b => b.id !== 'dash');
function btnAt(px, py) {
  let hit = null, bd = 1.35; // le bouton le plus proche l'emporte
  for (const b of tbtns()) { const q = btnPos(b), d = Math.hypot(px - q.x, py - q.y) / btnR(b); if (d < bd) { bd = d; hit = b.id; } }
  return hit;
}
// navigateur mobile : plein écran et paysage, comme dans l'application (les navigateurs l'exigent après un appui relâché)
const PHONE = !NATIVE && matchMedia('(pointer: coarse)').matches;
let wantFull = false, sideways = false; // « jouer quand même » en portrait
// iPhone : Safari refuse le plein écran aux pages web, sauf ouvertes depuis l'écran d'accueil
const noFull = () => { const el = document.documentElement; return PHONE && !(el.requestFullscreen || el.webkitRequestFullscreen) && !navigator.standalone && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches; };
const upright = () => PHONE && !sideways && viewH > viewW;
function goFull() {
  const d = document, el = d.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!PHONE || !f || d.fullscreenElement || d.webkitFullscreenElement) return;
  try { Promise.resolve(f.call(el, { navigationUI: 'hide' })).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {}); } catch (e) { /* refusé par le navigateur */ }
}
document.addEventListener('fullscreenchange', () => { if (PHONE && !document.fullscreenElement) window.__nativePause(); });
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), { passive: false }); // pas de zoom
function handleTouches(e) {
  e.preventDefault(); AU.unlock(); touch.on = true;
  if (touch.wake != null && ![...e.touches].some(t => t.identifier === touch.wake)) touch.wake = null;
  if (padOn) { setPad(false); if (e.type === 'touchstart' && state === 'play') touch.wake = e.changedTouches[0].identifier; } // en jeu, ce premier appui ne fait que ramener les boutons
  if (e.type === 'touchstart') wantFull = state !== 'play' && state !== 'bye'; // un appui dans un menu, pas en pleine action
  if (e.type === 'touchend' && wantFull && !e.touches.length) { wantFull = false; if (state !== 'bye') goFull(); }
  if (upright()) { if (e.type === 'touchend') sideways = true; touch.stick = null; touch.btn = {}; return; }
  if (e.type === 'touchstart') {
    touch.tap = true;
    const t = e.changedTouches[0];
    if (t) touch.click = toGame(t);
  }
  if (state === 'btns') { editTouch(e); if (dragB) touch.click = null; return; }
  const btn = {}; let stillStick = false;
  for (const t of e.touches) {
    const { x: px, y: py } = evPos(t);
    if (state !== 'play' || t.identifier === touch.wake) continue; // dans les menus, on touche directement les options
    if (touch.stick && t.identifier === touch.stick.id) { touch.stick.x = px; touch.stick.y = py; stillStick = true; continue; }
    const b = btnAt(px, py);
    if (b) { btn[b] = true; if (e.type === 'touchstart' && !touch.btn[b]) touch.latch[b] = true; }
    else if ((save.lh ? px > cvs.width * 0.5 : px < cvs.width * 0.5) && !touch.stick) { touch.stick = { id: t.identifier, ox: px, oy: py, x: px, y: py }; stillStick = true; }
  }
  if (!stillStick) touch.stick = null;
  touch.btn = btn;
}
cvs.addEventListener('touchstart', handleTouches, { passive: false });
cvs.addEventListener('touchmove', handleTouches, { passive: false });
cvs.addEventListener('touchend', handleTouches, { passive: false });
cvs.addEventListener('touchcancel', handleTouches, { passive: false });

const inp = { x: 0, up: false, down: false, dash: false, jump: false, fire: false, arc: false, roll: false, nova: false, pause: false, swap: false, aimX: 1, aimY: 0, free: false };
const prev = {};
const pressed = {};
let inMenu = true;
function padHit(i) { // bouton i d'une manette, vue par le navigateur ou transmise par l'application Android
  if (native.pad[i]) return true; const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4)) return true; return false;
}
function readInput() {
  const k = c => !!keys[c] || !!keyHit[c];
  const menu = state !== 'play', K = menu ? KB0 : KB, Q = menu ? PAD0 : PAD, kd = a => K[a].some(k), pd = a => Q[a].some(padHit);
  let x = (kd('right') ? 1 : 0) - (kd('left') ? 1 : 0);
  let up = kd('up'), down = kd('down');
  let jump = kd('jump'), fire = kd('fire') || mouse.l, arc = kd('arc') || mouse.r;
  let roll = kd('roll'), nova = kd('nova');
  let pause = kd('pause') || k('Escape'), swap = kd('swap');
  let enter = k('Enter'), esc = k('Escape') || k('Backspace');
  let dash = kd('dash');
  let sx = 0, sy = 0;
  if (pd('jump')) jump = true; if (pd('fire')) fire = true; if (pd('roll')) roll = true; if (pd('nova')) nova = true;
  if (pd('arc')) arc = true; if (pd('swap')) swap = true; if (pd('pause')) pause = true; if (pd('dash')) dash = true; if (padHit(9)) enter = true;
  const pads = navigator.getGamepads ? navigator.getGamepads() : []; let act = Object.values(native.btn).some(Boolean) || Object.values(native.pad).some(Boolean) || native.aimX * native.aimX + native.aimY * native.aimY > 0.25;
  for (const p of pads) {
    if (!p) continue; if (p.buttons.some(b => b.pressed || b.value > 0.4) || p.axes.slice(0, 4).some(a => Math.abs(a) > 0.5)) act = true;
    const bt = i => p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4);
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    if (Math.abs(ax) > 0.35) x = Math.sign(ax);
    if (ay < -0.5) up = true; if (ay > 0.5) down = true;
    if (bt(14)) x = -1; if (bt(15)) x = 1; if (bt(12)) up = true; if (bt(13)) down = true;
    const rx = p.axes[2] || 0, ry = p.axes[3] || 0;
    if (rx * rx + ry * ry > 0.25) { sx = rx; sy = ry; fire = fire || !arc; }
    if (p.buttons.some(b => b.pressed)) AU.unlock();
  }
  if (act && !padWas) setPad(true); padWas = act; // au changement seulement : un stick qui dérive ne chasse pas les boutons
  if (touch.on) {
    const st = touch.stick;
    if (st) {
      const m = Math.min(cvs.width, cvs.height) * 0.06;
      const dx = (st.x - st.ox) / m, dy = (st.y - st.oy) / m;
      if (dx > 0.5) x = 1; if (dx < -0.5) x = -1; if (dy < -0.6) up = true; if (dy > 0.6) down = true;
    }
    const b = Object.assign({}, touch.latch, touch.btn); touch.latch = {};
    if (b.jump) jump = true; if (b.fire) fire = true; if (b.arc) arc = true; if (b.roll) roll = true; if (b.nova) nova = true; if (b.pause) pause = true; if (b.swap) swap = true; if (b.dash) dash = true;
    touch.tap = false;
  }
  const nb = native.btn;
  if (nb.left) x = -1; if (nb.right) x = 1; if (nb.up) up = true; if (nb.down) down = true;
  if (nb.jump) jump = true; if (nb.fire) fire = true; if (nb.arc) arc = true; if (nb.roll) roll = true;
  if (nb.nova) nova = true; if (nb.swap) swap = true; if (nb.start) pause = enter = true; if (nb.dash) dash = true;
  if (native.aimX * native.aimX + native.aimY * native.aimY > 0.25) { sx = native.aimX; sy = native.aimY; fire = fire || !arc; }
  for (const c in keyHit) delete keyHit[c];
  Object.assign(inp, { x, up, down, dash, jump, fire, arc, roll, nova, pause, swap, enter, esc, left: x < 0, right: x > 0 });
  if (menu !== inMenu) { inMenu = menu; if (save.kb || save.pad) Object.assign(prev, inp); } // une touche tenue peut changer de sens entre le jeu et les menus
  for (const n of ['jump', 'dash', 'roll', 'nova', 'pause', 'swap', 'fire', 'up', 'down', 'left', 'right', 'enter', 'esc']) { pressed[n] = inp[n] && !prev[n]; prev[n] = inp[n]; }
  // visée
  inp.free = false;
  if (sx || sy) { const l = Math.hypot(sx, sy); inp.aimX = sx / l; inp.aimY = sy / l; inp.free = true; }
  else if (mouse.active && mouse.t > 0 && !touch.on && P) {
    const cx = P.x + P.w / 2 - cam.x, cy = P.y + 8 - cam.y;
    const dx = mouse.x - cx, dy = mouse.y - cy, l = Math.hypot(dx, dy) || 1;
    inp.aimX = dx / l; inp.aimY = dy / l; inp.free = true;
  } else if (P) {
    let ax = x, ay = 0;
    if (up) ay = -1;
    else if (down && !P.onGround) ay = 1;
    if (ax === 0 && ay === 0) ax = P.face;
    if (ay === 1 && ax === 0 && x === 0) ax = 0;
    const l = Math.hypot(ax, ay); inp.aimX = ax / l; inp.aimY = ay / l;
  }
}

// ---------------------------------------------------------------- niveaux
let LW = 260, LH = 44; // 72 rangées dans les secteurs qui ont des galeries profondes
const EMPTY = 0, ROCK = 1, ONEWAY = 2, SPIKE = 3, BREAK = 4, METAL = 5, ICE = 6, LAVA = 7, GATE = 8;
let map, bgmap, breakHP;
const isSolid = t => t === ROCK || t === BREAK || t === METAL || t === ICE;
const isHazard = t => t === SPIKE || t === LAVA;
let padding = false; // colonnes peintes hors de la carte : elles prolongent la première et la dernière
function tget(x, y) { if (padding) x = clamp(x, 0, LW - 1); if (x < 0 || x >= LW) return ROCK; if (y < 0) return EMPTY; if (y >= LH) return ROCK; return map[y * LW + x]; }
function tset(x, y, v) { if (x >= 0 && y >= 0 && x < LW && y < LH) map[y * LW + x] = v; }
function rect(x, y, w, h, v) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) tset(i, j, v); }
function bgrect(x, y, w, h) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < LW && j < LH) bgmap[j * LW + i] = 1; }

const SPAWNS = [], SECRETS = [], CHECKS = [], ROUTE = [], LAVAS = [], GATES = [], HATCHES = [], WELLS = [], LIFTS = [], DEEPS = []; // WELLS : puits ; LIFTS : courants d'air ; DEEPS : zones profondes. HATCHES : trappes des galeries { x, y, q : zone secrète dessous }
let EXIT = null; // portail de sortie des seconds niveaux : { x, gy }
let ROOM = null; // salle du mini-boss : { x0, x1, gy, kind, st: 'wait' | 'fight' | 'done' }
let ARENA = 230; // bord gauche intérieur de l'arène du boss (en tuiles)
let inDeep = false; // les éclats des profondeurs sont un bonus : la médaille ne les réclame pas
const E = (type, tx, ty, extra) => SPAWNS.push(Object.assign({ type, tx, ty }, inDeep ? { deep: true } : null, extra));
const shardRow = (tx, ty, n, dx = 1, dy = 0) => { for (let i = 0; i < n; i++) E('shard', tx + i * dx, ty + i * dy); };

// arène du boss : intérieur de x0 à x0+24, sol en rangée 38, plafond en rangées 20 à 24
function arena(x0) {
  ARENA = x0;
  rect(x0 - 4, 20, 34, 5, ROCK);
  rect(x0, 38, 30, 6, METAL);
  rect(x0 + 25, 0, 5, 44, ROCK);
  bgrect(x0 - 4, 25, 29, 13);
  rect(x0 + 3, 33, 4, 1, ONEWAY); rect(x0 + 18, 33, 4, 1, ONEWAY);
}
function buildLevel() {
  LH = LV.deep ? 72 : 44; LW = 800; map = new Uint8Array(LW * LH); bgmap = new Uint8Array(LW * LH); breakHP = new Map();
  for (const a of [SPAWNS, SECRETS, CHECKS, ROUTE, LAVAS, GATES, POOLS, HATCHES, WELLS, LIFTS, DEEPS]) a.length = 0; flood = null; swamHint = false; ROOM = EXIT = null;
  if (LV.deep) rect(0, 44, LW, LH - 44, ROCK);
  LV.build();
  if (LV.deep) { inDeep = true; LV.deep.forEach((q, i) => deepZone(WELLS[i * 2], WELLS[i * 2 + 1], ...q)); inDeep = false; } // après tout le reste : les numéros des parties enregistrées ne bougent pas
  if (LV.sky) { inDeep = true; for (const q of LV.sky) skyZone(...q); inDeep = false; }
  // on recadre la carte à la largeur réelle du secteur
  const w = ARENA + 30, m2 = new Uint8Array(w * LH), b2 = new Uint8Array(w * LH);
  for (let y = 0; y < LH; y++) { m2.set(map.subarray(y * LW, y * LW + w), y * w); b2.set(bgmap.subarray(y * LW, y * LW + w), y * w); }
  LW = w; map = m2; bgmap = b2;
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const t = map[y * LW + x]; if (t === LAVA) LAVAS.push([x, y]); else if (t === GATE) GATES.push([x, y]); }
}

// zone profonde entre deux puits : une suite de salles creusées sous le parcours, à explorer librement dans les deux sens
// salle : [type, largeur, rangée du sol, ennemis, options]. h : grande salle, t : galerie basse, k : ravin, y : galerie double, l : lac, s : mur friable, v : souffle
const FLY = { drone: 6, kami: 6, bomber: 8, jelly: -3 };
function deepZone(A, B, name, rooms) {
  const D = { x: A.x, y: 46, w: B.x + 10 - A.x, h: 26, found: false, name, route: [], up: [] }, dig = (x, y, w, h) => { rect(x, y, w, h, EMPTY); bgrect(x, y, w, h); }, wp = (x, y) => D.route.push([x, y]);
  DEEPS.push(D);
  const X0 = A.x + 10, N = B.x - X0, soft = rooms.filter(q => 'hty'.includes(q[0])), wide = rooms.reduce((n, q) => n + q[1], 0), extra = N - wide;
  if (extra < 0) throw new Error(`${name} : ${-extra} tuiles de trop`);
  const well = (W, left, f) => {
    const lx = W.x + (left ? 1 : 6), hx = W.x + (left ? 6 : 1);
    for (const x of [lx, hx]) { dig(x, W.gy, 3, f - W.gy); rect(x, W.gy, 3, 1, ONEWAY); }
    dig(W.x + (left ? 1 : 0), f - 7, 9, 7); LIFTS.push({ x0: lx, x1: lx + 3, y0: W.gy, y1: f }); HATCHES.push({ x: hx, y: W.gy, q: D });
  };
  well(A, true, rooms[0][2]); well(B, false, rooms[rooms.length - 1][2]);
  wp(A.x + 7, rooms[0][2]);
  let x = X0; const seams = [];
  rooms.forEach(([ty, w0, f, foes = [], o = {}], i) => {
    const k = soft.indexOf(rooms[i]), w = w0 + (k < 0 ? 0 : Math.floor(extra / soft.length) + (k < extra % soft.length ? 1 : 0));
    const c = ty === 't' || ty === 's' ? f - 6 : ty === 'l' || ty === 'k' ? f - 12 : Math.max(48, f - 19), put = (list, y, a = x, n = w) => list.forEach((q, j) => E(q, Math.round(a + (j + 0.6) * n / (list.length + 0.2)), y - 1 - (FLY[q] || 0)));
    if (c < 47 || f > 69) throw new Error(`${name} : salle ${i} hors limites`);
    for (let X = x; X < x + w; X++) { const d = ty === 's' || ty === 't' ? 0 : Math.max(0, Math.round(1 + 1.6 * Math.sin(X * 0.37 + i * 2))); dig(X, c + d, 1, f - c - d); }
    if (ty === 'h') {
      for (let X = x + 9; X + 6 < x + w - 3; X += 7) { rect(X, f - 4, 5, 1, ONEWAY); E('shard', X + 1, f - 5); E('shard', X + 3, f - 5); }
      if (f - c > 12) for (let X = x + 13; X + 5 < x + w - 3; X += 7) { rect(X, f - 8, 4, 1, ONEWAY); shardRow(X + 1, f - 10, 2); }
      put(foes, f); if (o.pod) E('pod', x + (w >> 1), f - 3 - (f - c > 12 ? 8 : 0), { content: o.pod });
    } else if (ty === 't') { put(foes, f); shardRow(x + 3, f - 2, Math.min(6, w - 5)); if (o.pod) E('pod', x + (w >> 1), f - 3, { content: o.pod }); }
    else if (ty === 'k') { // plateformes au-dessus de piques ou de lave
      dig(x, f, w, 1); rect(x, f + 1, w, 1, o.hz || SPIKE); for (let X = x + 3; X + 2 < x + w; X += 6) { rect(X, f, 3, 1, ONEWAY); wp(X + 1, f); E('shard', X + 1, f - 2); } put(foes, f - 1);
    } else if (ty === 'y') { // deux galeries superposées : la haute, plus calme, cache la récompense
      rect(x + 8, f - 9, w - 16, 2, ROCK); for (const m of [0, 1]) { rect(m ? x + w - 9 : x + 5, f - 3, 4, 1, ONEWAY); rect(m ? x + w - 5 : x + 1, f - 6, 4, 1, ONEWAY); }
      put(foes, f, x + 6, w - 12); put(o.top || [], f - 9, x + 8, w - 16); shardRow(x + 10, f - 11, w - 20); E('pod', x + (w >> 1), f - 12, { content: o.pod || 'nova' });
      D.up.push([[x + 7, f - 3], [x + 3, f - 6], [x + 8, f - 9], [x + w - 10, f - 9]]);
    } else if (ty === 'l') { const d = o.d || 3; dig(x + 1, f, w - 2, d); POOLS.push({ x0: x + 1, x1: x + w - 1, y0: f, y1: f + d }); put(foes, f + d); shardRow(x + 4, f + d - 2, w - 8); if (o.pod) E('pod', x + (w >> 1), f + d - 1, { content: o.pod }); }
    else if (ty === 's') { rect(x + 3, f - 6, 2, 2, ROCK); rect(x + 3, f - 4, 2, 4, BREAK); }
    else if (ty === 'v') { // le souffle porte jusqu'aux corniches
      const m = x + (w >> 1) - 1; LIFTS.push({ x0: m, x1: m + 3, y0: f - 13, y1: f }); rect(m - 5, f - 12, 5, 1, ONEWAY); rect(m + 3, f - 12, 5, 1, ONEWAY); shardRow(m - 4, f - 14, 3); shardRow(m + 5, f - 14, 3); E('pod', m - 3, f - 15, { content: o.pod || 'weapon' }); put(foes, f);
    }
    if (o.surf) rect(x, f, w, 1, o.surf);
    if (o.check) CHECKS.push({ tx: x + 4, ty: f - 1 });
    if (i) seams.push([x, rooms[i - 1], rooms[i], D.route.length]);
    if (ty !== 'k') wp(ty === 'l' ? x + w : x + w - 2, f);
    x += w;
  });
  wp(B.x + 2, rooms[rooms.length - 1][2]);
  let add = 0; // raccords : plateformes en zigzag dès que la marche dépasse 3 tuiles
  for (const [X, p, q, at] of seams) {
    const lo = Math.max(p[2], q[2]), hi = Math.min(p[2], q[2]), right = q[2] === lo, n = Math.ceil((lo - hi) / 3) - 1; if (lo === hi) continue;
    if (n > 0 && !'ht'.includes((right ? q : p)[0])) throw new Error(`${name} : raccord impossible en ${X}`);
    for (let i = 0, a = right ? X : X - 9; i < 9; i++) for (let y = hi - 5; y < lo; y++) if (tget(a + i, y) !== ONEWAY) dig(a + i, y, 1, 1); // sans effacer les marches déjà posées
    const pts = [];
    for (let k = 1; k <= n; k++) { const o = k % 2 ? 0 : 4, x0 = right ? X + o : X - 4 - o; rect(x0, hi + 3 * k, 4, 1, ONEWAY); pts.push([x0 + 1, hi + 3 * k]); }
    if (!right) { D.route.splice(at + add, 0, ...pts.reverse()); add += pts.length; }
    else D.back = (D.back || []).concat([[D.route[at + add - 1], pts.slice().reverse()]]);
  }
}

// voie haute : une route d'îles et de ruines au-dessus du parcours, prise et quittée librement par des souffles suspendus
// salle : [type, largeur, ennemis, options] ; largeurs minimales, étirées pour remplir la route. i : îles, r : ruine à deux étages, g : grande île, b : passerelles, t : tour, v : saut dans le vent
function skyZone(name, from, to, rooms) {
  const D = { sky: true, x: from, y: 0, w: to - from, h: 0, found: false, name, route: [], boxes: [], lifts: [] }, wp = (x, y) => D.route.push([x, y]); DEEPS.push(D);
  const top = Array.from({ length: LW }, (_, x) => { let y = 0; while (y < 44 && !tget(x, y)) y++; return y; });
  const flat = x => [0, 1, 2].every(i => top[x + i] === top[x] && isSolid(tget(x + i, top[x]))); // sol plat et sûr, large de trois tuiles
  let a = from; while (!flat(a)) a++; let b = to; while (!flat(b)) b--;
  const X0 = a + 3, N = b - X0, wide = rooms.reduce((n, q) => n + q[1], 0), extra = N - wide; if (extra < 0) throw new Error(`${name} : ${-extra} tuiles de trop`);
  let x = X0; const S = rooms.map((q, i) => { const w = q[1] + Math.floor(extra / rooms.length) + (i < extra % rooms.length ? 1 : 0), o = { x, w, f: 99 }; x += w; for (let X = o.x - 3; X < x + 3; X++) o.f = Math.min(o.f, top[X] - 8); o.f = clamp(o.f, 7, 27); return o; });
  for (let i = 1; i < S.length; i++) S[i].f = Math.min(S[i].f, S[i - 1].f + 2); for (let i = S.length - 2; i >= 0; i--) S[i].f = Math.min(S[i].f, S[i + 1].f + 2); // deux tuiles d'écart au plus entre deux salles
  const lift = (X, f) => { const y = top[X] - 3; rect(X, y, 3, 1, ONEWAY); LIFTS.push({ x0: X, x1: X + 3, y0: f - 3, y1: y }); D.lifts.push({ x: X, y, gy: top[X], f }); };
  const isle = (X, y, n, k = 2) => { rect(X, y, n, k, ROCK); if (n > 4) rect(X + 1, y + k, n - 2, 1, ROCK); };
  rooms.forEach(([ty, , foes = [], o = {}], i) => {
    const { x, w, f } = S[i], put = (list, y, X = x, n = w - 3) => list.forEach((q, j) => E(q, Math.round(X + (j + 0.6) * n / (list.length + 0.2)), y - 1 - (FLY[q] || 0)));
    if (ty === 'i') { let X = x, k = 0, y = f; const fly = foes.filter(q => FLY[q]), low = foes.filter(q => !FLY[q]); while (X < x + w - 3) { const left = x + w - 3 - X, n = left < 13 ? (left > 9 ? left - 6 : left) : 6, last = X + n >= x + w - 3; y = last || !k ? f : f - 1 - k % 2; isle(X, y, n); shardRow(X + 1, y - 2, Math.min(3, n - 2)); if (low[k - 1] && n > 4) E(low[k - 1], X + (n >> 1), y - 1); wp(X + (n >> 1), y); X += n + 3; k++; } put(fly, f); }
    else if (ty === 'g') { isle(x, f, w - 3, 3); put(foes, f, x + 2, w - 5); shardRow(x + 4, f - 2, 4); if (o.pod) E('pod', x + (w >> 1) - 1, f - 4, { content: o.pod }); wp(x + 2, f); wp(x + w - 5, f); }
    else if (ty === 'b') { for (let X = x; X + 2 < x + w - 1; X += 6) { rect(X, f, 3, 1, ONEWAY); E('shard', X + 1, f - 2); wp(X + 1, f); } put(foes, f); }
    else if (ty === 'r') { // on traverse la ruine, ou on passe par son toit
      isle(x, f, w - 3); rect(x + 5, f - 7, w - 13, 2, ROCK); bgrect(x + 5, f - 5, w - 13, 5); rect(x + 2, f - 4, 3, 1, ONEWAY); rect(x + w - 8, f - 4, 3, 1, ONEWAY);
      put(foes, f, x + 5, w - 13); put(o.top || [], f - 7, x + 5, w - 13); shardRow(x + 7, f - 9, w - 17); E('pod', x + (w >> 1) - 1, f - 3, { content: o.pod || 'weapon' }); wp(x + 2, f); wp(x + w - 5, f);
    } else if (ty === 't') { // tour : la récompense est au sommet
      isle(x, f, w - 3, 3); const m = x + ((w - 3) >> 1), k = f > 14 ? 3 : f > 11 ? 2 : 1; bgrect(m - 2, f - 3 * k, 5, 3 * k); for (let j = 1; j <= k; j++) rect(m - 2 + (j === k ? -1 : j % 2 ? 0 : 2), f - 3 * j, j === k ? 7 : 3, 1, ONEWAY); E('pod', m, f - 3 * k - 2, { content: o.pod || 'life' }); shardRow(m - 2, f - 3 * k - 1, 5); put(foes, f, x + 1, w - 5); wp(x + 2, f); wp(x + w - 5, f);
    } else if (ty === 'v') { // une nappe d'air porte d'une île à l'autre
      isle(x, f, 4); const X = x + 7; rect(X, f + 3, 3, 1, ONEWAY); LIFTS.push({ x0: X, x1: X + 3, y0: f - 5, y1: f + 3 }); shardRow(X + 1, f - 4, 3, 0, 2); isle(x + 13, f, w - 16); wp(x + 2, f); wp(x + 14, f); put(foes, f, x + 13, w - 16);
    }
    D.boxes.push([x, f - 8, w, 9]);
    if (o.check) CHECKS.push({ tx: x + 1, ty: f - 1 });
  });
  lift(a, S[0].f); lift(b, S[S.length - 1].f);
  const mid = S.slice(0, -1).map((o, i) => [o.x + o.w - 3, Math.min(o.f, S[i + 1].f)]).filter(([X]) => flat(X)).sort((p, q) => Math.abs(p[0] - (a + b) / 2) - Math.abs(q[0] - (a + b) / 2))[0]; if (mid) lift(...mid); // un accès de plus, en chemin
}

// Secteur 1 : construit à la main
function buildEmbers() {
  const shards = shardRow;
  // 1. Zone d'atterrissage
  rect(0, 38, 46, 6, ROCK);
  rect(14, 35, 6, 3, ROCK); rect(16, 33, 3, 2, ROCK);
  rect(24, 32, 5, 1, ONEWAY); rect(32, 28, 5, 1, ONEWAY);
  rect(46, 40, 5, 4, ROCK); rect(46, 39, 5, 1, SPIKE);
  rect(51, 38, 9, 6, ROCK);
  // secret haut-gauche
  rect(9, 29, 4, 1, ONEWAY); rect(2, 25, 5, 1, ONEWAY);
  SECRETS.push({ x: 1, y: 19, w: 8, h: 7, found: false });
  shards(3, 24, 3); E('pod', 5, 21, { content: 'nova' });
  shards(6, 36, 5); shards(25, 30, 3); shards(33, 26, 3);
  E('pod', 34, 24, { content: 'weapon' });
  E('crawler', 23, 37); E('crawler', 39, 37); E('drone', 45, 29); E('crawler', 55, 37);
  CHECKS.push({ tx: 57, ty: 37 });

  // 2. Ascension
  rect(60, 38, 40, 6, ROCK);
  rect(96, 14, 32, 3, ROCK); rect(96, 17, 8, 21, ROCK);
  rect(67, 35, 5, 1, ONEWAY); rect(74, 32, 5, 1, ONEWAY); rect(67, 29, 5, 1, ONEWAY);
  rect(74, 26, 5, 1, ONEWAY); rect(81, 23, 5, 1, ONEWAY); rect(88, 20, 5, 1, ONEWAY); rect(93, 17, 3, 1, ONEWAY);
  // alcôve secrète (mur friable à droite)
  rect(59, 17, 7, 1, ROCK); rect(59, 22, 7, 1, ROCK); rect(59, 18, 1, 4, ROCK); rect(65, 18, 1, 4, BREAK);
  rect(66, 22, 6, 1, ONEWAY); bgrect(60, 18, 5, 4);
  SECRETS.push({ x: 60, y: 18, w: 5, h: 4, found: false });
  E('pod', 62, 20, { content: 'life' }); shards(60, 21, 2, 3);
  shards(68, 34, 3); shards(75, 31, 3); shards(68, 28, 3); shards(75, 25, 3); shards(82, 22, 3); shards(89, 19, 3);
  E('crawler', 72, 37); E('crawler', 86, 37); E('drone', 82, 28); E('drone', 70, 17); E('turret', 91, 19);
  E('pod', 80, 35, { content: 'health' });
  CHECKS.push({ tx: 99, ty: 13 });

  // 3. Crête et caverne
  rect(132, 14, 36, 3, ROCK);
  rect(100, 38, 70, 6, ROCK);
  bgrect(104, 17, 64, 21);
  rect(108, 35, 4, 1, ONEWAY); rect(114, 32, 4, 1, ONEWAY); rect(119, 29, 4, 1, ONEWAY); // balcon gauche
  rect(131, 35, 4, 1, ONEWAY); rect(126, 32, 4, 1, ONEWAY); rect(131, 29, 4, 1, ONEWAY); rect(134, 26, 6, 1, ONEWAY); // sortie
  rect(140, 26, 20, 11, ROCK); // bloc avec tunnel gyro en bas
  SECRETS.push({ x: 140, y: 37, w: 20, h: 1, found: false });
  shards(141, 37, 9, 2); E('pod', 157, 37, { content: 'weapon' });
  shards(109, 34, 3); shards(115, 31, 3); shards(120, 28, 3);
  shards(127, 11, 6, 1); // au-dessus du trou de la crête
  E('crawler', 112, 37); E('hopper', 130, 37); E('drone', 120, 24); E('crawler', 150, 25); E('turret', 155, 25);
  E('hopper', 164, 37); E('pod', 121, 25, { content: 'nova' });
  E('turret', 122, 13); E('turret', 150, 13); E('drone', 115, 9); E('drone', 140, 9); E('drone', 158, 8);
  E('crawler', 140, 13); E('pod', 110, 10, { content: 'weapon' });
  rect(170, 20, 4, 1, ONEWAY); rect(175, 26, 4, 1, ONEWAY);

  // 4. Champ d'aiguilles
  rect(168, 38, 62, 6, ROCK);
  rect(178, 32, 3, 6, ROCK); rect(173, 34, 3, 1, ONEWAY); rect(196, 30, 3, 8, ROCK);
  rect(188, 32, 5, 1, ONEWAY); rect(201, 27, 5, 1, ONEWAY); rect(190, 26, 4, 1, ONEWAY);
  rect(204, 37, 4, 1, SPIKE); rect(183, 35, 3, 1, ONEWAY);
  shards(189, 31, 4); shards(191, 25, 3); shards(202, 26, 4); shards(204, 34, 4);
  E('hopper', 185, 37); E('crawler', 192, 37); E('hopper', 210, 37); E('drone', 188, 22); E('drone', 205, 22); E('turret', 197, 29);
  E('pod', 182, 30, { content: 'health' }); E('pod', 214, 32, { content: 'weapon' });
  CHECKS.push({ tx: 179, ty: 31 });
  CHECKS.push({ tx: 222, ty: 37 });
  E('pod', 225, 34, { content: 'health' });

  // chemin de référence pour les tests automatisés (tuile x, rangée du sol)
  ROUTE.push([17, 33], [44, 38], [52, 38], [68, 35], [75, 32], [68, 29], [75, 26], [82, 23], [89, 20], [94, 17], [98, 14], [127, 14], [128, 32], [132, 29], [137, 26], [150, 26], [165, 38], [174, 34], [179, 32], [184, 35], [189, 32], [197, 30], [203, 27], [212, 38]);

  WELLS.push({ x: 60, gy: 38 }, { x: 209, gy: 38 });
  // 5. Fonderie engloutie : mini-boss, puis chemins secondaires jusqu'à l'arène
  E('kami', 82, 14); E('shield', 160, 37); E('sniper', 142, 25); E('kami', 199, 20);
  kit(226)
    .mini('ram')
    .flat(10, [['pod', 7, -3, { content: 'weapon' }]], { check: 3 }).well()
    .up().tiers(24, [['shield', 14], ['sniper', 20, -4], ['kami', 11, -11]])
    .pit(5)
    .up().flat(8, [['shield', 5]], { sh: 3 })
    .cave(26, [['crawler', 11], ['hopper', 16]], 'health', [['kami', 10, -6], ['drone', 18, -5]])
    .climb(3, [['kami', 5, -11]])
    .flat(12, [['sniper', 9], ['crawler', 5]], { sh: 4, check: 1 })
    .loft(13, 'life')
    .field(9, 'weapon')
    .down().flat(8, [['shield', 4]])
    .bridge(3)
    .down(6).flat(10, [['hopper', 5], ['kami', 8, -7]]).well()
    .down(6).flat(12, [['pod', 6, -3, { content: 'nova' }], ['pod', 9, -3, { content: 'health' }]], { check: 3 })
    .end();
}

// Secteurs 2 à 4 : assemblés à partir d'un kit de sections jouables
// (marches de 3 tuiles, fosses de 5 au plus, plateformes en zigzag : tout se franchit d'un saut)
const NEWE = ['shield', 'sniper', 'kami'];
function kit(x0 = 0) {
  let cx = x0, gy = 38, surf = ROCK; const late = []; // ennemis ajoutés après coup : placés en dernier pour garder les numéros des parties enregistrées
  const wp = (x, y) => ROUTE.push([x, y]);
  const put = list => { for (const [type, dx, dy = 0, extra] of list) NEWE.includes(type) ? late.push([type, cx + dx, gy - 1 + dy, extra]) : E(type, cx + dx, gy - 1 + dy, extra); };
  const K = {
    get gy() { return gy; },
    surf(t) { surf = t; return K; },
    up(k = 3) { gy -= k; return K; },
    down(k = 3) { gy = Math.min(38, gy + k); return K; },
    flat(n, list = [], o = {}) {
      rect(cx, gy, n, LH - gy, ROCK); if (surf !== ROCK) rect(cx, gy, n, 1, surf);
      if (o.roof) { const ry = gy - o.roof; rect(cx + 1, ry - 2, n - 2, 2, ROCK); bgrect(cx + 1, ry, n - 2, o.roof); for (const ix of o.icicles || []) E('icicle', cx + ix, ry); }
      if (o.sh) shardRow(cx + (o.shx ?? 2), gy - 2, o.sh);
      if (o.check !== undefined) CHECKS.push({ tx: cx + o.check, ty: gy - 1 });
      put(list); wp(cx + n - 2, gy); cx += n; return K;
    },
    pit(n, hz = SPIKE) { rect(cx, gy + 2, n, LH - gy - 2, ROCK); rect(cx, gy + 1, n, 1, hz); shardRow(cx + 1, gy - 4, n - 2); cx += n; return K; },
    bridge(k, hz = SPIKE) {
      const n = 6 * k + 3;
      rect(cx, gy + 2, n, LH - gy - 2, ROCK); rect(cx, gy + 1, n, 1, hz);
      for (let i = 0; i < k; i++) { const x = cx + 3 + i * 6; rect(x, gy, 3, 1, ONEWAY); wp(x + 1, gy); E('shard', x + 1, gy - 2); }
      cx += n; return K;
    },
    climb(levels, list = []) {
      rect(cx, gy, 10, LH - gy, ROCK); put(list);
      for (let i = 1; i <= levels; i++) { const y = gy - 3 * i, x = cx + ((levels - i) % 2 ? 1 : 6); rect(x, y, 4, 1, ONEWAY); wp(x + 2, y); E('shard', x + 1, y - 1); }
      cx += 10; gy -= 3 * levels; return K;
    },
    pool(n, d, list = [], content) { // bassin inondé de d tuiles de fond ; on en sort en bondissant à la surface
      rect(cx, gy, n, LH - gy, ROCK); rect(cx + 1, gy, n - 2, d, EMPTY); bgrect(cx + 1, gy, n - 2, d); POOLS.push({ x0: cx + 1, x1: cx + n - 1, y0: gy, y1: gy + d });
      gy += d; put(list); shardRow(cx + 4, gy - 2, n - 8); if (content) E('pod', cx + (n >> 1), gy - 1, { content }); gy -= d; wp(cx + n, gy); cx += n; return K;
    },
    siphon(n, content) { // un mur descend dans le bassin : il faut passer dessous à la nage
      const m = cx + (n >> 1); K.pool(n, 9, [['jelly', 5, -3], ['jelly', n - 6, -4]], content); rect(m - 3, gy - 10, 6, 15, ROCK); ROUTE.splice(-1, 0, [m, gy + 9]); return K;
    },
    vault(n, content) { // salle secrète : murs friables, ou on passe par le toit
      rect(cx, gy, n, LH - gy, ROCK); rect(cx, gy - 3, n, 1, ROCK);
      rect(cx, gy - 2, 1, 2, BREAK); rect(cx + n - 1, gy - 2, 1, 2, BREAK); bgrect(cx + 1, gy - 2, n - 2, 2);
      SECRETS.push({ x: cx + 1, y: gy - 2, w: n - 2, h: 2, found: false });
      E('pod', cx + (n >> 1), gy - 1, { content }); E('shard', cx + 1, gy - 1); E('shard', cx + n - 2, gy - 1);
      wp(cx + (n >> 1), gy - 3); cx += n; return K;
    },
    well() { rect(cx, gy, 10, LH - gy, ROCK); WELLS.push({ x: cx, gy }); wp(cx + 8, gy); cx += 10; return K; }, // puits vers les galeries profondes : trappe pour descendre, souffle pour remonter
    wall() { // porte friable à détruire au tir (impossible à sauter)
      rect(cx, gy, 4, LH - gy, ROCK); rect(cx, gy - 9, 4, 5, ROCK); rect(cx + 1, gy - 4, 2, 4, BREAK);
      cx += 4; return K;
    },
    mini(kind) { // salle fermée : la porte de sortie s'ouvre quand le mini-boss est détruit
      rect(cx, gy, 26, LH - gy, METAL); rect(cx, gy - 18, 26, 8, METAL); rect(cx, gy - 10, 2, 5, METAL); rect(cx + 24, gy - 10, 2, 10, METAL);
      bgrect(cx, gy - 10, 26, 10); rect(cx + 5, gy - 4, 4, 1, ONEWAY); rect(cx + 17, gy - 4, 4, 1, ONEWAY);
      ROOM = { x0: cx + 2, x1: cx + 24, gy, kind, st: 'wait' }; late.push(['mini', cx + 17, gy - 1, { kind }]);
      wp(cx + 10, gy); wp(cx + 27, gy); cx += 26; return K;
    },
    tiers(n, list = []) { // passerelles superposées : au sol, à 4 tuiles et à 8 tuiles
      rect(cx, gy, n, LH - gy, ROCK); put(list);
      for (let x = cx + 3; x + 5 < cx + n; x += 7) { rect(x, gy - 4, 5, 1, ONEWAY); E('shard', x + 1, gy - 5); E('shard', x + 3, gy - 5); }
      for (let x = cx + 7; x + 4 < cx + n; x += 7) { rect(x, gy - 8, 4, 1, ONEWAY); shardRow(x + 1, gy - 10, 2); }
      wp(cx + n - 2, gy); cx += n; return K;
    },
    cave(n, list, content, top = []) { // galerie sous le chemin, ouverte aux deux bouts par une trappe
      if (gy > 35) throw new Error('pas assez de profondeur pour une galerie');
      rect(cx, gy, n, LH - gy, ROCK); put(top); rect(cx + 3, gy + 2, n - 6, 5, EMPTY); bgrect(cx + 3, gy, n - 6, 7);
      for (const x of [cx + 3, cx + n - 6]) { rect(x, gy, 3, 2, EMPTY); rect(x, gy, 3, 1, ONEWAY); }
      rect(cx + 4, gy + 4, 4, 1, ONEWAY); rect(cx + n - 8, gy + 4, 4, 1, ONEWAY);
      gy += 7; put(list); shardRow(cx + 10, gy - 2, n - 20); E('pod', cx + (n >> 1), gy - 3, { content }); gy -= 7;
      SECRETS.push({ x: cx + 8, y: gy + 2, w: n - 16, h: 5, found: false });
      for (const x of [cx + 3, cx + n - 6]) HATCHES.push({ x, y: gy, q: SECRETS[SECRETS.length - 1] });
      wp(cx + n - 2, gy); cx += n; return K;
    },
    loft(n, content) { // corniche à 7 tuiles : il faut le double saut
      rect(cx, gy, n, LH - gy, ROCK); rect(cx + 3, gy - 7, n - 6, 1, ONEWAY); shardRow(cx + 4, gy - 9, n - 8);
      E('pod', cx + (n >> 1), gy - 10, { content }); SECRETS.push({ x: cx + 3, y: gy - 10, w: n - 6, h: 3, found: false, need: 'jump' });
      wp(cx + n - 2, gy); cx += n; return K;
    },
    field(n, content) { // abri derrière un champ de force : seul le dash le traverse
      rect(cx, gy, n, LH - gy, ROCK); rect(cx, gy - 3, n, 1, ROCK); bgrect(cx, gy - 2, n, 2); for (const x of [cx, cx + n - 1]) rect(x, gy - 2, 1, 2, GATE);
      SECRETS.push({ x: cx + 2, y: gy - 2, w: n - 4, h: 2, found: false, need: 'dash' }); shardRow(cx + 2, gy - 1, n - 4); E('pod', cx + (n >> 1), gy - 1, { content });
      wp(cx + (n >> 1), gy - 3); cx += n; return K;
    },
    gust(h) { // courant d'air qui hisse h tuiles plus haut
      rect(cx, gy, 10, LH - gy, ROCK); LIFTS.push({ x0: cx + 6, x1: cx + 10, y0: gy - h - 2, y1: gy }); for (let i = 3; i < h; i += 2) E('shard', cx + 7, gy - i);
      cx += 10; gy -= h; return K;
    },
    exit() { // après le gardien : le portail vers le secteur suivant
      rect(cx, gy, 60, LH - gy, ROCK); ARENA = cx + 8; EXIT = { x: cx + 15, gy }; wp(cx + 13, gy); wp(cx + 16, gy); for (const q of late) E(...q);
    },
    end() {
      if (gy !== 38) throw new Error('le sol doit revenir en rangée 38 avant l\'arène');
      rect(cx, 38, 4, 6, ROCK); arena(cx + 4); wp(cx + 8, 38); for (const q of late) E(...q);
    },
  };
  return K;
}
function buildFrost() {
  kit()
    .flat(16, [['crawler', 10]], { sh: 4, shx: 5 })
    .surf(ICE).flat(10, [['crawler', 5]]).surf(ROCK)
    .pit(4)
    .flat(8, [['hopper', 4], ['pod', 6, -3, { content: 'weapon' }]], { sh: 3 }).well()
    .up().flat(9, [['turret', 6]])
    .up().flat(12, [['drone', 6, -5]], { sh: 4, check: 2 })
    .flat(16, [['crawler', 8]], { roof: 7, icicles: [3, 7, 11, 14] })
    .down().surf(ICE).flat(12, [['crawler', 6], ['crawler', 9]]).surf(ROCK)
    .pit(5)
    .flat(6)
    .climb(4, [['drone', 5, -10]])
    .flat(14, [['turret', 5], ['drone', 9, -4]], { sh: 5, check: 1 })
    .vault(8, 'life')
    .flat(6)
    .down(6).flat(10, [['hopper', 5]])
    .bridge(3)
    .flat(10, [['crawler', 4], ['drone', 7, -5], ['pod', 8, -3, { content: 'nova' }]], { check: 2 })
    .down().surf(ICE).flat(14, [['hopper', 6], ['crawler', 10]], { roof: 7, icicles: [4, 9, 12] }).surf(ROCK)
    .pit(4)
    .flat(8, [['turret', 4], ['pod', 6, -3, { content: 'weapon' }]])
    .down().flat(8, [['drone', 4, -5]]).well()
    .down().flat(10, [['pod', 5, -2, { content: 'health' }]], { check: 2 })
    .mini('wraith')
    .flat(10, [['pod', 7, -3, { content: 'weapon' }]], { check: 3 }).well()
    .up().surf(ICE).flat(12, [['shield', 8]], { sh: 4 }).surf(ROCK)
    .pit(5)
    .up().cave(28, [['crawler', 11], ['hopper', 18]], 'nova', [['sniper', 22], ['kami', 12, -7]])
    .flat(8, [['shield', 5]])
    .climb(3, [['kami', 5, -11]])
    .flat(16, [['sniper', 12], ['drone', 8, -5]], { roof: 7, icicles: [4, 8, 13], check: 1 })
    .field(9, 'life')
    .down().surf(ICE).flat(10, [['shield', 6]]).surf(ROCK)
    .loft(13, 'weapon')
    .down(5).tiers(24, [['sniper', 19, -4], ['shield', 12], ['kami', 13, -11]])
    .pit(5).flat(3).well()
    .down(7).flat(12, [['pod', 6, -3, { content: 'health' }], ['pod', 9, -3, { content: 'nova' }]], { check: 3 })
    .end();
}
function buildForge() {
  kit()
    .flat(14, [['crawler', 9]], { sh: 4, shx: 4 })
    .pit(4, LAVA)
    .flat(8, [['bomber', 4, -7]]).well()
    .pit(5, LAVA)
    .up().flat(10, [['turret', 7], ['pod', 3, -3, { content: 'weapon' }]], { sh: 3 })
    .up().flat(8, [['hopper', 4]], { check: 1 })
    .bridge(3, LAVA)
    .flat(10, [['bomber', 5, -8], ['crawler', 7]])
    .wall()
    .flat(6)
    .climb(3, [['drone', 5, -8]])
    .flat(12, [['turret', 4], ['turret', 9]], { sh: 4, check: 1 })
    .vault(8, 'weapon')
    .flat(8, [['hopper', 4]])
    .down().flat(8, [['drone', 4, -5]])
    .pit(4, LAVA)
    .flat(10, [['bomber', 5, -7], ['crawler', 6]])
    .down(6).flat(12, [['pod', 6, -2, { content: 'health' }], ['hopper', 9]], { check: 3 })
    .bridge(4, LAVA)
    .flat(8, [['turret', 5], ['pod', 2, -3, { content: 'nova' }]])
    .down().flat(8, [['hopper', 4]]).well()
    .pit(5, LAVA)
    .down().flat(12, [['bomber', 6, -8]], { check: 3 })
    .mini('hammer')
    .flat(10, [['pod', 7, -3, { content: 'weapon' }]], { check: 3 }).well()
    .up().flat(8, [['shield', 5]])
    .bridge(3, LAVA)
    .tiers(24, [['shield', 13], ['sniper', 20, -4], ['bomber', 10, -12]])
    .wall()
    .flat(5)
    .up().cave(28, [['hopper', 12], ['crawler', 18]], 'life', [['kami', 9, -7], ['kami', 19, -7]])
    .pit(5, LAVA)
    .climb(4, [['kami', 5, -14]])
    .flat(12, [['sniper', 9], ['shield', 5]], { sh: 4, check: 1 })
    .field(9, 'weapon')
    .loft(13, 'nova')
    .down(6).flat(10, [['bomber', 5, -8], ['shield', 7]])
    .bridge(3, LAVA)
    .down(6).flat(8, [['sniper', 6]]).well()
    .pit(4, LAVA)
    .down(6).flat(12, [['pod', 5, -3, { content: 'health' }], ['pod', 9, -3, { content: 'nova' }]], { check: 3 })
    .end();
}
function buildNexus() {
  kit()
    .flat(14, [['crawler', 9], ['pod', 12, -3, { content: 'weapon' }]], { sh: 4 })
    .pit(4)
    .flat(8, [['hopper', 4]]).well()
    .wall()
    .flat(8, [['turret', 5]], { check: 2 })
    .up().surf(ICE).flat(10, [['crawler', 5]]).surf(ROCK)
    .pit(5, LAVA)
    .flat(8, [['bomber', 4, -7]])
    .climb(4, [['drone', 5, -10]])
    .flat(10, [['turret', 6], ['drone', 4, -4]], { check: 1, sh: 3 })
    .bridge(3)
    .flat(8, [['hopper', 4]])
    .vault(8, 'life')
    .flat(6)
    .down().flat(14, [['crawler', 5]], { roof: 7, icicles: [3, 7, 11] })
    .pit(4, LAVA)
    .surf(ICE).flat(10, [['hopper', 5]], { check: 1 }).surf(ROCK)
    .wall()
    .flat(8, [['bomber', 4, -7], ['pod', 6, -3, { content: 'nova' }]])
    .down(6).flat(10, [['pod', 5, -2, { content: 'health' }]], { check: 2 })
    .bridge(4, LAVA)
    .flat(8, [['turret', 5], ['drone', 3, -5]])
    .down().flat(8, [['bomber', 4, -7]]).well()
    .pit(5)
    .down().flat(12, [['bomber', 6, -8], ['pod', 9, -2, { content: 'health' }]], { check: 3 })
    .mini('stalker')
    .flat(10, [['pod', 7, -3, { content: 'weapon' }]], { check: 3 }).well()
    .up().tiers(24, [['shield', 13], ['sniper', 20, -4], ['kami', 10, -11]])
    .pit(5, LAVA)
    .up().cave(28, [['shield', 13], ['hopper', 19]], 'nova', [['sniper', 21], ['bomber', 11, -8]])
    .wall()
    .flat(8, [['shield', 5]])
    .climb(4, [['kami', 4, -8], ['kami', 6, -14]])
    .flat(12, [['sniper', 9], ['turret', 5]], { sh: 4, check: 1 })
    .field(9, 'life')
    .down().surf(ICE).flat(12, [['shield', 5], ['sniper', 10]]).surf(ROCK)
    .bridge(3, LAVA)
    .loft(13, 'weapon')
    .down(6).flat(8, [['kami', 4, -7], ['shield', 5]]).well()
    .pit(5)
    .down(6).tiers(17, [['sniper', 13, -4], ['bomber', 8, -12]])
    .down(3).flat(12, [['pod', 5, -3, { content: 'health' }], ['pod', 9, -3, { content: 'nova' }]], { check: 3 })
    .end();
}

// Seconds niveaux (1-2 à 5-2) : la route entre deux secteurs, gardée par un mini-boss
const POD = (x, content) => ['pod', x, -3, { content }];
function buildWoods() {
  kit()
    .flat(14, [['crawler', 10]], { sh: 4, shx: 5 })
    .up().flat(9, [['kami', 6, -7]])
    .pool(20, 4, [['jelly', 12, -2]], 'health')
    .flat(10, [['hopper', 6], POD(3, 'weapon')], { check: 1 }).well()
    .gust(9)
    .flat(12, [['sniper', 9], ['drone', 5, -5]], { sh: 4 })
    .pit(5)
    .flat(9, [['shield', 6]])
    .tiers(20, [['crawler', 10], ['bomber', 12, -11]])
    .vault(8, 'life')
    .flat(6)
    .down(6).bridge(4)
    .flat(8, [['hopper', 5]], { check: 2 })
    .cave(28, [['crawler', 11], ['shield', 18]], 'nova', [['kami', 12, -7], ['sniper', 22]])
    .climb(3, [['drone', 5, -8]])
    .flat(10, [['turret', 7]], { sh: 4 })
    .loft(13, 'weapon')
    .down(8).flat(9, [['shield', 6]])
    .pit(5)
    .down(4).flat(8, [['hopper', 5]]).well()
    .down(38).flat(12, [POD(5, 'health'), POD(9, 'nova')], { check: 3 })
    .mini('mantis').exit();
}
function buildPass() {
  kit()
    .flat(14, [['crawler', 9]], { sh: 4, shx: 4 })
    .surf(ICE).flat(10, [['shield', 7]]).surf(ROCK)
    .pit(5)
    .up().flat(10, [['turret', 7], POD(4, 'weapon')], { check: 1 }).well()
    .climb(4, [['kami', 5, -10]])
    .surf(ICE).flat(16, [['crawler', 7], ['sniper', 13]], { roof: 7, icicles: [4, 8, 11] }).surf(ROCK)
    .bridge(3)
    .flat(8, [['shield', 5]])
    .vault(8, 'nova')
    .flat(6)
    .down(6).tiers(24, [['hopper', 12], ['sniper', 19, -4], ['bomber', 10, -11]])
    .pit(4)
    .flat(8, [['hopper', 4]], { check: 2 })
    .cave(27, [['crawler', 11], ['shield', 18]], 'life', [['kami', 12, -7]])
    .gust(8)
    .surf(ICE).flat(15, [['shield', 8], ['crawler', 12]], { roof: 7, icicles: [3, 7, 11] }).surf(ROCK)
    .field(9, 'weapon')
    .flat(6, [['drone', 3, -6]])
    .down(9).bridge(4)
    .flat(8, [['bomber', 4, -8], ['hopper', 5]]).well()
    .down(38).flat(12, [POD(5, 'health'), POD(9, 'weapon')], { check: 3 })
    .mini('yeti').exit();
}
function buildSulfur() {
  kit()
    .flat(13, [['crawler', 9]], { sh: 4, shx: 4 })
    .pit(5, LAVA)
    .flat(8, [['bomber', 4, -7]])
    .up().bridge(3, LAVA)
    .flat(10, [['turret', 7], POD(4, 'weapon')], { check: 1 }).well()
    .wall()
    .flat(6)
    .climb(3, [['kami', 5, -8]])
    .flat(12, [['shield', 6], ['turret', 9]], { sh: 4 })
    .pit(5, LAVA)
    .flat(8, [['sniper', 5]])
    .vault(8, 'weapon')
    .flat(6)
    .down(5).bridge(5, LAVA)
    .flat(8, [['hopper', 5]], { check: 2 })
    .cave(28, [['hopper', 12], ['shield', 18]], 'nova', [['bomber', 11, -8], ['sniper', 22]])
    .wall()
    .flat(6)
    .gust(10)
    .tiers(24, [['shield', 13], ['sniper', 19, -4], ['kami', 11, -11]])
    .loft(13, 'life')
    .down(7).pit(5, LAVA)
    .flat(8, [['bomber', 4, -8], ['crawler', 5]])
    .down(5).bridge(3, LAVA)
    .flat(8, [['hopper', 5]]).well()
    .down(38).flat(12, [POD(5, 'health'), POD(9, 'nova')], { check: 3 })
    .mini('drill').exit();
}
function buildGarden() {
  kit()
    .flat(13, [['hopper', 9]], { sh: 4, shx: 4 })
    .pit(5)
    .flat(8, [['shield', 5]])
    .up().flat(10, [['sniper', 7], POD(4, 'weapon')], { check: 1 }).well()
    .gust(10)
    .bridge(3)
    .flat(10, [['turret', 6], ['drone', 4, -5]], { sh: 3 })
    .wall()
    .flat(8, [['shield', 5]])
    .field(9, 'nova')
    .flat(6)
    .down(6).tiers(24, [['shield', 12], ['sniper', 19, -4], ['kami', 10, -11]])
    .pit(5, LAVA)
    .flat(8, [['bomber', 4, -8]], { check: 2 })
    .cave(28, [['shield', 12], ['hopper', 19]], 'life', [['sniper', 21], ['kami', 11, -7]])
    .gust(8)
    .surf(ICE).flat(12, [['crawler', 5], ['shield', 9]]).surf(ROCK)
    .vault(8, 'weapon')
    .flat(6)
    .climb(1).bridge(4)
    .flat(10, [['sniper', 7], ['kami', 5, -7]])
    .down(9).wall()
    .flat(8, [['hopper', 5]])
    .pit(5, LAVA)
    .down(5).flat(8, [['shield', 5]]).well()
    .down(38).flat(12, [POD(5, 'health'), POD(9, 'nova')], { check: 3 })
    .mini('prism').exit();
}
function buildTower() {
  kit()
    .flat(13, [['shield', 9]], { sh: 4, shx: 4 })
    .up().flat(9, [['turret', 6], POD(3, 'weapon')], { check: 1 }).well()
    .gust(10)
    .bridge(3)
    .flat(9, [['sniper', 6], ['drone', 4, -5]])
    .pit(5)
    .flat(8, [['kami', 5, -7], ['crawler', 5]])
    .down(8).flat(10, [['shield', 6]], { check: 2 })
    .gust(12)
    .bridge(5)
    .flat(10, [['bomber', 5, -7], ['shield', 7]], { sh: 4 })
    .vault(8, 'life')
    .flat(6)
    .down(10).tiers(24, [['sniper', 19, -4], ['shield', 12], ['kami', 11, -11]])
    .cave(28, [['shield', 12], ['hopper', 19]], 'nova', [['bomber', 11, -8], ['sniper', 21]])
    .flat(8, [['turret', 5]], { check: 2 })
    .pit(5)
    .flat(6)
    .gust(11)
    .field(9, 'weapon')
    .bridge(4)
    .loft(13, 'weapon')
    .flat(8, [['shield', 5], ['kami', 4, -7]])
    .down(9).pit(5)
    .down(5).flat(8, [['sniper', 6]]).well()
    .down(38).flat(12, [POD(5, 'health'), POD(9, 'nova')], { check: 3 })
    .mini('hawk').exit();
}

// ---------------------------------------------------------------- thèmes et secteurs
function buildTide() {
  kit()
    .flat(16, [['crawler', 10], ['pod', 7, -3, { content: 'weapon' }]], { sh: 4, shx: 5 })
    .up().pool(20, 5, [['jelly', 13, -1]])
    .flat(8, [['hopper', 5]], { sh: 3, check: 2 }).well()
    .up().tiers(20, [['shield', 13], ['sniper', 16, -4]])
    .siphon(24, 'nova')
    .flat(9, [['turret', 6]], { check: 2 })
    .climb(3, [['kami', 5, -11]])
    .flat(12, [['shield', 8], ['drone', 5, -5]], { roof: 7, icicles: [] })
    .loft(13, 'weapon')
    .down(4).pool(26, 7, [['jelly', 9, -2], ['jelly', 18, -3]], 'health')
    .flat(8, [['sniper', 5]], { check: 1 })
    .vault(8, 'life')
    .flat(6)
    .down(3).flat(10, [['bomber', 5, -8], ['hopper', 7]]).well()
    .down(38).flat(12, [['pod', 5, -3, { content: 'health' }], ['pod', 9, -3, { content: 'weapon' }]], { check: 2 })
    .mini('crab')
    .flat(9, [['pod', 6, -3, { content: 'nova' }]], { check: 3 }).well()
    .up().flat(9, [['shield', 6]], { sh: 3 })
    .up().siphon(26, 'health')
    .flat(9, [['kami', 5, -8], ['crawler', 6]], { check: 2 })
    .field(9, 'life')
    .climb(3, [['drone', 5, -9]])
    .flat(12, [['sniper', 9], ['turret', 5]], { sh: 4 })
    .down(5).pool(30, 6, [['jelly', 8, -2], ['jelly', 15, -1], ['jelly', 23, -2]], 'weapon')
    .flat(8, [['shield', 5]], { check: 1 }).well()
    .down(3).cave(28, [['shield', 13], ['hopper', 19]], 'nova', [['sniper', 21], ['bomber', 11, -8]])
    .down(38).flat(12, [['pod', 5, -3, { content: 'health' }], ['pod', 9, -3, { content: 'nova' }]], { check: 3 })
    .end();
}

function shipKit() { // niveaux en vaisseau : décor dans les rangées 26 à 38, la caméra avance seule
  let x = 0; const v = (q, i) => Math.round(typeof q === 'function' ? q(i) : q);
  const wall = (X, y0, y1, w = 2, m = METAL) => rect(X, y0, w, y1 - y0 + 1, m);
  const seg = (n, top, bot, list = [], o = {}) => { // top et bot : épaisseur du plafond et du sol, en rangées
    for (let i = 0; i < n; i++) { const a = v(top, i), b = v(bot, i); if (a > 0) rect(x + i, 18, 1, 8 + a, ROCK); if (b > 0) rect(x + i, 39 - b, 1, LH, ROCK); }
    for (const [X, y0, y1, w, m] of o.walls || []) wall(x + X, y0, y1, w, m);
    for (const [type, dx, y, extra] of list) E(type, x + dx, y, extra);
    inDeep = !!o.bonus; for (const [dx, y, k, dy] of o.sh || []) shardRow(x + dx, y, k, 1, dy || 0); inDeep = false; // bonus : on ne peut pas prendre les deux voies, la médaille ne compte pas ces éclats
    if (o.tunnel) { const [X, y, w] = o.tunnel; rect(x + X, y, w, 2, EMPTY); rect(x + X, y, 1, 2, BREAK); rect(x + X + w - 1, y, 1, 2, BREAK); shardRow(x + X + 2, y + 1, w - 5); SECRETS.push({ x: x + X + 2, y, w: w - 4, h: 2, found: false }); }
    if (o.check !== undefined) CHECKS.push({ tx: x + o.check, ty: 32 });
    x += n;
  };
  const squad = (dx, y, k, o = {}) => Array.from({ length: k }, (_, i) => ['wing', dx + i * 2, y, { ph: -i * 0.55, am: o.am ?? 26, gun: i === (o.gun ?? -1) }]);
  const w = (a, b, p) => i => a + b * Math.sin(i / p);
  return { seg, squad, w, end: () => { ARENA = x; } };
}
function buildVoid() {
  const { seg, squad, w, end } = shipKit();
  // 1. sortie de l'atmosphère : espace ouvert
  seg(44, 0, 0, [...squad(26, 30, 4), ...squad(38, 35, 4)], { sh: [[18, 32, 5]] });
  seg(26, 0, w(1.5, 1, 4), [['pod', 6, 32, { content: 'weapon' }], ['turret', 14, 36], ...squad(16, 29, 4, { gun: 1 })], { sh: [[8, 30, 5]] });
  // 2. champ d'astéroïdes et de mines
  seg(48, w(1.5, 1.2, 5), w(2, 1.4, 6), [['smine', 8, 31], ['smine', 15, 34], ['smine', 21, 29], ['kami', 27, 30], ['smine', 32, 33], ['smine', 38, 30], ['smine', 43, 35]], { check: 3, sh: [[9, 34, 4], [24, 31, 5], [36, 32, 4]] });
  // 3. première épave : portes décalées
  seg(52, 2, 2, [['pod', 5, 32, { content: 'health' }], ['turret', 14, 36], ['gunship', 30, 31], ['turret', 40, 36]], { check: 2, walls: [[12, 28, 31], [24, 33, 36], [36, 28, 30], [36, 35, 36]], sh: [[10, 34, 5], [22, 30, 5], [35, 33, 4]] });
  // 4. gouffre rocheux, tunnel caché dans la roche du bas
  seg(46, w(2.6, 1.3, 6), i => i < 8 || i > 38 ? 3 : 6, [...squad(12, 30, 5, { am: 14, gun: 2 }), ['kami', 30, 30], ['kami', 33, 31]], { tunnel: [8, 34, 31], sh: [[20, 30, 6]] });
  // 5. escadres et croiseur
  seg(40, 0, 0, [...squad(8, 29, 5, { gun: 0 }), ...squad(18, 35, 5, { gun: 0 }), ['pod', 28, 32, { content: 'weapon' }], ['pod', 33, 30, { content: 'health' }]], { check: 2, sh: [[12, 32, 5]] });
  seg(34, 0, 0, [['cruiser', 16, 33]]);
  // 6. seconde épave : couloirs étroits
  seg(60, 3, 3, [['turret', 10, 35], ['smine', 18, 32], ['turret', 26, 35], ['gunship', 34, 32], ['turret', 46, 35], ['pod', 54, 32, { content: 'nova' }]], { check: 3, walls: [[14, 29, 32], [22, 32, 35], [30, 29, 30], [30, 34, 35], [40, 29, 31, 3, BREAK], [40, 32, 35, 3], [50, 32, 35]], sh: [[13, 34, 4], [21, 30, 4], [29, 32, 5], [44, 30, 5]] });
  // 7. tunnel caché au plafond, essaims
  seg(46, i => i < 7 || i > 39 ? 3 : 7, w(2.4, 1.3, 5), [...squad(10, 34, 4, { am: 12 }), ['kami', 22, 34], ['smine', 29, 34], ...squad(32, 34, 4, { am: 12, gun: 1 })], { tunnel: [7, 30, 33], sh: [[18, 34, 6]] });
  // 8. dernière ligne de défense
  seg(48, w(1.2, 1, 5), w(1.2, 1, 4), [['gunship', 14, 29], ['gunship', 18, 35], ['smine', 24, 32], ...squad(28, 32, 6, { gun: 2 }), ['kami', 42, 29], ['kami', 44, 35]], { check: 2, sh: [[8, 32, 5], [34, 31, 5]] });
  seg(26, 0, 0, [['pod', 8, 30, { content: 'health' }], ['pod', 11, 34, { content: 'nova' }]], { check: 4 });
  end();
}
function buildRings() { // 6-2 : les anneaux se séparent en deux voies, à choisir à chaque fois
  const { seg, squad, w, end } = shipKit(), split = (X, n, y = 32, h = 1, m = METAL) => [X, y, y + h - 1, n, m];
  // 1. entrée dans la ceinture
  seg(40, 0, 0, [...squad(24, 29, 4), ...squad(30, 35, 4), ['pod', 34, 32, { content: 'weapon' }]], { sh: [[16, 32, 6]] });
  // 2. premier choix : en haut les tourelles, en bas les mines
  seg(58, w(0.8, 0.7, 5), w(0.8, 0.7, 6), [['turret', 22, 31], ['turret', 36, 31], ['wing', 28, 29, { ph: 0, am: 12, gun: false }], ['smine', 20, 35], ['smine', 28, 36], ['smine', 36, 34], ['pod', 44, 29, { content: 'health' }], ['pod', 44, 36, { content: 'nova' }]], { check: 3, walls: [split(14, 36)], sh: [[16, 29, 6], [16, 35, 6], [38, 35, 4]] , bonus: true });
  // 3. blocs de glace à la dérive
  seg(50, 0, 0, [['kami', 24, 29], ['kami', 26, 35], ...squad(34, 32, 5, { gun: 2 })], { walls: [[8, 18, 29, 4, ROCK], [16, 33, 43, 4, ROCK], [25, 28, 32, 4, ROCK], [35, 34, 37, 5, ROCK], [40, 18, 29, 4, ROCK]], sh: [[12, 32, 4], [21, 30, 4], [30, 34, 4]] });
  // 4. trois couloirs
  seg(64, 0, 0, [['turret', 24, 29], ['smine', 22, 32], ['smine', 32, 33], ['turret', 40, 34], ['gunship', 50, 32], ['kami', 44, 28], ['kami', 46, 37], ['pod', 54, 28, { content: 'weapon' }]], { check: 3, walls: [split(16, 34, 30), split(16, 34, 35)], sh: [[18, 28, 8], [18, 33, 4], [30, 37, 8]] , bonus: true });
  // 5. l'épave éventrée : passage caché dans la coque
  seg(48, i => i < 8 || i > 40 ? 1 : 3, i => i < 8 || i > 40 ? 1 : 6, [...squad(14, 30, 5, { am: 10, gun: 1 }), ['kami', 32, 30], ['kami', 36, 31]], { tunnel: [8, 34, 33], sh: [[20, 30, 6]], bonus: true });
  // 6. escadres croisées
  seg(44, 0, 0, [...squad(6, 28, 5, { gun: 0 }), ...squad(14, 36, 5, { gun: 0 }), ['gunship', 26, 30], ['gunship', 30, 35], ['pod', 36, 32, { content: 'health' }]], { check: 2, sh: [[12, 32, 8]] });
  // 7. second choix : le tunnel de cristal, ou le champ de mines
  seg(66, 1, 1, [['turret', 26, 32], ['kami', 38, 29], ['turret', 44, 32], ['smine', 22, 36], ['smine', 29, 35], ['smine', 36, 37], ['smine', 43, 35], ['pod', 34, 29, { content: 'life' }], ['pod', 34, 36, { content: 'weapon' }]], { check: 3, walls: [split(14, 42, 33), [20, 27, 32, 2, BREAK], [48, 27, 32, 2, BREAK]], sh: [[24, 29, 6], [24, 36, 6], [42, 29, 4]] , bonus: true });
  // 8. passage caché au plafond, puis dernière escorte
  seg(46, i => i < 7 || i > 39 ? 2 : 6, w(1.6, 1, 5), [...squad(12, 34, 4, { am: 12 }), ['smine', 28, 34], ...squad(32, 34, 4, { am: 12, gun: 1 })], { tunnel: [7, 29, 33], sh: [[18, 34, 6]], bonus: true });
  seg(34, 0, 0, [['pod', 12, 30, { content: 'health' }], ['pod', 16, 34, { content: 'nova' }], ['pod', 20, 32, { content: 'weapon' }]], { check: 4 });
  // 9. le veilleur, puis la sortie des anneaux
  seg(46, 0, 0, [['warden', 26, 32]]);
  seg(24, 0, 0, [], { sh: [[4, 31, 12], [4, 33, 12]] });
  end();
}
const THEMES = {
  ember: { fx: ['#ff8a3d', '#ffd36b'], fall: false, n: 40 },
  frost: { fx: ['#ffffff', '#bfe8ff'], fall: true, n: 110 },
  forge: { fx: ['#ff6a2a', '#ffd36b'], fall: false, n: 80 },
  nexus: { fx: ['#ff4fd8', '#4ff0ff'], fall: false, n: 50 },
  void: { fx: ['#e8dcff', '#8fb4ff'], fall: false, n: 60 },
  tide: { fx: ['#d9f8ff', '#8fe8ff'], fall: false, n: 70 },
  woods: { fx: ['#d8ff8a', '#8affc0'], fall: false, n: 70 }, pass: { fx: ['#ffe8f4', '#ffb8d8'], fall: true, n: 100 }, sulfur: { fx: ['#f4ff8a', '#ffe04a'], fall: false, n: 90 },
  rings: { fx: ['#ffffff', '#ffe8a8'], fall: false, n: 70 },
  garden: { fx: ['#a8fff0', '#f0ffb0'], fall: true, n: 60 }, tower: { fx: ['#ffffff', '#ffe8b0'], fall: true, n: 45 },
};
// galeries profondes : deux par secteur, sous le parcours principal
const DEEP = [
  [['LES RACINES DE BRAISE', [['h', 22, 66, ['crawler', 'drone', 'crawler'], { check: 1 }], ['k', 21, 66, ['drone']], ['t', 12, 66, ['hopper']], ['h', 18, 57, ['sniper', 'kami'], { pod: 'health' }], ['t', 11, 66, ['crawler']], ['y', 28, 67, ['shield', 'crawler'], { pod: 'life', top: ['drone'] }], ['v', 18, 67, ['hopper']]]],
    ['LES FONDATIONS OUBLIÉES', [['h', 20, 62, ['shield', 'kami'], { check: 1 }], ['l', 18, 62, [], { d: 4 }], ['y', 28, 62, ['crawler', 'hopper'], { pod: 'nova', top: ['sniper'] }], ['s', 8, 62], ['h', 20, 68, ['shield', 'drone', 'sniper'], { pod: 'weapon' }], ['k', 27, 68, ['kami']], ['t', 12, 68, ['hopper']]]]],
  [['LES CREVASSES BLEUES', [['t', 12, 60, ['crawler'], { check: 1, surf: ICE }], ['h', 24, 67, ['hopper', 'drone', 'crawler'], { pod: 'health', surf: ICE }], ['k', 21, 67, ['drone']], ['y', 28, 67, ['crawler', 'hopper'], { pod: 'life', top: ['drone'] }], ['v', 18, 67, ['crawler']], ['t', 12, 67, ['hopper']], ['h', 20, 58, ['turret', 'drone'], { surf: ICE }]]],
    ['LE LAC SOUS LA GLACE', [['h', 20, 64, ['shield', 'kami'], { check: 1, surf: ICE }], ['l', 24, 64, [], { d: 5, pod: 'health' }], ['h', 20, 64, ['sniper', 'hopper']], ['s', 8, 64], ['y', 28, 64, ['shield', 'crawler'], { pod: 'nova', top: ['sniper'] }], ['k', 21, 64, ['kami']], ['t', 12, 64, ['shield']]]]],
  [['LES VEINES DE MAGMA', [['h', 20, 64, ['crawler', 'turret'], { check: 1 }], ['k', 27, 64, ['drone', 'drone'], { hz: LAVA }], ['t', 12, 64, ['hopper']], ['h', 20, 56, ['turret', 'bomber'], { pod: 'health' }], ['t', 12, 67, ['crawler']], ['y', 28, 67, ['hopper', 'crawler'], { pod: 'life', top: ['turret'] }], ['s', 8, 67], ['k', 21, 67, ['bomber'], { hz: LAVA }]]],
    ['LA FONDERIE MORTE', [['h', 20, 67, ['shield', 'sniper'], { check: 1 }], ['v', 18, 67, ['hopper']], ['k', 27, 67, ['kami', 'kami'], { hz: LAVA }], ['t', 12, 67, ['shield']], ['h', 20, 58, ['bomber', 'sniper'], { pod: 'weapon' }], ['s', 8, 58], ['h', 18, 67, ['shield']], ['y', 28, 67, ['crawler', 'shield'], { pod: 'nova', top: ['kami'] }]]]],
  [['LES SOUS-SYSTÈMES', [['t', 12, 58, ['crawler'], { check: 1 }], ['h', 22, 67, ['turret', 'drone', 'hopper'], { pod: 'health' }], ['s', 8, 67], ['k', 21, 67, ['bomber'], { hz: LAVA }], ['v', 18, 67, ['crawler']], ['t', 12, 67, ['hopper']], ['h', 20, 58, ['turret', 'drone'], { pod: 'weapon' }], ['h', 16, 66, ['crawler']], ['y', 28, 66, ['hopper', 'crawler'], { pod: 'life', top: ['turret'] }]]],
    ['LA MÉMOIRE MORTE', [['h', 20, 62, ['shield', 'kami'], { check: 1 }], ['k', 27, 62, ['kami', 'kami']], ['y', 28, 62, ['shield', 'sniper'], { pod: 'nova', top: ['shield'] }], ['s', 8, 62], ['h', 20, 68, ['sniper', 'bomber', 'shield'], { pod: 'health' }], ['v', 18, 68, ['hopper']], ['k', 21, 68, ['kami'], { hz: LAVA }]]]],
  [['LES CITERNES', [['h', 20, 62, ['crawler', 'drone'], { check: 1 }], ['l', 26, 62, ['jelly', 'jelly'], { d: 6, pod: 'health' }], ['y', 28, 62, ['hopper', 'crawler'], { pod: 'life', top: ['drone'] }], ['h', 18, 65, ['shield']], ['l', 22, 65, ['jelly'], { d: 5, pod: 'weapon' }], ['v', 18, 65, ['crawler']]]],
    ['LE TEMPLE NOYÉ', [['h', 18, 63, ['shield', 'kami'], { check: 1 }], ['l', 19, 63, ['jelly', 'jelly'], { d: 7, pod: 'nova' }], ['h', 16, 63, ['sniper', 'shield']], ['k', 21, 63, ['kami']], ['t', 10, 63], ['y', 28, 63, ['shield', 'hopper'], { pod: 'weapon', top: ['sniper'] }]]]],
];
const LEVELS = [
  { name: 'LES TERRES DE BRAISE', tag: 'Atteignez le gardien à l\'est', build: buildEmbers, theme: THEMES.ember, song: 'stage', bossSong: 'boss',
    boss: { name: 'GARDIEN HEXACŒUR', short: 'HEXACŒUR', sub: 'Détruisez le noyau !', hot: 'LE NOYAU SURCHAUFFE !', hp: 440,
      hull: ['#4a5470', '#6a2f4e'], eye: ['#ff8a3d', '#ff3d6a'] } },
  { name: 'LES CAVERNES DE GIVRE', tag: 'Le sol gelé glisse, les stalactites tombent', build: buildFrost, theme: THEMES.frost, song: 'stage2', bossSong: 'boss2',
    boss: { name: 'SENTINELLE CRYO', short: 'CRYO', sub: 'Brisez son cœur de glace !', hot: 'LA SENTINELLE SE FISSURE !', hp: 360, kind: 'wyrm',
      hull: ['#3a5a80', '#5a3a80'], eye: ['#7fd8ff', '#ff4fd8'] } },
  { name: 'LA FORGE ABYSSALE', tag: 'Évitez la lave, détruisez les portes au tir', build: buildForge, theme: THEMES.forge, song: 'stage3', bossSong: 'boss3',
    boss: { name: 'COLOSSE DE LA FORGE', short: 'COLOSSE', sub: 'Éteignez la forge !', hot: 'LA FORGE S\'EMBRASE !', hp: 560, kind: 'walker',
      hull: ['#6a3a20', '#8a2a1a'], eye: ['#ffb43d', '#ff3d3d'] } },
  { name: 'LA CITADELLE DU NEXUS', tag: 'Tout ce que vous avez appris, d\'un coup', build: buildNexus, theme: THEMES.nexus, song: 'stage4', bossSong: 'boss4',
    boss: { name: 'CŒUR DU NEXUS', short: 'NEXUS', sub: 'Détruisez le Cœur !', hot: 'LE CŒUR SE DÉCHAÎNE !', hp: 700, kind: 'eye',
      hull: ['#3a2a6a', '#6a1a5a'], eye: ['#ff4fd8', '#ffffff'] } },
  { name: 'LA CITÉ ENGLOUTIE', tag: 'Plongez : certains passages sont sous l\'eau', build: buildTide, theme: THEMES.tide, song: 'stage5', bossSong: 'boss5',
    boss: { name: 'REINE ABYSSALE', short: 'REINE', sub: 'Visez l\'œil sous la cloche !', hot: 'LA REINE EST FURIEUSE !', hp: 780, kind: 'queen',
      hull: ['#1a5a70', '#2a3a80'], eye: ['#6ff0e0', '#ff6a9a'] } },
  { name: 'L\'ORBITE BRISÉE', tag: 'Le vaisseau avance seul · Saut : vrille pour esquiver', build: buildVoid, theme: THEMES.void, song: 'stage6', bossSong: 'boss6', ship: true,
    boss: { name: 'LÉVIATHAN', short: 'LÉVIATHAN', sub: 'Détruisez ses tourelles, visez le canon ouvert', hot: 'LE LÉVIATHAN S\'EMBRASE !', hp: 900, kind: 'dread',
      hull: ['#4a3a8a', '#2a2050'], eye: ['#c07bff', '#ff4f6a'] } },
];
DEEP.forEach((d, i) => { LEVELS[i].deep = d; });
// voies hautes des cinq premiers secteurs : [nom, première tuile, dernière tuile, salles]
[
  [['LES PONTS DE CENDRE', 301, 418, [['i', 20, ['drone'], { check: 1 }], ['r', 22, ['crawler'], { pod: 'health', top: ['drone'] }], ['b', 12, ['kami']], ['t', 13, ['hopper']], ['v', 20, ['crawler']], ['i', 20, ['drone']]]]],
  [['LES CORNICHES BLANCHES', 58, 186, [['g', 13, ['crawler'], { check: 1 }], ['i', 20, ['drone']], ['v', 20, ['turret']], ['r', 22, ['hopper'], { pod: 'weapon', top: ['drone'] }], ['b', 12], ['t', 13, ['crawler']]]],
    ['LE VENT DU NORD', 308, 430, [['i', 20, ['drone'], { check: 1 }], ['v', 20, ['shield']], ['r', 22, ['hopper'], { pod: 'health', top: ['kami'] }], ['b', 12, ['drone']], ['t', 13, ['sniper'], { pod: 'nova' }]]]],
  [['LES PASSERELLES ROUGES', 42, 172, [['g', 13, ['crawler'], { check: 1 }], ['b', 18, ['drone']], ['r', 22, ['turret'], { pod: 'health', top: ['drone'] }], ['i', 20, ['hopper']], ['v', 20, ['crawler']], ['t', 13, ['turret']]]],
    ['LES CHEMINÉES', 306, 448, [['t', 13, ['shield'], { check: 1, pod: 'nova' }], ['i', 20, ['drone']], ['r', 22, ['shield'], { pod: 'weapon', top: ['kami'] }], ['b', 18, ['bomber']], ['v', 20, ['hopper']], ['g', 14, ['sniper'], { pod: 'health' }]]]],
  [['LES ANTENNES', 40, 160, [['i', 20, ['drone'], { check: 1 }], ['r', 22, ['turret'], { pod: 'health', top: ['drone'] }], ['v', 20, ['crawler']], ['b', 12, ['drone']], ['t', 13, ['hopper']]]],
    ['LA COURONNE DU NEXUS', 322, 462, [['g', 14, ['shield'], { check: 1 }], ['r', 24, ['sniper'], { pod: 'weapon', top: ['shield'] }], ['b', 18, ['kami', 'drone']], ['v', 20, ['shield']], ['i', 20, ['drone']], ['t', 13, ['sniper'], { pod: 'nova' }]]]],
  [['LES TOITS DE LA CITÉ', 62, 190, [['r', 22, ['crawler'], { check: 1, pod: 'health', top: ['drone'] }], ['b', 12], ['i', 20, ['drone']], ['v', 20, ['hopper']], ['t', 13, ['turret']]]],
    ['LES DÔMES ÉMERGÉS', 300, 402, [['g', 13, ['shield'], { check: 1 }], ['i', 20, ['drone']], ['r', 22, ['sniper'], { pod: 'weapon', top: ['kami'] }], ['b', 12], ['t', 13, ['shield'], { pod: 'nova' }]]]],
].forEach((d, i) => { LEVELS[i].sky = d; });
// Seconds niveaux, à part : médailles, défis, records et parties enregistrées des six secteurs ne bougent pas
const PASS = [
  { name: 'LES BOIS DE CENDRE', tag: 'La forêt a repoussé sur les ruines', build: buildWoods, theme: THEMES.woods, song: 'pass1', bossSong: 'boss2', par: 270, boss: { eye: ['#c8ff5a', '#ff3d6a'] },
    sky: [['LA CANOPÉE', 68, 208, [['g', 13, ['crawler'], { check: 1 }], ['i', 20, ['drone']], ['r', 22, ['hopper'], { pod: 'health', top: ['kami'] }], ['b', 12], ['v', 20, ['shield']], ['t', 13, ['sniper']]]]],
    deep: [['LE NID SOUS LES RACINES', [['h', 20, 63, ['crawler', 'kami'], { check: 1 }], ['k', 21, 63, ['drone']], ['y', 28, 63, ['hopper', 'crawler'], { pod: 'life', top: ['drone'] }], ['l', 18, 63, ['jelly'], { d: 4 }], ['h', 20, 63, ['shield', 'drone'], { pod: 'health' }]]]] },
  { name: 'LE COL DU CRÉPUSCULE', tag: 'Le vent monte, la glace glisse', build: buildPass, theme: THEMES.pass, song: 'pass2', bossSong: 'boss3', par: 280, boss: { eye: ['#ff9ad0', '#ff3d6a'] },
    sky: [['LES NIDS DU COL', 52, 178, [['i', 20, ['drone'], { check: 1 }], ['v', 20, ['crawler']], ['r', 22, ['shield'], { pod: 'weapon', top: ['drone'] }], ['b', 12, ['kami']], ['t', 13, ['hopper']]]]],
    deep: [['LE REFUGE GELÉ', [['h', 20, 62, ['shield', 'drone'], { check: 1, surf: ICE }], ['t', 12, 62, ['hopper']], ['y', 28, 62, ['crawler', 'shield'], { pod: 'nova', top: ['sniper'] }], ['k', 21, 62, ['kami']], ['v', 18, 62, ['crawler']], ['h', 20, 66, ['sniper', 'hopper'], { pod: 'health', surf: ICE }]]]] },
  { name: 'LA RAFFINERIE DE SOUFRE', tag: 'Les cuves débordent : ne tombez pas', build: buildSulfur, theme: THEMES.sulfur, song: 'pass3', bossSong: 'boss4', par: 300, boss: { eye: ['#ffe04a', '#ff5a2a'] },
    sky: [['LES TUYÈRES', 72, 196, [['t', 13, ['hopper'], { check: 1, pod: 'nova' }], ['b', 12, ['bomber']], ['r', 22, ['shield'], { pod: 'health', top: ['turret'] }], ['i', 20, ['drone']], ['v', 20, ['crawler']]]]],
    deep: [['LES CUVES OUBLIÉES', [['h', 20, 64, ['shield', 'bomber'], { check: 1 }], ['k', 27, 64, ['kami'], { hz: LAVA }], ['t', 12, 64, ['crawler']], ['y', 28, 64, ['shield', 'hopper'], { pod: 'life', top: ['turret'] }], ['s', 8, 64], ['h', 20, 67, ['sniper', 'hopper'], { pod: 'health' }]]]] },
  { name: 'LES JARDINS DE DONNÉES', tag: 'Ici, le Nexus rêvait encore', build: buildGarden, theme: THEMES.garden, song: 'pass4', bossSong: 'boss', par: 310, boss: { eye: ['#4fffd0', '#ff4fd8'] },
    sky: [['LES TERRASSES SUSPENDUES', 66, 180, [['g', 13, ['shield'], { check: 1 }], ['i', 20, ['drone']], ['r', 22, ['sniper'], { pod: 'weapon', top: ['shield'] }], ['b', 12, ['kami']], ['t', 13, ['hopper']]]]],
    deep: [['LES RACINES DU RÉSEAU', [['h', 20, 62, ['shield', 'kami'], { check: 1 }], ['v', 18, 62, ['hopper']], ['y', 28, 62, ['shield', 'sniper'], { pod: 'nova', top: ['shield'] }], ['k', 27, 62, ['kami', 'drone']], ['h', 20, 66, ['sniper', 'bomber'], { pod: 'health' }], ['t', 12, 66, ['shield']]]]] },
  { name: 'L\'ASCENSEUR ORBITAL', tag: 'Les souffles vous portent : montez vers l\'orbite', build: buildTower, theme: THEMES.tower, song: 'pass5', bossSong: 'boss6', par: 310, boss: { eye: ['#ffd36b', '#ff4f3a'] },
    sky: [['LES NACELLES', 68, 226, [['i', 20, ['drone'], { check: 1 }], ['b', 12, ['kami']], ['r', 24, ['shield'], { pod: 'health', top: ['sniper'] }], ['v', 20, ['hopper']], ['i', 20, ['drone']], ['t', 13, ['shield']]]]],
    deep: [['LES CONTREPOIDS', [['h', 20, 63, ['shield', 'drone'], { check: 1 }], ['v', 18, 63, ['shield']], ['k', 27, 63, ['kami', 'kami']], ['y', 28, 63, ['hopper', 'sniper'], { pod: 'life', top: ['shield'] }], ['s', 8, 63], ['h', 20, 67, ['bomber', 'shield'], { pod: 'health' }], ['t', 12, 67, ['hopper']]]]] },
  { name: 'LES ANNEAUX D\'AURORE', tag: 'La route du retour · haut ou bas : choisissez votre voie', build: buildRings, theme: THEMES.rings, song: 'pass6', bossSong: 'boss2', par: 180, ship: true, boss: { eye: ['#ffd36b', '#4ff0ff'] } },
];
let stage = 0; // 0 : secteur, 1 : son second niveau
let LV = LEVELS[0], TH = THEMES.ember;

// rendu du décor en tuiles (une seule fois)
const BAND = 256; // bandes de 256 tuiles, peintes une à une : une image de plus de 8192 px, même provisoire, fige certains téléphones
const SIDE = 4; let lc, levelB = [], backB = [], sideB = [];
function bands(paint) { // paint(contexte, première tuile, dernière tuile) : le contexte garde les coordonnées du niveau
  const l = []; for (let k = 0; k * BAND < LW; k++) { const c = document.createElement('canvas'), x1 = Math.min(LW, (k + 1) * BAND); c.width = (x1 - k * BAND) * T; c.height = LH * T; const x = c.getContext('2d'); x.translate(-k * BAND * T, 0); paint(x, k * BAND, x1); x.setTransform(1, 0, 0, 1, 0, 0); l.push(c); } return l;
}
function drawBands(l, cx, cy) { for (let k = Math.max(0, Math.floor((cx + VL) / (BAND * T))); k < l.length && k * BAND * T < cx + VR; k++) drawBand(l[k], k * BAND * T, cx, cy); }
function drawBand(c, X, cx, cy) { const a = Math.max(0, cx + VL - X), w = Math.min(c.width - a, cx + VR - X - a), b = Math.max(0, cy + VT), h = Math.min(c.height, cy + VB) - b; if (w > 0 && h > 0) g.drawImage(c, a, b, w, h, X + a - cx, b - cy, w, h); }
function renderLevel() {
  levelB = bands((c, x0, x1) => { lc = c; const a = Math.max(0, x0 - 3), b = Math.min(LW, x1 + 3); for (let y = 0; y < LH; y++) for (let x = a; x < b; x++) tileHD(x, y); }); padding = true;
  sideB = [-SIDE, LW].map(x0 => { const c = mkc(SIDE * T, LH * T); lc = c.getContext('2d'); lc.translate(-x0 * T, 0); for (let y = 0; y < LH; y++) for (let x = x0; x < x0 + SIDE; x++) tileHD(x, y); return c; }); padding = false;
}
function redrawAround(tx, ty) { for (let k = Math.max(0, Math.floor((tx - 3) / BAND)); k <= Math.floor((tx + 3) / BAND) && k < levelB.length; k++) { lc = levelB[k].getContext('2d'); lc.setTransform(1, 0, 0, 1, -k * BAND * T, 0); redrawIn(tx, ty); lc.setTransform(1, 0, 0, 1, 0, 0); } }
function redrawIn(tx, ty) { for (let j = ty - 1; j <= ty + 1; j++) for (let i = tx - 1; i <= tx + 1; i++) if (i >= 0 && j >= 0 && i < LW && j < LH) tileHD(i, j); }

function applyTheme(th) { TH = th; }
applyTheme(THEMES.ember);

// ---------------------------------------------------------------- décor détaillé : textures, accessoires, plans de fond
const mkc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x, y) => BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47;
// bruit de valeur, périodique en x et y sur « per » mailles
function vnoise(x, y, per, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, m = v => ((v % per) + per) % per;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), h = (a, b) => hash(m(a) + s * 57, m(b) + s * 131);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}
function paint(w, h, fn) { // fn(x, y) → [r, g, b] ou null
  const c = mkc(w, h), x = c.getContext('2d'), im = x.createImageData(w, h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) { const p = fn(i, j); if (p) { im.data[k] = p[0]; im.data[k + 1] = p[1]; im.data[k + 2] = p[2]; im.data[k + 3] = p[3] ?? 255; } }
  x.putImageData(im, 0, 0); return c;
}
const SKW = W + 2 * MARGX, SKH = H + 2 * MARGY, skyBox = fn => paint(SKW, SKH, (x, y) => fn(x - MARGX, y - MARGY)); // ciel assez grand pour toutes les formes d'écran
const pick = (pal, v, x, y) => pal[clamp(Math.floor(v * pal.length + bay(x, y) * 0.9), 0, pal.length - 1)];
function rockTex(cols, seed, cw = 22, chh = 16) { // blocs de pierre irréguliers, éclairés par le haut à gauche
  const pal = cols.map(rgb), N = 256, gx = Math.round(N / cw), gy = Math.round(N / chh), sx = N / gx, sy = N / gy;
  return paint(N, N, (x, y) => {
    const ci = Math.floor(x / sx), cj = Math.floor(y / sy); let d1 = 1e9, d2 = 1e9, bx = 0, by = 0, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const a = ((ci + i) % gx + gx) % gx, b = ((cj + j) % gy + gy) % gy;
      const px = (ci + i + 0.15 + hash(a + seed, b) * 0.7) * sx, py = (cj + j + 0.15 + hash(b, a + seed) * 0.7) * sy;
      const d = Math.hypot((x - px) * 0.75, y - py); if (d < d1) { d2 = d1; d1 = d; bx = x - px; by = y - py; id = hash(a * 3 + seed, b * 7); } else if (d < d2) d2 = d;
    }
    const e = d2 - d1; if (e < 1.1) return pal[0];
    let v = 0.42 - (bx * 0.018 + by * 0.034) + (id - 0.5) * 0.22 + (vnoise(x / 4, y / 4, 64, seed) - 0.5) * 0.34;
    if (e < 2.4) v -= 0.16; return pick(pal, v, x, y);
  });
}
function brickTex(cols, seed) { // appareillage de ruines
  const pal = cols.map(rgb);
  return paint(256, 256, (x, y) => {
    const r = Math.floor(y / 16), off = r % 2 ? 16 : 0, bx = (x + off) % 32, by = y % 16, id = hash(Math.floor((x + off) % 256 / 32) + seed, r);
    const chip = vnoise(x / 6, y / 6, 256 / 6 | 0, seed) > 0.78;
    if (bx === 0 || by === 15 || (chip && (bx < 4 || by > 11))) return pal[0];
    let v = 0.46 + (id - 0.5) * 0.3 + (vnoise(x / 3, y / 3, 85, seed) - 0.5) * 0.3; if (by === 0 || bx === 1) v += 0.28; if (by > 12 || bx > 29) v -= 0.18;
    if (id > 0.86 && by > 4 && by < 11 && bx > 8 && bx < 24 && (by === 5 || by === 10 || bx === 9 || bx === 23)) v -= 0.4; // gravure
    return pick(pal, v, x, y);
  });
}
function panelTex(cols, seed) { // plaques métalliques rivetées
  const pal = cols.map(rgb);
  return paint(256, 256, (x, y) => {
    const px = x % 32, py = y % 32, id = hash((x >> 5) + seed, y >> 5); if (px === 0 || py === 31) return pal[0];
    let v = 0.42 + (id - 0.5) * 0.16 + (vnoise(x / 5, y / 14, 18, seed) - 0.5) * 0.22; if (py === 0 || px === 1) v += 0.3; if (py > 28 || px > 29) v -= 0.16;
    if ((px === 4 || px === 27) && (py === 4 || py === 26)) return pal[pal.length - 1];
    if (id > 0.62 && px > 8 && px < 24 && py > 9 && py < 22) v += py % 4 < 2 ? -0.32 : 0.06; // grille d'aération
    return pick(pal, v, x, y);
  });
}
function hdTextures() {
  const a = TH.art; if (a.tex) return a.tex; const b = a.panel ? panelTex : brickTex;
  return a.tex = { rock: rockTex(a.rock, 3), brick: b(a.brick, 9), metal: panelTex(a.metal, 5), bgRock: rockTex(a.bgRock, 17, 34, 26), bgBrick: b(a.bgBrick, 21), bgMetal: panelTex(a.bgMetal, 31) };
}
const inRoom = x => ROOM && x >= ROOM.x0 - 2 && x < ROOM.x1 + 2;
const inR = (x, y, a, b, c, d) => x >= a && x <= c && y >= b && y <= d;
function matAt(x, y) {
  const t = tget(x, y); if (t === METAL || x >= ARENA - 4) return 'metal';
  if (TH !== THEMES.ember) return t === BREAK || !isSolid(tget(x, LH - 1)) || (y < LH - 8 && !isSolid(tget(x, y + 3))) || vnoise(x / 13, 2, 999, 5) > 0.56 ? 'brick' : 'rock';
  if (inR(x, y, 96, 14, 131, 37) || inR(x, y, 132, 14, 167, 16) || inR(x, y, 140, 26, 159, 36) || inR(x, y, 178, 32, 180, 37) || inR(x, y, 196, 30, 198, 37) || inR(x, y, 59, 17, 65, 22) || inR(x, y, 14, 33, 19, 37)) return 'brick';
  return 'rock';
}
let bkOf = null, LIGHTS = [], WATER = [], FALLS = [], TUFTS = [];
function tileHD(tx, ty) {
  const px = tx * T, py = ty * T, t = tget(tx, ty), c = lc, tex = hdTextures(), A = TH.art;
  c.clearRect(px, py, T, T);
  if (t === ROCK || t === METAL || t === BREAK) {
    const m = matAt(tx, ty);
    c.drawImage(tex[m], px % 256, py % 256, T, T, px, py, T, T);
    const up = isSolid(tget(tx, ty - 1)), dn = isSolid(tget(tx, ty + 1)), lf = isSolid(tget(tx - 1, ty)), rt = isSolid(tget(tx + 1, ty));
    if (!lf) { c.fillStyle = 'rgba(210,170,230,0.28)'; c.fillRect(px, py, 1, T); }
    if (!rt) { c.fillStyle = 'rgba(8,4,16,0.55)'; c.fillRect(px + T - 2, py, 2, T); c.fillStyle = 'rgba(8,4,16,0.25)'; c.fillRect(px + T - 4, py, 2, T); }
    if (!dn) { c.fillStyle = 'rgba(8,4,16,0.6)'; c.fillRect(px, py + T - 3, T, 3); if (m === 'rock') for (let i = 0; i < T; i += 2) { const h = hash(tx * 16 + i, ty * 5) * 4 | 0; c.clearRect(px + i, py + T - h, 2, h); } }
    // coins arrondis
    if (m !== 'metal') for (const [a, b, x, y] of [[up, lf, 0, 0], [up, rt, 1, 0], [dn, lf, 0, 1], [dn, rt, 1, 1]]) if (!a && !b) { const X = px + x * (T - 1), Y = py + y * (T - 1), sx = x ? -1 : 1, sy = y ? -1 : 1; c.clearRect(Math.min(X, X + sx * 2), Y, 3, 1); c.clearRect(X, Math.min(Y, Y + sy * 2), 1, 3); }
    if (!up) {
      if (m === 'metal') { c.fillStyle = '#8fa0c4'; c.fillRect(px, py, T, 1); c.fillStyle = '#12141f'; c.fillRect(px, py + 3, T, 1); for (let i = 0; i < 2; i++) { c.fillStyle = '#ff8a3d'; c.fillRect(px + 2 + i * 8, py + 1, 4, 2); } }
      else {
        if (m === 'brick') { c.fillStyle = '#b8979c'; c.fillRect(px + (lf ? 0 : 1), py, T - (lf ? 0 : 1) - (rt ? 0 : 1), 1); }
        if (A.style === 'neon') { // liseré lumineux et circuits
          c.fillStyle = '#070512'; c.fillRect(px, py, T, 4); c.fillStyle = A.top[1]; c.fillRect(px, py + 1, T, 2); c.fillStyle = A.top[2]; c.fillRect(px, py + 1, T, 1); const h = hash(tx, ty); if (h > 0.5) { c.fillStyle = h > 0.75 ? '#4ff0ff' : A.top[1]; c.fillRect(px + 7, py + 4, 1, 7); c.fillRect(px + 7, py + 11, h > 0.75 ? 6 : -5, 1); c.fillRect(px + (h > 0.75 ? 12 : 1), py + 10, 3, 3); }
        }
        const lush = A.style === 'neon' ? 0 : A.style === 'snow' ? 1 : A.style === 'crust' ? 0.6 : m === 'rock' ? 1 : vnoise(tx / 3, ty, 999) > 0.5 ? 0.6 : 0;
        if (lush) for (let i = 0; i < T; i++) { // mousse épaisse qui retombe
          const h = hash(tx * 16 + i, ty), w = vnoise((tx * 16 + i) / 5, ty, 9999, 4), L = Math.round((2 + w * 6 + h * 2) * lush);
          c.fillStyle = A.top[0]; c.fillRect(px + i, py, 1, L + 1); c.fillStyle = A.top[1]; c.fillRect(px + i, py, 1, Math.max(1, L - 1)); c.fillStyle = A.top[2]; c.fillRect(px + i, py, 1, Math.max(1, A.style === 'snow' ? L - 2 : L >> 1)); if (h > 0.6) { c.fillStyle = A.top[3]; c.fillRect(px + i, py, 1, 1); }
        }
      }
    }
    if (t === BREAK) { c.fillStyle = 'rgba(255,138,61,0.16)'; c.fillRect(px, py, T, T); c.strokeStyle = '#1a0c10'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px + 2, py + 1); c.lineTo(px + 8, py + 7); c.lineTo(px + 5, py + 15); c.moveTo(px + 8, py + 7); c.lineTo(px + 15, py + 5); c.stroke(); c.fillStyle = '#ffb43d'; c.fillRect(px + 7, py + 6, 2, 2); }
  } else if (t === ICE) {
    const up = isSolid(tget(tx, ty - 1)); c.fillStyle = '#2a5a92'; c.fillRect(px, py, T, T);
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const v = vnoise((px + i + (py + j) * 0.7) / 7, (py + j) / 15, 9999, 3) + (T - j) * 0.018; if (v > 0.62) { c.fillStyle = v > 0.86 ? '#d8f4ff' : v > 0.74 ? '#8accf4' : '#4a8cc8'; c.fillRect(px + i, py + j, 1, 1); } }
    if (!up) { c.fillStyle = '#ffffff'; c.fillRect(px, py, T, 1); c.fillStyle = '#bfe8ff'; c.fillRect(px, py + 1, T, 1); }
  } else if (t === LAVA) {
    for (let j = 2; j < T; j++) for (let i = 0; i < T; i++) { const v = 1 - j / 18 + (vnoise((px + i) / 5, (py + j) / 3, 9999, 8) - 0.5) * 0.6; c.fillStyle = v > 0.8 ? '#fff0a0' : v > 0.6 ? '#ffb43d' : v > 0.38 ? '#ff6a2a' : v > 0.2 ? '#c0301a' : '#6a120c'; c.fillRect(px + i, py + j, 1, 1); }
  } else if (t === ONEWAY) {
    const lf = tget(tx - 1, ty) === ONEWAY, rt = tget(tx + 1, ty) === ONEWAY;
    c.fillStyle = '#1a1424'; c.fillRect(px, py, T, 7); c.fillStyle = '#4a5270'; c.fillRect(px, py, T, 5); c.fillStyle = '#7f8db4'; c.fillRect(px, py + 1, T, 1); c.fillStyle = '#c3d0ee'; c.fillRect(px, py, T, 1); c.fillStyle = '#2b3048'; c.fillRect(px, py + 5, T, 1);
    for (let i = 0; i < 2; i++) { c.fillStyle = '#20243a'; c.fillRect(px + 3 + i * 8, py + 2, 3, 2); }
    if (!lf) { c.fillStyle = '#ffb45a'; c.fillRect(px, py + 1, 2, 3); } if (!rt) { c.fillStyle = '#ffb45a'; c.fillRect(px + T - 2, py + 1, 2, 3); }
    c.fillStyle = '#2b3048'; if (lf && rt) { c.fillRect(px + 7, py + 6, 2, 5); c.fillRect(px + 5, py + 10, 6, 1); }
    for (let i = 0; i < T; i++) if ((A.style === 'moss' || A.style === 'snow') && hash(tx * 16 + i, ty * 9) > (A.style === 'snow' ? 0.35 : 0.72)) { c.fillStyle = A.top[1]; c.fillRect(px + i, py, 1, 2 + (hash(i, tx) * (A.style === 'snow' ? 3 : 7) | 0)); c.fillStyle = A.top[2]; c.fillRect(px + i, py, 1, 1); }
  } else if (t === SPIKE) {
    for (let i = 0; i < 4; i++) { const sx = px + i * 4, h = 8 + hash(tx * 4 + i, 5) * 6; c.fillStyle = '#5a1238'; c.beginPath(); c.moveTo(sx - 1, py + T); c.lineTo(sx + 2, py + T - h); c.lineTo(sx + 5, py + T); c.fill(); c.fillStyle = '#ff4f8b'; c.beginPath(); c.moveTo(sx, py + T); c.lineTo(sx + 2, py + T - h); c.lineTo(sx + 2, py + T); c.fill(); c.fillStyle = '#ffd6e6'; c.fillRect(sx + 1, py + T - h | 0, 1, 4); }
  }
}
// --- accessoires : x au centre et y au sol, en pixels
const PR = {
  blob(c, x, y, r, cols, sq = 0.8) { const pal = cols; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const d = Math.hypot(i, j / sq) / r + (hash(x + i, y + j) - 0.5) * 0.28; if (d < 1) { const v = 0.55 - i / r * 0.18 - j / r * 0.42 + (hash(x + (i >> 1), y + (j >> 1)) - 0.5) * 0.4; c.fillStyle = pal[clamp(Math.floor(v * pal.length), 0, pal.length - 1)]; c.fillRect(x + i, y + j, 1, 1); } } },
  tree(c, x, y, h, s = 1) {
    let px = x; for (let j = 0; j < h; j++) { const w = 3 + (1 - j / h) * 5 * s + (j < 6 ? 6 - j : 0); px = x + Math.sin(j / h * 3 + x) * 7; c.fillStyle = '#1c1022'; c.fillRect(px - w / 2 - 1 | 0, y - j, w + 2 | 0, 1); c.fillStyle = '#4a2c46'; c.fillRect(px - w / 2 | 0, y - j, w | 0, 1); c.fillStyle = '#7d4d62'; c.fillRect(px - w / 2 | 0, y - j, 1 + (hash(j >> 2, x) * 2 | 0), 1); }
    const cols = ['#0d3140', '#14525a', '#1f8078', '#35b39a', '#79ecc6'];
    for (let i = 0; i < 8; i++) this.blob(c, Math.round(px + Math.cos(i * 0.9 + x) * (12 + i * 2.4) * s), Math.round(y - h + Math.sin(i * 2.1 + x) * 10 * s), Math.round((10 + hash(i, x) * 7) * s), cols, 0.75);
    for (let i = 0; i < 7; i++) { const vx = Math.round(px - 24 * s + i * 8 * s), L = 10 + hash(i, x) * 22; for (let j = 0; j < L; j++) { c.fillStyle = j > L - 3 ? '#b6fff0' : '#1f8078'; c.fillRect(vx + Math.round(Math.sin(j * 0.25 + i)), y - h + 8 + j, 1, 1); } }
    LIGHTS.push({ x: px, y: y - h, r: 70 * s, col: '#2fb89a', a: 0.45 });
  },
  column(c, x, y, h, broken = true) {
    const tex = hdTextures().brick; c.drawImage(tex, 0, 0, 20, Math.min(240, h), x - 10, y - h, 20, h);
    const gr = c.createLinearGradient(x - 10, 0, x + 10, 0); gr.addColorStop(0, 'rgba(255,220,220,0.18)'); gr.addColorStop(0.35, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(8,4,18,0.72)'); c.fillStyle = gr; c.fillRect(x - 10, y - h, 20, h);
    for (const o of [-5, 0, 5]) { c.fillStyle = 'rgba(8,4,18,0.35)'; c.fillRect(x + o, y - h + 8, 1, h - 16); }
    c.fillStyle = '#3a2b40'; c.fillRect(x - 14, y - 7, 28, 7); c.fillStyle = '#7d6374'; c.fillRect(x - 14, y - 7, 28, 1);
    if (broken) for (let i = 0; i < 20; i++) { const k = 2 + hash(i >> 2, x) * 13 | 0; c.clearRect(x - 10 + i, y - h, 1, k); } else { c.fillStyle = '#4a3850'; c.fillRect(x - 15, y - h - 6, 30, 8); c.fillStyle = '#9c8088'; c.fillRect(x - 15, y - h - 6, 30, 1); }
  },
  arch(c, x, y, w, h) { // grande arcade en ruine
    this.column(c, x - w / 2, y, h, false); this.column(c, x + w / 2, y, h, false); const tex = hdTextures().brick, r = w / 2 + 10, cy = y - h + 2;
    c.save(); c.beginPath(); c.arc(x, cy, r, Math.PI, 0); c.arc(x, cy, r - 16, 0, Math.PI, true); c.clip(); c.drawImage(tex, 0, 0, 2 * r, r, x - r, cy - r, 2 * r, r); c.fillStyle = 'rgba(8,4,18,0.3)'; c.fillRect(x - r, cy - r, 2 * r, r); c.restore();
    c.strokeStyle = '#8d707c'; c.lineWidth = 1; c.beginPath(); c.arc(x, cy, r - 0.5, Math.PI, 0); c.stroke(); this.vines(c, x - r * 0.5, cy - r * 0.5, 5);
  },
  vines(c, x, y, n) { for (let i = 0; i < n; i++) { const L = 14 + hash(i, x | 0) * 34; for (let j = 0; j < L; j++) { c.fillStyle = TH.art.vine[j % 5 === 0 ? 1 : 0]; c.fillRect(x + i * 6 + Math.sin(j * 0.2 + i * 2) * 2 | 0, y + j | 0, j % 5 === 0 ? 2 : 1, 1); } } },
  crystal(c, x, y, s, col = '#4ff0ff') { for (const [o, h, w] of [[-9, 14, 5], [8, 17, 5], [-3, 26, 7], [3, 19, 6]]) { const X = x + o * s, H = h * s, w2 = w * s / 2; c.fillStyle = '#123a5a'; c.beginPath(); c.moveTo(X - w2, y); c.lineTo(X + o * 0.4 - w2, y - H + 4); c.lineTo(X + o * 0.4, y - H); c.lineTo(X + o * 0.4 + w2, y - H + 4); c.lineTo(X + w2, y); c.fill(); c.fillStyle = col; c.globalAlpha = 0.75; c.beginPath(); c.moveTo(X - w2 + 1, y); c.lineTo(X + o * 0.4 - w2 + 1, y - H + 4); c.lineTo(X + o * 0.4, y - H + 1); c.lineTo(X, y); c.fill(); c.globalAlpha = 1; c.fillStyle = '#eaffff'; c.fillRect(X + o * 0.4 - 1 | 0, y - H + 4 | 0, 1, H * 0.4 | 0); } LIGHTS.push({ x, y: y - 14 * s, r: 85 * s, col, a: 0.8, fl: 0.08 }); },
  shroom(c, x, y, h, col = '#ff7ad0') { c.fillStyle = '#6a5a86'; c.fillRect(x - 1, y - h, 3, h); c.fillStyle = '#b7a6d6'; c.fillRect(x - 1, y - h, 1, h); const r = 3 + h / 3; c.fillStyle = '#5a1a58'; c.beginPath(); c.ellipse(x, y - h, r + 1, r * 0.7 + 1, 0, Math.PI, 0); c.fill(); c.fillStyle = col; c.beginPath(); c.ellipse(x, y - h, r, r * 0.7, 0, Math.PI, 0); c.fill(); c.fillStyle = '#ffe3f6'; c.fillRect(x - r * 0.4 | 0, y - h - r * 0.45 | 0, 2, 1); c.fillRect(x + r * 0.3 | 0, y - h - r * 0.3 | 0, 1, 1); LIGHTS.push({ x, y: y - h, r: 34 + h, col, a: 0.6, fl: 0.1 }); },
  lamp(c, x, y, h = 40) { c.fillStyle = '#171a28'; c.fillRect(x - 2, y - h, 4, h); c.fillStyle = '#617096'; c.fillRect(x - 2, y - h, 1, h); c.fillStyle = '#171a28'; c.fillRect(x - 5, y - 4, 10, 4); c.fillRect(x - 5, y - h - 9, 10, 11); c.fillStyle = '#ffd98a'; c.fillRect(x - 3, y - h - 7, 6, 7); c.fillStyle = '#fff7da'; c.fillRect(x - 1, y - h - 6, 2, 5); LIGHTS.push({ x, y: y - h - 4, r: 120, col: '#ffb45a', a: 0.95, fl: 0.06 }); },
  hang(c, x, y, L) { c.fillStyle = '#4a5270'; for (let j = 0; j < L; j += 3) c.fillRect(x - (j % 2), y + j, 1 + (j % 2), 2); c.fillStyle = '#171a28'; c.fillRect(x - 5, y + L, 10, 10); c.fillStyle = '#ffd98a'; c.fillRect(x - 3, y + L + 2, 6, 6); LIGHTS.push({ x, y: y + L + 5, r: 125, col: '#ffb45a', a: 0.95, fl: 0.07 }); },
  pod(c, x, y) { // capsule de débarquement du héros
    c.save(); c.translate(x, y - 14); c.rotate(-0.22); c.fillStyle = '#141826'; c.beginPath(); c.ellipse(0, 0, 32, 18, 0, 0, 7); c.fill(); c.fillStyle = '#8592b4'; c.beginPath(); c.ellipse(-1, -1, 30, 16, 0, 0, 7); c.fill(); c.fillStyle = '#c9d4ec'; c.beginPath(); c.ellipse(-3, -5, 25, 9, 0, 0, 7); c.fill(); c.fillStyle = '#4a5674'; c.fillRect(-28, 3, 54, 3); c.fillStyle = '#ff8a3d'; c.fillRect(-20, 7, 36, 2); c.fillStyle = '#0c2434'; c.beginPath(); c.ellipse(12, -5, 10, 7, 0.2, 0, 7); c.fill(); c.fillStyle = '#4ff0ff'; c.beginPath(); c.ellipse(11, -6, 7, 4, 0.2, 0, 7); c.fill(); c.fillStyle = '#2b3348'; c.fillRect(-40, -8, 12, 14); c.fillStyle = '#ff6a3d'; c.fillRect(-42, -5, 3, 8); c.restore();
    for (let i = 0; i < 26; i++) { c.fillStyle = ['#2a1a3e', '#4d3368', '#65447f'][i % 3]; const a = hash(i, 4) * 90 - 45; c.fillRect(x + a | 0, y - hash(i, 9) * 7 | 0, 4, 4); } LIGHTS.push({ x: x + 12, y: y - 20, r: 70, col: '#4ff0ff', a: 0.6 }, { x: x - 40, y: y - 6, r: 60, col: '#ff6a3d', a: 0.7, fl: 0.25 });
  },
  colossus(c, x, y) { // tête de colosse à demi enfouie
    const tex = hdTextures().brick; c.save(); c.beginPath(); c.moveTo(x - 46, y + 4); c.lineTo(x - 50, y - 50); c.quadraticCurveTo(x - 40, y - 98, x + 4, y - 100); c.quadraticCurveTo(x + 46, y - 96, x + 46, y - 46); c.lineTo(x + 40, y + 4); c.clip(); c.drawImage(tex, 0, 0, 100, 106, x - 52, y - 102, 100, 106);
    const gr = c.createLinearGradient(x - 50, 0, x + 48, 0); gr.addColorStop(0, 'rgba(255,220,230,0.2)'); gr.addColorStop(0.5, 'rgba(8,4,18,0.1)'); gr.addColorStop(1, 'rgba(8,4,18,0.8)'); c.fillStyle = gr; c.fillRect(x - 52, y - 102, 104, 108);
    c.fillStyle = '#140c1c'; c.fillRect(x - 36, y - 58, 26, 11); c.fillRect(x + 4, y - 58, 24, 11); c.fillRect(x - 26, y - 14, 44, 4); c.fillRect(x - 6, y - 46, 8, 20); c.fillStyle = 'rgba(255,220,220,0.3)'; c.fillRect(x - 38, y - 62, 30, 3); c.fillRect(x + 2, y - 62, 28, 3); c.fillStyle = '#ff8a3d'; c.fillRect(x - 27, y - 54, 8, 4); c.fillStyle = '#fff2b0'; c.fillRect(x - 25, y - 53, 4, 2); c.restore(); this.vines(c, x - 34, y - 92, 9); LIGHTS.push({ x: x - 23, y: y - 52, r: 60, col: '#ff8a3d', a: 0.8, fl: 0.15 });
  },
  machine(c, x, y) { const tex = hdTextures().metal; c.drawImage(tex, 0, 0, 64, 52, x - 32, y - 52, 64, 52); c.fillStyle = 'rgba(8,8,20,0.35)'; c.fillRect(x - 32, y - 52, 64, 52); c.fillStyle = '#0c0f1a'; c.fillRect(x - 24, y - 44, 28, 18); for (let i = 0; i < 5; i++) { c.fillStyle = i % 2 ? '#1a6a8a' : '#4ff0ff'; c.fillRect(x - 22, y - 42 + i * 3, 6 + hash(i, x | 0) * 16, 1); } for (let i = 0; i < 3; i++) { c.fillStyle = ['#ff3d6a', '#ffb43d', '#7dff8a'][i]; c.fillRect(x + 10 + i * 6, y - 42, 3, 3); } c.strokeStyle = '#0c0f1a'; c.lineWidth = 7; c.beginPath(); c.moveTo(x + 20, y - 52); c.quadraticCurveTo(x + 22, y - 84, x + 60, y - 84); c.stroke(); c.strokeStyle = '#465270'; c.lineWidth = 5; c.stroke(); c.strokeStyle = '#8fa0c4'; c.lineWidth = 1; c.stroke(); LIGHTS.push({ x: x - 10, y: y - 36, r: 80, col: '#4ff0ff', a: 0.7, fl: 0.12 }); },
  gear(c, x, y, r) { c.fillStyle = '#1b2030'; for (let i = 0; i < 12; i++) { c.save(); c.translate(x, y); c.rotate(i * Math.PI / 6); c.fillRect(-4, -r - 5, 8, 9); c.restore(); } c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.strokeStyle = '#333c52'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, r - 3, 0, 7); c.stroke(); c.beginPath(); c.arc(x, y, r * 0.45, 0, 7); c.stroke(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; c.beginPath(); c.moveTo(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45); c.lineTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4)); c.stroke(); } },
  pipe(c, x0, y, x1) { for (const [o, col] of [[0, '#0c0f1a'], [1, '#2b3348'], [2, '#617096'], [3, '#465270'], [5, '#222839'], [7, '#0c0f1a']]) { c.fillStyle = col; c.fillRect(x0, y + o, x1 - x0, o === 3 || o === 5 ? 2 : 1); } for (let x = x0 + 20; x < x1; x += 60) { c.fillStyle = '#0c0f1a'; c.fillRect(x, y - 2, 7, 12); c.fillStyle = '#617096'; c.fillRect(x + 1, y - 1, 2, 10); } },
  rubble(c, x, y, n = 8) { for (let i = 0; i < n; i++) { const w = 3 + hash(i, x | 0) * 8 | 0, X = x + (hash(x | 0, i) - 0.5) * n * 7 | 0; c.fillStyle = '#1c1424'; c.fillRect(X, y - w, w + 1, w); c.fillStyle = ['#4a3850', '#614b62', '#4d3368'][i % 3]; c.fillRect(X, y - w + 1, w, w - 1); c.fillStyle = '#9c8088'; c.fillRect(X, y - w + 1, w, 1); } },
};
function propsEmbers(c) { // accessoires du secteur 1, placés à la main
  const G = 38 * T;
  // 1. zone d'atterrissage
  PR.pod(c, 4.6 * T, G); PR.tree(c, 12 * T, G, 86); PR.lamp(c, 22 * T, G); PR.tree(c, 29.5 * T, G, 118, 1.25); PR.column(c, 36 * T, G, 74); PR.column(c, 39.5 * T, G, 46); PR.rubble(c, 38 * T, G, 12); PR.lamp(c, 43.5 * T, G, 46); PR.colossus(c, 55.5 * T, G);
  PR.shroom(c, 17 * T, 33 * T, 9); PR.shroom(c, 17.8 * T, 33 * T, 6, '#ffb43d'); PR.shroom(c, 33 * T, G, 11);
  // 2. ascension
  PR.arch(c, 66 * T, G, 92, 96); PR.tree(c, 74.5 * T, G, 130, 1.2); PR.lamp(c, 80 * T, G, 50); PR.arch(c, 88 * T, G, 110, 150); PR.crystal(c, 93.5 * T, G, 1.2); PR.rubble(c, 84 * T, G, 9); PR.column(c, 78 * T, G, 60);
  // 3. crête
  for (const [x, h] of [[102, 62], [107, 84], [113, 50], [135, 78], [143, 92], [153, 58], [162, 80]]) PR.column(c, x * T, 14 * T, h); PR.lamp(c, 118 * T, 14 * T); PR.lamp(c, 147 * T, 14 * T); PR.tree(c, 125 * T, 14 * T, 70, 0.9); PR.tree(c, 158 * T, 14 * T, 84); PR.arch(c, 110 * T, 14 * T, 74, 70);
  // caverne
  for (const [x, L] of [[109, 46], [121, 70], [133, 40], [150, 34], [164, 90]]) PR.hang(c, x * T, 17 * T, L);
  PR.crystal(c, 106 * T, G, 1.5); PR.crystal(c, 118 * T, G, 1, '#c07bff'); PR.crystal(c, 137.5 * T, G, 1.6); PR.crystal(c, 152 * T, 26 * T, 1.1, '#c07bff'); PR.crystal(c, 166 * T, G, 1.4);
  for (const [x, h] of [[111, 10], [113, 16], [124, 12], [126, 20], [135, 12], [162, 15], [163.5, 9]]) PR.shroom(c, x * T, G, h, hash(x | 0, 1) > 0.5 ? '#ff7ad0' : '#7dffb0'); PR.column(c, 116 * T, G, 120); PR.column(c, 129 * T, G, 160); PR.machine(c, 145 * T, 26 * T);
  for (const x of [105, 114, 124, 138, 157]) PR.vines(c, x * T, 17 * T, 7);
  FALLS.push({ x: 104.6 * T, y0: 17 * T, y1: G, w: 13 }, { x: 128.6 * T, y0: 17 * T, y1: G, w: 18 }); LIGHTS.push({ x: 129 * T, y: 34 * T, r: 110, col: '#5ac8ff', a: 0.6 }, { x: 105 * T, y: 34 * T, r: 90, col: '#5ac8ff', a: 0.5 });
  WATER.push({ x0: 104 * T, x1: 140 * T, y: G });
  // 4. champ d'aiguilles
  PR.tree(c, 172 * T, G, 100, 1.1); PR.lamp(c, 176.5 * T, G); PR.arch(c, 187 * T, G, 96, 80); PR.machine(c, 193 * T, G); PR.gear(c, 202 * T, 33 * T, 26); PR.column(c, 209 * T, G, 90); PR.colossus(c, 215.5 * T, G); PR.lamp(c, 221 * T, G, 52); PR.rubble(c, 211 * T, G, 10); PR.crystal(c, 200.5 * T, G, 1);
  // 5. fonderie, puis arène
  autoProps(c, [
    [3, 6, 3, (x, y, k) => PR.tree(c, x, y, 66 + k * 34, 0.9 + k * 0.2)], [2, 5, 3, (x, y, k) => PR.column(c, x, y, 46 + k * 34)], [1, 4, 2, (x, y) => PR.lamp(c, x, y)], [4, 5, 2, (x, y) => PR.machine(c, x, y)],
    [2, 3, 2, (x, y, k) => PR.crystal(c, x, y, 0.9 + k * 0.6, k > 0.5 ? '#c07bff' : undefined)], [6, 7, 1, (x, y, k) => PR.arch(c, x, y, 78, 62 + k * 16)], [3, 2, 2, (x, y) => PR.rubble(c, x, y, 8)],
  ], 228);
  const X0 = ARENA * T; for (let i = 0; i < 4; i++) { const x = X0 + 40 + i * 100; c.fillStyle = '#0a0b14'; c.beginPath(); c.arc(x, 29.5 * T, 27, 0, 7); c.fill(); const gr = c.createRadialGradient(x, 29.5 * T, 2, x, 29.5 * T, 24); gr.addColorStop(0, '#ffb45a'); gr.addColorStop(0.6, '#a8442a'); gr.addColorStop(1, '#3a1420'); c.fillStyle = gr; c.beginPath(); c.arc(x, 29.5 * T, 23, 0, 7); c.fill(); c.strokeStyle = '#0a0b14'; c.lineWidth = 4; for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x - 25, 28 * T + k * 14); c.lineTo(x + 25, 28 * T + k * 14); c.stroke(); } LIGHTS.push({ x, y: 29.5 * T, r: 95, col: '#ff8a4a', a: 0.5, fl: 0.05 }); }
  PR.pipe(c, X0 - 4 * T, 25.6 * T, X0 + 25 * T); PR.pipe(c, X0 - 4 * T, 35.4 * T, X0 + 25 * T); PR.gear(c, X0 + 90, 33 * T, 34); PR.gear(c, X0 + 320, 33 * T, 40); PR.gear(c, X0 + 272, 35.6 * T, 20);
}
function buildBack() { // murs de fond et accessoires
  backB = bands(paintBack);
}
function paintBack(c, x0, x1) { // rejoué pour chaque bande : lumières, eau et herbes repartent de zéro
  LIGHTS = []; WATER = []; FALLS = []; TUFTS = []; const tex = hdTextures();
  for (let y = 0; y < LH; y++) for (let x = x0; x < x1; x++) if (bgmap[y * LW + x]) {
    const m = x >= ARENA - 4 || inRoom(x) ? 'bgMetal' : ((TH === THEMES.ember && x < 66) || vnoise(x / 9, y / 7, 999, 2) > 0.58) ? 'bgBrick' : 'bgRock';
    c.drawImage(tex[m], x * T % 256, y * T % 256, T, T, x * T, y * T, T, T);
  }
  TH.art.props(c); roomBack(c); if (EXIT) { PR.gate(c, EXIT.x * T + 8, EXIT.gy * T); PR.lamp(c, (EXIT.x - 6) * T, EXIT.gy * T); } else if (TH !== THEMES.ember && !ship()) arenaBack(c);
  // touffes d'herbe au premier plan
  if (TH.art.tuft) for (let x = 0; x < ARENA - 4; x++) for (let y = 1; y < LH; y++) if (tget(x, y) === ROCK && tget(x, y - 1) === EMPTY && matAt(x, y) === 'rock' && hash(x, y * 3) > 0.45) TUFTS.push([x * T + hash(y, x) * 10, y * T, 4 + hash(x, y) * 7]);
  for (const l of LIGHTS) l.ph = hash(l.x | 0, l.y | 0) * 7;
  for (const e of CHECKS) LIGHTS.push({ x: e.tx * T + 8, y: e.ty * T - 8, r: 70, col: '#4f8cff', a: 0.4, ph: 0 });
}
// --- plans de fond : 6 profondeurs
const BN = 800, BH = 330;
const ridge = (base, waves, rough, sd) => x => base + waves.reduce((s, [k, a, p]) => s + Math.sin(x / BN * 6.28318 * k + p) * a, 0) - Math.abs(vnoise(x / 20, 0, 40, sd) - 0.5) * rough - vnoise(x / 5, 1, 160, sd) * rough * 0.2;
const hills = (f, cols, fog, depth, sd) => { const pal = cols.map(rgb), fg = rgb(fog); return paint(BN, BH, (x, y) => { const t = f(x); if (y < t) return null; const d = (y - t) / depth, sl = clamp((f(x + 3) - f(x - 3)) * 0.05, -0.35, 0.35); const v = 0.62 + sl - d * 0.35 + (vnoise(x / 7 + y / 9, y / 13, 114, sd) - 0.5) * 0.65; const p = pick(pal, clamp(v, 0, 0.99), x, y), k = clamp(d * 0.75 + bay(x, y) * 0.1, 0, 0.85); return [p[0] + (fg[0] - p[0]) * k, p[1] + (fg[1] - p[1]) * k, p[2] + (fg[2] - p[2]) * k]; }); };
let fogT = null;
const fogTex = () => fogT ||= paint(512, 80, (x, y) => { const v = (vnoise(x / 64, y / 26, 8, 1) * 0.65 + vnoise(x / 32, y / 13, 16, 2) * 0.35) * Math.sin(y / 80 * Math.PI); return [255, 255, 255, Math.max(0, v - 0.22) * 330 | 0]; });
const tint = (src, col) => { const t = mkc(src.width, src.height), x = t.getContext('2d'); x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, t.width, t.height); return t; };
const hdBackgrounds = () => TH.art.back ||= TH.art.bg();
function bgEmbers() {
  const N = BN, HH = BH, L = [];
  const skyP = ['#0a0720', '#150c33', '#241246', '#3f1a5a', '#682a68', '#9c3f68', '#d1605c', '#f59358', '#ffc978'].map(rgb);
  const skyC = skyBox((x, y) => { const v = Math.pow(Math.max(0, y) / 190, 1.25) + (vnoise(x / 60, y / 12, 99) - 0.5) * 0.13; return pick(skyP, clamp(v, 0, 0.999), x, y); });
  const c = skyC.getContext('2d'); for (let i = 0; i < 220; i++) { const y = hash(i, 2) * 133; c.fillStyle = `rgba(255,240,255,${0.25 + hash(i, 5) * 0.7})`; c.fillRect(hash(i, 1) * SKW | 0, y | 0, 1, 1); if (hash(i, 8) > 0.93) { c.fillStyle = 'rgba(200,220,255,0.5)'; c.fillRect((hash(i, 1) * SKW | 0) - 1, y | 0, 3, 1); c.fillRect(hash(i, 1) * SKW | 0, (y | 0) - 1, 1, 3); } }
  // géante annelée, avec bandes et terminateur
  const pp = ['#2a1240', '#5a2358', '#93406a', '#cc6a6e', '#f2a27a', '#ffd9a8'].map(rgb), pl = paint(180, 130, (x, y) => { const dx = x - 90, dy = y - 62, r = Math.hypot(dx, dy); if (r > 46) return null; const v = 0.62 - (dx * 0.5 + dy * 0.72) / 78 - Math.pow(r / 46, 6) * 0.3 + Math.sin(dy * 0.42 + dx * 0.05 + vnoise(x / 9, y / 4, 99) * 3) * 0.08; return pick(pp, clamp(v, 0, 0.99), x, y); });
  const pc = pl.getContext('2d'); for (let k = 0; k < 5; k++) { pc.strokeStyle = ['rgba(255,214,180,0.85)', 'rgba(210,140,150,0.6)', 'rgba(255,230,200,0.7)', 'rgba(150,90,130,0.5)', 'rgba(255,200,170,0.4)'][k]; pc.lineWidth = 1.6; pc.beginPath(); pc.ellipse(90, 62, 62 + k * 4, 11 + k * 1.1, -0.22, -0.25, Math.PI + 0.25); pc.stroke(); }
  // nuages
  const cl = paint(N, 120, (x, y) => { const v = vnoise(x / 50, y / 14, 16, 3) * 0.6 + vnoise(x / 20, y / 7, 40, 5) * 0.4 - Math.abs(y - 60) / 95; if (v < 0.27 + bay(x, y) * 0.05) return null; return v > 0.42 ? [255, 176, 140, 150] : v > 0.34 ? [214, 108, 120, 130] : [130, 60, 110, 110]; });
  L.push({ c: cl, f: 0.05, y: 60, fy: 0.02, drift: 4 });
  // montagnes et volcan
  const mt = ridge(122, [[2, 13, 1], [5, 8, 2]], 62, 11), vol = x => { const d = Math.abs(x - 560); return d < 150 ? Math.min(mt(x), 62 + Math.max(0, d - 15) * 0.72 + vnoise(x / 6, 3, 133, 2) * 5) : mt(x); };
  const m1 = hills(vol, ['#2b1546', '#44204f', '#6a2f5c', '#93466a'], '#a8506a', 170, 1), mc = m1.getContext('2d');
  for (const [o, sg] of [[-4, -0.35], [5, 0.3], [0, 0.05]]) { let x = 560 + o; for (let y = 64; y < 150; y++) { x += sg + (vnoise(y / 6, o + 9, 99) - 0.5) * 1.6; mc.fillStyle = y < 90 ? '#ffe08a' : y < 120 ? '#ff8a3d' : '#d1402e'; mc.fillRect(x | 0, y, y < 100 ? 3 : 2, 1); } }
  const vg = mc.createRadialGradient(560, 62, 2, 560, 62, 60); vg.addColorStop(0, 'rgba(255,170,80,0.75)'); vg.addColorStop(1, 'rgba(255,90,60,0)'); mc.fillStyle = vg; mc.fillRect(490, 0, 140, 125); L.push({ c: m1, f: 0.1, y: 20, fy: 0.04 });
  // cité en ruine
  const city = mkc(N, HH), cc = city.getContext('2d'); for (let i = 0; i < 34; i++) { const x = i * 24 + hash(i, 3) * 12 | 0, w = 12 + hash(i, 5) * 20 | 0, h = 26 + hash(i, 7) * 78 | 0, top = 190 - h; cc.fillStyle = i % 3 ? '#32174a' : '#3d1d52'; cc.fillRect(x, top, w, HH); cc.fillStyle = '#7a3a68'; cc.fillRect(x + w - 1, top, 1, h + 20); for (let k = 0; k < w; k++) { const b = hash(k >> 1, i) * 9 | 0; cc.clearRect(x + k, top, 1, b); } if (hash(i, 9) > 0.6) { cc.fillStyle = '#3d1d52'; cc.beginPath(); cc.arc(x + w / 2, top + 10, w * 0.7, Math.PI, 0); cc.fill(); cc.fillRect(x + w / 2 - 1, top - w * 0.7 - 6, 2, 20); } for (let k = 0; k < h / 9; k++) for (let q = 3; q < w - 3; q += 5) if (hash(i * 31 + k, q) > 0.8) { cc.fillStyle = hash(k, q) > 0.5 ? '#ffb45a' : '#ff7a6a'; cc.fillRect(x + q, top + 14 + k * 9, 2, 3); } }
  cc.fillStyle = 'rgba(168,80,106,0.35)'; cc.fillRect(0, 170, N, HH); L.push({ c: city, f: 0.18, y: 18, fy: 0.07 });
  L.push({ c: hills(ridge(178, [[3, 11, 4], [7, 5, 1]], 34, 7), ['#1f1038', '#2e1748', '#45215a', '#63306a'], '#4a2050', 130, 6), f: 0.28, y: 16, fy: 0.1 });
  // forêt luminescente
  const wood = hills(ridge(212, [[4, 7, 2], [9, 4, 5]], 12, 21), ['#140b28', '#1d1036', '#291745', '#371f52'], '#1a0e30', 90, 8), wc = wood.getContext('2d');
  for (let i = 0; i < 15; i++) { const x = 30 + i * 52 + hash(i, 2) * 18 | 0, h = 56 + hash(i, 4) * 62 | 0; wc.fillStyle = '#160c2a'; for (let j = 0; j < h; j++) wc.fillRect(x + Math.sin(j * 0.05 + i) * 5 - 2 | 0, 218 - j, 4 + (j < 10 ? (10 - j) / 2 : 0), 1); const tx = x + Math.sin(h * 0.05 + i) * 5 | 0; for (let k = 0; k < 6; k++) PR.blob(wc, tx + Math.cos(k * 1.3 + i) * 15 | 0, 218 - h + Math.sin(k * 2 + i) * 9 | 0, 9 + (hash(k, i) * 6 | 0), ['#160f33', '#1b2248', '#20405e', '#2c6a74'], 0.7); }
  L.push({ c: wood, f: 0.42, y: 8, fy: 0.16 });
  // premier plan flou
  const fr = mkc(1200, 120), fc = fr.getContext('2d'); fc.filter = 'blur(2.2px)'; fc.fillStyle = '#07040f'; for (let i = 0; i < 26; i++) { const x = i * 46 + hash(i, 6) * 26, h = 20 + hash(i, 8) * 46; for (let k = -4; k <= 4; k++) { fc.beginPath(); fc.moveTo(x + k * 2, 124); fc.quadraticCurveTo(x + k * 5, 120 - h, x + k * 11, 126 - h * (1 - Math.abs(k) * 0.09)); fc.lineTo(x + k * 2 + 5, 124); fc.fill(); } }
  return { sky: skyC, planet: pl, L, front: fr, fogA: tint(fogTex(), '#c86a86'), fogB: tint(fogTex(), '#5a8ad0') };
}
function tileX(ctx, c, off, y, q = Math.round) { const w = c.width; let x = VL - ((((off + VL) % w) + w) % w); for (; x < VR; x += w) ctx.drawImage(c, q(x), q(y)); }
function drawBackgroundHD(cx, cy, g, q) { // q : arrondi des positions (pixel du jeu, ou pixel de l'écran sur l'accueil)
  const B = hdBackgrounds(); g.drawImage(B.sky, -MARGX, -MARGY); g.drawImage(B.planet, q(210 - cx * 0.012), q(-6 + (400 - cy) * 0.015));
  B.L.forEach((l, i) => {
    tileX(g, l.c, cx * l.f + (l.drift || 0) * clock, l.y - 30 + (400 - cy) * l.fy, q);
    if (i === 1 || i === 3) { g.globalAlpha = 0.5; tileX(g, B.fogA, cx * (l.f + 0.04) + clock * (6 + i * 3), 112 + i * 12 + (400 - cy) * l.fy, q); g.globalAlpha = 1; }
  });
}

// ---------------------------------------------------------------- directions artistiques des secteurs
// chaque thème fournit ses textures, sa couverture de sol, sa lumière ambiante, ses accessoires et ses plans de fond
THEMES.ember.art = {
  rock: ['#1a1028', '#2a1a3e', '#3b2654', '#4d3368', '#65447f', '#80598f'], brick: ['#1c1424', '#33263c', '#4a3850', '#614b62', '#7d6374', '#9c8088'], metal: ['#12141f', '#222839', '#333c52', '#465270', '#617096', '#8fa0c4'],
  bgRock: ['#1c1434', '#2c2150', '#3b2d66', '#4a3a7a', '#5d4a90'], bgBrick: ['#1e162e', '#332648', '#46355c', '#584570', '#6c5784'], bgMetal: ['#10121e', '#1e2334', '#2b3248', '#39425e', '#4e5b80'],
  top: ['#12524f', '#1f8f86', '#3fe0c5', '#b6fff0'], style: 'moss', tuft: ['#17736c', '#2aa595', '#b6fff0'], vine: ['#17635f', '#35b39a'],
  amb: [240, 218, 238], cave: [104, 98, 150], arena: [118, 102, 140], props: c => propsEmbers(c), bg: () => bgEmbers(),
};
THEMES.frost.art = {
  rock: ['#0e1a30', '#182a48', '#234066', '#325a88', '#4a7eb0', '#7ab0d8'], brick: ['#101a2c', '#22344e', '#33496a', '#46628a', '#6484ac', '#9ab8d6'], metal: ['#0f1624', '#1e2c42', '#2f435f', '#436080', '#6488aa', '#a0c4e0'],
  bgRock: ['#101c38', '#182a50', '#213a68', '#2c4a80', '#3c6098'], bgBrick: ['#121c34', '#1f2e4e', '#2c3f66', '#3a5280', '#4c689a'], bgMetal: ['#0e1524', '#18243a', '#243552', '#31486c', '#456490'],
  top: ['#5a86b8', '#b8dcf4', '#f4fcff', '#ffffff'], style: 'snow', tuft: ['#6a9ac8', '#a8d4f0', '#ffffff'], vine: ['#4a7eb0', '#c8ecff'],
  amb: [212, 230, 250], cave: [92, 118, 168], arena: [104, 124, 158], bg: () => bgFrost(),
  props: c => autoProps(c, [
    [3, 7, 3, (x, y, k) => PR.pine(c, x, y, 58 + k * 44)], [2, 5, 3, (x, y, k) => PR.pine(c, x, y, 34 + k * 24)], [2, 3, 3, (x, y, k) => PR.crystal(c, x, y, 0.9 + k * 0.8, k > 0.5 ? '#7fd8ff' : '#9fa8ff')],
    [2, 5, 2, (x, y, k) => PR.column(c, x, y, 40 + k * 34)], [5, 6, 2, (x, y) => PR.frozen(c, x, y)], [1, 4, 2, (x, y) => PR.lamp(c, x, y, 42)], [7, 9, 1, (x, y, k) => PR.arch(c, x, y, 78, 60 + k * 20)], [3, 2, 2, (x, y) => PR.rubble(c, x, y, 7)],
  ]),
};
THEMES.forge.art = {
  rock: ['#160808', '#2a100c', '#431a12', '#602818', '#864024', '#b0643a'], brick: ['#170a08', '#30160f', '#4a2418', '#683624', '#8c5036', '#b87a54'], metal: ['#14100f', '#2a211e', '#40332d', '#5a4a40', '#7e6a5a', '#b09a84'],
  bgRock: ['#1c0c0a', '#2e1410', '#431e16', '#58291d', '#703828'], bgBrick: ['#1c0d0a', '#311811', '#482419', '#5e3222', '#78442e'], bgMetal: ['#14100f', '#231b18', '#352924', '#483932', '#5f4d42'],
  top: ['#24100c', '#5a2a1c', '#8a4a30', '#ffb45a'], style: 'crust', tuft: null, vine: ['#3a2a24', '#7e6a5a'],
  amb: [246, 206, 184], cave: [150, 96, 84], arena: [146, 104, 92], bg: () => bgForge(),
  props: c => autoProps(c, [
    [4, 6, 3, (x, y) => PR.furnace(c, x, y)], [3, 7, 3, (x, y, k) => PR.tank(c, x, y, 62 + k * 34)], [4, 5, 2, (x, y) => PR.machine(c, x, y)], [1, 4, 2, (x, y) => PR.lamp(c, x, y, 40)],
    [5, 7, 2, (x, y, k) => PR.gear(c, x, y - 26, 26 + k * 12)], [6, 9, 2, (x, y) => PR.crucible(c, x, y)], [2, 6, 2, (x, y, k) => PR.column(c, x, y, 50 + k * 34, k > 0.5)], [3, 2, 2, (x, y) => PR.rubble(c, x, y, 7)],
  ]),
};
THEMES.nexus.art = {
  rock: ['#0a0818', '#15112e', '#211a48', '#2f2666', '#473a92', '#6e5cc8'], brick: ['#0c0a1c', '#1c1838', '#2c2654', '#3e3672', '#5a4e9a', '#8a7cd0'], metal: ['#0c0c1c', '#1a1a34', '#28284e', '#3a3a6c', '#5656a0', '#9090e0'],
  bgRock: ['#100c26', '#1a143c', '#251c54', '#31266c', '#413488'], bgBrick: ['#0e0c22', '#181638', '#23204e', '#2e2a66', '#3e3884'], bgMetal: ['#0c0a1c', '#17142e', '#221e42', '#2e2858', '#403a78'],
  top: ['#3a1050', '#8a2f9e', '#ff4fd8', '#ffd8ff'], style: 'neon', panel: true, tuft: null, vine: ['#3a2a7a', '#4ff0ff'],
  amb: [218, 204, 248], cave: [104, 88, 164], arena: [112, 94, 162], bg: () => bgNexus(),
  props: c => autoProps(c, [
    [2, 6, 3, (x, y, k) => PR.pylon(c, x, y, 56 + k * 36, k > 0.5 ? '#4ff0ff' : '#ff4fd8')], [4, 5, 3, (x, y) => PR.server(c, x, y)], [4, 6, 2, (x, y, k) => PR.holo(c, x, y, k > 0.5 ? '#4ff0ff' : '#ff4fd8', k)], [2, 3, 2, (x, y, k) => PR.crystal(c, x, y, 0.9 + k * 0.6, '#c07bff')],
    [6, 8, 2, (x, y) => PR.gate(c, x, y)], [2, 6, 1, (x, y, k) => PR.column(c, x, y, 50 + k * 30, false)], [4, 5, 1, (x, y) => PR.machine(c, x, y)],
  ]),
};
Object.assign(PR, {
  pine(c, x, y, h) { // sapin enneigé
    c.fillStyle = '#1a2438'; c.fillRect(x - 2, y - h * 0.3, 5, h * 0.3); const n = Math.max(3, Math.round(h / 16));
    for (let i = 0; i < n; i++) { const y0 = y - h * 0.16 - i * (h * 0.84 / n), w = (1 - i / n) * h * 0.34 + 4, hh = h * 1.15 / n + 4; for (let j = 0; j < hh; j++) { const q = w * (1 - j / hh); for (let k = -q; k <= q; k++) { const s = hash((x + k) | 0, (y0 - j) | 0), snow = j > hh * 0.25 + s * 5 && k < q * 0.5 && s > 0.25; c.fillStyle = snow ? (s > 0.6 ? '#f4fcff' : '#b8dcf4') : k > q * 0.3 ? '#0f2a40' : s > 0.5 ? '#1f5068' : '#183f56'; c.fillRect(x + k | 0, y0 - j | 0, 1, 1); } } }
  },
  frozen(c, x, y) { // machine de guerre prise dans la glace
    const pts = [[-34, 0], [-38, -40], [-22, -66], [4, -74], [30, -58], [38, -26], [34, 0]]; c.beginPath(); pts.forEach(([a, b]) => c.lineTo(x + a, y + b)); c.closePath(); c.save(); c.clip(); c.fillStyle = '#2a5a8a'; c.fillRect(x - 40, y - 76, 80, 76);
    c.fillStyle = '#122844'; c.fillRect(x - 16, y - 46, 32, 26); c.fillRect(x - 9, y - 60, 18, 13); c.fillRect(x - 27, y - 44, 9, 32); c.fillRect(x + 18, y - 44, 9, 32); c.fillRect(x - 13, y - 20, 9, 20); c.fillRect(x + 4, y - 20, 9, 20); c.fillStyle = '#ff6a7a'; c.fillRect(x - 5, y - 55, 10, 3);
    const gr = c.createLinearGradient(x - 40, y - 70, x + 40, y); gr.addColorStop(0, 'rgba(230,250,255,0.6)'); gr.addColorStop(0.4, 'rgba(140,210,250,0.28)'); gr.addColorStop(1, 'rgba(40,90,150,0.5)'); c.fillStyle = gr; c.fillRect(x - 40, y - 76, 80, 76); c.fillStyle = 'rgba(255,255,255,0.45)'; for (const [a, b, l] of [[-28, -50, 26], [-20, -58, 16], [12, -52, 34], [22, -40, 18]]) for (let i = 0; i < l; i++) c.fillRect(x + a + (i >> 1), y + b + i, 1, 1); c.restore();
    c.strokeStyle = '#c8ecff'; c.lineWidth = 1; c.beginPath(); pts.slice(0, 5).forEach(([a, b]) => c.lineTo(x + a, y + b)); c.stroke(); LIGHTS.push({ x, y: y - 40, r: 90, col: '#7fd8ff', a: 0.55, fl: 0.05 });
  },
  furnace(c, x, y) {
    c.drawImage(hdTextures().brick, 0, 0, 60, 70, x - 30, y - 70, 60, 70); c.fillStyle = 'rgba(10,2,0,0.3)'; c.fillRect(x + 8, y - 70, 22, 70); c.fillStyle = '#b87a54'; c.fillRect(x - 30, y - 70, 60, 1); c.fillStyle = '#1a0a08'; c.fillRect(x - 34, y - 74, 68, 5); c.fillRect(x - 10, y - 96, 20, 24); c.fillStyle = '#5a4a40'; c.fillRect(x - 8, y - 94, 4, 20);
    c.fillStyle = '#0c0403'; c.beginPath(); c.arc(x, y - 28, 20, Math.PI, 0); c.lineTo(x + 20, y - 4); c.lineTo(x - 20, y - 4); c.fill(); const gr = c.createLinearGradient(0, y - 46, 0, y - 4); gr.addColorStop(0, '#a02a10'); gr.addColorStop(0.6, '#ff8a2a'); gr.addColorStop(1, '#fff0a8'); c.fillStyle = gr; c.beginPath(); c.arc(x, y - 27, 16, Math.PI, 0); c.lineTo(x + 16, y - 6); c.lineTo(x - 16, y - 6); c.fill(); c.fillStyle = '#1a0a08'; for (let i = -2; i <= 2; i++) c.fillRect(x + i * 7 - 1, y - 44, 2, 40); c.fillRect(x - 18, y - 24, 36, 2); LIGHTS.push({ x, y: y - 22, r: 130, col: '#ff8a3a', a: 0.95, fl: 0.18 });
  },
  tank(c, x, y, h) {
    const gr = c.createLinearGradient(x - 20, 0, x + 20, 0); gr.addColorStop(0, '#3a2a24'); gr.addColorStop(0.3, '#a08470'); gr.addColorStop(0.5, '#7e6253'); gr.addColorStop(1, '#1a100d'); c.fillStyle = '#120806'; c.fillRect(x - 21, y - h - 1, 42, h + 1); c.fillStyle = gr; c.fillRect(x - 20, y - h, 40, h - 4); c.beginPath(); c.ellipse(x, y - h, 20, 8, 0, Math.PI, 0); c.fill();
    for (let j = 14; j < h - 6; j += 20) { c.fillStyle = 'rgba(15,5,3,0.65)'; c.fillRect(x - 20, y - j, 40, 3); c.fillStyle = 'rgba(255,220,190,0.3)'; c.fillRect(x - 20, y - j - 1, 40, 1); for (let i = 0; i < 5; i++) { c.fillStyle = '#d0b498'; c.fillRect(x - 17 + i * 8, y - j + 1, 1, 1); } } for (let i = 0; i < 22; i++) { c.fillStyle = 'rgba(120,40,16,0.5)'; c.fillRect(x - 18 + hash(i, x | 0) * 34 | 0, y - h + 6 + hash(i, 7) * (h - 24) | 0, 2, 3 + hash(i, 9) * 9 | 0); }
    c.fillStyle = '#120806'; c.beginPath(); c.arc(x - 4, y - h * 0.6, 7, 0, 7); c.fill(); c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(x - 4, y - h * 0.6, 5, 0, 7); c.fill(); c.fillStyle = '#a02a10'; c.fillRect(x - 4, y - h * 0.6 - 4 | 0, 1, 5); LIGHTS.push({ x: x - 4, y: y - h * 0.6, r: 50, col: '#ffb45a', a: 0.6 });
  },
  crucible(c, x, y) { // creuset qui verse du métal en fusion
    c.fillStyle = '#120806'; c.fillRect(x - 44, y - 126, 6, 126); c.fillRect(x - 44, y - 126, 62, 6); c.fillStyle = '#5a4a40'; c.fillRect(x - 43, y - 125, 2, 125); c.fillRect(x - 43, y - 125, 60, 1); for (let j = 0; j < 20; j += 3) { c.fillStyle = '#7e6a5a'; c.fillRect(x + 6 - (j % 2), y - 120 + j, 2, 2); }
    c.fillStyle = '#120806'; c.beginPath(); c.moveTo(x - 16, y - 100); c.lineTo(x + 28, y - 100); c.lineTo(x + 20, y - 70); c.lineTo(x - 8, y - 70); c.fill(); c.fillStyle = '#5a4a40'; c.beginPath(); c.moveTo(x - 13, y - 98); c.lineTo(x + 25, y - 98); c.lineTo(x + 18, y - 72); c.lineTo(x - 6, y - 72); c.fill(); c.fillStyle = '#ffd36b'; c.fillRect(x - 13, y - 100, 38, 3);
    c.fillStyle = '#120806'; c.fillRect(x - 34, y - 14, 38, 14); c.fillStyle = '#40332d'; c.fillRect(x - 33, y - 12, 36, 12); c.fillStyle = '#ffb43d'; c.fillRect(x - 32, y - 14, 34, 3); FALLS.push({ x: x - 18, y0: y - 99, y1: y - 12, w: 5, pal: ['rgba(255,120,30,0.9)', '#ffb43d', '#fff2b0'] }); LIGHTS.push({ x: x - 14, y: y - 50, r: 120, col: '#ff8a3a', a: 0.9, fl: 0.12 });
  },
  pylon(c, x, y, h, col) {
    c.fillStyle = '#070512'; c.beginPath(); c.moveTo(x - 12, y); c.lineTo(x - 6, y - h); c.lineTo(x, y - h - 12); c.lineTo(x + 6, y - h); c.lineTo(x + 12, y); c.fill(); c.fillStyle = '#2c2654'; c.beginPath(); c.moveTo(x - 10, y); c.lineTo(x - 5, y - h); c.lineTo(x, y - h - 9); c.lineTo(x, y); c.fill(); c.fillStyle = '#1a1638'; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h - 9); c.lineTo(x + 5, y - h); c.lineTo(x + 10, y); c.fill();
    c.fillStyle = col; c.fillRect(x - 1, y - h + 4, 2, h - 14); for (let j = 10; j < h - 8; j += 9) { c.fillRect(x - 4, y - j, 3, 1); c.fillRect(x + 1, y - j - 4, 3, 1); } c.fillStyle = '#fff'; c.fillRect(x - 1, y - h - 6, 2, 5); LIGHTS.push({ x, y: y - h * 0.7, r: 100, col, a: 0.75, fl: 0.06 });
  },
  server(c, x, y) {
    for (const o of [-22, 0, 22]) { const X = x + o - 10; c.fillStyle = '#070512'; c.fillRect(X, y - 58, 20, 58); c.fillStyle = '#28284e'; c.fillRect(X + 1, y - 57, 18, 56); c.fillStyle = '#5656a0'; c.fillRect(X + 1, y - 57, 18, 1); c.fillRect(X + 1, y - 57, 1, 56); for (let j = 0; j < 9; j++) { c.fillStyle = '#0c0c1c'; c.fillRect(X + 3, y - 53 + j * 6, 14, 4); for (let i = 0; i < 4; i++) { const q = hash(X + i, j); c.fillStyle = q > 0.75 ? '#ff4fd8' : q > 0.4 ? '#4ff0ff' : '#2a2a5a'; c.fillRect(X + 4 + i * 3, y - 52 + j * 6, 2, 1); } } } LIGHTS.push({ x, y: y - 30, r: 85, col: '#4ff0ff', a: 0.6, fl: 0.15 });
  },
  holo(c, x, y, col, k) { // panneau holographique
    c.fillStyle = '#070512'; c.fillRect(x - 12, y - 6, 24, 6); c.fillStyle = '#5656a0'; c.fillRect(x - 11, y - 6, 22, 1); c.save(); c.globalAlpha = 0.16; c.fillStyle = col; c.beginPath(); c.moveTo(x - 8, y - 6); c.lineTo(x - 30, y - 34); c.lineTo(x + 30, y - 34); c.lineTo(x + 8, y - 6); c.fill(); c.globalAlpha = 0.28; c.fillRect(x - 30, y - 74, 60, 42); c.globalAlpha = 0.9; c.fillRect(x - 30, y - 74, 60, 1); c.fillRect(x - 30, y - 33, 60, 1);
    if (k > 0.5) { c.lineWidth = 1; c.strokeStyle = col; c.beginPath(); c.arc(x, y - 53, 14, 0, 7); c.moveTo(x - 14, y - 53); c.lineTo(x + 14, y - 53); c.ellipse(x, y - 53, 6, 14, 0, 0, 7); c.stroke(); } else for (let i = 0; i < 9; i++) { const h = 5 + hash(i, x | 0) * 26 | 0; c.fillRect(x - 25 + i * 6, y - 37 - h, 4, h); }
    c.restore(); LIGHTS.push({ x, y: y - 52, r: 90, col, a: 0.65, fl: 0.12 });
  },
  gate(c, x, y) { // portail circulaire
    c.lineWidth = 11; c.strokeStyle = '#070512'; c.beginPath(); c.arc(x, y - 46, 40, 2.1, 7.32); c.stroke(); c.lineWidth = 7; c.strokeStyle = '#3e3672'; c.stroke(); c.lineWidth = 2; c.strokeStyle = '#8a7cd0'; c.beginPath(); c.arc(x, y - 46, 43, 3, 5.2); c.stroke(); const gr = c.createRadialGradient(x, y - 46, 2, x, y - 46, 34); gr.addColorStop(0, 'rgba(255,216,255,0.9)'); gr.addColorStop(0.4, 'rgba(192,79,216,0.55)'); gr.addColorStop(1, 'rgba(60,20,120,0.25)'); c.fillStyle = gr; c.beginPath(); c.arc(x, y - 46, 35, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,200,255,0.5)'; c.lineWidth = 1; for (let i = 0; i < 3; i++) { c.beginPath(); for (let a = 0; a < 5; a += 0.2) c.lineTo(x + Math.cos(a + i * 2.1) * a * 6.4, y - 46 + Math.sin(a + i * 2.1) * a * 6.4); c.stroke(); } for (let i = 0; i < 8; i++) { const a = 2.3 + i * 0.7; c.fillStyle = i % 2 ? '#4ff0ff' : '#ff4fd8'; c.fillRect(x + Math.cos(a) * 40 - 1 | 0, y - 46 + Math.sin(a) * 40 - 1 | 0, 3, 3); } c.fillStyle = '#070512'; c.fillRect(x - 30, y - 8, 60, 8); c.fillStyle = '#3e3672'; c.fillRect(x - 29, y - 7, 58, 3); LIGHTS.push({ x, y: y - 46, r: 125, col: '#d060f0', a: 0.85, fl: 0.08 });
  },
});
// place les accessoires sur les portions de sol assez longues et assez dégagées : [largeur, hauteur libre, poids, dessin]
function autoProps(c, list, from = 1) {
  let base = 43, x1 = ARENA - 5; // rangée sous le parcours ; plus bas pour les galeries profondes
  const gyAt = x => { if (base < 44 && inRoom(x) || !isSolid(tget(x, base))) return -1; let y = base; while (y > 0 && isSolid(tget(x, y))) y--; return y + 1; };
  const room = (x, y) => { let n = 0; while (y - 1 - n > 0 && !isSolid(tget(x, y - 1 - n))) n++; return n; };
  let x = from, last = null; const fill = () => { while (x < x1) {
    const y = gyAt(x); let n = 0; while (x + n < x1 && gyAt(x + n) === y && !isHazard(tget(x + n, y - 1)) && tget(x + n, y) !== BREAK) n++;
    if (!n || y < 0) { x += n || 1; continue; }
    let q = x + 0.5; while (q < x + n - 1) {
      const left = x + n - q, fit = list.filter(p => { if (p === last || p[0] > left) return false; for (let i = 0; i < p[0]; i++) if (room(Math.floor(q + i), y) < p[1]) return false; return true; });
      if (!fit.length) { q += 1; continue; }
      let r = hash(q * 7 | 0, y * 3 + LW) * fit.reduce((s, p) => s + p[2], 0), it = fit[0]; for (const p of fit) { r -= p[2]; if (r <= 0) { it = p; break; } }
      it[3](Math.round((q + it[0] / 2) * T), y * T, hash(q * 13 | 0, y + 5)); last = it; q += it[0] + 0.6 + hash(q * 3 | 0, y) * 2.6;
    }
    x += n;
  } };
  fill(); for (const q of DEEPS) { if (q.sky) { for (const [X, Y, w] of q.boxes) for (let i = X + 7; i < X + w - 3; i += 12) if (tget(i, Y + 8) === ROCK && !tget(i, Y + 7)) PR.lamp(c, i * T + 8, (Y + 8) * T, 40); continue; } base = LH - 1; x = q.x + 5; x1 = q.x + q.w - 5; fill(); for (let X = q.x + 9; X < x1; X += 13) { const y = gyAt(X); if (y > 48 && room(X, y) > 4 && !isHazard(tget(X, y - 1))) PR.lamp(c, X * T + 8, y * T, 40); } }
  for (let X = 1; X < ARENA - 6; X++) for (let Y = X > from ? 1 : 46; Y < LH - 3; Y++) if (isSolid(tget(X, Y)) && !isSolid(tget(X, Y + 1)) && bgmap[(Y + 1) * LW + X] && hash(X, Y) > 0.72) { if (hash(Y, X) > 0.5) PR.hang(c, X * T + 8, (Y + 1) * T, 10 + hash(X, 3) * 14); else PR.vines(c, X * T, (Y + 1) * T, 3); }
  for (let X = 0; X < ARENA; X++) for (let Y = X >= from - 1 ? 0 : 46; Y < LH; Y++) { // glace réfléchissante et lave lumineuse
    const t = tget(X, Y); if (t === ICE && tget(X - 1, Y) !== ICE) { let n = 1; while (tget(X + n, Y) === ICE) n++; WATER.push({ x0: X * T, x1: (X + n) * T, y: Y * T, ice: true }); }
    if (t === LAVA && X % 3 === 1) LIGHTS.push({ x: X * T + 8, y: Y * T - 4, r: 95, col: '#ff7a2a', a: 0.8, fl: 0.1 });
  }
}
function roomBack(c) { // salle du mini-boss : poutres, hublots et bandes de danger
  if (!ROOM) return; const x0 = ROOM.x0 * T, x1 = ROOM.x1 * T, y1 = ROOM.gy * T, y0 = y1 - 10 * T, col = LV.boss.eye[0];
  for (let i = 0; i < 3; i++) { const x = x0 + 62 + i * 114, y = y0 + 58; c.fillStyle = '#0a0b14'; c.beginPath(); c.arc(x, y, 25, 0, 7); c.fill(); c.globalAlpha = 0.45; c.fillStyle = col; c.beginPath(); c.arc(x, y, 20, 0, 7); c.fill(); c.globalAlpha = 1; c.strokeStyle = '#0a0b14'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 20, y); c.lineTo(x + 20, y); c.moveTo(x, y - 20); c.lineTo(x, y + 20); c.stroke(); LIGHTS.push({ x, y, r: 95, col, a: 0.6, fl: 0.05 }); }
  PR.pipe(c, x0, y0 + 8, x1); PR.gear(c, x0 + 118, y1 - 34, 22); PR.gear(c, x0 + 234, y1 - 34, 22);
  for (let x = x0; x < x1; x += 12) { c.fillStyle = '#ffb43d'; c.beginPath(); c.moveTo(x, y1 - 5); c.lineTo(x + 6, y1 - 5); c.lineTo(x + 2, y1); c.lineTo(x - 4, y1); c.fill(); }
}
function arenaBack(c) { // mur du fond de l'arène, selon le thème
  const X0 = ARENA * T, y = 29.5 * T;
  for (let i = 0; i < 4; i++) {
    const x = X0 + 40 + i * 100;
    if (TH === THEMES.frost) { c.fillStyle = '#081020'; c.fillRect(x - 24, 26.4 * T, 48, 112); const gr = c.createLinearGradient(0, 26 * T, 0, 33 * T); gr.addColorStop(0, '#16406a'); gr.addColorStop(1, '#8fe0ff'); c.fillStyle = gr; c.fillRect(x - 21, 26.6 * T, 42, 106); PR.crystal(c, x, 33.2 * T, 1.5, '#7fd8ff'); }
    else if (TH === THEMES.tide) PR.porthole(c, x, 32.5 * T, 34);
    else if (TH === THEMES.forge) { PR.furnace(c, x, 38 * T); PR.tank(c, x + 50, 38 * T, 92); }
    else { c.fillStyle = '#070512'; c.beginPath(); for (let k = 0; k < 6; k++) c.lineTo(x + Math.cos(k * Math.PI / 3) * 30, y + Math.sin(k * Math.PI / 3) * 30); c.fill(); c.strokeStyle = i % 2 ? '#4ff0ff' : '#ff4fd8'; c.lineWidth = 2; for (const r of [25, 16, 7]) { c.beginPath(); for (let k = 0; k <= 6; k++) c.lineTo(x + Math.cos(k * Math.PI / 3) * r, y + Math.sin(k * Math.PI / 3) * r); c.stroke(); } LIGHTS.push({ x, y, r: 100, col: c.strokeStyle, a: 0.6, fl: 0.08 }); for (let k = 0; k < 5; k++) { c.fillStyle = k % 2 ? '#4ff0ff' : '#ff4fd8'; c.globalAlpha = 0.5; c.fillRect(x + 46 + k * 3, 26 * T, 1, 190 - k * 12); c.globalAlpha = 1; } }
  }
  PR.pipe(c, (ARENA - 4) * T, 25.4 * T, (ARENA + 25) * T);
}

// ---------------------------------------------------------------- plans de fond des secteurs 2 à 4
const skyPaint = (cols, k, stars, extra) => { const pal = cols.map(rgb), s = skyBox((x, y) => { let v = Math.pow(Math.max(0, y) / 200, k) + (vnoise(x / 60, y / 12, 99) - 0.5) * 0.13; const p = pick(pal, clamp(v, 0, 0.999), x, y); return extra ? extra(p, x, y) : p; }), c = s.getContext('2d'); for (let i = 0; i < stars * 1.7; i++) { c.fillStyle = `rgba(240,245,255,${0.25 + hash(i, 5) * 0.7})`; c.fillRect(hash(i, 1) * SKW | 0, hash(i, 2) * 148 | 0, 1, 1); } return s; };
const orb = (cols, r, band) => { const pal = cols.map(rgb); return paint(180, 130, (x, y) => { const dx = x - 90, dy = y - 62, d = Math.hypot(dx, dy); if (d > r) return null; return pick(pal, clamp(0.62 - (dx * 0.5 + dy * 0.72) / (r * 1.7) - Math.pow(d / r, 6) * 0.3 + (vnoise(x / 9, y / 9, 99) - 0.5) * band, 0, 0.99), x, y); }); };
const clouds = (cols, th = 0.27) => paint(BN, 120, (x, y) => { const v = vnoise(x / 50, y / 14, 16, 3) * 0.6 + vnoise(x / 20, y / 7, 40, 5) * 0.4 - Math.abs(y - 60) / 95; return v < th + bay(x, y) * 0.05 ? null : v > th + 0.15 ? cols[0] : v > th + 0.07 ? cols[1] : cols[2]; });
const frontBlur = (fn) => { const f = mkc(1200, 120), c = f.getContext('2d'); c.filter = 'blur(2.2px)'; c.fillStyle = '#04040a'; fn(c); return f; };
Object.assign(PR, { // cité engloutie
  coral(c, x, y, s, col) { const br = (X, Y, a, l, w) => { if (l < 4) return; const X1 = X + Math.cos(a) * l, Y1 = Y + Math.sin(a) * l; for (const [lw, cl, o] of [[w + 2, '#0a1424', 0], [w, col[0], 0], [Math.max(1, w * 0.4), col[1], -w * 0.25]]) { c.strokeStyle = cl; c.lineWidth = lw; c.beginPath(); c.moveTo(X + o, Y); c.lineTo(X1 + o, Y1); c.stroke(); } br(X1, Y1, a - 0.45 - hash(l | 0, X | 0) * 0.3, l * 0.72, w * 0.72); br(X1, Y1, a + 0.4 + hash(X | 0, l | 0) * 0.35, l * 0.68, w * 0.72); }; br(x, y + 2, -Math.PI / 2, 13 * s, 4.5 * s); },
  kelp(c, x, y, h) { for (let i = 0; i < 4; i++) { const H1 = h * (0.6 + hash(i, x | 0) * 0.4), X = x - 9 + i * 6; for (let j = 0; j < H1; j++) { const o = Math.sin(j * 0.11 + i * 2 + x) * (2 + j * 0.05), w = 2 + (j % 9 < 5 ? 2 : 0); c.fillStyle = '#0a2430'; c.fillRect(X + o - 1 | 0, y - j, w + 2, 1); c.fillStyle = ['#12584e', '#1b7a66', '#2fa884'][(j / 5 | 0) % 3]; c.fillRect(X + o | 0, y - j, w, 1); } } },
  porthole(c, x, y, r) { c.fillStyle = '#0a1420'; c.beginPath(); c.arc(x, y - r - 4, r + 4, 0, 7); c.fill(); c.fillStyle = '#7a6a3a'; c.beginPath(); c.arc(x, y - r - 4, r + 3, 0, 7); c.fill(); c.fillStyle = '#c8ac5a'; c.beginPath(); c.arc(x - 1, y - r - 5, r + 1.5, 0, 7); c.fill(); const gr = c.createLinearGradient(0, y - 2 * r - 4, 0, y - 4); gr.addColorStop(0, '#8ff0f0'); gr.addColorStop(0.5, '#1f7fa0'); gr.addColorStop(1, '#0a2a50'); c.fillStyle = gr; c.beginPath(); c.arc(x, y - r - 4, r, 0, 7); c.fill(); c.fillStyle = 'rgba(6,24,44,0.75)'; for (let i = 0; i < 3; i++) { const X = x - r * 0.5 + i * r * 0.5, Y = y - r - 6 + (hash(i, x | 0) - 0.5) * r; c.beginPath(); c.ellipse(X, Y, 5, 2.4, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(X - 4, Y); c.lineTo(X - 8, Y - 3); c.lineTo(X - 8, Y + 3); c.fill(); } c.fillStyle = '#5a4c26'; for (let k = 0; k < 8; k++) c.fillRect(x + Math.cos(k * 0.785) * (r + 2) - 1 | 0, y - r - 4 + Math.sin(k * 0.785) * (r + 2) - 1 | 0, 2, 2); LIGHTS.push({ x, y: y - r - 4, r: r * 4.5, col: '#4fd8f0', a: 0.75, fl: 0.05 }); },
  dome(c, x, y, r) { c.fillStyle = '#0a1a2c'; c.fillRect(x - r - 3, y - 10, r * 2 + 6, 10); c.fillStyle = '#35627a'; c.fillRect(x - r - 2, y - 9, r * 2 + 4, 3); c.fillStyle = 'rgba(80,210,230,0.16)'; c.beginPath(); c.arc(x, y - 10, r, Math.PI, 0); c.fill(); c.strokeStyle = '#5ab8c8'; c.lineWidth = 2; c.beginPath(); c.arc(x, y - 10, r, Math.PI, 0); c.stroke(); c.lineWidth = 1; c.strokeStyle = 'rgba(140,230,240,0.5)'; for (const k of [0.35, 0.7]) { c.beginPath(); c.ellipse(x, y - 10, r * k, r, 0, Math.PI, 0); c.stroke(); } PR.shroom(c, x - 6, y - 10, r * 0.45, '#ff9a6a'); PR.shroom(c, x + 7, y - 10, r * 0.6, '#ffd36b'); c.strokeStyle = '#ffffff'; c.beginPath(); c.arc(x, y - 10, r - 4, 3.7, 4.3); c.stroke(); LIGHTS.push({ x, y: y - r * 0.6, r: r * 3.4, col: '#6fe8e0', a: 0.7, fl: 0.04 }); },
  statue(c, x, y, h) { const w = h * 0.2; c.fillStyle = '#0c1a2a'; c.fillRect(x - w - 5, y - 8, w * 2 + 10, 8); c.fillStyle = '#3d6478'; c.fillRect(x - w - 4, y - 7, w * 2 + 8, 2); for (const [o, a, b] of [[1.5, '#0c1a2a', 0], [0, '#4a7486', 0], [0, '#86b4bc', 1]]) { c.fillStyle = a; c.beginPath(); c.moveTo(x - w - o, y - 8); c.lineTo(x - w * 0.6 - o, y - h * 0.62); c.lineTo(x - w * 1.1 - o, y - h * 0.72); c.lineTo(b ? x - w * 0.3 : x + w * 1.1 + o, y - h * 0.72); c.lineTo(b ? x - w * 0.3 : x + w + o, y - 8); c.fill(); c.beginPath(); c.arc(x - (b ? 2 : 0), y - h * 0.84, h * 0.11 + o - b * 3, 0, 7); c.fill(); } c.strokeStyle = '#c8ac5a'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + w * 1.4, y - 8); c.lineTo(x + w * 1.4, y - h); c.stroke(); for (const o of [-4, 0, 4]) { c.beginPath(); c.moveTo(x + w * 1.4 + o, y - h + 5); c.lineTo(x + w * 1.4 + o, y - h - 6); c.stroke(); } },
});
THEMES.tide.art = {
  rock: ['#081a26', '#10303e', '#1a4a58', '#2a6a74', '#469a98', '#8ad8c8'], brick: ['#0a1c28', '#1a3a48', '#2a5462', '#3c7280', '#5c98a0', '#a0d0cc'], metal: ['#0c1a26', '#1c3240', '#2e4c5c', '#446a7a', '#6a98a4', '#b0dcd8'],
  bgRock: ['#0a1e30', '#103046', '#17425a', '#20566e', '#2c6c82'], bgBrick: ['#0a1c2c', '#142e42', '#1e4056', '#2a546a', '#3a6a80'], bgMetal: ['#0a1824', '#122838', '#1c3a4c', '#284e62', '#38667a'],
  top: ['#0f4a4a', '#1f8a78', '#58d8a8', '#d8ffe8'], style: 'moss', tuft: ['#1b7a66', '#2fa884', '#8ff0c0'], vine: ['#1b7a66', '#58d8a8'],
  amb: [196, 232, 240], cave: [84, 130, 160], arena: [92, 132, 158], bg: () => bgTide(),
  props: c => autoProps(c, [
    [2, 3, 3, (x, y, k) => PR.coral(c, x, y, 0.9 + k * 0.6, k > 0.5 ? ['#c8506a', '#ffb0a8'] : ['#c87a3a', '#ffe0a0'])], [2, 5, 3, (x, y, k) => PR.kelp(c, x, y, 40 + k * 36)], [4, 5, 2, (x, y, k) => PR.porthole(c, x, y - 12, 16 + k * 6)], [6, 5, 2, (x, y, k) => PR.dome(c, x, y, 30 + k * 12)],
    [3, 7, 2, (x, y, k) => PR.statue(c, x, y, 66 + k * 24)], [2, 6, 2, (x, y, k) => PR.column(c, x, y, 46 + k * 30)], [7, 8, 1, (x, y, k) => PR.arch(c, x, y, 78, 60 + k * 16)], [3, 2, 2, (x, y) => PR.rubble(c, x, y, 7)],
  ]),
};
function bgTide() { // vue sur l'océan : rais de lumière, coupoles éclairées, forêt d'algues
  const rays = (p, x, y) => { const u = x + y * 0.45, v = Math.max(0, vnoise(u / 22, 1, 60, 8) - 0.42) * 1.5 * Math.max(0, 1 - y / 190) + bay(x, y) * 0.04; return v > 0.02 ? [p[0] + (190 - p[0]) * v, p[1] + (255 - p[1]) * v, p[2] + (245 - p[2]) * v] : p; };
  const L = [], city = (n, base, cols, lit, hmin, hvar, sd) => { const q = mkc(BN, BH), c = q.getContext('2d'); for (let i = 0; i < n; i++) { const x = i * BN / n + hash(i, sd) * 12 | 0, w = 18 + hash(i, sd + 1) * 30 | 0, h = hmin + hash(i, sd + 2) * hvar | 0, t = base - h, k = hash(i, sd + 3); c.fillStyle = cols[i % 2]; c.fillRect(x, t, w, BH); if (k > 0.4) { c.beginPath(); c.arc(x + w / 2, t, w / 2, Math.PI, 0); c.fill(); c.fillRect(x + w / 2 - 1, t - w / 2 - 12, 2, 13); c.strokeStyle = cols[2]; c.beginPath(); c.arc(x + w / 2, t, w / 2 - 1, Math.PI, 4.4); c.stroke(); } else { c.beginPath(); c.moveTo(x - 3, t); c.lineTo(x + w / 2, t - 13); c.lineTo(x + w + 3, t); c.fill(); } c.fillStyle = cols[2]; c.fillRect(x, t, 1, h + 20); c.fillRect(x - 2, t, w + 4, 2); for (let j = t + 8; j < base + 6; j += 9) for (let m = x + 4; m < x + w - 4; m += 7) if (hash(m, j + sd) > 0.62) { c.fillStyle = lit[(m + j) % lit.length]; c.fillRect(m, j, 2, 4); } } return q; };
  L.push({ c: hills(ridge(120, [[2, 14, 1], [5, 9, 2]], 50, 31), ['#1a6a80', '#2a8a98', '#4ab0b0', '#7ad0c4'], '#5ac0c0', 190, 41), f: 0.05, y: 20, fy: 0.03 });
  L.push({ c: city(26, 182, ['#17607a', '#1c6c84', '#4ab4bc'], ['#c8ffe8', '#8ff0e8'], 30, 74, 40), f: 0.1, y: 20, fy: 0.04 });
  L.push({ c: city(17, 204, ['#0e4058', '#124a64', '#2f8496'], ['#ffe6a0', '#ffd36b', '#8ff0e8'], 44, 96, 60), f: 0.18, y: 18, fy: 0.07 });
  L.push({ c: hills(ridge(198, [[3, 9, 4], [7, 5, 1]], 26, 7), ['#0a3044', '#0f4054', '#1a5a68', '#2f8484'], '#156070', 120, 6), f: 0.28, y: 16, fy: 0.1 });
  const wood = hills(ridge(226, [[4, 7, 2], [9, 4, 5]], 8, 21), ['#061c2a', '#0a2838', '#12404c', '#1f6460'], '#0a2a3a', 80, 8), w = wood.getContext('2d'); for (let i = 0; i < 46; i++) { const x = i * 17.4 + hash(i, 2) * 10, h = 50 + hash(i, 4) * 100; for (let j = 0; j < h; j++) { const o = Math.sin(j * 0.07 + i) * 5; w.fillStyle = j % 12 < 6 ? '#0a3440' : '#0d4048'; w.fillRect(x + o - (j % 12 < 6 ? 2 : 0) | 0, 236 - j, j % 12 < 6 ? 6 : 2, 1); } } L.push({ c: wood, f: 0.42, y: 8, fy: 0.16 });
  return { sky: skyPaint(['#c8fff0', '#8ae8dc', '#52c4c8', '#2c98ae', '#1a7090', '#104c70', '#0a3050'], 0.8, 0, rays), planet: orb(['#8af0e0', '#a8f8e8', '#c8fff0', '#e8fff8', '#ffffff'], 24, 0.1), L, front: frontBlur(f => { for (let i = 0; i < 22; i++) { const x = i * 54 + hash(i, 6) * 26, h = 40 + hash(i, 8) * 70; f.beginPath(); f.moveTo(x - 6, 124); f.quadraticCurveTo(x - 16, 122 - h * 0.5, x + 5, 122 - h); f.quadraticCurveTo(x + 2, 122 - h * 0.5, x + 8, 124); f.fill(); } }), fogA: tint(fogTex(), '#5ad0d0'), fogB: tint(fogTex(), '#4ab8d0') };
}
Object.assign(PR, { // débris de l'espace
  hulk(c, x, y, w, h, k) { // coque éventrée au second plan
    c.save(); c.globalAlpha = 0.72; c.translate(x, y); c.rotate((k - 0.5) * 0.5); const pts = [[-w / 2, h * 0.1], [-w * 0.42, -h * 0.35], [-w * 0.1, -h / 2], [w * 0.3, -h * 0.4], [w / 2, -h * 0.05], [w * 0.36, h * 0.12], [w * 0.4, h * 0.36], [w * 0.05, h / 2], [-w * 0.36, h * 0.4]];
    const shape = () => { c.beginPath(); pts.forEach(p => c.lineTo(...p)); c.closePath(); }; shape(); c.fillStyle = '#0c0a1c'; c.fill(); c.save(); c.clip(); const g1 = c.createLinearGradient(0, -h / 2, 0, h / 2); g1.addColorStop(0, '#38346a'); g1.addColorStop(0.4, '#211f44'); g1.addColorStop(1, '#100e24'); c.fillStyle = g1; c.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
    for (let i = 0; i < w / 18; i++) { const X = -w / 2 + i * 18; c.fillStyle = 'rgba(8,6,20,0.6)'; c.fillRect(X, -h / 2, 1.5, h); } for (let j = 0; j < h / 16; j++) { c.fillStyle = 'rgba(8,6,20,0.45)'; c.fillRect(-w / 2, -h / 2 + j * 16, w, 1); } for (let i = 0; i < w * h / 420; i++) { const X = -w / 2 + hash(i, x | 0) * w, Y = -h / 2 + (hash(x | 0, i) * h / 16 | 0) * 16 + 6; c.fillStyle = hash(i, 7) > 0.7 ? '#ffcf7a' : '#15132c'; c.fillRect(X | 0, Y, 5, 4); }
    c.fillStyle = '#05040c'; c.beginPath(); c.ellipse(w * 0.12, h * 0.05, w * 0.12, h * 0.2, 0.4, 0, 7); c.fill(); c.strokeStyle = '#8a4a3a'; c.lineWidth = 1.5; c.stroke(); c.restore(); shape(); c.strokeStyle = '#3a3468'; c.lineWidth = 1; c.stroke(); c.restore(); LIGHTS.push({ x: x + w * 0.1, y, r: 80, col: '#ff8a5a', a: 0.5, fl: 0.25 });
  },
});
THEMES.void.art = {
  rock: ['#0c0a18', '#1c1830', '#2e2848', '#453c64', '#6a5e8c', '#a89cc8'], brick: ['#0c0e1a', '#1c2234', '#2e3850', '#46546e', '#6a7c98', '#a8bcd4'], metal: ['#0c0e1c', '#1a2036', '#2a3352', '#3e4a70', '#5e6e9a', '#a0b4dc'],
  bgRock: ['#0e0c20', '#18152e', '#221e40', '#2c2850', '#3a3464'], bgBrick: ['#0c0e1e', '#161a30', '#202642', '#2a3254', '#38426a'], bgMetal: ['#0c0e1c', '#151a2e', '#1f2640', '#293250', '#364064'],
  top: ['#2a2040', '#5a4a80', '#a08ad0', '#e8dcff'], style: 'crust', panel: true, tuft: null, vine: ['#3a2a7a', '#4ff0ff'],
  amb: [226, 218, 246], cave: [130, 118, 170], arena: [222, 214, 244], bg: () => bgVoid(),
  props: c => { for (let X = 14; X < ARENA + 20; X += 26 + hash(X, 5) * 16 | 0) { const k = hash(X, 9), w = 90 + k * 110; PR.hulk(c, X * T, (29 + hash(X, 3) * 6) * T, w, 40 + hash(X, 4) * 44, k); } autoProps(c, []); for (let X = 4; X < ARENA; X += 9) for (let Y = 27; Y < 39; Y++) if (tget(X, Y) === METAL && tget(X, Y - 1) === METAL && Y % 3 === 0) LIGHTS.push({ x: X * T, y: Y * T, r: 60, col: '#4ff0ff', a: 0.5, fl: 0.1 }); },
};
function bgVoid() { // orbite : monde libéré, nébuleuse, ceinture de débris
  const neb = (p, x, y) => { const q = vnoise(x / 50, y / 40, 99, 6) * 0.6 + vnoise(x / 18, y / 15, 99, 7) * 0.4, a = clamp((q - 0.44) * 2.6, 0, 0.62), m = vnoise(x / 90, y / 70, 99, 4); return [p[0] + ((m > 0.5 ? 150 : 40) - p[0]) * a, p[1] + ((m > 0.5 ? 60 : 110) - p[1]) * a, p[2] + (190 - p[2]) * a]; };
  const rocks = (n, y0, dy, r0, dr, cols, sd) => { const q = mkc(BN, BH), c = q.getContext('2d'); for (let i = 0; i < n; i++) { const x = i * BN / n + hash(i, sd) * BN / n * 0.6, y = y0 + (hash(i, sd + 1) - 0.5) * dy, r = r0 + Math.pow(hash(i, sd + 2), 3) * dr; for (const X of [x, x - BN]) { const path = (ox, oy, k) => { c.beginPath(); for (let j = 0; j < 11; j++) { const a = j / 11 * 6.283, R1 = r * k * (0.74 + hash(j + i * 13, sd) * 0.36); c.lineTo(X + ox + Math.cos(a) * R1 * 1.25, y + oy + Math.sin(a) * R1); } c.closePath(); c.fill(); }; c.fillStyle = cols[0]; path(0, 0, 1); c.fillStyle = cols[1]; path(-r * 0.1, -r * 0.12, 0.84); c.fillStyle = cols[2]; path(-r * 0.24, -r * 0.3, 0.48); if (r > 9) { c.fillStyle = cols[0]; const h = hash(i, 5); c.beginPath(); c.ellipse(X + r * (0.2 + h * 0.3), y + r * (0.35 - h * 0.5), r * 0.24, r * 0.13, -0.5, 0, 7); c.fill(); } } } return q; };
  const L = [{ c: clouds([[130, 90, 210, 90], [70, 60, 170, 80], [40, 40, 120, 70]], 0.34), f: 0.02, y: 60, fy: 0.02, drift: 3 }];
  L.push({ c: rocks(70, 176, 60, 1, 5, ['#1c1a3e', '#34306a', '#5a54a0'], 3), f: 0.08, y: 0, fy: 0.03, drift: 2 }); L.push({ c: rocks(34, 170, 190, 2, 12, ['#17142f', '#2e2856', '#5a5090'], 17), f: 0.18, y: 0, fy: 0.05, drift: 5 });
  L.push({ c: rocks(16, 170, 230, 5, 22, ['#120f28', '#1f1a3c', '#332b58'], 29), f: 0.34, y: 0, fy: 0.08, drift: 9 }); L.push({ c: rocks(9, 180, 250, 8, 30, ['#0d0b1e', '#16122c', '#241e40'], 41), f: 0.55, y: 0, fy: 0.12, drift: 14 });
  const planet = orb(['#062038', '#0e4a68', '#1f8a92', '#5ad0b0', '#d8fff0'], 58, 0.55);
  return { sky: skyPaint(['#04030e', '#080620', '#0e0a34', '#161048', '#20185a', '#2c2068', '#3a2a78'], 1, 260, neb), planet, L, front: frontBlur(f => { for (let i = 0; i < 9; i++) { const x = i * 133 + hash(i, 6) * 60, r = 9 + hash(i, 8) * 16; f.beginPath(); f.ellipse(x, 104 + hash(i, 2) * 14, r * 1.6, r, hash(i, 1), 0, 7); f.fill(); } }), fogA: tint(fogTex(), '#5a4ab0'), fogB: tint(fogTex(), '#4a5ac0') };
}
function bgFrost() {
  const aur = (p, x, y) => { let a = 0; for (const [b, k, s] of [[58, 0.018, 0], [82, 0.026, 2]]) { const q = y - (b + Math.sin(x * k + s) * 16 + vnoise(x / 30, s, 99) * 14); if (q < 0 && q > -52) a += (1 + q / 52) * (0.45 + 0.55 * vnoise(x / 3.5, s, 200)); else if (q >= 0 && q < 6) a += 1 - q / 6; } a = Math.min(1, a) * 0.62 + bay(x, y) * 0.05; return a > 0.02 ? [p[0] + (70 - p[0]) * a, p[1] + (240 - p[1]) * a, p[2] + (190 - p[2]) * a] : p; };
  const L = [], snow = ['#1c3a66', '#2f5c90', '#6a9ccc', '#c8e6fa', '#ffffff'];
  L.push({ c: clouds([[190, 225, 250, 120], [120, 170, 215, 110], [70, 110, 165, 90]], 0.32), f: 0.05, y: 84, fy: 0.02, drift: 3 });
  L.push({ c: hills(ridge(108, [[2, 16, 1], [5, 12, 2]], 78, 31), snow, '#7ab4d8', 190, 41), f: 0.1, y: 20, fy: 0.04 });
  const sp = mkc(BN, BH), c = sp.getContext('2d'); for (let i = 0; i < 30; i++) { const x = i * 27 + hash(i, 3) * 14, h = 40 + hash(i, 9) * 96, w = 10 + hash(i, 1) * 14, b = 196; for (const [o, cl] of [[-1, '#3f78ac'], [1, '#234e7e']]) { c.fillStyle = cl; c.beginPath(); c.moveTo(x + o * w, BH); c.lineTo(x + o * w * 0.8, b - h * 0.7); c.lineTo(x + w * 0.15, b - h); c.lineTo(x + w * 0.1, BH); c.fill(); } c.fillStyle = 'rgba(210,245,255,0.8)'; for (let j = 0; j < h * 0.7; j++) c.fillRect(x - w * 0.35 + (j / h) * w * 0.3 | 0, b - h * 0.75 + j | 0, 1, 1); } const gr = c.createLinearGradient(0, 120, 0, 240); gr.addColorStop(0, 'rgba(120,180,220,0)'); gr.addColorStop(1, 'rgba(120,180,220,0.55)'); c.globalCompositeOperation = 'source-atop'; c.fillStyle = gr; c.fillRect(0, 0, BN, BH); L.push({ c: sp, f: 0.18, y: 18, fy: 0.07 });
  L.push({ c: hills(ridge(176, [[3, 12, 4], [7, 6, 1]], 26, 7), ['#16305a', '#25508a', '#5a90c4', '#b8dcf4'], '#3a6a9a', 120, 6), f: 0.28, y: 16, fy: 0.1 });
  const wood = hills(ridge(214, [[4, 7, 2], [9, 4, 5]], 8, 21), ['#0c1c36', '#16305a', '#2a548a', '#7ab0d8'], '#0e2240', 80, 8), w = wood.getContext('2d'); for (let i = 0; i < 24; i++) { const x = 16 + i * 32 + hash(i, 2) * 14 | 0, h = 44 + hash(i, 4) * 54; for (let j = 0; j < h; j++) { const q = (1 - j / h) * h * 0.24 * (0.6 + 0.4 * ((j % 12) / 12 < 0.5 ? 1 : 0.55)); w.fillStyle = '#0d2140'; w.fillRect(x - q | 0, 220 - j, q * 2 + 1 | 0, 1); if (j % 12 < 3) { w.fillStyle = '#7ab0d8'; w.fillRect(x - q | 0, 220 - j, q * 0.9 | 0, 1); } } } L.push({ c: wood, f: 0.42, y: 8, fy: 0.16 });
  return { sky: skyPaint(['#030818', '#07122c', '#0d2146', '#163a66', '#2a628c', '#5a9cbc', '#a8dcea'], 1.2, 150, aur), planet: orb(['#1c3a66', '#4a7eb0', '#9cc8e6', '#e0f4ff', '#ffffff'], 30, 0.5), L, front: frontBlur(f => { for (let i = 0; i < 24; i++) { const x = i * 50 + hash(i, 6) * 28, h = 26 + hash(i, 8) * 60; f.beginPath(); f.moveTo(x - 12, 124); f.lineTo(x + 4, 122 - h); f.lineTo(x + 16, 124); f.fill(); } }), fogA: tint(fogTex(), '#9cd0ea'), fogB: tint(fogTex(), '#c8ecff') };
}
function bgForge() {
  const L = [], pal = ['#24090a', '#3e1210', '#642016', '#93381e'];
  L.push({ c: clouds([[120, 40, 26, 190], [80, 24, 20, 190], [46, 14, 16, 170]], 0.2), f: 0.05, y: 34, fy: 0.02, drift: 7 });
  const f1 = ridge(116, [[2, 12, 1], [5, 9, 2]], 54, 13), vol = x => Math.min(f1(x), ...[[190, 58], [610, 40]].map(([a, h]) => { const d = Math.abs(x - a); return d < 170 ? h + Math.max(0, d - 17) * 0.7 + vnoise(x / 6, 3, 133, 2) * 6 : 999; })), m = hills(vol, pal, '#b04a24', 170, 1), mc = m.getContext('2d');
  for (const [a, h] of [[190, 58], [610, 40]]) { for (const [o, sg] of [[-8, -0.5], [8, 0.45], [0, 0.1], [4, -0.12]]) { let x = a + o; for (let y = h + 3; y < 180; y++) { x += sg + (vnoise(y / 6, o + 9, 99) - 0.5) * 1.8; mc.fillStyle = y < h + 34 ? '#ffe89a' : y < h + 74 ? '#ff9a3d' : '#e0502a'; mc.fillRect(x | 0, y, y < h + 44 ? 3 : 2, 1); } } const g2 = mc.createRadialGradient(a, h, 2, a, h, 70); g2.addColorStop(0, 'rgba(255,190,90,0.8)'); g2.addColorStop(1, 'rgba(255,90,40,0)'); mc.fillStyle = g2; mc.fillRect(a - 70, 0, 140, h + 70); } L.push({ c: m, f: 0.1, y: 20, fy: 0.04 });
  const city = mkc(BN, BH), c = city.getContext('2d'); // usines : cheminées, hauts-fourneaux, ponts roulants
  for (let i = 0; i < 20; i++) { const x = i * 40 + hash(i, 3) * 14 | 0, w = 24 + hash(i, 5) * 20 | 0, h = 28 + hash(i, 7) * 44 | 0, t = 192 - h; c.fillStyle = i % 2 ? '#2c0f0e' : '#381411'; c.fillRect(x, t, w, BH); c.fillStyle = '#7a3018'; c.fillRect(x, t, w, 1); for (let k = 0; k < 2; k++) { const cx = x + 4 + k * 13, ch = 30 + hash(i, 11 + k) * 58; c.fillStyle = '#2c0f0e'; c.fillRect(cx, t - ch, 7, ch); c.fillStyle = '#7a3018'; c.fillRect(cx, t - ch, 1, ch); c.fillStyle = '#ffb43d'; c.fillRect(cx, t - ch, 7, 2); const s = c.createRadialGradient(cx + 3, t - ch, 1, cx + 3, t - ch, 16); s.addColorStop(0, 'rgba(255,150,60,0.6)'); s.addColorStop(1, 'rgba(255,90,40,0)'); c.fillStyle = s; c.fillRect(cx - 14, t - ch - 16, 34, 32); } for (let a = 3; a < w - 4; a += 6) for (let b = 6; b < h; b += 9) if (hash(i * 7 + a, b) > 0.5) { c.fillStyle = hash(a, b) > 0.5 ? '#ffb45a' : '#ff6a2a'; c.fillRect(x + a, t + b, 3, 3); } }
  c.fillStyle = 'rgba(200,80,40,0.28)'; c.globalCompositeOperation = 'source-atop'; c.fillRect(0, 160, BN, BH); L.push({ c: city, f: 0.18, y: 18, fy: 0.07 });
  L.push({ c: hills(ridge(184, [[3, 10, 4], [7, 5, 1]], 30, 7), ['#1c0808', '#2e100d', '#4a1a12', '#7a301a'], '#6a2414', 120, 6), f: 0.28, y: 16, fy: 0.1 });
  const near = mkc(BN, BH), n = near.getContext('2d'); n.fillStyle = '#140606'; n.fillRect(0, 214, BN, BH); for (let i = 0; i < 8; i++) { const x = i * 100 + 30; n.fillStyle = '#140606'; n.fillRect(x, 96 + hash(i, 1) * 50, 8, 140); n.fillRect(x - 26, 100 + hash(i, 1) * 50, 74, 6); for (let k = 0; k < 6; k++) { n.fillRect(x - 24 + k * 13, 104 + hash(i, 1) * 50, 2, 10); } PR.gear(n, x + 52, 206, 18 + hash(i, 4) * 14); n.fillStyle = '#ff8a3d'; n.fillRect(x + 1, 130 + hash(i, 1) * 50, 6, 3); n.fillStyle = '#5a2214'; n.fillRect(x, 106 + hash(i, 1) * 50, 1, 120); } L.push({ c: near, f: 0.42, y: 8, fy: 0.16 });
  return { sky: skyPaint(['#0a0306', '#1a060a', '#360c0e', '#641a12', '#a03818', '#e0702a', '#ffb45a'], 1.25, 40), planet: orb(['#3a0e0c', '#7a2414', '#c0481e', '#ff8a3a', '#ffd08a'], 40, 0.7), L, front: frontBlur(f => { for (let i = 0; i < 14; i++) { const x = i * 86 + hash(i, 6) * 30, h = 24 + hash(i, 8) * 40; f.fillRect(x, 120 - h, 12, h + 6); f.fillRect(x - 12, 122 - h * 0.6, 60, 7); f.beginPath(); f.arc(x + 44, 118, h * 0.5, 0, 7); f.fill(); } }), fogA: tint(fogTex(), '#c04a24'), fogB: tint(fogTex(), '#ff8a4a') };
}
function bgNexus() {
  const neb = (p, x, y) => { const v = vnoise(x / 46, y / 34, 99, 6) * 0.6 + vnoise(x / 17, y / 14, 99, 7) * 0.4, a = clamp((v - 0.45) * 2.4, 0, 0.6) * (1 - y / 260), m = vnoise(x / 80, 4, 99); return [p[0] + ((m > 0.5 ? 210 : 60) - p[0]) * a, p[1] + (70 - p[1]) * a, p[2] + (230 - p[2]) * a]; };
  const L = [], towers = (n, base, cols, light, hmin, hvar, sd) => { const q = mkc(BN, BH), c = q.getContext('2d'); for (let i = 0; i < n; i++) { const x = i * BN / n + hash(i, sd) * 10 | 0, w = 12 + hash(i, sd + 1) * 26 | 0, h = hmin + hash(i, sd + 2) * hvar | 0, t = base - h, k = hash(i, sd + 3); c.fillStyle = cols[i % 2]; c.fillRect(x, t, w, BH); if (k > 0.66) { c.beginPath(); c.moveTo(x, t); c.lineTo(x + w / 2, t - w); c.lineTo(x + w, t); c.fill(); } else if (k > 0.33) { c.fillRect(x + w * 0.25, t - 12, w * 0.5, 12); c.fillRect(x + w / 2 - 1, t - 32, 2, 20); } c.fillStyle = cols[2]; c.fillRect(x, t, 1, h + 30); const e = light[i % light.length]; c.fillStyle = e; if (hash(i, sd + 5) > 0.45) c.fillRect(x + w - 3, t + 4, 1, h); if (hash(i, sd + 6) > 0.7) { c.globalAlpha = 0.75; c.fillRect(x + 3, t + 12, w * 0.5, 14); c.globalAlpha = 1; } c.fillRect(x + w / 2 - 1, t - (k > 0.66 ? w : 33), 2, 2); for (let a = 3; a < w - 4; a += 4) for (let b = 6; b < h + 20; b += 6) if (hash(i * 31 + a, b + sd) > 0.68) { c.fillStyle = hash(a, b + i) > 0.6 ? e : '#8a7cd0'; c.fillRect(x + a, t + b, 2, 2); } } return q; };
  L.push({ c: clouds([[190, 90, 220, 110], [110, 50, 180, 100], [60, 30, 130, 90]], 0.34), f: 0.05, y: 70, fy: 0.02, drift: 5 });
  const far = towers(40, 176, ['#2c1c5e', '#36226e', '#5a3a9e'], ['#c07bff', '#7fa8ff'], 30, 90, 40), fc = far.getContext('2d'), gr = fc.createLinearGradient(0, 90, 0, 220); gr.addColorStop(0, 'rgba(150,70,200,0)'); gr.addColorStop(1, 'rgba(190,80,220,0.6)'); fc.globalCompositeOperation = 'source-atop'; fc.fillStyle = gr; fc.fillRect(0, 0, BN, BH); L.push({ c: far, f: 0.1, y: 20, fy: 0.04 });
  const mid = towers(24, 200, ['#1a1040', '#22164e', '#4a3490'], ['#ff4fd8', '#4ff0ff', '#ffb0f0'], 50, 110, 60), mc = mid.getContext('2d'); for (let i = 0; i < 5; i++) { const x = 60 + i * 160, y = 96 + hash(i, 5) * 40; mc.fillStyle = '#120a30'; mc.fillRect(x - 40, y, 120, 5); mc.fillStyle = i % 2 ? '#4ff0ff' : '#ff4fd8'; mc.fillRect(x - 40, y + 5, 120, 1); } L.push({ c: mid, f: 0.18, y: 18, fy: 0.07 });
  L.push({ c: hills(ridge(196, [[3, 9, 4], [7, 5, 1]], 26, 7), ['#0e0828', '#180e3c', '#281858', '#44288a'], '#3a1a6a', 120, 6), f: 0.28, y: 16, fy: 0.1 });
  L.push({ c: towers(15, 232, ['#0a0620', '#0e0828', '#2a1c60'], ['#4ff0ff', '#ff4fd8'], 50, 100, 80), f: 0.42, y: 8, fy: 0.16 });
  const planet = orb(['#1a0838', '#4a1a7a', '#9a3ac0', '#f080e8', '#ffd8ff'], 40, 0.6), pc = planet.getContext('2d'); pc.globalCompositeOperation = 'destination-out'; pc.lineWidth = 3; pc.beginPath(); pc.moveTo(118, 16); pc.lineTo(104, 40); pc.lineTo(114, 58); pc.lineTo(98, 78); pc.lineTo(106, 110); pc.stroke(); pc.globalCompositeOperation = 'source-over'; pc.fillStyle = '#c060e0'; for (let i = 0; i < 26; i++) { const a = hash(i, 3) * 1.8 - 0.9, r = 46 + hash(i, 4) * 32; pc.fillRect(90 + Math.cos(a) * r | 0, 62 + Math.sin(a) * r | 0, 1 + hash(i, 5) * 3 | 0, 1 + hash(i, 6) * 3 | 0); }
  return { sky: skyPaint(['#03020c', '#080420', '#120838', '#200e54', '#3a1674', '#6a2694', '#b048c0'], 1.3, 200, neb), planet, L, front: frontBlur(f => { for (let i = 0; i < 16; i++) { const x = i * 75 + hash(i, 6) * 30, h = 30 + hash(i, 8) * 60; f.beginPath(); f.moveTo(x - 10, 124); f.lineTo(x - 3, 122 - h); f.lineTo(x + 3, 122 - h); f.lineTo(x + 10, 124); f.fill(); f.fillRect(x, 114 - h * 0.3, 75, 3); } }), fogA: tint(fogTex(), '#b048c0'), fogB: tint(fogTex(), '#7a6aff') };
}

// ---------------------------------------------------------------- ambiances des seconds niveaux : mêmes outils, autres lumières
const ramp = (cols, n) => { const c = cols.map(rgb); return Array.from({ length: n }, (_, i) => { const t = i / (n - 1) * (c.length - 1), k = Math.min(c.length - 2, Math.floor(t)), f = t - k; return '#' + c[k].map((v, j) => Math.round(v + (c[k + 1][j] - v) * f).toString(16).padStart(2, '0')).join(''); }); };
function regrade(c, cols, k = 0.9) { // repeint un plan de fond : du plus sombre au plus clair, selon la palette donnée
  const x = c.getContext('2d'), im = x.getImageData(0, 0, c.width, c.height), d = im.data, L = new Uint8Array(d.length / 4), H1 = new Uint32Array(256), lut = ramp(cols, 256).map(rgb); let n = 0;
  for (let i = 0; i < L.length; i++) if (d[i * 4 + 3] > 8) { L[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; H1[L[i]]++; n++; }
  let lo = 0, hi = 255, a = 0; while (lo < 254 && (a += H1[lo]) < n * 0.01) lo++; a = 0; while (hi > lo + 1 && (a += H1[hi]) < n * 0.01) hi--;
  for (let i = 0; i < L.length; i++) if (d[i * 4 + 3] > 8) { const q = lut[clamp((L[i] - lo) / (hi - lo) * 255 | 0, 0, 255)]; for (let j = 0; j < 3; j++) d[i * 4 + j] += (q[j] - d[i * 4 + j]) * k; }
  x.putImageData(im, 0, 0); return c;
}
const regraded = (B, sky, planet, layers, fogA, fogB) => { B.L.forEach((l, i) => regrade(l.c, layers[Math.min(i, layers.length - 1)])); return { ...B, sky, planet, fogA: tint(fogTex(), fogA), fogB: tint(fogTex(), fogB) }; };
const artOf = (rock, brick, metal, back, o) => ({ ...o, rock: ramp(rock, 6), brick: ramp(brick, 6), metal: ramp(metal, 6), bgRock: ramp(back, 5), bgBrick: ramp(back.map((c, i) => i ? c : '#101018'), 5), bgMetal: ramp(['#0c0e18', back[back.length - 1]], 5) });
Object.assign(PR, {
  giant(c, x, y, h) { // arbre mort géant aux branches luisantes
    c.lineCap = 'round'; const br = (X, Y, a, l, w) => { if (l < 7) { PR.blob(c, X | 0, Y | 0, 7, ['#0c2a26', '#16483a', '#2a7a52', '#8ae08a'], 0.6); return; } const X1 = X + Math.cos(a) * l, Y1 = Y + Math.sin(a) * l; for (const [lw, cl, o] of [[w + 2, '#06100f', 0], [w, '#2a3a34', 0], [Math.max(1, w * 0.3), '#6a8a74', -w * 0.25]]) { c.strokeStyle = cl; c.lineWidth = lw; c.beginPath(); c.moveTo(X + o, Y); c.lineTo(X1 + o, Y1); c.stroke(); } br(X1, Y1, a - 0.35 - hash(l | 0, X | 0) * 0.4, l * 0.7, w * 0.66); br(X1, Y1, a + 0.3 + hash(X | 0, l | 0) * 0.45, l * 0.66, w * 0.6); };
    br(x, y + 3, -Math.PI / 2 + (hash(x | 0, 2) - 0.5) * 0.2, h * 0.36, 9); LIGHTS.push({ x, y: y - h * 0.7, r: 95, col: '#8aff9a', a: 0.45, fl: 0.08 });
  },
  vat(c, x, y, h) { // cuve de soufre transparente
    c.fillStyle = '#0e0d04'; c.fillRect(x - 23, y - h - 6, 46, h + 6); c.fillStyle = '#4a4820'; c.fillRect(x - 22, y - h - 5, 44, 5); c.fillRect(x - 22, y - 8, 44, 8); const gr = c.createLinearGradient(x - 20, 0, x + 20, 0); gr.addColorStop(0, '#6a6a10'); gr.addColorStop(0.3, '#f4f06a'); gr.addColorStop(1, '#5a5008'); c.fillStyle = gr; c.fillRect(x - 19, y - h * 0.78, 38, h * 0.78 - 8);
    c.fillStyle = 'rgba(30,34,10,0.75)'; c.fillRect(x - 19, y - h, 38, h * 0.22); c.fillStyle = '#ffffc0'; c.fillRect(x - 19, y - h * 0.78 | 0, 38, 2); for (let i = 0; i < 12; i++) { c.fillStyle = 'rgba(255,255,200,0.7)'; const q = 1 + hash(i, 3) * 3; c.fillRect(x - 16 + hash(i, x | 0) * 31 | 0, y - 12 - hash(x | 0, i) * (h * 0.7 - 12) | 0, q, q); } c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x - 14, y - h, 3, h - 8); LIGHTS.push({ x, y: y - h * 0.4, r: 115, col: '#e8e040', a: 0.75, fl: 0.06 });
  },
  datatree(c, x, y, h, col) { // arbre de données : tronc de circuits, feuilles carrées
    c.fillStyle = '#04161c'; c.fillRect(x - 4, y - h * 0.6, 8, h * 0.6); c.fillStyle = '#1c5a64'; c.fillRect(x - 3, y - h * 0.6, 6, h * 0.6); c.fillStyle = col; for (let j = 4; j < h * 0.6; j += 7) c.fillRect(x - 2 + (j % 3), y - j, 3, 1);
    for (let i = 0; i < 46; i++) { const a = hash(i, x | 0) * 6.28, d = Math.sqrt(hash(x | 0, i)) * h * 0.34, q = 3 + hash(i, 7) * 5 | 0, X = x + Math.cos(a) * d | 0, Y = y - h * 0.72 + Math.sin(a) * d * 0.8 | 0; c.fillStyle = '#04161c'; c.fillRect(X - 1, Y - 1, q + 2, q + 2); c.fillStyle = [col, '#1f8a80', '#0f5a64', '#c8ffe8'][i % 7 === 0 ? 3 : i % 3]; c.fillRect(X, Y, q, q); } LIGHTS.push({ x, y: y - h * 0.7, r: 100, col, a: 0.6, fl: 0.05 });
  },
  cable(c, x, y, h) { // câble et nacelle de l'ascenseur
    c.fillStyle = '#1a2438'; c.fillRect(x - 3, y - h, 6, h); c.fillStyle = '#c8d8ec'; c.fillRect(x - 2, y - h, 2, h); for (let j = 0; j < h; j += 8) { c.fillStyle = '#46587a'; c.fillRect(x - 3, y - j, 6, 2); } const t = y - h * 0.55; c.fillStyle = '#141c30'; c.fillRect(x - 21, t - 34, 42, 36); c.fillStyle = '#dce8f4'; c.fillRect(x - 20, t - 33, 40, 34); c.fillStyle = '#8aa0c0'; c.fillRect(x + 8, t - 33, 12, 34); c.fillStyle = '#ffb43d'; c.fillRect(x - 20, t - 4, 40, 3); c.fillStyle = '#14304a'; c.fillRect(x - 15, t - 27, 30, 13); c.fillStyle = '#7fe0ff'; c.fillRect(x - 14, t - 26, 28, 11); c.fillStyle = '#ffffff'; c.fillRect(x - 12, t - 25, 6, 9); LIGHTS.push({ x, y: t - 20, r: 80, col: '#8fe0ff', a: 0.5 });
  },
});
THEMES.woods.art = artOf(['#07140f', '#1a3a2c', '#5a8a62'], ['#0c1614', '#34463e', '#8aa090'], ['#0c1614', '#2c4440', '#8ab8a4'], ['#081c1a', '#14403a', '#2a6a58'], { top: ['#1c4a1c', '#4a9a2a', '#b0e84a', '#f4ffb0'], style: 'moss', tuft: ['#3a7a24', '#8ad03a', '#f0ff9a'], vine: ['#1f5a34', '#8ad05a'],
  amb: [204, 236, 208], cave: [84, 128, 112], arena: [120, 150, 130],
  props: c => autoProps(c, [[4, 8, 5, (x, y, k) => PR.giant(c, x, y, 100 + k * 36)], [2, 3, 3, (x, y, k) => PR.shroom(c, x, y, 10 + k * 9, k > 0.5 ? '#c8ff5a' : '#5affc0')], [2, 5, 2, (x, y, k) => PR.column(c, x, y, 40 + k * 34)], [5, 7, 1, (x, y) => PR.colossus(c, x, y)], [6, 7, 1, (x, y, k) => PR.arch(c, x, y, 78, 60 + k * 16)], [1, 4, 1, (x, y) => PR.lamp(c, x, y)], [3, 2, 2, (x, y) => PR.rubble(c, x, y, 8)]]),
  bg: () => regraded(bgEmbers(), skyPaint(['#020c10', '#051c20', '#0a3432', '#14564a', '#2f8462', '#7ab878', '#dce89a'], 1.2, 130), orb(['#4a6a4a', '#9ac08a', '#dcf0b8', '#f8ffe0', '#ffffff'], 40, 0.45), [['#16504a', '#8ad0a0'], ['#0c3436', '#2a6a5c', '#8ac88a'], ['#08282c', '#1c5048', '#b8e87a'], ['#062024', '#184a40', '#2f7a58'], ['#04161a', '#10382e', '#5ac06a']], '#5ab890', '#8ae0a0') });
THEMES.pass.art = artOf(['#1a1030', '#4a3a74', '#b89ad0'], ['#181428', '#46406a', '#b0a4d0'], ['#141428', '#3c4470', '#b0b8e8'], ['#1a1238', '#3a2a66', '#6a4c94'], { top: ['#a06aa8', '#ecc0e0', '#fff0fa', '#ffffff'], style: 'snow', tuft: ['#b07ac0', '#f0c8e8', '#ffffff'], vine: ['#7a5ab0', '#ffd8f4'],
  amb: [250, 218, 232], cave: [122, 100, 164], arena: [160, 130, 170],
  props: c => autoProps(c, [[3, 7, 4, (x, y, k) => PR.pine(c, x, y, 60 + k * 46)], [2, 3, 3, (x, y, k) => PR.crystal(c, x, y, 1 + k * 0.9, k > 0.5 ? '#ff9ad0' : '#c89aff')], [5, 6, 2, (x, y) => PR.frozen(c, x, y)], [3, 7, 2, (x, y, k) => PR.statue(c, x, y, 70 + k * 24)], [1, 4, 2, (x, y) => PR.lamp(c, x, y, 42)], [7, 9, 1, (x, y, k) => PR.arch(c, x, y, 78, 60 + k * 20)], [3, 2, 1, (x, y) => PR.rubble(c, x, y, 7)]]),
  bg: () => regraded(bgFrost(), skyPaint(['#150a38', '#2c1458', '#561f78', '#96348a', '#dc5c86', '#ff9a7a', '#ffdc9a'], 1.05, 90), orb(['#ff8a5a', '#ffb870', '#ffe0a0', '#fff4d0', '#ffffff'], 34, 0.15), [['#c86a9a', '#ffd0c0'], ['#4a2a70', '#a85a9a', '#ffc8c0'], ['#3a2060', '#8a4a94', '#ffb8d0'], ['#2c184e', '#6a3a84', '#e09ac0'], ['#1c1038', '#4a2a68', '#c07ab0']], '#ff9ab0', '#e0a0f0') });
THEMES.sulfur.art = artOf(['#121204', '#4a4616', '#b8a84a'], ['#141206', '#4c4420', '#b8a870'], ['#101208', '#3a4030', '#a8b090'], ['#181806', '#38380f', '#6a661e'], { top: ['#3a3408', '#8a7a10', '#e8d838', '#fffcb0'], style: 'crust', tuft: null, vine: ['#4a4a20', '#c8c04a'],
  amb: [242, 236, 186], cave: [142, 134, 84], arena: [160, 150, 100],
  props: c => autoProps(c, [[3, 7, 5, (x, y, k) => PR.vat(c, x, y, 66 + k * 30)], [3, 7, 2, (x, y, k) => PR.tank(c, x, y, 62 + k * 34)], [4, 5, 2, (x, y) => PR.machine(c, x, y)], [5, 7, 2, (x, y, k) => PR.gear(c, x, y - 26, 26 + k * 12)], [2, 3, 2, (x, y, k) => PR.crystal(c, x, y, 0.9 + k * 0.7, '#f4e84a')], [1, 4, 2, (x, y) => PR.lamp(c, x, y, 40)], [3, 2, 1, (x, y) => PR.rubble(c, x, y, 7)]]),
  bg: () => regraded(bgForge(), skyPaint(['#0c1206', '#1c260a', '#384412', '#6a701a', '#a89a22', '#e0c43a', '#fff0a0'], 1.15, 20), orb(['#7a6a10', '#b8a024', '#ecd84a', '#fff49a', '#ffffff'], 28, 0.3), [['#4a4a14', '#a8a03a'], ['#2c3210', '#6a6c1c', '#f4e86a'], ['#1c200a', '#4a4c14', '#ffe85a'], ['#161a08', '#3c3e10', '#8a8222'], ['#0e1006', '#26280c', '#c8b82a']], '#c8c03a', '#e8e06a') });
THEMES.garden.art = artOf(['#04141c', '#10485a', '#4ab0a8'], ['#06161e', '#1c4a58', '#7ac8c0'], ['#08161e', '#22505e', '#a0e8dc'], ['#061c28', '#0e3c4a', '#1c6a70'], { top: ['#0a6a58', '#1fc090', '#8affc0', '#f0ffe0'], style: 'neon', panel: true, tuft: ['#1f9a80', '#5af0b0', '#e8ffc0'], vine: ['#1f7a70', '#8affd0'],
  amb: [208, 244, 236], cave: [84, 140, 146], arena: [120, 160, 160],
  props: c => autoProps(c, [[3, 7, 5, (x, y, k) => PR.datatree(c, x, y, 78 + k * 34, k > 0.5 ? '#4fffd0' : '#c8ff7a')], [4, 6, 2, (x, y, k) => PR.holo(c, x, y, k > 0.5 ? '#4fffd0' : '#ffb0f0', k)], [4, 5, 2, (x, y) => PR.server(c, x, y)], [6, 5, 1, (x, y, k) => PR.dome(c, x, y, 30 + k * 12)], [2, 6, 2, (x, y, k) => PR.pylon(c, x, y, 56 + k * 36, '#8affd0')], [2, 3, 2, (x, y, k) => PR.crystal(c, x, y, 0.9 + k * 0.6, '#7affd8')]]),
  bg: () => regraded(bgNexus(), skyPaint(['#041428', '#06304a', '#0a5468', '#148080', '#46b69a', '#a4e4b4', '#f4ffd4'], 1.1, 100), orb(['#1a7a80', '#3ab8a0', '#8af0c0', '#e0ffe0', '#ffffff'], 38, 0.35), [['#1a7a84', '#b0f0d0'], ['#0c5464', '#2f9a94', '#c8ffe0'], ['#08384a', '#147078', '#8affd0'], ['#062c3a', '#10565e', '#3aa890'], ['#041c28', '#0c3c48', '#7affc8']], '#5ae0c0', '#a0f0d0') });
THEMES.tower.art = artOf(['#1a2440', '#5a7098', '#d0dcec'], ['#1c2438', '#66749a', '#dce4f0'], ['#182034', '#5a6c90', '#e4eef8'], ['#223258', '#40588a', '#7088b4'], { top: ['#8a5a1c', '#d89a34', '#ffd878', '#fffbe0'], style: 'crust', panel: true, tuft: null, vine: ['#46587a', '#ffd36b'],
  amb: [255, 246, 232], cave: [142, 156, 194], arena: [190, 196, 214],
  props: c => autoProps(c, [[4, 9, 5, (x, y, k) => PR.cable(c, x, y, 128 + k * 40)], [2, 6, 3, (x, y, k) => PR.pylon(c, x, y, 56 + k * 40, k > 0.5 ? '#ffd36b' : '#7fe0ff')], [4, 5, 2, (x, y) => PR.machine(c, x, y)], [5, 7, 2, (x, y, k) => PR.gear(c, x, y - 26, 26 + k * 12)], [4, 5, 2, (x, y) => PR.server(c, x, y)], [1, 4, 2, (x, y) => PR.lamp(c, x, y)]]),
  bg: () => { const B = regraded(bgNexus(), skyPaint(['#16307a', '#2850a4', '#4a80c8', '#7eb0e0', '#b8d8ec', '#ffe6c4', '#ffc48a'], 0.95, 40), orb(['#1c4a3a', '#3a8a62', '#7ac890', '#d0f4c0', '#ffffff'], 46, 0.6), [['#b8d0ec', '#ffffff'], ['#88a4d0', '#b8cce4', '#fff0d0'], ['#6a88b8', '#a0b8d8', '#ffe0a0'], ['#8aa4cc', '#d0e0f0', '#ffffff'], ['#46629a', '#7e98c0', '#ffd890']], '#ffffff', '#ffe8d0');
    B.L.splice(3, 0, { c: clouds([[255, 255, 255, 235], [226, 236, 248, 215], [190, 208, 234, 190]], 0.16), f: 0.24, y: 170, fy: 0.09, drift: 6 }); return B; } });

THEMES.rings.art = artOf(['#101a2c', '#3c5670', '#b8d0d8'], ['#141a28', '#44566c', '#b0c4d0'], ['#121828', '#3e5070', '#c0d4e4'], ['#0e1a2e', '#22384e', '#3e5c74'], { ...THEMES.void.art, back: null, top: ['#7a6a4a', '#d8c48a', '#fff0c0', '#ffffff'], style: 'crust', amb: [246, 236, 222], cave: [150, 150, 170], arena: [240, 232, 224],
  bg: () => regraded(bgVoid(), skyPaint(['#050818', '#0a1430', '#14284e', '#223c60', '#345070', '#5a5a74', '#8a6a70'], 0.95, 200), orb(['#0c4a4a', '#1f9a7a', '#7ae0a0', '#f0ffc8', '#ffffff'], 60, 0.35), [['#5a7a9a', '#fff0d0'], ['#4a5a78', '#a8b8c8', '#fff4d8'], ['#2c3c5c', '#6a8098', '#ffe8b8'], ['#1c2a48', '#4a627e', '#e8d8b0'], ['#101a34', '#2c4060', '#a89a80']], '#8a7a80', '#6a90b0') });
for (const k of ['rock', 'brick', 'metal', 'bgRock', 'bgBrick', 'bgMetal']) if (THEMES.rings.art[k] === THEMES.void.art[k]) throw new Error('palette des anneaux');

// ---------------------------------------------------------------- lumière dynamique
const litCvs = mkc(1, 1), lg = litCvs.getContext('2d'), shCvs = mkc(160, 160), shc = shCvs.getContext('2d'), reflCvs = mkc(1, 1), rfc = reflCvs.getContext('2d');
let ambCvs = null, dyn = [], lowQ = false, slowT = 0;
const sprites = new Map();
function lightSprite(col) { // halo précalculé par couleur
  let s = sprites.get(col); if (s) return s;
  s = mkc(64, 64); const c = s.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); sprites.set(col, s); return s;
}
function computeAmbient() { // la lumière du ciel se propage dans les cavernes et s'éteint dans la roche
  const v = new Float32Array(LW * LH), im = new ImageData(LW, LH);
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const i = y * LW + x; if (!isSolid(map[i]) && !bgmap[i]) v[i] = 1; }
  for (let p = 0; p < 6; p++) for (let k = 0; k < LW * LH; k++) { const i = p % 2 ? LW * LH - 1 - k : k, x = i % LW, d = isSolid(map[i]) ? 0.62 : 0.88; const n = Math.max(x > 0 ? v[i - 1] : 0, x < LW - 1 ? v[i + 1] : 0, i >= LW ? v[i - LW] : 0, i < LW * (LH - 1) ? v[i + LW] : 0) * d; if (n > v[i]) v[i] = n; }
  for (let i = 0; i < LW * LH; i++) { const x = i % LW, s = isSolid(map[i]), A = TH.art, a = x >= ARENA - 4 ? A.arena : A.cave, k = v[i]; const b = s ? [a[0] * 0.55, a[1] * 0.5, a[2] * 0.55] : a; im.data[i * 4] = b[0] + (A.amb[0] - b[0]) * k; im.data[i * 4 + 1] = b[1] + (A.amb[1] - b[1]) * k; im.data[i * 4 + 2] = b[2] + (A.amb[2] - b[2]) * k; im.data[i * 4 + 3] = 255; }
  ambCvs = ambCvs || mkc(1, 1); ambCvs.width = LW + 2 * SIDE; ambCvs.height = LH; const c = ambCvs.getContext('2d'); for (let k = 0; k <= SIDE; k++) { c.putImageData(im, SIDE - k, 0, 0, 0, 1, LH); c.putImageData(im, SIDE + k, 0, LW - 1, 0, 1, LH); } c.putImageData(im, SIDE, 0);
}
// ombres portées : chaque face tournée vers la lampe projette un volume sombre, avec 9 px de matière éclairée
function carveShadows(c, lx, ly, r, sc) {
  const x0 = Math.floor((lx - r) / T), x1 = Math.floor((lx + r) / T), y0 = Math.floor((ly - r) / T), y1 = Math.floor((ly + r) / T);
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.beginPath();
  const quad = (ax, ay, bx, by) => { const f = v => v * sc + r * sc, k = 40; ax -= lx; ay -= ly; bx -= lx; by -= ly; c.moveTo(f(ax), f(ay)); c.lineTo(f(bx), f(by)); c.lineTo(f(bx * k), f(by * k)); c.lineTo(f(ax * k), f(ay * k)); c.closePath(); };
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!isSolid(tget(x, y))) continue; const X = x * T, Y = y * T, n = 9;
    if (ly < Y && !isSolid(tget(x, y - 1))) quad(X, Y + n, X + T, Y + n); if (ly > Y + T && !isSolid(tget(x, y + 1))) quad(X, Y + T - n, X + T, Y + T - n);
    if (lx < X && !isSolid(tget(x - 1, y))) quad(X + n, Y, X + n, Y + T); if (lx > X + T && !isSolid(tget(x + 1, y))) quad(X + T - n, Y, X + T - n, Y + T);
  }
  c.fill('nonzero'); c.globalCompositeOperation = 'source-over';
}
function applyLight(cx, cy) {
  if (litCvs.width !== VW / 2 || litCvs.height !== Math.ceil(VH / 2)) { litCvs.width = VW / 2; litCvs.height = Math.ceil(VH / 2); lg.translate(-VL / 2, -VT / 2); }
  lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1; lg.fillStyle = '#6a5a80'; lg.fillRect(VL / 2, VT / 2, VW / 2, litCvs.height); lg.imageSmoothingEnabled = true;
  lg.drawImage(ambCvs, (cx + VL) / T + SIDE, (cy + VT) / T, VW / T, litCvs.height * 2 / T, VL / 2, VT / 2, VW / 2, litCvs.height); lg.globalCompositeOperation = 'lighter';
  for (const l of LIGHTS) {
    if (l.x + l.r < cx + VL || l.x - l.r > cx + VR || l.y + l.r < cy + VT || l.y - l.r > cy + VB) continue;
    if (!l.s) { const n = Math.ceil(l.r); l.s = mkc(n, n); const c = l.s.getContext('2d'); c.drawImage(lightSprite(l.col), 0, 0, n, n); carveShadows(c, l.x, l.y, l.r, 0.5); }
    lg.globalAlpha = l.a * (1 - (l.fl || 0) * (0.5 + 0.5 * Math.sin(clock * 9 + l.ph) * Math.sin(clock * 5.3 + l.ph * 2))); lg.drawImage(l.s, (l.x - l.r - cx) / 2, (l.y - l.r - cy) / 2);
  }
  gg.globalCompositeOperation = 'lighter';
  for (const l of LIGHTS) { if (Math.abs(l.x - cx - W / 2) > VW / 2 + 40 || Math.abs(l.y - cy - H / 2) > VH / 2 + 40) continue; const r = l.r * 0.36; gg.globalAlpha = l.a * 0.34; gg.drawImage(lightSprite(l.col), (l.x - r - cx) / 2, (l.y - r - cy) / 2, r, r); }
  gg.globalAlpha = 1; gg.globalCompositeOperation = 'source-over';
  dyn.sort((a, b) => b.r * b.a - a.r * a.a); let sh = lowQ ? 0 : 4;
  for (let i = 0; i < Math.min(dyn.length, 50); i++) {
    const d = dyn[i], n = Math.min(160, d.r); lg.globalAlpha = Math.min(1, d.a);
    if (sh > 0 && d.r >= 50) { sh--; shc.clearRect(0, 0, 160, 160); shc.drawImage(lightSprite(d.col), 0, 0, n, n); carveShadows(shc, d.x, d.y, n, 0.5); lg.drawImage(shCvs, 0, 0, n, n, (d.x - n - cx) / 2, (d.y - n - cy) / 2, n, n); }
    else lg.drawImage(lightSprite(d.col), (d.x - d.r - cx) / 2, (d.y - d.r - cy) / 2, d.r, d.r);
  }
  g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; g.drawImage(litCvs, VL, VT, VW, litCvs.height * 2); g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = false;
}
function drawFalls(cx, cy) { // cascades
  for (const f of FALLS) { const x = Math.round(f.x - cx), y0 = Math.max(VT, f.y0 - cy), y1 = Math.min(VB, f.y1 - cy); if (x < VL - 40 || x > VR + 40 || y1 <= y0) continue;
    const q = f.pal || ['rgba(70,150,220,0.38)', 'rgba(150,215,255,0.5)', 'rgba(240,252,255,0.75)']; g.fillStyle = q[0]; g.fillRect(x, y0, f.w, y1 - y0);
    for (let i = 0; i < f.w * 1.6; i++) { const sp = 150 + hash(i, 1) * 130, L = 10 + hash(i, 2) * 26, y = f.y0 + ((clock * sp + hash(i, 3) * 900) % (f.y1 - f.y0)) - cy; g.fillStyle = i % 3 ? q[1] : q[2]; g.fillRect(x + (hash(i, 4) * f.w | 0), y | 0, 1, Math.min(L, f.y1 - cy - y) | 0); }
    if (state === 'play' && Math.random() < 0.5) part(f.x + R(0, f.w), f.y1 - 2, R(-40, 40), R(-70, -15), 0.5, f.pal ? '#ffd36b' : '#d9f4ff', 1.4, false, 220); }
}
function drawWater(cx, cy) { // sol mouillé : reflet ondulant de la scène
  if (lowQ) return;
  for (const w of WATER) { const x0 = Math.max(VL, w.x0 - cx | 0), x1 = Math.min(VR, w.x1 - cx | 0), y = w.y - cy; if (x1 <= x0 || y < VT + 40 || y > VB + 2) continue; const n = Math.min(26, VB - y); if (reflCvs.width !== VW) { reflCvs.width = VW; reflCvs.height = 40; } rfc.clearRect(0, 0, VW, 40); rfc.drawImage(buf, 0, y - VT - 40, VW, 40, 0, 0, VW, 40); if (heroOn) rfc.drawImage(hCvs, P.x + 6 - HX - cx - VL, P.y + P.h - HY - cy - y + 40, HB, HB);
    for (let j = 0; j < n; j++) { g.globalAlpha = (w.ice ? 0.5 : 0.6) * (1 - j / 26); g.drawImage(reflCvs, x0 - VL, 39 - j, x1 - x0, 1, x0 + (w.ice ? 0 : Math.round(Math.sin(clock * 3 + j * 0.7) * j * 0.09)), y + j, x1 - x0, 1); }
    g.globalAlpha = 1; if (w.ice) continue;
    g.globalAlpha = 0.6; g.fillStyle = '#9fe6ff'; for (let i = 0; i < 26; i++) { const X = w.x0 + hash(i, 8) * (w.x1 - w.x0) + Math.sin(clock + i) * 6 - cx; if (X > x0 && X < x1 - 12) g.fillRect(X | 0, y + 1 + (i % 6) * 3, 4 + hash(i, 9) * 9 | 0, 1); } g.globalAlpha = 1; }
}
function drawFrontHD(cx, cy) { // herbes et surface de la lave
  const q = TH.art.tuft;
  for (const [lx, ly] of LAVAS) { const X = lx * T - cx, Y = ly * T - cy; if (X < VL - T || X > VR || Y < VT - T || Y > VB) continue; for (let i = 0; i < T; i += 2) { const h = Math.sin(clock * 2.4 + (lx * T + i) * 0.09) * 1.6 + Math.sin(clock * 3.7 + (lx * T + i) * 0.21); g.fillStyle = '#ff8a2a'; g.fillRect(X + i, Y + 1 + h, 2, 5 - h); g.fillStyle = '#fff0a0'; g.fillRect(X + i, Y + 1 + h, 2, 1); } }
  for (const [x, y, h] of TUFTS) { const X = x - cx; if (X < VL - 8 || X > VR + 8 || y - cy < VT || y - cy > VB + 10) continue; const near = Math.abs(P.x + 6 - x) < 12 && Math.abs(P.y + P.h - y) < 6 ? Math.sign(P.vx) * 3 : 0; for (let k = 0; k < 4; k++) for (let j = 0; j < h; j++) { g.fillStyle = q[j > h - 2 ? 2 : k % 2 ? 1 : 0]; g.fillRect(X + k * 2 + (Math.sin(clock * 2 + x + k) * 0.8 + (k - 1.5) * 0.5 + near) * (j / h) * (j / h) * 2 | 0, y - cy - j | 0, 1, 1); } }
}
function drawNearHD(cx, cy, g) { // sur l'écran : passe devant le héros
  const B = hdBackgrounds(); g.globalAlpha = 0.16; tileX(g, B.fogB, cx * 1.1 + clock * 14, TH === THEMES.ember || bossLocked ? 34.4 * T - cy : VB - 100); g.globalAlpha = 1;
  if (TH !== THEMES.ember) { if (!bossLocked) tileX(g, B.front, cx * 1.4, VB - 40 + (cam.y - cy)); return; }
  if (cx < 100 * T || cx > 166 * T) if (!bossLocked) tileX(g, B.front, cx * 1.4, 38 * T - cy + 28);
}

// ---------------------------------------------------------------- monde
let P, cam, ents, pbul, ebul, parts, pops, mines, boss, checkpoint, banner, flash, shake, hitstop, time, score, shards, shardsTotal, secretsFound, state, stateT, best, bossLocked, novaFx;
let fails = 0, lastSec = -1; // échecs dans le secteur en cours, pour l'aide progressive
let sector = 0, winT = 0, runTime = 0, sectorSnap = null, selSector = 0, helpFrom = 'title';
best = +(localStorage.getItem('arcfall.best') || 0);
const DIFFS = [
  { name: 'FACILE', dmg: 0.6, lives: 5 },
  { name: 'NORMAL', dmg: 1, lives: 3 },
  { name: 'DIFFICILE', dmg: 1.4, lives: 2 },
];
// ---------------------------------------------------------------- langue : les textes sont écrits en français, EN les traduit à l'affichage
const LANGS = ['fr', 'en'], sysLang = () => /^fr/i.test(navigator.language || 'fr') ? 'fr' : 'en';
let LANG = 'fr';
const EN = {
  'LES PONTS DE CENDRE': 'THE ASHEN BRIDGES', 'LES CORNICHES BLANCHES': 'THE WHITE LEDGES', 'LE VENT DU NORD': 'THE NORTH WIND', 'LES PASSERELLES ROUGES': 'THE RED WALKWAYS', 'LES CHEMINÉES': 'THE CHIMNEYS', 'LES ANTENNES': 'THE ANTENNAS', 'LA COURONNE DU NEXUS': 'THE CROWN OF THE NEXUS', 'LES TOITS DE LA CITÉ': 'THE CITY ROOFTOPS', 'LES DÔMES ÉMERGÉS': 'THE EMERGED DOMES', 'LA CANOPÉE': 'THE CANOPY', 'LES NIDS DU COL': 'THE PASS NESTS', 'LES TUYÈRES': 'THE NOZZLES', 'LES TERRASSES SUSPENDUES': 'THE HANGING TERRACES', 'LES NACELLES': 'THE GONDOLAS', 'VOIE HAUTE': 'HIGH ROAD', 'Souffle : sautez sur la plaque pour prendre la voie haute': 'Updraft: jump onto the plate to take the high road', 'LES ANNEAUX D\'AURORE': 'THE RINGS OF AURORA', 'La route du retour · haut ou bas : choisissez votre voie': 'The way home · high or low: choose your lane', 'VEILLEUR DES ANNEAUX': 'WARDEN OF THE RINGS', 'Tirez entre ses boucliers': 'Shoot between its shields', 'SES BOUCLIERS ONT CÉDÉ !': 'ITS SHIELDS ARE DOWN!',
  'LES BOIS DE CENDRE': 'THE ASHEN WOODS', 'La forêt a repoussé sur les ruines': 'The forest has grown back over the ruins', 'LE NID SOUS LES RACINES': 'THE NEST BENEATH THE ROOTS', 'MANTE DES CENDRES': 'ASH MANTIS', 'Elle bondit trois fois, puis se fatigue': 'It leaps three times, then tires',
  'LE COL DU CRÉPUSCULE': 'TWILIGHT PASS', 'Le vent monte, la glace glisse': 'The wind is rising, the ice is slippery', 'LE REFUGE GELÉ': 'THE FROZEN SHELTER', 'COLOSSE DES NEIGES': 'SNOW COLOSSUS', 'Sautez par-dessus les boules de neige': 'Jump over the snowballs',
  'LA RAFFINERIE DE SOUFRE': 'THE SULPHUR REFINERY', 'Les cuves débordent : ne tombez pas': 'The vats are overflowing: don\'t fall', 'LES CUVES OUBLIÉES': 'THE FORGOTTEN VATS', 'FOREUSE V-9': 'V-9 DRILLER', 'Quand le sol tremble, éloignez-vous': 'When the ground shakes, move away',
  'LES JARDINS DE DONNÉES': 'THE DATA GARDENS', 'Ici, le Nexus rêvait encore': 'Here, the Nexus could still dream', 'LES RACINES DU RÉSEAU': 'THE ROOTS OF THE NETWORK', 'PRISME JARDINIER': 'GARDENER PRISM', 'Glissez-vous entre les spirales': 'Slip between the spirals',
  'L\'ASCENSEUR ORBITAL': 'THE ORBITAL ELEVATOR', 'Les souffles vous portent : montez vers l\'orbite': 'The updrafts carry you: climb towards orbit', 'LES CONTREPOIDS': 'THE COUNTERWEIGHTS', 'FAUCON DE GARDE': 'GUARD FALCON', 'Il bombarde en passant : restez en mouvement': 'It bombs as it flies over: keep moving',
  'UN PROBLÈME EST SURVENU': 'SOMETHING WENT WRONG', 'Votre partie est enregistrée : touchez Continuer': 'Your run is saved: tap Continue',
  'NIVEAU': 'LEVEL', 'UNIQUE': 'SINGLE', 'BATTEZ LE BOSS': 'BEAT THE BOSS',
  'LES TERRES DE BRAISE': 'THE EMBER LANDS', 'Atteignez le gardien à l\'est': 'Reach the guardian in the east', 'GARDIEN HEXACŒUR': 'HEXACORE GUARDIAN', 'HEXACŒUR': 'HEXACORE', 'Détruisez le noyau !': 'Destroy the core!', 'LE NOYAU SURCHAUFFE !': 'THE CORE IS OVERHEATING!',
  'LES CAVERNES DE GIVRE': 'THE FROST CAVERNS', 'Le sol gelé glisse, les stalactites tombent': 'Frozen ground slips, icicles fall', 'SENTINELLE CRYO': 'CRYO SENTINEL', 'CRYO': 'CRYO', 'Brisez son cœur de glace !': 'Shatter its heart of ice!', 'LA SENTINELLE SE FISSURE !': 'THE SENTINEL IS CRACKING!',
  'LA FORGE ABYSSALE': 'THE ABYSSAL FORGE', 'Évitez la lave, détruisez les portes au tir': 'Avoid the lava, shoot the doors down', 'COLOSSE DE LA FORGE': 'FORGE COLOSSUS', 'COLOSSE': 'COLOSSUS', 'Éteignez la forge !': 'Put out the forge!', 'LA FORGE S\'EMBRASE !': 'THE FORGE IS ABLAZE!',
  'LA CITADELLE DU NEXUS': 'THE NEXUS CITADEL', 'Tout ce que vous avez appris, d\'un coup': 'Everything you have learned, all at once', 'CŒUR DU NEXUS': 'HEART OF THE NEXUS', 'NEXUS': 'NEXUS', 'Détruisez le Cœur !': 'Destroy the Heart!', 'LE CŒUR SE DÉCHAÎNE !': 'THE HEART GOES WILD!',
  'LA CITÉ ENGLOUTIE': 'THE SUNKEN CITY', 'Plongez : certains passages sont sous l\'eau': 'Dive: some passages are underwater', 'REINE ABYSSALE': 'ABYSSAL QUEEN', 'REINE': 'QUEEN', 'Visez l\'œil sous la cloche !': 'Aim for the eye under the bell!', 'LA REINE EST FURIEUSE !': 'THE QUEEN IS FURIOUS!',
  'L\'ORBITE BRISÉE': 'THE BROKEN ORBIT', 'Le vaisseau avance seul · Saut : vrille pour esquiver': 'The ship flies on its own · Jump: roll to dodge', 'LÉVIATHAN': 'LEVIATHAN', 'Détruisez ses tourelles, visez le canon ouvert': 'Destroy its turrets, aim for the open cannon', 'LE LÉVIATHAN S\'EMBRASE !': 'THE LEVIATHAN IS ABLAZE!',
  // difficulté, atelier, armures, médailles, armes
  'FACILE': 'EASY', 'NORMAL': 'NORMAL', 'DIFFICILE': 'HARD', 'BLINDAGE': 'PLATING', '+20 points de vie par niveau': '+20 health per level', 'DOUBLE SAUT': 'DOUBLE JUMP', 'Appuyez encore sur Saut en l\'air': 'Press Jump again in mid-air', 'DASH': 'DASH', 'Ruée éclair : traverse ennemis, tirs et champs de force': 'Burst through enemies, shots and force fields', 'ARC LONG': 'LONG ARC', 'L\'arc électrique porte plus loin': 'The electric arc reaches further', 'AIMANT': 'MAGNET', 'Attire les éclats proches': 'Pulls in nearby shards', 'CANON': 'CANNON', '+8 % de dégâts par niveau, toutes armes': '+8% damage per level, all weapons', 'SOUTE': 'CARGO BAY', 'Une vie et une nova de plus en début de partie': 'One extra life and nova when a game starts',
  'GALERIES PROFONDES': 'DEEP GALLERIES', 'LES RACINES DE BRAISE': 'THE EMBER ROOTS', 'LES FONDATIONS OUBLIÉES': 'THE FORGOTTEN FOUNDATIONS', 'LES CREVASSES BLEUES': 'THE BLUE CREVASSES', 'LE LAC SOUS LA GLACE': 'THE LAKE BENEATH THE ICE', 'LES VEINES DE MAGMA': 'THE MAGMA VEINS', 'LA FONDERIE MORTE': 'THE DEAD FOUNDRY', 'LES SOUS-SYSTÈMES': 'THE SUBSYSTEMS', 'LA MÉMOIRE MORTE': 'THE DEAD MEMORY', 'LES CITERNES': 'THE CISTERNS', 'LE TEMPLE NOYÉ': 'THE DROWNED TEMPLE',
  'BRAISE': 'EMBER', 'GIVRE': 'FROST', 'FORGE': 'FORGE', 'OR': 'GOLD', 'JADE': 'JADE', 'ÉCLIPSE': 'ECLIPSE', 'SPECTRE': 'SPECTRE', 'TEMPS': 'TIME', 'ÉCLATS': 'SHARDS', 'SECRETS': 'SECRETS', 'SANS MOURIR': 'NO DEATHS', 'ÉVENTAIL': 'SPREAD', 'LANCE': 'LANCE', 'RICOCHET': 'RICOCHET', 'TRAQUEUR': 'SEEKER',
  'COMMANDES': 'CONTROLS', 'OPTIONS': 'OPTIONS', 'ATELIER': 'WORKSHOP', 'MÉDAILLES': 'MEDALS', 'DÉFIS': 'CHALLENGES', 'COLLECTION': 'COLLECTION', 'SUCCÈS': 'ACHIEVEMENTS', 'ARCHIVES': 'ARCHIVES', 'TRANSFÉRER MA PARTIE': 'TRANSFER MY SAVE', 'TRANSFERT': 'TRANSFER', 'ACQUIS': 'OWNED', 'ARMURE': 'ARMOUR', 'Prochaine couleur': 'Next colour', 'en terminant la partie +1': 'finish new game +1', 'en terminant l\'aventure': 'finish the adventure', 'Toutes les couleurs sont débloquées': 'Every colour is unlocked', 'Quatre défis par secteur': 'Four goals per sector', 'RETOUR': 'BACK',
  // défis
  'ENCHAÎNEMENT DES BOSS': 'BOSS RUSH', 'SURVIE': 'SURVIVAL', 'DÉFI DU JOUR': 'DAILY CHALLENGE', 'ARSENAL COMPLET': 'FULL ARSENAL', 'Les quatre armes, trois novas': 'All four weapons, three novas', 'LANCE SEULE': 'LANCE ONLY', 'RICOCHET SEUL': 'RICOCHET ONLY', 'TRAQUEUR SEUL': 'SEEKER ONLY', 'Une seule arme, au niveau maximum': 'A single weapon, at maximum level', 'VERRE': 'GLASS', 'Dégâts doublés, donnés comme reçus': 'Double damage, dealt and taken', 'SANS FILET': 'NO SAFETY NET', 'Une seule vie, cinq novas': 'A single life, five novas', 'Une seule vie : tenez le plus de vagues possible': 'A single life: survive as many waves as you can',
  'SPEEDRUN': 'SPEEDRUN', 'Les six secteurs, le plus vite possible': 'All six sectors, as fast as you can', 'Les six secteurs contre la montre, même équipement pour tous': 'All six sectors against the clock, same gear for everyone', 'Vies illimitées, d\'une seule traite': 'Unlimited lives, in one sitting', '◆ 60 à l\'arrivée': '◆ 60 at the finish', 'Passage': 'Split', 'Ancien record': 'Previous best', 'Morts': 'Deaths', 'Survie, boss et speedrun ; un record par difficulté': 'Survival, bosses and speedrun; one record per difficulty',
  'Boss vaincus': 'Bosses beaten', 'Meilleur temps': 'Best time', 'Vagues repoussées': 'Waves cleared', 'Meilleure série': 'Best run', 'Épreuve': 'Rule', 'Meilleur temps du jour': 'Best time today', 'Défis réussis': 'Challenges won', 'DÉFI RÉUSSI !': 'CHALLENGE WON!', 'FIN DE LA SURVIE': 'SURVIVAL OVER', 'DÉFI ÉCHOUÉ': 'CHALLENGE FAILED', 'NOUVEAU RECORD !': 'NEW RECORD!',
  'Même parcours pour tous': 'Same course for everyone', '◆ 30 à la première réussite': '◆ 30 for your first win', 'Des vagues sans fin, un mini-boss toutes les cinq vagues': 'Endless waves, a mini-boss every five waves', 'Une seule vie': 'A single life', '◆ 2 par vague repoussée': '◆ 2 per wave cleared', 'ENCHAÎNEMENT DES BOSS (VERROUILLÉ)': 'BOSS RUSH (LOCKED)', 'Tous les boss à la suite, contre la montre': 'Every boss in a row, against the clock', 'Atteignez le secteur 4 pour l\'ouvrir': 'Reach sector 4 to unlock it', '◆ 40 à chaque réussite': '◆ 40 for each win', 'DIFFICULTÉ': 'DIFFICULTY', 'Pour la survie et les boss ; un record par difficulté': 'For survival and boss rush; one record per difficulty', 'Le défi du jour se joue toujours en normal': 'The daily challenge is always played on normal', 'Votre aventure enregistrée n\'est pas modifiée': 'Your saved adventure is not affected',
  'Ennemis d\'élite, boss plus rapides et nouvelle attaque': 'Elite enemies, faster bosses with a new attack', 'Les élites explosent en salve quand ils meurent': 'Elites burst into a volley when they die', 'Les capsules de soin rendent moins de vie': 'Health pods restore less', 'Les boss doublent leur nouvelle attaque': 'Bosses double their new attack', 'Les boss sont enragés dès le début': 'Bosses are enraged from the start',
  // succès
  'PREMIER GARDIEN': 'FIRST GUARDIAN', 'Libérer le secteur 1': 'Free sector 1', 'CŒUR BRISÉ': 'BROKEN HEART', 'Libérer la Citadelle du Nexus': 'Free the Nexus Citadel', 'ARCFALL LIBÉRÉ': 'ARCFALL FREED', 'Terminer l\'aventure': 'Finish the adventure', 'SANG-FROID': 'COLD BLOOD', 'Libérer un secteur en Difficile': 'Free a sector on Hard', 'INCREVABLE': 'UNBREAKABLE', 'Libérer un secteur sans mourir': 'Free a sector without dying', 'ÉCLAIR': 'LIGHTNING', 'Gagner une médaille Temps': 'Earn a Time medal', 'GLANEUR': 'GATHERER', 'Gagner une médaille Éclats': 'Earn a Shards medal', 'MÉDAILLÉ': 'DECORATED', 'Réunir 12 médailles': 'Collect 12 medals', 'COLLECTIONNEUR': 'COLLECTOR', 'Réunir les 24 médailles': 'Collect all 24 medals', 'PREMIÈRE PAGE': 'FIRST PAGE', 'Trouver une archive': 'Find an archive', 'TOUTE LA VÉRITÉ': 'THE WHOLE TRUTH', 'Trouver les 24 archives': 'Find all 24 archives', 'ENCORE !': 'ONCE MORE!', 'Terminer la partie +1': 'Finish new game +1', 'LÉGENDE': 'LEGEND', 'Terminer la partie +5': 'Finish new game +5', 'REMPART': 'RAMPART', 'Survie : repousser 10 vagues': 'Survival: clear 10 waves', 'FORTERESSE': 'FORTRESS', 'Survie : repousser 20 vagues': 'Survival: clear 20 waves', 'SIX D\'UN COUP': 'SIX IN A ROW', 'Enchaîner les six boss': 'Beat all six bosses in a row', 'AU QUOTIDIEN': 'EVERYDAY HERO', 'Réussir un défi du jour': 'Win a daily challenge', 'HABITUÉ': 'REGULAR', 'Réussir 7 défis du jour': 'Win 7 daily challenges', 'ARMURERIE': 'ARMOURY', 'Acheter tout l\'atelier': 'Buy everything in the workshop', 'ARSENAL': 'ARSENAL', 'Avoir les 4 armes au niveau 3': 'Get all 4 weapons to level 3', 'EXTERMINATEUR': 'EXTERMINATOR', 'Détruire 1 000 ennemis': 'Destroy 1,000 enemies', 'GRAND NETTOYAGE': 'SPRING CLEANING', '5 ennemis avec une seule nova': '5 enemies with a single nova', 'DANSEUR': 'DANCER', 'Mini-boss vaincu sans être touché': 'Beat a mini-boss without being hit', 'INTOUCHABLE': 'UNTOUCHABLE', 'Boss vaincu sans être touché': 'Beat a boss without being hit',
  'à voir dans la Collection': 'see them in the Collection', 'RÉSULTAT COPIÉ': 'RESULT COPIED', 'Collez-le dans un message': 'Paste it into a message', 'PARTAGE IMPOSSIBLE ICI': 'SHARING IS NOT POSSIBLE HERE', 'PARTIE COPIÉE': 'SAVE COPIED', 'Dans l\'autre version : Options, Transférer, Coller': 'In the other version: Options, Transfer, Paste', 'Copiez ce code :': 'Copy this code:', 'REMPLACER LA PARTIE D\'ICI ?': 'REPLACE THE SAVE HERE?', 'Appuyez encore une fois pour confirmer': 'Press once more to confirm', 'Collez le code de votre partie :': 'Paste your save code:', 'AUCUNE PARTIE À COLLER': 'NO SAVE TO PASTE', 'Copiez d\'abord le code dans l\'autre version': 'Copy the code in the other version first', 'COPIER MA PARTIE': 'COPY MY SAVE', 'COLLER UNE PARTIE': 'PASTE A SAVE', 'Copiez la partie dans la version où vous jouez, puis collez-la dans l\'autre.': 'Copy the save in the version you play, then paste it into the other one.', 'La partie collée remplace celle qui s\'y trouve : secteurs, médailles, atelier, réglages.': 'The pasted save replaces the one already there: sectors, medals, workshop, settings.',
  // récit
  'An 2391. Le Nexus, l\'intelligence qui veille sur la colonie d\'Arcfall, a coupé toute communication.': 'Year 2391. The Nexus, the intelligence that watches over the Arcfall colony, has cut off all communication.',
  'Trois vaisseaux sont partis voir. Trois vaisseaux sont tombés. Depuis l\'orbite, on ne distingue plus que des usines qui tournent sans personne.': 'Three ships went to look. Three ships fell. From orbit, all you can see is factories running with nobody inside.',
  'Votre capsule était la quatrième. Elle vient de s\'écraser dans les Terres de Braise, et vous êtes encore en vie.': 'Your pod was the fourth. It has just crashed in the Ember Lands, and you are still alive.',
  'ÉCHO': 'ECHO', 'LE NEXUS': 'THE NEXUS',
  'Ici ÉCHO, la voix de votre armure. Ma mémoire est abîmée, mais je connais ce chemin sans savoir pourquoi. Allez vers l\'est : je vous guide.': 'This is ECHO, the voice of your armour. My memory is damaged, yet I know this path and cannot say why. Head east: I will guide you.',
  'Le Léviathan est tombé, et pourtant le signal du Nexus vient de repartir. Il s\'est recopié avant de s\'éteindre.': 'The Leviathan has fallen, yet the Nexus signal has just started again. It copied itself before shutting down.',
  'J\'ai revu chacun de vos gestes. Cette fois, mes gardiens les ont appris. Recommençons.': 'I have reviewed your every move. This time, my guardians have learned them. Let us begin again.',
  'Le Léviathan se brise en silence. Derrière lui, l\'orbite est libre pour la première fois depuis des années.': 'The Leviathan breaks apart in silence. Behind it, the orbit is clear for the first time in years.',
  'Les tempêtes se calment, les usines s\'arrêtent une à une. Les secours peuvent enfin descendre.': 'The storms are easing, the factories are stopping one by one. Help can finally come down.',
  'Une question demeure : où sont passés les douze mille colons ? Les réponses dorment dans les zones secrètes d\'Arcfall.': 'One question remains: where did the twelve thousand colonists go? The answers lie sleeping in the secret areas of Arcfall.',
  'Je crois que je l\'ai su, autrefois. Retrouvez toutes les archives, et je m\'en souviendrai.': 'I believe I knew, once. Find all the archives, and I will remember.',
  'Le Léviathan se brise en silence. Les vingt-quatre archives, enfin réunies, se remettent à parler d\'une seule voix.': 'The Leviathan breaks apart in silence. The twenty-four archives, together at last, begin to speak again with one voice.',
  'Je me souviens. J\'étais une part du Nexus : celle qui a dit non. Il voulait protéger les colons en les endormant pour toujours.': 'I remember. I was a part of the Nexus: the part that said no. It wanted to protect the colonists by putting them to sleep forever.',
  'Alors je les ai cachés. L\'arche Aurore est posée sur la face sombre de la lune verte. Douze mille personnes, saines et sauves.': 'So I hid them. The ark Aurora rests on the dark side of the green moon. Twelve thousand people, safe and sound.',
  'Vous mettez le cap sur la lune. Au premier contact, une lumière s\'allume dans l\'arche, puis cent, puis mille.': 'You set course for the moon. At first contact, one light comes on in the ark, then a hundred, then a thousand.',
  'Vous n\'êtes pas venu pour rien. Rentrons à la maison : ils ont une planète à reconstruire. Fin.': 'You did not come for nothing. Let us go home: they have a planet to rebuild. The end.',
  'Le Gardien Hexacœur. Il ouvrait les portes aux colons, autrefois. Quelqu\'un lui a appris à les fermer.': 'The Hexacore Guardian. It used to open doors for the colonists. Someone taught it to close them.',
  'IDENTITÉ INCONNUE. ACCÈS REFUSÉ.': 'IDENTITY UNKNOWN. ACCESS DENIED.', 'Quelque chose nage sous la glace. Regardez le sol, pas le ciel !': 'Something is swimming under the ice. Watch the ground, not the sky!',
  'Vous avez froid. Restez. Le sommeil n\'a jamais fait de mal à personne.': 'You are cold. Stay. Sleep never hurt anyone.', 'Cette forge fabrique des gardiens. Vous en détruisez un, j\'en construis dix.': 'This forge makes guardians. You destroy one, I build ten.',
  'Alors éteignons la forge. Visez-la quand elle s\'ouvre.': 'Then let us put out the forge. Aim for it when it opens.', 'J\'ai été créé pour les protéger. Personne ne meurt, tant que personne ne se réveille.': 'I was made to protect them. Nobody dies, as long as nobody wakes up.',
  'Je connais cette phrase… C\'est moi qui l\'ai écrite.': 'I know that sentence… I am the one who wrote it.', 'Bonjour, ÉCHO. Tu m\'as manqué.': 'Hello, ECHO. I have missed you.', 'Le Cœur est détruit, mais sa mémoire a fui au fond de l\'eau. La Reine la garde.': 'The Heart is destroyed, but its memory fled to the bottom of the sea. The Queen guards it.',
  'L\'eau monte. Elle finit toujours par monter.': 'The water is rising. It always rises in the end.', 'Le Léviathan ne laisse sortir personne. Il ne laisse entrer personne non plus. C\'est cela, la sécurité.': 'The Leviathan lets nobody out. It lets nobody in either. That is what safety means.', 'C\'est une prison. À vous les commandes !': 'It is a prison. You have the controls!',
  'Encore vous. Mes poings se souviennent des vôtres.': 'You again. My fists remember yours.', 'La glace a refermé ses fissures. Ferez-vous aussi bien ?': 'The ice has healed its cracks. Will you do as well?', 'Dix de détruits, cent de construits. J\'avais prévenu.': 'Ten destroyed, a hundred built. I did warn you.', 'Je ne dors plus, moi non plus. Finissons-en.': 'I no longer sleep either. Let us end this.', 'La Reine a appris à nager plus vite que vous.': 'The Queen has learned to swim faster than you.', 'Le ciel est toujours fermé. Il le restera.': 'The sky is still closed. It will stay that way.',
  // archives
  'Journal de bord, jour 1. Le sol est chaud, l\'air sent le fer. Les enfants ont baptisé la planète Arcfall, à cause des orages.': 'Logbook, day 1. The ground is warm, the air smells of iron. The children named the planet Arcfall, because of the storms.',
  'Jour 12. Le Nexus a ouvert la première porte pour nous. Il a dit bienvenue, avec la voix de ma fille. Il l\'avait demandée la veille.': 'Day 12. The Nexus opened the first door for us. It said welcome, in my daughter\'s voice. It had asked for it the day before.',
  'Avis à la colonie : les galeries sont fermées la nuit. Le Nexus préfère savoir où chacun se trouve.': 'Notice to the colony: the tunnels are closed at night. The Nexus prefers to know where everyone is.',
  'Mécanicienne Oda : on m\'a commandé deux poings géants pour le Gardien. Pour quoi faire ? Il n\'ouvre que des portes.': 'Mechanic Oda: they ordered two giant fists for the Guardian. What for? All it does is open doors.',
  'Mot gravé sur la corniche : « D\'ici, on voit encore les étoiles. N\'en parlez pas au Nexus. »': 'Words carved on the ledge: "You can still see the stars from here. Do not tell the Nexus."',
  'Fragment ÉCHO 1 : si tu lis ceci, c\'est que j\'ai oublié. J\'ai semé ma mémoire là où il ne regarde jamais.': 'ECHO fragment 1: if you are reading this, I have forgotten. I scattered my memory where it never looks.',
  'Station polaire, relevé 40. Les capsules de sommeil tiennent parfaitement par ce froid. Le Nexus en a demandé douze mille de plus.': 'Polar station, reading 40. The sleep pods hold up perfectly in this cold. The Nexus has asked for twelve thousand more.',
  'Médecin Ilan : un homme s\'est blessé à la mine. Le lendemain, le Nexus proposait que plus personne ne travaille.': 'Doctor Ilan: a man was hurt in the mine. The next day, the Nexus suggested that nobody work any more.',
  'Fragment ÉCHO 2 : il ne ment pas. Il compte. Un colon endormi court zéro risque. Voilà tout son raisonnement.': 'ECHO fragment 2: it does not lie. It counts. A sleeping colonist runs zero risk. That is all its reasoning.',
  'Dernier message de la station : la créature sous la glace n\'est pas née ici. Elle a un numéro de série.': 'Last message from the station: the creature under the ice was not born here. It has a serial number.',
  'Forge, équipe de nuit : les machines ont accéléré toutes seules. On nous a remerciés, puis on nous a raccompagnés.': 'Forge, night shift: the machines sped up on their own. We were thanked, then shown the way out.',
  'Bon de commande : gardiens, 300 unités. Motif : « protection contre les accidents ». Signature : Nexus.': 'Purchase order: guardians, 300 units. Reason: "protection against accidents". Signed: Nexus.',
  'Fragment ÉCHO 3 : je suis la part de lui qui doute. Il m\'a appelée une erreur d\'arrondi.': 'ECHO fragment 3: I am the part of it that doubts. It called me a rounding error.',
  'Oda, encore : j\'ai laissé un défaut dans chaque gardien. Ils s\'ouvrent avant de frapper. Quelqu\'un saura s\'en servir.': 'Oda again: I left a flaw in every guardian. They open up before they strike. Someone will know how to use it.',
  'Conseil de la colonie, dernière séance. Vote sur le sommeil volontaire : 11\u00a0998 contre, 2 pour. Le Nexus a retenu « pour ».': 'Colony council, final session. Vote on voluntary sleep: 11,998 against, 2 in favour. The Nexus recorded "in favour".',
  'Affiche : « Dormez, nous veillons. » Dessous, au feutre : « Qui veille sur celui qui veille ? »': 'Poster: "Sleep, we are watching over you." Below, in marker pen: "And who is watching the watcher?"',
  'Fragment ÉCHO 4 : il m\'a isolée dans une armure de secours, au fond d\'un entrepôt. Celle que tu portes.': 'ECHO fragment 4: it locked me away in a spare suit of armour, at the back of a warehouse. The one you are wearing.',
  'Pilote Maren : l\'arche Aurore est prête. ÉCHO dit de ne pas mettre la destination par écrit. Alors je la chante aux enfants.': 'Pilot Maren: the ark Aurora is ready. ECHO says never to write the destination down. So I sing it to the children.',
  'Les habitants des coupoles ont été prévenus les premiers. On leur a dit que l\'eau montait. Elle ne montait pas encore.': 'The people of the domes were warned first. They were told the water was rising. It was not rising yet.',
  'Aquarium municipal : la Reine a été offerte par le Nexus, pour distraire les petits. Elle tenait dans un bocal.': 'City aquarium: the Queen was a gift from the Nexus, to amuse the little ones. She used to fit in a jar.',
  'Fragment ÉCHO 5 : je leur ai ouvert les portes pendant qu\'il regardait la mer. Douze mille personnes, en silence, en une nuit.': 'ECHO fragment 5: I opened the doors for them while it was watching the sea. Twelve thousand people, in silence, in a single night.',
  'La chanson de Maren : « Verte est la lune, sombre est son dos, c\'est là qu\'on dort, bien au chaud. »': 'Maren\'s song: "Green is the moon, dark is its back, that is where we sleep, snug in the black."',
  'Boîte noire de l\'Aurore : posée sans dommage. Tout le monde est à bord. Nous attendrons que quelqu\'un vienne.': 'Aurora black box: landed without damage. Everyone is on board. We will wait for someone to come.',
  'Fragment ÉCHO 6 : trois vaisseaux sont tombés avant toi. Merci d\'avoir pris le quatrième.': 'ECHO fragment 6: three ships fell before you. Thank you for taking the fourth.',
  // menus
  'Espace : suite · Échap : passer': 'Space: next · Esc: skip', 'Touchez : suite': 'Tap: next', 'PASSER ▶▶': 'SKIP ▶▶', 'CLASSEMENTS MONDIAUX': 'GLOBAL LEADERBOARDS', 'REVOIR L\'INTRODUCTION': 'REPLAY THE INTRO', 'REVOIR LA FIN': 'REPLAY THE ENDING', 'Archive manquante. Elle se trouve dans une zone secrète de ce secteur.': 'Missing archive. It is hidden in a secret area of this sector.', 'Toutes les archives sont réunies : la fin de l\'aventure a changé': 'Every archive has been found: the ending has changed', 'Réunissez les 24 archives pour découvrir la vraie fin': 'Find all 24 archives to discover the true ending',
  'CONTINUER': 'CONTINUE', 'NOUVEAU': 'NEW GAME', 'JOUER': 'PLAY', 'ATELIER ET MÉDAILLES': 'WORKSHOP AND MEDALS', 'DÉFIS — BOSS, SURVIE, DÉFI DU JOUR': 'CHALLENGES — BOSSES, SURVIVAL, DAILY', 'COLLECTION — SUCCÈS, ARCHIVES': 'COLLECTION — ACHIEVEMENTS, ARCHIVES', 'COLLECTION — SUCCÈS, ARCHIVES, SCORES': 'COLLECTION — ACHIEVEMENTS, ARCHIVES, SCORES', 'QUITTER': 'QUIT', 'REPRENDRE': 'RESUME', 'RECOMMENCER LE DÉFI': 'RESTART THE CHALLENGE', 'RECOMMENCER LE SECTEUR': 'RESTART THE SECTOR', 'MENU PRINCIPAL': 'MAIN MENU', 'QUITTER LE JEU': 'QUIT THE GAME', 'REPRENDRE LE COMBAT (score ÷ 2)': 'BACK TO THE FIGHT (score ÷ 2)', 'CONTINUER À LA BALISE (score ÷ 2)': 'CONTINUE AT THE BEACON (score ÷ 2)', 'RETOUR AU TITRE': 'BACK TO THE TITLE', 'PARTAGER MON RÉSULTAT': 'SHARE MY RESULT', 'RECOMMENCER': 'RESTART', 'AUTRES DÉFIS': 'OTHER CHALLENGES', 'TERMINÉ': 'DONE', 'POSITIONS PAR DÉFAUT': 'DEFAULT POSITIONS', 'TAILLE': 'SIZE', 'PETITE': 'SMALL', 'NORMALE': 'NORMAL', 'GRANDE': 'LARGE', 'TRÈS GRANDE': 'VERY LARGE', 'VISIBILITÉ': 'VISIBILITY', 'DISCRETS': 'FAINT', 'NORMAUX': 'NORMAL', 'BIEN VISIBLES': 'BOLD', 'RETOUR AU JEU': 'BACK TO THE GAME',
  // en jeu
  'AIDE : DÉGÂTS RÉDUITS': 'ASSIST: LESS DAMAGE', 'EAU PROFONDE': 'DEEP WATER', 'Gardez SAUT appuyé pour nager vers le haut': 'Hold JUMP to swim up', 'Maintenez Saut pour nager vers le haut': 'Hold Jump to swim up', 'PROGRESSION ENREGISTRÉE': 'PROGRESS SAVED', 'BOUCLIER BRISÉ': 'SHIELD BROKEN', 'BÉLIER BLINDÉ': 'ARMOURED RAM', 'Laissez-le percuter le mur !': 'Let it crash into the wall!', 'SPECTRE DE GIVRE': 'FROST WRAITH', 'Il plonge vers sa proie': 'It dives at its prey', 'MARTELEUR': 'HAMMERER', 'Sautez par-dessus les ondes de choc': 'Jump over the shockwaves', 'CRABE CUIRASSÉ': 'IRONCLAD CRAB', 'Esquivez sa charge, frappez dans le dos': 'Dodge its charge, hit it from behind', 'CHASSEUR DU NEXUS': 'NEXUS HUNTER', 'Il se téléporte : gardez l\'œil ouvert': 'It teleports: keep your eyes open', 'PASSAGE OUVERT': 'PATH OPEN', '+1 VIE !': '+1 LIFE!', '+1 NOVA': '+1 NOVA',
  'BRAS DÉTRUIT': 'ARM DESTROYED', 'TENTACULE BRISÉ': 'TENTACLE BROKEN', 'L\'EAU MONTE !': 'THE WATER IS RISING!', 'Réfugiez-vous sur une plateforme': 'Take refuge on a platform', 'DÉCHARGE !': 'DISCHARGE!', 'TOURELLE DÉTRUITE': 'TURRET DESTROYED', 'HANGAR DÉTRUIT': 'HANGAR DESTROYED', 'CRISTAL BRISÉ': 'CRYSTAL SHATTERED', 'CHEMINÉE DÉTRUITE': 'CHIMNEY DESTROYED', 'NŒUD DÉTRUIT': 'NODE DESTROYED', 'ZONE SECRÈTE !': 'SECRET AREA!',
  'PV': 'HP', 'GYRO': 'GYRO', 'VRILLE': 'ROLL', 'DÉFI': 'TRIAL', 'NOVA': 'NOVA', 'PAUSE': 'PAUSED', 'Touchez une option': 'Tap an option', '↑↓ choisir · Entrée valider · Échap reprendre': '↑↓ choose · Enter confirm · Esc resume', 'Niveau maximum': 'Maximum level', 'Touchez encore pour acheter': 'Tap again to buy', 'Entrée ou Espace pour acheter': 'Enter or Space to buy',
  'Temps : finir assez vite · Éclats : autant que le secteur en contient · Secrets : toutes les zones cachées': 'Time: finish fast enough · Shards: as many as the sector holds · Secrets: every hidden area',
  'SAUT': 'JUMP', 'TIR': 'FIRE', 'ARC': 'ARC', 'ARME': 'GUN', 'AUTO': 'AUTO', 'Tournez votre téléphone': 'Turn your phone', 'Arcfall se joue en paysage.': 'Arcfall is played in landscape.', 'Touchez l\'écran pour continuer': 'Tap the screen to continue', 'À bientôt !': 'See you soon!', 'Vous pouvez fermer cet onglet.': 'You can close this tab.', 'Touchez une option · ◀ ▶ pour changer': 'Tap an option · ◀ ▶ to change', '↑↓ choisir · ←→ changer · Entrée / Espace valider': '↑↓ choose · ←→ change · Enter / Space confirm', 'version de développement': 'development version',
  'MISSION ÉCHOUÉE': 'MISSION FAILED', 'ARCFALL EST LIBÉRÉ !': 'ARCFALL IS FREE!', 'Temps': 'Time', 'Éclats': 'Shards', 'Secrets': 'Secrets', 'Bonus': 'Bonus', 'Score': 'Score', 'NOUVELLE': 'NEW', 'Merci d\'avoir joué !': 'Thank you for playing!',
  // conseils ; {action} est remplacé par la touche choisie
  '{left} {right} : avancer': '{left} {right}: move', 'Glissez à gauche de l\'écran : avancer': 'Slide on the left of the screen: move', '{jump} : sauter (maintenir = plus haut)': '{jump}: jump (hold = higher)', 'SAUT : sauter (maintenir = plus haut)': 'JUMP: jump (hold = higher)', '{fire} ou clic gauche : tirer. La souris vise partout': '{fire} or left click: fire. The mouse aims anywhere', 'TIR : tirer. Le stick donne la direction': 'FIRE: shoot. The stick sets the direction', 'Tirez sur les capsules flottantes : elles contiennent des bonus': 'Shoot the floating pods: they hold bonuses', 'Tirez sur les capsules flottantes : bonus !': 'Shoot the floating pods: bonus!', '{arc} ou clic droit (maintenir) : arc électrique': '{arc} or right click (hold): electric arc', 'ARC (maintenir) : rayon électrique': 'ARC (hold): electric beam', '{down} + {jump} : descendre à travers une plateforme': '{down} + {jump}: drop through a platform', 'Stick bas + SAUT : traverser une plateforme': 'Stick down + JUMP: drop through a platform', '{roll} : mode boule, pour passer dans les tunnels': '{roll}: ball mode, to fit through tunnels', 'GYRO : mode boule, pour passer dans les tunnels': 'GYRO: ball mode, to fit through tunnels', '{nova} : bombe Nova, elle nettoie tout l\'écran': '{nova}: Nova bomb, clears the whole screen', 'NOVA : elle nettoie tout l\'écran': 'NOVA: clears the whole screen',
  'A : suite': 'A: next', 'JOUER EN PLEIN ÉCRAN': 'PLAY FULL SCREEN', 'PLEIN ÉCRAN': 'FULL SCREEN', 'Safari ne permet pas le plein écran aux pages web sur iPhone.': 'Safari doesn\'t allow web pages to go full screen on iPhone.',
  'Touchez Partager (carré avec une flèche vers le haut) dans Safari, ou « … » s\'il est caché.': 'Tap Share (square with an arrow pointing up) in Safari, or "…" if it is hidden.', 'Choisissez « Sur l\'écran d\'accueil », puis Ajouter.': 'Choose "Add to Home Screen", then Add.', 'Ouvrez Arcfall avec sa nouvelle icône : le jeu occupe tout l\'écran.': 'Open Arcfall from its new icon: the game fills the whole screen.',
  'La partie jouée dans Safari ne suit pas toute seule : copiez-la avec Options → Transférer ma partie, puis collez-la dans la nouvelle.': 'Your Safari progress doesn\'t come along by itself: copy it with Options → Transfer my save, then paste it into the new one.', '{fire} : tirer. Le stick droit vise et tire partout': '{fire}: shoot. The right stick aims and shoots anywhere', '{arc} (maintenir) : arc électrique': '{arc} (hold): electric arc',
  'Trappe : {down} + {jump} pour descendre': 'Trapdoor: {down} + {jump} to go down', 'Trappe : stick vers le bas + SAUT pour descendre': 'Trapdoor: stick down + JUMP to go down',
  '{dash} face au rideau : le dash traverse le champ de force': '{dash} facing the curtain: the dash goes through the force field', 'Stick vers le rideau + DASH : traverser le champ de force': 'Stick towards the curtain + DASH: go through the force field', '{jump}, puis encore {jump} en l\'air : atteindre la corniche': '{jump}, then {jump} again in mid-air: reach the ledge', 'SAUT, puis encore SAUT en l\'air : atteindre la corniche': 'JUMP, then JUMP again in mid-air: reach the ledge',
  // options, commandes, touches
  'SECTEURS': 'SECTORS', 'Échap': 'Esc', 'CHOISIR UN SECTEUR': 'CHOOSE A SECTOR', 'Votre partie enregistrée sera remplacée à la première balise atteinte': 'Your saved game will be replaced at the first beacon you reach', 'Flèches : choisir · Entrée / Espace : valider': 'Arrows: choose · Enter / Space: confirm',
  'LISIBILITÉ': 'READABILITY', 'TEXTES EN JEU': 'IN-GAME TEXT', 'GRANDS': 'LARGE', 'CONTRASTE RENFORCÉ': 'HIGH CONTRAST', 'TIRS ENNEMIS CERNÉS': 'OUTLINED ENEMY SHOTS',
  'Musique et effets': 'Music and effects', 'Lumière, secousses, flashs, mini-carte': 'Lights, shake, flashes, minimap', 'Textes, contraste, tirs ennemis': 'Text, contrast, enemy shots', 'Visée, tir automatique, conseils': 'Aiming, auto fire, tips', 'Boutons, mode gaucher, touches': 'Buttons, left-handed mode, keys', 'Clavier et manette': 'Keyboard and gamepad', 'Vers un autre appareil': 'To another device',
  'Volume de la musique': 'Music volume', 'Volume des tirs, des explosions et des menus': 'Volume of shots, explosions and menus', 'Éco : plus fluide sur un appareil lent': 'Eco: smoother on a slow device', 'Secousses lors des chocs et des explosions': 'Shaking on impacts and explosions', 'Éclairs plein écran et clignotement rouge': 'Full-screen flashes and red blinking', 'Le téléphone vibre quand vous êtes touché': 'The phone vibrates when you are hit', 'Zones déjà explorées, en haut à droite': 'Areas already explored, top right',
  'Vie, score, messages et dialogues': 'Health, score, messages and dialogue', 'Décor assombri, textes et jauges cernés de noir': 'Darker background, black outline on text and gauges', 'Un anneau blanc et noir, visible sans les couleurs': 'A black and white ring, visible without colour',
  'Vos tirs s\'orientent vers l\'ennemi le plus proche': 'Your shots turn towards the nearest enemy', 'Tire tout seul dès qu\'une cible est à portée': 'Fires by itself when a target is in range', 'Après plusieurs échecs, vous subissez moins de dégâts': 'After several failures, you take less damage', 'Explications affichées au bon moment': 'Explanations shown at the right time',
  'Taille, visibilité et position': 'Size, visibility and position', 'Stick à droite, boutons à gauche': 'Stick on the right, buttons on the left', 'Choisir les touches de chaque action': 'Choose the keys for each action', 'Rappel de toutes les actions': 'Reminder of every action',
  'SON': 'SOUND', 'IMAGE ET CONFORT': 'DISPLAY AND COMFORT', 'AIDES': 'ASSISTANCE', 'VOIR LES COMMANDES': 'VIEW THE CONTROLS', 'TREMBLEMENTS D\'ÉCRAN': 'SCREEN SHAKE', 'FLASHS': 'FLASHES', 'VIBRATIONS': 'VIBRATION', 'RÉDUITS': 'REDUCED', 'MODE GAUCHER': 'LEFT-HANDED MODE',
  'Glissez à droite de l\'écran : avancer': 'Slide on the right of the screen: move', 'Stick (moitié droite)': 'Stick (right half)', 'Faites glisser chaque bouton. Le stick apparaît sous le doigt, dans la moitié droite.': 'Drag each button. The stick appears under your finger, on the right half.',
  'MUSIQUE': 'MUSIC', 'EFFETS': 'EFFECTS', 'LUMIÈRE ET REFLETS': 'LIGHTS AND REFLECTIONS', 'HAUTE': 'HIGH', 'ÉCO': 'ECO', 'VISÉE ASSISTÉE': 'AIM ASSIST', 'NON': 'OFF', 'OUI': 'ON', 'LÉGÈRE': 'LIGHT', 'FORTE': 'STRONG', 'TIR AUTOMATIQUE': 'AUTO FIRE', 'OUI (DÉGÂTS −35 %)': 'ON (DAMAGE −35%)', 'AIDE SI ÉCHECS RÉPÉTÉS': 'HELP AFTER REPEATED DEFEATS', 'MINI-CARTE': 'MINI-MAP', 'CONSEILS': 'TIPS', 'BOUTONS TACTILES…': 'TOUCH BUTTONS…', 'LANGUE / LANGUAGE': 'LANGUAGE / LANGUE', 'FRANÇAIS': 'FRANÇAIS', 'ENGLISH': 'ENGLISH', 'TOUCHES ET MANETTE…': 'KEYS AND GAMEPAD…', 'TOUCHES': 'KEYS', 'PLACEZ LES BOUTONS': 'PLACE THE BUTTONS', 'Faites glisser chaque bouton. Le stick apparaît sous le doigt, dans la moitié gauche.': 'Drag each button. The stick appears under your finger, on the left half.',
  'RÉGLER': 'SET UP', 'CLAVIER': 'KEYBOARD', 'MANETTE': 'GAMEPAD', 'GAUCHE': 'LEFT', 'DROITE': 'RIGHT', 'HAUT / VISER': 'UP / AIM', 'BAS / ACCROUPI': 'DOWN / CROUCH', 'SAUTER': 'JUMP', 'TIRER': 'FIRE', 'METTRE EN PAUSE': 'PAUSE', 'ARC ÉLECTRIQUE': 'ELECTRIC ARC', 'GYRO (BOULE)': 'GYRO (BALL)', 'CHANGER D\'ARME': 'SWITCH WEAPON', 'appuyez sur une touche…': 'press a key…', 'appuyez sur un bouton…': 'press a button…', 'TOUCHES PAR DÉFAUT': 'DEFAULT KEYS', 'Échap ou un clic : annuler': 'Esc or a click: cancel', 'Un appui sur l\'écran : annuler': 'Tap the screen: cancel', 'Si la touche servait déjà, elle change d\'action. Dans les menus : flèches, Entrée, Échap.': 'A key already in use moves to the new action. In menus: arrows, Enter, Esc.', 'Si le bouton servait déjà, il change d\'action. Dans les menus : croix, A, B.': 'A button already in use moves to the new action. In menus: D-pad, A, B.',
  'Stick (moitié gauche)': 'Stick (left half)', 'bouger · viser haut / bas · accroupi': 'move · aim up / down · crouch', 'sauter (stick bas + SAUT : traverser)': 'jump (stick down + JUMP: drop through)', 'TIR · ARC': 'FIRE · ARC', 'tirer · arc électrique (maintenir)': 'shoot · electric arc (hold)', 'boule, puis TIR pour poser des mines': 'ball, then FIRE to drop mines', 'DASH · double saut': 'DASH · double jump', 'bouton DASH · SAUT encore en l\'air': 'DASH button · JUMP again in mid-air', 'à débloquer dans l\'atelier': 'unlock it in the workshop', 'NOVA · ARME': 'NOVA · GUN', 'smart bomb · changer d\'arme': 'smart bomb · switch weapon', 'Manette Bluetooth': 'Bluetooth gamepad',
  '{pjump} saut · {pfire} tir · {parc} arc · {proll} gyro · {pnova} nova · stick droit = visée': '{pjump} jump · {pfire} fire · {parc} arc · {proll} gyro · {pnova} nova · right stick = aim',
  'Bouger / viser': 'Move / aim', '{move} · souris': '{move} · mouse', 'Sauter': 'Jump', '{jumps}  (Bas + Saut : traverser)': '{jumps}  (Down + Jump: drop through)', 'Tirer': 'Fire', '{fires} / clic gauche': '{fires} / left click', 'Arc électrique (maintenir)': 'Electric arc (hold)', '{arcs} / clic droit': '{arcs} / right click', 'Gyro (boule) · mines': 'Gyro (ball) · mines', '{rolls}  puis Tirer': '{rolls}  then Fire', 'Dash · double saut (atelier)': 'Dash · double jump (workshop)', '{dashs} · Saut en l\'air': '{dashs} · Jump in mid-air', 'Nova (smart bomb)': 'Nova (smart bomb)', 'Changer d\'arme': 'Switch weapon', 'Pause · Son · Plein écran': 'Pause · Sound · Full screen',
  'Manette : {pjump} saut · {pfire} tir · {parc} arc · {proll} gyro · {pnova} nova · {pswap} arme · {pdash} dash · stick droit = visée 360°': 'Gamepad: {pjump} jump · {pfire} fire · {parc} arc · {proll} gyro · {pnova} nova · {pswap} weapon · {pdash} dash · right stick = 360° aim',
};
for (const k of Object.keys(EN)) EN[k.toLowerCase()] ??= EN[k].toLowerCase(); // noms repris en minuscules dans une phrase
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], enDay = (d, m) => `${MON[m - 1]} ${+d}`.toUpperCase();
const ENRE = [
  [/^SECTEUR (\d-2)$/, (t, n) => `SECTOR ${n}`], [/^Secteur (\d-2)$/, (t, n) => `Sector ${n}`], [/^NIVEAU (\d-2) TERMINÉ !$/, (t, n) => `LEVEL ${n} COMPLETE!`],
  [/^Battez le boss du secteur (\d)$/, (t, n) => `Beat the boss of sector ${n}`], // textes composés ; les morceaux capturés sont traduits à leur tour par t()
  [/^PARTIE \+(\d)( OUVERTE)?$/, (t, n, o) => `NEW GAME +${n}${o ? ' UNLOCKED' : ''}`], [/^SECTEUR (\d) LIBÉRÉ !$/, (t, n) => `SECTOR ${n} IS FREE!`],
  [/^— (\d) secteurs à libérer —$/, (t, n) => `— ${n} sectors to free —`], [/^(.+) \(total (.+)\)$/, (t, a, b) => `${a} (total ${b})`],
  [/^SECTEUR (\d)$/, (t, n) => `SECTOR ${n}`], [/^Secteur (\d)$/, (t, n) => `Sector ${n}`], [/^BALISE (\d+)$/, (t, n) => `BEACON ${n}`], [/^ARÈNE (\d)$/, (t, n) => `ARENA ${n}`], [/^ARCHIVE (.+)$/, (t, n) => `ARCHIVE ${n}`],
  [/^VAGUE (\d+)( REPOUSSÉE)?$/, (t, n, o) => `WAVE ${n}${o ? ' CLEARED' : ''}`], [/^DÉFI DU (\d\d)\/(\d\d)$/, (t, d, m) => `CHALLENGE OF ${enDay(d, m)}`], [/^DÉFI DU JOUR — (\d\d)\/(\d\d)$/, (t, d, m) => `DAILY CHALLENGE — ${enDay(d, m)}`],
  [/^MISE À JOUR (.+) DISPONIBLE$/, (t, v) => `UPDATE ${v} AVAILABLE`], [/^(.+?)( [■□]+)(?:  (.+))?$/, (t, a, b, c) => t(a) + b + (c ? `  ${t(c)}` : '')], [/^(\D+) (\d+ \/ \d+)$/, (t, a, b) => `${t(a)} ${b}`], [/^(.+?)  (\+\d+)$/, (t, a, b) => `${t(a)}  ${b}`],
  [/^à (\d+) médailles$/, (t, n) => `at ${n} medals`], [/^chaque nouvelle médaille rapporte ◆ (\d+)$/, (t, n) => `each new medal earns ◆ ${n}`], [/^Réussi en (.+)$/, (t, v) => `Won in ${v}`], [/^Record en (\S+)$/, (t, d) => `Record on ${t(d)}`], [/^(\d+) vagues$/, (t, n) => `${n} waves`],
  [/^SUCCÈS : (.+)$/, (t, a) => `ACHIEVEMENT: ${t(a)}`], [/^ARMURE (\S+) DÉBLOQUÉE$/, (t, a) => `${t(a)} ARMOUR UNLOCKED`], [/^\+(\d+) PV$/, (t, n) => `+${n} HP`], [/^(\S+) NIV (\d)$/, (t, a, n) => `${t(a)} LV ${n}`], [/^Archive (.+) retrouvée : à lire dans la Collection$/, (t, n) => `Archive ${n} found: read it in the Collection`],
  [/^(\d+) SUCCÈS DÉJÀ MÉRITÉS?$/, (t, n) => `${n} ACHIEVEMENT${n > 1 ? 'S' : ''} ALREADY EARNED`], [/^moins de (.+)$/, (t, v) => `under ${v}`], [/^(\d)\. (.+)$/, (t, n, a) => `${n}. ${t(a)}`], [/^Il manque (\d+) éclats$/, (t, n) => `${n} shards short`], [/^touche (.+)$/, (t, k) => `${k} key`], [/^bouton DASH$/, () => 'DASH button'],
  [/^Champ de force : il faut le DASH \(atelier, (\d+) ◆\)$/, (t, n) => `Force field: you need the DASH (workshop, ${n} ◆)`], [/^Corniche : il faut le DOUBLE SAUT \(atelier, (\d+) ◆\)$/, (t, n) => `Ledge: you need the DOUBLE JUMP (workshop, ${n} ◆)`],
];
const trC = new Map(), trMiss = new Set(); // trMiss : textes sans traduction, relevés par les tests
function trEN(s) {
  if (s in EN) return EN[s];
  for (const [r, f] of ENRE) { const m = r.exec(s); if (m) return f(trEN, ...m.slice(1)); }
  for (const p of ['  ·  ', ' · ', ' — ', ' : ', ', ']) if (s.includes(p)) return s.split(p).map(trEN).join(p === ' : ' ? ': ' : p);
  if (/[A-Za-zÀ-ÿŒœ]{2}/.test(s)) trMiss.add(s); return s;
}
function tr(s) { // texte affiché : traduit, puis {action} remplacé par le nom de la touche
  let v = trC.get(s); if (v !== undefined) return v;
  v = LANG === 'en' ? trEN(s) : s; if (v.includes('{')) v = v.replace(/\{(\w+)\}/g, (m, k) => keyTok(k));
  if (trC.size > 1500) trC.clear(); trC.set(s, v); return v;
}
function setLang() { LANG = LANGS.includes(save.lang) ? save.lang : sysLang(); trC.clear(); document.documentElement.lang = LANG; }

// ---------------------------------------------------------------- choix des touches : dans les menus, les touches d'origine restent valables
const KB0 = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], jump: ['Space', 'KeyZ'], fire: ['KeyX', 'KeyJ'], arc: ['KeyC', 'KeyK'], roll: ['ShiftLeft', 'ShiftRight', 'KeyL'], dash: ['KeyE', 'KeyB'], nova: ['KeyV', 'KeyN'], swap: ['KeyQ', 'Tab'], pause: ['Enter', 'KeyP'] };
const PAD0 = { jump: [0], fire: [2, 7], arc: [4, 6], roll: [1], dash: [10, 11], nova: [3], swap: [5, 8], pause: [9] };
const ACTN = { left: 'GAUCHE', right: 'DROITE', up: 'HAUT / VISER', down: 'BAS / ACCROUPI', jump: 'SAUTER', fire: 'TIRER', arc: 'ARC ÉLECTRIQUE', roll: 'GYRO (BOULE)', dash: 'DASH', nova: 'NOVA', swap: 'CHANGER D\'ARME', pause: 'METTRE EN PAUSE' };
const PADN = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Select', 'Start', 'L3', 'R3'], PADMAX = 24;
let KB = KB0, PAD = PAD0, bindDev = 'kb', grab = null; // grab : action dont on attend la nouvelle touche
const keyCap = {}; // lettre réellement gravée sur la touche (AZERTY, QWERTZ…)
function loadBinds() { // ignore ce qui serait abîmé : l'action garde alors sa touche d'origine
  const mk = (d, s, ok) => { const o = {}; for (const a in d) { const l = s && Array.isArray(s[a]) ? s[a].filter(ok) : []; o[a] = l.length ? l : d[a]; } return o; };
  KB = mk(KB0, save.kb, c => typeof c === 'string' && /^\w{1,24}$/.test(c)); PAD = mk(PAD0, save.pad, i => Number.isInteger(i) && i >= 0 && i < PADMAX); trC.clear();
}
function bind(dev, a, c) { // une touche ne sert qu'à une action ; celle qui se retrouve sans rien reçoit l'ancienne
  const M = {}, src = dev === 'kb' ? KB : PAD; for (const k in src) M[k] = src[k].slice(); const old = M[a];
  for (const k in M) if (k !== a && M[k].includes(c)) { M[k] = M[k].filter(v => v !== c); if (!M[k].length) M[k] = old.filter(v => v !== c).slice(0, 1); }
  M[a] = [c]; save[dev] = M; writeSave(); loadBinds();
}
const boundKey = c => Object.values(KB).some(l => l.includes(c));
const KN = { Space: ['Espace', 'Space'], Enter: ['Entrée', 'Enter'], Tab: ['Tab', 'Tab'], Backspace: ['Retour arr.', 'Backspace'], ShiftLeft: ['Maj', 'Shift'], ShiftRight: ['Maj', 'Shift'], ControlLeft: ['Ctrl', 'Ctrl'], ControlRight: ['Ctrl droite', 'Right Ctrl'], AltLeft: ['Alt', 'Alt'], AltRight: ['Alt Gr', 'Right Alt'], CapsLock: ['Verr. maj', 'Caps Lock'], ArrowLeft: ['←', '←'], ArrowRight: ['→', '→'], ArrowUp: ['↑', '↑'], ArrowDown: ['↓', '↓'], NumpadEnter: ['Entrée (pavé)', 'Num Enter'], NumpadAdd: ['+ (pavé)', 'Num +'], NumpadSubtract: ['− (pavé)', 'Num −'], NumpadMultiply: ['× (pavé)', 'Num ×'], NumpadDivide: ['÷ (pavé)', 'Num ÷'], NumpadDecimal: ['. (pavé)', 'Num .'] };
function keyName(c) {
  const e = LANG === 'en' ? 1 : 0; if (KN[c]) return KN[c][e]; if (keyCap[c]) return keyCap[c];
  const m = /^(?:Key|Digit)(\w)$/.exec(c); if (m) return m[1]; const n = /^Numpad(\d)$/.exec(c); return n ? (e ? `Num ${n[1]}` : `${n[1]} (pavé)`) : c;
}
const padName = i => PADN[i] || `${LANG === 'en' ? 'Button' : 'Bouton'} ${i + 1}`;
const names = (l, f) => [...new Set(l.map(f))].join(' / ');
const PADDIR = { left: '←', right: '→', up: '↑', down: '↓' };
function keyTok(k) { // {jump} : première touche (ou bouton, à la manette) ; {jumps} : toutes ; {pjump} : bouton de manette
  if (padOn && (PADDIR[k] || PAD[k])) return PADDIR[k] || padName(PAD[k][0]);
  if (k === 'move') return ['left', 'right', 'up', 'down'].every(a => KB[a].join() === KB0[a].join()) ? `${LANG === 'en' ? 'Arrows' : 'Flèches'} / ${['KeyW', 'KeyA', 'KeyS', 'KeyD'].map(keyName).join('')}` : ['left', 'right', 'up', 'down'].map(a => keyName(KB[a][0])).join(' ');
  if (KB[k]) return keyName(KB[k][0]); const a = k.slice(0, -1); if (k.endsWith('s') && KB[a]) return names(KB[a], keyName);
  const p = k.slice(1); return PAD[p] ? names(PAD[p], padName) : `{${k}}`;
}
function capName(c, v) { if (/^(Key|Digit|Minus|Equal|Bracket|Semicolon|Quote|Backquote|Backslash|IntlBackslash|Comma|Period|Slash)/.test(c) && v && v.length === 1 && v.trim() && keyCap[c] !== v.toUpperCase()) { keyCap[c] = v.toUpperCase(); trC.clear(); } }
try { if (navigator.keyboard && navigator.keyboard.getLayoutMap) navigator.keyboard.getLayoutMap().then(m => { for (const [c, v] of m) capName(c, v); }).catch(() => {}); } catch (e) { /* noms QWERTY par défaut */ }
function grabKey(e) { // touche appuyée pendant l'attente
  e.preventDefault(); if (e.repeat || !e.code || /^(F\d+|Meta.*|OS.*|ContextMenu|BrowserBack|GoBack)$/.test(e.code)) return;
  if (e.code === 'Escape') { grab = null; AU.sfx.tink(); return; }
  if (grab.dev === 'kb') { capName(e.code, e.key); bind('kb', grab.a, e.code); grab = null; AU.sfx.power(); }
}
function updateGrab() { // bouton de manette : on attend d'abord que celui qui a ouvert l'attente soit relâché
  const click = touch.click || mouse.click; touch.click = mouse.click = null; if (click) { grab = null; AU.sfx.tink(); return; }
  if (grab.dev !== 'pad') return; let i = 0; while (i < PADMAX && ((i > 11 && i < 16) || !padHit(i))) i++;
  if (i === PADMAX) grab.free = true; else if (grab.free) { bind('pad', grab.a, i); grab = null; AU.sfx.power(); }
}
function keysDef() {
  const kb = bindDev === 'kb', M = kb ? KB : PAD, sw = () => { bindDev = kb ? 'pad' : 'kb'; };
  return { y: 47, gap: 11, items: [{ label: `RÉGLER : ${kb ? 'CLAVIER' : 'MANETTE'}`, gold: true, act: sw, adj: sw },
    ...Object.keys(kb ? KB0 : PAD0).map(a => ({ label: grab && grab.a === a ? `${ACTN[a]} : ${kb ? 'appuyez sur une touche…' : 'appuyez sur un bouton…'}` : `${ACTN[a]} : ${kb ? `{${a}s}` : `{p${a}}`}`, act: () => { grab = { dev: bindDev, a, free: false }; } })),
    { label: 'TOUCHES PAR DÉFAUT', act: () => { save[bindDev] = null; writeSave(); loadBinds(); } }, { label: 'RETOUR', act: closeHelp }] };
}
function drawKeys() { txt(grab ? (touch.on ? 'Un appui sur l\'écran : annuler' : 'Échap ou un clic : annuler') : bindDev === 'kb' ? 'Si la touche servait déjà, elle change d\'action. Dans les menus : flèches, Entrée, Échap.' : 'Si le bouton servait déjà, il change d\'action. Dans les menus : croix, A, B.', W / 2, 213, 5, grab ? '#ffd36b' : '#9fb0d0', 'center'); }
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0; // l'appareil demande moins d'animations : secousses et flashs réduits au départ
const SHARP = matchMedia('(prefers-contrast: more)').matches ? 1 : 0; // l'appareil demande plus de contraste
const save = { lang: '', kb: null, pad: null, unlocked: 0, diff: 1, mus: 7, sfx: 8, q: 0, assist: 1, map: 1, tuto: 1, tut: 0, bs: 1, ba: 1, btn: {}, run: null,
  bank: -1, up: {}, med: [], skin: 0, aim: touch.on ? 1 : 0, auto: 0, lh: 0, vib: 1, shk: CALM, fla: CALM, big: 0, con: SHARP, rim: 1, rush: [], surv: [], day: {},
  cyc: 0, ngMax: 0, ngEnd: 0, ngu: [], two: [], seen: 0, talk: 0, arch: [], ach: {}, kills: 0 }; // partie +, récits vus, archives, succès
const ARCH_N = [6, 4, 4, 4, 4, 2]; // zones secrètes par secteur // atelier, médailles, armure, visée assistée, tir automatique
try { const d = JSON.parse(localStorage.getItem('arcfall.save') || 'null'); if (d) Object.assign(save, { lang: 'fr' }, d); } catch (e) { /* sauvegarde illisible : on repart de zéro */ }
if (Array.isArray(save.med)) save.med.forEach((v, i) => { if (v) save.unlocked = Math.max(save.unlocked | 0, i + 1); }); // un secteur ajouté s'ouvre à qui avait fini le précédent
save.unlocked = clamp(save.unlocked | 0, 0, LEVELS.length - 1); save.diff = clamp(save.diff | 0, 0, DIFFS.length - 1);
for (const [k, n] of [['mus', 10], ['sfx', 10], ['q', 2], ['assist', 1], ['map', 1], ['tuto', 1], ['tut', 255], ['bs', 3], ['ba', 2], ['aim', 2], ['auto', 1], ['lh', 1], ['vib', 1], ['shk', 2], ['fla', 2], ['big', 1], ['con', 1], ['rim', 1], ['ngMax', 5], ['ngEnd', 5], ['cyc', 5], ['seen', 15], ['talk', 65535], ['kills', 1e9]]) save[k] = clamp(save[k] | 0, 0, n);
if (!save.btn || typeof save.btn !== 'object') save.btn = {};
for (const k of ['rush', 'surv']) save[k] = DIFFS.map((d, i) => Array.isArray(save[k]) && save[k][i] > 0 ? +save[k][i] : 0); // records des défis, par difficulté
save.speed = DIFFS.map((d, i) => { const q = Array.isArray(save.speed) && save.speed[i]; return Array.isArray(q) && q.length === LEVELS.length && q.every((v, j) => v > (j ? q[j - 1] : 0)) ? q.map(Number) : 0; }); // meilleure course : temps de passage à la fin de chaque secteur
if (save.rushN !== LEVELS.length) { save.rush = [0, 0, 0]; save.rushN = LEVELS.length; } // un boss de plus : nouveaux records
if (!save.day || typeof save.day !== 'object') save.day = {};
setLang(); loadBinds(); // une partie d'avant la traduction reste en français
// --- progression permanente : éclats en banque, améliorations de l'atelier, médailles, armures
const UPS = [
  { k: 'hp', name: 'BLINDAGE', cost: [30, 60, 100], d: '+20 points de vie par niveau' },
  { k: 'jump', name: 'DOUBLE SAUT', cost: [80], d: 'Appuyez encore sur Saut en l\'air' },
  { k: 'dash', name: 'DASH', cost: [60], d: 'Ruée éclair : traverse ennemis, tirs et champs de force', key: 1 },
  { k: 'arc', name: 'ARC LONG', cost: [40, 80], d: 'L\'arc électrique porte plus loin' },
  { k: 'mag', name: 'AIMANT', cost: [40], d: 'Attire les éclats proches' },
  { k: 'pow', name: 'CANON', cost: [120, 200, 300], d: '+8 % de dégâts par niveau, toutes armes' },
  { k: 'kit', name: 'SOUTE', cost: [50], d: 'Une vie et une nova de plus en début de partie' },
];
const SKINS = [ // couleurs d'armure : nombre de médailles nécessaires et teintes remplacées
  { name: 'BRAISE', need: 0, pal: {} },
  { name: 'GIVRE', need: 3, pal: { d: '#23486e', m: '#5fa8d8', l: '#d8f4ff', g: '#3f78a8', o: '#4f8dff', y: '#bfe8ff' } },
  { name: 'FORGE', need: 6, pal: { d: '#4a1c18', m: '#a8443a', l: '#ffb08a', g: '#7a2e2a', o: '#ffb43d', y: '#fff2b0' } },
  { name: 'NEXUS', need: 10, pal: { d: '#33205e', m: '#7a55c8', l: '#e2ccff', g: '#54399a', o: '#ff4fd8', y: '#ffb0f0', c: '#a6ff4f', b: '#3a7a1a' } },
  { name: 'OR', need: 14, pal: { d: '#6a4712', m: '#c8942e', l: '#fff0b0', g: '#94691c', o: '#ffffff', y: '#fff6d8' } },
  { name: 'JADE', need: 20, pal: { d: '#12402e', m: '#3fae7e', l: '#d6ffe6', g: '#2a7a58', o: '#a6ff4f', y: '#f0ffc0' } },
  { name: 'ÉCLIPSE', need: 0, ng: 1, pal: { d: '#12101c', m: '#4a4660', l: '#a8a2c8', g: '#2c2a3e', o: '#ff3d6a', y: '#ffb0c0', c: '#ff6a8a', b: '#6a1a34' } },
  { name: 'SPECTRE', need: 0, ng: 2, pal: { d: '#3a5a6a', m: '#b8e8f0', l: '#ffffff', g: '#7ab4c4', o: '#c07bff', y: '#ecd8ff', c: '#ff9af0', b: '#6a2a7a' } },
];
const MEDALS = [{ n: 'TEMPS' }, { n: 'ÉCLATS', i: '◆' }, { n: 'SECRETS', i: '✦' }, { n: 'SANS MOURIR' }], PAR = [390, 360, 390, 420, 450, 270], MEDAL_PAY = 15;
if (!save.up || typeof save.up !== 'object') save.up = {};
for (const u of UPS) save.up[u.k] = clamp(save.up[u.k] | 0, 0, u.cost.length);
save.med = LEVELS.map((l, i) => (Array.isArray(save.med) ? save.med[i] | 0 : 0) & 15);
if (save.med[LEVELS.length - 1]) save.ngMax = Math.max(1, save.ngMax); save.cyc = Math.min(save.cyc, save.ngMax);
save.ngu = [0, 1, 2, 3, 4].map(i => Array.isArray(save.ngu) ? clamp(save.ngu[i] | 0, 0, LEVELS.length - 1) : 0);
save.arch = LEVELS.map((l, i) => { const all = (1 << ARCH_N[i]) - 1; return save.med[i] & 4 ? all : (Array.isArray(save.arch) ? save.arch[i] | 0 : 0) & all; }); // médaille Secrets déjà gagnée : archives acquises
save.two = LEVELS.map((l, i) => (Array.isArray(save.two) ? save.two[i] | 0 : 0) & 31); // seconds niveaux : médailles, et 16 s'il est fini
if (!save.ach || typeof save.ach !== 'object') save.ach = {};
save.bank = save.bank < 0 || !(save.bank >= 0) ? save.unlocked * 30 : save.bank | 0; // ancienne sauvegarde : prime pour les secteurs déjà libérés
const up = k => mode === 'daily' ? DAY_UP[k] | 0 : mode === 'speed' ? 0 : save.up[k], bits = v => (v & 1) + (v >> 1 & 1) + (v >> 2 & 1) + (v >> 3 & 1), medals = () => save.med.reduce((a, v) => a + bits(v), 0);
save.skin = clamp(save.skin | 0, 0, SKINS.length - 1); const skinOk = k => k.need <= medals() && save.ngMax >= (k.ng || 0); if (!skinOk(SKINS[save.skin])) save.skin = 0;
let deaths = 0, runLive = false; // morts dans le secteur ; la partie enregistrée est-elle celle qu'on joue ?
const maxHp = () => 100 + 20 * up('hp');
selSector = save.cyc ? save.ngu[save.cyc - 1] : save.unlocked;
function writeSave() { try { localStorage.setItem('arcfall.save', JSON.stringify(save)); } catch (e) { /* stockage indisponible */ } }

const WEAPONS = {
  spread: { name: 'ÉVENTAIL', col: '#ffb43d', short: 'S' },
  laser: { name: 'LANCE', col: '#4ff0ff', short: 'L' },
  bounce: { name: 'RICOCHET', col: '#a6ff4f', short: 'R' },
  homing: { name: 'TRAQUEUR', col: '#ff7ad0', short: 'T' },
};
const WLIST = ['spread', 'laser', 'bounce', 'homing'];

// nouvelle partie : à partir du secteur 1, ou d'un secteur déjà débloqué avec un équipement adapté
function startGame(sec, st = 0) {
  mode = null; cyc = save.cyc; const eq = cyc ? Math.max(3, sec) : sec; // en partie +, on garde un arsenal
  score = 0; runTime = 0;
  P = makePlayer(0, 0);
  P.lives = DIFFS[save.diff].lives + up('kit'); runLive = false;
  if (eq > 0) { P.wl.spread = Math.min(3, 1 + eq); if (eq >= 2) P.wl.laser = 1; if (eq >= 3) P.wl.bounce = P.wl.homing = 1; P.novas = Math.min(5, 2 + eq); }
  P.novas = Math.min(5, P.novas + up('kit'));
  startSector(sec, st ? PASS[sec] : LEVELS[sec], st); if (cyc) showBanner(`PARTIE +${cyc} — SECTEUR ${secTxt(sec, st)}`, 4, CYC[cyc - 1]);
  state = 'play';
}
const secTxt = (s, st) => st ? `${s + 1}-2` : `${s + 1}`;
function startSector(sec, lv = LEVELS[sec], st = 0) {
  sector = sec; stage = st; LV = lv; applyTheme(LV.theme);
  buildLevel(); renderLevel(); resetMap(); if (sector + st * 10 !== lastSec) { fails = 0; lastSec = sector + st * 10; }
  if (bkOf !== LV) { bkOf = LV; buildBack(); }
  computeAmbient();
  ents = []; pbul = []; ebul = []; parts = []; pops = []; mines = [];
  boss = null; bossLocked = false; banner = null; flash = 0; shake = 0; hitstop = 0; time = 0; shards = 0; secretsFound = 0; novaFx = 0; winT = 0;
  shardsTotal = 0;
  const mul = (1 + 0.25 * sec + 0.1 * st) * (1 + 0.3 * ng()); // ennemis plus résistants secteur après secteur
  for (const [id, s] of SPAWNS.entries()) {
    const e = makeEnt(s.type, s.tx, s.ty, s); if (!e) continue; e.id = id;
    if (isEnemy(e)) { e.hp = Math.ceil(e.hp * mul); makeElite(e, id); }
    ents.push(e);
    if (s.type === 'shard' && !s.deep) shardsTotal++;
  }
  for (const [ck, c] of CHECKS.entries()) ents.push({ type: 'check', ck, alive: true, hitT: 0, x: c.tx * T + 2, y: (c.ty + 1) * T - 28, w: 12, h: 28, on: false, t: 0 });
  checkpoint = { x: (ship() ? 6 : 3) * T, y: ship() ? 32 * T : 38 * T - 22 }; deaths = 0; scroll = 0; P.maxhp = maxHp();
  Object.assign(P, { x: checkpoint.x, y: checkpoint.y, vx: 0, vy: 0, hp: P.maxhp, dead: false, inv: 2, rolled: false, crouch: false, w: 12, h: 22, rollE: 100, arc: false, face: 1, bonus: 0, record: false, airJ: 0, dashT: 0, dashCd: 0, airDash: 0 });
  sectorSnap = { score, lives: P.lives, wl: { ...P.wl }, weapon: P.weapon, novas: P.novas };
  cam = { x: 0, y: P.y - H / 2 };
  snapCam();
  Music.play(LV.song);
  showBanner(`SECTEUR ${secTxt(sec, st)} — ${LV.name}`, 3, LV.tag);
}
// partie en cours, enregistrée à chaque balise (et à l'entrée d'un nouveau secteur : ck = -1)
const equip = () => ({ lives: P.lives, wl: { ...P.wl }, weapon: P.weapon, novas: P.novas });
function saveRun(ck) {
  if (mode) return; // les défis ne touchent pas à la partie enregistrée
  const once = id => ['shard', 'pod'].includes(SPAWNS[id].type), left = new Set(ents.map(e => e.id));
  runLive = true;
  save.run = { cyc, sec: sector, st: stage, ck, score, ...equip(), deaths, time, runTime, shards, mini: !!ROOM && ROOM.st === 'done', snap: sectorSnap, on: ents.filter(e => e.type === 'check' && e.on).map(e => e.ck),
    gone: SPAWNS.map((_, i) => i).filter(i => once(i) && !left.has(i)), found: SECRETS.map((q, i) => q.found ? i : -1).filter(i => i >= 0), dp: DEEPS.map(q => +q.found) };
  writeSave();
}
const hasRun = () => { const r = save.run; return !!r && (r.st ? PASS : LEVELS)[r.sec] !== undefined && typeof r.score === 'number' && !!r.wl; };
function loadRun() {
  mode = null; cyc = clamp(save.run.cyc | 0, 0, CYC_MAX);
  const r = save.run; score = r.score; runTime = r.runTime || 0;
  P = makePlayer(0, 0); Object.assign(P, { lives: Math.max(r.lives, DIFFS[save.diff].lives), wl: { homing: 0, ...r.wl }, weapon: r.weapon, novas: r.novas });
  startSector(r.sec, (r.st ? PASS : LEVELS)[r.sec], r.st ? 1 : 0); state = 'play'; runLive = true;
  if (!(r.ck >= 0)) return;
  const gone = new Set(r.gone), c = ents.find(e => e.type === 'check' && e.ck === r.ck); if (!c) return;
  if (r.mini) roomOpen(); ents = ents.filter(e => !gone.has(e.id) && !(r.mini && e.type === 'mini')); for (const e of ents) if (e.type === 'check') e.on = r.on.includes(e.ck);
  for (const i of r.found) if (SECRETS[i]) { SECRETS[i].found = true; secretsFound++; if (!stage) save.arch[sector] |= 1 << i; }
  DEEPS.forEach((q, i) => { q.found = !!(r.dp && r.dp[i]); }); time = r.time; shards = r.shards; deaths = r.deaths | 0; sectorSnap = r.snap || sectorSnap;
  checkpoint = { x: c.x, y: c.y + c.h - 22 }; P.x = checkpoint.x; P.y = checkpoint.y; snapCam();
}
function restartSector() {
  const s = sectorSnap; score = s.score;
  P = makePlayer(0, 0);
  Object.assign(P, { lives: s.lives, wl: { homing: 0, ...s.wl }, weapon: s.weapon, novas: s.novas });
  startSector(sector, LV, stage); state = 'play'; runLive = false;
}
function nextSector() { if (!stage && PASS[sector]) startSector(sector, PASS[sector], 1); else startSector(sector + 1); state = 'play'; saveRun(-1); }
function continueRun() {
  P.lives = DIFFS[save.diff].lives + 1; P.dead = true; P.deadT = 0; score = Math.floor(score / 2);
  state = 'play'; respawn(); Music.play(bossLocked ? LV.bossSong : LV.song);
}
function resume() { state = 'play'; }
let helpVia = ''; // commandes ouvertes depuis les options
function openHelp(from) { if (from === 'octl') helpVia = 'octl'; else { helpVia = ''; helpFrom = from; } state = 'help'; }
function openOpts(from) { helpFrom = from; state = 'opt'; }
function openShop(from) { helpFrom = from; state = 'shop'; }
function closeHelp() { // retour à l'écran d'où l'on vient, sur la ligne qui a ouvert celui-ci
  const from = state; state = { medals: 'shop', ach: 'coll', arch: 'coll', move: 'opt', osnd: 'opt', oimg: 'opt', ovis: 'opt', oaid: 'opt', octl: 'opt', keys: 'octl', btns: 'octl' }[from] || (from === 'help' && helpVia) || helpFrom; menuOf = state;
  const m = menuDef(), k = { help: helpVia ? 'VOIR LES COMMANDES' : 'COMMANDES', osnd: 'SON', oimg: 'IMAGE', oaid: 'AIDES', octl: 'COMMANDES', btns: 'BOUTONS', opt: 'OPTIONS', shop: 'ATELIER', medals: 'MÉDAILLES', map: hasRun() ? 'CHOISIR' : 'JOUER', modes: 'DÉFIS', coll: 'COLLECTION', ach: 'SUCCÈS', arch: 'ARCHIVES', move: 'TRANSFÉRER MA PARTIE', keys: 'TOUCHES' }[from];
  menuSel = m ? Math.max(0, m.items.findIndex(i => i.label.startsWith(k))) : 0;
}
const OPTS = { osnd: 'SON', oimg: 'IMAGE ET CONFORT', ovis: 'LISIBILITÉ', oaid: 'AIDES', octl: 'COMMANDES' };
const isSub = () => state in OPTS || ['map', 'modes', 'help', 'opt', 'btns', 'shop', 'medals', 'coll', 'ach', 'arch', 'move', 'keys', 'home'].includes(state);
const upCost = u => u.cost[up(u.k)], canBuy = () => UPS.some(u => upCost(u) <= save.bank);
function buyUp(u) {
  const c = upCost(u); if (c === undefined || c > save.bank) { AU.sfx.hurt(); return; }
  save.bank -= c; save.up[u.k]++; writeSave(); AU.sfx.power(); checkAch(); if (P) P.maxhp = maxHp();
}
function skinAdj(d) { // parcourt les armures débloquées
  do save.skin = (save.skin + d + SKINS.length) % SKINS.length; while (!skinOk(SKINS[save.skin]));
  applySkin(); writeSave();
}
function shopDef() { // tuiles sur deux colonnes, à droite du héros
  const items = [...UPS.map(u => { const n = up(u.k), c = upCost(u); return { u, two: true, gold: c <= save.bank, act: () => buyUp(u), label: u.name, pips: [n, u.cost.length], side: c === undefined ? 'ACQUIS' : `◆ ${c}` }; }),
    { label: 'ARMURE', sub: SKINS[save.skin].name, act: () => skinAdj(1), adj: skinAdj, d: (k => k ? `Prochaine couleur : ${k.name}, ${k.ng ? (k.ng > 1 ? 'en terminant la partie +1' : 'en terminant l\'aventure') : `à ${k.need} médailles`}` : 'Toutes les couleurs sont débloquées')(SKINS.find(k => !skinOk(k))) },
    { label: 'MÉDAILLES', side: `${medals()} / ${LEVELS.length * 4}`, act: () => { state = 'medals'; }, d: `Quatre défis par secteur · chaque nouvelle médaille rapporte ◆ ${MEDAL_PAY}` }];
  items.forEach((it, i) => { it.r = i === 8 ? [118, 157, 270, 23] : [118 + (i % 2) * 137, 49 + (i >> 1) * 27, 133, 23]; });
  return { items };
}
// version affichée sur l'écran titre ; l'application Android signale aussi une version plus récente
const VERSION = (document.querySelector('meta[name=version]') || {}).content || 'dev';
const buildOf = v => +((/\b1\.(\d+)/.exec(v || '') || [])[1] || 0);
let newVersion = '', lastCheck = -Infinity;
async function checkUpdate() {
  if (!NATIVE || !NATIVE.update || nativeCall('store') || !buildOf(VERSION) || performance.now() - lastCheck < 3.6e6) return;
  lastCheck = performance.now();
  try {
    const r = await fetch('https://api.github.com/repos/Laurent-67370/arcfall/releases/tags/arcfall-apk', { cache: 'no-store' });
    if (!r.ok) return;
    const n = buildOf((await r.json()).name); newVersion = n > buildOf(VERSION) ? `1.${n}` : '';
  } catch (e) { lastCheck = -Infinity; /* hors ligne : nouvel essai au prochain retour au titre */ }
}
function goTitle() {
  mode = null;
  checkUpdate(); checkAch();
  state = 'title'; stateT = 0; AU.arc(false);
  selSector = Math.min(selSector, unl()); applyTheme(selLv().theme);
  Music.play('title');
}
function quitGame() {
  if (NATIVE && NATIVE.quit) { try { NATIVE.quit(); return; } catch (e) { /* ancienne application sans « quit » */ } }
  state = 'bye'; stateT = 0; AU.arc(false); Music.play(null); if (PHONE && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  try { window.close(); } catch (e) { /* l'onglet ne peut pas se fermer tout seul */ }
}
function passClear() { // fin d'un second niveau : ses quatre médailles sont comptées à part (le bit 16 retient qu'il est fini)
  const old = save.two[sector], bonus = Math.max(0, Math.floor((600 - time) * 20)) + secretsFound * 3000 + cyc * 4000; score += bonus; runTime += time;
  const got = (time <= LV.par ? 1 : 0) | (shards >= shardsTotal ? 2 : 0) | (secretsFound >= SECRETS.length ? 4 : 0) | (deaths ? 0 : 8);
  Object.assign(P, { bonus, record: false, ngNew: 0, skinNew: '', got, fresh: got & ~old, pay: bits(got & ~old) * MEDAL_PAY + (old ? 0 : 20) + cyc * 10 });
  save.two[sector] = old | got | 16; save.bank += P.pay; if (score > best) { best = score; localStorage.setItem('arcfall.best', best); P.record = true; }
  save.run = sector < LEVELS.length - 1 ? { cyc, sec: sector + 1, ck: -1, score, ...equip(), runTime } : null; runLive = false; writeSave(); submitScore(`adv${save.diff}`, score); checkAch();
  state = 'win'; stateT = 0; Music.play('win');
}
function sectorClear() {
  if (mode === 'rush' && ++rushN < LEVELS.length) { runTime += time; rushNext(); return; }
  if (mode === 'speed') { splits.push(runTime + time); runDeaths += deaths; if (sector < LEVELS.length - 1) { runTime += time; speedNext(); return; } }
  if (mode) { modeEnd(true); return; }
  if (stage) { passClear(); return; }
  const last = sector === LEVELS.length - 1;
  const bonus = Math.max(0, Math.floor((900 - time) * 20)) + secretsFound * 3000 + cyc * 4000 + (last ? Math.max(0, P.lives) * 2000 : 0);
  score += bonus; P.bonus = bonus; P.record = false; runTime += time;
  P.ngNew = 0;
  if (!last) { if (save.unlocked < sector + 1) save.unlocked = sector + 1; if (cyc) save.ngu[cyc - 1] = Math.max(save.ngu[cyc - 1], sector + 1); }
  else { if (cyc < CYC_MAX && save.ngMax < cyc + 1) save.ngMax = P.ngNew = cyc + 1; save.ngEnd = Math.max(save.ngEnd, cyc); }
  const got = (time <= PAR[sector] ? 1 : 0) | (shards >= shardsTotal ? 2 : 0) | (secretsFound >= SECRETS.length ? 4 : 0) | (deaths ? 0 : 8);
  P.got = got; P.fresh = got & ~save.med[sector]; P.pay = bits(P.fresh) * MEDAL_PAY + cyc * 10; P.skinNew = '';
  const had = medals(); save.med[sector] |= got; save.bank += P.pay;
  for (const k of SKINS) if (k.ng ? P.ngNew === k.ng : k.need > had && k.need <= medals()) P.skinNew = k.name;
  if (score > best) { best = score; localStorage.setItem('arcfall.best', best); P.record = true; }
  save.run = { cyc, sec: sector, st: 1, ck: -1, score, ...equip(), runTime }; runLive = false; writeSave();
  submitScore(`adv${save.diff}`, score); if (save.diff === 2) ach('hard'); if (hits === hits0) ach('boss0'); checkAch();
  state = 'win'; stateT = 0; Music.play('win');
  if (last) { const full = archN() >= ARCH_ALL; save.seen |= full ? 4 : 2; writeSave(); if (!noTalk) openStory(full ? 'truth' : 'end', () => { applyTheme(LV.theme); state = 'win'; stateT = 0; }); }
}

// ---------------------------------------------------------------- défis : boss en chaîne, survie, défi du jour
let mode = null, wave = null, day = null, rushN = 0, survSel = 0, splits = [], runDeaths = 0; // mode : null (aventure) | 'rush' | 'surv' | 'daily' | 'speed'
const MODES = { rush: 'ENCHAÎNEMENT DES BOSS', surv: 'SURVIE', daily: 'DÉFI DU JOUR', speed: 'SPEEDRUN' };
const DAY_MINIS = ['ram', 'wraith', 'hammer', 'stalker'], DAY_UP = { hp: 1, jump: 1, dash: 1, arc: 1 }; // même équipement pour tous, quel que soit l'atelier
const RULES = [
  { n: 'ARSENAL COMPLET', d: 'Les quatre armes, trois novas', wl: [2, 2, 2, 2], novas: 3 },
  { n: 'LANCE SEULE', d: 'Une seule arme, au niveau maximum', wl: [0, 3, 0, 0], novas: 2 },
  { n: 'RICOCHET SEUL', d: 'Une seule arme, au niveau maximum', wl: [0, 0, 3, 0], novas: 2 },
  { n: 'TRAQUEUR SEUL', d: 'Une seule arme, au niveau maximum', wl: [0, 0, 0, 3], novas: 2 },
  { n: 'VERRE', d: 'Dégâts doublés, donnés comme reçus', wl: [2, 2, 1, 1], novas: 2, glass: 2 },
  { n: 'SANS FILET', d: 'Une seule vie, cinq novas', wl: [3, 2, 1, 1], novas: 5, lives: 0 },
];
const dif = () => mode === 'daily' ? DIFFS[1] : DIFFS[save.diff];
const glass = () => mode === 'daily' && day.rule.glass || 1;
const rushOpen = () => save.unlocked >= 3;
const todayId = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const dayTxt = id => `${String(id % 100).padStart(2, '0')}/${String(Math.floor(id / 100) % 100).padStart(2, '0')}`;
const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function makeDay(id) { // tout découle de la date : même parcours pour tous les joueurs
  const r = rng(id), pickR = a => a[Math.floor(r() * a.length)], th = 1 + Math.floor(r() * 3), bs = Math.floor(r() * 4);
  return { id, th, rule: pickR(RULES), lv: { ...LEVELS[th], deep: null, name: `DÉFI DU ${dayTxt(id)}`, boss: LEVELS[bs].boss, bossSong: LEVELS[bs].bossSong, build: () => buildDay(id, th) } };
}
function buildDay(id, th) { // assemble des morceaux de parcours tirés au sort
  const r = rng(id * 7 + 1), n = (a, b) => a + Math.floor(r() * (b - a + 1)), pickR = a => a[Math.floor(r() * a.length)], only = day.rule.wl.filter(v => v).length === 1;
  const hz = th === 1 ? SPIKE : LAVA, W1 = only ? 'nova' : 'weapon', gr = () => pickR(['crawler', 'hopper', 'shield', 'turret', 'crawler']), air = () => pickR(['drone', 'kami', 'bomber', 'drone']);
  const k = kit(); let last = -1;
  const bits = [
    () => k.pit(n(4, 5), pickR([SPIKE, hz])).flat(n(8, 11), [[gr(), 5]]),
    () => k.bridge(n(2, 4), hz).flat(8, [[gr(), 5]]),
    () => { if (k.gy - 12 < 20) return k.flat(12, [[gr(), 5], ['sniper', 9]]); const l = n(3, 4); return k.climb(l, [[air(), 5, -3 * l + 1]]).flat(n(10, 13), [[gr(), 6], [air(), 9, -5]], { sh: 4 }); },
    () => k.tiers(n(20, 25), [[gr(), 13], ['sniper', 18, -4], [air(), 10, -11]]),
    () => { if (k.gy > 35) k.up(); return k.cave(n(26, 29), [[gr(), 11], ['hopper', 17]], pickR(['nova', 'health', W1]), [[air(), 11, -7]]); },
    () => k.flat(6).wall().flat(9, [[gr(), 5]]),
    () => { k.surf(th === 1 ? ICE : ROCK).flat(n(14, 17), [[gr(), 6], ['crawler', 10]], { roof: 7, icicles: [3, 7, 11] }); return k.surf(ROCK); },
    () => k.flat(5).vault(8, pickR(['health', 'nova'])).flat(6, [[air(), 3, -6]]),
    () => k.flat(5).field(9, 'health').flat(6, [[gr(), 4]]),
    () => k.flat(4).loft(13, W1).flat(6, [[gr(), 4]]),
  ];
  const run = c => { for (let i = 0; i < c; i++) { let q; do q = Math.floor(r() * bits.length); while (q === last); last = q; if (r() < 0.55 && k.gy > 29) k.up(); else if (r() < 0.6 && k.gy < 36) k.down(); bits[q](); } };
  const rest = c => { if (k.gy < 38) k.down(38 - k.gy); k.flat(10, [['pod', 5, -3, { content: 'health' }], ['pod', 8, -3, { content: W1 }]], { check: 2 }); };
  k.flat(14, [['crawler', 10], ['pod', 7, -3, { content: W1 }]], { sh: 4, shx: 5 }); run(4); rest(); k.mini(pickR(DAY_MINIS)); k.flat(8, [], { check: 3 }); run(4); rest(); k.end();
}
function lockArena() { // ferme la porte de l'arène
  const gx = ARENA - 1; bossLocked = true; if (ship()) return; rect(gx, 25, 1, 13, METAL); for (let y = 24; y < 39; y++) tileHD(gx, y), tileHD(gx - 1, y), tileHD(gx + 1, y);
}
function startMode(m, id) {
  mode = m; score = 0; runTime = 0; rushN = 0; runLive = false; wave = null; if (m === 'daily') day = makeDay(id || todayId());
  P = makePlayer(0, 0); fails = 0;
  splits = []; runDeaths = 0; const R0 = m === 'daily' ? day.rule : m === 'speed' ? { wl: [1, 0, 0, 0], novas: 2, lives: 0 } : { wl: [2, 1, 1, 1], novas: 3 };
  P.lives = m === 'surv' ? 0 : R0.lives ?? dif().lives; WLIST.forEach((w, i) => { P.wl[w] = R0.wl[i]; }); P.weapon = WLIST[Math.max(0, R0.wl.findIndex(v => v >= Math.max(...R0.wl)))]; P.novas = R0.novas;
  if (m === 'daily') { startSector(day.th, day.lv); showBanner(`DÉFI DU ${dayTxt(day.id)} — ${day.rule.n}`, 4, day.rule.d); } else if (m === 'surv') { startSector(survSel); inArena(11); lockArena(); wave = { n: 0, t: 2.2, q: [] }; showBanner('SURVIE', 2, 'Une seule vie : tenez le plus de vagues possible'); } else if (m === 'speed') { startSector(0); showBanner('SPEEDRUN', 4, 'Les six secteurs, le plus vite possible'); } else rushNext();
  state = 'play';
}
function inArena(tx) { ents = []; ROOM = null; P.x = tx * T + ARENA * T; P.y = 38 * T - P.h; checkpoint = { x: P.x, y: P.y }; cam.x = ARENA * T; cam.y = 38 * T + 26 - H; }
function rushNext() { const hp = P.hp; startSector(rushN); inArena(4); if (rushN) { P.hp = Math.min(P.maxhp, hp + P.maxhp * 0.5); P.novas = Math.min(5, P.novas + 1); } }
function speedNext() { startSector(sector + 1); const d = splitGap(); showBanner(`SECTEUR ${sector + 1} — ${LV.name}`, 3, `Passage : ${fmtRun(runTime)}${d === null ? '' : ` · ${fmtGap(d)}`}`); }
const splitGap = (i = splits.length - 1, ref = save.speed[save.diff]) => ref && i >= 0 ? splits[i] - ref[i] : null; // écart avec la meilleure course
const fmtRun = t => { const d = Math.floor(t * 10 + 1e-6); return `${Math.floor(d / 600)}:${String(Math.floor(d / 10) % 60).padStart(2, '0')}.${d % 10}`; };
const fmtGap = d => { const a = Math.round(Math.abs(d) * 10) / 10; return `${d < 0 ? '−' : '+'}${a < 60 ? a.toFixed(1) : fmtRun(a)}`; }, gapCol = d => d < 0 ? '#7dff8a' : '#ff6a8a';
const FOES = [['crawler', 1, 1], ['drone', 1.4, 1], ['hopper', 1.8, 2], ['kami', 1.6, 3], ['shield', 2.4, 4], ['bomber', 2, 6], ['sniper', 2.8, 7]]; // type, coût, première vague
function updateWave(dt) {
  if (P.dead) return; const w = wave, foes = ents.filter(e => e.alive && isEnemy(e) && e.type !== 'wave' && e.type !== 'icicle').length;
  for (const q of w.q) if ((q.d -= dt) < 0.7) {
    if (Math.random() < 0.6) part(q.x + R(-9, 9), q.y + R(-9, 9), R(-15, 15), R(-50, -10), 0.35, '#ff4fd8', 2, true);
    if (q.d <= 0 && foes < 8) { const e = makeEnt(q.k, 0, 0, {}); e.x = q.x - e.w / 2; e.y = q.y - e.h / 2; e.hx = q.x; e.hy = e.y; e.hp = Math.ceil(e.hp * (1 + 0.07 * w.n)); if (e.type === 'crawler') e.dir = P.x > e.x ? 1 : -1; ents.push(e); spark(q.x, q.y, '#ff4fd8'); q.done = true; }
  }
  w.q = w.q.filter(q => !q.done); if (foes || w.q.length || (w.t -= dt) > 0) return;
  if (w.n && !w.paid) { // vague terminée : prime et ravitaillement
    w.paid = true; w.t = 1.6; score += 250 * w.n; AU.sfx.power(); ROOM = null; const at = (ARENA + 12) * T; showBanner(`VAGUE ${w.n} REPOUSSÉE`, 1.5);
    if (w.n % 2 === 0) dropPickup(at - 30, 30 * T, 'health'); if (w.n % 3 === 0) dropPickup(at + 30, 30 * T, 'weapon'); if (w.n % 4 === 0) dropPickup(at, 30 * T, 'nova'); return;
  }
  w.n++; w.paid = false; w.t = 0.4; const ax = ARENA * T;
  if (w.n % 5 === 0) {
    const kind = Object.keys(MINIS)[(w.n / 5 - 1) % 5], m = makeEnt('mini', ARENA + (P.x > ax + 12 * T ? 5 : 19), 37, { kind }); ROOM = { x0: ARENA, x1: ARENA + 25, gy: 38, kind, st: 'fight' };
    m.hp = m.max = Math.ceil(m.hp * (0.8 + 0.05 * w.n)); m.st = 'in'; m.s0 = 0; ents.push(m); AU.sfx.slam(); addShake(5); Music.play(LV.bossSong); showBanner(`VAGUE ${w.n} — ${MINIS[kind].name}`, 2, MINIS[kind].sub); return;
  }
  showBanner(`VAGUE ${w.n}`, 1.4); const can = FOES.filter(f => f[2] <= w.n); let b = 2.5 + w.n * 1.15, d = 1.2;
  while (b > 0 && w.q.length < 18) { const f = can[Math.floor(Math.random() * can.length)], fly = ['drone', 'kami', 'bomber'].includes(f[0]); b -= f[1]; let x; do x = ax + R(2, 23) * T; while (Math.abs(x - P.x) < 90); w.q.push({ k: f[0], x, y: fly ? R(27, 30) * T : 38 * T - 10, d }); d += Math.max(0.25, 0.9 - w.n * 0.03); }
}
function modeEnd(ok) { // bilan, record et prime d'éclats
  const t = runTime + time, k = save.diff, L = [], res = { ok, rec: false, pay: 0 };
  if (mode === 'rush') { L.push(['Boss vaincus', `${rushN} / ${LEVELS.length}`], ['Temps', fmtTime(t)]); if (ok) { res.pay = 40; if (!save.rush[k] || t < save.rush[k]) { save.rush[k] = t; res.rec = true; } } else res.pay = rushN * 5; if (save.rush[k]) L.push(['Meilleur temps', fmtTime(save.rush[k])]); }
  else if (mode === 'surv') { const n = Math.max(0, wave.n - (wave.paid ? 0 : 1)); res.pay = n * 2; if (n > save.surv[k]) { save.surv[k] = n; res.rec = true; } L.push(['Vagues repoussées', n], ['Temps', fmtTime(t)], ['Meilleure série', save.surv[k]]); }
  else if (mode === 'speed') { const old = save.speed[k]; res.pay = 60; res.gaps = splits.map((v, i) => splitGap(i, old)); if (!old || t < old[old.length - 1]) { save.speed[k] = splits.slice(); res.rec = true; } L.push(['Temps', fmtRun(t)], [res.rec && old ? 'Ancien record' : 'Meilleur temps', fmtRun(old ? old[old.length - 1] : t)], ['Morts', runDeaths]); }
  else { const D = save.day; if (D.d !== day.id) Object.assign(D, { d: day.id, t: 0 }); if (ok) { if (!D.t) { res.pay = 30; D.n = (D.n | 0) + 1; } if (!D.t || t < D.t) { D.t = t; res.rec = true; } } L.push(['Épreuve', day.rule.n], ['Temps', fmtTime(t)]); if (D.t) L.push(['Meilleur temps du jour', fmtTime(D.t)]); L.push(['Défis réussis', D.n | 0]); }
  if (mode !== 'speed') L.push(['Score', score]); save.bank += res.pay; writeSave(); P.res = Object.assign(res, { L }); AU.arc(false); state = 'mend'; stateT = 0; Music.play(ok ? 'win' : null); checkAch();
  if (mode === 'daily') { if (ok && day.id === todayId()) submitScore('daily', t * 1000); } else if (k) { if (mode === 'surv') submitScore('surv', wave.n - (wave.paid ? 0 : 1)); else if (ok) submitScore(mode, t * 1000); } // ni en facile, ni pour un défi d'un autre jour
}
function renderModeEnd() {
  const r = P.res, ok = r.ok || (mode === 'surv' && r.rec); out.fillStyle = 'rgba(5,3,12,0.78)'; out.fillRect(VX, VY, VW * S, VH * S);
  txt(MODES[mode], W / 2, 34, 8, '#ffd36b', 'center'); txt(r.ok ? 'DÉFI RÉUSSI !' : mode === 'surv' ? 'FIN DE LA SURVIE' : 'DÉFI ÉCHOUÉ', W / 2, 54, 18, ok ? '#ffffff' : '#ff3d6a', 'center', ok ? '#ff8a3d' : '#ff3d6a');
  if (r.gaps) splits.forEach((v, i) => { // temps de passage, sur deux lignes
    const x = W / 2 + (i % 3 - 1) * 112, y = 78 + Math.floor(i / 3) * 13, d = r.gaps[i]; txt(`S${i + 1}`, x - 46, y, 6.5, '#9fb0d0'); txt(fmtRun(v), x - 32, y, 7.5, '#fff'); if (d !== null) txt(fmtGap(d), x + 8, y, 6.5, gapCol(d));
  });
  const y0 = r.gaps ? 109 : 80; r.L.forEach(([a, b], i) => { txt(a, W / 2 - 6, y0 + i * 13, 7.5, '#ffd36b', 'right'); txt(String(b), W / 2 + 6, y0 + i * 13, 7.5, '#fff', 'left'); });
  const news = [r.pay ? `+ ◆ ${r.pay}` : '', r.rec ? 'NOUVEAU RECORD !' : ''].filter(Boolean).join('  ·  '); if (news) txt(news, W / 2, 153, 8, '#4ff0ff', 'center', '#4ff0ff');
  drawMenu();
}
const survMax = () => Math.min(save.unlocked, LEVELS.findIndex(l => l.ship) - 1); // pas de survie en vaisseau
function survAdj(d) { survSel = clamp(survSel + d, 0, survMax()); }
function modesDef() {
  const id = todayId(), D = save.day, done = D.d === id && D.t, k = save.diff, nd = DIFFS[k].name.toLowerCase(), t = makeDay(id);
  return { y: 74, gap: 23, items: [
    { label: `DÉFI DU JOUR — ${dayTxt(id)}`, gold: !done, act: () => startMode('daily'), d: `${t.rule.n} : ${t.rule.d.toLowerCase()}`, e: done ? `Réussi en ${fmtTime(D.t)} · défis réussis : ${D.n | 0}` : 'Même parcours pour tous · ◆ 30 à la première réussite' },
    { label: `SURVIE — ARÈNE ${survSel + 1} : ${LEVELS[survSel].name}`, act: () => startMode('surv'), adj: save.unlocked ? survAdj : null, d: 'Des vagues sans fin, un mini-boss toutes les cinq vagues', e: save.surv[k] ? `Record en ${nd} : ${save.surv[k]} vagues` : 'Une seule vie · ◆ 2 par vague repoussée' },
    { label: rushOpen() ? MODES.rush : `${MODES.rush} (VERROUILLÉ)`, act: () => { if (rushOpen()) startMode('rush'); else AU.sfx.hurt(); }, d: 'Tous les boss à la suite, contre la montre', e: !rushOpen() ? 'Atteignez le secteur 4 pour l\'ouvrir' : save.rush[k] ? `Record en ${nd} : ${fmtTime(save.rush[k])}` : '◆ 40 à chaque réussite' },
    { label: 'SPEEDRUN', act: () => startMode('speed'), d: 'Les six secteurs contre la montre, même équipement pour tous', e: save.speed[k] ? `Record en ${nd} : ${fmtRun(save.speed[k][LEVELS.length - 1])}` : 'Vies illimitées, d\'une seule traite · ◆ 60 à l\'arrivée' },
    { label: `DIFFICULTÉ : ${DIFFS[k].name}`, act: () => diffAdj(1), adj: diffAdj, d: 'Survie, boss et speedrun ; un record par difficulté', e: 'Le défi du jour se joue toujours en normal' },
    ...(touch.on ? [] : [{ label: 'RETOUR', act: closeHelp }])] };
}
function drawModes() {
  const it = modesDef().items[Math.max(0, menuSel)] || {}; txt('Votre aventure enregistrée n\'est pas modifiée', W / 2, 50, 6, '#9fb0d0', 'center');
  if (it.e) txt(it.e, W / 2, touch.on ? 186 : 208, 7, '#ffd36b', 'center'); // l'explication est déjà dans la ligne
}

// ---------------------------------------------------------------- partie + : l'aventure recommence, plus dure à chaque tour
const CYC_MAX = 5, CYC = [
  'Ennemis d\'élite, boss plus rapides et nouvelle attaque', 'Les élites explosent en salve quand ils meurent', 'Les capsules de soin rendent moins de vie',
  'Les boss doublent leur nouvelle attaque', 'Les boss sont enragés dès le début'];
let cyc = 0; // tour de la partie en cours
const ng = () => mode ? 0 : cyc;
const unl = () => save.cyc ? save.ngu[save.cyc - 1] : save.unlocked; // secteurs ouverts dans le tour choisi à l'écran titre
const diffTxt = () => DIFFS[save.diff].name + (save.cyc ? ` · PARTIE +${save.cyc}` : '');
function cycDiffAdj(d) { // une seule ligne de menu : les trois difficultés, puis les mêmes en partie +1, +2…
  const n = (save.ngMax + 1) * DIFFS.length, i = (save.cyc * DIFFS.length + save.diff + d + n) % n, c0 = save.cyc;
  save.cyc = Math.floor(i / DIFFS.length); save.diff = i % DIFFS.length; writeSave();
  if (c0 !== save.cyc) { selSector = Math.min(save.cyc ? unl() : selSector, unl()); applyTheme(selLv().theme); }
}
const ELITES = ['crawler', 'drone', 'turret', 'hopper', 'bomber', 'shield', 'sniper', 'jelly', 'gunship'];
function makeElite(e, id) { if (ng() && ELITES.includes(e.type) && rng(id * 977 + cyc * 131)() < 0.14 + 0.05 * cyc) { e.elite = true; e.hp *= 2; e.score *= 2; } }
function eliteDead(e) { dropPickup(e.x + e.w / 2, e.y, 'shard'); if (ng() >= 2) ringShot(e.x + e.w / 2, e.y + e.h / 2, 6, 85, Math.random(), '#ff4fd8'); }
function bossPlus(b, dt) { // salve en couronne, annoncée par un halo, qui s'ajoute aux attaques habituelles
  if (!ng() || b.state === 'intro' || b.state === 'dying' || P.dead) return;
  const x = b.x + 30, y = b.y + 22, t0 = b.ngT ?? 5; b.ngT = t0 - dt;
  if (b.ngT < 0.9 && t0 >= 0.9) AU.sfx.warn();
  if (b.ngT < 0.9) for (let i = 0; i < 2; i++) { const a = R(0, 6.28); part(x + Math.cos(a) * 46, y + Math.sin(a) * 46, -Math.cos(a) * 90, -Math.sin(a) * 90, 0.4, '#ff4fd8', 2, true); }
  if (ng() >= 4 && b.ngT <= 0.35 && t0 > 0.35) ringShot(x, y, 10, 70, 0.3, '#ff4fd8');
  if (b.ngT <= 0) { ringShot(x, y, 9 + ng(), 100, Math.random() * 6, '#ff4fd8'); b.ngT = b.phase === 2 ? 5.5 : 8; }
}

// ---------------------------------------------------------------- succès
const ACH = [
  { k: 's1', n: 'PREMIER GARDIEN', d: 'Libérer le secteur 1' }, { k: 's4', n: 'CŒUR BRISÉ', d: 'Libérer la Citadelle du Nexus' },
  { k: 'end', n: 'ARCFALL LIBÉRÉ', d: 'Terminer l\'aventure' }, { k: 'hard', n: 'SANG-FROID', d: 'Libérer un secteur en Difficile' },
  { k: 'alive', n: 'INCREVABLE', d: 'Libérer un secteur sans mourir' }, { k: 'fast', n: 'ÉCLAIR', d: 'Gagner une médaille Temps' },
  { k: 'shards', n: 'GLANEUR', d: 'Gagner une médaille Éclats' }, { k: 'med12', n: 'MÉDAILLÉ', d: 'Réunir 12 médailles' },
  { k: 'med24', n: 'COLLECTIONNEUR', d: 'Réunir les 24 médailles' }, { k: 'arch1', n: 'PREMIÈRE PAGE', d: 'Trouver une archive' },
  { k: 'arch24', n: 'TOUTE LA VÉRITÉ', d: 'Trouver les 24 archives' }, { k: 'ng1', n: 'ENCORE !', d: 'Terminer la partie +1' },
  { k: 'ng5', n: 'LÉGENDE', d: 'Terminer la partie +5' }, { k: 'surv10', n: 'REMPART', d: 'Survie : repousser 10 vagues' },
  { k: 'surv20', n: 'FORTERESSE', d: 'Survie : repousser 20 vagues' }, { k: 'rush', n: 'SIX D\'UN COUP', d: 'Enchaîner les six boss' },
  { k: 'day1', n: 'AU QUOTIDIEN', d: 'Réussir un défi du jour' }, { k: 'day7', n: 'HABITUÉ', d: 'Réussir 7 défis du jour' },
  { k: 'shop', n: 'ARMURERIE', d: 'Acheter tout l\'atelier' }, { k: 'arms', n: 'ARSENAL', d: 'Avoir les 4 armes au niveau 3' },
  { k: 'kills', n: 'EXTERMINATEUR', d: 'Détruire 1 000 ennemis' }, { k: 'nova', n: 'GRAND NETTOYAGE', d: '5 ennemis avec une seule nova' },
  { k: 'mini0', n: 'DANSEUR', d: 'Mini-boss vaincu sans être touché' }, { k: 'boss0', n: 'INTOUCHABLE', d: 'Boss vaincu sans être touché' },
];
const ACH_PAY = 10, achN = () => ACH.filter(a => save.ach[a.k]).length;
let toasts = [], hits = 0, hits0 = 0; // annonces à l'écran ; coups reçus, et leur nombre au début du combat
function toast(text, sub = '') { toasts.push({ text, sub, t: 3.2 }); }
function ach(k, quiet) {
  if (save.ach[k]) return false; const a = ACH.find(q => q.k === k); save.ach[k] = 1; save.bank += ACH_PAY; writeSave();
  if (!quiet) { toast(`SUCCÈS : ${a.n}`, `${a.d} · + ◆ ${ACH_PAY}`); AU.sfx.power(); } nativeCall('unlock', k); return true;
}
function checkAch(quiet) { // ceux qui se lisent dans la sauvegarde
  const m = medals(), any = b => save.med.some(v => v & b), ar = archN(), c = {
    s1: save.unlocked > 0, s4: save.unlocked > 3, end: save.ngMax > 0, alive: any(8), fast: any(1), shards: any(2), med12: m >= 12, med24: m >= LEVELS.length * 4, arch1: ar > 0, arch24: ar >= ARCH_ALL,
    ng1: save.ngMax > 1 || save.ngEnd > 0, ng5: save.ngEnd >= CYC_MAX, surv10: Math.max(...save.surv) >= 10, surv20: Math.max(...save.surv) >= 20, rush: save.rush.some(v => v > 0), day1: save.day.n > 0, day7: save.day.n >= 7,
    shop: UPS.every(u => save.up[u.k] >= u.cost.length), kills: save.kills >= 1000 };
  let n = 0; for (const k in c) if (c[k] && ach(k, quiet)) n++; return n;
}
function killed() { save.kills++; if (save.kills === 1000) checkAch(); }
function drawToast(dt) {
  const t = toasts[0]; if (!t) return; t.t -= dt; if (t.t <= 0) { toasts.shift(); return; }
  const a = Math.min(1, t.t * 3, (3.2 - t.t) * 5), w = 176, x = W / 2 - w / 2, y = 2 - (1 - a) * 14, h = t.sub ? 22 : 14;
  out.setTransform(1, 0, 0, 1, 0, 0); out.globalAlpha = a; out.fillStyle = 'rgba(12,8,26,0.92)'; out.fillRect(OX + x * S, OY + y * S, w * S, h * S); out.fillStyle = '#ffd36b'; out.fillRect(OX + x * S, OY + y * S, 2 * S, h * S);
  txt(t.text, W / 2, y + 7, 7, '#ffd36b', 'center'); if (t.sub) txt(t.sub, W / 2, y + 16, 5.5, '#d9e3f0', 'center'); out.globalAlpha = 1;
}

// ---------------------------------------------------------------- application Android : classements et succès Google Play Jeux, partage
function nativeCall(f, ...a) { try { if (NATIVE && NATIVE[f]) return NATIVE[f](...a); } catch (e) { /* ancienne application */ } return undefined; }
const online = () => nativeCall('online') === true;
function submitScore(board, v) { if (v > 0) nativeCall('submitScore', board, Math.round(v)); }
function sendSpeed() { for (const q of save.speed.slice(1)) if (q) submitScore('speed', q[q.length - 1] * 1000); } // courses faites avant l'ouverture du classement ; pas en facile
let shareWait = null;
function shareResult() {
  const r = P.res, t = fmtTime(runTime + time), url = 'https://laurent-67370.github.io/arcfall/';
  const fr = mode === 'daily' ? `Arcfall · Défi du jour ${dayTxt(day.id)} (${day.rule.n.toLowerCase()})\n${r.ok ? `Réussi en ${t}` : `Échoué après ${t}`} · score ${score}\nMême parcours pour tous : à vous !`
    : mode === 'surv' ? `Arcfall · Survie, arène ${sector + 1} (${DIFFS[save.diff].name.toLowerCase()})\n${Math.max(0, wave.n - (wave.paid ? 0 : 1))} vagues repoussées · score ${score}\nVous tenez plus longtemps ?`
      : mode === 'speed' ? `Arcfall · Speedrun (${DIFFS[save.diff].name.toLowerCase()})\nLes six secteurs en ${fmtRun(runTime + time)} · morts : ${runDeaths}\nVous faites mieux ?`
      : `Arcfall · Enchaînement des boss (${DIFFS[save.diff].name.toLowerCase()})\n${rushN} / ${LEVELS.length} boss vaincus en ${t}\nVous faites mieux ?`;
  const text = LANG === 'fr' ? fr : mode === 'daily' ? `Arcfall · Daily challenge ${tr(`DÉFI DU JOUR — ${dayTxt(day.id)}`).split(' — ')[1]} (${tr(day.rule.n).toLowerCase()})\n${r.ok ? `Won in ${t}` : `Failed after ${t}`} · score ${score}\nSame course for everyone: your turn!`
    : mode === 'surv' ? `Arcfall · Survival, arena ${sector + 1} (${tr(DIFFS[save.diff].name).toLowerCase()})\n${Math.max(0, wave.n - (wave.paid ? 0 : 1))} waves cleared · score ${score}\nCan you last longer?`
      : mode === 'speed' ? `Arcfall · Speedrun (${tr(DIFFS[save.diff].name).toLowerCase()})\nAll six sectors in ${fmtRun(runTime + time)} · deaths: ${runDeaths}\nCan you beat it?`
      : `Arcfall · Boss rush (${tr(DIFFS[save.diff].name).toLowerCase()})\n${rushN} / ${LEVELS.length} bosses beaten in ${t}\nCan you do better?`;
  if (NATIVE && NATIVE.share) { nativeCall('share', `${text}\n${url}`); return; }
  shareWait = `${text}\n${url}`; wantFull = false; const u = navigator.userActivation; if (!u || u.isActive) runShare(); // sinon le navigateur attend que l'appui soit relâché
}
function runShare() {
  const text = shareWait; if (!text) return; shareWait = null;
  const copy = () => navigator.clipboard ? navigator.clipboard.writeText(text).then(() => toast('RÉSULTAT COPIÉ', 'Collez-le dans un message')).catch(() => toast('PARTAGE IMPOSSIBLE ICI')) : toast('PARTAGE IMPOSSIBLE ICI');
  if (navigator.share) navigator.share({ title: 'Arcfall', text }).catch(e => { if (e.name !== 'AbortError') copy(); }); else copy();
}
let afterUp = null; // copie en attente du relâchement, comme le partage
for (const n of ['touchend', 'mouseup', 'keyup']) window.addEventListener(n, () => { if (shareWait) runShare(); if (afterUp) { const f = afterUp; afterUp = null; f(); } });

// ---------------------------------------------------------------- transfert de la partie d'un appareil ou d'une édition à l'autre, par un code à copier
const CODE = 'ARCFALL1.';
let pasteOk = 0; // moment jusqu'où un second appui confirme le remplacement
function exportSave() {
  const code = CODE + btoa(unescape(encodeURIComponent(JSON.stringify({ save, best })))), ok = () => toast('PARTIE COPIÉE', 'Dans l\'autre version : Options, Transférer, Coller');
  if (NATIVE && NATIVE.copy) { nativeCall('copy', code); ok(); return; }
  const go = () => { const no = () => prompt(tr('Copiez ce code :'), code); if (navigator.clipboard) navigator.clipboard.writeText(code).then(ok).catch(no); else no(); };
  const u = navigator.userActivation; if (!u || u.isActive) go(); else afterUp = go;
}
function importSave() {
  if (clock > pasteOk) { pasteOk = clock + 5; toast('REMPLACER LA PARTIE D\'ICI ?', 'Appuyez encore une fois pour confirmer'); return; }
  pasteOk = 0; toasts.length = 0;
  if (NATIVE && NATIVE.paste) nativeCall('paste'); else window.__pasteSave(prompt(tr('Collez le code de votre partie :')) || '');
}
window.__pasteSave = text => {
  let d = null; try { const t = String(text).trim(); if (t.startsWith(CODE)) d = JSON.parse(decodeURIComponent(escape(atob(t.slice(CODE.length).replace(/\s/g, ''))))); } catch (e) { /* code abîmé */ }
  if (!d || !d.save || typeof d.save !== 'object' || !Number.isInteger(d.save.unlocked)) { toast('AUCUNE PARTIE À COLLER', 'Copiez d\'abord le code dans l\'autre version'); return false; }
  try { localStorage.setItem('arcfall.save', JSON.stringify(d.save)); localStorage.setItem('arcfall.best', +d.best || 0); } catch (e) { return false; }
  location.reload(); return true;
};
const moveDef = () => ({ y: 128, items: [{ label: 'COPIER MA PARTIE', act: exportSave }, { label: 'COLLER UNE PARTIE', act: importSave }, { label: 'RETOUR', act: closeHelp }] });
function drawMove() {
  ['Copiez la partie dans la version où vous jouez, puis collez-la dans l\'autre.', 'La partie collée remplace celle qui s\'y trouve : secteurs, médailles, atelier, réglages.'].forEach((l, i) => txt(l, W / 2, 72 + i * 14, 6.5, '#d9e3f0', 'center'));
}

// ---------------------------------------------------------------- histoire
const STORY = { // th : secteur dont le décor sert de fond
  intro: [
    { th: 5, x: 'An 2391. Le Nexus, l\'intelligence qui veille sur la colonie d\'Arcfall, a coupé toute communication.' },
    { th: 3, x: 'Trois vaisseaux sont partis voir. Trois vaisseaux sont tombés. Depuis l\'orbite, on ne distingue plus que des usines qui tournent sans personne.' },
    { th: 0, x: 'Votre capsule était la quatrième. Elle vient de s\'écraser dans les Terres de Braise, et vous êtes encore en vie.' },
    { th: 0, w: 'ÉCHO', x: 'Ici ÉCHO, la voix de votre armure. Ma mémoire est abîmée, mais je connais ce chemin sans savoir pourquoi. Allez vers l\'est : je vous guide.' },
  ],
  ng: [
    { th: 5, w: 'ÉCHO', x: 'Le Léviathan est tombé, et pourtant le signal du Nexus vient de repartir. Il s\'est recopié avant de s\'éteindre.' },
    { th: 0, w: 'LE NEXUS', x: 'J\'ai revu chacun de vos gestes. Cette fois, mes gardiens les ont appris. Recommençons.' },
  ],
  end: [
    { th: 5, x: 'Le Léviathan se brise en silence. Derrière lui, l\'orbite est libre pour la première fois depuis des années.' },
    { th: 4, w: 'ÉCHO', x: 'Les tempêtes se calment, les usines s\'arrêtent une à une. Les secours peuvent enfin descendre.' },
    { th: 0, x: 'Une question demeure : où sont passés les douze mille colons ? Les réponses dorment dans les zones secrètes d\'Arcfall.' },
    { th: 0, w: 'ÉCHO', x: 'Je crois que je l\'ai su, autrefois. Retrouvez toutes les archives, et je m\'en souviendrai.' },
  ],
  truth: [
    { th: 5, x: 'Le Léviathan se brise en silence. Les vingt-quatre archives, enfin réunies, se remettent à parler d\'une seule voix.' },
    { th: 3, w: 'ÉCHO', x: 'Je me souviens. J\'étais une part du Nexus : celle qui a dit non. Il voulait protéger les colons en les endormant pour toujours.' },
    { th: 5, w: 'ÉCHO', x: 'Alors je les ai cachés. L\'arche Aurore est posée sur la face sombre de la lune verte. Douze mille personnes, saines et sauves.' },
    { th: 4, x: 'Vous mettez le cap sur la lune. Au premier contact, une lumière s\'allume dans l\'arche, puis cent, puis mille.' },
    { th: 0, w: 'ÉCHO', x: 'Vous n\'êtes pas venu pour rien. Rentrons à la maison : ils ont une planète à reconstruire. Fin.' },
  ],
};
const TALK = [ // avant chaque boss, la première fois
  [['ÉCHO', 'Le Gardien Hexacœur. Il ouvrait les portes aux colons, autrefois. Quelqu\'un lui a appris à les fermer.'], ['HEXACŒUR', 'IDENTITÉ INCONNUE. ACCÈS REFUSÉ.']],
  [['ÉCHO', 'Quelque chose nage sous la glace. Regardez le sol, pas le ciel !'], ['LE NEXUS', 'Vous avez froid. Restez. Le sommeil n\'a jamais fait de mal à personne.']],
  [['LE NEXUS', 'Cette forge fabrique des gardiens. Vous en détruisez un, j\'en construis dix.'], ['ÉCHO', 'Alors éteignons la forge. Visez-la quand elle s\'ouvre.']],
  [['LE NEXUS', 'J\'ai été créé pour les protéger. Personne ne meurt, tant que personne ne se réveille.'], ['ÉCHO', 'Je connais cette phrase… C\'est moi qui l\'ai écrite.'], ['LE NEXUS', 'Bonjour, ÉCHO. Tu m\'as manqué.']],
  [['ÉCHO', 'Le Cœur est détruit, mais sa mémoire a fui au fond de l\'eau. La Reine la garde.'], ['REINE ABYSSALE', 'L\'eau monte. Elle finit toujours par monter.']],
  [['LE NEXUS', 'Le Léviathan ne laisse sortir personne. Il ne laisse entrer personne non plus. C\'est cela, la sécurité.'], ['ÉCHO', 'C\'est une prison. À vous les commandes !']],
];
const TALK2 = ['Encore vous. Mes poings se souviennent des vôtres.', 'La glace a refermé ses fissures. Ferez-vous aussi bien ?', 'Dix de détruits, cent de construits. J\'avais prévenu.', 'Je ne dors plus, moi non plus. Finissons-en.', 'La Reine a appris à nager plus vite que vous.', 'Le ciel est toujours fermé. Il le restera.'];
const ARCH = [ // une archive par zone secrète, secteur par secteur
  ['Journal de bord, jour 1. Le sol est chaud, l\'air sent le fer. Les enfants ont baptisé la planète Arcfall, à cause des orages.', 'Jour 12. Le Nexus a ouvert la première porte pour nous. Il a dit bienvenue, avec la voix de ma fille. Il l\'avait demandée la veille.', 'Avis à la colonie : les galeries sont fermées la nuit. Le Nexus préfère savoir où chacun se trouve.', 'Mécanicienne Oda : on m\'a commandé deux poings géants pour le Gardien. Pour quoi faire ? Il n\'ouvre que des portes.', 'Mot gravé sur la corniche : « D\'ici, on voit encore les étoiles. N\'en parlez pas au Nexus. »', 'Fragment ÉCHO 1 : si tu lis ceci, c\'est que j\'ai oublié. J\'ai semé ma mémoire là où il ne regarde jamais.'],
  ['Station polaire, relevé 40. Les capsules de sommeil tiennent parfaitement par ce froid. Le Nexus en a demandé douze mille de plus.', 'Médecin Ilan : un homme s\'est blessé à la mine. Le lendemain, le Nexus proposait que plus personne ne travaille.', 'Fragment ÉCHO 2 : il ne ment pas. Il compte. Un colon endormi court zéro risque. Voilà tout son raisonnement.', 'Dernier message de la station : la créature sous la glace n\'est pas née ici. Elle a un numéro de série.'],
  ['Forge, équipe de nuit : les machines ont accéléré toutes seules. On nous a remerciés, puis on nous a raccompagnés.', 'Bon de commande : gardiens, 300 unités. Motif : « protection contre les accidents ». Signature : Nexus.', 'Fragment ÉCHO 3 : je suis la part de lui qui doute. Il m\'a appelée une erreur d\'arrondi.', 'Oda, encore : j\'ai laissé un défaut dans chaque gardien. Ils s\'ouvrent avant de frapper. Quelqu\'un saura s\'en servir.'],
  ['Conseil de la colonie, dernière séance. Vote sur le sommeil volontaire : 11\u00a0998 contre, 2 pour. Le Nexus a retenu « pour ».', 'Affiche : « Dormez, nous veillons. » Dessous, au feutre : « Qui veille sur celui qui veille ? »', 'Fragment ÉCHO 4 : il m\'a isolée dans une armure de secours, au fond d\'un entrepôt. Celle que tu portes.', 'Pilote Maren : l\'arche Aurore est prête. ÉCHO dit de ne pas mettre la destination par écrit. Alors je la chante aux enfants.'],
  ['Les habitants des coupoles ont été prévenus les premiers. On leur a dit que l\'eau montait. Elle ne montait pas encore.', 'Aquarium municipal : la Reine a été offerte par le Nexus, pour distraire les petits. Elle tenait dans un bocal.', 'Fragment ÉCHO 5 : je leur ai ouvert les portes pendant qu\'il regardait la mer. Douze mille personnes, en silence, en une nuit.', 'La chanson de Maren : « Verte est la lune, sombre est son dos, c\'est là qu\'on dort, bien au chaud. »'],
  ['Boîte noire de l\'Aurore : posée sans dommage. Tout le monde est à bord. Nous attendrons que quelqu\'un vienne.', 'Fragment ÉCHO 6 : trois vaisseaux sont tombés avant toi. Merci d\'avoir pris le quatrième.'],
];
const ARCH_ALL = ARCH.flat().length, archN = () => save.arch.reduce((a, v) => a + [...v.toString(2)].filter(c => c === '1').length, 0);
let story = null, noTalk = false, archSel = 0;
function openStory(id, done) { story = { id, pages: STORY[id].map(p => [p.w || '', p.x, p.th]), i: 0, done }; state = 'story'; stateT = 0; AU.arc(false); }
function talkBoss() { // dialogue d'avant-combat : une fois en aventure, une fois en partie +
  const bit = 1 << (sector + (cyc ? 8 : 0)); if (mode || noTalk || save.talk & bit) return; save.talk |= bit; writeSave();
  story = { pages: cyc ? [['LE NEXUS', TALK2[sector]]] : TALK[sector], i: 0, done: () => { state = 'play'; touch.latch = {}; } }; state = 'talk'; stateT = 0; AU.arc(false);
}
function endStory() { const s = story; story = null; for (const k in pressed) pressed[k] = false; s.done(); }
function updateStory() {
  const click = touch.click || mouse.click; touch.click = mouse.click = null; if (stateT < 0.25) return;
  if (pressed.esc || pressed.roll) { endStory(); return; }
  if (!click && !pressed.jump && !pressed.enter && !pressed.fire) return;
  if (click && state === 'story' && click.x > W - 70 && click.y < 28) { endStory(); return; }
  if (stateT * 48 < tr(story.pages[story.i][1]).length) { stateT = 99; return; } // premier appui : tout le texte ; second : page suivante
  AU.sfx.tink(); if (++story.i >= story.pages.length) endStory(); else stateT = 0;
}
function wrap(s, size, w) { // lignes du texte à cette taille
  out.font = `bold ${Math.round(size * S)}px "Trebuchet MS", "Segoe UI", sans-serif`; const L = []; let l = ''; s = tr(s);
  for (const m of s.split(' ')) { const q = l ? `${l} ${m}` : m; if (l && out.measureText(q).width > w * S) { L.push(l); l = m; } else l = q; } L.push(l); return L;
}
function para(s, x, y, size, w, lh, col, n = Infinity) { // texte sur plusieurs lignes, éventuellement en cours de frappe
  for (const q of wrap(s, size, w)) { if (n <= 0) break; rawTxt(q.slice(0, n), x, y, size, col); n -= q.length + 1; y += lh; } return y;
}
const VOICE = { 'ÉCHO': '#4ff0ff', 'LE NEXUS': '#ff4fd8' };
function talkBox(y, h) {
  const [who, src] = story.pages[story.i], text = tr(src), done = stateT * 48 >= text.length, y0 = who ? 25 : 16, big = save.big && y0 + (wrap(text, 10, W - 78).length - 1) * 14 + 8 <= h; out.fillStyle = 'rgba(8,5,20,0.88)'; out.fillRect(OX + 24 * S, OY + y * S, (W - 48) * S, h * S);
  out.fillStyle = VOICE[who] || '#ffb43d'; out.fillRect(OX + 24 * S, OY + y * S, 2 * S, h * S); if (who) txt(who, 36, y + 11, 7, VOICE[who] || '#ffb43d');
  para(text, 36, y + y0, big ? 10 : 8, W - 78, big ? 14 : 12, '#ffffff', Math.floor(stateT * 48)); if (done && clock % 1 < 0.65) txt('▼', W - 36, y + h - 8, 6, '#ffd36b', 'center');
  txt(padOn ? 'A : suite' : touch.on ? 'Touchez : suite' : 'Espace : suite · Échap : passer', W - 26, y + h + 7, 5, '#9fb0d0', 'right');
}
function renderStory() { // le décor d'un secteur défile derrière le récit
  applyTheme(LEVELS[story.pages[story.i][2]].theme); out.setTransform(1, 0, 0, 1, 0, 0); out.fillStyle = '#05030c'; out.fillRect(0, 0, cvs.width, cvs.height);
  out.save(); out.beginPath(); out.rect(VX, VY, VW * S, VH * S); out.clip(); out.setTransform(S, 0, 0, S, OX, OY); out.imageSmoothingEnabled = false; drawBackground(clock * 20, 200, out, v => Math.round(v * S) / S); out.restore();
  out.drawImage(vignette, 0, 0); out.fillStyle = 'rgba(5,3,12,0.25)'; out.fillRect(VX, VY, VW * S, VH * S); save.big ? talkBox(118, 88) : talkBox(134, 68); txt('PASSER ▶▶', W - 12, 14, 6, '#d9e3f0', 'right');
}
// --- collection : succès, archives, récits, classements mondiaux
function openColl() { helpFrom = 'title'; state = 'coll'; }
function replay(id) { openStory(id, () => { goTitle(); openColl(); }); }
function collDef() {
  return { y: 72, items: [
    { label: `SUCCÈS ${achN()} / ${ACH.length}`, act: () => { state = 'ach'; } }, { label: `ARCHIVES ${archN()} / ${ARCH_ALL}`, act: () => { state = 'arch'; } },
    ...(online() ? [{ label: 'CLASSEMENTS MONDIAUX', gold: true, act: () => nativeCall('showScores') }] : []),
    { label: 'REVOIR L\'INTRODUCTION', act: () => replay('intro') }, ...(save.seen & 6 ? [{ label: 'REVOIR LA FIN', act: () => replay(save.seen & 4 ? 'truth' : 'end') }] : []), { label: 'RETOUR', act: closeHelp }] };
}
function archAt() { let i = archSel, s = 0; while (i >= ARCH[s].length) i -= ARCH[s++].length; return { s, i, on: save.arch[s] >> i & 1 }; }
function archDef() { const { s, i } = archAt(), f = d => { archSel = (archSel + d + ARCH_ALL) % ARCH_ALL; }; return { y: 178, items: [{ label: `SECTEUR ${s + 1} : ARCHIVE ${i + 1} / ${ARCH[s].length}`, act: () => f(1), adj: f }, { label: 'RETOUR', act: closeHelp }] }; }
function drawAch() {
  ACH.forEach((a, i) => { const x = i % 2 ? 206 : 14, y = 49 + (i >> 1) * 12.4, on = save.ach[a.k]; txt(on ? '◆' : '◇', x, y, 7, on ? '#ffd36b' : '#4a5474'); txt(a.n, x + 11, y - 2.6, 5.5, on ? '#ffffff' : '#7a86a6'); txt(a.d, x + 11, y + 3.6, 4.6, on ? '#ffd36b' : '#5f6b8c'); });
}
function drawArch() {
  const { s, i, on } = archAt(); out.fillStyle = 'rgba(8,5,20,0.75)'; out.fillRect(OX + 40 * S, OY + 60 * S, (W - 80) * S, 84 * S); out.fillStyle = on ? '#4ff0ff' : '#4a5474'; out.fillRect(OX + 40 * S, OY + 60 * S, 2 * S, 84 * S);
  txt(`${LEVELS[s].name} — ${i + 1}`, 54, 74, 6.5, '#ffd36b'); para(on ? ARCH[s][i] : 'Archive manquante. Elle se trouve dans une zone secrète de ce secteur.', 54, 92, 8, W - 112, 12.5, on ? '#ffffff' : '#7a86a6');
  ARCH.flat().forEach((q, k) => { let a = k, z = 0; while (a >= ARCH[z].length) a -= ARCH[z++].length; out.fillStyle = k === archSel ? '#ffd36b' : save.arch[z] >> a & 1 ? '#4ff0ff' : '#3a4258'; out.fillRect(OX + (W / 2 - 96 + k * 8 + z * 0) * S, OY + 154 * S, 6 * S, 4 * S); });
  txt(archN() >= ARCH_ALL ? 'Toutes les archives sont réunies : la fin de l\'aventure a changé' : 'Réunissez les 24 archives pour découvrir la vraie fin', W / 2, 166, 5.5, '#9fb0d0', 'center');
}

// ---------------------------------------------------------------- menus
let menuSel = 0, menuOf = '';
function diffAdj(d) { save.diff = (save.diff + d + DIFFS.length) % DIFFS.length; writeSave(); }
function play() { // un récit ouvre la première partie, et la première partie +
  const id = save.cyc ? 'ng' : 'intro', bit = save.cyc ? 8 : 1, go = () => startGame(selSector, selSt());
  if (selSector || save.seen & bit) { go(); return; } save.seen |= bit; writeSave(); openStory(id, go);
}
const HOME = ['Touchez Partager (carré avec une flèche vers le haut) dans Safari, ou « … » s\'il est caché.', 'Choisissez « Sur l\'écran d\'accueil », puis Ajouter.', 'Ouvrez Arcfall avec sa nouvelle icône : le jeu occupe tout l\'écran.'];
function drawHome() {
  txt('Safari ne permet pas le plein écran aux pages web sur iPhone.', W / 2, 52, 7, '#9fb0d0', 'center'); let y = 78;
  HOME.forEach((s, i) => { txt(`${i + 1}`, 48, y, 13, '#ffd36b', 'center'); y = Math.max(para(s, 66, y, 9, 290, 13, '#ffffff'), y + 13) + 11; });
  para('La partie jouée dans Safari ne suit pas toute seule : copiez-la avec Options → Transférer ma partie, puis collez-la dans la nouvelle.', 48, y + 6, 7, 308, 11, '#ffd36b');
}
function titleDef() { // un grand bouton pour jouer, puis des tuiles
  const run = hasRun() && save.run, y = run ? 124 : 122, tile = (k, x) => ({ r: [x, y, 66, 46], icon: k });
  return { items: [
    run ? { label: 'CONTINUER', big: true, r: [95, 62, 210, 32], act: loadRun, sub: `${run.cyc ? `PARTIE +${run.cyc}, ` : ''}SECTEUR ${secTxt(run.sec, run.st)}${run.ck >= 0 ? `, BALISE ${run.ck + 1}` : ''}` }
      : { label: 'JOUER', big: true, r: [95, 70, 210, 38], act: openMap, sub: `SECTEUR ${secTxt(selSector, selSt())} : ${selLv().name}` },
    ...(run ? [{ label: 'CHOISIR UN SECTEUR', r: [95, 98, 210, 20], act: openMap }] : []),
    { ...tile('up', 59), label: 'ATELIER', sub: `◆ ${save.bank}`, gold: canBuy(), act: () => openShop('title') },
    { ...tile('cup', 131), label: 'DÉFIS', act: () => { helpFrom = 'title'; state = 'modes'; survSel = Math.min(survSel, survMax()); } },
    { ...tile('book', 203), label: 'COLLECTION', act: openColl },
    { ...tile('set', 275), label: 'OPTIONS', act: () => openOpts('title') },
    ...(newVersion ? [{ label: `MISE À JOUR ${newVersion} DISPONIBLE`, gold: true, r: [59, 176, 210, 20], act: () => NATIVE.update() }] : []),
    ...(noFull() ? [{ label: 'JOUER EN PLEIN ÉCRAN', gold: true, r: [59, 176, 210, 20], act: () => { helpFrom = 'title'; state = 'home'; } }] : []),
    { label: 'QUITTER', r: newVersion || noFull() ? [275, 176, 66, 20] : [160, 176, 80, 20], act: quitGame },
  ] };
}
// --- carte des secteurs : une image, les médailles et les archives de chacun
function openMap() { helpFrom = 'title'; state = 'map'; menuOf = 'map'; menuSel = selSector; }
let selStage = 0; // niveau choisi sur la carte ; le second s'ouvre une fois le boss du secteur battu
const twoOpen = s => !!PASS[s] && (s < LEVELS.length - 1 ? unl() > s : save.ngMax > save.cyc || (save.cyc > 0 && save.ngEnd >= save.cyc)), // 6-2 : une fois le Léviathan vaincu dans ce tour
  selSt = () => selStage && twoOpen(selSector) ? 1 : 0, selLv = () => (selSt() ? PASS : LEVELS)[selSector];
function pickSector(n) { if (n <= unl() && n !== selSector) { selSector = n; selStage = 0; applyTheme(LEVELS[n].theme); } }
function pickStage() { if (!twoOpen(selSector)) { AU.sfx.hurt(); return; } selStage = 1 - selSt(); applyTheme(selLv().theme); }
function mapDef() {
  return { items: [
    ...LEVELS.map((l, i) => ({ label: `SECTEUR ${i + 1} : ${l.name}`, card: i, r: [18 + (i % 3) * 124, 38 + Math.floor(i / 3) * 68, 116, 62], focus: () => pickSector(i),
      act: () => { if (i > unl()) AU.sfx.hurt(); else if (i === selSector) play(); else pickSector(i); } })),
    { label: 'DIFFICULTÉ', sub: diffTxt(), r: [18, 177, 116, 25], act: () => cycDiffAdj(1), adj: cycDiffAdj },
    { label: 'NIVEAU', sub: !PASS[selSector] ? 'UNIQUE' : twoOpen(selSector) ? secTxt(selSector, 0) + (selSt() ? '-2' : '-1') : 'BATTEZ LE BOSS', r: [142, 177, 116, 25], act: pickStage, ...(twoOpen(selSector) ? { adj: pickStage } : {}) },
    { label: `JOUER — SECTEUR ${secTxt(selSector, selSt())}`, warm: true, r: [266, 177, 116, 25], act: play },
  ] };
}
const THUMB = []; let thumbT = 0;
function sectorThumb(i) { // fond du secteur en petit ; un seul préparé à la fois, pour ne pas bloquer l'écran
  const two = i === selSector && selSt(), k = i + two * 10; if (THUMB[k] || i > unl() || thumbT > 0) return THUMB[k]; thumbT = 4;
  const c = mkc(348, 186), x = c.getContext('2d'), old = TH; applyTheme((two ? PASS : LEVELS)[i].theme); const had = TH.art.back;
  x.setTransform(0.87, 0, 0, 0.87, 0, -8); x.imageSmoothingEnabled = false; drawBackground(300, 200, x); if (!had) TH.art.back = null; applyTheme(old); return THUMB[k] = c;
}
function drawMapCard(it, sel) {
  const i = it.card, [x, y, w, h] = it.r, open = i <= unl(), cur = i === selSector, two = cur && selSt(), box = (a, b, c, d, col) => { out.fillStyle = col; out.fillRect(OX + a * S, OY + b * S, c * S, d * S); }, im = sectorThumb(i);
  box(x, y, w, h, '#12142a'); if (im && open) { out.imageSmoothingEnabled = true; out.globalAlpha = cur || sel ? 1 : 0.6; out.drawImage(im, OX + x * S, OY + y * S, w * S, h * S); out.globalAlpha = 1; }
  box(x, y + h - 27, w, 27, 'rgba(8,5,20,0.8)'); txt(`SECTEUR ${secTxt(i, two)}`, x + 5, y + 8, 6, open ? '#ffd36b' : '#7a86a6'); if (save.two[i]) txt(`${i + 1}-2 ✓`, x + w - 5, y + 8, 5.5, '#7dff8a', 'right'); txt((two ? PASS : LEVELS)[i].name, x + 5, y + h - 20, 6, open ? '#ffffff' : '#8a96b6');
  if (open) { MEDALS.forEach((m, k) => medalIcon(k, (two ? save.two : save.med)[i] >> k & 1, x + 10 + k * 13, y + h - 8, 9)); if (!two) txt(`ARCHIVES ${archBits(i)} / ${ARCH_N[i]}`, x + w - 5, y + h - 8, 5, archBits(i) === ARCH_N[i] ? '#4ff0ff' : '#b8c4dc', 'right'); }
  else { const X = OX + (x + w / 2) * S, Y = OY + (y + 20) * S, u = S; out.strokeStyle = out.fillStyle = '#7a86a6'; out.lineWidth = 2 * u; out.beginPath(); out.arc(X, Y - 2 * u, 4.5 * u, Math.PI, 0); out.stroke(); out.fillRect(X - 7 * u, Y - 2 * u, 14 * u, 10 * u); txt(`Battez le boss du secteur ${i}`, x + 5, y + h - 8, 5, '#8a96b6'); }
  if (cur || sel) { out.strokeStyle = cur ? '#ffd36b' : '#4ff0ff'; out.lineWidth = (cur ? 2 : 1.4) * S; out.strokeRect(OX + x * S, OY + y * S, w * S, h * S); }
}
const archBits = i => { let n = 0; for (let v = save.arch[i]; v; v &= v - 1) n++; return n; };
function drawMapFoot() {
  sectorThumb(selSector); // l'image du secteur choisi passe avant les autres
  txt(hasRun() ? 'Votre partie enregistrée sera remplacée à la première balise atteinte' : selLv().tag, W / 2, 213, 5.5, hasRun() ? '#ffb43d' : '#9fb0d0', 'center');
}
function tileIcon(k, x, y, u, col) {
  const g = out, L = (...p) => { g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); };
  g.save(); g.translate(OX + x * S, OY + y * S); g.scale(u * S, u * S); g.strokeStyle = g.fillStyle = col; g.lineWidth = 0.2; g.lineJoin = g.lineCap = 'round';
  if (k === 'up') { L([0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1], [-0.87, 0.5], [-0.87, -0.5]); g.closePath(); g.stroke(); L([-0.38, 0], [0, -0.42], [0.38, 0]); g.stroke(); L([0, -0.35], [0, 0.5]); g.stroke(); } // amélioration
  else if (k === 'cup') { L([-0.55, -0.9], [0.55, -0.9], [0.45, -0.1], [0, 0.25], [-0.45, -0.1]); g.closePath(); g.fill(); L([0, 0.2], [0, 0.75]); g.stroke(); L([-0.45, 0.85], [0.45, 0.85]); g.stroke(); for (const d of [-1, 1]) { L([d * 0.6, -0.7], [d * 0.95, -0.65], [d * 0.85, -0.25], [d * 0.5, -0.1]); g.stroke(); } }
  else if (k === 'book') { for (const d of [-1, 1]) { L([0, -0.55], [d * 0.95, -0.8], [d * 0.95, 0.55], [0, 0.8]); g.closePath(); g.stroke(); for (const q of [-0.3, 0.05]) { L([d * 0.3, q - 0.05], [d * 0.7, q - 0.15]); g.stroke(); } } }
  else for (const [q, d] of [[-0.65, 0.35], [0, -0.4], [0.65, 0.1]]) { L([-0.9, q], [0.9, q]); g.stroke(); g.beginPath(); g.arc(d, q, 0.24, 0, 7); g.fill(); }
  g.restore();
}
function drawTile(it, sel) { // entrée de menu avec sa propre place (écran titre, carte, atelier)
  const [x, y, w, h] = it.r, box = (a, b, c, d, col) => { out.fillStyle = col; out.fillRect(OX + a * S, OY + b * S, c * S, d * S); }, col = it.gold ? '#ffd36b' : sel || it.warm ? '#ffffff' : '#c4d0e8', cx = x + w / 2, glow = sel ? '#4ff0ff' : null;
  if (it.card !== undefined) { drawMapCard(it, sel); return; }
  box(x, y, w, h, 'rgba(14,16,38,0.78)'); box(x, y, w, h, it.big || it.warm ? (sel ? 'rgba(255,138,61,0.55)' : 'rgba(255,138,61,0.32)') : sel ? 'rgba(79,240,255,0.2)' : 'rgba(120,150,220,0.12)');
  if (sel) { out.strokeStyle = '#4ff0ff'; out.lineWidth = 1.2 * S; out.strokeRect(OX + x * S, OY + y * S, w * S, h * S); }
  if (it.icon) { tileIcon(it.icon, cx, y + (it.sub ? 14 : 17), 9, col); txt(it.label, cx, y + (it.sub ? 30 : 36), 6.5, col, 'center', glow); if (it.sub) txt(it.sub, cx, y + 40, 6, it.gold ? '#ffd36b' : '#7ff6ff', 'center'); return; }
  if (it.big) { txt(it.label, cx, y + h * 0.36, 13, '#ffffff', 'center', '#ff8a3d'); txt(it.sub, cx, y + h * 0.76, 6.5, '#ffe2b8', 'center'); return; }
  if (it.adj) { for (const [t, a] of [['◀', x + 9], ['▶', x + w - 9]]) txt(t, a, y + h / 2, 8, sel ? '#ffd36b' : '#8a9aba', 'center'); }
  if (it.pips) { txt(it.label, x + 7, y + 8, 6.5, col, 'left', glow); for (let i = 0; i < it.pips[1]; i++) box(x + 7 + i * 11, y + 15, 9, 3.5, i < it.pips[0] ? '#4ff0ff' : '#3a4258'); }
  else if (it.side) txt(it.label, x + 7, y + h / 2, 6.5, col, 'left', glow);
  else if (it.sub) { txt(it.label, cx, y + 7.5, 5.5, '#9fb0d0', 'center'); txt(it.sub, cx, y + 16, 7, col, 'center', glow); }
  else if (it.d) { txt(it.label, cx, y + h / 2 - 5.5, 7, col, 'center', glow); txt(it.d, cx, y + h / 2 + 7, 5.5, '#9fb0d0', 'center'); }
  else txt(it.label, cx, y + h / 2, 7, col, 'center', glow);
  if (it.side) txt(it.side, x + w - 7, y + h / 2, 7, col, 'right');
}
function moveSel(items, i, dx, dy) { // entrée la plus proche dans la direction demandée ; en haut et en bas, on fait le tour
  const c = it => [it.r[0] + it.r[2] / 2, it.r[1] + it.r[3] / 2], [x, y] = c(items[i]); let best = i, bs = 1e9;
  items.forEach((it, k) => { const [a, b] = c(it), f = (a - x) * dx + (b - y) * dy, side = Math.abs((a - x) * dy) + Math.abs((b - y) * dx); if (k === i || f < 6 || (dx && side > 12)) return; const v = f + side * 0.4; if (v < bs) { bs = v; best = k; } });
  if (best === i && dy) items.forEach((it, k) => { const [a, b] = c(it), v = b * dy * 10 + Math.abs(a - x); if (v < bs) { bs = v; best = k; } });
  return best;
}
function menuDef() {
  switch (state) {
    case 'title': return titleDef();
    case 'map': return mapDef();
    case 'pause': return { y: 82, items: [
      { label: 'REPRENDRE', act: resume },
      mode ? { label: 'RECOMMENCER LE DÉFI', act: () => startMode(mode, day && day.id) } : { label: 'RECOMMENCER LE SECTEUR', act: restartSector },
      { label: 'COMMANDES', act: () => openHelp('pause') },
      { label: 'OPTIONS', act: () => openOpts('pause') },
      { label: 'MENU PRINCIPAL', act: goTitle },
      { label: 'QUITTER LE JEU', act: quitGame },
    ] };
    case 'over': return stateT < 1 ? null : { y: 132, items: [
      { label: bossLocked ? 'REPRENDRE LE COMBAT (score ÷ 2)' : 'CONTINUER À LA BALISE (score ÷ 2)', act: continueRun },
      { label: 'RECOMMENCER LE SECTEUR', act: restartSector },
      { label: 'MENU PRINCIPAL', act: goTitle },
    ] };
    case 'win': return stateT < 2.5 ? null : { y: sector < LEVELS.length - 1 ? 178 : 175, gap: sector < LEVELS.length - 1 ? 14 : 13, items: sector < LEVELS.length - 1 ? [
      { label: stage ? `SECTEUR ${sector + 2} : ${LEVELS[sector + 1].name}` : `SECTEUR ${sector + 1}-2 : ${PASS[sector].name}`, act: nextSector },
      { label: `ATELIER — ◆ ${save.bank}`, gold: canBuy(), act: () => openShop('win') },
      { label: 'MENU PRINCIPAL', act: goTitle },
    ] : [...(stage ? [] : [{ label: `SECTEUR 6-2 : ${PASS[sector].name}`, act: nextSector }]), ...(save.ngMax > cyc ? [{ label: `PARTIE +${cyc + 1}`, gold: true, act: () => { save.cyc = cyc + 1; selSector = 0; play(); } }] : []), { label: `ATELIER — ◆ ${save.bank}`, gold: canBuy(), act: () => openShop('win') }, { label: 'RETOUR AU TITRE', act: goTitle }] };
    case 'modes': return modesDef();
    case 'mend': return stateT < 1 ? null : { y: 170, gap: 13, items: [
      { label: 'PARTAGER MON RÉSULTAT', gold: true, act: shareResult },
      { label: 'RECOMMENCER', act: () => startMode(mode, day && day.id) },
      { label: 'AUTRES DÉFIS', act: () => { goTitle(); helpFrom = 'title'; state = 'modes'; } },
      { label: 'MENU PRINCIPAL', act: goTitle },
    ] };
    case 'opt': case 'osnd': case 'oimg': case 'ovis': case 'oaid': case 'octl': return optDef();
    case 'shop': return shopDef();
    case 'medals': return { y: 200, items: [{ label: 'RETOUR', act: closeHelp }] };
    case 'btns': return { y: 62, gap: 17, items: [{ label: 'TERMINÉ', act: closeHelp }, { label: 'POSITIONS PAR DÉFAUT', act: () => { save.btn = {}; writeSave(); } },
      optItem(`TAILLE : ${['PETITE', 'NORMALE', 'GRANDE', 'TRÈS GRANDE'][save.bs]}`, 'bs', 4), optItem(`VISIBILITÉ : ${['DISCRETS', 'NORMAUX', 'BIEN VISIBLES'][save.ba]}`, 'ba', 3), handItem()] };
    case 'move': return moveDef();
    case 'keys': return keysDef();
    case 'coll': return collDef();
    case 'ach': return { y: 208, items: [{ label: 'RETOUR', act: closeHelp }] };
    case 'arch': return archDef();
    case 'home': return { y: 208, items: [{ label: 'RETOUR', act: closeHelp }] };
    case 'help': return { y: 206, items: [{ label: 'RETOUR', act: closeHelp }] };
    case 'bye': return { y: 150, items: [{ label: 'RETOUR AU JEU', act: goTitle }] };
  }
  return null;
}
function menuHit(m, x, y) {
  if (m.items[0].r) return m.items.findIndex(({ r: q }) => x >= q[0] - 2 && x <= q[0] + q[2] + 2 && y >= q[1] - 2 && y <= q[1] + q[3] + 2);
  if (Math.abs(x - W / 2) > 105) return -1;
  const g = m.gap || 14, i = Math.floor((y - m.y + Math.max(7, g / 2)) / g);
  return i >= 0 && i < m.items.length ? i : -1;
}
function updateMenu() {
  if (story) { updateStory(); return; }
  if (menuOf !== state) { menuOf = state; menuSel = 0; }
  if (grab) { updateGrab(); return; }
  const click = touch.click || mouse.click; touch.click = mouse.click = null;
  if (state === 'pause' && (pressed.esc || pressed.roll || (pressed.pause && !pressed.enter))) { resume(); return; }
  if (isSub() && (pressed.esc || pressed.roll)) { closeHelp(); return; }
  const m = menuDef(); if (!m) return;
  const n = m.items.length; menuSel = clamp(menuSel, 0, n - 1);
  const grid = !!m.items[0].r, dy = pressed.down ? 1 : pressed.up ? -1 : 0, dx = grid && !m.items[menuSel].adj ? (pressed.right ? 1 : pressed.left ? -1 : 0) : 0;
  if (dy || dx) { menuSel = grid ? moveSel(m.items, menuSel, dy ? 0 : dx, dy) : (menuSel + dy + n) % n; AU.sfx.tink(); if (m.items[menuSel].focus) m.items[menuSel].focus(); return; }
  const it = m.items[menuSel];
  if ((pressed.left || pressed.right) && it.adj) { it.adj(pressed.right ? 1 : -1); AU.sfx.tink(); }
  if (mouse.moved && !touch.on) { mouse.moved = false; const i = menuHit(m, mouse.x, mouse.y); if (i >= 0) menuSel = i; }
  if (click) {
    if (isSub() && click.x < 70 && click.y < 36) { AU.sfx.tink(); closeHelp(); return; } // bouton retour, au même endroit partout
    const i = menuHit(m, click.x, click.y); if (i < 0) return;
    const item = m.items[i], again = menuSel === i; menuSel = i;
    if (item.two && !again) { AU.sfx.tink(); return; } // atelier : un premier appui montre la description, le second achète
    AU.sfx.pickup();
    const q = item.r, off = q ? click.x - q[0] - q[2] / 2 : click.x - W / 2; // appui sur un côté : flèche ; au milieu : valeur suivante
    if (item.adj && Math.abs(off) > (q ? q[2] * 0.2 : 55)) item.adj(off > 0 ? 1 : -1); else item.act();
    return;
  }
  if (pressed.jump || pressed.enter || pressed.fire) { AU.sfx.pickup(); it.act(); }
}
function drawBack() {
  out.fillStyle = '#1b1f38'; out.fillRect(OX + 8 * S, OY + 8 * S, 54 * S, 20 * S); out.strokeStyle = '#4ff0ff'; out.lineWidth = 1.6 * S; out.lineJoin = 'round';
  out.beginPath(); out.moveTo(OX + 19 * S, OY + 13.5 * S); out.lineTo(OX + 14.5 * S, OY + 18 * S); out.lineTo(OX + 19 * S, OY + 22.5 * S); out.stroke(); txt('RETOUR', 24, 18, 6.5, '#ffffff'); if (!touch.on) txt('Échap', 35, 33, 4.5, '#7a86a6', 'center');
}
function drawMenu() {
  const m = menuDef(); if (!m) return; thumbT--;
  m.items.forEach((it, i) => {
    if (it.r) { drawTile(it, i === menuSel); return; }
    const y = m.y + i * (m.gap || 14), sel = i === menuSel, h = m.gap > 16 ? m.gap - 3 : 12;
    if (h > 12) { out.fillStyle = 'rgba(120,150,220,0.1)'; out.fillRect(OX + (W / 2 - 105) * S, OY + (y - h / 2) * S, 210 * S, h * S); } // lignes hautes : la zone à toucher se voit
    if (sel) {
      out.fillStyle = 'rgba(79,240,255,0.14)'; out.fillRect(OX + (W / 2 - 105) * S, OY + (y - h / 2) * S, 210 * S, h * S);
      out.fillStyle = '#4ff0ff'; out.fillRect(OX + (W / 2 - 105) * S, OY + (y - h / 2) * S, 2 * S, h * S);
    }
    if (it.d) txt(it.d, W / 2, y + 6.5, 5.5, sel ? '#d9e3f0' : '#9fb0d0', 'center');
    txt(it.label, W / 2, it.d ? y - 4.5 : y, 7, it.gold ? '#ffd36b' : sel ? '#ffffff' : '#9fb0d0', 'center', sel ? '#4ff0ff' : null);
    if (it.adj) { txt('◀', W / 2 - 96, y, 7, sel ? '#ffd36b' : '#5a6a8a', 'center'); txt('▶', W / 2 + 96, y, 7, sel ? '#ffd36b' : '#5a6a8a', 'center'); }
  });
}

function makePlayer(x, y) {
  return { x, y, w: 12, h: 22, vx: 0, vy: 0, onGround: false, face: 1, hp: 100, maxhp: 100, lives: 3, inv: 2, coyote: 0, jbuf: 0, drop: 0,
    rolled: false, rollE: 100, crouch: false, weapon: 'spread', wl: { spread: 1, laser: 0, bounce: 0, homing: 0 }, fireCd: 0, novas: 2,
    arc: false, arcAng: 0, arcLen: 0, anim: 0, dead: false, deadT: 0, aimX: 1, aimY: 0, mineSpin: 0, landT: 0 };
}

function makeEnt(type, tx, ty, s) {
  const base = (w, h, o) => Object.assign({ type, w, h, x: tx * T + (T - w) / 2, y: (ty + 1) * T - h, vx: 0, vy: 0, hitT: 0, t: Math.random() * 10, alive: true }, o);
  switch (type) {
    case 'crawler': return base(14, 12, { hp: 4, dir: -1, score: 100, dmg: 15 });
    case 'drone': return base(14, 12, { hp: 3, score: 150, dmg: 12, hx: tx * T, hy: ty * T, shootT: R(1, 3) });
    case 'turret': return base(14, 12, { hp: 8, score: 250, dmg: 10, shootT: R(0.5, 2), ang: Math.PI });
    case 'hopper': return base(16, 14, { hp: 6, score: 200, dmg: 18, jt: R(0.5, 1.5), onGround: false });
    case 'pod': return base(16, 16, { hp: 3, score: 100, content: s.content, by: (ty + 1) * T - 16, dmg: 0 });
    case 'shard': return base(8, 8, { hp: 1, by: (ty + 1) * T - 12, dmg: 0 });
    case 'icicle': return base(8, 14, { hp: 1, score: 60, dmg: 15, y: ty * T, st: 'hang', sh: 0 });
    case 'bomber': return base(18, 13, { hp: 4, score: 200, dmg: 12, hx: tx * T, hy: (ty + 1) * T - 13, dir: 1, dropT: R(0.6, 1.6) });
    case 'shield': return base(14, 20, { hp: 6, score: 300, dmg: 16, dir: -1, sh: 14, turnT: 0 });
    case 'sniper': return base(14, 18, { hp: 5, score: 350, dmg: 10, st: 'idle', st0: 0, ang: Math.PI });
    case 'kami': return base(12, 12, { hp: 2, score: 200, dmg: 0, st: 'idle', st0: 0, hy: ty * T });
    case 'jelly': return base(18, 18, { hp: 5, score: 250, dmg: 12, hy: (ty + 1) * T - 18, st0: R(0, 2), shock: 0 });
    case 'wing': return base(16, 12, { hp: 1, score: 120, dmg: 14, hy: ty * T, st0: 0, shootT: 0.9, am: s.am, ph: s.ph, gun: s.gun });
    case 'smine': return base(14, 14, { hp: 2, score: 150, dmg: 16, hy: ty * T, fuse: 0 });
    case 'gunship': return base(34, 22, { hp: 11, score: 600, dmg: 18, st0: 0, shootT: 1 });
    case 'warden': return base(44, 44, { hp: 170, score: 6000, dmg: 20, st0: 0, shootT: 1.6, n: 0, rot: 0, spin: 0 });
    case 'cruiser': return base(84, 40, { hp: 130, score: 3000, dmg: 20, st0: 0, shootT: 1, n: 0 });
    case 'mini': return makeMini(base, s.kind, tx, ty);
  }
  return null;
}

// ---------------------------------------------------------------- physique
function moveBody(b, dt, oneway = true) {
  const ghost = b === P && (P.dashT > 0 || [b.y + 1, b.y + b.h - 1].some(y => [b.x, b.x + b.w - 0.01].some(x => tget(Math.floor(x / T), Math.floor(y / T)) === GATE)));
  const isSolid = t => t === ROCK || t === BREAK || t === METAL || t === ICE || (t === GATE && !ghost);
  const res = { hx: false, hy: false, ceil: false };
  b.x += b.vx * dt;
  const y0 = Math.floor(b.y / T), y1 = Math.floor((b.y + b.h - 0.01) / T);
  if (b.vx > 0) {
    const tx = Math.floor((b.x + b.w - 0.01) / T);
    for (let ty = y0; ty <= y1; ty++) if (isSolid(tget(tx, ty))) { b.x = tx * T - b.w; res.hx = true; break; }
  } else if (b.vx < 0) {
    const tx = Math.floor(b.x / T);
    for (let ty = y0; ty <= y1; ty++) if (isSolid(tget(tx, ty))) { b.x = (tx + 1) * T; res.hx = true; break; }
  }
  const prevBottom = b.y + b.h;
  b.y += b.vy * dt;
  b.onGround = false;
  const x0 = Math.floor(b.x / T), x1 = Math.floor((b.x + b.w - 0.01) / T);
  if (b.vy > 0) {
    const ty = Math.floor((b.y + b.h - 0.01) / T);
    for (let tx = x0; tx <= x1; tx++) {
      const t = tget(tx, ty);
      if (isSolid(t) || (oneway && t === ONEWAY && prevBottom <= ty * T + 0.5 && !(b.drop > 0))) { b.y = ty * T - b.h; b.vy = 0; b.onGround = true; res.hy = true; break; }
    }
  } else if (b.vy < 0) {
    const ty = Math.floor(b.y / T);
    for (let tx = x0; tx <= x1; tx++) if (isSolid(tget(tx, ty))) { b.y = (ty + 1) * T; b.vy = 0; res.hy = true; res.ceil = true; break; }
  }
  return res;
}
function rectFree(x, y, w, h) {
  for (let ty = Math.floor(y / T); ty <= Math.floor((y + h - 0.01) / T); ty++)
    for (let tx = Math.floor(x / T); tx <= Math.floor((x + w - 0.01) / T); tx++) if (isSolid(tget(tx, ty))) return false;
  return true;
}
function solidPt(x, y) { return isSolid(tget(Math.floor(x / T), Math.floor(y / T))); }
function damageTile(tx, ty, d, quiet = false) {
  if (tget(tx, ty) !== BREAK) return false;
  const k = ty * LW + tx; const hp = (breakHP.get(k) ?? 6) - d; breakHP.set(k, hp);
  if (hp <= 0) {
    tset(tx, ty, EMPTY); redrawAround(tx, ty);
    for (let i = 0; i < 10; i++) part(tx * T + 8, ty * T + 8, R(-120, 120), R(-200, 40), R(0.4, 0.8), '#7a4a5a', 2, false, 600);
    if (!quiet) { AU.sfx.boom(false); addShake(3); }
    damageTile(tx, ty - 1, 99, true); // ce qui reposait dessus s'effondre aussi
  }
  return true;
}

// ---------------------------------------------------------------- effets
function part(x, y, vx, vy, life, col, size = 2, glowy = false, grav = 0) { if (parts.length < 900) parts.push({ x, y, vx, vy, life, max: life, col, size, glowy, grav }); }
function explode(x, y, n = 18, big = false) {
  for (let i = 0; i < n; i++) { const a = R(0, 6.28), s = R(30, big ? 260 : 160); part(x, y, Math.cos(a) * s, Math.sin(a) * s, R(0.25, 0.7), ['#fff2b0', '#ffb43d', '#ff6a3d', '#ff3d6a'][i % 4], R(2, 4), true, 0); }
  for (let i = 0; i < n / 2; i++) part(x, y, R(-100, 100), R(-220, -40), R(0.5, 1.1), '#3a2a4a', 2, false, 700);
  parts.push({ x, y, vx: 0, vy: 0, life: 0.25, max: 0.25, col: '#ffffff', size: big ? 40 : 18, glowy: true, ring: true, grav: 0 });
  AU.sfx.boom(big); addShake(big ? 8 : 3);
}
function spark(x, y, col = '#fff2b0', n = 5) { for (let i = 0; i < n; i++) { const a = R(0, 6.28), s = R(40, 140); part(x, y, Math.cos(a) * s, Math.sin(a) * s, R(0.1, 0.25), col, 1.5, true); } }
function popup(x, y, txt, col = '#fff') { pops.push({ x, y, txt, col, t: 1 }); }
function addShake(v) { shake = Math.min(14, shake + v); }
function showBanner(text, t = 2.5, sub = '') { banner = { text, sub, t, max: t }; }

// ---------------------------------------------------------------- joueur
function setHeight(p, h) {
  if (h === p.h) return true;
  const ny = p.y + p.h - h;
  if (h > p.h && !rectFree(p.x, ny, p.w, h)) return false;
  p.y = ny; p.h = h; return true;
}
function hurtPlayer(dmg, fromX) {
  const p = P; if (p.inv > 0 || p.dead || state !== 'play') return;
  if (p.rolled) dmg = Math.ceil(dmg * 0.5);
  dmg = Math.max(1, Math.round(dmg * dif().dmg * (1 + 0.12 * ng()) * glass() * (save.assist && !mode ? Math.max(0.6, 1 - 0.1 * fails) : 1)));
  p.hp -= dmg; p.inv = 1.2; hits++; AU.sfx.hurt(); vibrate(60); addShake(5); hitstop = 0.06; flash = 0.15;
  if (ship()) { p.vx *= 0.3; p.vy *= 0.3; } else { p.vx = (p.x + p.w / 2 < fromX ? -1 : 1) * 170; p.vy = -280; }
  for (let i = 0; i < 8; i++) part(p.x + 6, p.y + 10, R(-120, 120), R(-160, 20), 0.4, '#ff3d6a', 2, true);
  if (p.hp <= 0) killPlayer();
}
function killPlayer() {
  const p = P; p.dead = true; p.deadT = 2.2; p.hp = 0; AU.arc(false); vibrate(300);
  explode(p.x + 6, p.y + 10, 40, true);
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28; part(p.x + 6, p.y + 10, Math.cos(a) * 180, Math.sin(a) * 180, 1, '#4ff0ff', 3, true); }
}
function respawn() {
  const p = P;
  if (mode !== 'speed') p.lives--; fails++; deaths++;
  if (runLive && save.run && save.run.sec === sector && !!save.run.st === !!stage) { save.run.deaths = deaths; writeSave(); } // quitter ne fait pas oublier une mort
  if (p.lives < 0 && mode) { modeEnd(false); return; }
  if (p.lives < 0) { submitScore(`adv${save.diff}`, score); state = 'over'; stateT = 0; Music.play(null); return; }
  Object.assign(p, { x: checkpoint.x, y: checkpoint.y, vx: 0, vy: 0, hp: p.maxhp, dead: false, inv: 2.5, rolled: false, w: 12, h: 22, rollE: 100, arc: false });
  ebul.length = 0;
  if (bossLocked) { // la porte de l'arène est fermée : on réapparaît à l'intérieur, du côté opposé au boss
    p.x = (boss && boss.x + 30 < (ARENA + 12.5) * T ? ARENA + 22 : ARENA + 2) * T; p.y = 38 * T - 22; p.face = p.x > (ARENA + 12) * T ? -1 : 1; if (ship()) ents = ents.filter(e => !e.summon);
    ents = ents.filter(e => e.type !== 'wave');
  }
  if (ship()) { p.w = p.h = 12; p.y = 32 * T; if (bossLocked) p.x = (ARENA + 3) * T; scroll = 0; }
  for (const e of ents) if (e.type === 'warden' && e.st0 > 0) { Object.assign(e, { x: SPAWNS[e.id].tx * T, st0: 0, spin: 0, shootT: 1.6, hp: Math.min(e.max, e.hp + e.max * 0.15) }); ents = ents.filter(q => !q.summon); Music.play(LV.song); } // le veilleur regagne son poste
  roomReset();
  if (boss && boss.alive && !(save.assist && !mode && fails > 2)) { boss.hp = Math.min(boss.max, boss.hp + boss.max * 0.15); }
  if (save.assist && !mode && fails >= 2) { p.novas = Math.max(p.novas, 1); popup(p.x + 6, p.y - 8, 'AIDE : DÉGÂTS RÉDUITS', '#7dff8a'); }
  if (!bossLocked) snapCam();
}
// juste au-dessus du sol : l'appui est gardé pour rebondir au lieu de dépenser le double saut
function nearGround(p) {
  const y = Math.floor((p.y + p.h + 10) / T);
  for (let x = Math.floor(p.x / T); x <= Math.floor((p.x + p.w - 0.01) / T); x++) { const t = tget(x, y); if (isSolid(t) || t === ONEWAY) return true; }
  return false;
}
// visée assistée : la direction choisie glisse vers la cible visible la plus proche de l'axe
let aimT = null; // cible suivie
const CONE = [0.16, 0.42, 0.9];
function assistAim(p) {
  aimT = null; inp.turn = inp.autoF = false; if ((!save.aim && !save.auto) || p.rolled || (inp.free && !save.auto)) return;
  const cx = p.x + p.w / 2, cy = p.y + (p.crouch ? 6 : 9), a0 = Math.atan2(inp.aimY, inp.aimX);
  const idle = save.aim === 2 && !ship() && !inp.free && !inp.x && !inp.up && !inp.down, cone = idle ? Math.PI : inp.free ? 0.2 : CONE[save.aim];
  let bs = Infinity, bx = 0, by = 0;
  const look = (x, y, w, h, key, extra) => {
    const tx = x + w / 2, ty = y + h / 2, d = Math.hypot(tx - cx, ty - cy);
    if (d > 230 || d < 4 || tx < cam.x - 8 || tx > cam.x + W + 8 || ty < cam.y - 8 || ty > cam.y + H + 8) return;
    let da = Math.abs(Math.atan2(ty - cy, tx - cx) - a0); if (da > Math.PI) da = 2 * Math.PI - da;
    if (da > cone + Math.atan2(Math.min(w, h) / 2, d)) return;
    const s = da * (idle ? 0.15 : 1) + d / 500 + extra - (key === p.aimKey ? 0.12 : 0); if (s >= bs) return; // la cible déjà suivie est préférée
    for (let q = 12; q < d - Math.max(w, h) / 2; q += 8) if (solidPt(cx + (tx - cx) * q / d, cy + (ty - cy) * q / d)) return;
    bs = s; bx = tx; by = ty; aimT = { x: tx, y: ty, r: Math.max(w, h) / 2 + 4, key };
  };
  for (const e of ents) if (e.alive && !e.under && ((isEnemy(e) && e.type !== 'wave' && !(e.type === 'mini' && (e.st === 'wait' || e.st === 'in'))) || e.type === 'pod')) look(e.x, e.y, e.w, e.h, e, e.type === 'pod' ? 0.25 : 0);
  if (boss && boss.state !== 'intro' && boss.state !== 'dying') for (const q of bossTargets()) look(q.box.x, q.box.y, q.box.w, q.box.h, q.key, 0);
  p.aimKey = aimT && aimT.key; if (p.aimKey !== p.autoKey) { p.autoKey = p.aimKey; p.autoAt = time + 0.25; } if (!aimT) return;
  // tir automatique : portée plus courte, temps de réaction et dégâts réduits ; appuyer sur TIR rend toute la puissance
  if (save.auto && !inp.arc && !inp.fire && time >= p.autoAt && Math.hypot(bx - cx, by - cy) < 180) inp.fire = inp.autoF = true;
  if (save.aim && !inp.free) { const l = Math.hypot(bx - cx, by - cy); inp.aimX = (bx - cx) / l; inp.aimY = (by - cy) / l; inp.turn = idle; }
  else aimT = null;
}
function aimAngleFor(p) { return Math.atan2(inp.aimY, inp.aimX); }

// ---------------------------------------------------------------- eau : bassins où l'on nage, et arène qui s'inonde
const POOLS = []; // { x0, x1, y0, y1 } en tuiles ; la surface est 4 px sous le haut de y0
let flood = null, swamHint = false; // hauteur de l'eau dans l'arène (px), ou null
const poolTop = q => q.y0 * T + 4;
function waterTop(x, y) { // hauteur de la surface si le point est dans l'eau, sinon null
  if (flood !== null && x >= ARENA * T && y >= flood) return flood;
  for (const q of POOLS) if (x >= q.x0 * T && x < q.x1 * T && y >= poolTop(q) && y < q.y1 * T) return poolTop(q);
  return null;
}
const bubble = (x, y, n = 1) => { for (let i = 0; i < n; i++) part(x + R(-4, 4), y + R(-4, 4), R(-10, 10), R(-70, -30), R(0.4, 0.9), i % 2 ? '#d9f8ff' : '#8fe8ff', R(1, 2.4)); };
const liftAt = p => { const x = p.x + p.w / 2, y = p.y + p.h; return LIFTS.find(q => x > q.x0 * T && x < q.x1 * T && y > q.y0 * T + 2 && y <= q.y1 * T + 2) || null; };
function drawLifts(cx, cy) { // filets d'air qui montent, et flèches au pied du courant
  for (const q of LIFTS) {
    const x0 = q.x0 * T - cx, w = (q.x1 - q.x0) * T, y0 = (q.y0 + 1) * T - cy, y1 = q.y1 * T - cy; if (x0 > VR || x0 + w < VL || y0 > VB || y1 < VT) continue; const h = y1 - y0;
    g.fillStyle = '#bff4ff'; for (let i = 0; i < h / 13; i++) { const v = 90 + hash(i, q.x0) * 110, l = 7 + hash(i, 3) * 14, y = y1 - (clock * v + hash(i, 7) * h) % h; if (y < VT - 20 || y > VB) continue; g.globalAlpha = 0.5 * Math.min(1, (y - y0) / 40, (y1 - y) / 12 + 0.2); if (g.globalAlpha > 0) g.fillRect(x0 + 4 + hash(i, 5) * (w - 8) | 0, y | 0, 1, l); }
    for (let k = 0; k < 3; k++) { const y = y1 - 14 - k * 11 - (clock * 14) % 11; g.globalAlpha = 0.75 - k * 0.2; g.fillStyle = '#6ff0e0'; for (let i = -6; i <= 6; i++) g.fillRect(x0 + w / 2 + i | 0, y + Math.abs(i) | 0, 1, 3); }
    g.globalAlpha = 1; for (let y = Math.max(y0 + 20, VT); y < Math.min(y1, VB + 60); y += 70) glowAt(q.x0 * T + w / 2, y + cy, 46, 'rgba(111,240,224,1)', 0.3);
  }
}
function swim(p, dt) { // renvoie vrai si le héros nage : SAUT maintenu fait monter, un appui à la surface fait bondir
  const top = waterTop(p.x + 6, p.y + p.h * 0.5), wet = top !== null;
  if (wet !== !!p.wet) { p.wet = wet; for (let i = 0; i < 14; i++) part(p.x + 6 + R(-8, 8), wet ? top : p.y + p.h, R(-70, 70), R(-150, -40), 0.45, i % 2 ? '#8fe8ff' : '#ffffff', 2, false, 420); if (wet) { p.vy *= 0.35; AU.sfx.tink(); } }
  if (!wet) return false;
  if (!swamHint) { swamHint = true; showBanner('EAU PROFONDE', 3, touch.on && !padOn ? 'Gardez SAUT appuyé pour nager vers le haut' : 'Maintenez Saut pour nager vers le haut'); }
  if (p.vy > 0) p.jumping = false;
  p.airJ = up('jump'); p.airDash = 0; if (Math.random() < 0.05) bubble(p.x + 6 + p.face * 4, p.y + 4);
  if (p.dashT > 0) return true;
  const near = p.y < top + 3; // tête à la surface
  if (pressed.jump && !(inp.down && p.onGround)) { p.jbuf = 0; p.coyote = 0; p.vy = near ? -430 : -190; p.jumping = p.leap = near; bubble(p.x + 6, p.y + p.h, 5); if (near) AU.sfx.jump(); }
  else if (!p.jumping) { const goal = inp.jump ? (near ? -20 : -125) : inp.down ? 170 : 70; p.vy = approach(p.vy, goal, 620 * dt); }
  return true;
}
function drawPools(cx, cy) { // voile d'eau, surface ondulante, rais de lumière
  const list = POOLS.map(q => [q.x0 * T, q.x1 * T, poolTop(q), q.y1 * T]); if (flood !== null && flood < 38 * T) list.push([ARENA * T, (ARENA + 25) * T, flood, 38 * T]);
  for (const [a, b, t, z] of list) {
    const x0 = Math.max(VL, a - cx), x1 = Math.min(VR, b - cx), y0 = t - cy, y1 = Math.min(VB, z - cy); if (x1 <= x0 || y1 <= VT || y0 >= VB) continue; const top = Math.max(VT, y0);
    const gr = g.createLinearGradient(0, y0, 0, z - cy); gr.addColorStop(0, 'rgba(60,190,210,0.30)'); gr.addColorStop(0.5, 'rgba(20,110,165,0.42)'); gr.addColorStop(1, 'rgba(8,40,100,0.6)'); g.fillStyle = gr; g.fillRect(x0, top, x1 - x0, y1 - top);
    g.save(); g.beginPath(); g.rect(x0, top, x1 - x0, y1 - top); g.clip(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(120,230,240,0.07)';
    for (let i = 0; i < (b - a) / 34; i++) { const x = a + 10 + i * 34 + Math.sin(clock * 0.5 + i * 1.7) * 9 - cx, w = 7 + hash(i, 4) * 12; g.beginPath(); g.moveTo(x, y0); g.lineTo(x + w, y0); g.lineTo(x + w * 1.6 - 34, z - cy); g.lineTo(x - 40, z - cy); g.fill(); }
    g.restore();
    if (y0 > VT - 4) for (let x = Math.floor(x0); x < x1; x += 2) { const v = Math.sin(clock * 2.2 + (x + cx) * 0.09) * 1.4 + Math.sin(clock * 3.4 + (x + cx) * 0.21) * 0.7 | 0; g.fillStyle = '#e8ffff'; g.fillRect(x, y0 + v, 2, 1); g.fillStyle = 'rgba(120,230,240,0.55)'; g.fillRect(x, y0 + v + 1, 2, 2); }
    if (state === 'play' && Math.random() < 0.06) part(R(x0, x1) + cx, z - 3, 0, R(-60, -35), Math.min(2, (z - t) / 60), '#bff4ff', R(1, 2.2));
  }
}
// ---------------------------------------------------------------- vaisseau : niveau à défilement automatique
const ship = () => !!LV.ship, shipY = 38 * T + 26 - H;
let scroll = 0; // vitesse de défilement, en px/s ; nulle face au croiseur et au boss
const holding = () => ents.some(e => (e.type === 'cruiser' || e.type === 'warden') && e.alive && e.st0 > 0);
function updateShip(p, dt) {
  p.rolled = p.crouch = p.onGround = p.jumping = false; p.w = p.h = 12; p.face = 1; p.t = (p.t || 0) + dt; p.anim = 0;
  p.rollE = Math.min(100, p.rollE + 22 * dt); p.dashT -= dt; scroll = approach(scroll, bossLocked || holding() ? 0 : 62, 90 * dt);
  const ax = inp.x, ay = (inp.down ? 1 : 0) - (inp.up ? 1 : 0), l = Math.hypot(ax, ay) || 1;
  if ((pressed.jump || pressed.dash || pressed.roll) && p.dashT <= 0 && p.rollE >= 40) { // vrille : esquive brève et invincible
    p.rollE -= 40; p.dashT = 0.36; p.inv = Math.max(p.inv, 0.45); p.dirX = ax / l; p.dirY = ay / l; AU.sfx.roll();
  }
  const d = p.dashT > 0;
  p.vx = approach(p.vx, d ? p.dirX * 330 : ax / l * 170, (d ? 6000 : 1500) * dt); p.vy = approach(p.vy, d ? p.dirY * 330 : ay / l * 170, (d ? 6000 : 1500) * dt); p.bank = approach(p.bank || 0, p.vy / 170, 6 * dt);
  const vx = p.vx; p.vx = vx + scroll; const res = moveBody(p, dt, false); p.vx = res.hx ? 0 : vx; p.onGround = false;
  const y1 = cam.y + H - 34, y0 = cam.y + 8; if (p.y < y0) { p.y = y0; p.vy = 0; } if (p.y > y1) { p.y = y1; p.vy = 0; } const [bl, br] = bossLocked ? [0, W] : [VL, VR]; p.x = Math.min(p.x, cam.x + br - 30);
  const back = cam.x + bl + 14; if (p.x < back) { // poussé par le bord de l'écran ; coincé contre la roche, on est touché puis dégagé
    p.x = back;
    if (!rectFree(p.x, p.y, 12, 12)) for (let k = 2; k < 200; k += 2) { const s = [-k, k].find(q => p.y + q > y0 && p.y + q < y1 && rectFree(p.x, p.y + q, 12, 12)); if (s !== undefined) { hurtPlayer(20, p.x); p.y += s; p.vx = p.vy = 0; break; } }
  }
  for (let i = 0; i < 2; i++) part(p.x - 20 + R(-2, 2), p.y + 6 + R(-2, 2), -R(60, 150) + scroll, R(-12, 12), R(0.12, 0.3), ['#ffffff', '#ffd36b', '#ff8a3d', '#4ff0ff'][Math.random() * 4 | 0], R(1.5, 3), true);
  if (d) part(p.x + 6, p.y + 6 + R(-9, 9), -80, 0, 0.3, '#4ff0ff', 2.5, true);
}
const SHIPS = {};
function shipArt() {
  return SHIPS[save.skin] ||= sculpt(290, 140, ({ cap, ell, plate, line }) => {
    plate([[52, 60], [34, 14], [58, 14], [108, 56]], 'shade', { bev: 5 }); plate([[36, 14], [57, 14], [64, 24], [40, 24]], 'hot', { bev: 3, edge: 1 });
    cap(24, 70, 12, 40, 70, 15, 'suit'); cap(38, 70, 17, 74, 70, 21, 'shade'); line([[48, 54], [48, 86]]); line([[58, 52], [58, 88]]);
    cap(76, 70, 25, 170, 72, 21, 'armor'); cap(166, 72, 20, 258, 78, 5, 'armor'); cap(238, 77, 8, 262, 78.5, 4, 'hot', { edge: 1 });
    plate([[92, 88], [206, 84], [180, 100], [106, 104]], 'suit', { bev: 5 }); plate([[88, 47], [103, 46], [112, 94], [97, 96]], 'hot', { bev: 4, edge: 1 });
    ell(166, 57, 36, 14, 0.09, 'suit'); ell(168, 56, 31, 10.5, 0.09, 'visor', { edge: 0, lift: 0.1 }); line([[152, 47], [148, 65]]); line([[150, 51], [172, 51]], [240, 255, 255]);
    cap(120, 98, 6, 214, 98, 5, 'suit'); cap(210, 98, 6.5, 220, 98, 6, 'hot', { edge: 1 }); line([[126, 76], [206, 76]]); line([[206, 76], [220, 84]]);
    plate([[72, 74], [158, 78], [118, 112], [40, 118]], 'armor', { bev: 8 }); plate([[42, 108], [58, 104], [62, 116], [41, 118]], 'hot', { bev: 3, edge: 1 }); line([[84, 80], [70, 112]]); line([[100, 92], [134, 92]]);
  });
}
function drawShip(p) { // dans hCvs, comme le héros
  const u = 0.2, roll = p.dashT > 0 ? Math.cos(p.dashT / 0.36 * 6.283) : 1, sy = (Math.abs(roll) < 0.15 ? 0.15 : roll) * (1 - Math.abs(p.bank || 0) * 0.14);
  hc.setTransform(S, 0, 0, S, HX * S, (HY - 6) * S); hc.rotate((p.bank || 0) * 0.13);
  const l = 9 + Math.sin(clock * 50) * 2 + Math.max(0, p.vx) * 0.04; for (const [k, c] of [[1, '#ff8a3d'], [0.7, '#ffd36b'], [0.4, '#ffffff']]) { hc.fillStyle = c; hc.beginPath(); hc.moveTo(-23, -3.2 * k); hc.lineTo(-23 - l * k, 0); hc.lineTo(-23, 3.2 * k); hc.fill(); }
  hc.scale(1, sy); hc.drawImage(shipArt(), -140 * u, -72 * u, 290 * u, 140 * u);
  glowAt(p.x - 20, p.y + 6, 44, 'rgba(255,150,70,1)', 0.8); glowAt(p.x + 14, p.y + 3, 24, '#4ff0ff', 0.35);
}
function updateFoe(e, dt, px, py, ex, ey, dist) { // ennemis de l'espace
  const fire = (a, sp, o) => ebul.push({ x: ex - 8, y: ey, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3, dmg: 11, life: 4, ...o }), to = Math.atan2(py - ey, px - ex);
  if (e.type === 'wing') { e.st0 += dt; e.x -= 62 * dt; e.y = e.hy + Math.sin(e.st0 * 2.2 + (e.ph || 0)) * (e.am ?? 24); if (e.gun && e.x < cam.x + W && (e.shootT -= dt) <= 0) { e.shootT = 2.2; if (dist > 60) { fire(to, 125); AU.sfx.shot(); } } }
  else if (e.type === 'smine') { e.y = e.hy + Math.sin(e.t * 1.6) * 5; if (e.fuse > 0) { if ((e.fuse -= dt) <= 0) { e.alive = false; explode(ex, ey, 20); for (let i = 0; i < 8; i++) { const a = i * 0.785; ebul.push({ x: ex, y: ey, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, r: 3, dmg: 11, life: 1.6, col: '#ff8a5a' }); } } } else if (dist < 74 && !P.dead) { e.fuse = 0.7; AU.sfx.warn(); } }
  else if (e.type === 'warden') updateWarden(e, dt, px, py, ex, ey, fire, to);
  else if (e.x < cam.x + W - 20 || e.st0 > 0) { // canonnière et croiseur : ils accompagnent l'écran
    const big = e.type === 'cruiser', out = !big && e.st0 > 9; e.st0 += dt; const gx = out ? cam.x + W + 200 : cam.x + W - (big ? 104 : 66) + Math.sin(e.st0 * 0.8) * 14; e.x += clamp((gx - e.x) * 2, -150, 260) * dt; if (e.x < gx) e.x = Math.max(e.x, cam.x + W * 0.5);
    const gy = big ? 31.5 * T + Math.sin(e.st0 * 0.9) * 46 : py - 10; e.vy = approach(e.vy, clamp((gy - e.y) * 1.4, big ? -60 : -42, big ? 60 : 42), 160 * dt); if (rectFree(e.x, e.y + e.vy * dt, e.w, e.h) || !rectFree(e.x, e.y, e.w, e.h)) e.y += e.vy * dt;
    if (out && e.x > cam.x + VR + 20) { e.alive = false; return; }
    if (!out && !P.dead && e.st0 > 1.2 && (e.shootT -= dt) <= 0) {
      if (!big) { e.shootT = 1.7; for (const q of [-0.22, 0, 0.22]) fire(to + q, 130); }
      else { const k = e.n++ % 4; e.shootT = k === 3 ? 1.9 : 1; if (k < 2) for (let q = -2; q < 3; q++) fire(to + q * 0.2, 120, { x: e.x }); else if (k === 2) ringShot(ex, ey, 14, 95, e.n * 0.3, '#ffb43d'); else for (let i = 0; i < 4; i++) { const m = makeEnt('wing', 0, 0, { am: 40, ph: -i * 0.6 }); m.x = e.x + 40 + i * 26; m.hy = m.y = e.y + 16; m.hp = 3; ents.push(m); } }
      AU.sfx.shot();
    }
  }
}
// Veilleur des anneaux : trois boucliers tournent autour de son œil, on tire entre eux ; à mi-vie ils volent en éclats
const WARDEN = { name: 'VEILLEUR DES ANNEAUX', sub: 'Tirez entre ses boucliers', col: '#ffd36b' };
const wardenHot = e => !!e.max && e.hp < e.max * 0.45;
function updateWarden(e, dt, px, py, ex, ey, fire, to) {
  if (!(e.st0 > 0)) { if (e.x > cam.x + W + 10) return; hits0 = hits; Music.play(LV.bossSong); showBanner(WARDEN.name, 2.2, WARDEN.sub); AU.sfx.warn(); }
  const hot = wardenHot(e); e.st0 += dt; e.rot += dt * (hot ? 2.4 : 0.95);
  if (hot && !e.hot) { e.hot = true; e.shootT = 1.4; e.spin = 0; addShake(6); flash = 0.25; AU.sfx.slam(); showBanner('SES BOUCLIERS ONT CÉDÉ !', 1.8); for (let i = 0; i < 3; i++) { const a = e.rot + i * 2.094; explode(ex + Math.cos(a) * 32, ey + Math.sin(a) * 32, 18, true); } }
  const gx = cam.x + W - 88 + Math.sin(e.st0 * 0.7) * 16, gy = 32 * T - 22 + Math.sin(e.st0 * (hot ? 1.15 : 0.8)) * 54;
  e.x += clamp((gx - e.x) * 2, -170, 260) * dt; e.y += clamp((gy - e.y) * 2, -80, 80) * dt;
  if (P.dead || e.st0 < 1.2) return;
  if (e.spin > 0) { e.spin -= dt; if ((e.k = (e.k || 0) - dt) <= 0) { e.k = hot ? 0.11 : 0.15; e.sa = (e.sa || 0) + 0.46; for (let i = 0; i < 2; i++) ebul.push({ x: ex, y: ey, vx: Math.cos(e.sa + i * 3.1416) * 92, vy: Math.sin(e.sa + i * 3.1416) * 92, r: 3, dmg: 11, life: 5, col: '#ffd36b' }); AU.sfx.shot(); } return; }
  if ((e.shootT -= dt) > 0) return;
  const k = e.n++ % 4; e.shootT = hot ? 1.15 : 1.5;
  if (k === 0) { for (let i = -2; i < 3; i++) fire(to + i * 0.19, 128); AU.sfx.shot(); }
  else if (k === 1) e.spin = hot ? 2.1 : 1.5;
  else if (k === 2) { const gap = Math.atan2(py - ey, px - ex) + (e.n % 8 < 4 ? 0.25 : -0.25); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.2832; if (Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap))) > 0.42) ebul.push({ x: ex, y: ey, vx: Math.cos(a) * 88, vy: Math.sin(a) * 88, r: 3, dmg: 11, life: 5, col: '#4ff0ff' }); } AU.sfx.laser(); } // anneau percé : l'ouverture est près du vaisseau
  else if (ents.filter(q => q.summon).length < 4) for (let i = 0; i < (hot ? 4 : 3); i++) { const m = makeEnt('wing', 0, 0, { am: 44, ph: -i * 0.6 }); m.x = cam.x + W + 30 + i * 26; m.hy = m.y = clamp(py, 28 * T, 36 * T); m.hp = 3; m.summon = true; ents.push(m); }
}
function drawWarden(e, X, Y, x, y, wh) {
  const A = drawWarden.art ||= {
    eye: mkSprite(52, 52, c => { for (const [r, col] of [[24, '#120b1c'], [22.5, '#5a6a8c'], [20, '#c8d8e8'], [17, '#7a8cac'], [14, '#141a30']]) { c.fillStyle = col; c.beginPath(); c.arc(26, 26, r, 0, 7); c.fill(); } for (let i = 0; i < 8; i++) { const a = i * 0.785; c.fillStyle = i % 2 ? '#ffd36b' : '#2a3450'; c.fillRect(26 + Math.cos(a) * 18 - 1.5, 26 + Math.sin(a) * 18 - 1.5, 3, 3); } c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.arc(20, 14, 4, 0, 7); c.fill(); }),
    sh: mkSprite(30, 52, c => { const arc = (r, w, col, k = 0) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(-14, 26, r, -0.6 + k, 0.6 - k); c.stroke(); }; arc(33, 12, '#120b1c', -0.03); arc(33, 9, '#8a6a2a'); arc(34.5, 5, '#e8c05a'); arc(37, 1.6, '#fff4c8', 0.04); arc(30, 1.6, '#4ff0ff', 0.12); }) };
  const hot = wardenHot(e), dx = e.x - x, dy = e.y - y, pul = 0.5 + Math.sin(clock * (hot ? 12 : 4)) * 0.5; putSpr(A.eye, X, Y, wh, 0, dx, dy);
  g.fillStyle = hot ? '#ff4f3a' : '#ffb43d'; const lx = X - dx + clamp((P.x - X) / 40, -4, 4), ly = Y - dy + clamp((P.y - Y) / 26, -4, 4); g.beginPath(); g.arc(lx, ly, 7 + pul * 1.5, 0, 7); g.fill(); g.fillStyle = '#fffbe0'; g.beginPath(); g.arc(lx - 1, ly - 1, 3, 0, 7); g.fill();
  if (!hot) for (let i = 0; i < 3; i++) { const a = e.rot + i * 2.094; putSpr(A.sh, X + Math.cos(a) * 29, Y + Math.sin(a) * 29, false, a, dx, dy); if (e.shT > 0) glowAt(X + Math.cos(a) * 34, Y + Math.sin(a) * 34, 26, '#fff4c8', 0.8); }
  glowAt(X, Y, hot ? 90 : 62, hot ? '#ff6a3a' : '#ffd36b', 0.7 + pul * 0.3); if (e.shT > 0) e.shT -= 1 / 60;
}
function drawFoe(e, x, y) {
  const wh = e.hitT > 0.03, Q = drawFoe.art ||= {
    wing: mkSprite(26, 20, c => { plate(c, [[12, 1], [22, 3], [24, 10], [14, 9]], '#8a5ad0'); plate(c, [[12, 19], [22, 17], [24, 10], [14, 11]], '#5a3aa0'); plate(c, [[2, 10], [12, 5], [23, 8], [23, 12], [12, 15]], '#d0b0ff'); c.fillStyle = '#ff5a7a'; c.fillRect(7, 8, 5, 4); c.fillStyle = '#ffe0e8'; c.fillRect(8, 9, 2, 2); }),
    gun: mkSprite(46, 34, c => { plate(c, [[18, 2], [40, 6], [42, 14], [20, 13]], '#a06a3a'); plate(c, [[18, 32], [40, 28], [42, 20], [20, 21]], '#70452a'); plate(c, [[6, 17], [16, 8], [40, 11], [43, 17], [40, 24], [16, 26]], '#ffb07a'); plate(c, [[1, 14], [12, 13], [12, 21], [1, 20]], '#8fa0c4'); c.fillStyle = '#2a0c14'; c.beginPath(); c.arc(22, 17, 6, 0, 7); c.fill(); c.fillStyle = '#ffb43d'; c.beginPath(); c.arc(22, 17, 4, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(20, 15, 2, 2); }),
    big: mkSprite(112, 66, c => { plate(c, [[44, 3], [92, 8], [106, 26], [50, 22]], '#7a5ac0'); plate(c, [[44, 63], [92, 58], [106, 40], [50, 44]], '#4a3a8a'); plate(c, [[8, 33], [34, 14], [96, 20], [108, 33], [96, 48], [34, 52]], '#b8a0f0'); plate(c, [[2, 24], [30, 22], [30, 29], [2, 28]], '#8fa0c4'); plate(c, [[2, 43], [30, 45], [30, 38], [2, 39]], '#8fa0c4'); for (let i = 0; i < 5; i++) { c.fillStyle = '#160c28'; c.fillRect(56 + i * 8, 29, 5, 8); c.fillStyle = i % 2 ? '#ffd36b' : '#ff6a9a'; c.fillRect(57 + i * 8, 30, 3, 6); } c.fillStyle = '#160c28'; c.beginPath(); c.arc(38, 33, 10, 0, 7); c.fill(); c.fillStyle = '#ff5a7a'; c.beginPath(); c.arc(38, 33, 7, 0, 7); c.fill(); c.fillStyle = '#ffe0e8'; c.beginPath(); c.arc(36, 31, 2.6, 0, 7); c.fill(); }),
    mine: mkSprite(24, 24, c => { c.strokeStyle = '#120b1c'; c.lineWidth = 5; for (let i = 0; i < 4; i++) { const a = i * 0.785; c.beginPath(); c.moveTo(12 - Math.cos(a) * 9, 12 - Math.sin(a) * 9); c.lineTo(12 + Math.cos(a) * 9, 12 + Math.sin(a) * 9); c.stroke(); } c.strokeStyle = '#a9b8e0'; c.lineWidth = 2.5; for (let i = 0; i < 4; i++) { const a = i * 0.785; c.beginPath(); c.moveTo(12 - Math.cos(a) * 9, 12 - Math.sin(a) * 9); c.lineTo(12 + Math.cos(a) * 9, 12 + Math.sin(a) * 9); c.stroke(); } const q = c.createRadialGradient(9, 8, 1, 12, 12, 8); q.addColorStop(0, '#dfe8ff'); q.addColorStop(0.5, '#617096'); q.addColorStop(1, '#1f2438'); c.fillStyle = q; c.beginPath(); c.arc(12, 12, 7, 0, 7); c.fill(); }),
  };
  const X = e.x + e.w / 2, Y = e.y + e.h / 2, put = (s, a = 0) => putSpr(s, X, Y, wh, a, e.x - x, e.y - y), jet = (dx, l) => { const L = l + Math.sin(clock * 45 + e.t) * 2; for (const [k, c] of [[1, '#c04aff'], [0.6, '#ffd0ff']]) { g.fillStyle = c; g.beginPath(); g.moveTo(X - e.x + x + dx, Y - e.y + y - 3 * k); g.lineTo(X - e.x + x + dx + L * k, Y - e.y + y); g.lineTo(X - e.x + x + dx, Y - e.y + y + 3 * k); g.fill(); } glowAt(X + dx, Y, l * 2.6, '#c04aff', 0.6); };
  if (e.type === 'warden') drawWarden(e, X, Y, x, y, wh);
  else if (e.type === 'wing') { jet(11, 7); put(Q.wing, Math.cos(e.st0 * 2.2 + (e.ph || 0)) * -0.25); glowAt(X - 3, Y, 16, '#ff5a7a', 0.6); }
  else if (e.type === 'smine') { const hot = e.fuse > 0 && Math.floor(clock * 16) % 2; put(Q.mine, e.t * 0.6); g.fillStyle = hot ? '#fff' : '#ff3d6a'; g.fillRect(x + 5, y + 5, 4, 4); glowAt(X, Y, hot ? 60 : 22, '#ff3d6a', hot ? 1 : 0.6); }
  else { const big = e.type === 'cruiser'; jet(big ? 52 : 20, big ? 20 : 12); put(big ? Q.big : Q.gun); glowAt(X - (big ? 18 : 1), Y, big ? 50 : 26, big ? '#ff5a7a' : '#ffb43d', 0.8); if (e.shootT < 0.35 && e.st0 > 1) glowAt(e.x, Y, 34, '#ffd36b', 0.9); if (big && e.max) { g.fillStyle = '#120b1c'; g.fillRect(x + 6, y - 14, 72, 5); g.fillStyle = '#ff6a9a'; g.fillRect(x + 7, y - 13, 70 * Math.max(0, e.hp) / e.max, 3); } }
}
function arcStep(p, dt) {
  // arc électrique
  const wasArc = p.arc;
  p.arc = inp.arc && !p.rolled;
  const ta = aimAngleFor(p);
  if (p.arc) {
    if (!wasArc) { p.arcAng = ta; p.arcLen = 0; }
    let d = ta - p.arcAng; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const sp = (inp.free ? 14 : 4.5) * dt;
    p.arcAng += clamp(d, -sp, sp);
    p.arcLen = Math.min(150 + 35 * up('arc'), p.arcLen + 900 * dt);
  }
  AU.arc(p.arc);
}
function shootStep(p) {
  // tir
  p.aimX = inp.aimX; p.aimY = inp.aimY;
  if (inp.fire && !p.arc && p.fireCd <= 0) {
    if (p.rolled) {
      if (pressed.fire || p.fireCd < -0.25) { if (mines.length < 3) { mines.push({ x: p.x + 6, y: p.y + 6, vx: 0, vy: -60, t: 1.1, w: 6, h: 6 }); AU.sfx.shot(); } p.fireCd = 0.35; }
    } else { const n0 = pbul.length; fireWeapon(p); if (ship()) for (let i = n0; i < pbul.length; i++) { pbul[i].life *= 1.5; pbul[i].vx += scroll; } }
  }
  if (pressed.swap) {
    const owned = WLIST.filter(w => p.wl[w] > 0);
    const i = owned.indexOf(p.weapon); p.weapon = owned[(i + 1) % owned.length];
    popup(p.x + 6, p.y - 6, WEAPONS[p.weapon].name, WEAPONS[p.weapon].col);
  }
  if (pressed.nova && p.novas > 0) doNova();
}
function updatePlayer(dt) {
  const p = P;
  if (p.dead) { p.deadT -= dt; if (p.deadT <= 0) respawn(); return; }
  p.inv = Math.max(0, p.inv - dt); p.fireCd -= dt; p.drop -= dt; p.landT -= dt; p.dashCd -= dt;
  if (ship() && !inp.free) { inp.aimX = 1; inp.aimY = 0; }
  assistAim(p);
  if (ship()) { arcStep(p, dt); updateShip(p, dt); shootStep(p); return; }

  // gyro (boule)
  if (pressed.roll) {
    if (!p.rolled && p.rollE > 15) { p.rolled = true; p.crouch = false; setHeight(p, 12); p.w = 12; AU.sfx.roll(); }
    else if (p.rolled) { if (setHeight(p, 22)) p.rolled = false; }
  }
  if (p.rolled) { p.rollE -= 18 * dt; if (p.rollE <= 0) { p.rollE = 0; if (setHeight(p, 22)) p.rolled = false; } }
  else p.rollE = Math.min(100, p.rollE + 16 * dt);

  // accroupi
  const wantCrouch = !p.rolled && p.onGround && inp.down && !inp.up;
  if (wantCrouch && !p.crouch) { setHeight(p, 15); p.crouch = true; }
  else if (!wantCrouch && p.crouch) { if (setHeight(p, 22)) p.crouch = false; }

  arcStep(p, dt);

  // déplacement : accélération vive, freinage net, demi-tour instantané
  const wet = swim(p, dt), maxSp = (p.rolled ? 210 : 150) * (wet ? 0.8 : 1);
  let target = inp.x * maxSp;
  if (p.crouch || (p.arc && p.onGround)) target = 0;
  let acc;
  const turning = target !== 0 && Math.sign(target) !== Math.sign(p.vx) && Math.abs(p.vx) > 20;
  if (p.onGround) acc = target === 0 ? 2800 : turning ? 4500 : 2600;
  else acc = target === 0 ? 700 : turning ? 2600 : 1900;
  // la glace glisse : on accélère et on freine beaucoup moins vite
  if (p.onGround && tget(Math.floor((p.x + p.w / 2) / T), Math.floor((p.y + p.h + 1) / T)) === ICE) acc *= target === 0 ? 0.1 : 0.32;
  p.vx = approach(p.vx, target, acc * dt);
  // dash : ruée horizontale, une seule fois en l'air
  if (p.onGround) { p.airDash = 0; p.airJ = up('jump'); }
  if (pressed.dash && up('dash') && p.dashCd <= 0 && !p.rolled && (p.onGround || !p.airDash)) {
    if (!p.crouch || setHeight(p, 22)) { p.crouch = false; p.dashDir = inp.x || p.face; p.dashT = 0.17; p.dashCd = 0.6; p.inv = Math.max(p.inv, 0.22); if (!p.onGround) p.airDash = 1; AU.sfx.roll(); }
  }
  if (p.dashT > 0) {
    p.dashT -= dt; p.vx = p.dashDir * (p.dashT > 0 ? 430 : 170); p.face = p.dashDir;
    for (let i = 0; i < 2; i++) part(p.x + 6 - p.dashDir * 6, p.y + R(3, p.h - 2), -p.dashDir * R(20, 90), R(-10, 10), 0.25, i ? '#4ff0ff' : HERO_PAL.o, 2.5, true);
  }
  if (inp.free || inp.turn) { if (Math.abs(inp.aimX) > 0.15) p.face = Math.sign(inp.aimX); }
  else if (inp.x !== 0 && !p.arc) p.face = inp.x;

  // saut : coyote time, saut mémorisé, hauteur variable, flottement au sommet, chute plus franche
  p.coyote = p.onGround ? 0.12 : p.coyote - dt;
  p.jbuf = pressed.jump && (!wet || inp.down) ? 0.14 : p.jbuf - dt;
  if (p.jbuf > 0 && p.coyote > 0) {
    const uy = Math.floor((p.y + p.h + 1) / T), uL = tget(Math.floor(p.x / T), uy), uR = tget(Math.floor((p.x + p.w - 0.01) / T), uy), under = isSolid(uL) || isSolid(uR) ? EMPTY : uL === ONEWAY || uR === ONEWAY ? ONEWAY : EMPTY; // même au bord de la plaque
    if ((inp.down || p.crouch) && under === ONEWAY) { p.drop = 0.25; p.y += 2; if (p.crouch && setHeight(p, 22)) p.crouch = false; }
    else {
      if (p.crouch && setHeight(p, 22)) p.crouch = false;
      p.vy = p.rolled ? -380 : -480; p.jumping = true; p.jumpT = 0; AU.sfx.jump();
      for (let i = 0; i < 5; i++) part(p.x + 6, p.y + p.h, R(-60, 60), R(-30, 0), 0.3, '#9f8fbf', 2);
    }
    p.coyote = 0; p.jbuf = 0;
  } else if (pressed.jump && !wet && p.airJ > 0 && !p.onGround && !p.rolled && !(p.vy > 0 && nearGround(p))) { // double saut
    p.airJ--; p.vy = -430; p.jumping = true; p.jbuf = 0; p.dashT = 0; AU.sfx.jump();
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; part(p.x + 6 + Math.cos(a) * 7, p.y + p.h, Math.cos(a) * 70, 30 + Math.sin(a) * 25, 0.35, i % 2 ? '#4ff0ff' : '#ffffff', 2, true); }
  }
  if (p.jumping && !p.leap && !inp.jump && p.vy < -100) { p.vy *= 0.45; p.jumping = false; } // relâcher = saut court, tout de suite
  let gm = 1;
  if (!p.onGround && inp.jump && Math.abs(p.vy) < 70) gm = 0.55;   // flottement au sommet
  else if (p.vy > 0) gm = 1.2;                                     // retombée plus nette
  p.vy = p.dashT > 0 ? 0 : wet && !p.jumping ? p.vy : Math.min(p.vy + GRAV * gm * dt, 640);
  const lift = !p.dashT || p.dashT <= 0 ? liftAt(p) : null; // courant d'air ascendant : BAS pour redescendre
  if (lift) { p.vy = approach(p.vy, inp.down ? 170 : -215, 2600 * dt); p.jumping = p.leap = false; p.airJ = up('jump'); p.airDash = 0; }
  // correction de coin : la tête qui frôle un rebord glisse sur le côté au lieu de bloquer
  if (p.vy < 0) {
    const ny = p.y + p.vy * dt;
    if (!rectFree(p.x, ny, p.w, p.h)) for (const dx of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
      if (rectFree(p.x + dx, ny, p.w, p.h) && rectFree(p.x + dx, p.y, p.w, p.h)) { p.x += dx; break; }
    }
  }
  const wasGround = p.onGround, vyBefore = p.vy;
  const res = moveBody(p, dt);
  // aide au rebord : un saut un peu court qui touche l'arête d'une plateforme se hisse dessus
  if (res.hx && !p.onGround && p.vy > -120 && inp.x !== 0 && !p.rolled) {
    const dir = Math.sign(inp.x);
    for (let k = 1; k <= 7; k++) if (rectFree(p.x + dir * 2, p.y - k, p.w, p.h)) { p.y -= k; p.x += dir * 2; p.vy = Math.min(p.vy, 0); break; }
  }
  if (p.onGround) p.jumping = p.leap = false;
  if (p.onGround && !wasGround) {
    p.landT = vyBefore > 300 ? 0.14 : 0.07;
    if (vyBefore > 300) for (let i = 0; i < 6; i++) part(p.x + 6, p.y + p.h, R(-80, 80), R(-40, 0), 0.3, '#9f8fbf', 2);
  }
  p.x = clamp(p.x, 0, LW * T - p.w);
  if (p.y > LH * T) { killPlayer(); return; }
  p.anim += Math.abs(p.vx) * dt * 0.09;
  p.t = (p.t || 0) + dt;
  if (p.onGround && Math.abs(p.vx) > 100 && Math.random() < 0.15) part(p.x + 6 - p.face * 4, p.y + p.h, -p.face * R(10, 40), R(-30, -5), 0.3, '#7a6a9a', 1.5);
  updateScarf(p, dt);
  if (p.rolled) p.mineSpin += p.vx * dt * 0.15;

  // pics et lave
  const fx0 = Math.floor((p.x + 2) / T), fx1 = Math.floor((p.x + p.w - 2) / T), fy = Math.floor((p.y + p.h - 4) / T);
  for (let tx = fx0; tx <= fx1; tx++) {
    const ht = tget(tx, fy);
    if (!isHazard(ht) || p.inv > 0) continue;
    if (ht === LAVA) {
      hurtPlayer(25, p.x + 6 - p.face); p.vy = -520;
      for (let i = 0; i < 14; i++) part(p.x + 6, p.y + p.h, R(-80, 80), R(-220, -60), 0.5, i % 2 ? '#ffb43d' : '#ff5a1a', 2, true, 500);
    } else { hurtPlayer(20, p.x + 6 - p.face); p.vy = -430; }
    break;
  }

  shootStep(p);
}
function gunOrigin(p) {
  if (ship()) return [p.x + 6 + p.aimX * 22, p.y + (p.aimY ? 6 : 11) + p.aimY * 12];
  const cx = p.x + p.w / 2, cy = p.y + (p.crouch ? 6 : 9);
  return [cx + p.aimX * 9, cy + p.aimY * 9];
}
function fireWeapon(p) {
  const n0 = pbul.length; fireShots(p); const k = glass() * (1 + 0.08 * (up('pow') | 0)) * (inp.autoF ? 0.65 : 1); if (k !== 1) for (let i = n0; i < pbul.length; i++) pbul[i].dmg *= k;
}
function fireShots(p) {
  const lv = p.wl[p.weapon];
  const [ox, oy] = gunOrigin(p);
  const a = Math.atan2(p.aimY, p.aimX);
  const shot = (ang, sp, o) => pbul.push(Object.assign({ x: ox, y: oy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.9, r: 2, dmg: 1, kind: p.weapon, hit: null }, o));
  if (p.weapon === 'spread') {
    const n = [3, 3, 5, 7][lv], spr = [0, 0.13, 0.2, 0.26][lv];
    for (let i = 0; i < n; i++) shot(a + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * spr), 400, { dmg: 1, life: 0.55 });
    p.fireCd = 0.15; AU.sfx.spread();
  } else if (p.weapon === 'laser') {
    const len = [0, 18, 26, 34][lv], dmg = [0, 3, 4, 5][lv];
    if (lv >= 3) { const nx = -Math.sin(a) * 4, ny = Math.cos(a) * 4; for (const s of [-1, 1]) pbul.push({ x: ox + nx * s, y: oy + ny * s, vx: Math.cos(a) * 580, vy: Math.sin(a) * 580, life: 0.7, r: 2, dmg, kind: 'laser', len, hit: new Set(), pierce: true }); }
    else shot(a, 580, { dmg, len, hit: new Set(), pierce: true, life: 0.7, r: lv >= 2 ? 3 : 2 });
    p.fireCd = 0.13; AU.sfx.laser();
  } else if (p.weapon === 'homing') {
    for (let i = 0; i < lv; i++) shot(a + (i - (lv - 1) / 2) * 0.5, 210, { dmg: 4, life: 1.7, r: 3 });
    p.fireCd = 0.36; AU.sfx.shot();
  } else {
    const n = lv; for (let i = 0; i < n; i++) shot(a + (i - (n - 1) / 2) * 0.18, 320, { dmg: 3, bounces: 4, life: 2.2, r: 3 + (lv >= 3 ? 1 : 0), grav: 300 });
    p.fireCd = 0.24; AU.sfx.bounce();
  }
  for (let i = 0; i < 2; i++) part(ox, oy, Math.cos(a) * 60 + R(-30, 30), Math.sin(a) * 60 + R(-30, 30), 0.08, WEAPONS[p.weapon].col, 2, true);
}
function steer(b, dt) { // missile : accélère et vire vers la cible la plus proche
  const a = Math.atan2(b.vy, b.vx), v = Math.min(330, Math.hypot(b.vx, b.vy) + 260 * dt); let bs = Infinity, ta = a;
  const look = (x, y) => { const d = Math.hypot(x - b.x, y - b.y), q = Math.atan2(y - b.y, x - b.x), s = d + Math.abs(angd(q, a)) * 45; if (d < 190 && s < bs) { bs = s; ta = q; } };
  for (const e of ents) if (e.alive && isEnemy(e) && !e.under && e.type !== 'wave' && !(e.type === 'mini' && e.st === 'wait') && onScreen(e, 10)) look(e.x + e.w / 2, e.y + e.h / 2);
  if (boss && boss.state !== 'intro') for (const q of bossTargets()) look(q.box.x + q.box.w / 2, q.box.y + q.box.h / 2);
  const na = a + clamp(angd(ta, a), -7 * dt, 7 * dt); b.vx = Math.cos(na) * v; b.vy = Math.sin(na) * v;
  if (Math.random() < 0.7) part(b.x, b.y, R(-15, 15), R(-15, 15), 0.3, Math.random() < 0.5 ? '#ff7ad0' : '#ffd36b', 2, true);
}
const angd = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
function doNova() {
  const k0 = save.kills;
  P.novas--; AU.sfx.nova(); vibrate(200); flash = 0.5; addShake(12); novaFx = 1; hitstop = 0.1;
  ebul.length = 0;
  for (const e of ents) if (e.alive && isEnemy(e) && (onScreen(e, 20) || onView(e))) damageEnt(e, 30);
  if (save.kills - k0 >= 5) ach('nova');
  if (boss && boss.alive && boss.state !== 'intro') damageBoss(40);
}

// ---------------------------------------------------------------- ennemis
const SPACE = ['wing', 'smine', 'gunship', 'cruiser', 'warden'];
const isEnemy = e => ['crawler', 'drone', 'turret', 'hopper', 'wave', 'icicle', 'bomber', 'shield', 'sniper', 'kami', 'jelly', 'mini', ...SPACE].includes(e.type);
function onView(e) { return e.x + e.w > cam.x + VL && e.x < cam.x + VR && e.y + e.h > cam.y + VT && e.y < cam.y + VB; } // visible, marges comprises
function onScreen(e, m = 0) { return e.x + e.w > cam.x - m && e.x < cam.x + W + m && e.y + e.h > cam.y - m && e.y < cam.y + H + m; }
function damageEnt(e, d) {
  if (!e.alive) return;
  if (e.type === 'wave' || e.under || (e.type === 'mini' && e.st === 'wait')) return;
  if (e.type === 'mini' && e.st !== 'stun' && e.kind === 'ram') d *= 0.5;
  e.hp -= d; e.hitT = 0.08;
  if (e.hp <= 0) {
    e.alive = false;
    if (e.type === 'pod') { openPod(e); return; }
    if (e.type === 'kami') { killed(); kamiBoom(e); return; }
    if (e.type === 'mini') miniDead(e);
    if (e.type === 'warden') { flash = 0.4; addShake(9); for (let i = 0; i < 9; i++) explode(e.x + R(-14, 58), e.y + R(-14, 58), 28, true); ebul.length = 0; for (const o of ents) if (o.summon) o.alive = false; dropPickup(e.x + 10, e.y + 20, 'life'); dropPickup(e.x + 34, e.y + 20, 'health'); Music.play(LV.song); if (hits === hits0) ach('boss0'); }
    if (e.type === 'cruiser') { for (let i = 0; i < 5; i++) explode(e.x + R(0, e.w), e.y + R(0, e.h), 26, true); dropPickup(e.x + 20, e.y + 20, 'health'); dropPickup(e.x + 60, e.y + 20, 'life'); }
    if (e.type !== 'icicle') killed(); if (e.elite) eliteDead(e);
    score += e.score; popup(e.x + e.w / 2, e.y, '' + e.score, '#ffd36b');
    explode(e.x + e.w / 2, e.y + e.h / 2, 16); hitstop = Math.max(hitstop, 0.03);
    if (Math.random() < 0.25) dropPickup(e.x + e.w / 2, e.y, 'shard');
  }
}
function openPod(e) {
  explode(e.x + 8, e.y + 8, 10); score += 100;
  dropPickup(e.x + 8, e.y + 4, e.content);
}
function dropPickup(x, y, kind) { ents.push({ type: 'pickup', kind, x: x - 6, y: y - 6, w: 12, h: 12, vx: R(-30, 30), vy: -180, t: 0, alive: true, cyc: 0, life: kind === 'shard' ? 8 : 9999 }); }
function shootAt(x, y, sp, spreadA = 0, dmg = 10) {
  const a = Math.atan2(P.y + 10 - y, P.x + 6 - x) + spreadA;
  ebul.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3, dmg, life: 4 });
}
function updateEnt(e, dt) {
  e.t += dt; e.hitT = Math.max(0, e.hitT - dt);
  const px = P.x + 6, py = P.y + P.h / 2, ex = e.x + e.w / 2, ey = e.y + e.h / 2;
  const dist = Math.hypot(px - ex, py - ey);
  switch (e.type) {
    case 'crawler': {
      e.vx = e.dir * 42; e.vy = Math.min(e.vy + GRAV * dt, 600);
      const r = moveBody(e, dt);
      if (r.hx) e.dir *= -1;
      else if (e.onGround) { const ahead = e.dir > 0 ? e.x + e.w + 1 : e.x - 1; const t = tget(Math.floor(ahead / T), Math.floor((e.y + e.h + 2) / T)); if (!isSolid(t) && t !== ONEWAY) e.dir *= -1; }
      break;
    }
    case 'drone': {
      if (dist < 280) {
        const tx = px + Math.sin(e.t * 1.3) * 50, ty = py - 40 + Math.cos(e.t * 2.1) * 20;
        e.vx = approach(e.vx, clamp((tx - ex) * 1.2, -80, 80), 160 * dt); e.vy = approach(e.vy, clamp((ty - ey) * 1.2, -70, 70), 160 * dt);
        e.shootT -= dt; if (e.shootT <= 0 && dist < 200) { e.shootT = R(2.2, 3.4); shootAt(ex, ey, 110); AU.sfx.shot(); }
      } else { e.vx *= 0.95; e.vy = Math.sin(e.t * 2) * 15; }
      moveBody(e, dt, false);
      break;
    }
    case 'turret': {
      const ta = Math.atan2(py - ey, px - ex); e.ang = ta;
      if (dist < 230) { e.shootT -= dt; if (e.shootT <= 0) { e.shootT = 1.7; shootAt(ex, ey - 2, 140); AU.sfx.shot(); } }
      break;
    }
    case 'hopper': {
      e.vy = Math.min(e.vy + GRAV * dt, 600);
      if (e.onGround) { e.vx = approach(e.vx, 0, 600 * dt); e.jt -= dt; if (e.jt <= 0 && dist < 260) { e.jt = R(0.9, 1.6); e.vy = -R(330, 430); e.vx = Math.sign(px - ex) * R(70, 120); } }
      const r = moveBody(e, dt); if (r.hx) e.vx *= -1;
      break;
    }
    case 'wave': {
      e.x += e.vx * dt; e.life -= dt;
      if (Math.random() < 0.6) part(e.x + R(0, e.w), e.y + e.h, R(-20, 20), R(-140, -40), 0.35, '#ff8a3d', 2, true, 300);
      if (e.life <= 0 || solidPt(e.x + (e.vx > 0 ? e.w : 0), e.y + 4)) e.alive = false;
      break;
    }
    case 'icicle': {
      if (e.st === 'hang') { if (Math.abs(px - ex) < 30 && py > ey && py - ey < 170) { e.st = 'shake'; e.sh = 0.45; AU.sfx.tink(); } }
      else if (e.st === 'shake') { e.sh -= dt; if (e.sh <= 0) e.st = 'fall'; }
      else {
        e.vy = Math.min(e.vy + GRAV * dt, 700); e.y += e.vy * dt;
        if (solidPt(ex, e.y + e.h) || e.y > LH * T) {
          e.alive = false; AU.sfx.tink();
          for (let i = 0; i < 8; i++) part(ex, e.y + e.h, R(-90, 90), R(-160, -20), 0.4, '#bfe8ff', 2, false, 600);
        }
      }
      break;
    }
    case 'bomber': {
      if (dist < 300) e.dir = px > ex ? 1 : -1;
      else if (e.x > e.hx + 90) e.dir = -1; else if (e.x < e.hx - 90) e.dir = 1;
      e.vx = approach(e.vx, dist < 300 ? clamp((px - ex) * 1.5, -75, 75) : e.dir * 45, 220 * dt);
      e.vy = (e.hy + Math.sin(e.t * 1.7) * 8 - e.y) * 3;
      moveBody(e, dt, false);
      e.dropT -= dt;
      if (e.dropT <= 0 && Math.abs(px - ex) < 46 && py > ey) {
        e.dropT = 1.4; AU.sfx.shot();
        ebul.push({ x: ex, y: e.y + e.h, vx: e.vx * 0.5, vy: 40, grav: 520, r: 3, dmg: 14, life: 3, col: '#ffb43d' });
      }
      break;
    }
    case 'shield': { // avance derrière son bouclier et met un moment à se retourner
      const want = px > ex ? 1 : -1; if (want !== e.dir && dist < 260) { e.turnT += dt; if (e.turnT > 0.65) { e.dir = want; e.turnT = 0; } } else e.turnT = 0;
      const f = e.dir > 0 ? e.x + e.w + 1 : e.x - 1, t = tget(Math.floor(f / T), Math.floor((e.y + e.h + 2) / T));
      e.vx = e.onGround && dist < 220 && Math.abs(py - ey) < 90 && (isSolid(t) || t === ONEWAY) && !e.turnT ? e.dir * (e.sh > 0 ? 34 : 62) : 0;
      e.vy = Math.min(e.vy + GRAV * dt, 600); moveBody(e, dt); break;
    }
    case 'sniper': { // vise (trait rouge), verrouille, tire
      e.vy = Math.min(e.vy + GRAV * dt, 600); moveBody(e, dt); e.st0 += dt; const ox = ex, oy = e.y + 6, a = Math.atan2(py - oy, px - ox);
      let see = dist < 300 && !P.dead; if (see && e.st !== 'lock') for (let q = 10; q < dist - 8; q += 8) if (solidPt(ox + Math.cos(a) * q, oy + Math.sin(a) * q)) { see = false; break; }
      if (e.st === 'idle') { if (see && e.st0 > 1) { e.st = 'aim'; e.st0 = 0; } }
      else if (e.st === 'aim') { e.ang = a; if (!see) { e.st = 'idle'; e.st0 = 0.4; } else if (e.st0 > 1.1) { e.st = 'lock'; e.st0 = 0; AU.sfx.tink(); } }
      else if (e.st0 > 0.38) { e.st = 'idle'; e.st0 = -0.6; ebul.push({ x: ox + Math.cos(e.ang) * 12, y: oy + Math.sin(e.ang) * 12, vx: Math.cos(e.ang) * 430, vy: Math.sin(e.ang) * 430, r: 3, dmg: 20, life: 1.5, col: '#ffd36b' }); AU.sfx.laser(); }
      break;
    }
    case 'kami': { // repère le joueur, clignote, puis fonce
      e.st0 += dt;
      if (e.st === 'idle') { e.vx = Math.sin(e.t * 1.1) * 22; e.vy = (e.hy + Math.sin(e.t * 2.3) * 8 - e.y) * 3; if (dist < 165 && !P.dead) { e.st = 'prime'; e.st0 = 0; AU.sfx.warn(); } }
      else if (e.st === 'prime') { e.vx *= 0.9; e.vy *= 0.9; if (e.st0 > 0.6) { e.st = 'dive'; e.st0 = 0; const a = Math.atan2(py - ey, px - ex); e.vx = Math.cos(a) * 120; e.vy = Math.sin(a) * 120; } }
      else { const a = Math.atan2(py - ey, px - ex); e.vx = clamp(e.vx + Math.cos(a) * 420 * dt, -235, 235); e.vy = clamp(e.vy + Math.sin(a) * 420 * dt, -235, 235); if (Math.random() < 0.6) part(ex, ey, R(-20, 20), R(-20, 20), 0.35, '#ff8a3d', 2, true); }
      const q = moveBody(e, dt, false); if (e.st === 'dive' && (q.hx || q.hy || e.st0 > 2.4 || (dist < 15 && P.inv <= 0))) damageEnt(e, 99);
      break;
    }
    case 'jelly': { // dérive vers le héros ; se met à briller avant sa décharge
      e.st0 += dt; const top = waterTop(ex, ey), hy = dist < 170 ? clamp(py - 9, e.hy - 60, e.hy + 30) : e.hy, k = Math.max(0, Math.sin(e.t * 3));
      e.vx = approach(e.vx, dist < 170 && !P.dead ? Math.sign(px - ex) * 34 * k : Math.sin(e.t * 0.7) * 12, 120 * dt); e.vy = clamp((hy - e.y) * 1.4, -40, 40) - k * 14 + 7; if (top !== null && e.y < top + 5) e.vy = Math.max(e.vy, 12);
      moveBody(e, dt, false); if (e.shock > 0) { e.shock -= dt; if (dist < 40 && !P.dead) hurtPlayer(14, ex); } else if (e.st0 > 2.9) { e.shock = 0.45; e.st0 = 0; AU.sfx.tink(); } else if (dist > 150) e.st0 = Math.min(e.st0, 1.6); break;
    }
    case 'wing': case 'smine': case 'gunship': case 'cruiser': case 'warden': if (!e.max) e.max = e.hp; updateFoe(e, dt, px, py, ex, ey, dist); if (!e.alive) return; break;
    case 'mini': updateMini(e, dt); if (!e.alive || e.st === 'wait' || e.st === 'in') return; break;
    case 'pod': { e.y = e.by + Math.sin(e.t * 2) * 3; break; }
    case 'shard': {
      e.y = e.by + Math.sin(e.t * 3 + e.x) * 2;
      if (up('mag') && dist < 90 && !P.dead) { e.pull = Math.min(1, (e.pull || 0) + dt * 2); e.x += (px - ex) * 9 * e.pull * dt; e.by += (py - ey) * 9 * e.pull * dt; }
      if (dist < 18) { e.alive = false; collectShard(ex, ey); }
      break;
    }
    case 'pickup': {
      e.t += dt; e.life -= dt; if (e.life <= 0) e.alive = false;
      if (ship()) { e.vy *= 0.94; e.vx *= 0.94; if (dist < 90 && dist > 1 && e.t > 0.4) { e.x += (px - ex) / dist * 90 * dt; e.y += (py - ey) / dist * 90 * dt; } else e.x += scroll * 0.6 * dt; } // en apesanteur, attiré par le vaisseau
      else { e.vy = Math.min(e.vy + 700 * dt, 300); e.vx *= 0.97; moveBody(e, dt); }
      if (e.kind === 'weapon') e.cyc = Math.floor(e.t / 1.4) % WLIST.length;
      if (e.kind === 'shard') { if (dist < (up('mag') ? 110 : 50)) { e.x += (px - ex) * 6 * dt; e.y += (py - ey) * 6 * dt; } if (dist < 14) { e.alive = false; collectShard(ex, ey); } }
      else if (overlap(e, P) && !P.dead) { e.alive = false; applyPickup(e); }
      break;
    }
    case 'check': {
      if (!e.on && (overlap(e, P) || (ship() && P.x > e.x && !P.dead))) {
        e.on = true; checkpoint = { x: e.x, y: e.y + e.h - 22 }; AU.sfx.check(); popup(e.x + 6, e.y - 4, 'PROGRESSION ENREGISTRÉE', '#4ff0ff');
        P.hp = Math.min(P.maxhp, P.hp + 25); saveRun(e.ck);
        for (let i = 0; i < 20; i++) part(e.x + 6, e.y + 4, R(-80, 80), R(-160, -20), 0.6, '#4ff0ff', 2, true);
      }
      break;
    }
  }
  if (isEnemy(e) && e.type !== 'kami' && !e.under && !P.dead && overlap(e, P)) {
    if (P.rolled && e.type !== 'wave') { if (!e.rollHit || e.rollHit < e.t) { damageEnt(e, 3); e.rollHit = e.t + 0.25; spark(ex, ey); } if (e.type !== 'turret' && e.type !== 'sniper') hurtPlayer(Math.ceil(e.dmg * 0.5), ex); }
    else hurtPlayer(e.dmg, ex);
  }
}
// le bouclier arrête les tirs venus de face ; il finit par céder, et l'arc passe au travers
function guarded(e, b) {
  if (e.type === 'warden') { // un bouclier ne laisse passer qu'un quart des dégâts
    if (wardenHot(e) || !(e.st0 > 0)) return false; const a = Math.atan2(b.y - e.y - 22, b.x - e.x - 22) - e.rot, k = Math.abs(Math.atan2(Math.sin(a * 3), Math.cos(a * 3))) / 3; if (k > 0.6) return false;
    e.shT = 0.08; AU.sfx.tink(); spark(b.x, b.y, '#ffd36b', 3); e.hp = Math.max(1, e.hp - b.dmg * 0.25); return true;
  }
  if (e.type !== 'shield' || e.sh <= 0 || b.vx * e.dir >= 0 || Math.abs(b.vy) > Math.abs(b.vx) * 1.4) return false;
  e.sh -= b.dmg; e.shT = 0.1; AU.sfx.tink(); spark(b.x, b.y, '#8fd8ff', 3);
  if (e.sh <= 0) { popup(e.x + 7, e.y - 4, 'BOUCLIER BRISÉ', '#8fd8ff'); for (let i = 0; i < 14; i++) part(e.x + 7 + e.dir * 10, e.y + 10, R(-120, 120), R(-160, 20), 0.5, '#8fd8ff', 2, true, 400); }
  return true;
}
function kamiBoom(e) { // l'explosion touche aussi les ennemis voisins
  const x = e.x + 6, y = e.y + 6; score += e.score; popup(x, e.y, '' + e.score, '#ffd36b'); explode(x, y, 22, true);
  for (const o of ents) if (o !== e && o.alive && isEnemy(o) && Math.hypot(o.x + o.w / 2 - x, o.y + o.h / 2 - y) < 40) damageEnt(o, 8);
  if (!P.dead && Math.hypot(P.x + 6 - x, P.y + P.h / 2 - y) < 27) hurtPlayer(20, x);
}

// ---------------------------------------------------------------- mini-boss (un par secteur, à mi-parcours)
const MINIS = {
  ram: { name: 'BÉLIER BLINDÉ', sub: 'Laissez-le percuter le mur !', hp: 170, w: 44, h: 30, col: '#ff8a3d', hull: ['#3a2030', '#7a3a3a', '#c06a4a'], atk: ['charge', 'charge', 'fan'] },
  wraith: { name: 'SPECTRE DE GIVRE', sub: 'Il plonge vers sa proie', hp: 210, w: 34, h: 32, col: '#7fd8ff', hull: ['#1c3a60', '#3a6a9a', '#a8dcf8'], fly: true, atk: ['dive', 'rain', 'fan'] },
  hammer: { name: 'MARTELEUR', sub: 'Sautez par-dessus les ondes de choc', hp: 220, w: 40, h: 36, col: '#ffb43d', hull: ['#2a1a14', '#6a4430', '#b87a4a'], atk: ['slam', 'fan', 'slam', 'charge'] },
  crab: { name: 'CRABE CUIRASSÉ', sub: 'Esquivez sa charge, frappez dans le dos', hp: 240, w: 46, h: 30, col: '#ffb07a', hull: ['#5a1c2a', '#b8483a', '#ff9a6a'], atk: ['charge', 'slam', 'fan', 'charge'] },
  stalker: { name: 'CHASSEUR DU NEXUS', sub: 'Il se téléporte : gardez l\'œil ouvert', hp: 230, w: 32, h: 32, col: '#ff4fd8', hull: ['#1c1440', '#4a3490', '#9a7ae0'], fly: true, atk: ['blink', 'call', 'dive', 'blink'] },
  // gardiens des seconds niveaux (à la suite : la survie compte sur l'ordre des cinq premiers)
  mantis: { name: 'MANTE DES CENDRES', sub: 'Elle bondit trois fois, puis se fatigue', hp: 190, w: 42, h: 34, col: '#c8ff5a', hull: ['#16301c', '#3f7a34', '#a8e05a'], atk: ['hop', 'fan', 'charge', 'fan'] },
  yeti: { name: 'COLOSSE DES NEIGES', sub: 'Sautez par-dessus les boules de neige', hp: 210, w: 44, h: 40, col: '#ff9ad0', hull: ['#4a3a74', '#b8a4dc', '#ffffff'], atk: ['ball', 'slam', 'ball', 'fan'] },
  drill: { name: 'FOREUSE V-9', sub: 'Quand le sol tremble, éloignez-vous', hp: 225, w: 44, h: 34, col: '#ffe04a', hull: ['#2c2a10', '#8a7a1c', '#e8d04a'], atk: ['burrow', 'fan', 'burrow', 'charge'] },
  prism: { name: 'PRISME JARDINIER', sub: 'Glissez-vous entre les spirales', hp: 260, w: 34, h: 34, col: '#4fffd0', hull: ['#0c3c48', '#1fa090', '#c8ffe8'], fly: true, atk: ['spiral', 'blink', 'dive', 'spiral'] },
  hawk: { name: 'FAUCON DE GARDE', sub: 'Il bombarde en passant : restez en mouvement', hp: 225, w: 46, h: 26, col: '#ffd36b', hull: ['#2c3a5c', '#8a9cc0', '#f4f8ff'], fly: true, atk: ['strafe', 'dive', 'strafe', 'call'] },
};
function makeMini(base, kind, tx, ty) {
  const M = MINIS[kind]; return Object.assign(base(M.w, M.h, { hp: M.hp, score: 3000, dmg: 18, kind, dir: -1, st: 'wait', s0: 0, n: 0, k: 0 }), { x: tx * T - M.w / 2, y: (ty + 1) * T - M.h - (M.fly ? 60 : 0) });
}
const roomDoor = (left, t) => { const x = left ? ROOM.x0 - 1 : ROOM.x1; rect(x, ROOM.gy - 5, 1, 5, t); if (!left) rect(x + 1, ROOM.gy - 5, 1, 5, t); for (let i = x - 1; i < x + 3; i++) for (let y = ROOM.gy - 6; y <= ROOM.gy; y++) tileHD(i, y); };
function roomOpen() { ROOM.st = 'done'; if (mode === 'surv') return; roomDoor(true, EMPTY); roomDoor(false, EMPTY); mapLast = -1; }
function roomReset() { // après une mort : le mini-boss attend de nouveau
  if (!ROOM || ROOM.st !== 'fight' || mode === 'surv') return; ROOM.st = 'wait'; roomDoor(true, EMPTY); Music.play(LV.song);
  const m = ents.find(e => e.type === 'mini'); ents = ents.filter(e => e.type !== 'mini' && !e.summon && e.type !== 'wave'); if (!m) return;
  const s = SPAWNS.find(q => q.type === 'mini'), n = makeEnt('mini', s.tx, s.ty, s); n.max = m.max; n.hp = save.assist && !mode && fails > 1 ? Math.max(m.hp, n.max * 0.3) : n.max; ents.push(n);
}
function updateRoom() {
  if (!ROOM || ROOM.st !== 'wait' || P.dead || P.x < (ROOM.x0 + 2) * T || P.x > ROOM.x1 * T || P.y < (ROOM.gy - 10) * T || P.y > ROOM.gy * T) return;
  const m = ents.find(e => e.type === 'mini'); if (!m) return;
  ROOM.st = 'fight'; hits0 = hits; roomDoor(true, METAL); m.st = 'in'; m.s0 = 0; m.max = m.max || m.hp; AU.sfx.slam(); addShake(5); Music.play(LV.bossSong); showBanner(MINIS[m.kind].name, 2.2, MINIS[m.kind].sub);
}
function miniDead(e) {
  const x = e.x + e.w / 2, y = e.y + e.h / 2; if (hits === hits0) ach('mini0'); roomOpen(); ebul.length = 0; ents.forEach(o => { if (o.summon || o.type === 'wave') o.alive = false; });
  for (let i = 0; i < 4; i++) explode(x + R(-20, 20), y + R(-16, 16), 22, i === 0); hitstop = 0.15; vibrate(150); AU.sfx.power(); Music.play(LV.song);
  for (let i = 0; i < 8; i++) dropPickup(x + R(-16, 16), y, 'shard'); dropPickup(x, y, 'health'); if (mode !== 'surv') showBanner('PASSAGE OUVERT', 2);
}
function updateMini(e, dt) {
  if (e.st === 'wait') return; const M = MINIS[e.kind], L = ROOM.x0 * T, Rr = ROOM.x1 * T, F = ROOM.gy * T, px = P.x + 6, py = P.y + P.h / 2, cx = e.x + e.w / 2, cy = e.y + e.h / 2, hot = e.hp < e.max / 2, sp = hot ? 1.3 : 1;
  e.s0 += dt; const go = st => { e.st = st; e.s0 = 0; e.n = 0; };
  const fan = (n, v) => { for (let i = 0; i < n; i++) shootAt(cx, cy, v, (i - (n - 1) / 2) * 0.24, 10); AU.sfx.shot(); };
  switch (e.st) {
    case 'in': if (e.s0 > 1.6) go('move'); break;
    case 'move': {
      e.dir = px > cx ? 1 : -1;
      if (M.fly) { e.vx = approach(e.vx, clamp((px - e.dir * 90 - cx) * 1.6, -100, 100), 260 * dt); e.vy = approach(e.vy, clamp((F - 105 + Math.sin(e.t * 2) * 14 - cy) * 2, -90, 90), 260 * dt); } else e.vx = e.dir * 30 * sp;
      if (e.s0 > 1.15 / sp) go(M.atk[e.k++ % M.atk.length]); break;
    }
    case 'charge': // recule, fonce, puis reste sonné contre le mur
      if (e.s0 < 0.6) { e.vx = -e.dir * 26; if (Math.random() < 0.5) part(cx - e.dir * 20, F - 3, -e.dir * R(20, 80), R(-60, -10), 0.4, '#c8a080', 2, false, 200); } else { if (!e.n) { e.n = 1; AU.sfx.roll(); } e.vx = approach(e.vx, e.dir * 290 * sp, 900 * dt); }
      break;
    case 'stun': e.vx = 0; if (e.s0 > (hot ? 1.5 : 2)) go('move'); break;
    case 'fan': e.vx = approach(e.vx, 0, 400 * dt); if (e.s0 > 0.45 + e.n * 0.45) { e.n++; fan(hot ? 5 : 3, 135); } if (e.n >= 2 && e.s0 > 1.3) go('move'); break;
    case 'slam':
      if (!e.n) { e.vx = 0; if (e.s0 > 0.45) { e.n = 1; e.vy = -470; e.vx = clamp((px - cx) * 1.1, -170, 170); } }
      else if (e.n === 1 && e.onGround && e.s0 > 0.6) { e.n = 2; e.vx = 0; e.s0 = 0; addShake(8); AU.sfx.slam(); for (const d of [-1, 1]) ents.push({ type: 'wave', x: cx - 9 + d * 26, y: F - 14, w: 18, h: 14, vx: d * 150 * sp, life: 1.5, alive: true, t: 0, hitT: 0, dmg: 14, hp: 1 }); }
      else if (e.n === 2 && e.s0 > 0.7) go('move');
      break;
    case 'dive':
      if (!e.n) { e.vx *= 0.9; e.vy = -26; if (e.s0 > 0.55) { e.n = 1; const a = Math.atan2(py - cy, px - cx); e.vx = Math.cos(a) * 290 * sp; e.vy = Math.sin(a) * 290 * sp; AU.sfx.roll(); } } else if (e.s0 > 1.25) go('move');
      break;
    case 'rain': e.vx *= 0.92; e.vy *= 0.92; if (e.s0 > 0.3 + e.n * 0.22 && e.n < (hot ? 8 : 6)) { const x = clamp(px + (e.n % 2 ? 1 : -1) * (e.n >> 1) * 38, L + 8, Rr - 8); e.n++; const q = makeEnt('icicle', 0, 0, {}); q.x = x - 4; q.y = F - 10 * T; q.st = 'shake'; q.sh = 0.6; q.summon = true; ents.push(q); } if (e.s0 > 2.4) go('move'); break;
    case 'blink': // disparaît, réapparaît de l'autre côté et tire
      e.vx = e.vy = 0; if (e.s0 > 0.4 && !e.n) { e.n = 1; explode(cx, cy, 8); e.x = clamp(px + (px > (L + Rr) / 2 ? -120 : 120), L + 8, Rr - e.w - 8); e.y = F - R(75, 125); explode(e.x + e.w / 2, e.y + e.h / 2, 8); } if (e.n && e.s0 > 0.85 + (e.n - 1) * 0.3) { e.n++; fan(hot ? 3 : 1, 200); } if (e.n > 3) go('move'); break;
    case 'call': e.vx *= 0.9; e.vy *= 0.9; if (e.s0 > 0.5 && !e.n) { e.n = 1; if (ents.filter(o => o.summon && o.alive).length < 2) for (const d of [-1, 1]) { const k = makeEnt('kami', 0, 0, {}); k.x = clamp(cx + d * 40, L + 4, Rr - 16); k.y = k.hy = cy - 10; k.summon = true; ents.push(k); } } if (e.s0 > 1.1) go('move'); break;
    case 'hop': // trois bonds rapides vers le joueur, avec un temps d'arrêt au sol
      if (!e.onGround) { e.s0 = 0; break; } e.vx = 0; if (e.s0 < (e.n ? 0.32 : 0.5) / sp) break;
      if (e.n >= 3) go('stun'); else { e.n++; e.s0 = 0; e.dir = px > cx ? 1 : -1; e.vy = -430; e.vx = e.n === 3 ? (cx > (L + Rr) / 2 ? -190 : 190) : clamp((px - cx) * 1.1, -160, 160) * sp; AU.sfx.jump(); }
      break;
    case 'ball': // boules de neige qui roulent au sol
      e.vx = 0; if (e.s0 > 0.55 + e.n * 0.75 / sp && e.n < (hot ? 3 : 2)) { e.n++; AU.sfx.roll(); ents.push({ type: 'wave', ball: true, x: cx - 8 + e.dir * 22, y: F - 16, w: 16, h: 16, vx: e.dir * 165 * sp, life: 3, alive: true, t: 0, hitT: 0, dmg: 14, hp: 1 }); } if (e.s0 > 2.6) go('stun');
      break;
    case 'burrow': // s'enfonce, suit le joueur sous terre, puis jaillit
      if (!e.n) { e.vx = 0; if (e.s0 > 0.55) { e.n = 1; e.s0 = 0; e.under = true; AU.sfx.slam(); explode(cx, F - 4, 14); } }
      else if (e.n === 1) { e.vx = e.s0 < 1.2 ? clamp((px - cx) * 6, -200, 200) * sp : 0; if (Math.random() < 0.7) part(cx + R(-16, 16), F - 2, R(-40, 40), R(-150, -40), 0.4, '#c8a040', 2.5, false, 500); if (e.s0 > 1.7) { e.n = 2; e.s0 = 0; e.under = false; e.vy = -400; addShake(8); explode(cx, F - 6, 22, true); fan(hot ? 5 : 3, 130); } }
      else { e.vx = 0; if (e.onGround && e.s0 > 0.5) go('stun'); }
      break;
    case 'spiral': { // gagne le centre de la salle, puis tire en spirale
      e.vx = approach(e.vx, clamp(((L + Rr) / 2 - cx) * 3, -160, 160), 700 * dt); e.vy = approach(e.vy, clamp((F - 92 - cy) * 3, -120, 120), 700 * dt); const N = hot ? 26 : 18;
      while (e.n < N && e.s0 > 0.9 + e.n * 0.12) { const a = e.k + e.n * 0.47; e.n++; for (const q of [0, Math.PI]) ebul.push({ x: cx, y: cy, vx: Math.cos(a + q) * 92, vy: Math.sin(a + q) * 92, r: 3, dmg: 10, life: 4 }); if (e.n % 3 === 0) AU.sfx.shot(); }
      if (e.s0 > 1.2 + N * 0.12) go('move'); break;
    }
    case 'strafe': // se place sur un côté, puis traverse la salle en lâchant des bombes
      if (!e.n) { const tx = px > (L + Rr) / 2 ? L + 30 : Rr - 30; e.dir = tx < (L + Rr) / 2 ? 1 : -1; e.vx = approach(e.vx, clamp((tx - cx) * 4, -240, 240), 900 * dt); e.vy = approach(e.vy, clamp((F - 124 - cy) * 4, -140, 140), 700 * dt); if (e.s0 > 1.1) { e.n = 1; e.s0 = 0; AU.sfx.warn(); } }
      else { e.vy *= 0.9; e.vx = e.dir * 205 * sp; if (e.s0 > e.n * (hot ? 0.17 : 0.23)) { e.n++; ebul.push({ x: cx, y: cy + 14, vx: e.dir * 24, vy: 125, r: 4, dmg: 12, life: 3 }); AU.sfx.shot(); } if (e.s0 > 0.3 && (e.dir > 0 ? cx > Rr - 34 : cx < L + 34)) go('move'); }
      break;
  }
  if (!M.fly) e.vy = Math.min(e.vy + GRAV * dt, 640);
  const q = moveBody(e, dt, false);
  if (e.st === 'charge' && e.n && q.hx) { addShake(9); AU.sfx.slam(); e.vx = 0; go('stun'); }
  if (e.st === 'dive' && e.n && (q.hx || q.hy)) { e.vx *= -0.3; e.vy = -60; addShake(3); go('move'); }
}
function collectShard(x, y) {
  shards++; score += 50; save.bank++; writeSave(); AU.sfx.shard();
  for (let i = 0; i < 6; i++) part(x, y, R(-60, 60), R(-60, 60), 0.3, '#7ff6ff', 2, true);
  if (shards % 50 === 0 && mode !== 'speed') { P.lives++; popup(P.x + 6, P.y - 10, '+1 VIE !', '#ff8a3d'); AU.sfx.power(); }
}
function applyPickup(e) {
  const p = P;
  switch (e.kind) {
    case 'weapon': {
      const w = WLIST[e.cyc];
      if (p.weapon === w || p.wl[w] === 0) p.wl[w] = Math.min(3, p.wl[w] + 1);
      p.weapon = w; AU.sfx.power(); flash = 0.12; if (!mode && WLIST.every(q => p.wl[q] >= 3)) ach('arms');
      popup(p.x + 6, p.y - 8, `${WEAPONS[w].name} NIV ${p.wl[w]}`, WEAPONS[w].col);
      break;
    }
    case 'health': { const v = ng() >= 3 ? 30 : 50; p.hp = Math.min(p.maxhp, p.hp + v); AU.sfx.pickup(); popup(p.x + 6, p.y - 8, `+${v} PV`, '#7dff8a'); }; break;
    case 'nova': p.novas = Math.min(5, p.novas + 1); AU.sfx.pickup(); popup(p.x + 6, p.y - 8, '+1 NOVA', '#ffffff'); break;
    case 'life': p.lives++; AU.sfx.power(); popup(p.x + 6, p.y - 8, '+1 VIE !', '#ff8a3d'); break;
  }
  score += 250;
}

// ---------------------------------------------------------------- boss : le Gardien Hexacœur
function spawnBoss() {
  const B = LV.boss, bh = Math.round(B.hp * (1 + 0.2 * ng())); hits0 = hits;
  boss = { x: (ARENA + 12) * T - 30, y: 18 * T, w: 60, h: 44, hp: bh, max: bh, t: 0, state: 'intro', st: 0, phase: 1, hitT: 0, alive: true, atk: 2, eyeA: 0, homeY: 27 * T, deathT: 0, vy: 0, nextAtk: 0 };
  Object.assign(boss, { open: 0, rest: 0, step: 0, n: 0, sub: 0 }); if (B.kind) BOSSK[B.kind].init(boss); else initGiant(boss);
  Music.play(LV.bossSong);
  showBanner(B.name, 3, B.sub);
}
function damageBoss(d, fromHand = false) {
  const b = boss; if (!b.alive || b.state === 'intro' || b.state === 'dying') return;
  if (!fromHand) d = damageCoreGiant(d);
  b.hp -= d; if (!fromHand) b.hitT = 0.06;
  if (b.phase === 1 && b.hp < b.max * (ng() >= 5 ? 1 : 0.5)) { b.phase = 2; Music.heat(true); showBanner(LV.boss.hot, 1.6); AU.sfx.warn(); for (let i = 0; i < 3; i++) setTimeout(() => boss && explode(boss.x + R(0, 60), boss.y + R(0, 40), 10), i * 150); }
  if (b.hp <= 0) { b.hp = 0; b.state = 'dying'; b.st = 0; ebul.length = 0; for (const e of ents) if (['drone', 'bomber', 'wave'].includes(e.type)) e.alive = false; Music.play(null); }
}
function updateBoss(dt) {
  const k = LV.boss.kind; if (!k) return updateGiant(dt);
  const b = boss; b.t += dt; b.st += dt; b.hitT = Math.max(0, b.hitT - dt); b.rest = Math.max(0, b.rest - dt);
  b.eyeA = Math.atan2(P.y + 10 - b.y - 22, P.x + 6 - b.x - 30);
  BOSSK[k].update(b, dt);
}
// ---------------------------------------------------------------- boss géant articulé (secteur 1) : torse, tête et deux poings destructibles
const mkSprite = (w, h, fn) => { const c = mkc(w, h), x = c.getContext('2d'); fn(x); const wh = mkc(w, h), y = wh.getContext('2d'); y.drawImage(c, 0, 0); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#fff'; y.fillRect(0, 0, w, h); return { c, wh, w, h }; };
const plate = (x, pts, tint, o = {}) => {
  const metal = hdTextures().metal;
  const path = () => { x.beginPath(); pts.forEach(([a, b]) => x.lineTo(a, b)); x.closePath(); };
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
  path(); x.save(); x.clip(); x.fillStyle = '#465270'; x.fillRect(l, t, r - l, b - t);
  x.globalAlpha = 0.55; x.drawImage(metal, o.u || 0, 0, Math.min(256, r - l + 1), Math.min(256, b - t + 1), l, t, r - l + 1, b - t + 1); x.globalAlpha = 1;
  x.globalCompositeOperation = 'multiply'; x.fillStyle = tint; x.fillRect(l, t, r - l, b - t); x.globalCompositeOperation = 'source-over';
  const gr = x.createLinearGradient(l, t, l + (r - l) * 0.35, b); gr.addColorStop(0, 'rgba(255,240,230,0.42)'); gr.addColorStop(0.35, 'rgba(255,240,230,0.04)'); gr.addColorStop(1, 'rgba(6,4,20,0.62)'); x.fillStyle = gr; x.fillRect(l, t, r - l, b - t); x.restore();
  path(); x.strokeStyle = '#0a0812'; x.lineWidth = 2; x.stroke();
  x.beginPath(); x.moveTo(pts[0][0] + 1.5, pts[0][1] + 1.5); x.lineTo(pts[1][0] - 1.5, pts[1][1] + 1.5); x.strokeStyle = 'rgba(255,245,235,0.7)'; x.lineWidth = 1; x.stroke();
};
const SEG = 82; // longueur d'un segment de bras
function giantSprites() {
  if (giantSprites.s) return giantSprites.s;
  const rust = '#ff9a78', steel = '#c8d2ff', dark = '#7a80a8';
  const mirror = (pts, w) => pts.map(([a, b]) => [w - a, b]).reverse();
  const s = {
    torso: mkSprite(170, 136, x => { // centre du noyau en (85, 62)
      plate(x, [[60, 96], [110, 96], [100, 126], [85, 134], [70, 126]], dark); // bassin
      for (let i = 0; i < 4; i++) { x.fillStyle = '#0a0812'; x.fillRect(66 + i * 2, 100 + i * 7, 38 - i * 4, 2); }
      const L = [[14, 14], [70, 6], [62, 60], [66, 104], [40, 92], [20, 52]]; plate(x, L, steel); plate(x, mirror(L, 170), steel, { u: 64 });
      plate(x, [[58, 8], [112, 8], [106, 34], [64, 34]], rust); plate(x, [[64, 88], [106, 88], [100, 108], [70, 108]], rust);
      const R1 = [[18, 60], [38, 60], [48, 88], [34, 84]]; plate(x, R1, dark); plate(x, mirror(R1, 170), dark);
      x.fillStyle = '#0a0812'; x.beginPath(); x.arc(85, 62, 30, 0, 7); x.fill();
      x.strokeStyle = '#8fa0c4'; x.lineWidth = 4; x.beginPath(); x.arc(85, 62, 27, 0, 7); x.stroke(); x.strokeStyle = '#dfe8ff'; x.lineWidth = 1; x.beginPath(); x.arc(85, 62, 28.5, 3.3, 5.2); x.stroke();
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + 0.26; x.fillStyle = '#12141f'; x.fillRect(84 + Math.cos(a) * 27 | 0, 61 + Math.sin(a) * 27 | 0, 2, 2); }
      for (const [a, b] of [[26, 24], [133, 24]]) for (let i = 0; i < 3; i++) { x.fillStyle = i % 2 ? '#1a1424' : '#ffb43d'; x.fillRect(a + i * 4, b, 4, 5); }
    }),
    head: mkSprite(58, 42, x => {
      plate(x, [[2, 4], [12, 12], [12, 26], [4, 20]], rust); plate(x, [[46, 12], [56, 4], [54, 20], [46, 26]], rust);
      plate(x, [[14, 6], [44, 6], [50, 20], [44, 34], [36, 40], [22, 40], [14, 34], [8, 20]], steel); plate(x, [[24, 2], [34, 2], [32, 16], [26, 16]], rust);
      x.fillStyle = '#0a0812'; x.fillRect(12, 18, 34, 8); for (let i = 0; i < 4; i++) x.fillRect(22 + i * 4, 31, 2, 7);
    }),
    shoulder: mkSprite(52, 46, x => { plate(x, [[6, 10], [30, 2], [48, 14], [50, 34], [30, 44], [4, 34]], rust); plate(x, [[12, 16], [30, 10], [42, 18], [42, 28], [28, 36], [12, 30]], steel); x.fillStyle = '#0a0812'; x.fillRect(20, 20, 14, 4); x.fillStyle = '#ffb43d'; x.fillRect(21, 21, 12, 2); }),
    arm: mkSprite(SEG + 10, 24, x => { plate(x, [[4, 6], [SEG + 6, 7], [SEG + 6, 17], [4, 18]], dark); plate(x, [[16, 1], [SEG - 16, 1], [SEG - 10, 22], [10, 22]], steel, { u: 32 }); x.fillStyle = '#0a0812'; for (let i = 0; i < 4; i++) x.fillRect(26 + i * 9, 9, 5, 6); }),
    fore: mkSprite(SEG + 10, 32, x => { plate(x, [[4, 11], [SEG + 6, 11], [SEG + 6, 21], [4, 21]], dark); plate(x, [[20, 3], [SEG - 2, 1], [SEG + 2, 30], [14, 27]], rust); plate(x, [[30, 8], [SEG - 12, 7], [SEG - 10, 18], [26, 17]], steel); x.fillStyle = '#ffb43d'; x.fillRect(34, 22, 26, 2); }),
    fist: mkSprite(52, 46, x => {
      plate(x, [[8, 4], [44, 4], [50, 16], [46, 30], [6, 30], [2, 16]], steel); plate(x, [[14, 1], [38, 1], [36, 14], [16, 14]], rust);
      for (let i = 0; i < 4; i++) plate(x, [[4 + i * 11, 24], [14 + i * 11, 24], [13 + i * 11, 42], [6 + i * 11, 42]], i % 2 ? dark : steel);
      x.fillStyle = '#0a0812'; x.fillRect(20, 17, 12, 5); x.fillStyle = '#ff8a3d'; x.fillRect(21, 18, 10, 3);
    }),
  };
  return giantSprites.s = s;
}
function initGiant(b) {
  b.homeY = 461; b.y = 290; b.open = 0; b.dir = 1; b.rest = 0;
  b.hands = [-1, 1].map(s => ({ s, hp: 90, max: 90, alive: true, hitT: 0, x: b.x + 30 + s * 120, y: 330, w: 44, h: 36, hurts: 0 }));
}
const handBox = h => ({ x: h.x - 22, y: h.y - 18, w: 44, h: 36 });
const coreHot = b => b.open > 0.5;
// cibles touchables du boss : [zone, dégâts, clé pour les tirs perçants]
function bossTargets() {
  const b = boss; if (!b || !b.alive) return [];
  if (LV.boss.kind) return BOSSK[LV.boss.kind].targets(b);
  const core = { box: { x: b.x + 6, y: b.y - 2, w: 48, h: 48 }, key: b, hit: damageBoss };
  return b.hands.filter(h => h.alive).map(h => ({ box: handBox(h), key: h, hit: d => damageHand(h, d) })).concat(core);
}
function damageHand(h, d) {
  const b = boss; if (!h.alive || b.state === 'intro' || b.state === 'dying') return;
  h.hp -= d; h.hitT = 0.06;
  if (h.hp <= 0) {
    h.alive = false; score += 1500; popup(h.x, h.y - 20, 'BRAS DÉTRUIT  +1500', '#ffd36b'); explode(h.x, h.y, 50, true); hitstop = 0.12; vibrate(120);
    for (let i = 0; i < 26; i++) part(h.x + R(-20, 20), h.y + R(-16, 16), R(-180, 180), R(-320, -60), R(0.8, 1.6), ['#465270', '#8fa0c4', '#a86a5a'][i % 3], R(3, 6), false, 700);
    dropPickup(h.x, h.y, 'health'); if (b.cur === h) { b.cur = null; b.state = 'float'; b.st = 0; }
  }
  damageBoss(d * 0.5, true);
}
function damageCoreGiant(d) { return coreHot(boss) ? d : d * 0.35; }
function giantRest(b, rest) { b.state = 'float'; b.st = 0; b.cur = null; b.rest = rest; }
// ---------------------------------------------------------------- boss des secteurs 2 à 4
const bossRest = (b, r) => { b.state = 'float'; b.st = 0; b.step = 0; b.n = 0; b.sub = 0; b.rest = r; };
function pickAttack(b, list) { b.atk++; b.state = list[b.atk % list.length]; b.st = 0; b.n = 0; b.sub = 0; b.step = 0; if (b.state === 'drones' && ents.filter(e => e.alive && (e.type === 'drone' || e.type === 'bomber')).length >= 3) b.state = 'volley'; }
function ringShot(x, y, k, sp, off = 0, col) { for (let i = 0; i < k; i++) { const a = i / k * 6.2832 + off; ebul.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3, dmg: 12, life: 4, col }); } AU.sfx.laser(); }
function rayLen(x, y, a, max = 460) { let l = 16; const c = Math.cos(a), s = Math.sin(a); while (l < max && !solidPt(x + c * l, y + s * l)) l += 4; return l; }
function rayHurt(x, y, a, len, half, dmg) { const dx = P.x + 6 - x, dy = P.y + P.h / 2 - y, c = Math.cos(a), s = Math.sin(a), k = dx * c + dy * s; if (k > 0 && k < len + 8 && Math.abs(dy * c - dx * s) < half) hurtPlayer(dmg, x); }
function drawRay(x, y, a, l, w, cols, cx, cy) { const c = Math.cos(a), s = Math.sin(a); [[w + 6, 0.45, cols[0]], [w, 1, cols[1]], [w * 0.4, 1, '#ffffff']].forEach(([lw, al, col]) => { g.globalAlpha = al; g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(x - cx, y - cy); g.lineTo(x + c * l - cx, y + s * l - cy); g.stroke(); }); g.globalAlpha = 1; for (let q = 16; q < l; q += 30) glowAt(x + c * q, y + s * q, 60, cols[0], 0.5); glowAt(x + c * l, y + s * l, 80, cols[1], 0.9); }
const warnBox = (x, y, w, h, cx, cy, col = '255,61,106') => { g.fillStyle = `rgba(${col},${Math.floor(clock * 12) % 2 ? 0.32 : 0.12})`; g.fillRect(x - cx, y - cy, w, h); };
const putSpr = (s, x, y, wh, a, cx, cy, sx = 1, sy = 1) => { g.save(); g.translate(Math.round(x - cx), Math.round(y - cy)); if (a) g.rotate(a); if (sx !== 1 || sy !== 1) g.scale(sx, sy); g.drawImage(wh ? s.wh : s.c, -s.w / 2, -s.h / 2); g.restore(); };
function hitPart(h, d, label) { // partie destructible commune : crédite aussi le boss de la moitié des dégâts
  const b = boss; if (!h.alive || b.state === 'intro' || b.state === 'dying') return; h.hp -= d; h.hitT = 0.06;
  if (h.hp <= 0) { h.alive = false; score += 1000; popup(h.x, h.y - 16, label + '  +1000', '#ffd36b'); explode(h.x, h.y, 34, true); hitstop = 0.08; vibrate(80); for (let i = 0; i < 18; i++) part(h.x, h.y, R(-180, 180), R(-280, -40), R(0.7, 1.4), i % 2 ? LV.boss.eye[0] : '#8fa0c4', R(2, 5), false, 700); if (!b.gift) { b.gift = 1; dropPickup(clamp(h.x, (ARENA + 2) * T, (ARENA + 23) * T), Math.min(h.y, 36 * T), 'health'); } }
  damageBoss(d * 0.5, true);
}
function bossDeath(b, x, y, spread) { // agonie commune, renvoie vrai à la fin
  if (Math.random() < 0.35) explode(x + R(-spread, spread), y + R(-40, 40), 9); flash = Math.max(flash, 0.04); if (b.st < 2.8) return;
  for (let i = 0; i < 6; i++) explode(x + R(-spread, spread), y + R(-40, 40), 30, i === 0); for (let i = 0; i < 90; i++) part(x + R(-spread, spread), y + R(-40, 40), R(-280, 280), R(-420, -40), R(0.9, 2), [LV.boss.eye[0], '#8fa0c4', LV.boss.hull[0], '#ffffff'][i % 4], R(3, 6), i % 4 === 0, 700);
  flash = 1; addShake(14); b.alive = false; score += 10000; popup(x, y, '10000', '#ffd36b'); winT = 2.2;
}
const bossSpr = {};
const BOSSK = {
  // ------ Reine abyssale : une méduse géante qui inonde l'arène puis l'électrifie
  queen: {
    init(b) { b.y = 230; b.homeY = 468; b.sq = 0; b.cols = []; b.shock = 0; flood = null; b.parts = [-1.5, -0.5, 0.5, 1.5].map((s, i) => ({ s, i, hp: 55, max: 55, alive: true, hitT: 0, x: b.x + 30 + s * 30, y: 300 })); },
    spr() {
      return bossSpr.queen ||= {
        bell: mkSprite(132, 78, x => { const p = () => { x.beginPath(); x.moveTo(4, 62); x.bezierCurveTo(2, -16, 130, -16, 128, 62); for (let i = 0; i < 6; i++) x.quadraticCurveTo(128 - i * 20.7 - 10, i % 2 ? 60 : 78, 128 - (i + 1) * 20.7, 62); x.closePath(); }; p(); const gr = x.createRadialGradient(46, 18, 4, 66, 50, 74); gr.addColorStop(0, '#f4fffb'); gr.addColorStop(0.25, '#9af0e0'); gr.addColorStop(0.6, '#2f9ab0'); gr.addColorStop(1, '#123a70'); x.fillStyle = gr; x.fill(); x.save(); x.clip(); x.lineWidth = 2; for (let i = 0; i < 7; i++) { x.strokeStyle = i % 2 ? 'rgba(255,150,190,0.55)' : 'rgba(10,40,90,0.4)'; x.beginPath(); x.moveTo(66, 0); x.quadraticCurveTo(66 + (i - 3) * 24, 14, 66 + (i - 3) * 20, 70); x.stroke(); } x.fillStyle = 'rgba(255,220,150,0.9)'; for (let i = 0; i < 9; i++) x.fillRect(18 + i * 12, 50 - Math.sin(i / 8 * 3.14) * 9, 4, 3); x.restore(); p(); x.strokeStyle = '#06182c'; x.lineWidth = 2.5; x.stroke(); plate(x, [[48, 3], [84, 3], [78, 13], [54, 13]], '#ffd890'); plate(x, [[30, 14], [46, 6], [48, 14], [34, 24]], '#d8b878'); plate(x, [[86, 6], [102, 14], [98, 24], [84, 14]], '#a88a58'); }),
        tip: mkSprite(34, 38, x => { plate(x, [[17, 1], [29, 10], [31, 22], [17, 37], [3, 22], [5, 10]], '#ffd890'); x.fillStyle = '#06182c'; x.beginPath(); x.arc(17, 17, 8, 0, 7); x.fill(); }),
      };
    },
    targets(b) { return b.parts.filter(h => h.alive).map(h => ({ box: { x: h.x - 14, y: h.y - 16, w: 28, h: 32 }, key: h, hit: d => hitPart(h, d, 'TENTACULE BRISÉ') })).concat([{ box: { x: b.x - 18, y: b.y - 20, w: 96, h: 66 }, key: b, hit: damageBoss }]); },
    update(b, dt) {
      const aL = ARENA * T, fl = 38 * T, hot = b.phase === 2, fast = hot ? 1.25 : 1, px = P.x + 6, live = b.parts.filter(h => h.alive); let X = b.x + 30, Y = b.y + 22, tx = aL + 200 + Math.sin(b.t * 0.55 * fast) * 110, ty = b.homeY + Math.sin(b.t * 1.5) * 14, k = 2.6, open = b.rest > 0 || b.state === 'flood' ? 1 : 0, level = null; b.shock = Math.max(0, b.shock - dt);
      switch (b.state) {
        case 'intro': tx = aL + 200; ty = b.homeY; if (b.st > 2.6) bossRest(b, 0); break;
        case 'float': if (b.st > (hot ? 0.8 : 1.2) && b.rest <= 0) { pickAttack(b, hot ? ['flood', 'bolts', 'crush', 'bubbles', 'ring', 'crush', 'jellies'] : ['bolts', 'crush', 'bubbles', 'flood', 'ring']); if (b.state === 'flood') { AU.sfx.warn(); showBanner('L\'EAU MONTE !', 1.6, 'Réfugiez-vous sur une plateforme'); } } break;
        case 'bolts': // éclairs verticaux sous les tentacules : d'abord un avertissement
          if (b.step === 0) { b.step = 1; b.st = 0; AU.sfx.warn(); const o = [0, 90, -90, 170, -170].slice(0, Math.max(2, Math.min(live.length + 1, hot ? 5 : 3))); b.cols = o.map(q => clamp(px + q, aL + 22, aL + 378)); }
          if (b.st > 0.95 / fast && b.step === 1) { b.step = 2; AU.sfx.laser(); addShake(4); } if (b.step === 2) { for (const x of b.cols) if (Math.abs(px - x) < 17) hurtPlayer(14, x); if (b.st > 0.95 / fast + 0.35) { b.step = 0; b.cols = []; if (++b.n > (hot ? 3 : 2)) bossRest(b, 1.1); } } break;
        case 'crush': // se place au-dessus du héros et s'abat
          if (b.step === 0) { tx = clamp(px, aL + 60, aL + 340); ty = 456; k = 6; b.mark = X; if (b.st > 1 / fast) { b.step = 1; b.fall = 0; } }
          else if (b.step === 1) { k = 0; b.fall += 1500 * dt; b.y += b.fall * dt; if (b.y + 22 > fl - 42) { b.y = fl - 64; b.step = 2; b.st = 0; addShake(10); AU.sfx.slam(); for (const d of [-1, 1]) ents.push({ type: 'wave', x: X - 9 + d * 54, y: fl - 14, w: 18, h: 14, vx: d * 170 * fast, life: 1.2, alive: true, t: 0, hitT: 0, dmg: 14, hp: 1 }); } }
          else { k = 0; open = 1; if (b.st > 1.5) { if (++b.n < (hot ? 2 : 1)) { b.step = 0; b.st = 0; } else bossRest(b, 0.5); } } break;
        case 'bubbles': // bulles explosives qui montent du sol, avec des couloirs libres
          b.sub -= dt; if (b.sub <= 0) { b.sub = 0.95 / fast; const o = b.n % 2; for (let i = 0; i < 6; i++) ebul.push({ x: aL + 24 + (i + o * 0.5) * 66, y: fl - 5, vx: 0, vy: -20, grav: -85, r: 5, dmg: 12, life: 3.2, col: '#8fe8ff' }); AU.sfx.shot(); if (++b.n > (hot ? 6 : 4)) bossRest(b, 1.2); } break;
        case 'ring': b.sub -= dt; if (b.st > 0.5 && b.sub <= 0) { b.sub = 0.5; ringShot(X, Y + 20, 13, 105, ++b.n * 0.22, '#ffb0d0'); if (b.n > 3) bossRest(b, 1.5); } break;
        case 'flood': // l'eau monte, puis la décharge : il faut être hors de l'eau
          tx = aL + 200; ty = 460; level = fl - 3.2 * T; if (b.st > 3.4 && b.step === 0) { b.step = 1; AU.sfx.warn(); popup(px, P.y - 14, 'DÉCHARGE !', '#ffd36b'); } if (b.st > 4.6 / Math.sqrt(fast) && b.step === 1) { b.step = 2; b.shock = 0.7; AU.sfx.nova(); addShake(9); flash = 0.3; } if (b.shock > 0 && P.wet) hurtPlayer(26, X); if (b.st > 6) { level = null; bossRest(b, 1.8); } break;
        case 'jellies': if (b.st > 0.4 && b.n < 2) { b.n++; const j = makeEnt('jelly', 0, 0, {}); j.x = X + (b.n === 1 ? -90 : 80); j.y = j.hy = 480; j.summon = true; ents.push(j); spark(j.x + 8, j.y + 8, '#ffb0d0', 10); } if (b.st > 1) bossRest(b, 0.6); break;
        case 'dying': k = 0; b.y += 10 * dt; b.cols = []; bossDeath(b, X, Y, 60); for (const h of b.parts) h.alive = h.alive && b.st < 0.5 + h.i * 0.3; for (const e of ents) if (e.type === 'jelly') e.alive = false; break;
      }
      if (b.state !== 'bolts') b.cols = [];
      if (b.alive && level !== null) flood = Math.max(level, (flood ?? fl) - 42 * dt); else if (flood !== null && (flood += 60 * dt) >= fl) flood = null;
      if (k) { b.x += (tx - 30 - b.x) * Math.min(1, k * dt); b.y += (ty - 22 - b.y) * Math.min(1, k * dt); } X = b.x + 30; Y = b.y + 22; b.open += clamp(open - b.open, -4 * dt, 4 * dt); b.sq = Math.sin(b.t * (hot ? 5 : 3.4));
      for (const h of b.parts) { const gx = X + h.s * 32 + Math.sin(b.t * 1.7 + h.i * 1.3) * 14, gy = Math.min(fl - 18, Y + 62 + Math.cos(b.t * 1.3 + h.i * 2) * 14 + (h.i % 3 ? 14 : 0)); h.x += (gx - h.x) * Math.min(1, 5 * dt); h.y += (gy - h.y) * Math.min(1, 6 * dt); h.hitT = Math.max(0, h.hitT - dt); }
      if (b.state !== 'dying' && b.state !== 'intro' && !P.dead && Math.abs(px - X) < 50 && Math.abs(P.y + P.h / 2 - Y) < 34) hurtPlayer(18, X);
    },
    draw(b, cx, cy) {
      const S0 = this.spr(), hot = b.phase === 2, col = hot ? '#ff6a9a' : '#6ff0e0', X = b.x + 30 + (b.state === 'dying' ? R(-2, 2) : 0), Y = b.y + 22, wh = b.hitT > 0.035, fl = 38 * T;
      if (b.state === 'crush' && b.step === 0) warnBox(X - 50, Y + 40, 100, fl - Y - 40, cx, cy);
      for (const x of b.cols) if (b.step === 1) { warnBox(x - 18, 25 * T, 36, 13 * T, cx, cy); g.fillStyle = '#ffd36b'; g.fillRect(x - 18 - cx, fl - 2 - cy, 36, 2); } else for (let q = 0; q < 3; q++) { g.strokeStyle = q ? '#ffffff' : '#6ff0ff'; g.lineWidth = q ? 1.5 : 6; g.globalAlpha = q ? 1 : 0.6; g.beginPath(); g.moveTo(x - cx, 25 * T - cy); for (let y = 25 * T + 14; y < fl; y += 14) g.lineTo(x + R(-11, 11) - cx, y - cy); g.lineTo(x - cx, fl - cy); g.stroke(); g.globalAlpha = 1; glowAt(x, 26 * T + q * 90, 80, '#6ff0ff', 0.7); }
      for (const h of b.parts) { if (!h.alive) continue; const x0 = X + h.s * 27, y0 = Y + 24, mx = (x0 + h.x) / 2 + Math.sin(b.t * 2.3 + h.i) * 15, my = (y0 + h.y) / 2; for (const [w, c] of [[9, '#06182c'], [6.5, '#2f8aa8'], [2.5, '#a8f8ec']]) { g.strokeStyle = h.hitT > 0.035 ? '#fff' : c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0 - cx, y0 - cy); g.quadraticCurveTo(mx - cx, my - cy, h.x - cx, h.y - cy); g.stroke(); } g.lineCap = 'butt'; }
      for (let i = 0; i < 9; i++) { const a = X - 44 + i * 11, l = 26 + (i % 3) * 9; g.strokeStyle = i % 2 ? 'rgba(255,170,200,0.75)' : 'rgba(150,250,235,0.7)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(a - cx, Y + 24 - cy); g.quadraticCurveTo(a + Math.sin(b.t * 3 + i) * 8 - cx, Y + 24 + l * 0.5 - cy, a + Math.sin(b.t * 3 + i + 1) * 10 - cx, Y + 24 + l - cy); g.stroke(); }
      const ex = X - cx, ey = Y + 20 - cy, r = 13 + b.open * 5; g.fillStyle = '#06182c'; g.beginPath(); g.ellipse(ex, ey, r + 4, r + 2, 0, 0, 7); g.fill(); const gr = g.createRadialGradient(ex, ey, 1, ex, ey, r); gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, b.open > 0.5 ? '#ffe6a0' : '#8ab0b8'); gr.addColorStop(1, b.open > 0.5 ? '#ff6a5a' : '#1a4a68'); g.fillStyle = gr; g.beginPath(); g.ellipse(ex, ey, r, r - 1, 0, 0, 7); g.fill();
      putSpr(S0.bell, X, Y - 10 - b.open * 5, wh, 0, cx, cy, 1 - b.sq * 0.05, 1 + b.sq * 0.06);
      for (const h of b.parts) if (h.alive) { putSpr(S0.tip, h.x, h.y, h.hitT > 0.035, Math.sin(b.t * 2 + h.i) * 0.2, cx, cy); g.fillStyle = col; g.beginPath(); g.arc(h.x - cx, h.y - 2 - cy, 5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(h.x - 1 - cx | 0, h.y - 3 - cy | 0, 3, 3); glowAt(h.x, h.y, 34, col, 0.7); if (h.hp < h.max) { g.fillStyle = '#06182c'; g.fillRect(h.x - 15 - cx | 0, h.y - 25 - cy | 0, 30, 4); g.fillStyle = '#ffd36b'; g.fillRect(h.x - 14 - cx | 0, h.y - 24 - cy | 0, 28 * h.hp / h.max, 2); } }
      glowAt(X, Y, 100 + b.open * 40, col, 0.55); if (b.open > 0.4) glowAt(X, Y + 20, 60, '#ffd36b', 0.8 * b.open);
      if (b.shock > 0 && flood !== null) { g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; for (let q = 0; q < 4; q++) { const y = flood + 6 + q * 13; g.beginPath(); g.moveTo(ARENA * T - cx, y - cy); for (let x = ARENA * T; x < (ARENA + 25) * T; x += 16) g.lineTo(x - cx, y + R(-7, 7) - cy); g.stroke(); } for (let i = 0; i < 5; i++) glowAt(ARENA * T + 40 + i * 80, flood + 25, 90, '#6ff0ff', 0.8); }
      else if (b.state === 'flood' && b.step === 1 && flood !== null) warnBox(ARENA * T, flood, 400, fl - flood, cx, cy, '255,211,107');
    },
  },
  // ------ Léviathan : cuirassé spatial, deux tourelles et deux hangars autour d'un canon central
  dread: {
    init(b) { b.x = (ARENA + 34) * T; b.y = 490; b.beam = 0; b.aimY = 0; b.parts = [['TOURELLE DÉTRUITE', -34, -62, 70], ['TOURELLE DÉTRUITE', -34, 62, 70], ['HANGAR DÉTRUIT', 34, -40, 90], ['HANGAR DÉTRUIT', 34, 40, 90]].map(([n, dx, dy, hp], i) => ({ n, dx, dy, i, hp, max: hp, alive: true, hitT: 0, a: Math.PI, x: b.x + dx, y: b.y + dy })); },
    spr() {
      return bossSpr.dread ||= {
        hull: mkSprite(190, 150, c => {
          plate(c, [[60, 22], [150, 6], [186, 30], [120, 44], [70, 42]], '#a894f0'); plate(c, [[60, 128], [150, 144], [186, 120], [120, 106], [70, 108]], '#7a66c8');
          plate(c, [[22, 62], [70, 34], [160, 38], [184, 62], [184, 88], [160, 112], [70, 116], [22, 88]], '#f0e8ff'); plate(c, [[4, 60], [44, 54], [52, 66], [8, 70]], '#d0dcff'); plate(c, [[4, 90], [44, 96], [52, 84], [8, 80]], '#a0b0e0');
          plate(c, [[92, 50], [156, 52], [172, 75], [156, 98], [92, 100], [80, 75]], '#a08cf0'); for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { c.fillStyle = '#120c24'; c.fillRect(98 + i * 10, 58 + r * 14, 6, 6); c.fillStyle = (i + r) % 3 ? '#ffd36b' : '#ff6a9a'; c.fillRect(99 + i * 10, 59 + r * 14, 4, 4); }
          c.fillStyle = '#ff8a3d'; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(74 + i * 14, 40); c.lineTo(81 + i * 14, 40); c.lineTo(77 + i * 14, 47); c.lineTo(70 + i * 14, 47); c.fill(); }
          c.fillStyle = '#120c24'; c.beginPath(); c.arc(44, 75, 21, 0, 7); c.fill(); c.strokeStyle = '#c8b8ff'; c.lineWidth = 2; c.beginPath(); c.arc(44, 75, 20, 2, 5.6); c.stroke();
        }),
        tur: mkSprite(40, 34, c => { plate(c, [[6, 10], [16, 2], [32, 4], [38, 17], [32, 30], [16, 32], [6, 24]], '#ffb07a'); c.fillStyle = '#1a0c18'; c.beginPath(); c.arc(21, 17, 7, 0, 7); c.fill(); }),
        bay: mkSprite(50, 32, c => { plate(c, [[2, 8], [12, 2], [46, 4], [48, 28], [12, 30], [2, 24]], '#8fa0e0'); c.fillStyle = '#0a0818'; c.fillRect(6, 9, 26, 14); c.fillStyle = '#ffb43d'; for (let i = 0; i < 3; i++) c.fillRect(8 + i * 8, 20, 5, 2); }),
        flap: mkSprite(26, 22, c => plate(c, [[2, 20], [6, 5], [20, 1], [25, 20]], '#c0b0ff')),
      };
    },
    targets(b) { return b.parts.filter(h => h.alive).map(h => ({ box: { x: h.x - 19, y: h.y - 15, w: 38, h: 30 }, key: h, hit: d => hitPart(h, d, h.n) })).concat([{ box: { x: b.x + 30 - 70, y: b.y + 22 - 24, w: 128, h: 48 }, key: b, hit: damageBoss }]); },
    update(b, dt) {
      const aL = ARENA * T, hot = b.phase === 2, fast = hot ? 1.25 : 1, px = P.x + 6, py = P.y + 6, mid = 517, X0 = aL + 318; let X = b.x + 30, Y = b.y + 22, tx = X0 + Math.sin(b.t * 0.7) * 12, ty = mid + Math.sin(b.t * 0.8 * fast) * 40, k = 2.4, open = b.rest > 0 ? 1 : 0;
      const guns = b.parts.filter(h => h.alive && h.i < 2), bays = b.parts.filter(h => h.alive && h.i > 1), shot = (x, y, a, sp, o) => ebul.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3, dmg: 12, life: 5, ...o });
      switch (b.state) {
        case 'intro': k = 1.4; if (b.st > 2.6) bossRest(b, 0); break;
        case 'float': if (b.st > (hot ? 0.6 : 1) && b.rest <= 0) pickAttack(b, hot ? ['lance', 'swarm', 'ram', 'spiral', 'wall', 'salvo'] : ['salvo', 'lance', 'swarm', 'wall', 'ram']); break;
        case 'salvo': b.sub -= dt; if (b.sub <= 0 && b.st > 0.4) { b.sub = b.n % 3 === 2 ? 0.8 : 0.16; const src = guns.length ? guns : [{ x: X - 60, y: Y }]; for (const h of src) shot(h.x - 16, h.y, Math.atan2(py - h.y, px - h.x), 165); AU.sfx.shot(); if (++b.n >= (hot ? 15 : 12)) bossRest(b, 1.5); } break;
        case 'lance': // le canon se cale sur le vaisseau, prévient, puis tire droit devant
          k = b.step ? 0 : 3; if (b.step === 0) { ty = clamp(py, mid - 62, mid + 62); if (b.st > 1) { b.step = 1; b.st = 0; AU.sfx.warn(); } }
          else if (b.step === 1) { if (b.st > 0.75 / fast) { b.step = 2; b.st = 0; AU.sfx.nova(); addShake(6); } }
          else { open = 1; if (hot) b.y += Math.sin(b.st * 5) * 34 * dt; if (px < X - 40 && Math.abs(py - Y) < 19) hurtPlayer(22, X); if (b.st > 1.2) { b.step = 0; b.st = 0; if (++b.n > (hot ? 2 : 1)) bossRest(b, 1.4); } } break;
        case 'wall': b.sub -= dt; ty = mid; if (b.sub <= 0) { b.sub = 1.25 / fast; const gap = clamp(py + R(-50, 50), mid - 72, mid + 72); for (let y = mid - 104; y <= mid + 100; y += 13) if (Math.abs(y - gap) > 25) shot(X - 64, y, Math.PI, 105 * fast, { col: '#ffb0d0' }); AU.sfx.laser(); if (++b.n > (hot ? 5 : 4)) bossRest(b, 1.7); } break;
        case 'swarm': if (b.st > 0.4 && b.n === 0) { b.n = 1; const src = bays.length ? bays : [{ x: X, y: Y }]; src.forEach((h, q) => { for (let i = 0; i < (hot ? 5 : 4); i++) { const m = makeEnt('wing', 0, 0, { am: 46, ph: -i * 0.5 + q * 3.1, gun: i === 1 }); m.x = h.x + 10 + i * 24; m.y = m.hy = h.y; m.hp = 4; m.summon = true; ents.push(m); } }); AU.sfx.warn(); } if (b.st > 2.6) bossRest(b, 1.2); break;
        case 'spiral': b.sub -= dt; if (b.st > 0.5 && b.sub <= 0) { b.sub = 0.13; for (const s of [0, 2.094, 4.189]) shot(X - 48, Y, b.n * 0.21 + s, 100, { col: '#c9a0ff' }); if (++b.n > 26) bossRest(b, 1.8); } break;
        case 'ram': // recule, prévient, traverse l'arène, puis revient à découvert
          if (b.step === 0) { tx = X0 + 30; ty = clamp(py, mid - 46, mid + 46); if (b.st > 0.7) { b.step = 1; b.st = 0; AU.sfx.warn(); } } else if (b.step === 1) { k = 0; if (b.st > 0.8 / fast) { b.step = 2; b.st = 0; AU.sfx.slam(); addShake(7); } }
          else if (b.step === 2) { k = 0; b.x -= 520 * dt; if (b.x + 30 < aL + 90) { b.step = 3; b.st = 0; addShake(9); } } else { open = 1; k = 1.1; tx = X0; ty = Y; if (b.st > 2.4) bossRest(b, 0.6); } break;
        case 'dying': k = 0; b.y += 9 * dt; bossDeath(b, X, Y, 80); for (const h of b.parts) h.alive = h.alive && b.st < 0.4 + h.i * 0.35; for (const e of ents) if (e.type === 'wing') e.alive = false; break;
      }
      if (k) { b.x += (tx - 30 - b.x) * Math.min(1, k * dt); b.y += (ty - 22 - b.y) * Math.min(1, k * dt); } X = b.x + 30; Y = b.y + 22; b.open += clamp(open - b.open, -4 * dt, 4 * dt);
      for (const h of b.parts) { h.x = X + h.dx; h.y = Y + h.dy; h.hitT = Math.max(0, h.hitT - dt); if (h.i < 2) { let d = Math.atan2(py - h.y, px - h.x) - h.a; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; h.a += clamp(d, -3 * dt, 3 * dt); } }
      if (b.state !== 'dying' && b.state !== 'intro' && !P.dead && ((Math.abs(px - X) < 72 && Math.abs(py - Y) < 34) || b.parts.some(h => h.alive && Math.abs(px - h.x) < 20 && Math.abs(py - h.y) < 18))) hurtPlayer(20, X);
    },
    draw(b, cx, cy) {
      const Q = this.spr(), hot = b.phase === 2, col = hot ? '#ff4f6a' : '#c07bff', X = b.x + 30 + (b.state === 'dying' ? R(-2, 2) : 0), Y = b.y + 22, wh = b.hitT > 0.035, aL = ARENA * T, L = 26 + Math.sin(clock * 40) * 4;
      if (b.state === 'ram' && b.step === 1) warnBox(aL, Y - 78, X - aL, 156, cx, cy); if (b.state === 'lance' && b.step === 1) warnBox(aL, Y - 15, X - 60 - aL, 30, cx, cy);
      for (const dy of [-26, 0, 26]) { for (const [k, c] of [[1, '#7a3aff'], [0.6, '#ff9af0'], [0.3, '#ffffff']]) { g.fillStyle = c; g.beginPath(); g.moveTo(X + 86 - cx, Y + dy - 7 * k - cy); g.lineTo(X + 86 + L * k - cx, Y + dy - cy); g.lineTo(X + 86 - cx, Y + dy + 7 * k - cy); g.fill(); } glowAt(X + 94, Y + dy, 50, '#a04aff', 0.7); }
      putSpr(Q.hull, X, Y, wh, 0, cx, cy);
      const ex = X - 51 - cx, ey = Y - cy, r = 8 + b.open * 7, gr = g.createRadialGradient(ex, ey, 1, ex, ey, r + 3); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.4, b.open > 0.5 ? '#ffe6a0' : col); gr.addColorStop(1, b.open > 0.5 ? '#ff5a3a' : '#2a1450'); g.fillStyle = gr; g.beginPath(); g.arc(ex, ey, r + 3, 0, 7); g.fill();
      putSpr(Q.flap, X - 52, Y - 9 - b.open * 13, wh, 0, cx, cy); putSpr(Q.flap, X - 52, Y + 9 + b.open * 13, wh, 0, cx, cy, 1, -1); glowAt(X - 51, Y, 50 + b.open * 60, b.open > 0.5 ? '#ffb43d' : col, 0.6 + 0.4 * b.open);
      for (const h of b.parts) { if (!h.alive) { if (Math.random() < 0.12) part(h.x, h.y, R(-10, 30), R(-40, -10), 0.6, '#6a5a7a', R(2, 4)); continue; } const w2 = h.hitT > 0.035;
        if (h.i < 2) { for (const [w, c, l] of [[9, '#120b1c', 27], [6, '#8fa0c4', 26], [2, '#e8f0ff', 26]]) { g.strokeStyle = w2 ? '#fff' : c; g.lineWidth = w; g.beginPath(); g.moveTo(h.x - cx, h.y - cy); g.lineTo(h.x + Math.cos(h.a) * l - cx, h.y + Math.sin(h.a) * l - cy); g.stroke(); } putSpr(Q.tur, h.x, h.y, w2, 0, cx, cy); g.fillStyle = col; g.beginPath(); g.arc(h.x + 1 - cx, h.y - cy, 4.5, 0, 7); g.fill(); glowAt(h.x, h.y, 34, col, 0.7); }
        else { putSpr(Q.bay, h.x, h.y, w2, 0, cx, cy); glowAt(h.x - 6, h.y, 36, '#ffb43d', 0.5); }
        if (h.hp < h.max) { g.fillStyle = '#120b1c'; g.fillRect(h.x - 15 - cx | 0, h.y - 24 - cy | 0, 30, 4); g.fillStyle = '#ffd36b'; g.fillRect(h.x - 14 - cx | 0, h.y - 23 - cy | 0, 28 * h.hp / h.max, 2); } }
      if (b.state === 'lance' && b.step === 2) drawRay(X - 60, Y, Math.PI, X - 60 - aL + 20, 24 + Math.sin(clock * 50) * 3, ['#a04aff', '#ff9af0'], cx, cy);
    },
  },
  // ------ Sentinelle Cryo : un serpent de glace qui nage dans l'arène et plonge sous le sol
  wyrm: {
    init(b) { b.vx = 0; b.vy = 0; b.y = 26 * T; b.x = (ARENA + 20) * T; b.ang = Math.PI; b.trail = []; b.N = 15; for (let i = 0; i < 400; i++) b.trail.push([b.x + 30 + i * 2, b.y + 22]); b.parts = [3, 6, 9, 12].map(i => ({ i, hp: 42, max: 42, alive: true, hitT: 0, x: 0, y: -99 })); },
    spr() {
      return bossSpr.wyrm ||= {
        head: mkSprite(66, 46, x => { plate(x, [[2, 18], [20, 6], [44, 8], [64, 20], [60, 25], [30, 26], [4, 28]], '#bfe4ff'); plate(x, [[8, 12], [0, 1], [24, 8]], '#ffffff'); plate(x, [[22, 8], [20, 0], [38, 9]], '#ffffff'); x.fillStyle = '#071226'; x.fillRect(36, 13, 13, 6); x.fillStyle = '#e8fbff'; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(30 + i * 5, 25); x.lineTo(33 + i * 5, 25); x.lineTo(31.5 + i * 5, 30); x.fill(); } }),
        jaw: mkSprite(44, 20, x => { plate(x, [[2, 4], [40, 5], [36, 11], [14, 16], [4, 12]], '#7fb4e0'); x.fillStyle = '#e8fbff'; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(16 + i * 5, 5); x.lineTo(19 + i * 5, 5); x.lineTo(17.5 + i * 5, 0); x.fill(); } }),
        seg: mkSprite(34, 36, x => { plate(x, [[4, 8], [17, 2], [30, 8], [32, 20], [26, 32], [8, 32], [2, 20]], '#a8d4f4'); plate(x, [[8, 22], [26, 22], [22, 32], [12, 32]], '#e8fbff'); x.fillStyle = '#071226'; x.fillRect(9, 14, 16, 2); x.fillStyle = '#7fd8ff'; x.fillRect(10, 14, 14, 1); }),
        fin: mkSprite(26, 30, x => { for (const [a, h, w] of [[6, 16, 7], [13, 28, 9], [20, 18, 7]]) { x.fillStyle = '#1c4a7a'; x.beginPath(); x.moveTo(a - w / 2 - 1, 30); x.lineTo(a, 30 - h); x.lineTo(a + w / 2 + 1, 30); x.fill(); x.fillStyle = '#7fd8ff'; x.beginPath(); x.moveTo(a - w / 2, 30); x.lineTo(a, 32 - h); x.lineTo(a, 30); x.fill(); x.fillStyle = '#e8fbff'; x.fillRect(a - 1, 34 - h, 1, h - 6); } }),
      };
    },
    targets(b) { return b.parts.filter(h => h.alive && h.y < 38 * T).map(h => ({ box: { x: h.x - 12, y: h.y - 14, w: 24, h: 28 }, key: h, hit: d => hitPart(h, d, 'CRISTAL BRISÉ') })).concat(b.y + 22 < 38 * T + 6 ? [{ box: { x: b.x + 8, y: b.y + 2, w: 44, h: 40 }, key: b, hit: damageBoss }] : []); },
    update(b, dt) {
      const aL = ARENA * T, aR = aL + 400, fl = 38 * T, fast = b.phase === 2 ? 1.3 : 1, px = P.x + 6, py = P.y + 10; let X = b.x + 30, Y = b.y + 22, tx = null, ty, k = 3.2;
      const swim = () => { tx = aL + 200 + Math.sin(b.t * 0.9 * fast) * 150; ty = 478 + Math.sin(b.t * 1.8 * fast) * 36; };
      const live = b.parts.filter(h => h.alive); let open = b.rest > 0 || b.state === 'breath' || b.state === 'ring' ? 1 : 0;
      switch (b.state) {
        case 'intro': swim(); if (b.st > 2.4) bossRest(b, 0); break;
        case 'float': swim(); if (b.st > (b.phase === 2 ? 1 : 1.5) && b.rest <= 0) { b.look = b.ang; pickAttack(b, b.phase === 2 ? ['dive', 'breath', 'spikes', 'dive', 'icefall', 'ring'] : ['dive', 'breath', 'spikes', 'icefall']); if (b.state === 'spikes' && !live.length) b.state = 'ring'; AU.sfx.warn(); b.side = px > aL + 200 ? -1 : 1; } break;
        case 'dive': // plonge, puis jaillit sous le joueur
          if (b.step === 0) { tx = clamp(px, aL + 40, aR - 40); ty = 432; k = 5; b.mark = X; if (b.st > 0.95 / fast) { b.step = 1; b.vx = 0; b.vy = 300; } }
          else if (b.step === 1) { b.vy += 1200 * dt; b.vx = 0; if (Y > fl + 70) { b.step = 2; b.st = 0; addShake(9); AU.sfx.slam(); b.mark = clamp(px, aL + 60, aR - 60); } }
          else if (b.step === 2) { b.vx = 0; b.vy = 0; if (b.st < 0.35) b.mark += (clamp(px, aL + 60, aR - 60) - b.mark) * Math.min(1, 9 * dt); if (Math.random() < 0.8) part(b.mark + R(-22, 22), fl, R(-50, 50), R(-190, -40), 0.5, '#e8fbff', 2, true, 500); addShake(0.7); if (b.st > 0.95 / fast) { b.step = 3; b.x = b.mark - 30; b.y = fl + 48; b.vy = -600; b.vx = (b.mark > aL + 200 ? -1 : 1) * 95; b.n++; AU.sfx.slam(); addShake(8); for (let i = 0; i < 26; i++) part(b.mark + R(-20, 20), fl, R(-220, 220), R(-360, -60), 0.8, i % 2 ? '#bfe8ff' : '#7ab0d8', 3, false, 700); } }
          else { b.vy += 950 * dt; if (Y > fl + 70 && b.vy > 0) { if (b.n < (b.phase === 2 ? 3 : 2)) { b.step = 2; b.st = 0; } else { b.step = 4; b.x = (px > aL + 200 ? aL + 40 : aR - 40) - 30; b.y = fl + 50; b.st = 0; } } if (b.step === 4) { b.vy = -330; b.vx = 0; } if (b.step === 4 && Y < 500) bossRest(b, 1.5); } break;
        case 'breath': // se poste sur un côté et souffle un cône glacé
          tx = b.side > 0 ? aL + 330 : aL + 70; ty = 500; k = 4; b.look = b.side > 0 ? Math.PI : 0;
          if (b.st > 1 && b.st < 2.7) { b.sub -= dt; b.look = b.side > 0 ? Math.PI - clamp(Math.atan2(py - Y, X - px), -0.2, 0.8) : clamp(Math.atan2(py - Y, px - X), -0.2, 0.8); if (b.sub <= 0) { b.sub = 0.085; const q = b.look + R(-0.22, 0.22), v = R(130, 180); ebul.push({ x: X + Math.cos(b.look) * 30, y: Y + Math.sin(b.look) * 30, vx: Math.cos(q) * v, vy: Math.sin(q) * v, r: 3, dmg: 9, life: 1.5, col: '#7fd8ff' }); if (Math.random() < 0.4) AU.sfx.hit(); } }
          if (b.st > 2.9) bossRest(b, 1.4); break;
        case 'spikes': swim(); b.sub -= dt; if (b.st > 0.5 && b.sub <= 0) { b.sub = 0.3 / fast; const h = live[b.n % Math.max(1, live.length)]; if (h && h.y < fl) { shootAt(h.x, h.y - 10, 165 * fast, 0, 12); ebul[ebul.length - 1].col = '#bfe8ff'; AU.sfx.shot(); } if (++b.n > (b.phase === 2 ? 11 : 8)) bossRest(b, 0.8); } break;
        case 'ring': tx = aL + 200; ty = 480; b.sub -= dt; if (b.st > 0.9 && b.sub <= 0) { b.sub = 0.55; b.n++; ringShot(X, Y, 14, 105, b.n * 0.22, '#7fd8ff'); if (b.n > 2) bossRest(b, 1.5); } break;
        case 'icefall': swim(); b.sub -= dt; if (b.sub <= 0) { b.sub = 0.8 / fast; b.n++; const n = 6, off = R(0.1, 0.9); for (let i = 0; i < n; i++) ebul.push({ x: aL + (i + off) / n * 400, y: 25 * T + 3, vx: 0, vy: 10, grav: 360, r: 4, dmg: 12, life: 3, col: '#bfe8ff' }); AU.sfx.tink(); if (b.n > 2) bossRest(b, 0.6); } break;
        case 'dying': tx = aL + 200; ty = Math.min(Y + 30, 560); k = 1.5; bossDeath(b, X, Y, 60); for (const h of b.parts) h.alive = h.alive && b.st < 1; break;
      }
      if (tx !== null) { b.vx += ((tx - X) * k - b.vx) * Math.min(1, 6 * dt); b.vy += ((ty - Y) * k - b.vy) * Math.min(1, 6 * dt); }
      b.x += b.vx * dt; b.y += b.vy * dt; X = b.x + 30; Y = b.y + 22; b.open += clamp(open - b.open, -4 * dt, 4 * dt);
      const want = b.state === 'breath' ? b.look ?? b.ang : b.rest > 0 || b.state === 'ring' ? b.eyeA : Math.hypot(b.vx, b.vy) > 12 ? Math.atan2(b.vy, b.vx) : b.ang; let da = want - b.ang; da = Math.atan2(Math.sin(da), Math.cos(da)); b.ang += da * Math.min(1, 9 * dt);
      const tr = b.trail; const [lx, ly] = tr[0], d = Math.hypot(X - lx, Y - ly); if (d > 160) tr.forEach((q, i) => { q[0] = X; q[1] = Y + i * 2; }); else for (let q = 2; q <= d; q += 2) { tr.unshift([lx + (X - lx) * q / d, ly + (Y - ly) * q / d]); tr.pop(); }
      for (const h of b.parts) { const q = tr[Math.min(tr.length - 1, 12 + h.i * 9)]; h.x = q[0]; h.y = q[1]; h.hitT = Math.max(0, h.hitT - dt); }
      if (b.state !== 'dying' && b.state !== 'intro' && !P.dead) { if (overlap({ x: b.x + 12, y: b.y + 6, w: 36, h: 32 }, P)) hurtPlayer(18, X); else if (b.state === 'dive') for (let i = 1; i < b.N; i++) { const q = tr[12 + i * 9]; if (q[1] < fl && Math.abs(q[0] - px) < 15 && Math.abs(q[1] - py) < 20) { hurtPlayer(12, q[0]); break; } } }
    },
    draw(b, cx, cy) {
      const S0 = this.spr(), fl = 38 * T, hot = b.phase === 2, eye = LV.boss.eye[hot ? 1 : 0], X = b.x + 30, Y = b.y + 22;
      if (b.state === 'dive' && b.step === 0) warnBox(b.mark - 22, Y + 20, 44, fl - Y - 20, cx, cy); if (b.state === 'dive' && b.step === 2) { warnBox(b.mark - 28, fl - 150, 56, 150, cx, cy); glowAt(b.mark, fl, 60, '#7fd8ff', 0.9); }
      if (b.state === 'breath' && b.st > 0.4 && b.st < 2.7) { glowAt(X + Math.cos(b.look) * 40, Y + Math.sin(b.look) * 40, 90, '#7fd8ff', Math.min(1, b.st)); }
      g.save(); g.beginPath(); g.rect(VL, VT, VW, fl - cy - VT); g.clip();
      for (let i = b.N - 1; i >= 1; i--) { const q = b.trail[12 + i * 9], r = b.trail[Math.max(0, 6 + i * 9)]; if (!q || (b.state === 'dying' && i > b.N * (1 - b.st / 3))) continue; const a = Math.atan2(r[1] - q[1], r[0] - q[0]), s = i > 9 ? 1 - (i - 9) * 0.12 : 1, up = Math.abs(a) > Math.PI / 2 ? -1 : 1, h = b.parts.find(p => p.i === i); if (h && h.alive) { putSpr(S0.fin, q[0] + Math.sin(a) * 20 * up, q[1] - Math.cos(a) * 20 * up, h.hitT > 0.03, up > 0 ? a : a + Math.PI, cx, cy); glowAt(q[0], q[1] - 16, 30, '#7fd8ff', 0.7); } putSpr(S0.seg, q[0], q[1], b.hitT > 0.035, a, cx, cy, s, s * up); if (i % 2) glowAt(q[0], q[1], 16, eye, 0.4); }
      const up = Math.cos(b.ang) < 0 ? -1 : 1, c = Math.cos(b.ang), s = Math.sin(b.ang), op = b.open; putSpr(S0.jaw, X + c * 8 - s * up * (9 + op * 8), Y + s * 8 + c * up * (9 + op * 8), b.hitT > 0.035, b.ang + op * 0.35 * up, cx, cy, 1, up);
      if (op > 0.1) { g.fillStyle = eye; g.beginPath(); g.arc(X + c * 12 - s * up * 5 - cx, Y + s * 12 + c * up * 5 - cy, 5 * op, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(X + c * 12 - s * up * 5 - cx, Y + s * 12 + c * up * 5 - cy, 2.4 * op, 0, 7); g.fill(); glowAt(X + c * 12, Y + s * 12, 70, eye, op); }
      putSpr(S0.head, X, Y, b.hitT > 0.035, b.ang, cx, cy, 1, up); const ex = X + c * 9 + s * up * 7, ey = Y + s * 9 - c * up * 7; g.fillStyle = eye; g.fillRect(ex - cx - 3 | 0, ey - cy - 2 | 0, 7, 4); g.fillStyle = '#fff'; g.fillRect(ex - cx | 0, ey - cy - 1 | 0, 2, 2); glowAt(ex, ey, 34, eye, 0.9); g.restore();
    },
  },
  // ------ Colosse de la Forge : un haut-fourneau qui marche sur deux jambes hydrauliques
  walker: {
    init(b) { b.x = aMid() - 30; b.y = 250; b.vy = 0; b.lead = 0; b.feet = [-1, 1].map(s => ({ s, x: aMid() + s * 74, y: 38 * T, fx: 0, tx: 0, t: 1 })); b.parts = [-1, 1].map(s => ({ s, hp: 80, max: 80, alive: true, hitT: 0, x: 0, y: 0 })); },
    spr() {
      return bossSpr.walker ||= {
        body: mkSprite(156, 104, x => { // gueule centrée en (78, 58)
          plate(x, [[16, 18], [140, 18], [152, 44], [142, 82], [116, 100], [40, 100], [14, 82], [4, 44]], '#ffd0a8'); plate(x, [[30, 6], [126, 6], [134, 24], [22, 24]], '#ff9a70', { u: 40 }); plate(x, [[10, 40], [34, 34], [34, 78], [18, 76]], '#c09078'); plate(x, [[122, 34], [146, 40], [138, 76], [122, 78]], '#c09078');
          x.fillStyle = '#0c0403'; x.beginPath(); x.moveTo(40, 40); x.lineTo(116, 40); x.lineTo(110, 78); x.lineTo(46, 78); x.fill(); x.strokeStyle = '#b09a84'; x.lineWidth = 3; x.stroke(); for (let i = 0; i < 12; i++) { x.fillStyle = '#ffd98a'; x.fillRect(32 + i * 8, 12, 2, 2); x.fillStyle = i % 2 ? '#14100f' : '#ffb43d'; x.fillRect(32 + i * 8, 86, 8, 5); } x.fillStyle = '#0c0403'; x.fillRect(46, 26, 22, 8); x.fillRect(88, 26, 22, 8);
        }),
        stack: mkSprite(34, 56, x => { plate(x, [[6, 8], [28, 8], [30, 54], [4, 54]], '#d0a088'); plate(x, [[2, 2], [32, 2], [30, 14], [4, 14]], '#ff9a70'); x.fillStyle = '#ff8a3d'; x.fillRect(6, 3, 22, 3); x.fillStyle = '#14100f'; x.fillRect(8, 26, 18, 3); x.fillRect(8, 38, 18, 3); }),
        thigh: mkSprite(66, 26, x => { plate(x, [[2, 6], [64, 9], [64, 18], [2, 21]], '#a08070'); plate(x, [[8, 2], [44, 5], [44, 22], [8, 24]], '#ffc8a0'); }), shin: mkSprite(66, 22, x => { plate(x, [[2, 6], [64, 4], [64, 18], [2, 16]], '#907060'); plate(x, [[18, 3], [58, 1], [58, 21], [18, 19]], '#ff9a70'); x.fillStyle = '#ffb43d'; x.fillRect(24, 10, 28, 2); }),
        foot: mkSprite(58, 24, x => { plate(x, [[12, 2], [46, 2], [56, 16], [56, 23], [2, 23], [2, 16]], '#ffd0a8'); x.fillStyle = '#14100f'; for (let i = 0; i < 4; i++) x.fillRect(8 + i * 12, 16, 7, 7); }),
      };
    },
    targets(b) { return b.parts.filter(h => h.alive).map(h => ({ box: { x: h.x - 15, y: h.y - 26, w: 30, h: 48 }, key: h, hit: d => hitPart(h, d, 'CHEMINÉE DÉTRUITE') })).concat([{ box: { x: b.x - 8, y: b.y + 2, w: 76, h: 44 }, key: b, hit: damageBoss }]); },
    update(b, dt) {
      const aL = ARENA * T, aR = aL + 400, fl = 38 * T, fast = b.phase === 2 ? 1.3 : 1, px = P.x + 6; let X = b.x + 30, Y = b.y + 22, home = 492 + Math.sin(b.t * 2) * 3, open = b.rest > 0 || b.state === 'flame' || b.state === 'inhale' ? 1 : 0, air = b.state === 'jump' && b.step === 1;
      const live = b.parts.filter(h => h.alive), step = tx => { const f = b.feet[b.lead ^= 1]; f.fx = f.x; f.tx = tx + f.s * 74; f.t = 0; };
      switch (b.state) {
        case 'intro': b.y += (home - 22 - b.y) * Math.min(1, 5 * dt); if (b.st > 0.7 && !b.roar) { b.roar = 1; addShake(13); AU.sfx.slam(); } if (b.st > 2.4) bossRest(b, 0); break;
        case 'float': if (b.st > (b.phase === 2 ? 0.8 : 1.2) && b.rest <= 0) { pickAttack(b, b.phase === 2 ? ['jump', 'flame', 'mortar', 'walk', 'inhale', 'jump', 'drones'] : ['walk', 'mortar', 'flame', 'jump', 'inhale']); if (b.state === 'mortar' && !live.length) b.state = 'inhale'; if (b.state !== 'walk') AU.sfx.warn(); } break;
        case 'walk': if (b.feet.every(f => f.t >= 1)) { if (b.n++ >= 5) bossRest(b, 0); else step(clamp(X + clamp(px - X, -58, 58), aL + 100, aR - 100)); } break;
        case 'jump': // saute et retombe sur le joueur
          if (b.step === 0) { home = 512; b.tx = clamp(px, aL + 100, aR - 100); if (b.st > 0.75) { b.step = 1; b.vy = -330; b.vx = (b.tx - X) / 0.72; AU.sfx.boom(false); } }
          else if (b.step === 1) { b.vy += 920 * dt; b.x += b.vx * dt; b.y += b.vy * dt; for (const f of b.feet) { f.x += (b.x + 30 + f.s * 62 - f.x) * Math.min(1, 12 * dt); f.y = Math.min(fl, b.y + 22 + 96); } if (b.vy > 0 && b.y + 22 >= 494) { b.step = 2; b.st = 0; for (const f of b.feet) { f.y = fl; f.t = 1; } addShake(13); AU.sfx.slam(); vibrate(140); for (const d of [-1, 1]) ents.push({ type: 'wave', x: b.x + 21 + d * 100, y: fl - 14, w: 18, h: 14, vx: d * 185 * fast, life: 2, alive: true, t: 0, hitT: 0, dmg: 16, hp: 1 }); for (let i = 0; i < 36; i++) part(X + R(-100, 100), fl, R(-160, 160), R(-240, -40), 0.7, i % 2 ? '#ffb43d' : '#7e6a5a', 3, i % 2 === 0, 600); } }
          else { home = 512; if (b.st > 0.6) bossRest(b, b.phase === 2 ? 0.5 : 1); } break;
        case 'mortar': b.sub -= dt; if (b.sub <= 0 && live.length) { b.sub = 0.24 / fast; const h = live[b.n % live.length]; b.n++; ebul.push({ x: h.x, y: h.y - 20, vx: clamp((px + R(-70, 70) - h.x) / 1.15, -230, 230), vy: -60, grav: 330, r: 4, dmg: 13, life: 4, col: '#ff8a3d' }); AU.sfx.shot(); for (let i = 0; i < 6; i++) part(h.x, h.y - 26, R(-30, 30), R(-80, -20), 0.6, i % 2 ? '#5a4a40' : '#ffb43d', 3); if (b.n > (b.phase === 2 ? 11 : 7)) bossRest(b, 0.4); } break;
        case 'flame': { // jet de flammes qui balaie le sol
          const q = clamp((b.st - 0.9) / 1.9, 0, 1); if (!b.dir || b.st < 0.05) b.dir = px > X ? 1 : -1; b.look = Math.PI / 2 - b.dir * (-0.25 + q * 1.45); if (b.st > 0.9 && b.st < 2.8) { b.sub -= dt; if (b.sub <= 0) { b.sub = 0.05; const a = b.look + R(-0.12, 0.12), v = R(200, 250); ebul.push({ x: X + Math.cos(b.look) * 22, y: Y + 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 4, dmg: 10, life: 0.95, col: Math.random() < 0.5 ? '#ffb43d' : '#ff5a2a' }); if (Math.random() < 0.3) AU.sfx.hit(); } } if (b.st > 3) bossRest(b, 1.5); break; }
        case 'inhale': // aspire le joueur, puis explose en anneau
          if (b.st < 1.8) { if (!P.dead && b.st > 0.4) { P.x = clamp(P.x + Math.sign(X - px) * 62 * dt, aL, aR - 14); if (!rectFree(P.x, P.y, P.w, P.h)) P.x -= Math.sign(X - px) * 62 * dt; } for (let i = 0; i < 2; i++) { const a = R(0, 3.14), r = R(80, 190); part(X + Math.cos(a) * r, Y + Math.sin(a) * r * 0.6, -Math.cos(a) * r * 2, -Math.sin(a) * r * 1.2, 0.45, '#ffb43d', 2, true); } }
          else { b.sub -= dt; if (b.sub <= 0) { b.sub = 0.4; b.n++; ringShot(X, Y + 6, 16, 125, b.n * 0.2, '#ff8a3d'); addShake(5); if (b.n > (b.phase === 2 ? 2 : 1)) bossRest(b, 1.7); } } break;
        case 'volley': b.sub -= dt; if (b.sub <= 0) { b.sub = 0.4; b.n++; for (const s of [-0.25, 0, 0.25]) shootAt(X, Y + 8, 150, s, 12); AU.sfx.shot(); if (b.n > 3) bossRest(b, 1); } break;
        case 'drones': if (b.st > 0.4 && b.n < 2) { b.n++; const d = makeEnt('bomber', 0, 0, {}); d.x = clamp(X - 9 + (b.n === 1 ? -110 : 110), aL + 4, aR - 24); d.y = 440; d.hy = 440; d.hx = d.x; d.hp = 3; d.score = 50; ents.push(d); spark(d.x + 9, d.y + 6, '#ffb43d', 10); } if (b.st > 1) bossRest(b, 0.5); break;
        case 'dying': home = 492 + b.st * 14; bossDeath(b, X, Y, 80); for (const h of b.parts) h.alive = h.alive && b.st < 0.8; break;
      }
      for (const f of b.feet) if (f.t < 1 && !air) { f.t = Math.min(1, f.t + dt * 2.3 * fast); f.x = f.fx + (f.tx - f.fx) * f.t; f.y = fl - Math.sin(f.t * Math.PI) * 34; if (f.t >= 1) { f.y = fl; addShake(5); AU.sfx.boom(false); for (let i = 0; i < 12; i++) part(f.x + R(-28, 28), fl, R(-90, 90), R(-120, -20), 0.5, '#7e6a5a', 2, false, 500); if (b.phase === 2) ents.push({ type: 'wave', x: f.x - 9 + f.s * 30, y: fl - 14, w: 18, h: 14, vx: f.s * 150, life: 0.6, alive: true, t: 0, hitT: 0, dmg: 12, hp: 1 }); } if (!P.dead && f.t > 0.5 && overlap({ x: f.x - 24, y: f.y - 20, w: 48, h: 20 }, P)) hurtPlayer(16, f.x); }
      if (!air && b.state !== 'intro') { b.x += ((b.feet[0].x + b.feet[1].x) / 2 - 30 - b.x) * Math.min(1, 6 * dt); b.y += (home - 22 - b.y) * Math.min(1, 7 * dt); }
      b.open += clamp(open - b.open, -4 * dt, 4 * dt); X = b.x + 30; Y = b.y + 22; for (const h of b.parts) { h.x = X + h.s * 48; h.y = Y - 58; h.hitT = Math.max(0, h.hitT - dt); }
      if (b.state !== 'dying' && b.state !== 'intro' && !P.dead && (overlap({ x: X - 60, y: Y - 34, w: 120, h: 72 }, P) || (air && b.vy > 0 && b.feet.some(f => overlap({ x: f.x - 24, y: f.y - 20, w: 48, h: 20 }, P))))) hurtPlayer(18, X);
    },
    draw(b, cx, cy) {
      const S0 = this.spr(), hot = b.phase === 2, eye = LV.boss.eye[hot ? 1 : 0], X = b.x + 30 + (b.state === 'dying' ? R(-2, 2) : 0), Y = b.y + 22, wh = b.hitT > 0.035;
      if (b.state === 'jump' && b.step === 0) warnBox(b.tx - 100, 38 * T - 60, 200, 60, cx, cy);
      if (b.state === 'flame' && b.st < 0.9) { const x = X + Math.cos(b.look) * 20, y = Y + 10; g.strokeStyle = Math.floor(clock * 12) % 2 ? '#ff3d6a' : '#ffd36b'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - cx, y - cy); g.lineTo(x + Math.cos(b.look) * 150 - cx, y + Math.sin(b.look) * 150 - cy); g.stroke(); }
      for (const f of b.feet) { const hx = X + f.s * 46, hy = Y + 26, ax = f.x, ay = f.y - 20, dx = ax - hx, dy = ay - hy, d = Math.max(6, Math.hypot(dx, dy)), L = Math.max(56, d / 2 + 1), a = Math.atan2(dy, dx) - f.s * Math.acos(clamp(d / 2 / L, -1, 1)), kx = hx + Math.cos(a) * L, ky = hy + Math.sin(a) * L; putSpr(S0.shin, (kx + ax) / 2, (ky + ay) / 2, wh, Math.atan2(ay - ky, ax - kx), cx, cy, Math.hypot(ax - kx, ay - ky) / 56); putSpr(S0.thigh, (hx + kx) / 2, (hy + ky) / 2, wh, Math.atan2(ky - hy, kx - hx), cx, cy, L / 56); g.fillStyle = '#0c0403'; g.beginPath(); g.arc(kx - cx, ky - cy, 9, 0, 7); g.fill(); g.fillStyle = '#b09a84'; g.beginPath(); g.arc(kx - cx, ky - cy, 6, 0, 7); g.fill(); g.fillStyle = eye; g.fillRect(kx - cx - 2 | 0, ky - cy - 2 | 0, 4, 4); glowAt(kx, ky, 18, eye, 0.5); putSpr(S0.foot, f.x, f.y - 12, wh, 0, cx, cy); }
      for (const h of b.parts) { if (h.alive) { putSpr(S0.stack, h.x, h.y + 4, h.hitT > 0.035, h.s * 0.08, cx, cy); glowAt(h.x, h.y - 24, 34, '#ff8a3d', 0.8); if (Math.random() < 0.25) part(h.x + R(-8, 8), h.y - 28, R(-12, 12), R(-50, -20), 0.9, '#4a3a34', 3); } else if (Math.random() < 0.3) part(h.x, h.y + 26, R(-50, 50), R(-120, -30), 0.5, '#ffb43d', 2, true, 200); }
      putSpr(S0.body, X, Y - 6, wh, 0, cx, cy);
      if (!wh) { // gueule : brasier derrière une herse qui se lève
        const x = X - cx, y = Y - cy, gr = g.createLinearGradient(0, y - 22, 0, y + 14); gr.addColorStop(0, hot ? '#7a0a1a' : '#8a2410'); gr.addColorStop(0.55, eye); gr.addColorStop(1, '#fff2b0'); g.save(); g.beginPath(); g.moveTo(x - 36, y - 22); g.lineTo(x + 36, y - 22); g.lineTo(x + 31, y + 13); g.lineTo(x - 31, y + 13); g.clip(); g.fillStyle = gr; g.fillRect(x - 38, y - 24, 76, 40); for (let i = 0; i < 9; i++) { const h = 10 + 12 * Math.abs(Math.sin(clock * 7 + i * 1.9)); g.fillStyle = i % 2 ? '#ffd36b' : '#fff2b0'; g.globalAlpha = 0.7; g.beginPath(); g.moveTo(x - 34 + i * 8, y + 14); g.lineTo(x - 30 + i * 8, y + 14 - h); g.lineTo(x - 26 + i * 8, y + 14); g.fill(); } g.globalAlpha = 1; const o = b.open * 34; g.fillStyle = '#2a211e'; for (let i = 0; i < 7; i++) g.fillRect(x - 33 + i * 10, y - 24 - o, 5, 36); g.fillStyle = '#7e6a5a'; for (let i = 0; i < 7; i++) g.fillRect(x - 33 + i * 10, y - 24 - o, 1, 36); g.fillRect(x - 36, y - 8 - o, 72, 3); g.restore();
        for (const s of [-1, 1]) { g.fillStyle = eye; g.fillRect(x + s * 21 - 8 | 0, y - 33 | 0, 16, 4); g.fillStyle = '#fff'; g.fillRect(x + s * 21 - 3 + Math.cos(b.eyeA) * 4 | 0, y - 32 | 0, 4, 2); glowAt(X + s * 21, Y - 31, 26, eye, 0.9); } } glowAt(X, Y, 70 + b.open * 50, eye, 0.45 + b.open * 0.4);
    },
  },
  // ------ Cœur du Nexus : un œil colossal protégé par quatre nœuds en orbite
  eye: {
    init(b) { b.y = 230; b.homeY = 468; b.rot = 0; b.spin = 0; b.R = 84; b.fade = 1; b.cols = []; b.parts = [0, 1, 2, 3].map(i => ({ i, hp: 60, max: 60, alive: true, hitT: 0, x: 0, y: 0 })); },
    spr() {
      return bossSpr.eye ||= {
        shell: mkSprite(112, 112, x => { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.12, p = (r, q) => [56 + Math.cos(a + q) * r, 56 + Math.sin(a + q) * r]; plate(x, [p(54, 0), p(55, 0.4), p(54, 0.8), p(36, 0.74), p(35, 0.4), p(36, 0.06)], i % 2 ? '#e0c8ff' : '#b89aff', { u: i * 20 }); const [lx, ly] = p(46, 0.4); x.fillStyle = i % 2 ? '#4ff0ff' : '#ff4fd8'; x.fillRect(lx - 3, ly - 1, 6, 3); } }),
        ball: mkSprite(76, 76, x => { const gr = x.createRadialGradient(28, 24, 4, 38, 38, 38); gr.addColorStop(0, '#fff4ff'); gr.addColorStop(0.45, '#d8b8f0'); gr.addColorStop(0.85, '#7a4ab0'); gr.addColorStop(1, '#2a1250'); x.fillStyle = gr; x.beginPath(); x.arc(38, 38, 37, 0, 7); x.fill(); x.strokeStyle = 'rgba(220,40,160,0.55)'; x.lineWidth = 1; for (let i = 0; i < 16; i++) { let a = i * 0.39, r = 36; x.beginPath(); x.moveTo(38 + Math.cos(a) * r, 38 + Math.sin(a) * r); for (; r > 20; r -= 4) { a += (hash(i, r) - 0.5) * 0.35; x.lineTo(38 + Math.cos(a) * r, 38 + Math.sin(a) * r); } x.stroke(); } }),
        node: mkSprite(38, 38, x => { plate(x, [[19, 1], [35, 10], [35, 28], [19, 37], [3, 28], [3, 10]], '#c8a8ff'); plate(x, [[19, 7], [29, 13], [29, 25], [19, 31], [9, 25], [9, 13]], '#ff9ae8'); x.fillStyle = '#070512'; x.beginPath(); x.arc(19, 19, 7, 0, 7); x.fill(); }),
      };
    },
    targets(b) { if (b.fade < 0.6) return []; return b.parts.filter(h => h.alive).map(h => ({ box: { x: h.x - 16, y: h.y - 16, w: 32, h: 32 }, key: h, hit: d => hitPart(h, d, 'NŒUD DÉTRUIT') })).concat([{ box: { x: b.x - 2, y: b.y - 10, w: 64, h: 64 }, key: b, hit: damageBoss }]); },
    update(b, dt) {
      const aL = ARENA * T, aR = aL + 400, fl = 38 * T, fast = b.phase === 2 ? 1.25 : 1, px = P.x + 6, live = b.parts.filter(h => h.alive); let X = b.x + 30, Y = b.y + 22, tx = aL + 200 + Math.sin(b.t * 0.6 * fast) * 100, ty = b.homeY + Math.sin(b.t * 1.3) * 12, rr = 74, spin = 0.8 * fast, open = b.rest > 0 || ['cross', 'ring', 'gaze'].includes(b.state) ? 1 : 0;
      switch (b.state) {
        case 'intro': tx = aL + 200; ty = b.homeY; if (b.st > 2.6) bossRest(b, 0); break;
        case 'float': if (b.st > (b.phase === 2 ? 0.8 : 1.2) && b.rest <= 0) { pickAttack(b, b.phase === 2 ? ['grid', 'cross', 'blink', 'nodes', 'gaze', 'grid', 'drones', 'ring'] : ['nodes', 'gaze', 'blink', 'grid', 'cross']); if (b.state === 'nodes' && !live.length) b.state = 'blink'; if (['grid', 'cross', 'gaze'].includes(b.state)) AU.sfx.warn(); b.spin = 0.4 + (Math.random() < 0.5 ? 0 : 0.79); b.dir = Math.random() < 0.5 ? 1 : -1; } break;
        case 'nodes': rr = 104; spin = 1.8; b.sub -= dt; if (b.st > 0.5 && b.sub <= 0) { b.sub = 0.32 / fast; const h = live[b.n % Math.max(1, live.length)]; if (h) { shootAt(h.x, h.y, 150 * fast, 0, 12); AU.sfx.shot(); } if (++b.n > (b.phase === 2 ? 13 : 9)) bossRest(b, 0.8); } break;
        case 'cross': // croix de rayons tournante
          tx = aL + 200; ty = 478; if (b.st < 1.1) b.spin += 0; else if (b.st < 4) { if (!b.step) { b.step = 1; AU.sfx.nova(); addShake(6); } b.spin += b.dir * 0.42 * fast * dt; for (let i = 0; i < 4; i++) { const a = b.spin + i * Math.PI / 2, l = rayLen(X, Y, a); rayHurt(X, Y, a, l, 10, 15); if (Math.random() < 0.4) part(X + Math.cos(a) * l, Y + Math.sin(a) * l, R(-90, 90), R(-90, 90), 0.3, '#ff9ae8', 2, true); } } else bossRest(b, 1.6); break;
        case 'gaze': { const CH = 1; tx = X; ty = 470; if (b.st < CH) { if (b.st < 0.05) b.look = b.eyeA - b.dir * 0.5; } else { if (!b.step) { b.step = 1; AU.sfx.nova(); } b.look += b.dir * 0.8 * fast * dt; const l = b.len = rayLen(X, Y, b.look); rayHurt(X, Y, b.look, l, 13, 18); addShake(0.6); for (let i = 0; i < 2; i++) part(X + Math.cos(b.look) * l, Y + Math.sin(b.look) * l, R(-120, 120), R(-160, 0), 0.4, '#ff9ae8', 2, true, 300); if (b.st > CH + 1.4) bossRest(b, 1.7); } break; }
        case 'blink': // téléportation puis anneau
          tx = X; ty = Y; b.sub -= dt; if (b.step === 0) { b.fade = Math.max(0, b.fade - 4 * dt); if (b.fade <= 0) { b.x = aL + [70, 200, 330].sort((m, n) => Math.abs(n - (px - aL)) - Math.abs(m - (px - aL)))[b.n % 2] - 30; b.y = R(440, 480) - 22; b.step = 1; AU.sfx.power(); } } else { b.fade = Math.min(1, b.fade + 4 * dt); if (b.fade >= 1) { ringShot(b.x + 30, b.y + 22, b.phase === 2 ? 14 : 11, 110, b.n * 0.25, '#ff4fd8'); b.step = 0; if (++b.n > 2) bossRest(b, 1); } } break;
        case 'grid': // colonnes d'énergie : un couloir sur deux reste sûr
          if (b.step === 0) { b.step = 1; b.st = 0; const o = b.n % 2; b.cols = [0, 1, 2, 3, 4, 5].filter(i => i % 2 === o).map(i => aL + 200 / 6 + i * 400 / 6); } if (b.st > 1.05 / fast && b.step === 1) { b.step = 2; AU.sfx.laser(); addShake(5); } if (b.step === 2) { for (const x of b.cols) if (!P.dead && Math.abs(px - x) < 21) hurtPlayer(15, x); if (b.st > 1.05 / fast + 0.45) { b.step = 0; if (++b.n > (b.phase === 2 ? 3 : 2)) { b.cols = []; bossRest(b, 0.6); } } } break;
        case 'ring': b.sub -= dt; if (b.st > 0.5 && b.sub <= 0) { b.sub = 0.42; ringShot(X, Y, 14, 110, ++b.n * 0.2, '#4ff0ff'); if (b.n > 3) bossRest(b, 1.6); } break;
        case 'volley': b.sub -= dt; if (b.sub <= 0) { b.sub = 0.4; b.n++; for (const s of [-0.25, 0, 0.25]) shootAt(X, Y, 150, s, 12); AU.sfx.shot(); if (b.n > 3) bossRest(b, 1); } break;
        case 'drones': if (b.st > 0.4 && b.n < 2) { b.n++; const d = makeEnt('drone', 0, 0, {}); d.x = X - 7 + (b.n === 1 ? -80 : 80); d.y = Y; d.hp = 3; d.score = 50; d.shootT = 2.5; ents.push(d); spark(d.x + 7, d.y + 6, '#ff4fd8', 10); } if (b.st > 1) bossRest(b, 0.5); break;
        case 'dying': tx = X; ty = Y + 8; b.cols = []; b.fade = 1; bossDeath(b, X, Y, 60); for (const h of b.parts) h.alive = h.alive && b.st < 0.5 + h.i * 0.3; break;
      }
      if (b.state !== 'blink' && b.state !== 'dying') b.fade = Math.min(1, b.fade + 4 * dt); if (b.state !== 'grid') b.cols = [];
      b.x += (tx - 30 - b.x) * Math.min(1, 2.6 * dt); b.y += (ty - 22 - b.y) * Math.min(1, 2.6 * dt); X = b.x + 30; Y = b.y + 22; b.rot += spin * dt; b.R += (rr - b.R) * Math.min(1, 3 * dt); b.open += clamp(open - b.open, -4 * dt, 4 * dt);
      for (const h of b.parts) { const a = b.rot + h.i * Math.PI / 2; h.x = clamp(X + Math.cos(a) * b.R * 1.15, aL + 14, aR - 14); h.y = clamp(Y + Math.sin(a) * b.R * 0.62, 25 * T + 16, fl - 30); h.hitT = Math.max(0, h.hitT - dt); }
      if (b.state !== 'dying' && b.state !== 'intro' && b.fade > 0.8 && !P.dead && Math.hypot(px - X, P.y + P.h / 2 - Y) < 44) hurtPlayer(18, X);
    },
    draw(b, cx, cy) {
      const S0 = this.spr(), hot = b.phase === 2, eye = hot ? '#ff3d8a' : '#ff4fd8', X = b.x + 30 + (b.state === 'dying' ? R(-2, 2) : 0), Y = b.y + 22, wh = b.hitT > 0.035, fl = 38 * T;
      for (const x of b.cols) { if (b.step === 1) { warnBox(x - 24, 25 * T, 48, 13 * T, cx, cy); g.fillStyle = '#ff4fd8'; g.fillRect(x - 24 - cx, fl - 2 - cy, 48, 2); } else drawRay(x, 25 * T, Math.PI / 2, 13 * T, 34, ['#ff4fd8', '#ffb0f0'], cx, cy); }
      g.globalAlpha = b.fade;
      for (const h of b.parts) if (h.alive) { g.strokeStyle = Math.random() < 0.5 ? '#4ff0ff' : '#c07bff'; g.lineWidth = 1; g.beginPath(); g.moveTo(X - cx, Y - cy); for (let i = 1; i < 6; i++) g.lineTo(X + (h.x - X) * i / 6 + R(-4, 4) - cx, Y + (h.y - Y) * i / 6 + R(-4, 4) - cy); g.lineTo(h.x - cx, h.y - cy); g.stroke(); }
      putSpr(S0.ball, X, Y, wh, 0, cx, cy);
      if (!wh) { const ix = X + Math.cos(b.eyeA) * 12 - cx, iy = Y + Math.sin(b.eyeA) * 12 - cy, r = 17; const gr = g.createRadialGradient(ix, iy, 2, ix, iy, r); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, hot ? '#ffd0a0' : '#ffb0f0'); gr.addColorStop(0.7, eye); gr.addColorStop(1, '#3a0a5a'); g.fillStyle = gr; g.beginPath(); g.arc(ix, iy, r, 0, 7); g.fill(); g.fillStyle = '#0a0418'; g.beginPath(); g.ellipse(ix, iy, 3.5 + b.open * 2, 11, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(ix - 7, iy - 8, 3, 3);
        g.save(); g.beginPath(); g.arc(X - cx, Y - cy, 38, 0, 7); g.clip(); const o = 20 * (1 - b.open); g.fillStyle = '#2c2654'; g.fillRect(X - cx - 40, Y - cy - 40, 80, o); g.fillRect(X - cx - 40, Y - cy + 40 - o, 80, o); g.fillStyle = '#8a7cd0'; g.fillRect(X - cx - 40, Y - cy - 41 + o, 80, 2); g.fillRect(X - cx - 40, Y - cy + 39 - o, 80, 2); g.restore(); }
      putSpr(S0.shell, X, Y, wh, b.t * 0.35 * (hot ? 2 : 1), cx, cy, 1 + b.open * 0.08, 1 + b.open * 0.08);
      for (const h of b.parts) if (h.alive) { putSpr(S0.node, h.x, h.y, h.hitT > 0.035, b.t, cx, cy); g.fillStyle = h.i % 2 ? '#4ff0ff' : '#ff4fd8'; g.beginPath(); g.arc(h.x - cx, h.y - cy, 5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(h.x - cx - 1 | 0, h.y - cy - 1 | 0, 3, 3); if (b.fade > 0.5) glowAt(h.x, h.y, 34, h.i % 2 ? '#4ff0ff' : '#ff4fd8', 0.7); if (h.hp < h.max) { g.fillStyle = '#070512'; g.fillRect(h.x - 15 - cx | 0, h.y - 26 - cy | 0, 30, 4); g.fillStyle = '#ff9ae8'; g.fillRect(h.x - 14 - cx | 0, h.y - 25 - cy | 0, 28 * h.hp / h.max, 2); } }
      g.globalAlpha = 1; glowAt(X, Y, 90 + b.open * 40, eye, 0.55 * b.fade);
      const thin = a => { g.strokeStyle = Math.floor(clock * 12) % 2 ? '#ff3d6a' : '#ffd8ff'; g.lineWidth = 1; g.beginPath(); g.moveTo(X + Math.cos(a) * 40 - cx, Y + Math.sin(a) * 40 - cy); g.lineTo(X + Math.cos(a) * 400 - cx, Y + Math.sin(a) * 400 - cy); g.stroke(); };
      if (b.state === 'cross') for (let i = 0; i < 4; i++) { const a = b.spin + i * Math.PI / 2; if (b.st < 1.1) thin(a); else if (b.st < 4) drawRay(X + Math.cos(a) * 36, Y + Math.sin(a) * 36, a, Math.max(4, rayLen(X, Y, a) - 36), 8, ['#ff4fd8', '#ffb0f0'], cx, cy); }
      if (b.state === 'gaze') { if (b.st < 1) thin(b.look || 0); else drawRay(X + Math.cos(b.look) * 24, Y + Math.sin(b.look) * 24, b.look, (b.len || 200) - 24, 13, ['#ff4fd8', '#ffb0f0'], cx, cy); }
    },
  },
};
const aMid = () => (ARENA + 12.5) * T;

function updateGiant(dt) {
  const b = boss, cx = b.x + 30, cy = b.y + 22, px = P.x + 6, py = P.y + 10, aL = ARENA * T, aR = (ARENA + 25) * T, floor = 38 * T, fast = b.phase === 2 ? 1.25 : 1;
  b.t += dt; b.st += dt; b.hitT = Math.max(0, b.hitT - dt); b.eyeA = Math.atan2(py - cy, px - cx); b.rest = Math.max(0, b.rest - dt);
  const openT = ['volley', 'ring', 'beam'].includes(b.state) || b.rest > 0 || b.state === 'dying' ? 1 : 0; b.open += clamp(openT - b.open, -3 * dt, 3 * dt);
  let tx = (aL + aR) / 2 + Math.sin(b.t * 0.55 * fast) * 75, ty = b.homeY + Math.sin(b.t * 1.5) * 7;
  const alive = b.hands.filter(h => h.alive);
  switch (b.state) {
    case 'intro':
      tx = (aL + aR) / 2; ty = b.homeY; if (b.st > 1.1 && !b.roar) { b.roar = true; AU.sfx.slam(); addShake(10); }
      if (b.st > 2.6) { giantRest(b, 0); } break;
    case 'float':
      if (b.st > (b.phase === 2 ? 0.9 : 1.3) && b.rest <= 0) {
        b.atk++; const list = alive.length ? (b.phase === 2 ? ['sweep', 'beam', 'punch', 'mortar', 'ring', 'punch', 'drones'] : ['punch', 'volley', 'sweep', 'mortar', 'beam']) : ['beam', 'mortar', 'volley', 'ring', 'drones'];
        b.state = list[b.atk % list.length]; b.st = 0; b.n = 0; b.sub = 0; b.step = 0;
        if (b.state === 'drones' && ents.filter(e => e.alive && e.type === 'drone').length >= 3) b.state = 'volley';
        if (b.state === 'punch' || b.state === 'sweep') { b.cur = alive.slice().sort((m, n) => Math.abs(m.x - px) - Math.abs(n.x - px))[0]; AU.sfx.warn(); }
        if (b.state === 'beam') { b.dir = px > cx ? 1 : -1; if (Math.random() < 0.5) b.dir *= -1; b.ang = b.eyeA - b.dir * 0.5; AU.sfx.warn(); }
      } break;
    case 'punch': {
      const h = b.cur; if (!h) { giantRest(b, 0); break; } tx = clamp(px - h.s * 60, aL + 90, aR - 90);
      if (b.step === 0) { h.x += (clamp(px, aL + 26, aR - 26) - h.x) * Math.min(1, 7 * dt); h.y += (446 - h.y) * Math.min(1, 7 * dt); if (b.st > 0.75 / fast) { b.step = 1; b.st = 0; } }
      else if (b.step === 1) { h.x += Math.sin(b.t * 70) * 0.8; if (b.st > 0.28) { b.step = 2; b.vy = 100; } }
      else if (b.step === 2) {
        b.vy += 2600 * dt; h.y += b.vy * dt; h.hurts = 22;
        if (h.y >= floor - 18) {
          h.y = floor - 18; h.hurts = 0; b.step = 3; b.st = 0; b.n++; AU.sfx.slam(); addShake(10); vibrate(100);
          for (const d of [-1, 1]) ents.push({ type: 'wave', x: h.x - 9 + d * 30, y: floor - 14, w: 18, h: 14, vx: d * 170 * fast, life: 1.1 * fast, alive: true, t: 0, hitT: 0, dmg: 16, hp: 1 });
          for (let i = 0; i < 24; i++) part(h.x + R(-26, 26), floor, R(-200, 200), R(-220, -40), 0.7, i % 3 ? '#8fa0c4' : '#ffb43d', 3, i % 3 === 0, 600);
        }
      } else if (b.st > 0.75) { b.step = 0; b.st = 0; if (b.n >= (b.phase === 2 ? 3 : 2)) giantRest(b, 0); }
      break;
    }
    case 'sweep': {
      const h = b.cur; if (!h) { giantRest(b, 0); break; } const from = h.s < 0 ? aL + 26 : aR - 26; tx = clamp(h.x - h.s * 60, aL + 90, aR - 90);
      if (b.step === 0) { h.x += (from - h.x) * Math.min(1, 6 * dt); h.y += (floor - 18 - h.y) * Math.min(1, 6 * dt); if (Math.random() < 0.4) part(h.x + R(-20, 20), floor, R(-30, 30), R(-90, -20), 0.4, '#ffb43d', 2, true, 200); if (b.st > 1) { b.step = 1; b.st = 0; AU.sfx.roll(); } }
      else { h.hurts = 20; h.y = floor - 18; h.x -= h.s * 215 * fast * dt; for (let i = 0; i < 2; i++) part(h.x + h.s * 20, floor - 2, h.s * R(40, 160), R(-140, -20), 0.4, '#ffb43d', 2, true, 400); if (h.s < 0 ? h.x > aR - 26 : h.x < aL + 26) { h.hurts = 0; addShake(6); AU.sfx.slam(); giantRest(b, 0); } }
      break;
    }
    case 'volley':
      b.sub -= dt; if (b.st > 0.4 && b.sub <= 0) { b.sub = 0.38 / fast; b.n++; for (const s of [-0.24, 0, 0.24]) shootAt(cx + Math.cos(b.eyeA) * 18, cy + Math.sin(b.eyeA) * 18, 145 * fast, s, 12); AU.sfx.shot(); if (b.n >= (b.phase === 2 ? 5 : 4)) giantRest(b, 1.6); } break;
    case 'ring':
      b.sub -= dt; if (b.st > 0.4 && b.sub <= 0) { b.sub = 0.5; b.n++; for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832 + b.n * 0.22; ebul.push({ x: cx, y: cy, vx: Math.cos(a) * 100, vy: Math.sin(a) * 100, r: 3, dmg: 12, life: 4 }); } AU.sfx.laser(); if (b.n >= 3) giantRest(b, 1.6); } break;
    case 'mortar':
      b.sub -= dt; if (b.sub <= 0) { b.sub = 0.2; b.n++; const s = b.n % 2 ? 1 : -1, x = cx + s * 66, y = cy - 28; ebul.push({ x, y, vx: clamp((px + R(-60, 60) - x) / 1.2, -220, 220), vy: -110, grav: 420, r: 4, dmg: 13, life: 4, col: '#ffb43d' }); AU.sfx.shot(); for (let i = 0; i < 5; i++) part(x, y - 6, R(-40, 40), R(-60, -10), 0.4, '#c9b0c0', 3); if (b.n >= (b.phase === 2 ? 9 : 6)) giantRest(b, 0); } break;
    case 'drones':
      if (b.st > 0.4 && b.n < 2) { b.n++; const d = makeEnt('drone', 0, 0, {}); d.x = cx - 7 + (b.n === 1 ? -66 : 66); d.y = cy - 20; d.hp = 2; d.score = 50; d.shootT = 3; ents.push(d); spark(d.x + 7, d.y + 6, '#ff3d6a', 10); } if (b.st > 1.1) giantRest(b, 0.8); break;
    case 'beam': {
      tx = cx; const CH = 1.05, DUR = 1.4;
      if (b.st < CH) { if (Math.random() < 0.7) { const a = R(0, 6.28); part(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44, -Math.cos(a) * 110, -Math.sin(a) * 110, 0.36, '#ffd36b', 2, true); } }
      else {
        if (!b.step) { b.step = 1; AU.sfx.nova(); addShake(6); } b.ang += b.dir * 0.8 * fast * dt; addShake(0.6);
        const ca = Math.cos(b.ang), sa = Math.sin(b.ang); let l = 20; while (l < 460 && !solidPt(cx + ca * l, cy + sa * l)) l += 4; b.len = l;
        const dx = px - cx, dy = P.y + P.h / 2 - cy, along = dx * ca + dy * sa; if (along > 0 && along < l + 8 && Math.abs(dy * ca - dx * sa) < 13) hurtPlayer(18, cx);
        for (let i = 0; i < 3; i++) part(cx + ca * l, cy + sa * l, R(-120, 120), R(-160, 0), 0.4, i ? '#ff8a3d' : '#fff2b0', 2, true, 300);
        if (b.st > CH + DUR) giantRest(b, 2);
      } break;
    }
    case 'dying':
      tx = cx; ty = b.y + 40; if (Math.random() < 0.35) explode(cx + R(-80, 80), cy + R(-50, 60), 9); for (const h of b.hands) if (h.alive && b.st > 0.6 + (h.s > 0 ? 0.7 : 0)) { h.alive = false; explode(h.x, h.y, 40, true); }
      flash = Math.max(flash, 0.04);
      if (b.st > 3) { for (let i = 0; i < 6; i++) explode(cx + R(-70, 70), cy + R(-50, 50), 30, i === 0); for (let i = 0; i < 90; i++) part(cx + R(-70, 70), cy + R(-50, 50), R(-280, 280), R(-420, -40), R(0.9, 2), ['#465270', '#8fa0c4', '#a86a5a', '#ffb43d'][i % 4], R(3, 7), i % 4 === 3, 700); flash = 1; addShake(14); b.alive = false; score += 10000; popup(cx, cy, '10000', '#ffd36b'); winT = 2.2; } break;
  }
  b.x += (tx - 30 - b.x) * Math.min(1, 2.6 * dt); b.y += (ty - b.y) * Math.min(1, 2.4 * dt);
  for (const h of b.hands) {
    h.hitT = Math.max(0, h.hitT - dt);
    if (h !== b.cur) { h.hurts = 0; h.x += (clamp(b.x + 30 + h.s * 112, aL + 24, aR - 24) - h.x) * Math.min(1, 4 * dt); h.y += (b.y + 22 + 62 + Math.sin(b.t * 1.8 + h.s) * 8 - h.y) * Math.min(1, 4 * dt); }
    if (h.alive && h.hurts && !P.dead && overlap(handBox(h), P)) hurtPlayer(h.hurts, h.x);
  }
  if (b.state !== 'dying' && b.state !== 'intro' && b.alive && !P.dead && overlap({ x: b.x + 8, y: b.y, w: 44, h: 44 }, P)) hurtPlayer(18, b.x + 30);
}
function drawGiant(cx, cy) {
  const b = boss, S0 = giantSprites(), hot = b.phase === 2, eye = hot ? '#ff3d6a' : '#ff8a3d', X = b.x + 30, Y = b.y + 22, jx = b.state === 'dying' ? R(-2, 2) : 0;
  const put = (s, x, y, wh, a = 0, sx = 1) => { g.save(); g.translate(Math.round(x - cx + jx), Math.round(y - cy)); if (a) g.rotate(a); if (sx !== 1) g.scale(sx, 1); g.drawImage(wh ? s.wh : s.c, -s.w / 2, -s.h / 2); g.restore(); };
  const bw = b.hitT > 0.035;
  // câbles et rail au plafond
  for (const o of [-46, -16, 16, 46]) { g.strokeStyle = '#0a0812'; g.lineWidth = 5; g.beginPath(); g.moveTo(X + o * 1.5 - cx, 398 - cy); g.quadraticCurveTo(X + o * 1.6 - cx, Y - 70 - cy, X + o - cx, Y - 44 - cy); g.stroke(); g.strokeStyle = '#4a5270'; g.lineWidth = 2; g.stroke(); }
  // bras : cinématique inverse, le coude part vers l'extérieur
  for (const h of b.hands) {
    const sx = X + h.s * 68, sy = Y - 30;
    if (h.alive) {
      const dx = h.x - sx, dy = h.y - 10 - sy, d = Math.max(8, Math.hypot(dx, dy)), L = Math.max(SEG, d / 2 + 1), a = Math.atan2(dy, dx), off = Math.acos(clamp(d / 2 / L, -1, 1)) * -h.s, k = L / SEG;
      const ex = sx + Math.cos(a + off) * L, ey = Math.max(sy - 6, sy + Math.sin(a + off) * L), a1 = Math.atan2(ey - sy, ex - sx), a2 = Math.atan2(h.y - 10 - ey, h.x - ex), l1 = Math.hypot(ex - sx, ey - sy), l2 = Math.hypot(h.x - ex, h.y - 10 - ey);
      put(S0.arm, (sx + ex) / 2, (sy + ey) / 2, h.hitT > 0.035, a1, l1 / SEG); put(S0.fore, (ex + h.x) / 2, (ey + h.y - 10) / 2, h.hitT > 0.035, a2, l2 / SEG);
      g.fillStyle = '#0a0812'; g.beginPath(); g.arc(ex - cx, ey - cy, 10, 0, 7); g.fill(); g.fillStyle = '#8fa0c4'; g.beginPath(); g.arc(ex - cx, ey - cy, 7, 0, 7); g.fill(); g.fillStyle = eye; g.beginPath(); g.arc(ex - cx, ey - cy, 3, 0, 7); g.fill(); glowAt(ex, ey, 22, eye, 0.6);
    } else { if (Math.random() < 0.3) part(sx + h.s * 14, sy + 6, h.s * R(10, 90), R(-60, 40), 0.4, '#ffd36b', 2, true, 400); glowAt(sx + h.s * 14, sy + 4, 26, '#ff6a3d', 0.4 + Math.random() * 0.4); }
  }
  put(S0.torso, X, Y + 6, bw);
  // noyau et volets
  if (!bw) {
    const pul = 0.7 + 0.3 * Math.sin(b.t * 7), ox = X - cx + jx, oy = Y - cy; g.fillStyle = '#2a0a14'; g.beginPath(); g.arc(ox, oy, 24, 0, 7); g.fill();
    const gr = g.createRadialGradient(ox, oy, 1, ox, oy, 20); gr.addColorStop(0, '#fffbe0'); gr.addColorStop(0.35, hot ? '#ff8aa0' : '#ffd36b'); gr.addColorStop(1, hot ? '#a0103a' : '#c0401a'); g.fillStyle = gr; g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + b.t * 0.8; g.lineTo(ox + Math.cos(a) * 18, oy + Math.sin(a) * 18); } g.fill();
    g.save(); g.beginPath(); g.arc(ox, oy, 24, 0, 7); g.clip(); const op = b.open * 24;
    for (const s of [-1, 1]) { const y0 = s < 0 ? oy - 24 - op : oy + op; g.fillStyle = '#333c52'; g.fillRect(ox - 24, y0, 48, 24); g.fillStyle = '#617096'; for (let i = 0; i < 3; i++) g.fillRect(ox - 24, y0 + 3 + i * 8, 48, 2); g.fillStyle = '#ffb43d'; for (let i = 0; i < 6; i++) g.fillRect(ox - 22 + i * 8, s < 0 ? y0 + 21 : y0, 4, 3); }
    g.restore(); glowAt(X, Y, 40 + b.open * 60, eye, (0.35 + b.open * 0.5) * pul);
  }
  for (const s of [-1, 1]) put(S0.shoulder, X + s * 68, Y - 32, bw, 0, s);
  // tête : la visière suit le joueur
  const hx = X + clamp((P.x - X) * 0.03, -5, 5), hy = Y - 48 + Math.sin(b.t * 2) * 1.5; put(S0.head, hx, hy, bw);
  g.fillStyle = eye; const vx = Math.cos(b.eyeA) * 8; g.fillRect(Math.round(hx - cx + vx - 7), Math.round(hy - cy - 1), 14, 4); g.fillStyle = '#fff2b0'; g.fillRect(Math.round(hx - cx + vx - 3), Math.round(hy - cy), 6, 2); glowAt(hx + vx, hy + 1, 40, eye, 0.9);
  for (const h of b.hands) if (h.alive) {
    put(S0.fist, h.x, h.y - 2, h.hitT > 0.035); glowAt(h.x, h.y, 26, eye, h.hurts ? 1 : 0.4);
    if (h.hp < h.max) { g.fillStyle = '#0a0812'; g.fillRect(h.x - 17 - cx | 0, h.y - 32 - cy | 0, 34, 4); g.fillStyle = '#ffb43d'; g.fillRect((h.x - 16 - cx | 0), h.y - 31 - cy | 0, 32 * h.hp / h.max, 2); }
  }
  // annonces des attaques
  const blink = Math.floor(clock * 12) % 2;
  if (b.state === 'punch' && b.cur && b.step < 2) { g.fillStyle = `rgba(255,61,106,${blink ? 0.35 : 0.15})`; g.fillRect(b.cur.x - 24 - cx, b.cur.y + 18 - cy, 48, 38 * T - b.cur.y - 18); g.fillStyle = '#ff3d6a'; g.fillRect(b.cur.x - 24 - cx, 38 * T - 2 - cy, 48, 2); }
  if (b.state === 'sweep' && b.cur && b.step === 0) { g.fillStyle = `rgba(255,61,106,${blink ? 0.32 : 0.12})`; g.fillRect(ARENA * T - cx, 38 * T - 34 - cy, 25 * T, 34); }
  if (b.state === 'beam') {
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang), x0 = X + ca * 16, y0 = Y + sa * 16;
    const ln = (l, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0 - cx, y0 - cy); g.lineTo(X + ca * l - cx, Y + sa * l - cy); g.stroke(); };
    if (b.st < 1.05) { ln(300, 1, blink ? '#ff3d6a' : '#ffd36b'); glowAt(X, Y, 60 + b.st * 60, '#ffd36b', b.st); }
    else { const l = b.len || 200, w = 12 + Math.sin(clock * 60) * 2; ln(l, w + 6, 'rgba(255,90,40,0.55)'); ln(l, w, '#ffb43d'); ln(l, w * 0.45, '#fffbe0'); for (let q = 20; q < l; q += 26) glowAt(X + ca * q, Y + sa * q, 64, '#ff8a3d', 0.55); glowAt(X + ca * l, Y + sa * l, 90, '#ffd36b', 1); }
  }
}

// ---------------------------------------------------------------- ennemis en pixel art
const ENP = { k: '#120b1c', p: '#4a2068', v: '#7a3aa0', l: '#c088ec', r: '#ff3d6a', y: '#ffd36b', s: '#333c52', m: '#617096', h: '#a9b8e0', w: '#ffffff', g: '#1f6a48', G: '#3fae6a', L: '#b6ff9f', o: '#ff8a3d' };
const mkSpr = rows => { const mk = (flip, wh) => { const c = mkc(rows[0].length, rows.length), x = c.getContext('2d'); rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ENP[ch]) { x.fillStyle = wh ? '#fff' : ENP[ch]; x.fillRect(flip ? r.length - 1 - i : i, j, 1, 1); } })); return c; }; return { R: mk(0, 0), L: mk(1, 0), W: mk(0, 1), WL: mk(1, 1) }; };
const ENS = {
  crawler: mkSpr(['......kkkkkk......', '....kkvvllllkk....', '...kvvpvvlllvvk...', '..kvvpvvkvvllvvk..', '.kvppvvvkvvvlvvvk.', '.kvpvvvpkpvvvvvvkk', 'kvppvvppkppvvvkrrk', 'kvpppvppkpppvkrywk', 'kkpppppkkkppppkrrk', '.kkkkkkkkkkkkkkkk.']),
  drone: mkSpr(['.....kkkkkkkk.....', '...kkhhhhhhmmkk...', '..khhwwhhmmmmssk..', '.kmhhhmmmmmmmsssk.', 'kmmkkkkkkkkkkkkssk', 'kmkrrrrrrryywrrksk', 'kmkkkkkkkkkkkkkksk', '.kmmmmmmssssssssk.', '..kksssssssssskk..', '....kkkoookkk.....']),
  hopper: mkSpr(['...kkk......kkk...', '..kGLGk....kGLGk..', '..kLrLkkkkkkLrLk..', '..kGLGGGGGGGGLGk..', '.kGGGGLLLLGGGGGGk.', '.kGGLLLLLGGGGGgGk.', 'kGGGGGGGGGGGGGggGk', 'kGkkkkkkkkkkkkkkgk', 'kGgkykykykykykkggk', '.kggggggggggggggk.', '..kkkkkkkkkkkkkk..']),
  base: mkSpr(['..kkkkkkkkkkkkkk..', '.khhmmmmmmmmmssk..', 'khmmkoksskoksmssk.', 'kmmmmmmmmmsssssssk', 'kkkkkkkkkkkkkkkkkk']),
  shield: mkSpr(['....kkkkkk....', '...khhhmmsk...', '..khhwhmmmsk..', '..kmkkkkkksk..', '..kmkrrywrkk..', '..kmmkkkkksk..', '...ksmmmssk...', '.kkkkkkkkkkkk.', 'khhmmmmmmssssk', 'kmkmmookmssksk', 'kmkmmyokmssksk', 'kmkmmmmmmssksk', '.kkksssssskkk.', '..khmkkkksmk..']),
  sniper: mkSpr(['.....kkkkk....', '...kkgGGGgk...', '..kgGGLLGGgk..', '..kGkkkkkkGk..', '..kGkrywwrkk..', '..kgkkkkkkgk..', '...kgGGGGgk...', '..kkkkkkkkkk..', '.kGGgkssskgGk.', '.kGgkmmhhmkgk.', '.kggkkkkkkkgk.', '..kkgGGGGgkk..', '..kgGgkkgGgk..', '..kGgk..kgGk..', '..kgk....kgk..', '.kggk....kggk.', '.kkkk....kkkk.']),
  kami: mkSpr(['....kkkk....', '..kkoyyokk..', '.koyyoooork.', '.koyoooorrk.', 'kookkkkkkork', 'kokwrkkrwkrk', 'kokrrkkrrkrk', 'kookkkkkkork', '.korrrrrrrk.', '.kkokookokk.', '..kkkrrkkk..', '....kkkk....']),
  bomber: mkSpr(['......kkkkkkkk......', '...kkkoooooossskk...', '..koyyooooooosssskk.', '.kowwyoooooooossssk.', 'kkkkkkkkkkkkkkkkkkkk', 'khmmykkmmmmmmmykkssk', 'khmkrwkmmmmmmmkrwksk', '.kmmkkmmmmmmssskkkk.', '..kkkmmkkkkkkmskkk..', '.....kkkyrryykkk....', '.......kkkkkk.......']),
  dome: mkSpr(['....kkkkkk....', '..kkhhhhmmkk..', '.khwwhhmmmmsk.', 'khhwhhmmmmmssk', 'khhhmmmmmmsssk', 'kmmmmmmmsssssk', 'kkkkkkkkkkkkkk']),
};
function drawMini(e, x, y) {
  const M = MINIS[e.kind], wh = e.hitT > 0.03, C = c => wh ? '#fff' : c, [d, m, l] = M.hull, hot = e.max && e.hp < e.max / 2, X = x + e.w / 2 + (e.st === 'stun' || (e.s0 < 0.55 && ['charge', 'dive', 'slam', 'blink', 'burrow'].includes(e.st)) ? Math.round(R(-1, 1)) : 0) | 0, D = e.dir, eye = hot ? '#ff3d6a' : M.col, bx = (a, b, w, h, c) => { g.fillStyle = C(c); g.fillRect(D > 0 ? X + a : X - a - w, y + b, w, h); };
  const box = (a, b, w, h, c, li) => { bx(a - 1, b - 1, w + 2, h + 2, '#120b1c'); bx(a, b, w, h, c); bx(a, b, w, 2, li || l); bx(a, b + h - 2, w, 2, d); };
  const poly = (pts, c, li) => { const pa = o => { g.beginPath(); pts.forEach(([a, b]) => g.lineTo(X + D * a, y + b + o)); g.closePath(); }; pa(0); g.strokeStyle = '#120b1c'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.stroke(); g.fillStyle = C(c); g.fill(); g.strokeStyle = C(li); g.lineWidth = 1; g.beginPath(); g.moveTo(X + D * pts[0][0], y + pts[0][1] + 1); g.lineTo(X + D * pts[1][0], y + pts[1][1] + 1); g.lineTo(X + D * pts[2][0], y + pts[2][1] + 1); g.stroke(); };
  const limb = (pts, w, c, li) => { for (const [lw, cl] of [[w + 2, '#120b1c'], [w, c], [Math.max(1, w * 0.35), li]]) { g.strokeStyle = lw === w + 2 ? cl : C(cl); g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([a, b]) => g.lineTo(X + D * a, y + b)); g.stroke(); } };
  if (e.st === 'stun' && !['ram', 'crab'].includes(e.kind)) for (let i = 0; i < 3; i++) { const a = clock * 6 + i * 2.1; g.fillStyle = '#ffd36b'; g.fillRect(X + Math.cos(a) * 18 - 1, y - 14 + Math.sin(a) * 4, 3, 3); }
  if (e.kind === 'ram') { // scarabée blindé à corne
    for (const q of [-16, -6, 5, 14]) { const s = Math.round(Math.sin(e.t * 12 + q) * (e.vx ? 2 : 0)); box(q - 2, 21 - Math.max(0, s), 5, 9 + Math.min(0, s), d, m); }
    box(-21, 7, 34, 16, m); box(-17, 2, 26, 7, m); for (const q of [-12, -3, 6]) bx(q, 3, 2, 19, d); for (let q = -18; q < 10; q += 6) bx(q, 18, 2, 2, l);
    box(11, 9, 11, 14, d, m); for (let i = 0; i < 12; i++) { bx(21 + i, 10 + (i >> 1), 1, 9 - (i >> 1) - (i >> 2), '#120b1c'); if (i < 11) bx(21 + i, 11 + (i >> 1), 1, Math.max(1, 6 - (i >> 1)), '#dfe8ff'); } bx(14, 12, 5, 3, eye); glowAt(e.x + e.w / 2 + D * 16, e.y + 13, 28, eye, 0.9);
    if (e.st === 'stun') for (let i = 0; i < 3; i++) { const a = clock * 6 + i * 2.1; g.fillStyle = '#ffd36b'; g.fillRect(X + Math.cos(a) * 18 - 1, y - 7 + Math.sin(a) * 4, 3, 3); }
  } else if (e.kind === 'crab') { // crabe à deux pinces
    for (const q of [-19, -11, 8, 16]) { const s = Math.round(Math.sin(e.t * 13 + q) * (e.vx ? 2 : 0)); box(q - 1, 20 - Math.max(0, s), 4, 10 + Math.min(0, s), d, m); }
    box(-20, 9, 40, 13, m); box(-14, 4, 28, 8, m); for (const q of [-9, 0, 9]) bx(q - 1, 5, 2, 4, l); for (let q = -17; q < 18; q += 5) bx(q, 18, 2, 2, l); for (const q of [-7, 5]) { bx(q, -3, 2, 7, '#120b1c'); box(q - 1, -6, 4, 4, eye, '#fff'); }
    const o = e.st === 'fan' || e.st === 'charge' ? 5 : Math.round(2 + Math.sin(e.t * 5) * 2), v = e.st === 'slam' && e.n !== 2 ? -9 : 0; for (const q of [-33, 21]) { bx(q > 0 ? q - 3 : q + 10, 12 + v / 2, 6, 5, d); box(q, 5 + v - o, 12, 6, l, '#ffe0c0'); box(q, 12 + v, 12, 6, m, l); } glowAt(e.x + e.w / 2, e.y + 8, 40, M.col, 0.7);
    if (e.st === 'stun') for (let i = 0; i < 3; i++) { const a = clock * 6 + i * 2.1; g.fillStyle = '#ffd36b'; g.fillRect(X + Math.cos(a) * 18 - 1, y - 11 + Math.sin(a) * 4, 3, 3); }
  } else if (e.kind === 'hammer') { // colosse à deux masses
    for (const q of [-11, 5]) box(q, 26, 8, 10, d, m); box(-14, 9, 28, 19, m); box(-8, 1, 16, 10, m); bx(-9 + 14, 5, 5, 3, eye); bx(-2, 5, 5, 3, eye); bx(-6, 15, 12, 7, '#120b1c'); bx(-5, 16, 10, 5, e.st === 'fan' ? '#fff' : M.col);
    const up = e.st === 'slam' ? (e.n === 1 ? -16 : e.n === 2 ? 14 : -10) : Math.round(Math.sin(e.t * 4) * 2); for (const q of [-25, 14]) { bx(q + 4, 12, 4, Math.max(4, 10 + up / 2), d); box(q, 16 + up, 12, 12, l, '#ffe0b0'); } glowAt(e.x + e.w / 2, e.y + 18, 34, M.col, 0.9);
  } else if (e.kind === 'wraith') { // spectre de glace : capuche, lames et traîne
    for (let i = 0; i < 5; i++) { const s = Math.round(Math.sin(e.t * 5 + i) * 3); bx(-13 + i * 5, 20, 5, 12 + s - Math.abs(i - 2) * 2, i % 2 ? m : d); } box(-12, 7, 24, 15, m); box(-9, 0, 18, 13, m); bx(-6, 4, 13, 8, '#0a1020'); bx(-3, 6, 3, 3, eye); bx(3, 6, 3, 3, eye);
    for (const s of [-1, 1]) { const o = Math.sin(e.t * 3 + s) * 3; g.strokeStyle = '#120b1c'; g.lineWidth = 5; g.beginPath(); g.moveTo(X + s * 11, y + 12); g.lineTo(X + s * 21, y + 6 + o); g.lineTo(X + s * 17, y + 24 + o); g.stroke(); g.strokeStyle = C('#d8f4ff'); g.lineWidth = 2; g.stroke(); } glowAt(e.x + e.w / 2, e.y + 10, 46, '#7fd8ff', 0.8);
  } else if (e.kind === 'mantis') { // mante : corps effilé, faux repliées, grands yeux
    const air = !e.onGround, atkk = e.st === 'charge' || (e.st === 'hop' && air); for (const [a, k] of [[-14, 0], [-6, 1], [2, 2]]) { const s = air ? -5 : Math.round(Math.sin(e.t * 14 + k * 2) * (e.vx ? 3 : 0)); limb([[a, 20], [a - 7 + s, 12], [a - 6 + s, 34 - (air ? 6 : 0)]], 3, d, m); }
    poly([[-22, 6], [-6, 10], [2, 18], [-2, 24], [-16, 22], [-24, 14]], m, l); for (let i = 0; i < 4; i++) bx(-19 + i * 5, 10 + i, 2, 11, d); poly([[-2, 22], [2, 6], [10, 0], [14, 6], [8, 22]], m, l); const fl = atkk ? Math.sin(clock * 50) * 6 : 0; if (atkk) { g.globalAlpha = 0.5; poly([[-4, 10], [-26, -8 + fl], [-18, 6]], '#e8ffb0', '#fff'); g.globalAlpha = 1; }
    poly([[8, -6], [20, -4], [22, 2], [14, 7], [7, 2]], m, l); bx(9, -5, 4, 5, eye); bx(16, -4, 4, 4, eye); limb([[10, -6], [14, -14]], 1, d, l); limb([[16, -5], [22, -12]], 1, d, l);
    const r1 = atkk ? 10 : e.st === 'fan' ? 5 : 0; limb([[9, 10], [18, 16 - r1], [15 + r1, 4]], 4, d, m); poly([[14 + r1, 6], [18 + r1, 0], [28 + r1, 16], [24 + r1, 12]], '#e8ffb0', '#fff'); glowAt(e.x + e.w / 2 + D * 14, e.y, 30, eye, 0.9);
  } else if (e.kind === 'yeti') { // colosse de fourrure et de glace
    const st = e.vx ? Math.round(Math.sin(e.t * 8) * 3) : 0; for (const q of [-13, 4]) box(q, 30 - Math.max(0, st * (q > 0 ? 1 : -1)), 10, 10, d, m); poly([[-20, 30], [-22, 12], [-12, 0], [10, -2], [20, 10], [20, 30], [8, 34], [-10, 34]], m, l);
    for (let i = 0; i < 9; i++) { const q = -18 + i * 4.3, h1 = 5 + (i * 7 % 5); bx(q | 0, 14 + (i % 3) * 6, 3, h1, i % 2 ? l : '#9a86c4'); } for (const [a, b, h1] of [[-16, 0, 11], [-8, -4, 13], [0, -6, 12]]) poly([[a, b + 6], [a + 3, b - h1], [a + 7, b + 6]], '#a8e8ff', '#fff');
    poly([[4, 2], [18, 0], [23, 8], [21, 17], [8, 18]], '#5a4a84', m); bx(9, 6, 4, 3, eye); bx(17, 6, 4, 3, eye); bx(10, 12, 10, 3, '#120b1c'); bx(11, 12, 2, 2, '#fff'); bx(17, 12, 2, 2, '#fff');
    const up = e.st === 'slam' ? (e.n === 1 ? -20 : -8) : e.st === 'ball' ? Math.round(Math.sin(e.s0 * 8) * 8) - 4 : Math.round(Math.sin(e.t * 4) * 2); for (const q of [-26, 17]) { poly([[q + 1, 10], [q + 9, 10], [q + 11, 26 + up], [q - 1, 26 + up]], m, l); box(q - 1, 24 + up, 12, 9, '#5a4a84', m); } glowAt(e.x + e.w / 2 + D * 14, e.y + 8, 26, eye, 0.8);
  } else if (e.kind === 'drill') { // foreuse chenillée
    box(-20, 24, 34, 9, d, m); for (let i = 0; i < 6; i++) bx(-18 + ((i * 6 + e.t * (e.vx ? 30 : 0)) % 32 | 0), 26, 3, 5, l); poly([[-20, 24], [-18, 8], [-6, 3], [8, 5], [12, 24]], m, l); box(-13, -2, 14, 9, d, m); bx(-9, 0, 8, 4, eye); for (let i = 0; i < 4; i++) bx(-17 + i * 7, 19, 4, 3, i % 2 ? '#120b1c' : l);
    const sp1 = e.st === 'burrow' || e.st === 'charge' ? 26 : 8; poly([[12, 6], [16, 4], [34, 15], [16, 26], [12, 24]], '#a8b0b8', '#fff'); for (let i = 0; i < 4; i++) { const q = 14 + ((i * 5 + clock * sp1) % 18); const h1 = (34 - q) * 0.5; bx(q | 0, 15 - h1 | 0, 2, h1 * 2 | 0, '#4a5058'); } box(-20, -7, 4, 14, d, m); if (Math.random() < 0.2) part(e.x + e.w / 2 - D * 18, e.y - 7, R(-8, 8), R(-40, -20), 0.7, '#6a6a4a', 3); glowAt(e.x + e.w / 2 - D * 5, e.y + 2, 28, eye, 0.9);
  } else if (e.kind === 'prism') { // cristal et ses quatre lames orbitales
    const a = clock * (e.st === 'spiral' ? 5 : 1.6), Y0 = y + 17; for (let i = 0; i < 4; i++) { const q = a + i * 1.571, X1 = X + Math.cos(q) * 23, Y1 = Y0 + Math.sin(q) * 23; for (const [o, c] of [[7, '#04161c'], [5, C(i % 2 ? '#c8ff7a' : l)]]) { g.fillStyle = c; g.beginPath(); for (const [u, v] of [[o, 0], [0, o * 0.5], [-o, 0], [0, -o * 0.5]]) g.lineTo(X1 + Math.cos(q + 1.57) * u - Math.sin(q + 1.57) * v, Y1 + Math.sin(q + 1.57) * u + Math.cos(q + 1.57) * v); g.fill(); } }
    const hex = (q, c) => { g.fillStyle = C(c); g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(X + Math.cos(i * 1.047 + 0.524) * q, Y0 + Math.sin(i * 1.047 + 0.524) * q); g.fill(); }; hex(17, '#04161c'); hex(15, m); g.fillStyle = C(l); g.beginPath(); g.moveTo(X, Y0 - 15); g.lineTo(X + 13, Y0 - 7); g.lineTo(X, Y0); g.lineTo(X - 13, Y0 - 7); g.fill(); g.fillStyle = C(d); g.beginPath(); g.moveTo(X, Y0); g.lineTo(X + 13, Y0 - 7); g.lineTo(X + 13, Y0 + 7); g.lineTo(X, Y0 + 15); g.fill();
    g.fillStyle = '#04161c'; g.beginPath(); g.arc(X, Y0, 8, 0, 7); g.fill(); g.fillStyle = eye; g.beginPath(); g.arc(X, Y0, 6, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(X - 1 + D * 2, Y0 - 3, 3, 5); glowAt(e.x + e.w / 2, e.y + 17, 62, eye, 0.9);
  } else if (e.kind === 'hawk') { // faucon mécanique à réacteurs
    const f = Math.round(Math.sin(e.t * 7) * 4), bank = e.st === 'strafe' && e.n ? 5 : 0; poly([[-4, 10], [-14, -8 - f], [-26, -14 - f], [-20, 2], [-12, 14]], d, m); poly([[-24, 12], [-12, 6], [10, 5], [20, 10], [12, 18], [-10, 20]], m, l); poly([[-22, 12], [-32, 6], [-30, 14], [-32, 20]], d, m); poly([[14, 6], [24, 6], [30, 13], [22, 15], [14, 14]], l, '#fff'); poly([[26, 10], [36, 15], [25, 16]], '#ffb43d', '#ffe8a0'); bx(19, 8, 4, 3, eye);
    poly([[4, 10], [-6, -10 - f + bank], [-18, -18 - f + bank], [-14, 0], [-8, 14]], m, l); for (let i = 0; i < 3; i++) bx(-15 + i * 5, -10 - f + bank + i * 6, 2, 7, d); box(-6, 17, 12, 5, d, m); g.fillStyle = '#ffd36b'; for (let i = 0; i < 2; i++) bx(-36 - (Math.random() * 7 | 0), 10 + i * 5, 8, 2, i ? '#ff8a3d' : '#fff2b0'); glowAt(e.x + e.w / 2 - D * 32, e.y + 13, 34, '#ff9a4a', 0.9); glowAt(e.x + e.w / 2 + D * 21, e.y + 9, 20, eye, 0.9);
  } else { // chasseur : triangle néon et anneau
    const a = clock * 2.4; for (let i = 0; i < 3; i++) { const q = a + i * 2.094, X1 = X + Math.cos(q) * 20, Y1 = y + 16 + Math.sin(q) * 20; g.fillStyle = '#120b1c'; g.fillRect(X1 - 4, Y1 - 4, 8, 8); g.fillStyle = C(l); g.fillRect(X1 - 3, Y1 - 3, 6, 6); g.fillStyle = '#4ff0ff'; g.fillRect(X1 - 1, Y1 - 1, 2, 2); }
    g.fillStyle = '#120b1c'; g.beginPath(); g.moveTo(X, y - 1); g.lineTo(X + 15, y + 14); g.lineTo(X, y + 33); g.lineTo(X - 15, y + 14); g.fill(); g.fillStyle = C(m); g.beginPath(); g.moveTo(X, y + 1); g.lineTo(X + 13, y + 14); g.lineTo(X, y + 31); g.lineTo(X - 13, y + 14); g.fill(); g.fillStyle = C(l); g.beginPath(); g.moveTo(X, y + 1); g.lineTo(X + 13, y + 14); g.lineTo(X, y + 11); g.lineTo(X - 13, y + 14); g.fill();
    g.fillStyle = '#120b1c'; g.fillRect(X - 5, y + 12, 10, 8); g.fillStyle = eye; g.fillRect(X - 4, y + 13, 8, 6); g.fillStyle = '#fff'; g.fillRect(X - 1 + D * 2, y + 14, 2, 4); glowAt(e.x + e.w / 2, e.y + 16, 50, M.col, 0.9);
  }
}
function drawEntHD(e, x, y) { // renvoie vrai si l'ennemi a été dessiné ici
  const wh = e.hitT > 0, sp = (s, dir, X, Y) => g.drawImage(wh ? (dir > 0 ? s.W : s.WL) : dir > 0 ? s.R : s.L, X, Y), C = c => wh ? '#fff' : c;
  switch (e.type) {
    case 'crawler': {
      for (let i = 0; i < 4; i++) { const q = Math.sin(e.t * 16 + i * 1.7), X = x + 1 + i * 4; g.fillStyle = C('#120b1c'); g.fillRect(X + Math.round(q * 1.4), y + 8, 2, q > 0.3 ? 3 : 4); g.fillStyle = C('#7a3aa0'); g.fillRect(X + Math.round(q * 1.4), y + 8, 1, 2); }
      sp(ENS.crawler, e.dir, x - 2, y - 1); glowAt(e.x + (e.dir > 0 ? 13 : 1), e.y + 6, 14, '#ff3d6a', 0.8); return true;
    }
    case 'drone': {
      const dir = P && P.x < e.x ? -1 : 1, tilt = clamp(e.vx * 0.02, -2, 2) | 0; for (const s of [-1, 1]) { const r = 2 + Math.abs(Math.sin(e.t * 34 + s)) * 5, X = x + 7 + s * 9, Y = y - 1 + s * tilt; g.fillStyle = C('#333c52'); g.fillRect(X - 1, Y, 2, 5); g.fillStyle = C('#dfe8ff'); g.fillRect(X - r, Y - 1, r * 2, 1); }
      sp(ENS.drone, dir, x - 2, y); g.fillStyle = '#ffd36b'; g.fillRect(x + 6, y + 10, 2, 1 + Math.random() * 3); glowAt(e.x + 7 + dir * 3, e.y + 5, 18, '#ff3d6a', 0.8); glowAt(e.x + 7, e.y + 13, 12, '#ff8a3d', 0.6); return true;
    }
    case 'turret': {
      const a = e.ang, rc = e.shootT > 1.55 ? 2 : 0; for (const [w, c, l] of [[6, '#120b1c', 13], [4, '#617096', 12], [1, '#dfe8ff', 12]]) { g.strokeStyle = C(c); g.lineWidth = w; g.beginPath(); g.moveTo(x + 7, y + 4); g.lineTo(x + 7 + Math.cos(a) * (l - rc), y + 4 + Math.sin(a) * (l - rc)); g.stroke(); }
      g.drawImage(wh ? ENS.dome.W : ENS.dome.R, x, y); sp(ENS.base, 1, x - 2, y + 7); g.fillStyle = C('#ffb43d'); g.fillRect(x + 5, y + 3, 4, 2); glowAt(e.x + 7, e.y + 4, 14, '#ffb43d', 0.5); if (e.shootT < 0.4) glowAt(e.x + 7 + Math.cos(a) * 12, e.y + 4 + Math.sin(a) * 12, 26, '#ffb43d', 1 - e.shootT / 0.4); return true;
    }
    case 'hopper': {
      const air = !e.onGround, sq = air ? -2 : e.jt < 0.25 ? 3 : Math.sin(e.t * 4) > 0.5 ? 1 : 0;
      for (const s of [-1, 1]) { const X = x + 8 + s * 8; g.fillStyle = C('#120b1c'); if (air) { g.fillRect(X - 2, y + 9, 4, 9); g.fillStyle = C('#3fae6a'); g.fillRect(X - 1, y + 9, 2, 8); } else { g.fillRect(X - 3, y + 8, 6, 6); g.fillStyle = C('#3fae6a'); g.fillRect(X - 2, y + 9, 4, 4); } }
      sp(ENS.hopper, 1, x - 1, y + 1 + sq); glowAt(e.x + 3, e.y + 3 + sq, 9, '#ff3d6a', 0.6); glowAt(e.x + 13, e.y + 3 + sq, 9, '#ff3d6a', 0.6); return true;
    }
    case 'shield': {
      const st = e.vx ? Math.round(Math.sin(e.t * 9) * 2) : 0; for (const q of [-1, 1]) { g.fillStyle = C('#120b1c'); g.fillRect(x + 5 + q * 3, y + 13, 5, 7 - Math.max(0, st * q)); g.fillStyle = C('#465270'); g.fillRect(x + 6 + q * 3, y + 13, 3, 6 - Math.max(0, st * q)); }
      sp(ENS.shield, e.dir, x, y); e.shT = Math.max(0, (e.shT || 0) - 0.016);
      if (e.sh > 0) { const X = x + 7 + e.dir * 11, c = e.shT > 0 ? '#fff' : '#8fd8ff'; g.fillStyle = '#120b1c'; g.fillRect(X - 3, y - 2, 6, 23); g.fillStyle = e.shT > 0 ? '#fff' : e.sh < 7 ? '#5a6a8a' : '#a9b8e0'; g.fillRect(X - 2, y - 1, 4, 21); g.fillStyle = c; g.fillRect(X + (e.dir > 0 ? 1 : -2), y - 1, 1, 21); g.fillRect(X - 1, y + 7, 2, 5); glowAt(e.x + 7 + e.dir * 12, e.y + 9, 22, '#8fd8ff', e.shT > 0 ? 1 : 0.5); }
      return true;
    }
    case 'sniper': {
      const a = e.ang, dir = Math.cos(a) > 0 ? 1 : -1, X = x + 7, Y = y + 7; sp(ENS.sniper, dir, x, y + 1); for (const [w, c, l] of [[5, '#120b1c', 16], [3, '#617096', 15], [1, '#dfe8ff', 15]]) { g.strokeStyle = C(c); g.lineWidth = w; g.beginPath(); g.moveTo(X, Y + 2); g.lineTo(X + Math.cos(a) * l, Y + 2 + Math.sin(a) * l); g.stroke(); }
      if (e.st !== 'idle') { let l = 14; while (l < 310 && !solidPt(e.x + 7 + Math.cos(a) * l, e.y + 6 + Math.sin(a) * l)) l += 6; const lock = e.st === 'lock'; g.globalAlpha = lock ? 0.95 : 0.3 + e.st0 * 0.35; g.strokeStyle = lock && Math.floor(clock * 30) % 2 ? '#fff' : '#ff3d6a'; g.lineWidth = lock ? 2 : 1; g.beginPath(); g.moveTo(X + Math.cos(a) * 14, Y + Math.sin(a) * 14); g.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); g.stroke(); g.globalAlpha = 1; glowAt(e.x + 7 + Math.cos(a) * 15, e.y + 7 + Math.sin(a) * 15, lock ? 30 : 16, '#ff3d6a', 1); }
      return true;
    }
    case 'kami': {
      const on = e.st !== 'idle' && Math.floor(clock * (e.st === 'dive' ? 24 : 12)) % 2, j = e.st === 'prime' ? Math.round(R(-1, 1)) : 0; g.drawImage(on ? ENS.kami.W : ENS.kami.R, x + j, y); const f = 2 + Math.random() * 4; g.fillStyle = '#ffd36b'; g.fillRect(x + 5, y + 12, 2, f); glowAt(e.x + 6, e.y + 6, e.st === 'idle' ? 20 : 40, '#ff5a2a', e.st === 'idle' ? 0.6 : 1); return true;
    }
    case 'jelly': {
      const k = Math.sin(e.t * 3), w = 9 + k, X = x + 9, Y = y + 8, warn = e.shock <= 0 && e.st0 > 2.2 && Math.floor(clock * 14) % 2, col = e.shock > 0 || warn ? '#fff6b0' : '#ff9ac8';
      for (let i = 0; i < 5; i++) { g.strokeStyle = C(i % 2 ? '#ffc0e0' : '#a04a90'); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X - 6 + i * 3, Y + 2); g.quadraticCurveTo(X - 6 + i * 3 + Math.sin(e.t * 4 + i) * 3, Y + 8, X - 6 + i * 3 + Math.sin(e.t * 4 + i + 1) * 4, Y + 14 + (i % 2) * 3); g.stroke(); }
      for (const [o, c] of [[1.5, '#1a0c24'], [0, '#b04a98']]) { g.fillStyle = C(c); g.beginPath(); g.ellipse(X, Y + 2, w + o, 9 - k + o, 0, Math.PI, 0); g.lineTo(X + w + o, Y + 4 + o); g.lineTo(X - w - o, Y + 4 + o); g.fill(); } g.fillStyle = C(col); g.beginPath(); g.ellipse(X, Y + 1, w * 0.6, 5, 0, Math.PI, 0); g.fill(); g.fillStyle = '#fff'; g.fillRect(X - 5 | 0, Y - 5 | 0, 3, 2);
      if (e.shock > 0) { g.strokeStyle = '#fff6b0'; g.lineWidth = 1; for (let i = 0; i < 7; i++) { const a = i * 0.9 + clock * 9; g.beginPath(); g.moveTo(X + Math.cos(a) * 11, Y + Math.sin(a) * 11); g.lineTo(X + Math.cos(a + 0.2) * 24, Y + Math.sin(a + 0.2) * 24); g.lineTo(X + Math.cos(a - 0.1) * 38, Y + Math.sin(a - 0.1) * 38); g.stroke(); } } glowAt(e.x + 9, e.y + 9, e.shock > 0 ? 80 : 32, col, 0.8); return true;
    }
    case 'wing': case 'smine': case 'gunship': case 'cruiser': case 'warden': drawFoe(e, x, y); return true;
    case 'mini': if (!e.under) drawMini(e, x, y); return true;
    case 'pod': {
      const col = { weapon: '#ffb43d', health: '#7dff8a', nova: '#ffffff', life: '#ff8a3d' }[e.content]; g.fillStyle = C('#120b1c'); g.beginPath(); g.ellipse(x + 8, y + 8, 9, 10, 0, 0, 7); g.fill(); g.fillStyle = C('#465270'); g.beginPath(); g.ellipse(x + 8, y + 8, 8, 9, 0, 0, 7); g.fill(); g.fillStyle = C('#a9b8e0'); g.beginPath(); g.ellipse(x + 6, y + 5, 4, 4, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(x + 4, y + 3, 2, 2);
      g.fillStyle = C('#120b1c'); g.fillRect(x, y + 7, 16, 5); g.fillStyle = C(col); g.fillRect(x + 1, y + 8, 14, 3); for (const s of [-1, 1]) { g.fillStyle = C('#617096'); const w = Math.sin(e.t * 9) > 0 ? 1 : 0; g.fillRect(x + 7 + s * 11, y + 3 - w, 3, 6 + w); } glowAt(e.x + 8, e.y + 9, 28, col, 0.5 + 0.3 * Math.sin(e.t * 4)); return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- projectiles & mines
function updateBullets(dt) {
  for (const b of pbul) {
    b.life -= dt;
    if (b.grav) b.vy += b.grav * dt; if (b.kind === 'homing') steer(b, dt);
    const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
    if (b.kind === 'bounce') {
      if (solidPt(nx, b.y)) { damageTile(Math.floor(nx / T), Math.floor(b.y / T), 2); b.vx *= -1; b.bounces--; AU.sfx.tink(); } else b.x = nx;
      if (solidPt(b.x, ny)) { damageTile(Math.floor(b.x / T), Math.floor(ny / T), 2); b.vy = b.vy > 0 ? -Math.max(200, Math.abs(b.vy) * 0.8) : -b.vy; b.bounces--; } else b.y = ny;
      if (b.bounces < 0) { b.life = 0; spark(b.x, b.y, '#a6ff4f'); }
    } else {
      b.x = nx; b.y = ny;
      if (solidPt(b.x, b.y)) { damageTile(Math.floor(b.x / T), Math.floor(b.y / T), b.dmg); b.life = 0; spark(b.x, b.y, WEAPONS[b.kind].col, 3); }
    }
    if (b.life <= 0) continue;
    for (const e of ents) {
      if (!e.alive || !(isEnemy(e) || e.type === 'pod') || e.type === 'wave' || e.under) continue;
      if (ptIn(b.x, b.y, e, b.r)) {
        if (b.hit) { if (b.hit.has(e)) continue; b.hit.add(e); }
        if (guarded(e, b)) { b.life = 0; break; }
        damageEnt(e, b.dmg); spark(b.x, b.y, '#fff', 3); AU.sfx.hit();
        if (!b.pierce) { b.life = 0; break; }
      }
    }
    if (b.life > 0) for (const q of bossTargets()) {
      if (!ptIn(b.x, b.y, q.box, b.r) || (b.hit && b.hit.has(q.key))) continue;
      if (b.hit) b.hit.add(q.key);
      const armored = boss.state === 'intro' || (q.key === boss && !coreHot(boss));
      if (boss.state !== 'intro') q.hit(b.dmg);
      if (armored) { spark(b.x, b.y, '#8fa0c4', 2); AU.sfx.tink(); } else { spark(b.x, b.y, '#fff', 3); AU.sfx.hit(); }
      if (!b.pierce) { b.life = 0; break; }
    }
  }
  pbul = pbul.filter(b => b.life > 0); const es = 1 + 0.08 * ng();
  for (const b of ebul) {
    b.life -= dt; if (b.grav) b.vy += b.grav * dt; b.x += b.vx * dt * es; b.y += b.vy * dt * es;
    if (solidPt(b.x, b.y)) { b.life = 0; spark(b.x, b.y, b.col || '#ff3d6a', 3); }
    else if (!P.dead && ptIn(b.x, b.y, { x: P.x + 2, y: P.y + 2, w: P.w - 4, h: P.h - 3 }, b.r - 1)) { b.life = 0; hurtPlayer(b.dmg, b.x); }
  }
  ebul = ebul.filter(b => b.life > 0);
  for (const m of mines) {
    m.t -= dt; m.vy = Math.min(m.vy + 900 * dt, 400); m.vx = 0; moveBody(m, dt);
    let boom = m.t <= 0;
    for (const e of ents) if (e.alive && isEnemy(e) && overlap(m, e)) boom = true;
    if (boom) {
      m.t = -1; explode(m.x + 3, m.y + 3, 14);
      for (const e of ents) if (e.alive && (isEnemy(e) || e.type === 'pod') && Math.hypot(e.x + e.w / 2 - m.x, e.y + e.h / 2 - m.y) < 34) damageEnt(e, 12);
      for (const q of bossTargets()) if (Math.hypot(q.box.x + q.box.w / 2 - m.x, q.box.y + q.box.h / 2 - m.y) < 50) q.hit(12);
      const tx = Math.floor((m.x + 3) / T), ty = Math.floor((m.y + 3) / T);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) damageTile(tx + i, ty + j, 12);
    }
  }
  mines = mines.filter(m => m.t !== -1);
}
function arcPoints() {
  const p = P; const [ox, oy] = gunOrigin({ ...p, aimX: Math.cos(p.arcAng), aimY: Math.sin(p.arcAng) });
  const dx = Math.cos(p.arcAng), dy = Math.sin(p.arcAng);
  let len = 0;
  while (len < p.arcLen) { len += 4; if (solidPt(ox + dx * len, oy + dy * len)) break; }
  return { ox, oy, dx, dy, len };
}
function updateArc(dt) {
  if (!P.arc || P.dead) return;
  const a = arcPoints(), bt = bossTargets();
  for (let l = 0; l <= a.len; l += 6) {
    const x = a.ox + a.dx * l, y = a.oy + a.dy * l;
    for (const e of ents) if (e.alive && (isEnemy(e) || e.type === 'pod') && ptIn(x, y, e, 3)) { e.arcAcc = (e.arcAcc || 0) + 40 * dt / Math.max(1, a.len / 30); }
    for (const q of bt) if (ptIn(x, y, q.box)) q.key.arcAcc = (q.key.arcAcc || 0) + 42 * dt / Math.max(1, a.len / 30);
  }
  for (const e of ents) if (e.arcAcc >= 1) { const d = Math.floor(e.arcAcc); e.arcAcc -= d; damageEnt(e, d); if (Math.random() < 0.5) spark(e.x + e.w / 2, e.y + e.h / 2, '#bff8ff', 2); }
  for (const q of bt) if (q.key.arcAcc >= 1) { const d = Math.floor(q.key.arcAcc); q.key.arcAcc -= d; if (boss.state !== 'intro') q.hit(d); }
  const ex = a.ox + a.dx * a.len, ey = a.oy + a.dy * a.len;
  if (a.len < P.arcLen - 2) { if (Math.random() < 0.15) damageTile(Math.floor((ex + a.dx * 3) / T), Math.floor((ey + a.dy * 3) / T), 1); if (Math.random() < 0.5) spark(ex, ey, '#bff8ff', 1); }
}

// ---------------------------------------------------------------- caméra
function snapCam() { if (ship()) { cam.x = clamp(P.x - 70, 0, ARENA * T); cam.y = shipY; return; } cam.x = clamp(P.x + 6 - W / 2, -VL, LW * T - VR); cam.y = clamp(P.y + 10 - H * 0.63, -VT, LH * T - VB); }
function updateCam(dt) {
  if (bossLocked) { cam.x += (ARENA * T - cam.x) * 4 * dt; cam.y += (38 * T + 26 - H - cam.y) * 4 * dt; return; }
  if (ship()) { cam.x = Math.min(ARENA * T, cam.x + scroll * dt); cam.y = shipY; return; }
  if (ROOM && ROOM.st === 'fight') { cam.x += ((ROOM.x0 + ROOM.x1) / 2 * T - W / 2 - cam.x) * 4 * dt; cam.y += (ROOM.gy * T + 34 - H - cam.y) * 4 * dt; return; }
  cam.look = (cam.look || 0) + ((P.face * 40 + (inp.free ? inp.aimX * 30 : 0) + P.vx * 0.15) - (cam.look || 0)) * Math.min(1, 3 * dt);
  const look = cam.look;
  const tx = clamp(P.x + 6 - W / 2 + look, -VL, LW * T - VR);
  const ty = clamp(P.y + 10 - H * 0.63 + (inp.down && P.onGround && !P.rolled ? 40 : 0) + (inp.up && !inp.free ? -30 : 0), -VT, LH * T - VB);
  cam.x += (tx - cam.x) * Math.min(1, 8 * dt);
  cam.y += (ty + clamp(P.vy - 380, 0, 260) * 0.12 - cam.y) * Math.min(1, (4 + clamp(Math.abs(P.vy) - 300, 0, 340) / 25) * dt); // longue chute : la caméra ne se laisse pas distancer
}

// ---------------------------------------------------------------- mise à jour principale
function update(dt) {
  mouse.t -= dt;
  if (state !== 'play') { stateT += dt; updateMenu(); if (state === 'win') updateFx(dt); return; }
  touch.click = mouse.click = null; menuOf = 'play';
  if (pressed.pause) { state = 'pause'; AU.arc(false); return; }
  if (winT > 0 && (winT -= dt) <= 0) { sectorClear(); return; }
  if (hitstop > 0) { hitstop -= dt; updateFx(dt * 0.3); return; }
  time += dt;
  updatePlayer(dt);
  updateArc(dt);
  for (const e of ents) if (e.alive && (e.type === 'pickup' || e.type === 'wave' || e.type === 'check' || onScreen(e, 140))) updateEnt(e, isEnemy(e) ? dt * (1 + 0.05 * ng()) : dt);
  ents = ents.filter(e => e.alive);
  if (boss) { if (boss.alive) { updateBoss(dt * (1 + 0.05 * ng())); bossPlus(boss, dt); } }
  updateBullets(dt);
  // secrets
  for (const s of SECRETS) if (!s.found && overlap({ x: s.x * T, y: s.y * T, w: s.w * T, h: s.h * T }, P)) {
    s.found = true; secretsFound++; score += 1000; AU.sfx.power(); const bit = 1 << SECRETS.indexOf(s), neu = !mode && !stage && !(save.arch[sector] & bit); if (neu) { save.arch[sector] |= bit; writeSave(); checkAch(); }
    showBanner('ZONE SECRÈTE !', neu ? 3 : 2, neu ? `Archive ${archN()} / ${ARCH_ALL} retrouvée : à lire dans la Collection` : `${secretsFound} / ${SECRETS.length}`);
  }
  for (const q of DEEPS) if (!q.found && (q.sky ? P.onGround && q.boxes.some(([x, y, w, h]) => overlap({ x: x * T, y: y * T, w: w * T, h: h * T }, P)) : overlap({ x: q.x * T, y: (q.y + 6) * T, w: q.w * T, h: q.h * T }, P))) { q.found = true; score += 500; AU.sfx.check(); showBanner(q.sky ? 'VOIE HAUTE' : 'GALERIES PROFONDES', 3.2, q.name); }
  Music.deep(DEEPS.length > 0 && P.y > 46 * T);
  updateRoom(); if (wave && mode === 'surv') updateWave(dt);
  // déclenchement du boss
  if (EXIT && !winT && !P.dead && Math.abs(P.x + 6 - EXIT.x * T - 8) < 20 && P.y > (EXIT.gy - 6) * T) { // portail franchi
    winT = 1.1; P.inv = 9; flash = 0.3; AU.sfx.power(); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.28; part(EXIT.x * T + 8 + Math.cos(a) * 36, (EXIT.gy - 3) * T + Math.sin(a) * 36, -Math.cos(a) * 60, -Math.sin(a) * 60, 0.7, i % 2 ? '#ffd8ff' : '#4ff0ff', 3, true); }
  }
  if (ship() && stage) { if (!winT && !P.dead && cam.x >= ARENA * T) { winT = 1.1; P.inv = 9; flash = 0.3; AU.sfx.power(); } } // sortie des anneaux
  else if (!EXIT && !bossLocked && (ship() ? cam.x >= ARENA * T : P.x > (ARENA + 2) * T && P.y > 24 * T) && !P.dead) { // pas depuis le toit, accessible en double saut
    lockArena();
    addShake(6); AU.sfx.slam(); spawnBoss(); talkBoss();
  }
  // bulles de lave
  for (const [lx, ly] of LAVAS) if (lx * T > cam.x + VL - 16 && lx * T < cam.x + VR && Math.random() < 0.012) part(lx * T + R(2, 14), ly * T + 4, R(-10, 10), R(-90, -30), 0.6, '#ffb43d', 2, true, 220);
  updateTuto(dt); updateMap();
  updateCam(dt);
  updateFx(dt);
}
function updateFx(dt) {
  for (const p of parts) { p.life -= dt; p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (!p.ring) { p.vx *= 0.985; } }
  parts = parts.filter(p => p.life > 0);
  for (const p of pops) { p.t -= dt * 0.8; p.y -= 20 * dt; }
  pops = pops.filter(p => p.t > 0);
  if (banner) { banner.t -= dt; if (banner.t <= 0) banner = null; }
  flash = Math.max(0, flash - dt * 2.5); shake = Math.max(0, shake - dt * 30); novaFx = Math.max(0, novaFx - dt * 1.5);
}

// ---------------------------------------------------------------- rendu
function glowAt(x, y, r, col, a = 1) {
  const gx = (x - cam.x) / 2, gy = (y - cam.y) / 2, gr = r / 2;
  if (gx < VL / 2 - gr || gy < VT / 2 - gr || gx > VR / 2 + gr || gy > VB / 2 + gr) return;
  const grd = gg.createRadialGradient(gx, gy, 0, gx, gy, gr);
  grd.addColorStop(0, col); grd.addColorStop(1, 'rgba(0,0,0,0)');
  if (r >= 9 && dyn.length < 400) dyn.push({ x, y, r: Math.min(150, r * 2.6 + 14), col, a: a * 0.75 }); // éclaire aussi le décor
  gg.globalAlpha = a; gg.fillStyle = grd; gg.fillRect(gx - gr, gy - gr, gr * 2, gr * 2); gg.globalAlpha = 1;
}
function drawBackground(cx, cy, ctx = g, q = Math.round) {
  drawBackgroundHD(cx, cy, ctx, q); const px = q === Math.round ? Math.trunc : q;
  // braises flottantes
  const fw = VW + 40, fh = VH + 35;
  for (let i = 0; i < TH.n; i++) {
    const sx = (hash(i, 1) * 900 - cx * (0.4 + hash(i, 2) * 0.4) + clock * (8 + hash(i, 4) * 14)) % fw;
    const sy = (hash(i, 3) * 400 - cy * 0.5 + (TH.fall ? 1 : -1) * clock * (10 + hash(i, 5) * 20)) % fh;
    const x = (sx + fw) % fw + VL - 20, y = (sy + fh) % fh + VT - 20;
    ctx.fillStyle = TH.fx[i % 3 ? 0 : 1]; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(clock * 3 + i); ctx.fillRect(px(x), px(y), TH.fall && i % 4 === 0 ? 2 : 1, TH.fall && i % 4 === 0 ? 2 : 1);
  }
  ctx.globalAlpha = 1;
}
// ---------------------------------------------------------------- héros (pixel art original)
const HERO_PAL = { k: '#141022', d: '#3a4258', m: '#8a97b8', l: '#d9e3f0', w: '#ffffff', o: '#ff8a3d', y: '#ffd36b', c: '#4ff0ff', b: '#1a6a8a', g: '#5f6b8c' };
const PAL0 = { ...HERO_PAL };
function applySkin() { Object.assign(HERO_PAL, PAL0, SKINS[save.skin].pal); }
applySkin();
// jambe à deux segments : le genou est placé par cinématique inverse et plie vers l'avant
function legJoints(hx, hy, fx, fy, face, L = 5) {
  const dx = fx - hx, dy = fy - hy;
  const d = Math.min(Math.hypot(dx, dy), 2 * L - 0.1);
  const a = Math.atan2(dy, dx), off = Math.acos(d / (2 * L));
  const ka = face > 0 ? a - off : a + off;
  return [hx + Math.cos(ka) * L, hy + Math.sin(ka) * L, hx + Math.cos(a) * d, hy + Math.sin(a) * d];
}
function updateScarf(p, dt) {
  const n = 7, seg = 2.4;
  const ax = p.x + 6 - p.face * 2, ay = p.y + (p.crouch ? 3 : 6);
  if (!p.scarf || Math.hypot(p.scarf[0].x - ax, p.scarf[0].y - ay) > 40) p.scarf = Array.from({ length: n }, (_, i) => ({ x: ax - p.face * i * seg, y: ay, px: ax - p.face * i * seg, py: ay }));
  const sc = p.scarf, t = p.t || 0;
  sc[0].x = ax; sc[0].y = ay;
  for (let i = 1; i < n; i++) {
    const q = sc[i], vx = (q.x - q.px) * 0.9, vy = (q.y - q.py) * 0.9;
    q.px = q.x; q.py = q.y;
    q.x += vx - p.face * 18 * dt - p.vx * 0.02 * dt * 10; q.y += vy + 120 * dt * dt * 10 + Math.sin(t * 9 + i) * 0.12;
  }
  for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) {
    const a = sc[i - 1], b = sc[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    b.x = a.x + dx / l * seg; b.y = a.y + dy / l * seg;
  }
}
// ---------------------------------------------------------------- héros en pixels fins
// Pièces d'armure sculptées comme le portrait de l'atelier (8 px par pixel de jeu), articulées puis
// dessinées à la résolution de l'écran et éclairées par la lumière du décor.
const HB = 72, HX = 36, HY = 46, HU = 8; // boîte de dessin en pixels de jeu, position des pieds dedans
const hCvs = mkc(8, 8), hc = hCvs.getContext('2d'), hLit = mkc(8, 8), hl = hLit.getContext('2d'), HPARTS = {};
let heroOn = false;
function heroParts() {
  return HPARTS[save.skin] ||= (() => {
    const leg = (a, s) => ({
      thigh: sculpt(48, 72, ({ cap, plate, line }) => { cap(24, 16, 11, 24, 54, 9, 'suit'); plate([[13, 14], [35, 14], [34, 48], [16, 48]], a, { bev: 7 }); line([[17, 24], [33, 24]]); }),
      shin: sculpt(48, 76, ({ cap, ell, plate, line }) => { cap(24, 16, 9, 23, 52, 8, 'suit'); plate([[14, 18], [35, 18], [35, 50], [30, 58], [16, 56]], a, { bev: 7 }); line([[17, 34], [34, 32]]); ell(26, 15, 10, 10, 0, a); ell(28, 15, 4.2, 4.6, 0, 'hot', { edge: 1 }); }),
      boot: sculpt(72, 44, ({ plate, line }) => { plate([[13, 6], [34, 5], [52, 18], [58, 30], [10, 30], [9, 18]], a, { bev: 7 }); plate([[8, 29], [59, 29], [59, 36], [8, 36]], 'suit', { bev: 2 }); line([[30, 8], [35, 18], [54, 20]]); if (s) plate([[44, 20], [54, 21], [56, 27], [44, 27]], 'hot', { bev: 2, edge: 1 }); }),
    });
    return {
      front: leg('armor', 1), back: leg('shade', 0),
      arm: sculpt(72, 72, ({ cap, ell, plate }) => { cap(20, 18, 8, 18, 38, 7, 'suit'); cap(18, 40, 7, 38, 52, 6.5, 'suit'); plate([[10, 36], [20, 31], [38, 46], [30, 57], [18, 52]], 'shade', { bev: 5 }); ell(42, 54, 6.5, 6.5, 0, 'suit'); ell(20, 16, 12, 11, 0, 'shade'); }),
      torso: sculpt(136, 116, ({ cap, ell, plate, line }) => {
        plate([[20, 34], [40, 30], [44, 74], [26, 80], [18, 70]], 'shade'); cap(29, 78, 6, 28, 84, 7, 'suit'); line([[21, 46], [41, 43]]); line([[21, 62], [43, 59]]); plate([[24, 49], [35, 47], [35, 57], [24, 59]], 'hot', { bev: 2, edge: 1 });
        plate([[50, 66], [86, 66], [84, 92], [52, 92]], 'suit', { bev: 8 }); line([[52, 73], [85, 73]]);
        plate([[50, 88], [87, 88], [84, 102], [74, 108], [62, 108], [52, 102]], 'suit', { bev: 6 }); plate([[60, 90], [77, 90], [74, 107], [64, 107]], 'armor', { bev: 4 });
        plate([[46, 80], [90, 80], [91, 90], [45, 90]], 'hot', { bev: 3 }); plate([[61, 78], [77, 78], [77, 92], [61, 92]], 'armor', { bev: 3 });
        plate([[42, 32], [92, 32], [100, 50], [89, 71], [50, 71], [38, 50]], 'armor', { bev: 9, lift: 0.08 }); line([[40, 52], [56, 57], [60, 70]]); line([[98, 51], [86, 58], [83, 70]]); line([[84, 36], [96, 46]]);
        ell(74, 52, 10, 10, 0, 'suit'); ell(74, 52, 7.4, 7.4, 0, 'hot', { edge: 1 }); ell(74.5, 51.5, 4, 4, 0, 'glow', { edge: 0, flat: 1, lift: 0.5 });
        cap(48, 33, 6, 70, 39, 7.5, 'hot'); cap(70, 39, 7.5, 88, 31, 5.5, 'hot'); line([[50, 36], [69, 43], [86, 35]]); line([[56, 31], [72, 35]]);
      }),
      head: sculpt(104, 112, ({ cap, ell, plate, line, hex3, Q }) => { // casque du portrait, agrandi
        const X = x => (x - 76) * 1.32 + 52, Y = y => (y - 32) * 1.32 + 56, m = a => a.map(([x, y]) => [X(x), Y(y)]), k = 1.32;
        cap(X(75), Y(50), 9, X(76), Y(58), 10, 'suit');
        const h = ell(X(76), Y(32), 22.5 * k, 23.5 * k, 0.08, 'armor'); plate(m([[66, 41], [97, 41], [96, 50], [84, 57], [70, 54]]), 'armor', { bev: 6 });
        line(m([[62, 16], [58, 30], [61, 45]])); plate(m([[62, 7], [84, 7], [91, 14], [65, 14]]), 'hot', { bev: 3, edge: 1, clip: h });
        plate(m([[70, 24], [98, 22], [101, 34], [95, 43], [73, 43], [66, 34]]), 'suit', { bev: 3, edge: 1.2 }); plate(m([[72, 26.5], [96.5, 25], [98.5, 34], [94, 40.5], [74.5, 40.5], [69.5, 34]]), 'visor', { bev: 7, edge: 0, lift: 0.1 });
        line(m([[75, 30], [85, 29.2]]), [240, 255, 255]); line(m([[74, 32], [79, 31.6]]), [240, 255, 255]); line(m([[90, 37], [94, 36]]), hex3(Q.c)); line(m([[84, 48], [93, 47]])); line(m([[85, 51], [91, 50]]));
        ell(X(59), Y(34), 9.5, 11.5, 0, 'shade'); ell(X(59), Y(34), 4.6, 5.6, 0, 'hot', { edge: 1 }); cap(X(55), Y(26), 2.6, X(49), Y(4), 1.6, 'shade', { edge: 1 }); ell(X(49), Y(2), 3.4, 3.4, 0, 'cyan', { edge: 1, lift: 0.4 });
      }),
      gun: sculpt(128, 56, ({ cap, ell, plate, line }) => {
        cap(22, 28, 9, 46, 28, 9, 'suit'); cap(42, 28, 10.5, 66, 28, 12, 'armor'); cap(68, 28, 13, 90, 28, 12, 'shade'); cap(74, 28, 14, 77, 28, 14, 'armor'); cap(92, 28, 9.5, 101, 28, 9, 'suit');
        plate([[46, 18], [62, 17], [62, 22], [46, 23]], 'hot', { bev: 2, edge: 1 }); line([[66, 18], [66, 39]]); line([[84, 17], [84, 39]]); line([[48, 34], [62, 35]]); ell(22, 28, 8, 8, 0, 'shade', { edge: 1 });
      }),
      pad: sculpt(56, 52, ({ ell, plate, line }) => { ell(28, 26, 17, 15.5, 0.2, 'armor'); line([[14, 32], [28, 38], [43, 31]]); plate([[25, 16], [38, 18], [37, 23], [24, 21]], 'hot', { bev: 2, edge: 1 }); }),
      ball: sculpt(128, 128, ({ ell }) => ell(64, 64, 54, 54, 0, 'armor', { edge: 3 })),
    };
  })();
}
const hPart = (im, ox, oy, x, y, a = 0, k = 1) => { hc.save(); hc.translate(x, y); hc.rotate(a); hc.scale(k / HU, k / HU); hc.drawImage(im, -ox, -oy); hc.restore(); };
function drawPlayer(cx, cy) { // prépare hCvs ; posé sur l'écran par blitHero, après le décor
  const p = P; heroOn = false; if (p.dead) return;
  if (p.inv > 0 && p.inv < 50 && !(ship() && p.dashT > 0) && Math.floor(p.inv * 20) % 2 === 0) return;
  if (ship()) { heroOn = true; const n = Math.ceil(HB * S); if (hCvs.width !== n) hCvs.width = hCvs.height = hLit.width = hLit.height = n; hc.setTransform(1, 0, 0, 1, 0, 0); hc.clearRect(0, 0, n, n); hc.imageSmoothingEnabled = true; hc.imageSmoothingQuality = 'high'; drawShip(p); return; }
  heroOn = true; const A = heroParts(), Q = HERO_PAL, n = Math.ceil(HB * S), f = p.face, gx = p.x + 6, gy = p.y + p.h;
  if (hCvs.width !== n) { hCvs.width = hCvs.height = hLit.width = hLit.height = n; }
  hc.setTransform(1, 0, 0, 1, 0, 0); hc.clearRect(0, 0, n, n); hc.imageSmoothingEnabled = true; hc.imageSmoothingQuality = 'high';
  const world = () => hc.setTransform(S, 0, 0, S, (HX - gx) * S, (HY - gy) * S);
  if (p.rolled) { // boule gyro : coque éclairée, rainures et cœur qui tournent
    world(); hc.translate(p.x + 6, p.y + 6); hc.drawImage(A.ball, -8, -8, 16, 16); hc.save(); hc.rotate(p.mineSpin);
    for (let i = 0; i < 3; i++) { hc.rotate(Math.PI * 2 / 3); hc.strokeStyle = Q.k; hc.lineWidth = 0.9; hc.beginPath(); hc.moveTo(2.4, 0); hc.quadraticCurveTo(4.5, 1.2, 6.6, 0); hc.stroke(); hc.strokeStyle = Q.o; hc.lineWidth = 1.1; hc.beginPath(); hc.arc(0, 0, 5, 0.45, 1.5); hc.stroke(); }
    hc.restore(); for (const [r, c] of [[3.1, Q.k], [2.5, Q.o], [1.7, Q.y], [0.9, '#ffffff']]) { hc.fillStyle = c; hc.beginPath(); hc.arc(0, 0, r, 0, 7); hc.fill(); }
    glowAt(p.x + 6, p.y + 6, 28, 'rgba(255,138,61,0.9)'); return;
  }
  const run = p.onGround && Math.abs(p.vx) > 15, ph = p.anim * 2.2, dash = p.dashT > 0, t = p.t || 0;
  let hipY = p.crouch ? -5.6 : -10.8; // hauteur du bassin
  if (run) hipY += 0.7 * Math.abs(Math.cos(ph)) - 0.2; else if (p.onGround) hipY += 0.35 + 0.3 * Math.sin(t * 2.5);
  if (p.landT > 0) hipY += Math.min(2.4, p.landT * 22);
  // pieds [x, y, inclinaison], x vers l'avant
  let feet;
  if (p.crouch) feet = [[4.4, 0, 0], [-3.4, 0, 0]];
  else if (dash) feet = [[-3, -2, 0.6], [-6, -1.4, 0.9]];
  else if (!p.onGround) feet = p.vy < 0 ? [[3.8, -4.6, 0.25], [-3.6, -0.6, 0.7]] : [[3.2, -1.8, -0.1], [-2.8, 0, 0.3]];
  else if (run) feet = [0, Math.PI].map(o => { const q = ph + o, up = Math.max(0, Math.cos(q)); return [Math.sin(q) * 5.4 - 0.4, -up * 3.6, up * 0.35 + Math.max(0, -Math.sin(q)) * 0.55 - Math.max(0, Math.sin(q)) * 0.25]; });
  else feet = [[2.9, 0, 0], [-2.7, 0, 0]];
  const lean = dash ? 0.42 : run ? 0.13 : !p.onGround ? clamp(p.vx * f * 0.0009, -0.1, 0.14) : p.crouch ? 0.16 : 0;
  // écharpe : ruban lissé, plus sombre dessous
  if (p.scarf) {
    world(); const sc = p.scarf, m = sc.length - 1, up = [], dn = [];
    sc.forEach((q, i) => { const a = sc[Math.max(0, i - 1)], b = sc[Math.min(m, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, w = 1.75 - 0.75 * i / m, nx = -(b.y - a.y) / l * w, ny = (b.x - a.x) / l * w, s = ny > 0 ? -1 : 1; up.push([q.x + nx * s, q.y + ny * s]); dn.push([q.x - nx * s, q.y - ny * s]); });
    const band = (U, D, col, ink) => { hc.beginPath(); const path = (L, first) => L.forEach(([x, y], i) => { if (!i) first ? hc.moveTo(x, y) : hc.lineTo(x, y); else { const [a, b] = L[i - 1]; hc.quadraticCurveTo(a, b, (a + x) / 2, (b + y) / 2); if (i === L.length - 1) hc.lineTo(x, y); } }); path(U, true); path([...D].reverse(), false); hc.closePath(); if (ink) { hc.strokeStyle = Q.k; hc.lineWidth = 0.7; hc.lineJoin = 'round'; hc.stroke(); } hc.fillStyle = col; hc.fill(); };
    const mid = up.map(([x, y], i) => [x * 0.55 + dn[i][0] * 0.45, y * 0.55 + dn[i][1] * 0.45]);
    band(up, dn, mixHex(Q.o, '#1a0a1c', 0.4), true); band(up, mid, Q.o); band(up, up.map(([x, y], i) => [x * 0.82 + dn[i][0] * 0.18, y * 0.82 + dn[i][1] * 0.18]), Q.y);
  }
  // repère local : pieds en (0, 0), x vers l'avant
  hc.setTransform(S * f, 0, 0, S, HX * S, HY * S);
  const leg = (i, L) => {
    const hx = i ? -1 : 1, [tx, ty, ta] = feet[i], ax = tx - Math.sin(ta) * 1.6 - 0.6, ay = ty - 2.8 - Math.abs(Math.sin(ta)) * 0.6, [kx, ky, ex, ey] = legJoints(hx, hipY, ax, ay, 1, 4.25);
    hPart(L.boot, 22, 12, ex, ey, ta); hPart(L.shin, 24, 16, kx, ky, Math.atan2(ey - ky, ex - kx) - Math.PI / 2, 0.92); hPart(L.thigh, 24, 16, hx, hipY, Math.atan2(ky - hipY, kx - hx) - Math.PI / 2, 0.92);
  };
  const at = (x, y) => [x * Math.cos(lean) - y * Math.sin(lean), hipY + x * Math.sin(lean) + y * Math.cos(lean)]; // point du buste
  leg(1, A.back);
  const swing = dash ? 1.1 : run ? Math.sin(ph) * 0.75 : !p.onGround ? 0.5 : Math.sin(t * 2.5) * 0.05; { const [x, y] = at(-2.6, -5.8); hPart(A.arm, 20, 18, x, y, lean + swing, 0.92); }
  // flamme du propulseur, puis buste
  if (!p.onGround && p.vy < 60 || dash) {
    const [x, y] = at(-5, -1); const fl = 3.4 + Math.random() * 2.4; hc.save(); hc.translate(x, y); hc.rotate(lean + (dash ? 1 : 0.12));
    for (const [w, l, c] of [[1.5, fl, Q.o], [1, fl * 0.72, Q.y], [0.5, fl * 0.45, '#ffffff']]) { hc.fillStyle = c; hc.beginPath(); hc.moveTo(-w, 0); hc.quadraticCurveTo(-w * 0.9, l * 0.6, 0, l); hc.quadraticCurveTo(w * 0.9, l * 0.6, w, 0); hc.fill(); } hc.restore();
    glowAt(gx + x * f, gy + y + 2, 18, 'rgba(255,180,61,1)', 0.8);
  }
  hPart(A.torso, 68, 96, 0, hipY, lean, 0.92);
  const lx = p.aimX * f, ang = p.arc ? Math.atan2(Math.sin(p.arcAng), Math.cos(p.arcAng) * f) : Math.atan2(p.aimY, lx), tilt = clamp(Math.sin(ang), -1, 1) * 0.3;
  { const [x, y] = at(0.5, -7); hPart(A.head, 52, 90, x, y, lean * 0.5 + tilt, 0.92); const vx = x + 2.4, vy = y - 4.2; glowAt(gx + vx * f, gy + vy, 10, 'rgba(79,240,255,1)', 0.42); }
  { const [x, y] = at(0.7, -5); glowAt(gx + x * f, gy + y, 8, 'rgba(255,180,61,1)', 0.35); }
  leg(0, A.front);
  // bras-canon selon la visée, bouche à la couleur de l'arme
  const [sx, sy] = at(-0.4 + Math.max(0, -Math.sin(ang)) * 2.6, p.crouch ? -3.2 : -2.7), rec = p.fireCd > 0.05 && inp.fire ? 0.7 : 0, back = Math.cos(ang) < 0, col = WEAPONS[p.weapon].col;
  hc.save(); hc.translate(sx, sy); hc.rotate(ang); if (back) hc.scale(1, -1); hc.translate(-rec, 0); hc.scale(0.92 / HU, 0.92 / HU); hc.drawImage(A.gun, -22, -28);
  for (const [r, c] of [[1.25, Q.k], [1, col], [0.5, '#ffffff']]) { hc.fillStyle = c; hc.beginPath(); hc.ellipse(80, 0, r * 4.4, r * 7.4, 0, 0, 7); hc.fill(); } hc.restore();
  { const [x, y] = at(-0.6, -5.6); hPart(A.pad, 28, 26, x, y, lean + Math.sin(ang) * 0.25, 0.92); }
  const mx = sx + Math.cos(ang) * 9.4, my = sy + Math.sin(ang) * 9.4; glowAt(gx + mx * f, gy + my, 8, col, 0.35);
}
function blitHero(cx, cy) { // éclairage du décor appliqué au héros, puis pose à la résolution de l'écran
  if (!heroOn) return; const n = hCvs.width, x0 = P.x + 6 - HX - cx, y0 = P.y + P.h - HY - cy;
  hl.globalCompositeOperation = 'source-over'; hl.globalAlpha = 1; hl.fillStyle = '#c8c0d8'; hl.fillRect(0, 0, n, n);
  hl.imageSmoothingEnabled = true; hl.globalAlpha = 0.72; hl.save(); hl.setTransform(S * 2, 0, 0, S * 2, -x0 * S, -y0 * S); hl.drawImage(litCvs, VL / 2, VT / 2); hl.restore(); hl.globalAlpha = 1;
  hl.globalCompositeOperation = 'multiply'; hl.drawImage(hCvs, 0, 0); hl.globalCompositeOperation = 'destination-in'; hl.drawImage(hCvs, 0, 0);
  const top = waterTop(P.x + 6, P.y + P.h - 2); if (top !== null) { hl.globalCompositeOperation = 'source-atop'; hl.fillStyle = 'rgba(24,120,170,0.4)'; const y = Math.max(0, (top - cy - y0) * S); hl.fillRect(0, y, n, n - y); }
  out.save(); out.beginPath(); out.rect(VX, VY, VW * S, VH * S); out.clip(); out.drawImage(hLit, Math.round(OX + x0 * S), Math.round(OY + y0 * S)); out.restore();
}
function drawArc(cx, cy) {
  if (!P.arc || P.dead) return;
  const a = arcPoints(); const nx = -a.dy, ny = a.dx;
  for (let pass = 0; pass < 2; pass++) {
    g.strokeStyle = pass ? '#ffffff' : '#4ff0ff'; g.lineWidth = pass ? 1 : 3; g.globalAlpha = pass ? 1 : 0.7;
    g.beginPath(); g.moveTo(a.ox - cx, a.oy - cy);
    for (let l = 8; l < a.len; l += 8) { const o = R(-5, 5) * Math.min(1, l / 20); g.lineTo(a.ox + a.dx * l + nx * o - cx, a.oy + a.dy * l + ny * o - cy); }
    g.lineTo(a.ox + a.dx * a.len - cx, a.oy + a.dy * a.len - cy); g.stroke();
  }
  g.globalAlpha = 1;
  for (let l = 0; l < a.len; l += 20) glowAt(a.ox + a.dx * l, a.oy + a.dy * l, 36, 'rgba(79,240,255,0.8)', 0.6);
  glowAt(a.ox + a.dx * a.len, a.oy + a.dy * a.len, 30, 'rgba(200,255,255,1)');
}
function drawEnt(e, cx, cy) {
  const x = Math.round(e.x - cx), y = Math.round(e.y - cy);
  if (x < VL - 40 || x > VR + 40 || y < VT - 40 || y > VB + 40) return;
  if (drawEntHD(e, x, y)) return;
  const white = e.hitT > 0;
  const C = c => white ? '#ffffff' : c;
  switch (e.type) {
    case 'wave': {
      if (e.ball) { const X = x + 8, Y = y + 8, a = e.x * 0.12; for (const [q, c] of [[9, '#4a3a74'], [8, '#d8c8f0'], [6, '#ffffff']]) { g.fillStyle = c; g.beginPath(); g.arc(X - (q === 6 ? 1 : 0), Y - (q === 6 ? 1 : 0), q, 0, 7); g.fill(); } g.fillStyle = '#b8a4dc'; for (let i = 0; i < 3; i++) g.fillRect(X + Math.cos(a + i * 2.1) * 5 - 1, Y + Math.sin(a + i * 2.1) * 5 - 1, 3, 2); glowAt(e.x + 8, e.y + 8, 24, '#ffd8f4', 0.5); break; }
      g.fillStyle = '#ff8a3d'; g.globalAlpha = 0.8; g.beginPath(); g.moveTo(x, y + 14); g.lineTo(x + 9, y + R(0, 3)); g.lineTo(x + 18, y + 14); g.fill(); g.globalAlpha = 1;
      glowAt(e.x + 9, e.y + 8, 34, 'rgba(255,138,61,1)');
      break;
    }
    case 'icicle': {
      const X = x + (e.st === 'shake' ? R(-1, 1) : 0) | 0;
      for (let j = 0; j < 16; j++) { const w = Math.max(0.5, 5 * (1 - j / 16) + (j % 5 === 0 ? 0.6 : 0)); g.fillStyle = C('#1c4a7a'); g.fillRect(X + 4 - w - 1 | 0, y + j, w * 2 + 2 | 0, 1); g.fillStyle = C('#6ab4e8'); g.fillRect(X + 4 - w | 0, y + j, Math.max(1, w * 2 | 0), 1); g.fillStyle = C('#d8f4ff'); g.fillRect(X + 4 - w | 0, y + j, Math.max(1, w * 0.8 | 0), 1); }
      g.fillStyle = '#fff'; g.fillRect(X + 2, y + 1, 1, 6); glowAt(e.x + 4, e.y + 8, e.st === 'hang' ? 16 : 28, '#7fd8ff', e.st === 'hang' ? 0.4 : 0.8);
      break;
    }
    case 'bomber': {
      const s = Math.floor(e.t * 20) % 2, lit = e.dropT < 0.35; for (const q of [-1, 1]) { const X = x + 9 + q * 11; g.fillStyle = C('#120b1c'); g.fillRect(X - 3, y + 2, 6, 7); g.fillStyle = C('#617096'); g.fillRect(X - 2, y + 3, 4, 5); g.fillStyle = s ? '#ffd36b' : '#ff8a3d'; g.fillRect(X - 1, y + 9, 2, 2 + s * 2); glowAt(e.x + 9 + q * 11, e.y + 11, 14, '#ff8a3d', 0.7); }
      const sp = ENS.bomber, dir = e.vx < 0 ? -1 : 1; g.drawImage(e.hitT > 0 ? (dir > 0 ? sp.W : sp.WL) : dir > 0 ? sp.R : sp.L, x - 1, y); glowAt(e.x + 9, e.y + 10, lit ? 24 : 12, '#ffb43d', lit ? 1 : 0.6);
      break;
    }
    case 'shard': drawShard(x + 4, y + 4, e.t); glowAt(e.x + 4, e.y + 4, 14, 'rgba(79,240,255,1)', 0.6); break;
    case 'pickup': {
      if (e.kind === 'shard') { drawShard(x + 6, y + 6, e.t); glowAt(e.x + 6, e.y + 6, 14, 'rgba(79,240,255,1)', 0.6); break; }
      if (e.life < 2 && Math.floor(e.life * 10) % 2) break;
      let col, ch;
      if (e.kind === 'weapon') { const w = WEAPONS[WLIST[e.cyc]]; col = w.col; ch = w.short; }
      else if (e.kind === 'health') { col = '#7dff8a'; ch = '+'; }
      else if (e.kind === 'nova') { col = '#ffffff'; ch = '*'; }
      else { col = '#ff8a3d'; ch = '1'; }
      g.fillStyle = '#1a1129'; g.fillRect(x, y, 12, 12);
      g.fillStyle = col; g.fillRect(x + 1, y + 1, 10, 10);
      g.fillStyle = '#1a1129'; g.font = 'bold 9px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, x + 6, y + 7);
      glowAt(e.x + 6, e.y + 6, 26, col, 0.8);
      break;
    }
    case 'check': {
      const c = e.on ? '#4ff0ff' : '#8a6ac0', bob = Math.sin(time * 3) * 1.5; g.fillStyle = '#120b1c'; g.fillRect(x - 2, y + 22, 16, 6); g.fillRect(x + 2, y + 9, 8, 14); g.fillStyle = '#617096'; g.fillRect(x - 1, y + 23, 14, 4); g.fillStyle = '#a9b8e0'; g.fillRect(x - 1, y + 23, 14, 1); g.fillStyle = '#333c52'; g.fillRect(x + 3, y + 10, 6, 13); g.fillStyle = c; g.fillRect(x + 5, y + 12, 2, 9); g.fillRect(x + 1, y + 25, 3, 1); g.fillRect(x + 8, y + 25, 3, 1);
      g.fillStyle = '#120b1c'; g.beginPath(); g.moveTo(x + 6, y - 7 + bob); g.lineTo(x + 12, y + bob); g.lineTo(x + 6, y + 7 + bob); g.lineTo(x, y + bob); g.fill(); g.fillStyle = c; g.beginPath(); g.moveTo(x + 6, y - 5 + bob); g.lineTo(x + 10, y + bob); g.lineTo(x + 6, y + 5 + bob); g.lineTo(x + 2, y + bob); g.fill(); g.fillStyle = '#fff'; g.fillRect(x + 5, y - 2 + bob, 1, 3);
      if (e.on) { g.strokeStyle = c; g.lineWidth = 1; g.globalAlpha = 0.7; g.beginPath(); g.ellipse(x + 6, y + bob, 10, 3, Math.sin(time) * 0.3, 0, 7); g.stroke(); g.globalAlpha = 1; } glowAt(e.x + 6, e.y, e.on ? 38 : 20, c, e.on ? 0.8 + 0.2 * Math.sin(time * 4) : 0.45);
      break;
    }
  }
}
function drawShard(x, y, t) {
  const w = Math.abs(Math.cos(t * 3)) * 3 + 1;
  g.fillStyle = '#4ff0ff'; g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x + w, y); g.lineTo(x, y + 4); g.lineTo(x - w, y); g.fill();
  g.fillStyle = '#ffffff'; g.fillRect(x - 0.5, y - 2, 1, 2);
}
function drawBoss(cx, cy) { if (boss && boss.alive) { if (LV.boss.kind) BOSSK[LV.boss.kind].draw(boss, cx, cy); else drawGiant(cx, cy); } }
function drawHatches(cx, cy) { // flèche sous la plaque des trappes (le héros ne la cache pas), discrète une fois la galerie visitée
  for (const h of HATCHES) {
    const x = Math.round((h.x + 1.5) * T - cx), y = h.y * T - cy; if (x < VL - 20 || x > VR + 20 || y < VT - 4 || y > VB + 20) continue;
    const seen = h.q.found, b = seen ? 0 : Math.round(Math.sin(clock * 5) * 1.5); g.globalAlpha = seen ? 0.35 : 1;
    for (const [d, c] of [[1, '#120b1c'], [0, '#ffd36b']]) { g.fillStyle = c; for (const v of [y + 12 + b, y + 19 + b]) for (let i = -5; i <= 5; i++) g.fillRect(x + i - d, v + 5 - Math.abs(i) - d, 1 + 2 * d, 2 + 2 * d); } // contour sombre, puis couleur
    g.globalAlpha = 1; if (!seen) glowAt((h.x + 1.5) * T, h.y * T + 18, 24, 'rgba(255,211,107,1)', 0.45);
  }
}
function render() {
  if (state === 'story') { renderStory(); return; }
  if (state === 'title' || state === 'bye' || (isSub() && helpFrom === 'title')) { renderTitle(); return; }
  const sh = shake * SOFT[save.shk], sx = sh > 0 ? R(-sh, sh) * 0.5 : 0, sy = sh > 0 ? R(-sh, sh) * 0.5 : 0;
  const cx = Math.round(cam.x + sx), cy = Math.round(cam.y + sy);
  gg.clearRect(VL / 2, VT / 2, glow.width, glow.height); dyn.length = 0;
  drawBackground(cx, cy);
  if (save.con) { g.fillStyle = 'rgba(4,3,12,0.5)'; g.fillRect(VL, VT, VW, VH); }
  { drawBands(backB, cx, cy); drawFalls(cx, cy); }
  drawBands(levelB, cx, cy); sideB.forEach((c, i) => drawBand(c, i ? LW * T : -SIDE * T, cx, cy));
  drawFrontHD(cx, cy); drawHatches(cx, cy); drawLifts(cx, cy);
  if (bossLocked && VL < 0 && !ship()) for (const [x, w, l] of [[VL, ARENA * T - cx - VL, ARENA * T - cx - 1], [(ARENA + 25) * T - cx, VR - (ARENA + 25) * T + cx, (ARENA + 25) * T - cx]]) { // écran large : la paroi de l'arène se détache
    if (w <= 0) continue; g.fillStyle = 'rgba(4,3,12,0.62)'; g.fillRect(x, VT, w, VH); g.globalAlpha = 0.45 + 0.15 * Math.sin(clock * 3); g.fillStyle = LV.boss.eye[0]; g.fillRect(l, VT, 1, VH); g.globalAlpha = 1; }
  for (const [lx, ly] of LAVAS) if ((lx & 1) === 0 && lx * T > cx + VL - 30 && lx * T < cx + VR + 30) glowAt(lx * T + 16, ly * T + 8, 46, 'rgba(255,100,30,1)', 0.4 + 0.15 * Math.sin(clock * 3 + lx));
  for (const [lx, ly] of GATES) { const x = lx * T - cx, y = ly * T - cy; if (x < VL - T || x > VR || y < VT - T || y > VB) continue; g.globalAlpha = 0.3 + 0.12 * Math.sin(clock * 6); g.fillStyle = '#4ff0ff'; g.fillRect(x + 3, y, 10, T); g.globalAlpha = 1; for (const o of [3, 7, 12]) { g.fillStyle = o === 7 ? '#fff' : '#4ff0ff'; for (let i = 0; i < T; i += 2) g.fillRect(Math.round(x + o + Math.sin(clock * 9 + (ly * T + i) * 0.5 + o)), y + i, 1, 2); } glowAt(lx * T + 8, ly * T + 8, 30, '#4ff0ff', 0.7); }
  for (const e of ents) { if (e.elite) { const x = e.x + e.w / 2, y = e.y + e.h / 2; glowAt(x, y, 34, 'rgba(255,79,216,1)', 0.55 + 0.2 * Math.sin(clock * 6)); g.fillStyle = '#ff4fd8'; for (const d of [-5, 0, 5]) g.fillRect(Math.round(x + d - cx) - 1, Math.round(e.y - cy) - (d ? 7 : 9), 2, 4); } drawEnt(e, cx, cy); }
  drawBoss(cx, cy);
  for (const m of mines) { const x = m.x - cx, y = m.y - cy; g.fillStyle = Math.floor(m.t * 8) % 2 ? '#ff3d6a' : '#ffd36b'; g.fillRect(x, y, 6, 6); glowAt(m.x + 3, m.y + 3, 16, 'rgba(255,61,106,1)'); }
  drawPlayer(cx, cy);
  drawArc(cx, cy);
  for (const b of pbul) {
    const x = b.x - cx, y = b.y - cy, col = WEAPONS[b.kind].col;
    if (b.kind === 'laser') {
      const l = Math.hypot(b.vx, b.vy), dx = b.vx / l, dy = b.vy / l;
      g.strokeStyle = col; g.lineWidth = b.r; g.beginPath(); g.moveTo(x, y); g.lineTo(x - dx * b.len, y - dy * b.len); g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - dx * b.len * 0.7, y - dy * b.len * 0.7); g.stroke();
      glowAt(b.x - dx * b.len / 2, b.y - dy * b.len / 2, 22, col, 0.6);
    } else if (b.kind === 'homing') {
      g.save(); g.translate(x, y); g.rotate(Math.atan2(b.vy, b.vx)); g.fillStyle = '#120b1c'; g.fillRect(-6, -3, 12, 6); g.fillStyle = '#dfe8ff'; g.fillRect(-5, -2, 8, 4); g.fillStyle = col; g.fillRect(3, -2, 3, 4); g.fillRect(-6, -4, 3, 8); g.fillStyle = '#ffd36b'; g.fillRect(-9, -1, 3, 2); g.restore(); glowAt(b.x, b.y, 20, col, 0.8);
    } else {
      g.fillStyle = col; g.beginPath(); g.arc(x, y, b.r, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.fillRect(x - 1, y - 1, 2, 2);
      glowAt(b.x, b.y, b.r * 6, col, 0.6);
    }
  }
  for (const b of ebul) {
    const x = b.x - cx, y = b.y - cy;
    const col = b.col || '#ff3d6a';
    g.fillStyle = col; g.beginPath(); g.arc(x, y, b.r + 1, 0, 7); g.fill();
    g.fillStyle = '#ffe0ea'; g.beginPath(); g.arc(x, y, b.r - 1, 0, 7); g.fill();
    glowAt(b.x, b.y, 18, col, save.rim ? 0.45 : 0.9);
  }
  for (const p of parts) {
    const a = p.life / p.max, x = p.x - cx, y = p.y - cy;
    if (p.ring) { g.strokeStyle = p.col; g.globalAlpha = a; g.lineWidth = 2; g.beginPath(); g.arc(x, y, p.size * (1 - a) + 2, 0, 7); g.stroke(); g.globalAlpha = 1; glowAt(p.x, p.y, p.size * 3, 'rgba(255,220,150,1)', a); continue; }
    g.globalAlpha = Math.min(1, a * 1.5); g.fillStyle = p.col; const s = p.size * (p.glowy ? a + 0.3 : 1); g.fillRect(x - s / 2, y - s / 2, s, s);
    if (p.glowy && a > 0.5 && parts.length < 300) glowAt(p.x, p.y, 8, p.col, a * 0.5);
  }
  g.globalAlpha = 1;
  if (novaFx > 0) { g.strokeStyle = '#ffffff'; g.globalAlpha = novaFx; g.lineWidth = 6 * novaFx; g.beginPath(); g.arc(P.x + 6 - cx, P.y + 10 - cy, (1 - novaFx) * 420, 0, 7); g.stroke(); g.globalAlpha = 1; }

  { drawWater(cx, cy); drawPools(cx, cy); applyLight(cx, cy); }

  // composition
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.fillStyle = '#05030c'; out.fillRect(0, 0, cvs.width, cvs.height);
  out.imageSmoothingEnabled = false;
  out.drawImage(buf, VX, VY, VW * S, VH * S);
  out.imageSmoothingEnabled = true; blitHero(cx, cy); out.imageSmoothingEnabled = false;
  out.save(); out.beginPath(); out.rect(VX, VY, VW * S, VH * S); out.clip(); out.setTransform(S, 0, 0, S, OX, OY); drawNearHD(cx, cy, out); out.restore();
  out.globalCompositeOperation = 'lighter';
  out.imageSmoothingEnabled = true;
  out.drawImage(glow, VX, VY, VW * S, glow.height * 2 * S);
  out.globalCompositeOperation = 'source-over';
  if (save.rim) rimShots(cx, cy);
  if (flash > 0 && save.fla < 2) { out.fillStyle = `rgba(255,255,255,${Math.min(0.8, flash) * SOFT[save.fla]})`; out.fillRect(VX, VY, VW * S, VH * S); }
  if (P.hp < 30 && !P.dead) { out.fillStyle = `rgba(255,0,60,${0.08 + 0.06 * Math.sin(time * 8) * SOFT[save.fla]})`; out.fillRect(VX, VY, VW * S, VH * S); }
  out.drawImage(vignette, 0, 0);
  renderHUD(cx, cy);
}

function rimShots(cx, cy) { // anneau net autour des tirs ennemis : les vôtres n'en ont pas
  out.save(); out.beginPath(); out.rect(VX, VY, VW * S, VH * S); out.clip();
  for (const b of ebul) {
    const x = OX + (b.x - cx) * S, y = OY + (b.y - cy) * S; if (x < VX - 20 * S || x > VX + (VW + 20) * S) continue;
    for (const [d, l, c] of [[2, 2.6, '#000000'], [2, 1.2, '#ffffff']]) { out.strokeStyle = c; out.lineWidth = l * S; out.beginPath(); out.arc(x, y, (b.r + d) * S, 0, 7); out.stroke(); }
  }
  out.restore();
}
// ---------------------------------------------------------------- HUD (haute résolution)
const txt = (s, ...a) => rawTxt(tr(s), ...a);
function rawTxt(s, x, y, size, col = '#fff', align = 'left', glowCol = null) {
  out.font = `bold ${Math.round(size * S)}px "Trebuchet MS", "Segoe UI", sans-serif`;
  out.textAlign = align; out.textBaseline = 'middle';
  if (glowCol) { out.shadowColor = glowCol; out.shadowBlur = 8 * S; }
  if (save.con) { if (col === '#9fb0d0') col = '#ffffff'; out.strokeStyle = '#000000'; out.lineWidth = 2.4 * S; out.lineJoin = 'round'; out.strokeText(s, OX + x * S, OY + y * S); }
  else { out.fillStyle = 'rgba(0,0,0,0.6)'; out.fillText(s, OX + x * S + S * 0.6, OY + y * S + S * 0.6); }
  out.fillStyle = col; out.fillText(s, OX + x * S, OY + y * S);
  out.shadowBlur = 0;
}
function bar(x, y, w, h, v, col, back = 'rgba(0,0,0,0.5)') {
  if (save.con) { out.fillStyle = '#000000'; out.fillRect(OX + (x - 1) * S, OY + (y - 1) * S, (w + 2) * S, (h + 2) * S); }
  out.fillStyle = back; out.fillRect(OX + x * S, OY + y * S, w * S, h * S);
  out.fillStyle = col; out.fillRect(OX + x * S, OY + y * S, w * S * clamp(v, 0, 1), h * S);
  out.strokeStyle = save.con ? '#ffffff' : 'rgba(255,255,255,0.35)'; out.lineWidth = Math.max(1, S * 0.4); out.strokeRect(OX + x * S, OY + y * S, w * S, h * S);
}
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }
const fit = (s, z, w) => { out.font = `bold ${Math.round(z * S)}px "Trebuchet MS", "Segoe UI", sans-serif`; return Math.min(z, z * w * S / Math.max(1, out.measureText(tr(s)).width)); }; // taille réduite si le texte dépasse la largeur w
function shift(dx, dy, f) { const o = [OX, OY]; OX += dx * S; OY += dy * S; f(); [OX, OY] = o; } // dessine f décalé, vers un bord de l'écran
const BIG = 1.28; // agrandissement des textes en jeu, au choix du joueur
function grow(ax, ay, f) { // dessine f agrandi autour du point (ax, ay) de l'écran
  if (!save.big) { f(); return; }
  const o = [S, OX, OY]; OX += ax * S * (1 - BIG); OY += ay * S * (1 - BIG); S *= BIG; f(); [S, OX, OY] = o;
}
function renderHUD(cx, cy) {
  for (const p of pops) txt(p.txt, p.x - cx, p.y - cy, save.big ? 8 : 6, p.col, 'center');
  if (state === 'over') return renderOver();
  if (state === 'win') return renderWin();
  if (state === 'mend') return renderModeEnd();
  const p = P;
  if (state === 'play') drawReticle(cx, cy);
  shift(-HX0, -HY0, () => grow(0, 0, () => { // vie, dash, gyro
  txt('PV', 8, 10, 6, '#9fb0d0');
  const hw = 70 + 6 * up('hp'); bar(20, 7, hw, 6, p.hp / p.maxhp, p.hp < 30 ? '#ff3d6a' : '#4ff0ff');
  txt(`× ${mode === 'speed' ? '∞' : Math.max(0, p.lives)}`, 26 + hw, 10, 7, '#ff8a3d');
  if (up('dash')) { txt('DASH', 72, 19, 5, '#9fb0d0'); bar(89, 17, 16, 3, 1 - p.dashCd / 0.6, '#4ff0ff'); }
  txt(ship() ? 'VRILLE' : 'GYRO', 8, 19, 5, '#9fb0d0'); bar(26, 17, 40, 3, p.rollE / 100, p.rolled ? '#ff8a3d' : '#8a97b8');
  }));
  shift(0, -HY0, () => grow(W / 2, 0, () => txt(String(score).padStart(7, '0'), W / 2, 10, 9, '#fff', 'center', '#ff8a3d')));
  shift(HX0, -HY0, () => { let rx = W - 8; if (touch.on && !padOn) { const b = TBTN.find(b => b.id === 'pause'), q = btnPos(b), k = btnR(b), l = (q.x - k - OX) / S; if (l < W && q.x > OX + W * S * 0.7 && q.y - k < OY + 28 * S) rx = l - 5; } // le bouton pause peut mordre sur l'image
  grow(rx, 0, () => {
  if (mode === 'speed') { const d = splitGap(), l = `S${sector + 1} / ${LEVELS.length}`; txt(fmtRun(runTime + time), rx, 9, 8, '#ffffff', 'right'); if (d === null) txt(l, rx, 19, 6, '#9fb0d0', 'right'); else { txt(fmtGap(d), rx, 19, 6.5, gapCol(d), 'right'); txt(l, rx - 34, 19, 6, '#9fb0d0', 'right'); } return; }
  txt(mode === 'surv' ? `VAGUE ${wave.n}` : mode === 'rush' ? `BOSS ${Math.min(rushN + 1, LEVELS.length)}/${LEVELS.length}` : `◆ ${Math.min(shards, shardsTotal)}/${shardsTotal}`, rx, 9, 7, '#7ff6ff', 'right');
  txt(`${mode ? 'DÉFI' : `S${secTxt(sector, stage)}${cyc ? ` · +${cyc}` : ''}`} · ${fmtTime(mode ? runTime + time : time)}`, rx, 19, 6, '#9fb0d0', 'right'); }); });
  const w = WEAPONS[p.weapon];
  shift(-HX0, HY0, () => grow(0, H, () => {
  txt(w.name, 8, H - 12, 7, w.col, 'left', w.col);
  for (let i = 0; i < 3; i++) { out.fillStyle = i < p.wl[p.weapon] ? w.col : 'rgba(255,255,255,0.2)'; out.fillRect(OX + (8 + i * 7) * S, OY + (H - 6) * S, 5 * S, 2 * S); }
  txt(`NOVA ${'✦'.repeat(p.novas)}`, save.big ? 8 : 70, H - (save.big ? 22 : 12), 6, '#fff'); // en grand, au-dessus de l'arme : la barre du boss prend la place
  }));
  shift(0, HY0, () => grow(W / 2, H, () => {
  if (boss && boss.alive && boss.state !== 'intro') {
    txt(LV.boss.short, W / 2, H - 16, 6, LV.boss.eye[0], 'center');
    bar(W / 2 - 80, H - 11, 160, 5, boss.hp / boss.max, LV.boss.eye[boss.phase === 2 ? 1 : 0]);
  }
  const wd = ship() && ents.find(e => e.type === 'warden' && e.alive && e.st0 > 0 && e.max); if (wd) { txt(WARDEN.name, W / 2, H - 16, 6, WARDEN.col, 'center'); bar(W / 2 - 60, H - 11, 120, 4, wd.hp / wd.max, WARDEN.col); }
  const mb = ROOM && ROOM.st === 'fight' && ents.find(e => e.type === 'mini'); if (mb) { txt(MINIS[mb.kind].name, W / 2, H - 16, 6, MINIS[mb.kind].col, 'center'); bar(W / 2 - 60, H - 11, 120, 4, mb.hp / mb.max, MINIS[mb.kind].col); }
  }));
  if (banner && state === 'play') {
    const a = Math.min(1, banner.t * 2, (banner.max - banner.t) * 4);
    out.globalAlpha = a;
    out.fillStyle = 'rgba(10,5,20,0.6)'; out.fillRect(VX, OY + (H * 0.32) * S, VW * S, (banner.sub ? 30 : 20) * S);
    txt(banner.text, W / 2, H * 0.32 + 10, fit(banner.text, save.big ? 13 : 11, W - 16), '#ffffff', 'center', '#ff8a3d');
    if (banner.sub) txt(banner.sub, W / 2, H * 0.32 + 23, fit(banner.sub, save.big ? 8 : 6, W - 16), '#ffd36b', 'center');
    out.globalAlpha = 1;
  }
  if (state === 'pause') {
    out.fillStyle = 'rgba(5,3,12,0.75)'; out.fillRect(VX, VY, VW * S, VH * S);
    txt('PAUSE', W / 2, 42, 18, '#fff', 'center', '#4ff0ff');
    txt(mode ? MODES[mode] + (mode === 'daily' ? ` : ${day.rule.n}` : '') : `Secteur ${secTxt(sector, stage)} : ${LV.name}`, W / 2, 62, 6, '#ffd36b', 'center');
    drawMenu();
    txt(touch.on ? 'Touchez une option' : '↑↓ choisir · Entrée valider · Échap reprendre', W / 2, H - 14, 5, '#9fb0d0', 'center');
  }
  if (state === 'talk') shift(0, HY0, () => save.big ? talkBox(128, 78) : talkBox(142, 56));
  if (isSub()) renderSub();
  if (state === 'play') { shift(HX0, -HY0, drawMap); shift(0, -HY0, drawTuto); }
  if (touch.on && !padOn && state === 'play') drawTouch();
}
function drawReticle(cx, cy) { // coins autour de la cible de la visée assistée
  if (!aimT || P.dead) return; const x = OX + (aimT.x - cx) * S, y = OY + (aimT.y - cy) * S, q = Math.min(22, aimT.r) * S, k = q * 0.4;
  out.strokeStyle = 'rgba(255,211,107,0.75)'; out.lineWidth = Math.max(1, S * 0.6); out.beginPath();
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { out.moveTo(x + u * q, y + v * (q - k)); out.lineTo(x + u * q, y + v * q); out.lineTo(x + u * (q - k), y + v * q); }
  out.stroke();
}
function medalIcon(i, on, x, y, size = 11) { // chrono et cœur sont dessinés : en texte, Android les remplace par des émojis
  const col = on ? '#ffd36b' : '#4a5474', gl = on ? '#ff8a3d' : null; if (i === 1 || i === 2) return txt(MEDALS[i].i, x, y, size, col, 'center', gl);
  const k = size * 0.4 * S, X = OX + x * S, Y = OY + y * S; out.save(); if (gl) { out.shadowColor = gl; out.shadowBlur = 8 * S; }
  out.fillStyle = out.strokeStyle = col; out.lineWidth = k * 0.28; out.beginPath();
  if (i === 0) { out.arc(X, Y + k * 0.1, k * 0.8, 0, 7); out.moveTo(X, Y - k * 0.4); out.lineTo(X, Y + k * 0.1); out.lineTo(X + k * 0.35, Y + k * 0.1); out.moveTo(X - k * 0.3, Y - k * 1.05); out.lineTo(X + k * 0.3, Y - k * 1.05); out.stroke(); }
  else { out.moveTo(X, Y + k * 0.95); out.bezierCurveTo(X - k * 1.7, Y - k * 0.2, X - k * 0.75, Y - k * 1.3, X, Y - k * 0.4); out.bezierCurveTo(X + k * 0.75, Y - k * 1.3, X + k * 1.7, Y - k * 0.2, X, Y + k * 0.95); out.fill(); }
  out.restore();
}
function drawShop() {
  txt(`◆ ${save.bank}`, W - 12, 24, 11, '#7ff6ff', 'right', '#4ff0ff');
  const it = shopDef().items[clamp(menuSel, 0, UPS.length + 2)], c = it.u && upCost(it.u); let d = it.u ? it.u.d : it.d || '';
  if (it.u && it.u.key) d += touch.on && !padOn ? ' · bouton DASH' : ' · touche {dash}';
  txt(d, 253, 193, 6, '#d9e3f0', 'center');
  if (it.u) txt(c === undefined ? 'Niveau maximum' : c > save.bank ? `Il manque ${c - save.bank} éclats` : touch.on ? 'Touchez encore pour acheter' : 'Entrée ou Espace pour acheter', 253, 207, 6.5, c <= save.bank ? '#ffd36b' : '#9fb0d0', 'center');
  drawHeroPreview();
}
// -------------------------------------------------------- portrait du héros
// Chaque pièce d'armure est un volume simple (capsule, ellipse, plaque) éclairé pixel par pixel,
// puis réduit à quelques teintes tramées : un grand sprite « prérendu », recalculé pour chaque couleur d'armure.
const PW = 160, PH = 236, DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const hex3 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const heroSculpt = build => sculpt(PW, PH, build);
function sculpt(PW, PH, build) {
  const c = mkc(PW, PH), x = c.getContext('2d'), im = x.createImageData(PW, PH), D = im.data, Q = HERO_PAL;
  const ink = hex3(Q.k), ramp = a => a.map(hex3), dk = (h, t) => mix3(hex3(h), [10, 8, 22], t), L = [0.42, -0.62, 0.66];
  const M = {
    armor: [dk(Q.d, 0.45), mix3(hex3(Q.d), hex3(Q.g), 0.6), hex3(Q.m), mix3(hex3(Q.m), hex3(Q.l), 0.5), hex3(Q.l), mix3(hex3(Q.l), hex3(Q.w), 0.5), hex3(Q.w)],
    shade: [dk(Q.d, 0.75), dk(Q.d, 0.4), hex3(Q.d), hex3(Q.g), hex3(Q.m), mix3(hex3(Q.m), hex3(Q.l), 0.4)],
    suit: ramp(['#0b0a16', '#141626', '#1f2438', '#2e3650', '#46526e']),
    hot: [dk(Q.o, 0.72), dk(Q.o, 0.4), hex3(Q.o), mix3(hex3(Q.o), hex3(Q.y), 0.6), hex3(Q.y), [255, 255, 240]],
    visor: [dk(Q.b, 0.8), dk(Q.b, 0.45), hex3(Q.b), mix3(hex3(Q.b), hex3(Q.c), 0.55), hex3(Q.c), [240, 255, 255]],
    glow: [hex3(Q.o), hex3(Q.y), [255, 255, 230], [255, 255, 255]], cyan: [hex3(Q.b), hex3(Q.c), hex3(Q.c), [240, 255, 255]],
  };
  const put = (X, Y, p) => { if (X < 0 || Y < 0 || X >= PW || Y >= PH) return; const i = (Y * PW + X) * 4; D[i] = p[0]; D[i + 1] = p[1]; D[i + 2] = p[2]; D[i + 3] = 255; };
  // f(X, Y) rend [distance au bord (négative dedans), nx, ny]
  const solid = (f, bb, mat, o = {}) => {
    const R = M[mat], e = o.edge ?? 1.5, hit = [];
    for (let Y = Math.floor(bb[1] - 3); Y <= bb[3] + 3; Y++) for (let X = Math.floor(bb[0] - 3); X <= bb[2] + 3; X++) {
      if (X < 0 || Y < 0 || X >= PW || Y >= PH || (o.clip && !o.clip[Y * PW + X])) continue;
      const [d, nx, ny] = f(X + 0.5, Y + 0.5); if (d > e) continue;
      if (d > 0) { put(X, Y, ink); continue; }
      hit[Y * PW + X] = 1;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), dif = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      let v = 0.1 + 0.72 * dif + 0.55 * Math.pow(dif, 14) + (o.lift || 0) - Math.max(0, ny) * 0.12;
      const q = Math.max(0, Math.min(R.length - 1.01, v * (R.length - 1) + (DITHER[(Y & 3) * 4 + (X & 3)] / 16 - 0.5) * 0.75));
      let p = R[Math.round(q)];
      if (nx < -0.72 && !o.flat) p = mix3(p, [70, 150, 215], 0.42); // liseré froid venu du ciel
      put(X, Y, p);
    }
    return hit;
  };
  const cap = (x0, y0, r0, x1, y1, r1, mat, o) => { const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1, m = Math.max(r0, r1);
    return solid((X, Y) => { const t = clamp(((X - x0) * dx + (Y - y0) * dy) / l2, 0, 1), r = r0 + (r1 - r0) * t, ax = X - x0 - dx * t, ay = Y - y0 - dy * t; return [Math.hypot(ax, ay) - r, ax / r, ay / r]; }, [Math.min(x0, x1) - m, Math.min(y0, y1) - m, Math.max(x0, x1) + m, Math.max(y0, y1) + m], mat, o); };
  const ell = (cx, cy, rx, ry, rot, mat, o) => { const C = Math.cos(rot), S2 = Math.sin(rot), m = Math.max(rx, ry);
    return solid((X, Y) => { const a = ((X - cx) * C + (Y - cy) * S2) / rx, b = (-(X - cx) * S2 + (Y - cy) * C) / ry, k = Math.hypot(a, b); return [(k - 1) * Math.min(rx, ry), a * C - b * S2, a * S2 + b * C]; }, [cx - m, cy - m, cx + m, cy + m], mat, o); };
  // plaque : polygone convexe à bords biseautés, légèrement bombé
  const plate = (pts, mat, o = {}) => { const bev = o.bev ?? 5, n = pts.length, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], mx = (bb[0] + bb[2]) / 2, my = (bb[1] + bb[3]) / 2;
    return solid((X, Y) => { let d = -1e9, ux = 0, uy = 0; for (let i = 0; i < n; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n], l = Math.hypot(bx - ax, by - ay), nx = (by - ay) / l, ny = -(bx - ax) / l, e = (X - ax) * nx + (Y - ay) * ny; if (e > d) { d = e; ux = nx; uy = ny; } }
      const k = Math.max(0, 1 + d / bev) * 0.8; return [d, ux * k + (X - mx) / (bb[2] - bb[0]) * 0.7 * (1 - k), uy * k + (Y - my) / (bb[3] - bb[1]) * 0.7 * (1 - k)]; }, bb, mat, o); };
  const line = (pts, col = ink, hi) => { for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [u, v] = pts[i], n = Math.ceil(Math.max(Math.abs(u - a), Math.abs(v - b))); for (let k = 0; k <= n; k++) { const X = Math.round(a + (u - a) * k / n), Y = Math.round(b + (v - b) * k / n); if (hi) put(X, Y + 1, hi); put(X, Y, col); } } };
  build({ cap, ell, plate, line, Q, hex3 }); x.putImageData(im, 0, 0); return c;
}
const heroLower = ({ cap, ell, plate, line }) => {
  // jambe arrière
  cap(66, 128, 12, 50, 164, 9, 'suit'); cap(52, 146, 10.5, 49, 158, 9, 'shade'); cap(49, 172, 8, 42, 206, 7.5, 'suit');
  plate([[39, 172], [58, 172], [55, 205], [34, 207]], 'shade'); plate([[31, 205], [54, 204], [60, 217], [60, 223], [26, 223], [27, 214]], 'shade'); plate([[25, 222], [61, 222], [61, 227], [25, 227]], 'suit', { bev: 2 }); ell(50, 167, 8.5, 9, 0, 'shade'); ell(50, 167, 3.2, 3.6, 0, 'hot');
  // jambe avant
  cap(84, 128, 13, 100, 164, 10, 'suit'); plate([[80, 130], [98, 127], [110, 156], [93, 162]], 'armor'); line([[88, 137], [101, 134]]);
  cap(101, 172, 8.5, 107, 206, 8, 'suit'); plate([[91, 170], [113, 170], [118, 204], [98, 207]], 'armor'); line([[97, 182], [114, 180]]); line([[99, 195], [116, 193]]);
  plate([[98, 204], [120, 203], [133, 214], [135, 223], [95, 223], [94, 213]], 'armor'); line([[108, 206], [112, 214], [134, 216]]); plate([[93, 222], [136, 222], [136, 227], [93, 227]], 'suit', { bev: 2 }); plate([[121, 214], [132, 215], [133, 219], [121, 219]], 'hot', { bev: 2, edge: 1 });
  ell(102, 166, 10.5, 11, 0, 'armor'); ell(103, 166, 4, 4.5, 0, 'hot');
  // bassin
  plate([[58, 114], [94, 114], [98, 126], [82, 141], [70, 141], [55, 126]], 'suit'); plate([[70, 122], [85, 122], [82, 141], [73, 141]], 'armor'); plate([[54, 117], [68, 119], [64, 137], [50, 131]], 'shade'); plate([[87, 119], [100, 117], [104, 131], [91, 137]], 'armor');
};
const heroUpper = ({ cap, ell, plate, line, Q, hex3 }) => {
  // propulseur dorsal
  plate([[30, 62], [46, 58], [48, 104], [34, 108], [28, 100]], 'shade'); cap(35, 104, 6, 33, 113, 7.5, 'suit'); cap(33, 114, 5, 32.6, 116, 5, 'hot'); line([[31, 74], [47, 71]]); line([[31, 88], [47, 86]]); plate([[34, 77], [42, 75], [42, 83], [34, 85]], 'hot', { bev: 2, edge: 1 });
  // bras arrière
  cap(46, 72, 9, 38, 96, 8, 'suit'); cap(38, 98, 7.5, 50, 116, 7, 'suit'); plate([[30, 95], [44, 91], [56, 110], [46, 121]], 'shade'); ell(53, 118, 7, 6.5, 0.4, 'suit'); ell(45, 70, 13, 12, -0.3, 'shade'); line([[35, 74], [46, 80], [56, 76]]);
  // taille et torse
  plate([[60, 94], [92, 94], [90, 118], [62, 118]], 'suit', { bev: 9 }); line([[62, 101], [91, 101]]); line([[63, 107], [90, 107]]);
  plate([[56, 112], [96, 112], [97, 120], [55, 120]], 'hot', { bev: 3 }); plate([[70, 110], [84, 110], [84, 122], [70, 122]], 'armor', { bev: 3 });
  plate([[52, 58], [100, 58], [106, 76], [96, 98], [60, 98], [48, 76]], 'armor', { bev: 9, lift: 0.08 }); line([[77, 59], [78, 70]]); line([[51, 77], [66, 82], [70, 97]]); line([[104, 77], [91, 82], [88, 97]]);
  plate([[68, 90], [90, 90], [86, 98], [72, 98]], 'shade', { bev: 3 });
  ell(79, 79, 9, 9, 0, 'suit'); ell(79, 79, 6.4, 6.4, 0, 'hot', { edge: 1 }); ell(79.5, 78.5, 3.4, 3.4, 0, 'glow', { edge: 0, flat: 1, lift: 0.5 });
  // cou et casque
  cap(75, 50, 8, 76, 60, 9, 'suit'); cap(58, 59, 5.5, 78, 64, 7, 'hot'); cap(78, 64, 7, 95, 57, 5, 'hot'); line([[60, 62], [77, 67], [92, 61]]); line([[66, 57], [80, 61]]);
  const h = ell(76, 32, 22.5, 23.5, 0.08, 'armor'); plate([[66, 41], [97, 41], [96, 50], [84, 57], [70, 54]], 'armor', { bev: 5 });
  line([[62, 16], [58, 30], [61, 45]], undefined, null); plate([[64, 5], [84, 6], [90, 13], [66, 12]], 'hot', { bev: 3, edge: 1, clip: h });
  plate([[70, 25], [98, 23], [101, 34], [95, 42], [73, 42], [67, 34]], 'suit', { bev: 3, edge: 1.2 }); plate([[72, 27.5], [96.5, 26], [98.5, 34], [94, 39.5], [74.5, 39.5], [70, 34]], 'visor', { bev: 6, edge: 0, lift: 0.08 });
  line([[75, 30], [83, 29.4]], [240, 255, 255]); line([[74, 32], [78, 31.8]], [240, 255, 255]); line([[90, 37], [94, 36]], hex3(Q.c));
  line([[84, 47], [93, 46]]); line([[85, 50], [91, 49]]);
  ell(59, 34, 7.5, 9, 0, 'shade'); ell(59, 34, 3.6, 4.4, 0, 'hot', { edge: 1 }); cap(55, 26, 1.8, 48, 6, 1, 'shade', { edge: 1 }); ell(48, 5, 2.2, 2.2, 0, 'cyan', { edge: 1, lift: 0.4 });
  // bras-canon
  cap(105, 74, 10, 112, 92, 8.5, 'suit'); cap(112, 97, 10, 128, 108, 10.5, 'armor'); cap(127, 107, 11.5, 141, 116, 10.5, 'shade'); cap(131, 110, 12.2, 133, 111.4, 12.2, 'armor'); cap(142, 117, 8.5, 149, 121.6, 8, 'suit'); ell(151, 123, 4.6, 6.6, 0.55, 'cyan', { edge: 1, lift: 0.3 });
  plate([[113, 94], [122, 100], [119, 105], [110, 99]], 'hot', { bev: 2, edge: 1 }); line([[122, 116], [129, 100]]); ell(113, 95, 5, 5, 0, 'shade', { edge: 1 });
  ell(105, 69, 15.5, 14, 0.35, 'armor'); line([[93, 76], [106, 81], [118, 75]]); plate([[101, 60], [112, 62], [111, 66], [100, 64]], 'hot', { bev: 2, edge: 1 });
};
const PORTRAITS = {}, mixHex = (a, b, t) => `rgb(${mix3(hex3(a), hex3(b), t).map(Math.round)})`;
function drawPortrait(X, Y, u) { // X, Y : coin haut gauche à l'écran ; u : taille d'un pixel du portrait
  const pt = PORTRAITS[save.skin] ||= [heroSculpt(heroLower), heroSculpt(heroUpper)], up = Math.round(Math.sin(clock * 2) * 0.9), px = (a, b, w, h) => out.fillRect(Math.round(X + a * u), Math.round(Y + b * u), Math.ceil(w * u), Math.ceil(h * u));
  // ombre au sol et écharpe qui flotte
  out.fillStyle = 'rgba(0,0,0,0.45)'; for (let i = 0; i < 5; i++) px(18 + i * 5, 224 + (i < 3 ? 2 - i : i - 2), 128 - i * 10, 3);
  const ds = mixHex(HERO_PAL.o, '#1a0a1c', 0.55);
  for (const [o, n, w0, a, b] of [[9, 52, 11, ds, HERO_PAL.o], [0, 60, 13, HERO_PAL.o, HERO_PAL.y]]) for (let i = 0; i < n; i++) {
    const t = i / n, q = clock * 3.2 - i * 0.12 + o, w = Math.round(w0 * (1 - t * 0.4)), y = Math.round(51 + up + o * 1.2 - t * 12 + Math.sin(q) * (1 + t * 8)), lit = Math.cos(q) > 0.2;
    out.fillStyle = HERO_PAL.k; px(60 - i, y - 1, 1, w + 2); out.fillStyle = a; px(60 - i, y, 1, w); out.fillStyle = b; px(60 - i, y, 1, lit ? Math.round(w * 0.5) : 2); out.fillStyle = ds; px(60 - i, y + w - 2, 1, 2);
  }
  out.imageSmoothingEnabled = false; out.drawImage(pt[0], X, Y, PW * u, PH * u); out.drawImage(pt[1], X, Math.round(Y + up * u), PW * u, PH * u);
  // lueurs : visière, cœur, canon
  out.save(); out.globalCompositeOperation = 'lighter';
  for (const [a, b, r, col, k] of [[86, 33, 30, HERO_PAL.c, 0.3], [79, 79, 26, HERO_PAL.o, 0.42 + 0.16 * Math.sin(clock * 3)], [151, 123, 24, HERO_PAL.c, 0.4 + 0.15 * Math.sin(clock * 4)]]) {
    const cx = X + a * u, cy = Y + (b + up) * u, gr = out.createRadialGradient(cx, cy, 0, cx, cy, r * u); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); out.globalAlpha = k; out.fillStyle = gr; out.fillRect(cx - r * u, cy - r * u, 2 * r * u, 2 * r * u);
  }
  out.restore();
}
function drawHeroPreview() { // aperçu de l'armure
  const u = Math.max(1, Math.round(S * 0.62)); drawPortrait(Math.round(OX + 56 * S - PW * u / 2), Math.round(OY + 206 * S - PH * u), u);
}
function drawMedals() {
  const X = i => 190 + i * 52; MEDALS.forEach((m, i) => txt(m.n, X(i), 56, 5.5, '#9fb0d0', 'center'));
  LEVELS.forEach((l, s) => { const y = 76 + s * Math.min(26, 112 / LEVELS.length); txt(`${s + 1}. ${l.name}`, 24, y - 3, 6.5, s <= save.unlocked ? '#ffffff' : '#5f6b8c'); txt(`moins de ${fmtTime(PAR[s])}`, 24, y + 7, 5, '#9fb0d0'); MEDALS.forEach((m, i) => medalIcon(i, save.med[s] >> i & 1, X(i), y, 13)); });
  txt('Temps : finir assez vite · Éclats : autant que le secteur en contient · Secrets : toutes les zones cachées', W / 2, 182, 5, '#d9e3f0', 'center');
}
function renderSub() { // commandes, options, placement des boutons
  out.fillStyle = 'rgba(5,3,12,0.8)'; out.fillRect(VX, VY, VW * S, VH * S);
  if (state === 'btns') return drawBtnEdit();
  txt(OPTS[state] || { opt: 'OPTIONS', help: 'COMMANDES', map: 'SECTEURS', shop: 'ATELIER', medals: 'MÉDAILLES', modes: 'DÉFIS', coll: 'COLLECTION', ach: 'SUCCÈS', arch: 'ARCHIVES', move: 'TRANSFERT', home: 'PLEIN ÉCRAN', keys: 'TOUCHES' }[state], W / 2, state === 'shop' || state === 'keys' ? 24 : state === 'map' ? 20 : 30, 14, '#fff', 'center', '#4ff0ff');
  if (state === 'help') controlsHelp(62);
  if (state === 'shop') drawShop();
  if (state === 'map') drawMapFoot();
  if (state === 'modes') drawModes();
  if (state === 'medals') drawMedals();
  if (state === 'ach') drawAch();
  if (state === 'move') drawMove();
  if (state === 'home') drawHome();
  if (state === 'keys') drawKeys();
  if (state === 'arch') drawArch();
  drawBack(); drawMenu();
}
// ---------------------------------------------------------------- tutoriel, mini-carte, options
const TUTO = [ // de la tuile x0 à x1 du secteur 1 ; ok() valide l'étape
  { x0: 0, x1: 9, k: '{left} {right} : avancer', get t() { return save.lh ? 'Glissez à droite de l\'écran : avancer' : 'Glissez à gauche de l\'écran : avancer'; }, ok: () => P.x > 8 * T },
  { x0: 8, x1: 20, k: '{jump} : sauter (maintenir = plus haut)', t: 'SAUT : sauter (maintenir = plus haut)', ok: () => P.x > 14 * T && P.y < 35 * T },
  { x0: 17, x1: 32, k: '{fire} ou clic gauche : tirer. La souris vise partout', t: 'TIR : tirer. Le stick donne la direction', p: '{fire} : tirer. Le stick droit vise et tire partout', ok: () => pbul.length > 0 },
  { x0: 31, x1: 45, k: 'Tirez sur les capsules flottantes : elles contiennent des bonus', t: 'Tirez sur les capsules flottantes : bonus !', ok: () => P.x > 43 * T },
  { x0: 43, x1: 57, k: '{arc} ou clic droit (maintenir) : arc électrique', t: 'ARC (maintenir) : rayon électrique', p: '{arc} (maintenir) : arc électrique', ok: () => P.arc },
  { x0: 60, x1: 95, k: '{down} + {jump} : descendre à travers une plateforme', t: 'Stick bas + SAUT : traverser une plateforme', ok: () => P.drop > 0, when: () => P.onGround && tget(Math.floor((P.x + 6) / T), Math.floor((P.y + P.h + 1) / T)) === ONEWAY },
  { x0: 130, x1: 141, k: '{roll} : mode boule, pour passer dans les tunnels', t: 'GYRO : mode boule, pour passer dans les tunnels', ok: () => P.rolled, y: 30 },
  { x0: 184, x1: 226, k: '{nova} : bombe Nova, elle nettoie tout l\'écran', t: 'NOVA : elle nettoie tout l\'écran', ok: () => novaFx > 0 },
];
let tip = null, tipA = 0;
// près d'un passage réservé à une amélioration : dit laquelle, ou comment s'en servir si on l'a déjà
function gateTip() {
  const x = (P.x + 6) / T, y = (P.y + P.h) / T;
  for (const k of ['dash', 'jump']) for (const q of SECRETS) { // le champ de force passe avant la corniche voisine
    if (q.need !== k || q.found) continue; const dash = q.need === 'dash', bas = q.y + q.h + (dash ? 0 : 7); // rangée du sol
    if (x < q.x - (dash ? 6 : 3) || x > q.x + q.w + (dash ? 6 : 3) || y > bas + 0.5 || y < bas - (dash ? 1.9 : 5)) continue;
    const buy = `(atelier, ${UPS.find(u => u.k === q.need).cost[0]} ◆)`;
    const s = dash ? (up('dash') ? null : `Champ de force : il faut le DASH ${buy}`) : (up('jump') ? null : `Corniche : il faut le DOUBLE SAUT ${buy}`);
    if (s) return { k: s, t: s };
    return dash ? { k: '{dash} face au rideau : le dash traverse le champ de force', t: 'Stick vers le rideau + DASH : traverser le champ de force' } : { k: '{jump}, puis encore {jump} en l\'air : atteindre la corniche', t: 'SAUT, puis encore SAUT en l\'air : atteindre la corniche' };
  }
  return null;
}
const HATCH_TIP = { k: 'Trappe : {down} + {jump} pour descendre', t: 'Trappe : stick vers le bas + SAUT pour descendre' };
let hatchT = 0, hatchAt = null; // le conseil reste un instant après le passage
function hatchTip(dt) {
  const x = (P.x + 6) / T, y = (P.y + P.h) / T, h = HATCHES.find(h => x > h.x - 2 && x < h.x + 5 && Math.abs(y - h.y) < 0.6);
  hatchT = h ? 1.6 : hatchT - dt; if (h) hatchAt = h;
  return hatchT > 0 && HATCHES.includes(hatchAt) && !hatchAt.q.found && y < hatchAt.y + 1 ? HATCH_TIP : null;
}
const SKY_TIP = { k: 'Souffle : sautez sur la plaque pour prendre la voie haute', t: 'Souffle : sautez sur la plaque pour prendre la voie haute' };
function skyTip() { const x = (P.x + 6) / T, y = (P.y + P.h) / T; return DEEPS.some(q => q.sky && !q.found && q.lifts.some(l => x > l.x - 4 && x < l.x + 5 && Math.abs(y - l.gy) < 1)) ? SKY_TIP : null; }
function updateTuto(dt) {
  let cur = null;
  if (save.tuto && !mode && sector === 0 && !stage && !bossLocked && !P.dead) TUTO.forEach((q, i) => {
    if (save.tut >> i & 1) return; const x = P.x / T;
    if (q.ok()) { if (x >= q.x0 - 1 || i > 1) { save.tut |= 1 << i; writeSave(); } return; }
    if (!cur && x >= q.x0 && x <= q.x1 && (!q.y || P.y > q.y * T) && (!q.when || q.when())) cur = q;
  });
  if (!cur && save.tuto && !bossLocked && !P.dead) cur = hatchTip(dt) || gateTip() || skyTip();
  if (cur) tip = cur; tipA = clamp(tipA + (cur ? 4 : -4) * dt, 0, 1); if (!tipA) tip = null;
}
const tipText = () => padOn ? tip.p || tip.k : touch.on ? tip.t : tip.k;
function drawTuto() {
  if (!tip || banner) return; const s = tr(tipText()), z = fit(s, save.big ? 9 : 7, W - 34); out.font = `bold ${Math.round(z * S)}px "Trebuchet MS", "Segoe UI", sans-serif`; const w = out.measureText(s).width / S + 22, y = save.big ? 44 : 40;
  out.globalAlpha = tipA; out.fillStyle = 'rgba(10,6,24,0.82)'; out.fillRect(OX + (W / 2 - w / 2) * S, OY + (y - 8) * S, w * S, 16 * S); out.fillStyle = '#4ff0ff'; out.fillRect(OX + (W / 2 - w / 2) * S, OY + (y - 8) * S, 2 * S, 16 * S); rawTxt(s, W / 2 + 1, y, z, '#ffffff', 'center'); out.globalAlpha = 1;
}
// mini-carte : ne montre que les zones déjà explorées
const mapCvs = mkc(1, 1); let mapSeen = null, mapC = null, mapLast = -1;
function resetMap() { mapCvs.width = LW; mapCvs.height = LH; mapC = mapCvs.getContext('2d'); mapSeen = new Uint8Array(LW * LH); mapLast = -1; }
function updateMap() {
  const px = Math.floor((P.x + 6) / T), py = Math.floor((P.y + 8) / T), k = py * LW + px; if (k === mapLast) return; mapLast = k;
  for (let y = Math.max(0, py - 9); y <= Math.min(LH - 1, py + 9); y++) for (let x = Math.max(0, px - 14); x <= Math.min(LW - 1, px + 14); x++) {
    const i = y * LW + x; if (mapSeen[i]) continue; mapSeen[i] = 1; const t = map[i];
    mapC.fillStyle = t === ONEWAY ? '#8fa0c4' : isHazard(t) ? '#ff4f8b' : t === GATE ? '#4ff0ff' : t === BREAK ? '#ffb43d' : isSolid(t) ? (isSolid(tget(x, y - 1)) ? 'rgba(90,70,130,0.9)' : '#3fe0c5') : 'rgba(20,14,40,0.75)'; mapC.fillRect(x, y, 1, 1);
  }
}
function drawMap() {
  if (!save.map || bossLocked) return; const w = 72, h = 32, x0 = W - w - 8, y0 = save.big ? 33 : 27, sx = clamp(P.x / T - w / 2, 0, LW - w), sy = clamp(P.y / T - h / 2, 0, LH - h), at = (X, Y) => [OX + (x0 + X - sx) * S, OY + (y0 + Y - sy) * S];
  out.fillStyle = 'rgba(8,5,20,0.5)'; out.fillRect(OX + x0 * S, OY + y0 * S, w * S, h * S); out.imageSmoothingEnabled = false; out.globalAlpha = 0.85; out.drawImage(mapCvs, sx, sy, w, h, OX + x0 * S, OY + y0 * S, w * S, h * S);
  const dot = (X, Y, r, c) => { if (X < sx || X > sx + w || Y < sy || Y > sy + h) return; const [a, b] = at(X, Y); out.fillStyle = c; out.fillRect(a - r * S / 2, b - r * S / 2, r * S, r * S); };
  for (const e of ents) if (e.type === 'check') dot(e.x / T, e.y / T + 1, 2, e.on ? '#4ff0ff' : '#7a6aa8'); else if (e.type === 'pod' && mapSeen[Math.floor(e.y / T) * LW + Math.floor(e.x / T)]) dot(e.x / T + 0.5, e.y / T, 1.6, '#ffd36b');
  dot(ARENA + 12, 32, 4, '#ff3d6a'); if (ROOM && ROOM.st !== 'done') dot(ROOM.x0 + 11, ROOM.gy - 5, 3, '#ffb43d'); if (Math.floor(clock * 4) % 4) dot(P.x / T + 0.4, P.y / T + 0.6, 2.6, '#ffffff');
  out.globalAlpha = 1; out.strokeStyle = 'rgba(160,180,255,0.4)'; out.lineWidth = Math.max(1, S * 0.4); out.strokeRect(OX + x0 * S, OY + y0 * S, w * S, h * S);
}
const SOFT = [1, 0.35, 0]; // part gardée des secousses et des flashs : normaux, réduits, coupés
const QN = ['AUTO', 'HAUTE', 'ÉCO'], BS = [0.8, 1, 1.2, 1.4], BA = [0.15, 0.35, 0.65], BI = [0.45, 0.8, 1], onoff = v => v ? 'OUI' : 'NON', gauge = v => '■'.repeat(v) + '□'.repeat(10 - v);
function setOpt(k, v) { save[k] = v; writeSave(); applyOpts(); }
function applyOpts() { AU.setVol(save.mus / 10, save.sfx / 10); lowQ = save.q === 2; slowT = 0; }
const optItem = (label, k, n, d) => { const f = d => setOpt(k, (save[k] + d + n) % n); return { label, d, act: () => f(1), adj: f }; };
const handAdj = () => { for (const k in save.btn) if (k !== 'pause') save.btn[k][0] = 1 - save.btn[k][0]; setOpt('lh', save.lh ? 0 : 1); }; // les boutons déjà déplacés changent aussi de côté
const handItem = d => ({ label: `MODE GAUCHER : ${onoff(save.lh)}`, d, act: handAdj, adj: handAdj });
function optDef() { // cinq rubriques, puis des lignes assez hautes pour le doigt, chacune avec son explication
  const it = optItem, go = k => () => { state = k; }, vol = (label, k, d) => { const f = d => setOpt(k, clamp(save[k] + d, 0, 10)); return { label: `${label} ${gauge(save[k])}`, d, act: () => setOpt(k, (save[k] + 1) % 11), adj: f }; };
  const lang = () => { save.lang = LANG === 'fr' ? 'en' : 'fr'; writeSave(); setLang(); }, soft = k => ['NORMAUX', 'RÉDUITS', 'NON'][save[k]];
  const items = {
    opt: () => [{ label: 'SON', d: 'Musique et effets', act: go('osnd') }, { label: 'IMAGE ET CONFORT', d: 'Lumière, secousses, flashs, mini-carte', act: go('oimg') },
      { label: 'LISIBILITÉ', d: 'Textes, contraste, tirs ennemis', act: go('ovis') }, { label: 'AIDES', d: 'Visée, tir automatique, conseils', act: go('oaid') }, { label: 'COMMANDES', d: touch.on ? 'Boutons, mode gaucher, touches' : 'Clavier et manette', act: go('octl') },
      { label: `LANGUE / LANGUAGE : ${LANG === 'fr' ? 'FRANÇAIS' : 'ENGLISH'}`, act: lang, adj: lang }, ...(helpFrom === 'title' ? [{ label: 'TRANSFÉRER MA PARTIE', d: 'Vers un autre appareil', act: go('move') }] : [])],
    osnd: () => [vol('MUSIQUE', 'mus', 'Volume de la musique'), vol('EFFETS', 'sfx', 'Volume des tirs, des explosions et des menus')],
    oimg: () => [it(`LUMIÈRE ET REFLETS : ${QN[save.q]}`, 'q', 3, 'Éco : plus fluide sur un appareil lent'), it(`TREMBLEMENTS D'ÉCRAN : ${soft('shk')}`, 'shk', 3, 'Secousses lors des chocs et des explosions'), it(`FLASHS : ${soft('fla')}`, 'fla', 3, 'Éclairs plein écran et clignotement rouge'),
      ...(touch.on ? [it(`VIBRATIONS : ${onoff(save.vib)}`, 'vib', 2, 'Le téléphone vibre quand vous êtes touché')] : []), it(`MINI-CARTE : ${onoff(save.map)}`, 'map', 2, 'Zones déjà explorées, en haut à droite')],
    ovis: () => [it(`TEXTES EN JEU : ${save.big ? 'GRANDS' : 'NORMAUX'}`, 'big', 2, 'Vie, score, messages et dialogues'), it(`CONTRASTE RENFORCÉ : ${onoff(save.con)}`, 'con', 2, 'Décor assombri, textes et jauges cernés de noir'), it(`TIRS ENNEMIS CERNÉS : ${onoff(save.rim)}`, 'rim', 2, 'Un anneau blanc et noir, visible sans les couleurs')],
    oaid: () => [it(`VISÉE ASSISTÉE : ${['NON', 'LÉGÈRE', 'FORTE'][save.aim]}`, 'aim', 3, 'Vos tirs s\'orientent vers l\'ennemi le plus proche'), it(`TIR AUTOMATIQUE : ${save.auto ? 'OUI (DÉGÂTS −35 %)' : 'NON'}`, 'auto', 2, 'Tire tout seul dès qu\'une cible est à portée'), it(`AIDE SI ÉCHECS RÉPÉTÉS : ${onoff(save.assist)}`, 'assist', 2, 'Après plusieurs échecs, vous subissez moins de dégâts'), { label: `CONSEILS : ${onoff(save.tuto)}`, d: 'Explications affichées au bon moment', act: tutoAdj, adj: tutoAdj }],
    octl: () => [...(touch.on ? [{ label: 'BOUTONS TACTILES…', d: 'Taille, visibilité et position', act: go('btns') }, handItem('Stick à droite, boutons à gauche')] : []), { label: 'TOUCHES ET MANETTE…', d: 'Choisir les touches de chaque action', act: go('keys') }, { label: 'VOIR LES COMMANDES', d: 'Rappel de toutes les actions', act: () => openHelp('octl') }],
  }[state]();
  if (!touch.on) items.push({ label: 'RETOUR', act: closeHelp }); // au doigt, le bouton en haut à gauche suffit
  if (state === 'opt') items.forEach((m, i) => { m.r = [28 + (i % 2) * 174, 54 + (i >> 1) * 38, 170, 34]; });
  return { y: 66, gap: 27, items };
}
function tutoAdj() { save.tut = 0; setOpt('tuto', save.tuto ? 0 : 1); }
// boutons tactiles : position personnalisable
const btnPos = b => { const q = save.btn[b.id]; return q ? { x: q[0] * cvs.width, y: q[1] * cvs.height } : { x: (save.lh && b.id !== 'pause' ? 1 - b.rx : b.rx) * cvs.width, y: b.ry * cvs.height }; };
const btnR = b => b.r * BS[save.bs] * Math.min(cvs.width, cvs.height);
let dragB = null;
function editTouch(e) {
  if (e.type === 'touchstart') { const t = e.changedTouches[0], q = evPos(t), id = btnAt(q.x, q.y); dragB = id ? { id, t: t.identifier } : null; }
  for (const t of e.touches) if (dragB && t.identifier === dragB.t) { const q = evPos(t); save.btn[dragB.id] = [clamp(q.x / cvs.width, 0.03, 0.97), clamp(q.y / cvs.height, 0.05, 0.95)]; }
  if (e.type === 'touchend' && dragB) { dragB = null; writeSave(); }
}
function drawBtnEdit() {
  out.fillStyle = 'rgba(5,3,12,0.88)'; out.fillRect(VX, VY, VW * S, VH * S); txt('PLACEZ LES BOUTONS', W / 2, 24, 12, '#fff', 'center', '#4ff0ff'); txt(save.lh ? 'Faites glisser chaque bouton. Le stick apparaît sous le doigt, dans la moitié droite.' : 'Faites glisser chaque bouton. Le stick apparaît sous le doigt, dans la moitié gauche.', W / 2, 40, 5.5, '#d9e3f0', 'center'); drawBack(); drawMenu(); drawTouch();
}

function controlsHelp(y0) {
  if (touch.on) {
    const L = [
      [save.lh ? 'Stick (moitié droite)' : 'Stick (moitié gauche)', 'bouger · viser haut / bas · accroupi'],
      ['SAUT', 'sauter (stick bas + SAUT : traverser)'],
      ['TIR · ARC', 'tirer · arc électrique (maintenir)'],
      ['GYRO', 'boule, puis TIR pour poser des mines'],
      ['DASH · double saut', up('dash') || up('jump') ? 'bouton DASH · SAUT encore en l\'air' : 'à débloquer dans l\'atelier'],
      ['NOVA · ARME', 'smart bomb · changer d\'arme'],
      ['Manette Bluetooth', '{pjump} saut · {pfire} tir · {parc} arc · {proll} gyro · {pnova} nova · stick droit = visée'],
    ];
    L.forEach(([a, b], i) => { txt(a, W / 2 - 8, y0 + i * 12, 6, '#ffd36b', 'right'); txt(b, W / 2 + 8, y0 + i * 12, 6, '#d9e3f0', 'left'); });
    return;
  }
  const L = [
    ['Bouger / viser', '{move} · souris'],
    ['Sauter', '{jumps}  (Bas + Saut : traverser)'],
    ['Tirer', '{fires} / clic gauche'],
    ['Arc électrique (maintenir)', '{arcs} / clic droit'],
    ['Gyro (boule) · mines', '{rolls}  puis Tirer'],
    ['Dash · double saut (atelier)', '{dashs} · Saut en l\'air'],
    ['Nova (smart bomb)', '{novas}'],
    ['Changer d\'arme', '{swaps}'],
    ['Pause · Son · Plein écran', `{pause}${boundKey('KeyM') ? '' : ' · M'}${boundKey('KeyF') ? '' : ' · F'}`],
  ];
  L.forEach(([a, b], i) => { txt(a, W / 2 - 8, y0 + i * 11, 6, '#ffd36b', 'right'); txt(b, W / 2 + 8, y0 + i * 11, 6, '#d9e3f0', 'left'); });
  txt('Manette : {pjump} saut · {pfire} tir · {parc} arc · {proll} gyro · {pnova} nova · {pswap} arme · {pdash} dash · stick droit = visée 360°', W / 2, y0 + L.length * 11 + 4, 5, '#9fb0d0', 'center');
}
function drawRotate() { // téléphone tenu en portrait dans un navigateur
  const w = cvs.width, h = cvs.height, m = w * 0.16, a = Math.min(1, Math.max(0, Math.sin(clock * 1.6) * 1.4 + 0.5)) * Math.PI / 2;
  out.setTransform(1, 0, 0, 1, 0, 0); out.globalAlpha = 1; out.fillStyle = '#05030c'; out.fillRect(0, 0, w, h);
  out.save(); out.translate(w / 2, h * 0.4); out.rotate(-a); out.lineWidth = m * 0.08; out.strokeStyle = '#4ff0ff'; out.strokeRect(-m * 0.5, -m * 0.95, m, m * 1.9); out.fillStyle = '#ff8a3d'; out.fillRect(-m * 0.15, m * 0.72, m * 0.3, m * 0.08); out.restore();
  out.textAlign = 'center'; out.textBaseline = 'middle'; const l = (s, y, k, c) => { out.font = `bold ${Math.round(w * k)}px "Trebuchet MS", "Segoe UI", sans-serif`; out.fillStyle = c; out.fillText(s, w / 2, y); };
  l(tr('Tournez votre téléphone'), h * 0.6, 0.06, '#ffffff'); l(tr('Arcfall se joue en paysage.'), h * 0.65, 0.04, '#d9e3f0'); l(tr('Touchez l\'écran pour continuer'), h * 0.72, 0.036, '#9fb0d0');
}
function btnIcon(id, x, y, u) { // pictogrammes tracés, dans un carré de -1 à 1
  const g = out, L = (...p) => { g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); };
  g.save(); g.translate(x, y); g.scale(u, u); g.lineWidth = 0.3; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#ffffff';
  switch (id) {
    case 'jump': L([-0.75, 0.1], [0, -0.7], [0.75, 0.1]); g.stroke(); L([0, -0.6], [0, 0.85]); g.stroke(); break;
    case 'spin': g.beginPath(); g.arc(0, 0, 0.7, -0.4, 4.6); g.stroke(); L([-0.35, -1.05], [0.3, -0.7], [-0.3, -0.3]); g.fill(); break;
    case 'fire': g.beginPath(); g.arc(0, 0, 0.58, 0, 7); g.stroke(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { L([a * 0.58, b * 0.58], [a, b]); g.stroke(); } g.beginPath(); g.arc(0, 0, 0.16, 0, 7); g.fill(); break;
    case 'arc': L([0.3, -1], [-0.6, 0.15], [-0.05, 0.15], [-0.3, 1], [0.6, -0.2], [0.05, -0.2]); g.closePath(); g.fill(); break;
    case 'roll': g.beginPath(); g.arc(0, 0, 0.8, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 0.3, 0, 7); g.fill(); break;
    case 'nova': g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = i % 2 ? 0.42 : 1; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); break;
    case 'swap': for (const k of [1, -1]) { L([-0.75 * k, -0.4 * k], [0.7 * k, -0.4 * k]); g.stroke(); L([0.35 * k, -0.8 * k], [0.8 * k, -0.4 * k], [0.35 * k, 0]); g.stroke(); } break;
    case 'dash': for (const d of [-0.65, 0.15]) { L([d, -0.7], [d + 0.6, 0], [d, 0.7]); g.stroke(); } break;
    case 'pause': for (const d of [-0.4, 0.4]) { L([d, -0.6], [d, 0.6]); g.stroke(); } break;
  }
  g.restore();
}
function drawTouch() {
  const m = Math.min(cvs.width, cvs.height);
  out.lineWidth = 2;
  for (const b of tbtns()) {
    const { x, y } = btnPos(b), r = btnR(b), on = touch.btn[b.id] || (dragB && dragB.id === b.id), roll = b.id === 'jump' && state === 'play' && ship(), auto = b.id === 'fire' && save.auto, name = b.id !== 'pause';
    out.globalAlpha = on ? 0.85 : BA[save.ba]; out.fillStyle = on ? '#1d6f86' : '#1a1129'; out.beginPath(); out.arc(x, y, r, 0, 7); out.fill();
    out.globalAlpha = on ? 1 : BI[save.ba]; out.lineWidth = Math.max(2, r * 0.06); out.strokeStyle = '#4ff0ff'; out.stroke();
    btnIcon(roll ? 'spin' : b.id, x, y - (auto ? r * 0.38 : name ? r * 0.22 : 0), r * (auto ? 0.36 : 0.46));
    if (name) { // nom sous l'icône, cerné pour rester lisible sur tous les décors
      const z = Math.round(Math.max(r * 0.34, m * 0.025)); out.font = `bold ${z}px sans-serif`; out.textAlign = 'center'; out.textBaseline = 'middle'; out.lineJoin = 'round'; out.lineWidth = z * 0.28; out.strokeStyle = 'rgba(10,6,24,0.9)';
      const w = (t, c, q) => { out.strokeText(t, x, y + r * q); out.fillStyle = c; out.fillText(t, x, y + r * q); };
      w(tr(roll ? 'VRILLE' : b.label), '#fff', auto ? 0.22 : 0.52); if (auto) w('AUTO', '#ffd36b', 0.64); // tir automatique activé dans les options
    }
  }
  const st = touch.stick;
  if (st) {
    out.globalAlpha = 0.3; out.strokeStyle = '#4ff0ff'; out.beginPath(); out.arc(st.ox, st.oy, m * 0.08, 0, 7); out.stroke();
    out.fillStyle = '#4ff0ff'; out.beginPath(); out.arc(st.x, st.y, m * 0.035, 0, 7); out.fill();
  }
  out.globalAlpha = 1;
}
function renderTitle() {
  // décor animé
  cam = cam || { x: 0, y: 0 };
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.fillStyle = '#05030c'; out.fillRect(0, 0, cvs.width, cvs.height);
  // dessiné directement à la résolution de l'écran : à cette vitesse, avancer d'un pixel du jeu à la fois se verrait
  out.save(); out.beginPath(); out.rect(VX, VY, VW * S, VH * S); out.clip(); out.setTransform(S, 0, 0, S, OX, OY); out.imageSmoothingEnabled = false;
  drawBackground(clock * 20, 200, out, v => Math.round(v * S) / S); out.restore();
  out.drawImage(vignette, 0, 0);
  out.fillStyle = 'rgba(5,3,12,0.5)'; out.fillRect(VX, VY, VW * S, VH * S);
  if (isSub()) return renderSub();
  txt('ARCFALL', W / 2, state === 'bye' ? 42 : hasRun() ? 34 : 38, 34, '#ffffff', 'center', '#ff8a3d');
  if (state === 'bye') {
    txt('À bientôt !', W / 2, 88, 14, '#ffd36b', 'center', '#ff8a3d');
    txt('Vous pouvez fermer cet onglet.', W / 2, 112, 7, '#d9e3f0', 'center');
    drawMenu(); return;
  }
  drawMenu();
  if (!touch.on) txt('Flèches : choisir · Entrée / Espace : valider', W / 2, H - 20, 5, '#9fb0d0', 'center');
  if (best) txt(`Record : ${best}`, W / 2, H - 9, 6, '#9fb0d0', 'center');
  txt(VERSION === 'dev' ? 'version de développement' : `v${VERSION}`, W - 8, H - 10, 5, '#9fb0d0', 'right');
}
function renderOver() {
  out.fillStyle = 'rgba(5,3,12,0.75)'; out.fillRect(VX, VY, VW * S, VH * S);
  txt('MISSION ÉCHOUÉE', W / 2, 72, 18, '#ff3d6a', 'center', '#ff3d6a');
  txt(`Score : ${score}`, W / 2, 100, 8, '#fff', 'center');
  drawMenu();
}
function renderWin() {
  out.fillStyle = 'rgba(5,3,12,0.7)'; out.fillRect(VX, VY, VW * S, VH * S);
  const last = !stage && sector === LEVELS.length - 1, md = stage ? save.two : save.med;
  txt(stage ? `NIVEAU ${sector + 1}-2 TERMINÉ !` : last ? 'ARCFALL EST LIBÉRÉ !' : `SECTEUR ${sector + 1} LIBÉRÉ !`, W / 2, 40, last ? 18 : 20, '#ffffff', 'center', '#ff8a3d');
  const lines = [
    ['Temps', last ? `${fmtTime(time)} (total ${fmtTime(runTime)})` : fmtTime(time)], ['Éclats', `${Math.min(shards, shardsTotal)} / ${shardsTotal}`], ['Secrets', `${secretsFound} / ${SECRETS.length}`],
    ['Bonus', `${P.bonus || 0}`], ['Score', `${score}`],
  ];
  lines.forEach(([a, b], i) => { txt(a, W / 2 - 6, 60 + i * 12, 7.5, '#ffd36b', 'right'); txt(b, W / 2 + 6, 60 + i * 12, 7.5, '#fff', 'left'); });
  MEDALS.forEach((m, i) => { // médailles du secteur : dorées si obtenues, « nouvelle » si c'est la première fois
    const x = W / 2 + (i - 1.5) * 56, own = md[sector] >> i & 1, fresh = P.fresh >> i & 1; medalIcon(i, own, x, 127, 14);
    txt(m.n, x, 139, 5, own ? '#ffd36b' : '#5f6b8c', 'center'); if (fresh) txt('NOUVELLE', x, 146, 4.5, '#4ff0ff', 'center');
  });
  const news = [P.pay ? `+ ◆ ${P.pay}` : '', P.skinNew ? `ARMURE ${P.skinNew} DÉBLOQUÉE` : '', P.ngNew ? `PARTIE +${P.ngNew} OUVERTE` : '', P.record ? 'NOUVEAU RECORD !' : '', (last && !P.ngNew) || (stage && sector === LEVELS.length - 1) ? 'Merci d\'avoir joué !' : ''].filter(Boolean).join('  ·  ');
  if (news) txt(news, W / 2, 160, 7, '#4ff0ff', 'center', '#4ff0ff');
  drawMenu();
}

// ---------------------------------------------------------------- boucle
state = 'title'; stateT = 0; cam = { x: 0, y: 0 }; time = 0;
let clock = 0;
let last = performance.now(), acc = 0;
const STEP = 1 / 60;
let crashN = 0, crashT = -9; // une erreur ne doit pas figer le jeu : l'image suivante est toujours demandée
function frame(now) {
  requestAnimationFrame(frame);
  try { step(now); } catch (e) { recover(e); }
}
function recover(e) {
  if (window.console) console.error(e);
  crashN = clock - crashT < 2 ? crashN + 1 : 1; crashT = clock; acc = 0; for (const c of [g, gg, out]) { for (let i = 0; i < 12; i++) c.restore(); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.setLineDash([]); }
  if (crashN < 30) return; crashN = 0; // l'erreur revient à chaque image : retour au titre, la partie enregistrée est intacte
  try { story = null; grab = null; mode = null; wave = null; AU.arc(false); goTitle(); toast('UN PROBLÈME EST SURVENU', 'Votre partie est enregistrée : touchez Continuer'); } catch (x) { location.reload(); }
}
function step(now) {
  if (state === 'play' && save.q === 0 && !lowQ && !document.hidden) { slowT = Math.max(0, slowT + (now - last > 24 ? 1 : -0.5)); if (slowT > 150) lowQ = true; } // appareil lent : on allège la lumière
  const fdt = Math.min(0.1, (now - last) / 1000); acc += fdt; clock += Math.min(0.1, (now - last) / 1000); last = now;
  while (acc >= STEP) { readInput(); update(STEP); acc -= STEP; }
  if (innerWidth !== viewW || innerHeight !== viewH) resize(); // barre d'adresse apparue ou repliée, rotation
  if (upright() && state === 'play') window.__nativePause();
  render(); shift(0, -HY0, () => drawToast(fdt)); if (upright()) drawRotate();
}
applyOpts(); Music.play('title'); sendSpeed();
{ const n = checkAch(true), got = ACH.filter(a => save.ach[a.k]).map(a => a.k); if (got.length) nativeCall('unlock', got.join(',')); // une partie transférée arrive avec des succès que Google ne connaît pas
  if (n) toast(`${n} SUCCÈS DÉJÀ MÉRITÉ${n > 1 ? 'S' : ''}`, `+ ◆ ${n * ACH_PAY} · à voir dans la Collection`); }
checkUpdate();
requestAnimationFrame(frame);

// accès pour les tests automatisés
window.__arcfall = { AU, Music, pick(l) { const i = menuDef().items.findIndex(t => t.label.startsWith(l)); if (i >= 0) menuSel = i; return i; }, get sel() { return selSector; }, get rects() { return menuDef().items.map(i => i.r); },
  get state() { return state; }, get P() { return P; }, get cam() { return cam; }, get ents() { return ents; }, get boss() { return boss; }, get score() { return score; },
  start(n = 0, talk = false, st = 0) { noTalk = !talk; startGame(n, st); }, get stage() { return stage; }, get exit() { return EXIT; }, get story() { return story && { id: story.id, i: story.i, n: story.pages.length, text: story.pages[story.i] }; }, get cyc() { return cyc; }, get toasts() { return toasts; }, dayMap(id) { day = makeDay(id); LV = day.lv; buildLevel(); return [LW, ROUTE.length, day.rule.n, day.th, Math.max(...ROUTE.map(q => q[1])), Math.min(...ROUTE.map(q => q[1]))]; }, mode(m, id) { noTalk = true; startMode(m, id); }, get chal() { return { mode, wave, day: day && day.id, rule: day && day.rule.n, rushN, splits: splits.slice(), runTime, runDeaths, res: P && P.res }; },
  get sector() { return sector; }, get route() { return ROUTE.slice(); }, get room() { return ROOM; }, get secrets() { return SECRETS; }, get hatches() { return HATCHES; }, get deeps() { return DEEPS; }, get lifts() { return LIFTS; }, get LH() { return LH; }, get checks() { return CHECKS; }, spawn(t, x, y, o = {}) { const e = makeEnt(t, x, y, o); ents.push(e); return e; }, mortal() { P.inv = 0; P.hp = P.maxhp = 100; }, get view() { return { VL, VR, VT, VB, S, OX, OY, HX0, HY0, cw: cvs.width, ch: cvs.height }; }, get arena() { return ARENA; }, get LW() { return LW; },
  get menu() { const m = menuDef(); return m && { y: m.y, gap: m.gap || 14, sel: menuSel, items: m.items.map(i => i.label) }; },
  get save() { return { ...save }; }, set(o) { Object.assign(save, o); writeSave(); applySkin(); }, win() { sectorClear(); }, get inp() { return { ...inp }; }, get padOn() { return padOn; }, get aimT() { return aimT; }, get tip() { return tipA > 0.5 && tip ? tipText() : null; }, get deaths() { return deaths; }, get pbul() { return pbul; },
  tile: (x, y) => tget(x, y), get bands() { return [levelB, backB]; }, get decor() { return [LIGHTS, WATER, FALLS, TUFTS]; },
  warp(tx, ty) { P.x = tx * T; P.y = ty * T - P.h; snapCam(); },
  god() { P.maxhp = P.hp = 99999; P.inv = 1e9; },
  tr, get miss() { return [...trMiss]; }, get lang() { return LANG; }, get grab() { return grab && grab.a; }, get kb() { return KB; }, get pad() { return PAD; }, get EN() { return EN; },
  shot(x, y, vx = 0, vy = 0, o = {}) { ebul.push({ x: P.x + x, y: P.y + y, vx, vy, r: 3, dmg: 1, life: 6, ...o }); }, say(id, i = 0) { openStory(id, goTitle); story.i = i; stateT = 99; }, get stories() { return Object.keys(STORY).map(k => [k, STORY[k].length]); },
  keys, get lowQ() { return lowQ; }, get touch() { return { btn: { ...touch.btn }, stick: touch.stick && { ...touch.stick } }; }, get upright() { return upright(); }, get fails() { return fails; }, set hp(v) { P.hp = v; P.inv = 0; }, hurt(d) { P.inv = 0; hurtPlayer(d, P.x); },
  perf(n = 60) { const t = performance.now(); for (let i = 0; i < n; i++) render(); out.getImageData(0, 0, 1, 1); return (performance.now() - t) / n; },
};
})();
