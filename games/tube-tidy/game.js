(() => {
  'use strict';

  const PK = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const rack = get('tubes');
  const recipeCard = get('recipe-card');
  const undoBtn = get('undo');
  const capacity = 4;
  const colorNames = ['Coral', 'Gold', 'Mint', 'Blue', 'Lavender'];
  const colors = ['#ff777f', '#ffc34f', '#50c4b3', '#6c8ef0', '#b77de0'];
  const saveKey = 'tube-tidy';

  // Lists read from the bottom to the top of each flask.
  const puzzles = [
    { limit: 12, mystery: false, recipeIdx: 3, recipe: [0, 0, 2, 1], flasks: [[3, 1, 0, 2], [3, 3, 3, 0], [], []] },
    { limit: 9, mystery: false, flasks: [[0, 1, 0, 1], [1, 1, 0, 0], []] },
    { limit: 13, mystery: false, flasks: [[1, 2, 0, 1], [1, 1, 2, 2], [2, 0, 0, 0], [], []] },
    { limit: 16, mystery: false, recipeIdx: 3, recipe: [2, 1, 0, 0], flasks: [[3, 4, 0, 2], [4, 3, 3, 1], [4, 4, 3, 0], [], []] },
    { limit: 14, mystery: true, flasks: [[1, 1, 0, 0], [2, 1, 2, 1], [2, 0, 2, 0], [], []] },
    { limit: 16, mystery: true, flasks: [[0, 3, 1, 2], [1, 1, 1, 0], [2, 3, 2, 3], [2, 0, 0, 3], [], []] },
    { limit: 20, mystery: true, measuringIdx: 4, flasks: [[1, 3, 3, 0], [2, 0, 2, 3], [3, 2, 0, 1], [1, 1, 2, 0], [], []] },
    { limit: 20, mystery: true, flasks: [[4, 4, 1, 4], [2, 1, 0, 2], [4, 2, 2, 3], [1, 1, 3, 0], [3, 3, 0, 0], [], []] },
    { limit: 22, mystery: true, flasks: [[0, 4, 3, 3], [2, 1, 2, 2], [0, 3, 1, 0], [1, 4, 4, 2], [0, 1, 3, 4], [], []] },
    { limit: 24, mystery: true, flasks: [[1, 4, 2, 3], [0, 3, 2, 4], [2, 0, 0, 2], [1, 4, 1, 3], [3, 0, 4, 1], [], []] }
  ];

  let level = 1;
  let best = 1;
  let completed = false;
  let starMap = {};
  let flasks = [];
  let revealed = []; // count of hidden bottom layers per flask
  let history = [];
  let undosLeft = 4;
  let moves = 0;
  let selected = -1;
  let locked = true;

  function topRunLength(flask) {
    if (!flask.length) return 0;
    const top = flask.at(-1);
    let count = 0;
    for (let i = flask.length - 1; i >= 0 && flask[i] === top; i--) count++;
    return count;
  }

  function isRecipeComplete(puzzle, idx) {
    if (puzzle.recipeIdx !== idx) return false;
    const f = flasks[idx];
    return f.length === capacity && f.every((c, i) => c === puzzle.recipe[i]);
  }

  // Unified transfer quantity rule used by both canPour() and choose()
  function pourQty(from, to) {
    if (from === to) return 0;
    const puzzle = puzzles[level - 1];
    const source = flasks[from];
    const destination = flasks[to];
    if (!source.length || destination.length >= capacity) return 0;
    if (isRecipeComplete(puzzle, from)) return 0;

    const color = source.at(-1);
    const visibleRun = Math.min(topRunLength(source), source.length - revealed[from]);
    let maxRun = Math.max(1, visibleRun);
    if (puzzle.measuringIdx === from || puzzle.measuringIdx === to) maxRun = 1;
    const room = capacity - destination.length;

    if (puzzle.recipeIdx === to) {
      let match = 0;
      for (let k = 0; k < Math.min(maxRun, room); k++) {
        if (puzzle.recipe[destination.length + k] === color) match++;
        else break;
      }
      return match;
    }

    if (destination.length > 0 && destination.at(-1) !== color) return 0;
    return Math.min(maxRun, room);
  }

  function canPour(from, to) {
    return pourQty(from, to) > 0;
  }

  function revealTop(index) {
    const len = flasks[index].length;
    if (len === 0) {
      revealed[index] = 0;
      return;
    }
    const maxHidden = len - topRunLength(flasks[index]);
    revealed[index] = Math.min(revealed[index], maxHidden);
  }

  function renderRecipe() {
    const puzzle = puzzles[level - 1];
    if (puzzle.recipeIdx === undefined) {
      recipeCard.classList.add('hidden');
      recipeCard.replaceChildren();
      return;
    }
    recipeCard.classList.remove('hidden');
    const filledLen = flasks[puzzle.recipeIdx].length;
    const nodes = [PK.el('span', '', `Recipe Flask ${puzzle.recipeIdx + 1} (bottom → top):`)];
    puzzle.recipe.forEach((c, i) => {
      const slot = PK.el('span', 'recipe-slot' + (i < filledLen ? ' filled' : ''), `${String.fromCharCode(65 + c)} ${colorNames[c]}`);
      slot.style.background = colors[c];
      nodes.push(slot);
    });
    recipeCard.replaceChildren(...nodes);
  }

  function render() {
    const puzzle = puzzles[level - 1];
    flasks.forEach((flask, index) => {
      const button = rack.children[index];
      const hiddenBelow = revealed[index];
      const isRecipe = puzzle.recipeIdx === index;
      const isMeasuring = puzzle.measuringIdx === index;
      const recipeDone = isRecipeComplete(puzzle, index);
      const label = flask.length
        ? [...flask].reverse().map((color, rIdx) => {
            const origIdx = flask.length - 1 - rIdx;
            return origIdx < hiddenBelow ? 'mystery' : colorNames[color].toLowerCase();
          }).join(', ')
        : 'empty';
      const roleTag = isRecipe ? ' (recipe)' : isMeasuring ? ' (1-unit measuring)' : '';
      button.setAttribute('aria-label', 'Flask ' + (index + 1) + roleTag + ', top to bottom: ' + label);
      button.setAttribute('aria-pressed', String(selected === index));
      button.classList.toggle('selected', selected === index);
      button.classList.toggle('recipe', isRecipe);
      button.classList.toggle('done', recipeDone);
      button.classList.toggle('measuring', isMeasuring);
      button.replaceChildren(...flask.map((color, segIdx) => {
        const isMystery = segIdx < hiddenBelow;
        const water = PK.el('span', isMystery ? 'water mystery' : 'water', isMystery ? '?' : String.fromCharCode(65 + color));
        if (!isMystery) water.style.background = colors[color];
        water.setAttribute('aria-hidden', 'true');
        return water;
      }));
    });
    renderRecipe();
    get('level').textContent = level;
    get('moves').textContent = moves;
    get('limit').textContent = puzzle.limit;
    const count = new Set(flasks.flat()).size;
    const doneCount = flasks.filter((f, idx) =>
      puzzle.recipeIdx === idx ? isRecipeComplete(puzzle, idx) : (f.length === capacity && f.every((c) => c === f[0]))
    ).length;
    const totalBottles = flasks.reduce((sum, f) => sum + f.length, 0) / capacity;
    PK.progress(totalBottles > 0 ? Math.min(1, doneCount / totalBottles) : 0);
    get('mission').textContent = puzzle.recipeIdx !== undefined
      ? `Fill Recipe Flask ${puzzle.recipeIdx + 1} & sort`
      : puzzle.measuringIdx !== undefined
        ? `Sort ${count} colors (1u flask)`
        : puzzle.mystery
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
    rack.replaceChildren(...flasks.map((_, index) => PK.button('', () => choose(index), 'tube')));
    moves = 0;
    selected = -1;
    locked = false;
    get('overlay').classList.add('hidden');
    get('message').textContent = puzzle.recipeIdx !== undefined
      ? `Fill Flask ${puzzle.recipeIdx + 1} in exact recipe order (bottom to top)!`
      : puzzle.mystery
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

  function isPuzzleWon() {
    const puzzle = puzzles[level - 1];
    return flasks.every((flask, idx) => {
      if (puzzle.recipeIdx === idx) return isRecipeComplete(puzzle, idx);
      return !flask.length || (flask.length === capacity && flask.every((c) => c === flask[0]));
    });
  }

  function finish(won, noMoves = false, restore = false) {
    locked = true;
    const final = won && level === puzzles.length;
    const leftMoves = Math.max(0, puzzles[level - 1].limit - moves);
    const starCount = won ? (leftMoves >= 3 ? 3 : leftMoves >= 1 ? 2 : 1) : 0;
    const stars = won ? ('★'.repeat(starCount) + '☆'.repeat(3 - starCount)) : '';
    if (won && !restore) {
      best = Math.max(best, Math.min(level + 1, puzzles.length));
      completed = completed || final;
      starMap[String(level)] = Math.max(starMap[String(level)] || 0, starCount);
      PK.save(saveKey, { best, completed, stars: starMap });
      PK.burst();
      PK.fanfare(true);
    } else if (!won) {
      PK.fanfare(false);
    }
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
      selected = selected < 0 && flasks[index].length && !isRecipeComplete(puzzles[level - 1], index) ? index : -1;
      if (selected >= 0) PK.tone(360, 0.05, 'sine', 0.05);
      get('message').textContent = selected >= 0 ? 'Choose a valid destination flask.' : 'Select a flask with color in it.';
    } else {
      const count = pourQty(selected, index);
      if (count > 0) {
        history.push({
          flasks: flasks.map((f) => f.slice()),
          revealed: revealed.slice(),
          moves
        });
        const color = flasks[selected].at(-1);
        for (let i = 0; i < count; i++) {
          flasks[index].push(flasks[selected].pop());
        }
        revealTop(selected);
        revealTop(index);
        moves++;
        selected = -1;
        PK.tone(480 + count * 60, 0.09, 'triangle', 0.06);
        PK.vibrate(10);
        PK.pop(rack.children[index], count > 1 ? `Pour +${count}!` : 'Pour!', '#0f766e');
        get('message').textContent = count > 1 ? `Poured ${count} ${colorNames[color]} layers!` : 'Poured! Select next flask.';
        render();
        if (isPuzzleWon()) finish(true);
        else if (moves >= puzzles[level - 1].limit) finish(false);
        else if (!flasks.some((_, from) => flasks.some((_, to) => canPour(from, to)))) finish(false, true);
        return;
      } else {
        PK.tone(190, 0.07, 'square', 0.04);
        get('message').textContent = puzzles[level - 1].recipeIdx === index
          ? 'Recipe flask only accepts the next matching recipe slot!'
          : 'Choose a flask with room and the same top color, or tap the selected flask to cancel.';
      }
    }
    render();
  }

  if (undoBtn) undoBtn.addEventListener('click', undo);
  get('restart').addEventListener('click', () => {
    if (!locked && !PK.isPaused()) reset(true);
  });
  rack.addEventListener('keydown', (e) => {
    if (locked || PK.isPaused()) return;
    const idx = [...rack.children].indexOf(document.activeElement);
    if (idx < 0) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); rack.children[(idx + 1) % rack.children.length]?.focus(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); rack.children[(idx - 1 + rack.children.length) % rack.children.length]?.focus(); }
  });

  (async () => {
    const save = await PK.load(saveKey);
    if (Number.isInteger(save?.best)) best = Math.max(1, Math.min(save.best, puzzles.length));
    completed = save?.completed === true;
    starMap = save?.stars || {};
    level = best;
    reset();
    if (completed) finish(true, false, true);
    PK.stagePicker(puzzles.length, () => level, () => best, () => starMap, (n) => { level = n; reset(true); });
    PK.ready();
  })();
})();
