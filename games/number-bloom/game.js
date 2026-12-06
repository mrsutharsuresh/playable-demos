(() => {
  'use strict';

  const kit = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const board = get('board');
  const overlay = get('overlay');
  const dialogButton = get('dialog-button');
  const message = get('message');
  const key = 'number-bloom';
  const size = 5;
  const missions = [
    { target: 32, limit: 10, tiles: [0,0,0,0,0, 0,8,0,0,8, 0,4,4,0,4, 0,8,8,0,4, 8,8,4,4,4] },
    { target: 32, limit: 10, tiles: [0,0,0,0,0, 0,8,0,0,4, 4,8,0,2,2, 2,4,0,2,16, 8,8,2,8,2] },
    { target: 64, limit: 11, tiles: [0,0,8,0,0, 0,8,8,4,0, 0,4,8,4,4, 16,8,8,16,4, 16,16,4,8,16] },
    { target: 64, limit: 9, tiles: [0,8,8,0,0, 0,16,8,0,32, 0,16,4,4,8, 8,4,8,4,8, 8,32,4,4,8] },
    { target: 128, limit: 12, tiles: [8,8,0,0,0, 32,32,0,0,4, 4,8,0,32,16, 32,4,8,16,32, 8,8,8,64,4] },
    { target: 128, limit: 11, tiles: [0,0,4,0,16, 0,8,16,8,8, 0,16,32,8,16, 16,16,8,4,16, 4,4,16,32,16] },
    { target: 256, limit: 12, tiles: [32,8,0,16,0, 8,64,0,32,128, 32,64,0,8,64, 64,32,0,32,128, 8,64,16,16,32] },
    { target: 256, limit: 11, tiles: [8,32,8,0,0, 16,16,8,8,0, 32,8,8,64,16, 32,32,8,32,64, 8,32,8,64,32] },
    { target: 512, limit: 11, tiles: [16,16,0,16,16, 64,128,0,16,32, 32,128,0,32,256, 64,32,16,128,32, 16,128,32,32,16] },
    { target: 512, limit: 11, tiles: [64,0,8,0,8, 64,32,256,32,16, 16,32,64,64,16, 8,16,32,16,8, 16,64,8,128,64] }
  ];
  const palette = {
    2: '#dff5cd', 4: '#b8e6a0', 8: '#8dd588', 16: '#6dc9a1',
    32: '#69c7c8', 64: '#7fb6ee', 128: '#a896e9', 256: '#ed9cc5', 512: '#f1bd69'
  };
  const neighbors = Array.from({ length: size * size }, (_, index) => {
    const row = Math.floor(index / size);
    const column = index % size;
    return [
      row > 0 ? index - size : -1,
      row < size - 1 ? index + size : -1,
      column > 0 ? index - 1 : -1,
      column < size - 1 ? index + 1 : -1
    ].filter((neighbor) => neighbor >= 0);
  });

  let level = 1;
  let best = 1;
  let completed = false;
  let grid = [];
  let moves = 0;
  let locked = true;
  let dialogAction;

  board.style.gridTemplateColumns = 'repeat(5, minmax(0, 1fr))';
  const cells = neighbors.map((_, index) => {
    const cell = kit.button('', () => tap(index), 'cell');
    board.append(cell);
    return cell;
  });

  function groupAt(index) {
    const value = grid[index];
    if (!value) return [];
    const group = new Set([index]);
    for (const position of group) {
      for (const neighbor of neighbors[position]) {
        if (grid[neighbor] === value) group.add(neighbor);
      }
    }
    return [...group];
  }

  function hasMove() {
    return grid.some((value, index) =>
      value > 0 && neighbors[index].some((neighbor) => grid[neighbor] === value));
  }

  function settle() {
    for (let column = 0; column < size; column++) {
      let destination = (size - 1) * size + column;
      for (let source = destination; source >= 0; source -= size) {
        if (!grid[source]) continue;
        grid[destination] = grid[source];
        destination -= size;
      }
      for (; destination >= 0; destination -= size) grid[destination] = 0;
    }
  }

  function paint() {
    const mission = missions[level - 1];
    cells.forEach((cell, index) => {
      const value = grid[index];
      cell.classList.toggle('empty', !value);
      cell.textContent = value || '';
      cell.style.background = palette[value] || '';
      cell.setAttribute('aria-label', value ? 'Number ' + value + ', cell ' + (index + 1) : 'Empty cell ' + (index + 1));
    });
    get('level').textContent = level;
    get('moves').textContent = mission.limit - moves;
    get('target').textContent = mission.target;
    get('mission').textContent = 'Grow one tile to ' + mission.target;
  }

  function startMission() {
    grid = missions[level - 1].tiles.slice();
    moves = 0;
    locked = false;
    dialogAction = undefined;
    overlay.classList.add('hidden');
    board.inert = false;
    get('restart').disabled = false;
    message.textContent = 'Choose where the new tile will grow.';
    paint();
  }

  function finish(win, reason) {
    locked = true;
    const final = win && level === missions.length;
    if (win) {
      best = Math.max(best, Math.min(missions.length, level + 1));
      completed ||= final;
      void kit.save(key, { best, completed });
    }
    get('dialog-title').textContent = win ? (final ? 'Garden complete!' : 'A new bloom!') : 'Try the garden again';
    get('dialog-copy').textContent = win
      ? (final ? 'You completed all 10 garden missions.' : 'You grew a ' + missions[level - 1].target + ' tile.')
      : reason;
    dialogButton.textContent = win ? (final ? 'Play again' : 'Next garden') : 'Try again';
    dialogAction = () => {
      if (win) level = final ? 1 : level + 1;
      startMission();
      cells[grid.findIndex(Boolean)]?.focus();
    };
    board.inert = true;
    get('restart').disabled = true;
    overlay.classList.remove('hidden');
    dialogButton.focus();
  }

  function tap(index) {
    if (locked || kit.isPaused() || !grid[index]) return;
    const group = groupAt(index);
    if (group.length < 2) {
      message.textContent = 'Choose a tile touching another tile with the same number.';
      return;
    }
    const value = grid[index] * 2;
    group.forEach((tile) => { grid[tile] = 0; });
    grid[index] = value;
    settle();
    moves++;
    message.textContent = group.length + ' tiles merged into ' + value + '.';
    paint();
    const mission = missions[level - 1];
    if (value === mission.target) finish(true);
    else if (moves >= mission.limit) finish(false, 'You ran out of moves. Try a different order.');
    else if (!hasMove()) finish(false, 'No matching neighbors remain. Try merging in a different spot.');
  }

  dialogButton.addEventListener('click', () => {
    if (!kit.isPaused()) dialogAction?.();
  });
  get('restart').addEventListener('click', () => {
    if (!locked && !kit.isPaused()) startMission();
  });

  (async () => {
    const save = await kit.load(key);
    const savedLevel = Number(save?.best);
    best = Number.isInteger(savedLevel) ? Math.min(missions.length, Math.max(1, savedLevel)) : 1;
    completed = save?.completed === true;
    level = best;
    startMission();
    kit.ready();
  })();
})();
