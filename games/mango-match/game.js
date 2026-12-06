(() => {
  'use strict';

  const PK = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const board = get('board');
  const size = 6;
  const fruit = ['🥭', '🍓', '🍊', '🍇', '🍐'];
  const fruitNames = ['Mango', 'Strawberry', 'Orange', 'Grapes', 'Pear'];
  const colors = ['#ffdf79', '#ff9bab', '#ffb26b', '#c4a7ef', '#9edcae'];
  const goals = [180, 240, 320, 400, 480, 560, 650, 760, 900, 1050];
  const limits = [6, 6, 8, 10, 11, 15, 15, 20, 20, 24];
  const saveKey = 'mango-match';

  let level = 1;
  let best = 1;
  let completed = false;
  let score = 0;
  let moves = 0;
  let seed = 0;
  let grid = [];
  let selected = -1;
  let locked = true;
  const cells = [];

  const rowOf = (index) => Math.floor(index / size);
  const colOf = (index) => index % size;

  function drawFruit() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * fruit.length);
  }

  function findMatches() {
    const hits = new Set();
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const index = row * size + col;
        const value = grid[index];
        if (col < size - 2 && grid[index + 1] === value && grid[index + 2] === value) {
          for (let x = col; x < size && grid[row * size + x] === value; x++) hits.add(row * size + x);
        }
        if (row < size - 2 && grid[index + size] === value && grid[index + 2 * size] === value) {
          for (let y = row; y < size && grid[y * size + col] === value; y++) hits.add(y * size + col);
        }
      }
    }
    return hits;
  }

  function swap(first, second) {
    [grid[first], grid[second]] = [grid[second], grid[first]];
  }

  function hasSwap() {
    for (let index = 0; index < grid.length; index++) {
      const neighbors = [];
      if (colOf(index) < size - 1) neighbors.push(index + 1);
      if (rowOf(index) < size - 1) neighbors.push(index + size);
      for (const neighbor of neighbors) {
        if (grid[index] === grid[neighbor]) continue;
        swap(index, neighbor);
        const valid = findMatches().size > 0;
        swap(index, neighbor);
        if (valid) return true;
      }
    }
    return false;
  }

  function makeBoard() {
    for (let attempt = 0; attempt < 32; attempt++) {
      grid = [];
      for (let i = 0; i < size * size; i++) {
        const horizontal = colOf(i) >= 2 && grid[i - 1] === grid[i - 2] ? grid[i - 1] : -1;
        const vertical = rowOf(i) >= 2 && grid[i - size] === grid[i - 2 * size] ? grid[i - size] : -1;
        let next = drawFruit();
        while (next === horizontal || next === vertical) next = (next + 1) % fruit.length;
        grid.push(next);
      }
      if (hasSwap()) return;
    }
    // This board has a valid opening swap at column 2, rows 1 and 2.
    grid = Array.from({ length: size * size }, (_, index) => (rowOf(index) * 2 + colOf(index)) % fruit.length);
    grid[2] = 0;
    grid[size + 1] = 0;
  }

  function settle() {
    let hits = findMatches();
    let cascades = 0;
    while (hits.size && cascades < 24) {
      score += hits.size * 10;
      cascades++;
      for (let col = 0; col < size; col++) {
        const survivors = [];
        for (let row = size - 1; row >= 0; row--) {
          const index = row * size + col;
          if (!hits.has(index)) survivors.push(grid[index]);
        }
        while (survivors.length < size) survivors.push(drawFruit());
        for (let row = size - 1; row >= 0; row--) grid[row * size + col] = survivors[size - 1 - row];
      }
      hits = findMatches();
    }
    if (hits.size || !hasSwap()) {
      makeBoard();
      return 'The orchard reshuffled to open a fresh match.';
    }
    return cascades > 1 ? 'Nice cascade!' : 'Nice match!';
  }

  function render() {
    cells.forEach((cell, index) => {
      const type = grid[index];
      cell.textContent = fruit[type];
      cell.style.background = colors[type];
      cell.setAttribute('aria-label', fruitNames[type] + ', row ' + (rowOf(index) + 1) + ', column ' + (colOf(index) + 1));
      cell.setAttribute('aria-pressed', String(index === selected));
      cell.classList.toggle('selected', index === selected);
    });
    get('level').textContent = level;
    get('moves').textContent = limits[level - 1] - moves;
    get('score').textContent = score;
    get('mission').textContent = 'Score ' + goals[level - 1] + ' points';
  }

  function reset(focus = false) {
    score = 0;
    moves = 0;
    selected = -1;
    seed = 713652 + level * 92317;
    locked = false;
    makeBoard();
    render();
    get('overlay').classList.add('hidden');
    get('message').textContent = 'Choose two neighboring fruits to swap.';
    if (focus) focusCell(0);
  }

  function finish(won, restore = false) {
    locked = true;
    const final = won && level === goals.length;
    if (won && !restore) {
      best = Math.max(best, Math.min(level + 1, goals.length));
      completed = completed || final;
      PK.save(saveKey, { best, completed });
    }
    get('dialog-title').textContent = won ? (final ? 'Orchard complete!' : 'Sweet!') : 'One more try';
    get('dialog-copy').textContent = won
      ? (final ? 'You harvested all 10 fruit missions.' : 'You scored ' + score + ' points.')
      : 'You ran out of moves before reaching the score target.';
    const action = get('dialog-button');
    action.textContent = won ? (final ? 'Play again' : 'Next level') : 'Try again';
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
    const distance = selected < 0 ? 0 : Math.abs(rowOf(selected) - rowOf(index)) + Math.abs(colOf(selected) - colOf(index));
    if (distance !== 1) {
      selected = index === selected ? -1 : index;
      render();
      return;
    }
    swap(selected, index);
    if (!findMatches().size) {
      swap(selected, index);
      selected = -1;
      get('message').textContent = 'That swap needs to match three or more fruits.';
      render();
      return;
    }
    selected = -1;
    moves++;
    get('message').textContent = settle();
    render();
    if (score >= goals[level - 1]) finish(true);
    else if (moves >= limits[level - 1]) finish(false);
  }

  function focusCell(index) {
    cells.forEach((cell, i) => { cell.tabIndex = index === i ? 0 : -1; });
    cells[index].focus();
  }

  board.style.gridTemplateColumns = 'repeat(6, minmax(0,1fr))';
  for (let index = 0; index < size * size; index++) {
    const cell = PK.button('', () => choose(index), 'cell');
    cell.tabIndex = index === 0 ? 0 : -1;
    cell.addEventListener('keydown', (event) => {
      const neighbors = {
        ArrowLeft: colOf(index) > 0 ? index - 1 : index,
        ArrowRight: colOf(index) < size - 1 ? index + 1 : index,
        ArrowUp: rowOf(index) > 0 ? index - size : index,
        ArrowDown: rowOf(index) < size - 1 ? index + size : index
      };
      if (locked || PK.isPaused() || !Object.hasOwn(neighbors, event.key)) return;
      event.preventDefault();
      focusCell(neighbors[event.key]);
    });
    cells.push(cell);
    board.append(cell);
  }

  get('restart').addEventListener('click', () => {
    if (!locked && !PK.isPaused()) reset();
  });

  (async () => {
    const save = await PK.load(saveKey);
    if (Number.isInteger(save?.best)) best = Math.max(1, Math.min(save.best, goals.length));
    completed = save?.completed === true;
    level = best;
    reset();
    if (completed) finish(true, true);
    PK.ready();
  })();
})();
