(() => {
  'use strict';

  const kit = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const padArea = get('pads');
  const beatTrack = get('beat-track');
  const restBtn = get('rest-btn');
  const overlay = get('overlay');
  const dialogButton = get('dialog-button');
  const restartButton = get('restart');
  const message = get('message');
  const key = 'memory-parade';
  const REST = -1;
  // Goals per stage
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

  // Authored opening sequences (token: 0..5 for pad, -1 for Rest)
  const stageSeeds = {
    1: [0, REST, 3, 0],       // Stage 1: Circle, Rest, Star, Circle
    2: [0, 0, REST, 2],       // Stage 2: repeated pad pair + Rest
    3: [1, REST, 2, 3],       // Stage 3: forward + reverse rehearsal before reverse finale
    5: [4, 5, 0, REST]        // Stage 5: slow 6-pad intro featuring Square & Spark
  };

  let level = 1;
  let best = 1;
  let completed = false;
  let starMap = {};
  let round = 0;
  let sequence = [];
  let input = 0;
  let tries = 2;
  let reverseRound = false;
  let rehearsal = false;
  let phase = 'loading';
  let litBeat = -1;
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
    // Stage 5 intro rounds stay slower so players learn the 2 new pads comfortably
    const slowBoost = (level === 5 && round < 2) || rehearsal ? 110 : 0;
    const lit = Math.max(250, 430 + slowBoost - round * 14 - (level - 1) * 7);
    const gap = Math.max(125, 190 - round * 5);
    return { lit, gap, first: 460, feedback: 520 };
  }

  function renderBeats() {
    if (!beatTrack) return;
    const slots = sequence.map((tok, i) => {
      const isLit = phase === 'watch' && i === litBeat;
      const isDone = phase === 'input' && i < input;
      const shownTok = isDone && reverseRound ? sequence[sequence.length - 1 - i] : tok;
      const text = isDone || isLit
        ? (shownTok === REST ? '—' : designs[shownTok].mark)
        : String(i + 1);
      const cls = 'beat-slot' + (isLit ? ' active' : isDone ? ' done' : '');
      return kit.el('span', cls, text);
    });
    beatTrack.replaceChildren(...slots);
  }

  function showBeat(beatIdx) {
    litBeat = beatIdx;
    const tok = beatIdx >= 0 ? sequence[beatIdx] : -99;
    if (tok >= 0 && designs[tok]) {
      kit.tone(designs[tok].freq, 0.14, 'triangle', 0.08);
    }
    if (beatTrack) beatTrack.classList.toggle('pulse', beatIdx >= 0);
    paintLights();
    renderBeats();
  }

  function paintLights() {
    const tok = litBeat >= 0 ? sequence[litBeat] : -99;
    const paused = kit.isPaused();
    pads.forEach((pad, index) => {
      pad.classList.toggle('flash', tok === index && !paused);
    });
    if (restBtn) {
      restBtn.classList.toggle('flash', tok === REST && !paused);
    }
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
    const dir = reverseRound ? ' · REVERSE' : ' · Forward';
    const padsTag = activePadCount() === 6 ? ' (6-Pad)' : '';
    get('mission').textContent = `Clear ${goals[level - 1]} rounds${padsTag}${dir}`;
    kit.progress(round / goals[level - 1]);
  }

  function showStep() {
    const d = stepDurations();
    if (playbackIndex === sequence.length) {
      phase = 'input';
      input = 0;
      renderBeats();
      message.textContent = reverseRound
        ? 'REVERSE TURN: Play the pattern in reverse order!'
        : 'Your turn (Forward): Repeat the beats including Rests.';
      return;
    }
    const tok = sequence[playbackIndex];
    showBeat(playbackIndex);
    const tokName = tok === REST ? 'Rest (silent)' : designs[tok].label;
    message.textContent = `Beat ${playbackIndex + 1} of ${sequence.length}: ${tokName}.`;
    waiting(() => {
      showBeat(-1);
      playbackIndex++;
      waiting(showStep, d.gap);
    }, d.lit);
  }

  function playPattern(text, delay) {
    phase = 'watch';
    showBeat(-1);
    playbackIndex = 0;
    message.textContent = text;
    renderBeats();
    waiting(showStep, delay);
  }

  function nextToken() {
    if (level >= 1 && Math.random() < 0.2 && sequence.at(-1) !== REST) return REST;
    return Math.floor(Math.random() * pads.length);
  }

  function advanceRound(text, delay) {
    const seed = stageSeeds[level];
    if (seed && round < seed.length) {
      sequence = seed.slice(0, round + 1);
    } else {
      sequence.push(nextToken());
    }
    reverseRound = mirrorStages.has(level) && (rehearsal || round + 1 === goals[level - 1]);
    hud();
    playPattern(
      rehearsal
        ? 'Reverse Rehearsal: Play the pattern in reverse!'
        : reverseRound
          ? 'Mirror Finale! Watch carefully (will reverse)…'
          : text,
      delay
    );
  }

  function showDialog(title, description, actionLabel, action) {
    cancelWaiting();
    showBeat(-1);
    get('dialog-title').textContent = title;
    get('dialog-copy').textContent = description;
    dialogButton.textContent = actionLabel;
    dialogAction = action;
    padArea.inert = true;
    if (restBtn) restBtn.disabled = true;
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
      const starCount = tries === 2 ? 3 : 2;
      const stars = '★'.repeat(starCount) + '☆'.repeat(3 - starCount);
      starMap[String(level)] = Math.max(starMap[String(level)] || 0, starCount);
      void kit.save(key, { best, completed, stars: starMap });
      kit.burst();
      kit.fanfare(true);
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

  function tap(token) {
    if (phase !== 'input' || kit.isPaused()) return;
    if (token !== REST && token >= pads.length) return;
    const expectedTok = reverseRound ? sequence[sequence.length - 1 - input] : sequence[input];
    const d = stepDurations();
    if (expectedTok !== token) {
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
    if (token === REST) {
      restBtn?.classList.add('flash');
      setTimeout(() => restBtn?.classList.remove('flash'), 120);
    } else {
      kit.tone(designs[token].freq, 0.11, 'triangle', 0.08);
      pads[token].classList.add('flash');
      setTimeout(() => pads[token]?.classList.remove('flash'), 120);
    }
    kit.vibrate(8);
    input++;
    renderBeats();
    if (input < sequence.length) {
      message.textContent = (reverseRound ? 'Reverse: ' : 'Forward: ') + input + ' of ' + sequence.length + ' beats.';
      return;
    }
    if (rehearsal) {
      rehearsal = false;
      tries = 2;
      kit.pop(pads[0], 'Rehearsal clear!', '#fde68a');
      advanceRound('Great! Now the scored forward rounds begin.', d.feedback);
      return;
    }
    round++;
    kit.pop(token === REST ? restBtn : pads[token], reverseRound ? '🪞 MIRROR CLEAR!' : `♪ Round ${round}!`, '#fde68a');
    hud();
    if (round === goals[level - 1]) finish(true);
    else advanceRound('Round complete. Next beat joins!', d.feedback);
  }

  function startStage() {
    cancelWaiting();
    dialogAction = undefined;
    buildPads();
    round = 0;
    sequence = [];
    input = 0;
    tries = 2;
    rehearsal = level === 3;
    reverseRound = false;
    overlay.classList.add('hidden');
    padArea.inert = false;
    if (restBtn) restBtn.disabled = false;
    restartButton.disabled = false;
    if (rehearsal) {
      sequence = [0, 2, 3];
      reverseRound = true;
      hud();
      playPattern('Reverse Rehearsal: Play the pattern in reverse!', stepDurations().first);
    } else {
      hud();
      advanceRound('Watch the beats (including silent Rests).', stepDurations().first);
    }
    pads[0]?.focus();
  }

  dialogButton.addEventListener('click', () => {
    if (!kit.isPaused()) dialogAction?.();
  });
  restartButton.addEventListener('click', () => {
    if (!kit.isPaused() && (phase === 'watch' || phase === 'input')) startStage();
  });
  if (restBtn) restBtn.addEventListener('click', () => tap(REST));
  document.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (/^[1-6]$/.test(event.key)) tap(Number(event.key) - 1);
    else if (event.key === '0' || event.key === ' ') {
      if (phase === 'input' && !kit.isPaused()) {
        event.preventDefault();
        tap(REST);
      }
    }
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
    starMap = save?.stars || {};
    level = best;
    phase = 'intro';
    buildPads();
    hud();
    kit.stagePicker(goals.length, () => level, () => best, () => starMap, (n) => { level = n; startStage(); });
    showDialog(
      'Ready to remember?',
      'Watch the beats and silent Rests, then repeat them! Later stages add 6 pads and Reverse rounds.',
      'Start parade',
      startStage
    );
    kit.ready();
  })();
})();
