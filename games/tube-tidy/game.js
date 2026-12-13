(() => {
  'use strict';

  const PK = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const rack = get('tubes');
  const capacity = 4;
  const colorNames = ['coral', 'gold', 'mint', 'blue', 'lavender'];
  const colors = ['#ff777f', '#ffc34f', '#50c4b3', '#6c8ef0', '#b77de0'];
  const saveKey = 'tube-tidy';

  // Lists read from the bottom to the top of each flask.
  const puzzles = [
    { limit: 8, flasks: [[1, 0, 1, 1], [0, 0, 0, 1], []] },
    { limit: 9, flasks: [[0, 1, 0, 1], [1, 1, 0, 0], []] },
    { limit: 13, flasks: [[1, 2, 0, 1], [1, 1, 2, 2], [2, 0, 0, 0], [], []] },
    { limit: 14, flasks: [[2, 0, 1, 1], [2, 0, 0, 1], [2, 2, 1, 0], [], []] },
    { limit: 14, flasks: [[1, 1, 0, 0], [2, 1, 2, 1], [2, 0, 2, 0], [], []] },
    { limit: 16, flasks: [[0, 3, 1, 2], [1, 1, 1, 0], [2, 3, 2, 3], [2, 0, 0, 3], [], []] },
    { limit: 17, flasks: [[1, 3, 3, 0], [2, 0, 2, 3], [3, 2, 0, 1], [1, 1, 2, 0], [], []] },
    { limit: 19, flasks: [[4, 4, 1, 4], [2, 1, 0, 2], [4, 2, 2, 3], [1, 1, 3, 0], [3, 3, 0, 0], [], []] },
    { limit: 22, flasks: [[0, 4, 3, 3], [2, 1, 2, 2], [0, 3, 1, 0], [1, 4, 4, 2], [0, 1, 3, 4], [], []] },
    { limit: 23, flasks: [[1, 4, 2, 3], [0, 3, 2, 4], [2, 0, 0, 2], [1, 4, 1, 3], [3, 0, 4, 1], [], []] }
  ];

  let level = 1;
  let best = 1;
  let completed = false;
  let flasks = [];
  let moves = 0;
  let selected = -1;
  let locked = true;

  function canPour(from, to) {
    const source = flasks[from];
    const destination = flasks[to];
    return from !== to && source.length > 0 && destination.length < capacity
      && (destination.length === 0 || source.at(-1) === destination.at(-1));
  }

  function render() {
    flasks.forEach((flask, index) => {
      const button = rack.children[index];
      const label = flask.length ? [...flask].reverse().map((color) => colorNames[color]).join(', ') : 'empty';
      button.setAttribute('aria-label', 'Flask ' + (index + 1) + ', top to bottom: ' + label);
      button.setAttribute('aria-pressed', String(selected === index));
      button.classList.toggle('selected', selected === index);
      button.replaceChildren(...flask.map((color) => {
        const water = PK.el('span', 'water');
        water.dataset.color = colorNames[color];
        water.style.background = colors[color];
        water.setAttribute('aria-hidden', 'true');
        return water;
      }));
    });
    get('level').textContent = level;
    get('moves').textContent = moves;
    get('limit').textContent = puzzles[level - 1].limit;
    const count = new Set(flasks.flat()).size;
    get('mission').textContent = 'Sort ' + count + ' colors';
  }

  function reset(focus = false) {
    flasks = puzzles[level - 1].flasks.map((flask) => flask.slice());
    if (rack.children.length !== flasks.length) {
      rack.replaceChildren(...flasks.map((_, index) => PK.button('', () => choose(index), 'tube')));
    }
    moves = 0;
    selected = -1;
    locked = false;
    get('overlay').classList.add('hidden');
    get('message').textContent = 'Select a flask to pick up its top color.';
    render();
    if (focus) rack.firstElementChild.focus();
  }

  function finish(won, noMoves = false, restore = false) {
    locked = true;
    const final = won && level === puzzles.length;
    if (won && !restore) {
      best = Math.max(best, Math.min(level + 1, puzzles.length));
      completed = completed || final;
      PK.save(saveKey, { best, completed });
    }
    get('dialog-title').textContent = won ? (final ? 'Color library complete!' : 'So tidy!') : 'Try another pour';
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
    action.focus();
  }

  function choose(index) {
    if (locked || PK.isPaused()) return;
    if (selected < 0 || selected === index) {
      selected = selected < 0 && flasks[index].length ? index : -1;
      get('message').textContent = selected >= 0 ? 'Choose an empty flask or matching top color.' : 'Select a flask with color in it.';
    } else if (canPour(selected, index)) {
      flasks[index].push(flasks[selected].pop());
      moves++;
      selected = -1;
      get('message').textContent = 'Select the next flask to pour.';
      render();
      const sorted = flasks.every((flask) => !flask.length || (
        flask.length === capacity && flask.every((color) => color === flask[0])
      ));
      if (sorted) finish(true);
      else if (moves >= puzzles[level - 1].limit) finish(false);
      else if (!flasks.some((_, from) => flasks.some((_, to) => canPour(from, to)))) finish(false, true);
      return;
    } else {
      get('message').textContent = 'Choose a flask with room and the same top color, or tap the selected flask to cancel.';
    }
    render();
  }

  get('restart').addEventListener('click', () => {
    if (!locked && !PK.isPaused()) reset();
  });

  (async () => {
    const save = await PK.load(saveKey);
    if (Number.isInteger(save?.best)) best = Math.max(1, Math.min(save.best, puzzles.length));
    completed = save?.completed === true;
    level = best;
    reset();
    if (completed) finish(true, false, true);
    PK.ready();
  })();
})();
