(() => {
  'use strict';

  const PK = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const rack = get('tubes');
  const undoBtn = get('undo');
  const capacity = 4;
  const colorNames = ['coral', 'gold', 'mint', 'blue', 'lavender'];
  const colors = ['#ff777f', '#ffc34f', '#50c4b3', '#6c8ef0', '#b77de0'];
  const saveKey = 'tube-tidy';

  // Lists read from the bottom to the top of each flask.
  const puzzles = [
    { limit: 8, mystery: false, flasks: [[1, 0, 1, 1], [0, 0, 0, 1], []] },
    { limit: 9, mystery: false, flasks: [[0, 1, 0, 1], [1, 1, 0, 0], []] },
    { limit: 13, mystery: false, flasks: [[1, 2, 0, 1], [1, 1, 2, 2], [2, 0, 0, 0], [], []] },
    { limit: 14, mystery: false, flasks: [[2, 0, 1, 1], [2, 0, 0, 1], [2, 2, 1, 0], [], []] },
    { limit: 14, mystery: true, flasks: [[1, 1, 0, 0], [2, 1, 2, 1], [2, 0, 2, 0], [], []] },
    { limit: 16, mystery: true, flasks: [[0, 3, 1, 2], [1, 1, 1, 0], [2, 3, 2, 3], [2, 0, 0, 3], [], []] },
    { limit: 17, mystery: true, flasks: [[1, 3, 3, 0], [2, 0, 2, 3], [3, 2, 0, 1], [1, 1, 2, 0], [], []] },
    { limit: 19, mystery: true, flasks: [[4, 4, 1, 4], [2, 1, 0, 2], [4, 2, 2, 3], [1, 1, 3, 0], [3, 3, 0, 0], [], []] },
    { limit: 22, mystery: true, flasks: [[0, 4, 3, 3], [2, 1, 2, 2], [0, 3, 1, 0], [1, 4, 4, 2], [0, 1, 3, 4], [], []] },
    { limit: 23, mystery: true, flasks: [[1, 4, 2, 3], [0, 3, 2, 4], [2, 0, 0, 2], [1, 4, 1, 3], [3, 0, 4, 1], [], []] }
  ];

  let level = 1;
  let best = 1;
  let completed = false;
  let flasks = [];
  let revealed = []; // per-flask count of visible top items (bottom hidden if mystery)
  let history = [];
  let undosLeft = 4;
  let moves = 0;
  let selected = -1;
  let locked = true;

  function canPour(from, to) {
    const source = flasks[from];
    const destination = flasks[to];
    return from !== to && source.length > 0 && destination.length < capacity
      && (destination.length === 0 || source.at(-1) === destination.at(-1));
  }

  function topRunLength(flask) {
    if (!flask.length) return 0;
    const top = flask.at(-1);
    let count = 0;
    for (let i = flask.length - 1; i >= 0 && flask[i] === top; i--) count++;
    return count;
  }

  function revealTop(index) {
    const len = flasks[index].length;
    if (len === 0) {
      revealed[index] = 0;
      return;
    }
    const minVisible = Math.max(len - (topRunLength(flasks[index]) - 1) - 1, 0);
    // Once a lower layer is uncovered as the top color, reveal all contiguous matching top layers
    if (revealed[index] > len - 1) return;
    revealed[index] = Math.min(revealed[index], minVisible);
  }

  function render() {
    flasks.forEach((flask, index) => {
      const button = rack.children[index];
      const hiddenBelow = revealed[index];
      const label = flask.length
        ? [...flask].reverse().map((color, rIdx) => {
            const origIdx = flask.length - 1 - rIdx;
            return origIdx < hiddenBelow ? 'mystery' : colorNames[color];
          }).join(', ')
        : 'empty';
      button.setAttribute('aria-label', 'Flask ' + (index + 1) + ', top to bottom: ' + label);
      button.setAttribute('aria-pressed', String(selected === index));
      button.classList.toggle('selected', selected === index);
      button.replaceChildren(...flask.map((color, segIdx) => {
        const isMystery = segIdx < hiddenBelow;
        const water = PK.el('span', isMystery ? 'water mystery' : 'water', isMystery ? '?' : String.fromCharCode(65 + color));
        if (!isMystery) water.style.background = colors[color];
        water.setAttribute('aria-hidden', 'true');
        return water;
      }));
    });
    get('level').textContent = level;
    get('moves').textContent = moves;
    get('limit').textContent = puzzles[level - 1].limit;
    const count = new Set(flasks.flat()).size;
    const doneCount = flasks.filter((f) => f.length === capacity && f.every((c) => c === f[0])).length;
    PK.progress(count ? doneCount / count : 0);
    get('mission').textContent = puzzles[level - 1].mystery
      ? `Sort ${count} colors (Mystery ?)`
      : `Sort ${count} colors`;
    if (undoBtn) {
      undoBtn.disabled = locked || history.length === 0 || undosLeft <= 0;
      undoBtn.textContent = `Undo (${undosLeft})`;
    }
  }

  function reset(focus = false) {
    const puzzle = puzzles[level - 1];
    flasks = puzzle.flasks.map((flask) => flask.slice());
    revealed = flasks.map((flask) => (puzzle.mystery && flask.length > 1 ? Math.max(0, flask.length - topRunLength(flask)) : 0));
    history = [];
    undosLeft = 4;
    if (rack.children.length !== flasks.length) {
      rack.replaceChildren(...flasks.map((_, index) => PK.button('', () => choose(index), 'tube')));
    }
    moves = 0;
    selected = -1;
    locked = false;
    get('overlay').classList.add('hidden');
    get('message').textContent = puzzle.mystery
      ? 'Mystery ? layers reveal once uncovered!'
      : 'Select a flask to pour matching top layers.';
    render();
    if (focus) rack.firstElementChild.focus();
  }

  function undo() {
    if (locked || PK.isPaused() || !history.length || undosLeft <= 0) return;
    const snap = history.pop();
    flasks = snap.flasks;
    revealed = snap.revealed;
    moves = snap.moves;
    undosLeft--;
    selected = -1;
    PK.tone(280, 0.08, 'sine', 0.05);
    get('message').textContent = `Undid last pour (${undosLeft} undo${undosLeft === 1 ? '' : 's'} left).`;
    render();
  }

  function finish(won, noMoves = false, restore = false) {
    locked = true;
    const final = won && level === puzzles.length;
    if (won && !restore) {
      best = Math.max(best, Math.min(level + 1, puzzles.length));
      completed = completed || final;
      PK.save(saveKey, { best, completed });
      PK.burst();
      PK.fanfare(true);
    } else if (!won) {
      PK.fanfare(false);
    }
    const leftMoves = Math.max(0, puzzles[level - 1].limit - moves);
    const stars = won ? (leftMoves >= 3 ? '★★★' : leftMoves >= 1 ? '★★☆' : '★☆☆') : '';
    get('dialog-title').textContent = won ? (final ? 'Color library complete!' : `So tidy! ${stars}`) : 'Try another pour';
    get('dialog-copy').textContent = won
      ? (final ? 'You sorted all 10 puzzles.' : 'All colors sorted in ' + moves + ' moves.')
      : (noMoves ? 'No pours remain. Try a different path through this puzzle.' : 'You reached the move limit. Try a different sorting order.');
    const action = get('dialog-button');
    action.textContent = won ? (final ? 'Play again' : 'Next puzzle') : 'Retry';
    action.onclick = () => {
      if (PK.isPaused()) return;
      if (won) level = final ? 1 : level + 1;
      reset(true);
    };
    get('overlay').classList.remove('hidden');
    render();
    action.focus();
  }

  function choose(index) {
    if (locked || PK.isPaused()) return;
    if (selected < 0 || selected === index) {
      selected = selected < 0 && flasks[index].length ? index : -1;
      if (selected >= 0) PK.tone(360, 0.05, 'sine', 0.05);
      get('message').textContent = selected >= 0 ? 'Choose an empty flask or matching top color.' : 'Select a flask with color in it.';
    } else if (canPour(selected, index)) {
      history.push({
        flasks: flasks.map((f) => f.slice()),
        revealed: revealed.slice(),
        moves
      });
      const color = flasks[selected].at(-1);
      const maxVisibleRun = Math.min(
        topRunLength(flasks[selected]),
        flasks[selected].length - revealed[selected],
        capacity - flasks[index].length
      );
      const count = Math.max(1, maxVisibleRun);
      for (let i = 0; i < count; i++) {
        flasks[index].push(flasks[selected].pop());
      }
      revealTop(selected);
      moves++;
      selected = -1;
      PK.tone(480 + count * 60, 0.09, 'triangle', 0.06);
      PK.vibrate(10);
      PK.pop(rack.children[index], count > 1 ? `Pour +${count}!` : 'Pour!', '#0f766e');
      const pouredLabel = count > 1 ? `Poured ${count} ${colorNames[color]} layers!` : 'Poured! Select next flask.';
      get('message').textContent = pouredLabel;
      render();
      const sorted = flasks.every((flask) => !flask.length || (
        flask.length === capacity && flask.every((c) => c === flask[0])
      ));
      if (sorted) finish(true);
      else if (moves >= puzzles[level - 1].limit) finish(false);
      else if (!flasks.some((_, from) => flasks.some((_, to) => canPour(from, to)))) finish(false, true);
      return;
    } else {
      PK.tone(190, 0.07, 'square', 0.04);
      get('message').textContent = 'Choose a flask with room and the same top color, or tap the selected flask to cancel.';
    }
    render();
  }

  if (undoBtn) undoBtn.addEventListener('click', undo);
  get('restart').addEventListener('click', () => {
    if (!locked && !PK.isPaused()) reset(true);
  });

  (async () => {
    const save = await PK.load(saveKey);
    if (Number.isInteger(save?.best)) best = Math.max(1, Math.min(save.best, puzzles.length));
    completed = save?.completed === true;
    level = best;
    reset();
    if (completed) finish(true, true);
    PK.ready();
  })();
})();
