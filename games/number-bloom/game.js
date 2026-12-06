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
  // -1 = garden stone (clears when adjacent group merges); beds = fixed irrigation cell indices
  const missions = [
    { target: 32, limit: 10, beds: [17], tiles: [0,0,0,0,0, 0,0,0,0,0, 0,4,4,0,0, 0,8,0,8,0, 8,8,16,8,8] },
    { target: 32, limit: 10, beds: [], tiles: [0,0,0,0,0, 0,8,0,0,4, 4,8,0,2,2, 2,4,0,2,16, 8,8,2,8,2] },
    { target: 64, limit: 11, beds: [12], tiles: [0,0,8,0,0, 0,8,8,4,0, 0,4,8,4,4, 16,8,8,16,4, 16,16,4,8,16] },
    { target: 64, limit: 9, beds: [], tiles: [0,8,8,0,0, 0,16,8,0,32, 0,16,4,4,8, 8,4,8,4,8, 8,32,4,4,8] },
    { target: 128, limit: 12, beds: [11], tiles: [8,8,0,0,0, 32,32,-1,0,4, 4,8,0,32,16, 32,4,8,16,32, 8,8,8,64,4] },
    { target: 128, limit: 11, beds: [], tiles: [0,0,4,0,16, 0,8,16,8,8, 0,16,-1,8,16, 16,16,8,4,16, 4,4,16,32,16] },
    { target: 256, limit: 12, beds: [11, 21], tiles: [32,8,0,16,0, 8,64,-1,32,128, 32,64,0,8,64, 64,32,-1,32,128, 8,64,16,16,32] },
    { target: 256, limit: 11, beds: [], tiles: [8,32,8,0,0, 16,16,8,8,0, 32,8,-1,64,16, 32,32,8,32,64, 8,32,8,64,32] },
    { target: 512, limit: 11, beds: [7, 17], tiles: [16,16,0,16,16, 64,128,-1,16,32, 32,128,-1,32,256, 64,32,16,128,32, 16,128,32,32,16] },
    { target: 512, limit: 11, beds: [], tiles: [64,0,8,0,8, 64,32,256,32,16, 16,32,64,64,16, 8,16,32,16,8, 16,64,8,128,64] }
  ];
  const palette = {
    2: '#dff5cd', 4: '#b8e6a0', 8: '#8dd588', 16: '#6dc9a1',
    32: '#69c7c8', 64: '#7fb6ee', 128: '#a896e9', 256: '#ed9cc5', 512: '#f1bd69', 1024: '#ff9a76'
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
  let starMap = {};
  let grid = [];
  let beds = new Set();
  let wetBeds = new Set();
  let moves = 0;
  let locked = true;
  let hintTimer = null;
  let dialogAction;

  board.style.gridTemplateColumns = 'repeat(5, minmax(0, 1fr))';
  const cells = neighbors.map((_, index) => {
    const cell = kit.button('', () => tap(index), 'cell');
    board.append(cell);
    return cell;
  });

  function groupAt(index) {
    const value = grid[index];
    if (value <= 0) return [];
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
        if (grid[source] === -1) {
          destination = source - size;
          continue;
        }
        if (!grid[source]) continue;
        while (destination >= 0 && grid[destination] === -1) destination -= size;
        if (destination < 0) break;
        const val = grid[source];
        grid[source] = 0;
        grid[destination] = val;
        destination -= size;
      }
    }
  }

  function goalsMet() {
    const mission = missions[level - 1];
    const maxTile = Math.max(0, ...grid);
    return maxTile >= mission.target && wetBeds.size >= beds.size;
  }

  function paint() {
    const mission = missions[level - 1];
    cells.forEach((cell, index) => {
      const value = grid[index];
      const isStone = value === -1;
      const isBed = beds.has(index);
      const isWet = wetBeds.has(index);
      cell.classList.toggle('empty', value === 0);
      cell.classList.toggle('stone', isStone);
      cell.classList.toggle('bed', isBed);
      cell.classList.toggle('wet', isWet);
      cell.textContent = isStone ? '🪨' : value || '';
      cell.style.background = isStone ? '' : (palette[value] || '');
      const bedLabel = isBed ? (isWet ? ', wet bed' : ', dry bed') : '';
      cell.setAttribute('aria-label', isStone
        ? 'Garden stone, cell ' + (index + 1) + bedLabel
        : (value ? 'Number ' + value + bedLabel + ', cell ' + (index + 1) : 'Empty cell ' + (index + 1) + bedLabel));
    });
    get('level').textContent = level;
    get('moves').textContent = mission.limit - moves;
    get('target').textContent = mission.target;
    get('mission').textContent = beds.size > 0
      ? `Grow ${mission.target} & water ${beds.size} bed${beds.size > 1 ? 's' : ''} (${wetBeds.size}/${beds.size})`
      : 'Grow one tile to ' + mission.target;
    const maxTile = Math.max(1, ...grid.filter((v) => v > 0));
    const tileRatio = Math.min(1, Math.log2(maxTile) / Math.log2(mission.target));
    const bedRatio = beds.size > 0 ? wetBeds.size / beds.size : 1;
    kit.progress((tileRatio + bedRatio) / 2);
  }

  function armHint() {
    clearTimeout(hintTimer);
    cells.forEach((c) => c.classList.remove('hint'));
    if (locked || level > 2) return;
    hintTimer = setTimeout(() => {
      if (locked || kit.isPaused()) return;
      const idx = grid.findIndex((v, i) => v > 0 && groupAt(i).length >= 2);
      if (idx >= 0) cells[idx].classList.add('hint');
    }, 4000);
  }

  function startMission() {
    const mission = missions[level - 1];
    grid = mission.tiles.slice();
    beds = new Set(mission.beds || []);
    wetBeds = new Set();
    moves = 0;
    locked = false;
    dialogAction = undefined;
    overlay.classList.add('hidden');
    board.inert = false;
    get('restart').disabled = false;
    message.textContent = level === 1
      ? 'Merge matching neighbors beside the 💧 bed to water it!'
      : level === 2
        ? 'Merge 4+ matching tiles at once for a 4x Super Bloom!'
        : beds.size > 0
          ? 'Merge beside 💧 beds to water them & grow the target tile.'
          : 'Choose where the new tile will grow.';
    paint();
    armHint();
  }

  function finish(win, reason) {
    locked = true;
    clearTimeout(hintTimer);
    cells.forEach((c) => c.classList.remove('hint'));
    const final = win && level === missions.length;
    const leftMoves = Math.max(0, missions[level - 1].limit - moves);
    const starCount = win ? (leftMoves >= 3 ? 3 : leftMoves >= 1 ? 2 : 1) : 0;
    const stars = win ? ('★'.repeat(starCount) + '☆'.repeat(3 - starCount)) : '';
    if (win) {
      best = Math.max(best, Math.min(missions.length, level + 1));
      completed ||= final;
      starMap[String(level)] = Math.max(starMap[String(level)] || 0, starCount);
      void kit.save(key, { best, completed, stars: starMap });
      kit.burst();
      kit.fanfare(true);
    } else {
      kit.fanfare(false);
    }
    get('dialog-title').textContent = win ? (final ? 'Garden complete!' : `A new bloom! ${stars}`) : 'Try the garden again';
    get('dialog-copy').textContent = win
      ? (final ? 'You completed all 10 garden missions.' : 'You grew a ' + missions[level - 1].target + ' tile.')
      : reason;
    dialogButton.textContent = win ? (final ? 'Play again' : 'Next garden') : 'Try again';
    dialogAction = () => {
      if (win) level = final ? 1 : level + 1;
      startMission();
      cells[grid.findIndex((v) => v > 0)]?.focus();
    };
    board.inert = true;
    get('restart').disabled = true;
    overlay.classList.remove('hidden');
    dialogButton.focus();
  }

  function tap(index) {
    if (locked || kit.isPaused() || grid[index] <= 0) return;
    const group = groupAt(index);
    if (group.length < 2) {
      kit.tone(210, 0.06, 'square', 0.03);
      message.textContent = 'Choose a tile touching another tile with the same number.';
      return;
    }
    // Water any unwetted bed orthogonally adjacent to the tapped anchor before gravity
    let wateredNow = 0;
    for (const n of neighbors[index]) {
      if (beds.has(n) && !wetBeds.has(n)) {
        wetBeds.add(n);
        wateredNow++;
        cells[n].classList.remove('just-wet');
        void cells[n].offsetWidth;
        cells[n].classList.add('just-wet');
      }
    }
    const superBloom = group.length >= 4;
    const value = Math.min(1024, grid[index] * (superBloom ? 4 : 2));
    let stonesCleared = 0;
    for (const tile of group) {
      for (const n of neighbors[tile]) {
        if (grid[n] === -1) {
          grid[n] = 0;
          stonesCleared++;
        }
      }
      grid[tile] = 0;
    }
    grid[index] = value;
    settle();
    moves++;
    const pitch = 320 + Math.min(10, Math.log2(value)) * 45;
    kit.tone(pitch, superBloom ? 0.14 : 0.09, superBloom ? 'triangle' : 'sine', 0.07);
    kit.vibrate(superBloom ? [14, 20, 14] : 10);
    kit.pop(
      cells[index],
      wateredNow > 0 ? `💧 Watered! +${value}` : (superBloom ? `🌸 4x ${value}!` : `+${value}`),
      wateredNow > 0 ? '#0284c7' : (superBloom ? '#b45309' : '#15803d')
    );
    if (superBloom) kit.shake();
    message.textContent = superBloom
      ? `Super Bloom! ${group.length} tiles jumped 4x to ${value}!`
      : wateredNow > 0
        ? `Watered ${wateredNow} bed & merged into ${value}!`
        : stonesCleared > 0
          ? `Merged into ${value} & cleared ${stonesCleared} stone${stonesCleared > 1 ? 's' : ''}!`
          : `${group.length} tiles merged into ${value}.`;
    paint();
    armHint();
    const mission = missions[level - 1];
    if (goalsMet()) finish(true);
    else if (moves >= mission.limit) finish(false, 'You ran out of moves. Try a different order.');
    else if (!hasMove()) finish(false, 'No matching neighbors remain. Try merging in a different spot.');
  }

  dialogButton.addEventListener('click', () => {
    if (!kit.isPaused()) dialogAction?.();
  });
  get('restart').addEventListener('click', () => {
    if (!locked && !kit.isPaused()) startMission();
  });
  board.addEventListener('keydown', (e) => {
    if (locked || kit.isPaused()) return;
    const idx = cells.indexOf(document.activeElement);
    if (idx < 0) return;
    const r = Math.floor(idx / size), c = idx % size;
    let next = -1;
    if (e.key === 'ArrowLeft' && c > 0) next = idx - 1;
    else if (e.key === 'ArrowRight' && c < size - 1) next = idx + 1;
    else if (e.key === 'ArrowUp' && r > 0) next = idx - size;
    else if (e.key === 'ArrowDown' && r < size - 1) next = idx + size;
    if (next >= 0) { e.preventDefault(); cells[next].focus(); }
  });

  (async () => {
    const save = await kit.load(key);
    const savedLevel = Number(save?.best);
    best = Number.isInteger(savedLevel) ? Math.min(missions.length, Math.max(1, savedLevel)) : 1;
    completed = save?.completed === true;
    starMap = save?.stars || {};
    level = best;
    startMission();
    kit.stagePicker(missions.length, () => level, () => best, () => starMap, (n) => { level = n; startMission(); });
    kit.ready();
  })();
})();
