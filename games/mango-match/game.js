(() => {
  'use strict';

  const PK = window.PlayableKit;
  const get = (id) => document.getElementById(id);
  const board = get('board');
  const crateBar = get('crate-bar');
  const size = 6;
  const fruit = ['🥭', '🍓', '🍊', '🍇', '🍐'];
  const fruitNames = ['Mango', 'Strawberry', 'Orange', 'Grapes', 'Pear'];
  const colors = ['#ffdf79', '#ff9bab', '#ffb26b', '#c4a7ef', '#9edcae'];
  // Per-stage config: goal, limit, frost indices, frostRequired flag, ordered crate slots
  const stages = [
    { goal: 120, limit: 7, ice: [], frostRequired: false, crate: [0, 2] }, // 1: Ordered crate tutorial (Mango -> Orange)
    { goal: 360, limit: 8, ice: [], frostRequired: false, crate: [] }, // 2: Cascade scoring (cannot clear in 1 swap)
    { goal: 340, limit: 9, ice: [], frostRequired: false, crate: [] }, // 3: Juicer Bolt tutorial
    { goal: 440, limit: 11, ice: [14, 15, 20, 21], frostRequired: true, crate: [] }, // 4: Frost goal
    { goal: 520, limit: 12, ice: [], frostRequired: false, crate: [0, 1, 2] }, // 5: 3-slot crate
    { goal: 620, limit: 15, ice: [7, 10, 25, 28], frostRequired: true, crate: [] }, // 6: Frost goal
    { goal: 720, limit: 16, ice: [], frostRequired: false, crate: [3, 4, 0, 1] }, // 7: 4-slot crate
    { goal: 840, limit: 20, ice: [8, 9, 14, 15, 20, 21, 26, 27], frostRequired: true, crate: [] }, // 8: Dense frost
    { goal: 960, limit: 21, ice: [1, 4, 13, 16, 19, 22, 31, 34], frostRequired: true, crate: [0, 2, 4] }, // 9: Frost + Crate
    { goal: 1100, limit: 24, ice: [0, 5, 7, 10, 14, 15, 20, 21, 25, 28, 30, 35], frostRequired: true, crate: [0, 2, 1, 3] } // 10: Grand finale
  ];
  const saveKey = 'mango-match';

  let level = 1;
  let best = 1;
  let completed = false;
  let starMap = {};
  let score = 0;
  let moves = 0;
  let seed = 0;
  let grid = [];
  let special = []; // 0 = normal, 1 = row/col juicer bolt, 2 = sun mango
  let ice = [];
  let crateProgress = 0;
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
    const horizRuns = [];
    const vertRuns = [];
    const hits = new Set();
    for (let row = 0; row < size; row++) {
      let col = 0;
      while (col < size) {
        const value = grid[row * size + col];
        let end = col + 1;
        while (end < size && grid[row * size + end] === value) end++;
        if (end - col >= 3) {
          const run = [];
          for (let c = col; c < end; c++) {
            const idx = row * size + c;
            run.push(idx);
            hits.add(idx);
          }
          horizRuns.push(run);
        }
        col = end;
      }
    }
    for (let col = 0; col < size; col++) {
      let row = 0;
      while (row < size) {
        const value = grid[row * size + col];
        let end = row + 1;
        while (end < size && grid[end * size + col] === value) end++;
        if (end - row >= 3) {
          const run = [];
          for (let r = row; r < end; r++) {
            const idx = r * size + col;
            run.push(idx);
            hits.add(idx);
          }
          vertRuns.push(run);
        }
        row = end;
      }
    }
    return { hits, horizRuns, vertRuns };
  }

  function swap(first, second) {
    [grid[first], grid[second]] = [grid[second], grid[first]];
    [special[first], special[second]] = [special[second], special[first]];
  }

  // Unified legal-swap predicate used by both choose() and hasSwap()
  function isLegalSwap(a, b) {
    if (a < 0 || b < 0 || a >= grid.length || b >= grid.length) return false;
    const dist = Math.abs(rowOf(a) - rowOf(b)) + Math.abs(colOf(a) - colOf(b));
    if (dist !== 1) return false;
    if (ice[a] > 0 || ice[b] > 0) return false;
    if (special[a] === 2 || special[b] === 2) return true;
    if (grid[a] === grid[b]) return false;
    swap(a, b);
    const valid = findMatchGroups().hits.size > 0;
    swap(a, b);
    return valid;
  }

  function hasSwap() {
    for (let index = 0; index < grid.length; index++) {
      if (colOf(index) < size - 1 && isLegalSwap(index, index + 1)) return true;
      if (rowOf(index) < size - 1 && isLegalSwap(index, index + size)) return true;
    }
    return false;
  }

  function makeBoard(preserveIce = false) {
    for (let attempt = 0; attempt < 48; attempt++) {
      if (!preserveIce || grid.length !== size * size) {
        grid = [];
        special = Array(size * size).fill(0);
        for (let i = 0; i < size * size; i++) {
          const horizontal = colOf(i) >= 2 && grid[i - 1] === grid[i - 2] ? grid[i - 1] : -1;
          const vertical = rowOf(i) >= 2 && grid[i - size] === grid[i - 2 * size] ? grid[i - size] : -1;
          let next = drawFruit();
          while (next === horizontal || next === vertical) next = (next + 1) % fruit.length;
          grid.push(next);
        }
      } else {
        // Reshuffle only unfrosted movable fruit, keeping frosted tiles fixed
        const movable = [];
        for (let i = 0; i < size * size; i++) {
          if (ice[i] === 0) movable.push(i);
        }
        for (let k = movable.length - 1; k > 0; k--) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const j = Math.floor((seed / 4294967296) * (k + 1));
          swap(movable[k], movable[j]);
        }
        // Break any accidental starting matches on movable cells
        for (let pass = 0; pass < 3 && findMatchGroups().hits.size > 0; pass++) {
          for (const i of movable) {
            const h = colOf(i) >= 2 && grid[i - 1] === grid[i - 2] ? grid[i - 1] : -1;
            const v = rowOf(i) >= 2 && grid[i - size] === grid[i - 2 * size] ? grid[i - size] : -1;
            if (grid[i] === h || grid[i] === v) {
              grid[i] = (grid[i] + 1) % fruit.length;
              if (grid[i] === h || grid[i] === v) grid[i] = (grid[i] + 1) % fruit.length;
            }
          }
        }
      }
      if (!findMatchGroups().hits.size && hasSwap()) return true;
    }
    if (!preserveIce) {
      grid = Array.from({ length: size * size }, (_, index) => (rowOf(index) * 2 + colOf(index)) % fruit.length);
      special = Array(size * size).fill(0);
      grid[2] = 0;
      grid[size + 1] = 0;
      return !findMatchGroups().hits.size && hasSwap();
    }
    return false;
  }

  function detectSpecialCreation(group, swapPair) {
    // Check true intersections (shared cell of same fruit in both horizRuns and vertRuns)
    for (const hr of group.horizRuns) {
      for (const vr of group.vertRuns) {
        const shared = hr.find((idx) => vr.includes(idx));
        if (shared !== undefined && grid[hr[0]] === grid[vr[0]]) {
          return { idx: shared, type: 2 };
        }
      }
    }
    // Check 5+ in a single straight run
    const allRuns = [...group.horizRuns, ...group.vertRuns];
    const fiveRun = allRuns.find((r) => r.length >= 5);
    if (fiveRun) {
      const idx = swapPair && fiveRun.includes(swapPair[1]) ? swapPair[1]
        : swapPair && fiveRun.includes(swapPair[0]) ? swapPair[0]
        : fiveRun[0];
      return { idx, type: 2 };
    }
    // Check 4 in a single straight run
    const fourRun = allRuns.find((r) => r.length === 4);
    if (fourRun) {
      const idx = swapPair && fourRun.includes(swapPair[1]) ? swapPair[1]
        : swapPair && fourRun.includes(swapPair[0]) ? swapPair[0]
        : fourRun[0];
      return { idx, type: 1 };
    }
    return null;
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

  function creditCrate(clearedIndices) {
    const crate = stages[level - 1].crate;
    if (!crate.length || crateProgress >= crate.length) return 0;
    let filled = 0;
    // Scan cleared tiles in deterministic row-major order; at most once per tile
    const ordered = [...clearedIndices].sort((a, b) => a - b);
    for (const idx of ordered) {
      if (crateProgress >= crate.length) break;
      if (grid[idx] === crate[crateProgress]) {
        crateProgress++;
        filled++;
      }
    }
    return filled;
  }

  function settle(swapPair = null, forcedHits = null) {
    const scoreBefore = score;
    let cascades = 0;
    let spawnedSpecial = 0;
    let crackedCount = 0;
    let crateFilled = 0;

    let group = forcedHits
      ? { hits: forcedHits, horizRuns: [], vertRuns: [] }
      : findMatchGroups();

    while (group.hits.size && cascades < 24) {
      cascades++;
      let spawn = null;
      if (cascades === 1 && !forcedHits) {
        spawn = detectSpecialCreation(group, swapPair);
        if (spawn) spawnedSpecial = spawn.type;
      }

      const cleared = expandSpecials(group.hits);
      const spawnColor = spawn ? grid[spawn.idx] : 0;
      if (spawn) cleared.delete(spawn.idx);

      crackedCount += crackIce(cleared);
      crateFilled += creditCrate(cleared);

      score += cleared.size * 10 * cascades + (spawn ? 25 : 0);
      PK.tone(420 + cascades * 95, 0.1, cascades > 1 ? 'triangle' : 'sine', 0.08);

      if (spawn) {
        grid[spawn.idx] = spawnColor;
        special[spawn.idx] = spawn.type;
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

    const delta = score - scoreBefore;
    if (group.hits.size || !hasSwap()) {
      const ok = makeBoard(true);
      if (!ok) {
        return { text: 'No swaps left — tap Recover Board (no move cost).', delta, spawnedSpecial, cascades, crackedCount, crateFilled, deadlocked: true };
      }
      return { text: `Orchard reshuffled! (+${delta})`, delta, spawnedSpecial, cascades, crackedCount, crateFilled, deadlocked: false };
    }
    if (spawnedSpecial === 2) return { text: `Sun Mango forged! (+${delta})`, delta, spawnedSpecial, cascades, crackedCount, crateFilled, deadlocked: false };
    if (spawnedSpecial === 1) return { text: `Juicer Bolt forged! (+${delta})`, delta, spawnedSpecial, cascades, crackedCount, crateFilled, deadlocked: false };
    if (crateFilled > 0) return { text: `Packed ${crateFilled} crate slot${crateFilled > 1 ? 's' : ''}! (+${delta})`, delta, spawnedSpecial, cascades, crackedCount, crateFilled, deadlocked: false };
    if (cascades > 1) return { text: `${cascades}x Cascade! (+${delta})`, delta, spawnedSpecial, cascades, crackedCount, crateFilled, deadlocked: false };
    if (crackedCount > 0) return { text: `Cracked ${crackedCount} frost! (+${delta})`, delta, spawnedSpecial, cascades, crackedCount, crateFilled, deadlocked: false };
    return { text: `Nice match! (+${delta})`, delta, spawnedSpecial, cascades, crackedCount, crateFilled, deadlocked: false };
  }

  function feedback(anchorIdx, res) {
    const anchor = anchorIdx >= 0 ? cells[anchorIdx] : null;
    if (res.spawnedSpecial) {
      PK.shake();
      PK.vibrate([14, 24, 14]);
      PK.pop(anchor, res.spawnedSpecial === 2 ? '🌟 SUN MANGO!' : '⚡ BOLT!', '#c2410c');
    } else if (res.crateFilled > 0) {
      PK.vibrate(12);
      PK.pop(anchor, `📦 +${res.delta}`, '#b45309');
    } else if (res.cascades > 1) {
      PK.vibrate(14);
      PK.pop(anchor, `${res.cascades}x +${res.delta}`, '#d97706');
    } else if (res.crackedCount > 0) {
      PK.vibrate(12);
      PK.pop(anchor, `❄ +${res.delta}`, '#0284c7');
    } else {
      PK.vibrate(10);
      PK.pop(anchor, `+${res.delta}`, '#15803d');
    }
  }

  function frostRemaining() {
    return ice.reduce((a, b) => a + b, 0);
  }

  function isStageWon() {
    const st = stages[level - 1];
    return score >= st.goal && (!st.frostRequired || frostRemaining() === 0) && crateProgress >= st.crate.length;
  }

  function renderCrate() {
    const crate = stages[level - 1].crate;
    if (!crate.length) {
      crateBar.classList.add('hidden');
      crateBar.replaceChildren();
      return;
    }
    crateBar.classList.remove('hidden');
    const nodes = [PK.el('span', 'crate-label', 'Crate:')];
    crate.forEach((fIdx, i) => {
      const done = i < crateProgress;
      const next = i === crateProgress;
      const slot = PK.el('span', 'crate-slot' + (done ? ' done' : next ? ' next' : ''), done ? '✓' : fruit[fIdx]);
      slot.setAttribute('aria-label', `${fruitNames[fIdx]} slot ${i + 1}${done ? ', packed' : next ? ', next' : ''}`);
      nodes.push(slot);
    });
    crateBar.replaceChildren(...nodes);
  }

  function render() {
    const st = stages[level - 1];
    const frostLeft = frostRemaining();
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
    renderCrate();
    get('level').textContent = level;
    get('moves').textContent = st.limit - moves;
    get('score').textContent = score;
    const parts = [`Score ${st.goal}`];
    if (st.frostRequired && frostLeft > 0) parts.push(`clear ${frostLeft} frost`);
    if (st.crate.length && crateProgress < st.crate.length) parts.push(`pack ${st.crate.length - crateProgress} crate`);
    get('mission').textContent = parts.join(' & ') + (!st.frostRequired && frostLeft > 0 ? ` (${frostLeft} ❄)` : '');
    const progressParts = [Math.min(1, score / st.goal)];
    if (st.frostRequired && st.ice.length) progressParts.push((st.ice.length - frostLeft) / st.ice.length);
    if (st.crate.length) progressParts.push(crateProgress / st.crate.length);
    PK.progress(progressParts.reduce((a, b) => a + b, 0) / progressParts.length);
  }

  function reset(focus = false) {
    const st = stages[level - 1];
    score = 0;
    moves = 0;
    crateProgress = 0;
    selected = -1;
    seed = 713652 + level * 92317;
    locked = false;
    ice = Array(size * size).fill(0);
    for (const idx of st.ice) ice[idx] = 1;
    makeBoard(false);
    render();
    get('overlay').classList.add('hidden');
    get('message').textContent = st.crate.length
      ? `Pack crate in order: next is ${fruitNames[st.crate[0]]} ${fruit[st.crate[0]]}!`
      : (st.frostRequired ? 'Match beside ❄ tiles to clear all frost!' : 'Match 4 for ⚡ Bolt, 5 or L/T-shape for 🌟 Sun Mango!');
    if (focus) focusCell(0);
  }

  function showRecovery() {
    locked = true;
    get('dialog-title').textContent = 'No swaps remain';
    get('dialog-copy').textContent = 'The remaining frosted layout has no legal swaps. Recover the board with no move penalty.';
    const action = get('dialog-button');
    action.textContent = 'Recover board';
    action.onclick = () => {
      if (PK.isPaused()) return;
      locked = false;
      makeBoard(false);
      get('overlay').classList.add('hidden');
      render();
      focusCell(0);
    };
    get('overlay').classList.remove('hidden');
    action.focus();
  }

  function finish(won, restore = false) {
    locked = true;
    const final = won && level === stages.length;
    const leftMoves = Math.max(0, stages[level - 1].limit - moves);
    const starCount = won ? (leftMoves >= 3 ? 3 : leftMoves >= 1 ? 2 : 1) : 0;
    const stars = won ? ('★'.repeat(starCount) + '☆'.repeat(3 - starCount)) : '';
    if (won && !restore) {
      best = Math.max(best, Math.min(level + 1, stages.length));
      completed = completed || final;
      starMap[String(level)] = Math.max(starMap[String(level)] || 0, starCount);
      PK.save(saveKey, { best, completed, stars: starMap });
      PK.burst();
      PK.fanfare(true);
    } else if (!won) {
      PK.fanfare(false);
    }
    get('dialog-title').textContent = won ? (final ? 'Orchard complete!' : `Sweet harvest! ${stars}`) : 'One more try';
    get('dialog-copy').textContent = won
      ? (final ? 'You harvested all 10 fruit missions.' : 'You scored ' + score + ' points.')
      : 'You ran out of moves before completing all stage goals.';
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
    if (!isLegalSwap(first, second)) {
      selected = -1;
      PK.tone(200, 0.07, 'square', 0.04);
      PK.vibrate([12, 20, 12]);
      get('message').textContent = 'That swap needs to match three or more fruits.';
      render();
      return;
    }

    selected = -1;
    moves++;
    let res;
    if (special[first] === 2 || special[second] === 2) {
      const sunIdx = special[first] === 2 ? first : second;
      const otherIdx = sunIdx === first ? second : first;
      const targetColor = grid[otherIdx];
      const burst = new Set([sunIdx]);
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === targetColor) burst.add(i);
      }
      res = settle(null, burst);
      PK.shake();
      PK.vibrate([16, 25, 16]);
      PK.pop(cells[otherIdx], `🌟 +${res.delta}`, '#b45309');
      get('message').textContent = `Sun Mango cleared all ${fruitNames[targetColor]}! (+${res.delta})`;
    } else {
      swap(first, second);
      res = settle([first, second]);
      get('message').textContent = res.text;
      feedback(second, res);
    }

    render();
    if (isStageWon()) finish(true);
    else if (moves >= stages[level - 1].limit) finish(false);
    else if (res.deadlocked) showRecovery();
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
    if (Number.isInteger(save?.best)) best = Math.max(1, Math.min(save.best, stages.length));
    completed = save?.completed === true;
    starMap = save?.stars || {};
    level = best;
    reset();
    if (completed) finish(true, true);
    PK.stagePicker(stages.length, () => level, () => best, () => starMap, (n) => { level = n; reset(true); });
    PK.ready();
  })();
})();
