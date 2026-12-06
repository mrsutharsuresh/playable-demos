(() => {
  'use strict';

  const PK = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const board = get('board');
  const size = 6;
  const fruit = ['🥭', '🍓', '🍊', '🍇', '🍐'];
  const fruitNames = ['Mango', 'Strawberry', 'Orange', 'Grapes', 'Pear'];
  const colors = ['#ffdf79', '#ff9bab', '#ffb26b', '#c4a7ef', '#9edcae'];
  const goals = [180, 250, 340, 440, 540, 640, 760, 880, 1020, 1200];
  const limits = [7, 7, 9, 11, 12, 15, 16, 20, 21, 24];
  const iceLayouts = {
    4: [14, 15, 20, 21],
    6: [7, 10, 25, 28],
    8: [8, 9, 14, 15, 20, 21, 26, 27],
    9: [1, 4, 13, 16, 19, 22, 31, 34],
    10: [0, 5, 7, 10, 14, 15, 20, 21, 25, 28, 30, 35]
  };
  const saveKey = 'mango-match';

  let level = 1;
  let best = 1;
  let completed = false;
  let score = 0;
  let moves = 0;
  let seed = 0;
  let grid = [];
  let special = []; // 0 = normal, 1 = row/col juicer bolt, 2 = sun mango (clears all of swapped color)
  let ice = [];
  let selected = -1;
  let locked = true;
  const cells = [];

  const rowOf = (index) => Math.floor(index / size);
  const colOf = (index) => index % size;

  function drawFruit() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * fruit.length);
  }

  function findMatchGroups() {
    const horiz = new Set();
    const vert = new Set();
    const hits = new Set();
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const index = row * size + col;
        const value = grid[index];
        if (col < size - 2 && grid[index + 1] === value && grid[index + 2] === value) {
          let len = 0;
          for (let x = col; x < size && grid[row * size + x] === value; x++) {
            horiz.add(row * size + x);
            hits.add(row * size + x);
            len++;
          }
          if (len >= 4) horiz.add(-(index + 1)); // marker for 4+ horiz
        }
        if (row < size - 2 && grid[index + size] === value && grid[index + 2 * size] === value) {
          let len = 0;
          for (let y = row; y < size && grid[y * size + col] === value; y++) {
            vert.add(y * size + col);
            hits.add(y * size + col);
            len++;
          }
          if (len >= 4) vert.add(-(index + 1)); // marker for 4+ vert
        }
      }
    }
    return { hits, horiz, vert };
  }

  function swap(first, second) {
    [grid[first], grid[second]] = [grid[second], grid[first]];
    [special[first], special[second]] = [special[second], special[first]];
  }

  function hasSwap() {
    for (let index = 0; index < grid.length; index++) {
      const neighbors = [];
      if (colOf(index) < size - 1) neighbors.push(index + 1);
      if (rowOf(index) < size - 1) neighbors.push(index + size);
      for (const neighbor of neighbors) {
        if (special[index] === 2 || special[neighbor] === 2) return true;
        if (grid[index] === grid[neighbor]) continue;
        swap(index, neighbor);
        const valid = findMatchGroups().hits.size > 0;
        swap(index, neighbor);
        if (valid) return true;
      }
    }
    return false;
  }

  function makeBoard() {
    for (let attempt = 0; attempt < 32; attempt++) {
      grid = [];
      special = Array(size * size).fill(0);
      for (let i = 0; i < size * size; i++) {
        const horizontal = colOf(i) >= 2 && grid[i - 1] === grid[i - 2] ? grid[i - 1] : -1;
        const vertical = rowOf(i) >= 2 && grid[i - size] === grid[i - 2 * size] ? grid[i - size] : -1;
        let next = drawFruit();
        while (next === horizontal || next === vertical) next = (next + 1) % fruit.length;
        grid.push(next);
      }
      if (hasSwap()) return;
    }
    grid = Array.from({ length: size * size }, (_, index) => (rowOf(index) * 2 + colOf(index)) % fruit.length);
    special = Array(size * size).fill(0);
    grid[2] = 0;
    grid[size + 1] = 0;
  }

  function expandSpecials(hits) {
    const queue = [...hits];
    const expanded = new Set(hits);
    while (queue.length) {
      const idx = queue.pop();
      if (special[idx] === 1) {
        const r = rowOf(idx);
        const c = colOf(idx);
        for (let k = 0; k < size; k++) {
          for (const target of [r * size + k, k * size + c]) {
            if (!expanded.has(target)) {
              expanded.add(target);
              queue.push(target);
            }
          }
        }
      } else if (special[idx] === 2) {
        const color = grid[idx];
        for (let k = 0; k < grid.length; k++) {
          if (grid[k] === color && !expanded.has(k)) {
            expanded.add(k);
            queue.push(k);
          }
        }
      }
    }
    return expanded;
  }

  function crackIce(hits) {
    let cracked = 0;
    const toCrack = new Set(hits);
    for (const idx of hits) {
      const r = rowOf(idx);
      const c = colOf(idx);
      if (r > 0) toCrack.add(idx - size);
      if (r < size - 1) toCrack.add(idx + size);
      if (c > 0) toCrack.add(idx - 1);
      if (c < size - 1) toCrack.add(idx + 1);
    }
    for (const idx of toCrack) {
      if (ice[idx] > 0) {
        ice[idx]--;
        cracked++;
      }
    }
    return cracked;
  }

  function settle(swapPair = null, forcedHits = null) {
    let cascades = 0;
    let totalCleared = 0;
    let spawnedSpecial = 0;
    let crackedCount = 0;

    let group = forcedHits ? { hits: forcedHits, horiz: new Set(), vert: new Set() } : findMatchGroups();
    while (group.hits.size && cascades < 24) {
      cascades++;
      // Determine if this wave spawns a power-up at the swap target
      let spawnIdx = -1;
      let spawnType = 0;
      let spawnColor = 0;
      if (cascades === 1 && !forcedHits) {
        const hasCross = [...group.hits].some((i) => group.horiz.has(i) && group.vert.has(i));
        const hasFive = group.hits.size >= 5;
        const hasFour = [...group.horiz, ...group.vert].some((v) => v < 0);
        if (hasCross || hasFive) spawnType = 2;
        else if (hasFour) spawnType = 1;
        if (spawnType > 0) {
          spawnIdx = swapPair && group.hits.has(swapPair[1]) ? swapPair[1]
            : swapPair && group.hits.has(swapPair[0]) ? swapPair[0]
            : [...group.hits][0];
          spawnColor = grid[spawnIdx];
          spawnedSpecial = spawnType;
        }
      }

      const cleared = expandSpecials(group.hits);
      if (spawnIdx >= 0) cleared.delete(spawnIdx);
      crackedCount += crackIce(cleared);

      const points = cleared.size * 10 * cascades + (spawnType ? 25 : 0);
      score += points;
      totalCleared += cleared.size;
      PK.tone(420 + cascades * 95, 0.1, cascades > 1 ? 'triangle' : 'sine', 0.08);

      if (spawnIdx >= 0) {
        grid[spawnIdx] = spawnColor;
        special[spawnIdx] = spawnType;
      }

      for (let col = 0; col < size; col++) {
        const survivors = [];
        for (let row = size - 1; row >= 0; row--) {
          const index = row * size + col;
          if (!cleared.has(index)) survivors.push([grid[index], special[index]]);
        }
        while (survivors.length < size) survivors.push([drawFruit(), 0]);
        for (let row = size - 1; row >= 0; row--) {
          const [f, s] = survivors[size - 1 - row];
          grid[row * size + col] = f;
          special[row * size + col] = s;
        }
      }
      group = findMatchGroups();
    }

    if (group.hits.size || !hasSwap()) {
      makeBoard();
      return 'Orchard reshuffled for a fresh match!';
    }
    if (spawnedSpecial === 2) return 'Sun Mango forged! Swap it with any fruit.';
    if (spawnedSpecial === 1) return 'Juicer Bolt forged! Match it to blast row & column.';
    if (cascades > 1) return `${cascades}x Cascade! (+${totalCleared * 10 * cascades} pts)`;
    if (crackedCount > 0) return `Cracked ${crackedCount} frost tile${crackedCount > 1 ? 's' : ''}!`;
    return 'Nice match!';
  }

  function feedback(anchorIdx, msg) {
    const anchor = anchorIdx >= 0 ? cells[anchorIdx] : null;
    if (msg.includes('Sun Mango') || msg.includes('Juicer Bolt')) {
      PK.shake();
      PK.vibrate([14, 24, 14]);
      PK.pop(anchor, msg.includes('Sun Mango') ? '🌟 SUN MANGO!' : '⚡ BOLT!', '#c2410c');
    } else if (msg.includes('Cascade')) {
      PK.vibrate(14);
      PK.pop(anchor, msg.split('!')[0] + '!', '#d97706');
    } else if (msg.includes('frost')) {
      PK.vibrate(12);
      PK.pop(anchor, '❄ Cracked!', '#0284c7');
    } else {
      PK.vibrate(10);
      PK.pop(anchor, '+30', '#15803d');
    }
  }

  function render() {
    cells.forEach((cell, index) => {
      const type = grid[index];
      const sp = special[index];
      cell.textContent = sp === 2 ? '🌟' : sp === 1 ? fruit[type] + '⚡' : fruit[type];
      cell.style.background = colors[type];
      cell.classList.toggle('iced', ice[index] > 0);
      cell.classList.toggle('special-line', sp === 1);
      cell.classList.toggle('special-sun', sp === 2);
      const spLabel = sp === 2 ? 'Sun Mango, ' : sp === 1 ? 'Juicer Bolt ' : '';
      const iceLabel = ice[index] > 0 ? ', frosted' : '';
      cell.setAttribute('aria-label', spLabel + fruitNames[type] + iceLabel + ', row ' + (rowOf(index) + 1) + ', column ' + (colOf(index) + 1));
      cell.setAttribute('aria-pressed', String(index === selected));
      cell.classList.toggle('selected', index === selected);
    });
    get('level').textContent = level;
    get('moves').textContent = limits[level - 1] - moves;
    get('score').textContent = score;
    const frostLeft = ice.reduce((a, b) => a + b, 0);
    get('mission').textContent = frostLeft > 0
      ? `Score ${goals[level - 1]} (${frostLeft} ❄)`
      : `Score ${goals[level - 1]} points`;
    PK.progress(score / goals[level - 1]);
  }

  function reset(focus = false) {
    score = 0;
    moves = 0;
    selected = -1;
    seed = 713652 + level * 92317;
    locked = false;
    ice = Array(size * size).fill(0);
    for (const idx of (iceLayouts[level] || [])) ice[idx] = 1;
    makeBoard();
    render();
    get('overlay').classList.add('hidden');
    get('message').textContent = (iceLayouts[level] ? 'Match beside ❄ tiles to crack the frost!' : 'Match 4 for ⚡ Bolt, 5 or L-shape for 🌟 Sun Mango!');
    if (focus) focusCell(0);
  }

  function finish(won, restore = false) {
    locked = true;
    const final = won && level === goals.length;
    if (won && !restore) {
      best = Math.max(best, Math.min(level + 1, goals.length));
      completed = completed || final;
      PK.save(saveKey, { best, completed });
      PK.burst();
      PK.fanfare(true);
    } else if (!won) {
      PK.fanfare(false);
    }
    const leftMoves = Math.max(0, limits[level - 1] - moves);
    const stars = won ? (leftMoves >= 3 ? '★★★' : leftMoves >= 1 ? '★★☆' : '★☆☆') : '';
    get('dialog-title').textContent = won ? (final ? 'Orchard complete!' : `Sweet harvest! ${stars}`) : 'One more try';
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
      if (selected >= 0) PK.tone(330, 0.04, 'sine', 0.04);
      render();
      return;
    }
    if (ice[selected] > 0 || ice[index] > 0) {
      selected = -1;
      PK.tone(180, 0.08, 'square', 0.04);
      get('message').textContent = 'Frosted ❄ tiles cannot be swapped directly—match beside them!';
      render();
      return;
    }
    const first = selected;
    const second = index;

    // Sun Mango swap clears all fruits of the partner's color!
    if (special[first] === 2 || special[second] === 2) {
      const sunIdx = special[first] === 2 ? first : second;
      const otherIdx = sunIdx === first ? second : first;
      const targetColor = grid[otherIdx];
      const burst = new Set([sunIdx]);
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === targetColor) burst.add(i);
      }
      selected = -1;
      moves++;
      settle(null, burst);
      PK.shake();
      PK.vibrate([16, 25, 16]);
      PK.pop(cells[otherIdx], `🌟 ${fruitNames[targetColor]}!`, '#b45309');
      get('message').textContent = `Sun Mango cleared all ${fruitNames[targetColor]}!`;
      render();
      if (score >= goals[level - 1]) finish(true);
      else if (moves >= limits[level - 1]) finish(false);
      return;
    }

    swap(first, second);
    if (!findMatchGroups().hits.size) {
      swap(first, second);
      selected = -1;
      PK.tone(200, 0.07, 'square', 0.04);
      PK.vibrate([12, 20, 12]);
      get('message').textContent = 'That swap needs to match three or more fruits.';
      render();
      return;
    }
    selected = -1;
    moves++;
    const msg = settle([first, second]);
    get('message').textContent = msg;
    feedback(second, msg);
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

  // Swipe-to-swap support for touch/mouse
  let dragStart = null;
  board.addEventListener('pointerdown', (e) => {
    if (locked || PK.isPaused()) return;
    const idx = cells.indexOf(e.target.closest('.cell'));
    if (idx >= 0) dragStart = { idx, x: e.clientX, y: e.clientY };
  });
  board.addEventListener('pointermove', (e) => {
    if (!dragStart || locked || PK.isPaused()) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.hypot(dx, dy) < 22) return;
    const { idx } = dragStart;
    dragStart = null;
    let target = -1;
    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0 && colOf(idx) < size - 1) target = idx + 1;
      else if (dx < 0 && colOf(idx) > 0) target = idx - 1;
    } else {
      if (dy > 0 && rowOf(idx) < size - 1) target = idx + size;
      else if (dy < 0 && rowOf(idx) > 0) target = idx - size;
    }
    if (target >= 0) {
      selected = idx;
      choose(target);
    }
  });
  window.addEventListener('pointerup', () => { dragStart = null; });
  window.addEventListener('pointercancel', () => { dragStart = null; });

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
