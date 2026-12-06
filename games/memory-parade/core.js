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
  let interactive = false;
  let audioEnabled = true;
  let audioCtx = null;
  let onPause = () => {};
  let onResume = () => {};
  let cloudLoad;
  let saveChain = Promise.resolve();
  let pendingSave;
  let loadFailed = false;
  let cloudProgress;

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
      onPause();
    });
    api.system.onResume(() => {
      if (!paused) return;
      paused = false;
      updateInput();
      onResume();
      flushCloudSave();
    });
    api.game.firstFrameReady();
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

  function normalize(progress) {
    const raw = progress?.best;
    const best = typeof raw === 'string' && /^\d{1,2}$/.test(raw) ? Number(raw) : raw;
    return {
      best: Number.isInteger(best) ? Math.min(10, Math.max(1, best)) : 1,
      completed: progress?.completed === true
    };
  }

  function mergeProgress(previous, next) {
    return {
      best: Math.max(previous.best, next.best),
      completed: previous.completed || next.completed
    };
  }

  function load(key) {
    if (hosted) {
      cloudLoad ??= api.game.loadData().then((raw) => {
        const parsed = readJson(raw);
        cloudProgress = normalize(parsed?.[key]);
        return cloudProgress;
      }).catch(() => {
        // A failed cloud read must never be followed by a write that could erase existing progress.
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
    }).catch(() => {
      // Keep progress in memory and send it at the next milestone if the host is temporarily unavailable.
    });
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
    } catch { /* Private browsing can disable local storage. */ }
  }

  function ready() {
    if (interactive) return;
    interactive = true;
    loading.remove();
    updateInput();
    if (hosted) api.game.gameReady();
  }

  window.PlayableKit = {
    el, button, load, save, ready,
    setLifecycle(pauseHandler, resumeHandler) {
      onPause = pauseHandler;
      onResume = resumeHandler;
    },
    isPaused: () => paused,
    isAudioEnabled: () => audioEnabled && !paused,
    setText(node, value) { node.textContent = String(value); },
    tone(freq, duration = 0.09, type = 'sine', volume = 0.08) {
      if (!audioEnabled || paused) return;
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
      } catch { /* AudioContext may be blocked until gesture. */ }
    }
  };
})();
