(() => {
  'use strict';

  const api = window.ytgame;
  const hosted = api?.IN_PLAYABLES_ENV === true;
  const app = document.querySelector('.app');
  const loading = document.createElement('div');
  loading.className = 'game-loading';
  loading.setAttribute('role', 'status');
  loading.textContent = 'Loading game…';
  document.body.append(loading);

  let paused = false;
  let pickerOpen = false;
  let interactive = false;
  let audioEnabled = true;
  let localMuted = false;
  try { localMuted = localStorage.getItem('pk:muted') === '1'; } catch {}
  let audioCtx = null;
  let onPause = () => {};
  let onResume = () => {};
  let cloudLoad;
  let saveChain = Promise.resolve();
  let pendingSave;
  let loadFailed = false;
  let cloudProgress;
  let progressBar = null;

  function updateInput() {
    app.inert = paused || !interactive;
  }

  updateInput();
  if (hosted) {
    audioEnabled = api.system.isAudioEnabled();
    api.system.onAudioEnabledChange((enabled) => { audioEnabled = enabled; });
    api.system.onPause(() => {
      if (paused) return;
      paused = true;
      updateInput();
      if (!pickerOpen) onPause();
    });
    api.system.onResume(() => {
      if (!paused) return;
      paused = false;
      updateInput();
      if (!pickerOpen) onResume();
      flushCloudSave();
    });
    api.game.firstFrameReady();
  } else {
    // Standalone web helpers: Back to Shelf link & Mute toggle in header
    const header = app.querySelector('.header');
    if (header) {
      const nav = document.createElement('div');
      nav.className = 'header-actions';
      const back = document.createElement('a');
      back.className = 'pill-btn';
      back.href = '../../index.html';
      back.textContent = '← Shelf';
      back.setAttribute('aria-label', 'Back to game shelf');
      const mute = document.createElement('button');
      mute.type = 'button';
      mute.className = 'pill-btn';
      const syncMute = () => {
        mute.textContent = localMuted ? '🔇' : '🔊';
        mute.setAttribute('aria-label', localMuted ? 'Unmute sound' : 'Mute sound');
        mute.setAttribute('aria-pressed', String(localMuted));
      };
      syncMute();
      mute.addEventListener('click', () => {
        localMuted = !localMuted;
        try { localStorage.setItem('pk:muted', localMuted ? '1' : '0'); } catch {}
        syncMute();
      });
      nav.append(back, mute);
      header.append(nav);
    }
  }

  function el(tag, className, label) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (label !== undefined) node.textContent = label;
    return node;
  }

  function button(label, action, className = 'action') {
    const node = el('button', className, label);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function readJson(raw) {
    if (typeof raw !== 'string' || raw.length > 16_384) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  function normalizeStars(rawStars) {
    const out = {};
    if (rawStars && typeof rawStars === 'object') {
      for (let i = 1; i <= 10; i++) {
        const v = Number(rawStars[String(i)]);
        if (Number.isInteger(v) && v >= 1 && v <= 3) out[String(i)] = v;
      }
    }
    return out;
  }

  function normalize(progress) {
    const raw = progress?.best;
    const best = typeof raw === 'string' && /^\d{1,2}$/.test(raw) ? Number(raw) : raw;
    return {
      best: Number.isInteger(best) ? Math.min(10, Math.max(1, best)) : 1,
      completed: progress?.completed === true,
      stars: normalizeStars(progress?.stars)
    };
  }

  function mergeProgress(previous, next) {
    const stars = { ...previous.stars };
    for (const [k, v] of Object.entries(next.stars || {})) {
      stars[k] = Math.max(stars[k] || 0, v);
    }
    return {
      best: Math.max(previous.best, next.best),
      completed: previous.completed || next.completed,
      stars
    };
  }

  function load(key) {
    if (hosted) {
      cloudLoad ??= api.game.loadData().then((raw) => {
        const parsed = readJson(raw);
        cloudProgress = normalize(parsed?.[key]);
        return cloudProgress;
      }).catch(() => {
        loadFailed = true;
        return normalize(null);
      });
      return cloudLoad;
    }
    try { return Promise.resolve(normalize(readJson(localStorage.getItem(`pk:${key}`)))); }
    catch { return Promise.resolve(normalize(null)); }
  }

  function flushCloudSave() {
    if (!pendingSave || paused || loadFailed) return saveChain;
    const { key, progress } = pendingSave;
    pendingSave = undefined;
    saveChain = saveChain.then(async () => {
      if (paused) {
        pendingSave = { key, progress: pendingSave ? mergeProgress(pendingSave.progress, progress) : progress };
        return;
      }
      cloudProgress = mergeProgress(cloudProgress, progress);
      await api.game.saveData(JSON.stringify({ [key]: cloudProgress }));
    }).catch(() => {});
    return saveChain;
  }

  async function save(key, data) {
    const older = await load(key);
    const next = mergeProgress(older, normalize(data));
    if (hosted) {
      if (loadFailed) return;
      pendingSave = { key, progress: pendingSave ? mergeProgress(pendingSave.progress, next) : next };
      return flushCloudSave();
    }
    try {
      const latest = normalize(readJson(localStorage.getItem(`pk:${key}`)));
      localStorage.setItem(`pk:${key}`, JSON.stringify(mergeProgress(latest, next)));
    } catch {}
  }

  function ready() {
    if (interactive) return;
    interactive = true;
    loading.remove();
    updateInput();
    if (hosted) api.game.gameReady();
  }

  function isSoundOn() {
    return audioEnabled && !paused && (hosted || !localMuted);
  }

  function pop(anchor, text, color = '#172037') {
    const playArea = app.querySelector('.play-area');
    if (!playArea || !text) return;
    const node = el('div', 'float-pop', text);
    node.style.color = color;
    const areaRect = playArea.getBoundingClientRect();
    if (anchor && anchor.getBoundingClientRect) {
      const r = anchor.getBoundingClientRect();
      node.style.left = `${Math.max(36, Math.min(areaRect.width - 36, r.left - areaRect.left + r.width / 2))}px`;
      node.style.top = `${Math.max(24, r.top - areaRect.top + r.height * 0.35)}px`;
    } else {
      node.style.left = '50%';
      node.style.top = '45%';
    }
    playArea.append(node);
    setTimeout(() => node.remove(), 680);
  }

  function shake(target) {
    const node = target || app.querySelector('.play-area');
    if (!node) return;
    node.classList.remove('shake');
    void node.offsetWidth;
    node.classList.add('shake');
    setTimeout(() => node.classList.remove('shake'), 280);
  }

  function vibrate(pattern) {
    if (hosted) return;
    try { navigator.vibrate?.(pattern); } catch {}
  }

  function progress(ratio) {
    const mission = app.querySelector('.mission');
    if (!mission) return;
    if (!progressBar) {
      const wrap = el('div', 'progress mission-progress');
      progressBar = el('i');
      wrap.append(progressBar);
      mission.append(wrap);
    }
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    progressBar.style.width = `${pct}%`;
  }

  function burst(count = 18) {
    const playArea = app.querySelector('.play-area');
    if (!playArea) return;
    const colors = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#c77dff', '#ff9f1c'];
    for (let i = 0; i < count; i++) {
      const p = el('span', 'confetti');
      p.style.background = colors[i % colors.length];
      p.style.left = `${15 + Math.random() * 70}%`;
      p.style.setProperty('--dx', `${(Math.random() - 0.5) * 140}px`);
      p.style.setProperty('--dy', `${70 + Math.random() * 140}px`);
      p.style.setProperty('--rot', `${Math.round(Math.random() * 540 - 270)}deg`);
      p.style.animationDelay = `${(i % 5) * 35}ms`;
      playArea.append(p);
      setTimeout(() => p.remove(), 950);
    }
  }

  function fanfare(won = true) {
    const notes = won ? [523.25, 659.25, 783.99, 1046.5] : [311.13, 246.94];
    notes.forEach((f, idx) => {
      setTimeout(() => window.PlayableKit.tone(f, won ? 0.14 : 0.18, won ? 'triangle' : 'sawtooth', 0.08), idx * 95);
    });
  }

  function stagePicker(total, getCurrent, getBest, getStars, onSelect) {
    const levelEl = document.getElementById('level');
    const stat = levelEl?.closest('.stat');
    const playArea = app.querySelector('.play-area');
    if (!stat || !playArea) return;
    stat.classList.add('stat-btn');
    stat.setAttribute('role', 'button');
    stat.setAttribute('tabindex', '0');
    stat.setAttribute('aria-label', 'Select stage');
    let picker = null;
    const onKey = (e) => {
      if (!picker) return;
      if (e.key === 'Escape') {
        close(true);
        return;
      }
      if (e.key === 'Tab') {
        const focusables = [...picker.querySelectorAll('button:not(:disabled)')];
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || !picker.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !picker.contains(document.activeElement))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const close = (restoreFocus = false) => {
      if (!picker) return;
      picker.remove();
      picker = null;
      document.removeEventListener('keydown', onKey, true);
      pickerOpen = false;
      if (!paused) onResume();
      if (restoreFocus) stat.focus();
    };
    const open = () => {
      if (paused || !interactive) return;
      if (picker) { close(true); return; }
      const best = getBest();
      const cur = getCurrent();
      const stars = getStars() || {};
      const wasPaused = pickerOpen || paused;
      pickerOpen = true;
      if (!wasPaused) onPause();
      picker = el('div', 'overlay stage-overlay');
      const card = el('div', 'dialog stage-dialog');
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-label', 'Select stage');
      card.append(el('h2', '', 'Select stage'));
      const grid = el('div', 'stage-grid');
      let focusTarget = null;
      for (let i = 1; i <= total; i++) {
        const unlocked = i <= best;
        const s = stars[String(i)] || 0;
        const btn = button(
          `${i}\n${unlocked ? ('★'.repeat(s) + '☆'.repeat(3 - s)) : '🔒'}`,
          () => { close(false); onSelect(i); },
          'stage-tile' + (i === cur ? ' current' : '')
        );
        btn.disabled = !unlocked;
        btn.setAttribute('aria-label', `Stage ${i}${unlocked ? `, ${s} stars` : ', locked'}`);
        if (i === cur && unlocked) focusTarget = btn;
        else if (!focusTarget && unlocked) focusTarget = btn;
        grid.append(btn);
      }
      const closeBtn = button('Close', () => close(true), 'secondary');
      card.append(grid, closeBtn);
      picker.append(card);
      playArea.append(picker);
      document.addEventListener('keydown', onKey, true);
      (focusTarget || closeBtn).focus();
    };
    stat.addEventListener('click', open);
    stat.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
  }

  window.PlayableKit = {
    el, button, load, save, ready, pop, shake, vibrate, progress, burst, fanfare, stagePicker,
    setLifecycle(pauseHandler, resumeHandler) {
      onPause = pauseHandler;
      onResume = resumeHandler;
    },
    isPaused: () => paused || pickerOpen,
    isAudioEnabled: isSoundOn,
    setText(node, value) { node.textContent = String(value); },
    tone(freq, duration = 0.09, type = 'sine', volume = 0.08) {
      if (!isSoundOn()) return;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx ??= new Ctx();
        if (audioCtx.state === 'suspended') void audioCtx.resume();
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + duration);
      } catch {}
    }
  };
})();
