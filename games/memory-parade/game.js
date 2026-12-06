(() => {
  'use strict';

  const kit = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const padArea = get('pads');
  const overlay = get('overlay');
  const dialogButton = get('dialog-button');
  const restartButton = get('restart');
  const message = get('message');
  const key = 'memory-parade';
  const goals = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
  const mirrorStages = new Set([3, 6, 9, 10]);
  const designs = [
    { mark: '●', color: '#fa748d', label: 'Circle', freq: 523.25 },
    { mark: '▲', color: '#ffc64f', label: 'Triangle', freq: 659.25 },
    { mark: '◆', color: '#49bda7', label: 'Diamond', freq: 783.99 },
    { mark: '★', color: '#7189ef', label: 'Star', freq: 987.77 },
    { mark: '■', color: '#f97316', label: 'Square', freq: 587.33 },
    { mark: '✦', color: '#ec4899', label: 'Spark', freq: 739.99 }
  ];

  let level = 1;
  let best = 1;
  let completed = false;
  let round = 0;
  let sequence = [];
  let input = 0;
  let tries = 2;
  let reverseRound = false;
  let phase = 'loading';
  let litPad = -1;
  let playbackIndex = 0;
  let timer = null;
  let pending = null;
  let resumeAfter = 0;
  let deadline = 0;
  let dialogAction;
  let pads = [];

  function activePadCount() {
    return level >= 5 ? 6 : 4;
  }

  function buildPads() {
    const count = activePadCount();
    padArea.classList.toggle('six', count === 6);
    padArea.setAttribute('aria-label', count === 6 ? 'Six light pads' : 'Four light pads');
    pads = designs.slice(0, count).map(({ mark, color, label }, index) => {
      const pad = kit.button(mark, () => tap(index), 'memory-button');
      pad.style.background = color;
      pad.setAttribute('aria-label', label + ', key ' + (index + 1));
      return pad;
    });
    padArea.replaceChildren(...pads);
  }

  function stepDurations() {
    const lit = Math.max(240, 430 - round * 16 - (level - 1) * 8);
    const gap = Math.max(115, 185 - round * 6);
    return { lit, gap, first: 460, feedback: 520 };
  }

  function showLit(index) {
    litPad = index;
    if (index >= 0 && designs[index]) {
      kit.tone(designs[index].freq, 0.14, 'triangle', 0.08);
    }
    paintLights();
  }

  function paintLights() {
    pads.forEach((pad, index) => {
      pad.classList.toggle('flash', index === litPad && !kit.isPaused());
    });
  }

  function waiting(action, delay) {
    cancelWaiting();
    pending = action;
    resumeAfter = delay;
    if (!kit.isPaused()) armTimer(delay);
  }

  function armTimer(delay) {
    deadline = performance.now() + delay;
    timer = setTimeout(() => {
      timer = null;
      if (kit.isPaused()) return;
      const action = pending;
      pending = null;
      action?.();
    }, delay);
  }

  function cancelWaiting() {
    clearTimeout(timer);
    timer = null;
    pending = null;
  }

  function hud() {
    get('level').textContent = level;
    get('round').textContent = round;
    get('target').textContent = goals[level - 1];
    const modeTag = reverseRound ? ' (MIRROR!)' : activePadCount() === 6 ? ' (6-Pad)' : '';
    get('mission').textContent = `Clear ${goals[level - 1]} rounds${modeTag}`;
    kit.progress(round / goals[level - 1]);
  }

  function showStep() {
    const d = stepDurations();
    if (playbackIndex === sequence.length) {
      phase = 'input';
      input = 0;
      message.textContent = reverseRound
        ? 'Mirror Round! Repeat the lights in REVERSE order!'
        : 'Your turn. Repeat the lights in order.';
      return;
    }
    const index = sequence[playbackIndex];
    showLit(index);
    message.textContent = 'Watch light ' + (playbackIndex + 1) + ' of ' + sequence.length + '.';
    waiting(() => {
      showLit(-1);
      playbackIndex++;
      waiting(showStep, d.gap);
    }, d.lit);
  }

  function playPattern(text, delay) {
    phase = 'watch';
    showLit(-1);
    playbackIndex = 0;
    message.textContent = text;
    waiting(showStep, delay);
  }

  function addStep(text, delay) {
    sequence.push(Math.floor(Math.random() * pads.length));
    reverseRound = mirrorStages.has(level) && round + 1 === goals[level - 1];
    hud();
    playPattern(reverseRound ? 'Mirror Finale! Watch carefully…' : text, delay);
  }

  function showDialog(title, description, actionLabel, action) {
    cancelWaiting();
    showLit(-1);
    get('dialog-title').textContent = title;
    get('dialog-copy').textContent = description;
    dialogButton.textContent = actionLabel;
    dialogAction = action;
    padArea.inert = true;
    restartButton.disabled = true;
    overlay.classList.remove('hidden');
    dialogButton.focus();
  }

  function finish(win) {
    phase = 'result';
    const final = win && level === goals.length;
    if (win) {
      best = Math.max(best, Math.min(goals.length, level + 1));
      completed ||= final;
      void kit.save(key, { best, completed });
      kit.burst();
      kit.fanfare(true);
      const stars = tries === 2 ? '★★★' : '★★☆';
      showDialog(
        final ? 'Parade complete!' : `Pattern perfect! ${stars}`,
        final ? 'You mastered all 10 musical stages.' : 'You cleared ' + goals[level - 1] + ' rounds.',
        final ? 'Play again' : 'Next stage',
        () => {
          level = final ? 1 : level + 1;
          startStage();
        }
      );
    } else {
      kit.fanfare(false);
      showDialog('Try the pattern again', 'You used both tries. Start the stage again to see a new pattern.', 'Try again', startStage);
    }
  }

  function tap(index) {
    if (phase !== 'input' || kit.isPaused() || index >= pads.length) return;
    const expectedIdx = reverseRound ? sequence[sequence.length - 1 - input] : sequence[input];
    const d = stepDurations();
    if (expectedIdx !== index) {
      kit.tone(185, 0.14, 'sawtooth', 0.06);
      kit.shake();
      kit.vibrate([18, 25, 18]);
      tries--;
      if (tries === 0) {
        finish(false);
        return;
      }
      playPattern('One try left. Watch the same pattern again.', d.feedback);
      return;
    }
    kit.tone(designs[index].freq, 0.11, 'triangle', 0.08);
    kit.vibrate(8);
    pads[index].classList.add('flash');
    setTimeout(() => pads[index]?.classList.remove('flash'), 120);
    input++;
    if (input < sequence.length) {
      message.textContent = (reverseRound ? 'Reverse: ' : 'Correct. ') + input + ' of ' + sequence.length + ' lights.';
      return;
    }
    round++;
    kit.pop(pads[index], reverseRound ? '🪞 MIRROR CLEAR!' : `♪ Round ${round}!`, '#fde68a');
    hud();
    if (round === goals[level - 1]) finish(true);
    else addStep('Round complete. Tempo up — one light joins!', d.feedback);
  }

  function startStage() {
    cancelWaiting();
    dialogAction = undefined;
    buildPads();
    round = 0;
    sequence = [];
    input = 0;
    tries = 2;
    reverseRound = false;
    overlay.classList.add('hidden');
    padArea.inert = false;
    restartButton.disabled = false;
    hud();
    addStep('Get ready to watch the first light.', stepDurations().first);
    pads[0]?.focus();
  }

  dialogButton.addEventListener('click', () => {
    if (!kit.isPaused()) dialogAction?.();
  });
  restartButton.addEventListener('click', () => {
    if (!kit.isPaused() && (phase === 'watch' || phase === 'input')) startStage();
  });
  document.addEventListener('keydown', (event) => {
    if (/^[1-6]$/.test(event.key) && !event.repeat) tap(Number(event.key) - 1);
  });
  kit.setLifecycle(() => {
    if (timer !== null) {
      resumeAfter = Math.max(0, deadline - performance.now());
      clearTimeout(timer);
      timer = null;
    }
    paintLights();
  }, () => {
    paintLights();
    if (pending && timer === null) armTimer(resumeAfter);
  });

  (async () => {
    const save = await kit.load(key);
    const savedLevel = Number(save?.best);
    best = Number.isInteger(savedLevel) ? Math.min(goals.length, Math.max(1, savedLevel)) : 1;
    completed = save?.completed === true;
    level = best;
    phase = 'intro';
    buildPads();
    hud();
    showDialog(
      'Ready to remember?',
      'Listen and watch the lights! Later stages speed up, unlock 6 pads, and end with a Mirror Round.',
      'Start parade',
      startStage
    );
    kit.ready();
  })();
})();
