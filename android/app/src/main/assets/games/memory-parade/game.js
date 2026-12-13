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
  const designs = [
    { mark: '●', color: '#fa748d', label: 'Circle' },
    { mark: '▲', color: '#ffc64f', label: 'Triangle' },
    { mark: '◆', color: '#49bda7', label: 'Diamond' },
    { mark: '★', color: '#7189ef', label: 'Star' }
  ];
  const durations = { lit: 440, gap: 185, first: 480, feedback: 550 };

  let level = 1;
  let best = 1;
  let completed = false;
  let round = 0;
  let sequence = [];
  let input = 0;
  let tries = 2;
  let phase = 'loading';
  let litPad = -1;
  let playbackIndex = 0;
  let timer = null;
  let pending = null;
  let resumeAfter = 0;
  let deadline = 0;
  let dialogAction;

  const pads = designs.map(({ mark, color, label }, index) => {
    const pad = kit.button(mark, () => tap(index), 'memory-button');
    pad.style.background = color;
    pad.setAttribute('aria-label', label + ', key ' + (index + 1));
    padArea.append(pad);
    return pad;
  });

  function showLit(index) {
    litPad = index;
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
    get('mission').textContent = 'Clear ' + goals[level - 1] + ' rounds';
  }

  function showStep() {
    if (playbackIndex === sequence.length) {
      phase = 'input';
      input = 0;
      message.textContent = 'Your turn. Repeat the lights in order.';
      return;
    }
    const index = sequence[playbackIndex];
    showLit(index);
    message.textContent = 'Watch light ' + (playbackIndex + 1) + ' of ' + sequence.length + '.';
    waiting(() => {
      showLit(-1);
      playbackIndex++;
      waiting(showStep, durations.gap);
    }, durations.lit);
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
    playPattern(text, delay);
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
      showDialog(
        final ? 'Parade complete!' : 'Pattern perfect!',
        final ? 'You remembered all 10 stages.' : 'You cleared ' + goals[level - 1] + ' rounds.',
        final ? 'Play again' : 'Next stage',
        () => {
          level = final ? 1 : level + 1;
          startStage();
        }
      );
    } else {
      showDialog('Try the pattern again', 'You used both tries. Start the stage again to see a new pattern.', 'Try again', startStage);
    }
  }

  function tap(index) {
    if (phase !== 'input' || kit.isPaused()) return;
    if (sequence[input] !== index) {
      tries--;
      if (tries === 0) {
        finish(false);
        return;
      }
      playPattern('One try left. Watch the same pattern again.', durations.feedback);
      return;
    }
    input++;
    if (input < sequence.length) {
      message.textContent = 'Correct. ' + input + ' of ' + sequence.length + ' lights.';
      return;
    }
    round++;
    hud();
    if (round === goals[level - 1]) finish(true);
    else addStep('Round complete. One light joins the pattern.', durations.feedback);
  }

  function startStage() {
    cancelWaiting();
    dialogAction = undefined;
    round = 0;
    sequence = [];
    input = 0;
    tries = 2;
    overlay.classList.add('hidden');
    padArea.inert = false;
    restartButton.disabled = false;
    hud();
    addStep('Get ready to watch the first light.', durations.first);
    pads[0].focus();
  }

  dialogButton.addEventListener('click', () => {
    if (!kit.isPaused()) dialogAction?.();
  });
  restartButton.addEventListener('click', () => {
    if (!kit.isPaused() && (phase === 'watch' || phase === 'input')) startStage();
  });
  document.addEventListener('keydown', (event) => {
    if (/^[1-4]$/.test(event.key) && !event.repeat) tap(Number(event.key) - 1);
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
    hud();
    showDialog(
      'Ready to remember?',
      'Watch the lights in order, then repeat them. Each stage gives you two tries.',
      'Start parade',
      startStage
    );
    kit.ready();
  })();
})();
