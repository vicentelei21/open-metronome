/* 節拍小屋 · Chiikawa 拍子機
   Web Audio 前視排程器 + SVG 角色節拍動畫 */

(() => {
  'use strict';

  // ---------- 狀態 ----------
  const BPM_MIN = 40;
  const BPM_MAX = 208;

  const state = {
    bpm: 100,
    beatsPerBar: 4,
    sounds: { click: true, tone: true, bell: true },
    playing: false,
  };

  const TEMPO_NAMES = [
    [60, 'Largo'], [66, 'Larghetto'], [76, 'Adagio'], [108, 'Andante'],
    [120, 'Moderato'], [156, 'Allegro'], [168, 'Vivace'], [200, 'Presto'], [999, 'Prestissimo'],
  ];

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const bpmValueEl = $('bpmValue');
  const tempoNameEl = $('tempoName');
  const slider = $('bpmSlider');
  const playBtn = $('playBtn');
  const playLabel = $('playLabel');
  const playIcon = $('playIcon');
  const tapBtn = $('tapBtn');
  const character = $('character');
  const beatDotsEl = $('beatDots');
  const sparkleL = $('sparkleL');
  const sparkleR = $('sparkleR');

  // ---------- 本地保存 ----------
  const STORE_KEY = 'chiikawa-metronome-v1';
  function saveSettings() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        bpm: state.bpm,
        beatsPerBar: state.beatsPerBar,
        sounds: state.sounds,
      }));
    } catch (_) { /* 隱私模式下忽略 */ }
  }
  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (Number.isFinite(s.bpm)) state.bpm = clampBpm(Math.round(s.bpm));
      if ([2, 3, 4, 6].includes(s.beatsPerBar)) state.beatsPerBar = s.beatsPerBar;
      if (s.sounds && typeof s.sounds === 'object') {
        for (const k of ['click', 'tone', 'bell']) {
          if (typeof s.sounds[k] === 'boolean') state.sounds[k] = s.sounds[k];
        }
      }
    } catch (_) { /* 忽略損壞資料 */ }
  }

  const clampBpm = (v) => Math.min(BPM_MAX, Math.max(BPM_MIN, v));

  // ---------- 音訊引擎 ----------
  let audioCtx = null;
  let masterGain = null;

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.9;
      masterGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }

  // 木魚/噠聲：三角波短促衰減
  function playClick(t, accent) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 2400 : 1800, t);
    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(gain).connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  // 音調聲：正弦波，普通拍 G5，重拍 C6
  function playTone(t, accent) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 1046.5 : 783.99, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.32, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain).connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  // 重音鈴：基頻 + 泛音，長衰減
  function playBell(t) {
    const partials = [
      { freq: 1567.98, amp: 0.30, decay: 0.9 },
      { freq: 1567.98 * 2.76, amp: 0.12, decay: 0.45 },
      { freq: 1567.98 * 5.4, amp: 0.05, decay: 0.2 },
    ];
    for (const p of partials) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(p.amp, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + p.decay);
      osc.connect(gain).connect(masterGain);
      osc.start(t);
      osc.stop(t + p.decay + 0.05);
    }
  }

  function triggerSound(beat, t) {
    const accent = beat === 0;
    if (state.sounds.click) playClick(t, accent);
    if (state.sounds.tone) playTone(t, accent);
    if (accent && state.sounds.bell) playBell(t);
  }

  // ---------- 排程器（lookahead scheduling） ----------
  const LOOKAHEAD_MS = 25;
  const SCHEDULE_AHEAD = 0.12; // 秒
  let currentBeat = 0;
  let nextNoteTime = 0;
  let timerID = null;
  const visualQueue = []; // { beat, time }

  function scheduler() {
    while (nextNoteTime < audioCtx.currentTime + SCHEDULE_AHEAD) {
      triggerSound(currentBeat, nextNoteTime);
      visualQueue.push({ beat: currentBeat, time: nextNoteTime });
      nextNoteTime += 60.0 / state.bpm;
      currentBeat = (currentBeat + 1) % state.beatsPerBar;
    }
  }

  function start() {
    ensureAudio();
    state.playing = true;
    currentBeat = 0;
    visualQueue.length = 0;
    nextNoteTime = audioCtx.currentTime + 0.08;
    timerID = setInterval(scheduler, LOOKAHEAD_MS);
    updatePlayButton();
  }

  function stop() {
    state.playing = false;
    clearInterval(timerID);
    timerID = null;
    visualQueue.length = 0;
    setActiveDot(-1);
    updatePlayButton();
  }

  // ---------- 視覺同步 ----------
  let rafId = null;
  function visualLoop() {
    if (state.playing && audioCtx) {
      const now = audioCtx.currentTime;
      while (visualQueue.length && visualQueue[0].time <= now + 0.015) {
        const { beat } = visualQueue.shift();
        onBeatVisual(beat);
      }
    }
    rafId = requestAnimationFrame(visualLoop);
  }

  function onBeatVisual(beat) {
    const accent = beat === 0;
    setActiveDot(beat);
    bounceCharacter(accent);
    if (accent) {
      flashSparkles();
      character.classList.add('singing');
      setTimeout(() => character.classList.remove('singing'), 180);
    }
  }

  function bounceCharacter(accent) {
    if (reducedMotion) return;
    const height = accent ? -14 : -8;
    character.animate(
      [
        { transform: 'translateY(0) scale(1, 1)' },
        { transform: 'translateY(2px) scale(1.06, 0.9)', offset: 0.18 },
        { transform: `translateY(${height}px) scale(0.96, 1.05)`, offset: 0.5 },
        { transform: 'translateY(0) scale(1.02, 0.98)', offset: 0.82 },
        { transform: 'translateY(0) scale(1, 1)' },
      ],
      { duration: 260, easing: 'ease-out' }
    );
  }

  function flashSparkles() {
    if (reducedMotion) return;
    for (const [el, x, y, rot] of [[sparkleL, 6, 26, -15], [sparkleR, null, 20, 15]]) {
      el.style.left = x === null ? 'auto' : `${x}px`;
      el.style.right = x === null ? '6px' : 'auto';
      el.style.top = `${y}px`;
      el.animate(
        [
          { opacity: 0, transform: `scale(0.3) rotate(${rot}deg)` },
          { opacity: 1, transform: `scale(1.2) rotate(${rot}deg)`, offset: 0.35 },
          { opacity: 0, transform: `scale(0.9) rotate(${rot + 20}deg) translateY(-8px)` },
        ],
        { duration: 420, easing: 'ease-out' }
      );
    }
  }

  // ---------- 節拍指示點 ----------
  let dots = [];
  function buildDots() {
    beatDotsEl.innerHTML = '';
    dots = [];
    for (let i = 0; i < state.beatsPerBar; i++) {
      const d = document.createElement('div');
      d.className = 'dot';
      beatDotsEl.appendChild(d);
      dots.push(d);
    }
  }
  function setActiveDot(i) {
    dots.forEach((d, idx) => {
      d.classList.toggle('active', idx === i);
      d.classList.toggle('first', idx === i && idx === 0);
    });
  }

  // ---------- 眨眼 ----------
  function scheduleBlink() {
    const delay = 2200 + Math.random() * 3200;
    setTimeout(() => {
      if (!reducedMotion) {
        character.classList.add('blink');
        setTimeout(() => character.classList.remove('blink'), 130);
      }
      scheduleBlink();
    }, delay);
  }

  // ---------- BPM 控制 ----------
  function tempoName(bpm) {
    for (const [limit, name] of TEMPO_NAMES) if (bpm < limit) return name;
    return 'Prestissimo';
  }

  function renderBpm() {
    bpmValueEl.textContent = state.bpm;
    tempoNameEl.textContent = tempoName(state.bpm);
    slider.value = state.bpm;
    const pct = ((state.bpm - BPM_MIN) / (BPM_MAX - BPM_MIN)) * 100;
    slider.style.setProperty(
      '--track-fill',
      `linear-gradient(to right, var(--pink) 0%, var(--pink) ${pct}%, #fff3dd ${pct}%, #fff3dd 100%)`
    );
  }

  function setBpm(v) {
    state.bpm = clampBpm(Math.round(v));
    renderBpm();
    saveSettings();
  }

  $('bpmDown').addEventListener('click', () => setBpm(state.bpm - 1));
  $('bpmUp').addEventListener('click', () => setBpm(state.bpm + 1));
  slider.addEventListener('input', () => setBpm(Number(slider.value)));

  // 長按連續加減
  for (const [btn, delta] of [[$('bpmDown'), -1], [$('bpmUp'), 1]]) {
    let hold = null;
    const begin = (e) => {
      if (e.pointerType === 'mouse') return; // 滑鼠用 click 即可
      hold = setInterval(() => setBpm(state.bpm + delta), 120);
    };
    const end = () => { clearInterval(hold); hold = null; };
    btn.addEventListener('pointerdown', begin);
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
    btn.addEventListener('pointerleave', end);
  }

  // ---------- 點拍測速 ----------
  let taps = [];
  tapBtn.addEventListener('click', () => {
    ensureAudio();
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    if (taps.length > 5) taps.shift();
    tapFeedback();
    if (taps.length >= 2) {
      const intervals = [];
      for (let i = 1; i < taps.length; i++) intervals.push(taps[i] - taps[i - 1]);
      const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      setBpm(Math.round(60000 / avg));
    }
  });

  function tapFeedback() {
    if (reducedMotion) return;
    tapBtn.animate(
      [{ transform: 'translateY(5px) scale(0.97)' }, { transform: 'translateY(0) scale(1)' }],
      { duration: 140, easing: 'ease-out' }
    );
  }

  // ---------- 播放 / 停止 ----------
  function updatePlayButton() {
    playBtn.classList.toggle('playing', state.playing);
    playBtn.setAttribute('aria-pressed', String(state.playing));
    playLabel.textContent = state.playing ? '停止' : '開始';
    playIcon.innerHTML = state.playing
      ? '<rect x="6" y="5" width="4.5" height="14" rx="1.5"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.5"/>'
      : '<path d="M8 5.5v13l11-6.5z"/>';
  }

  playBtn.addEventListener('click', () => {
    if (state.playing) stop(); else start();
  });

  // 空白鍵播放/停止
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat && !/INPUT|BUTTON/.test(document.activeElement?.tagName || '')) {
      e.preventDefault();
      playBtn.click();
    }
  });

  // ---------- 拍號 ----------
  const chips = [...document.querySelectorAll('.chip')];
  for (const chip of chips) {
    chip.addEventListener('click', () => {
      state.beatsPerBar = Number(chip.dataset.sig);
      chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      currentBeat = 0;
      buildDots();
      setActiveDot(-1);
      saveSettings();
    });
  }

  // ---------- 音色開關 ----------
  for (const sw of document.querySelectorAll('.switch')) {
    sw.addEventListener('click', () => {
      const key = sw.dataset.sound;
      state.sounds[key] = !state.sounds[key];
      sw.setAttribute('aria-checked', String(state.sounds[key]));
      sw.closest('.toggle-row').classList.toggle('off', !state.sounds[key]);
      // 打開重音鈴時試聽一聲
      if (state.sounds[key] && key === 'bell') {
        ensureAudio();
        playBell(audioCtx.currentTime + 0.02);
      }
      saveSettings();
    });
  }

  // ---------- 點角色發聲 ----------
  character.addEventListener('pointerdown', () => {
    ensureAudio();
    triggerSound(0, audioCtx.currentTime + 0.01);
    bounceCharacter(true);
    character.classList.add('singing');
    setTimeout(() => character.classList.remove('singing'), 200);
  });

  // ---------- 初始化 ----------
  loadSettings();
  renderBpm();
  buildDots();
  chips.forEach((c) => c.setAttribute('aria-pressed', String(Number(c.dataset.sig) === state.beatsPerBar)));
  for (const sw of document.querySelectorAll('.switch')) {
    const on = state.sounds[sw.dataset.sound];
    sw.setAttribute('aria-checked', String(on));
    sw.closest('.toggle-row').classList.toggle('off', !on);
  }
  scheduleBlink();
  visualLoop();
})();
