(() => {
  'use strict';

  const kit = window.PlayableKit;
  const gameKey = 'cloud-courier';
  const routes = [16, 20, 24, 28, 32, 36, 40, 44, 48, 52];
  const laneNames = ['Left', 'Center', 'Right'];
  // Contracts per route (1-indexed): pickupAt, pickupLane, gateAt, gateLane, fragile
  const contracts = {
    1: { pickupAt: 6, pickupLane: 1, gateAt: 13, gateLane: 2, fragile: false },
    2: { pickupAt: 7, pickupLane: 0, gateAt: 16, gateLane: 1, fragile: false },
    3: { pickupAt: 8, pickupLane: 2, gateAt: 19, gateLane: 0, fragile: false },
    4: { pickupAt: 9, pickupLane: 1, gateAt: 22, gateLane: 2, fragile: false },
    5: { pickupAt: 10, pickupLane: 0, gateAt: 26, gateLane: 2, fragile: true },
    6: { pickupAt: 11, pickupLane: 2, gateAt: 30, gateLane: 0, fragile: true },
    7: { pickupAt: 12, pickupLane: 1, gateAt: 34, gateLane: 2, fragile: true },
    8: { pickupAt: 13, pickupLane: 0, gateAt: 38, gateLane: 1, fragile: true },
    9: { pickupAt: 14, pickupLane: 2, gateAt: 42, gateLane: 0, fragile: true },
    10: { pickupAt: 15, pickupLane: 1, gateAt: 46, gateLane: 2, fragile: true }
  };
  // P = ordinary parcel, X = storm, B = tailwind boost+shield, W = crosswind shifting storm
  const patterns = [
    ['P-X', 'XP-', '-BP', 'X-P', 'PX-', '-PX'],
    ['-PX', 'PX-', 'XP-', '-BP', 'P-X', 'X-P'],
    ['X-P', 'PX-', '-PX', 'B-X', 'P-X', '-XP'],
    ['PX-', '-WX', 'X-P', 'BP-', '-XP', 'P-X'],
    ['PXX', 'XP-', '-BW', 'XXP', '-PX', 'X-P'],
    ['XXP', '-BX', 'PWX', 'XP-', 'X-P', 'PX-'],
    ['XPX', 'P-W', 'XXP', '-BX', 'PXX', 'W-P'],
    ['PXX', 'X-B', 'WPX', '-XP', 'XXP', 'PX-'],
    ['XXP', 'WPX', 'PX-', 'BXX', '-PX', 'XPX'],
    ['XPX', 'WXP', 'PXX', 'BPX', 'PXX', 'XXW']
  ];

  const level = document.getElementById('level');
  const distanceDisplay = document.getElementById('distance');
  const parcelDisplay = document.getElementById('parcels');
  const mission = document.getElementById('mission');
  const course = document.getElementById('lane');
  const routeStrip = document.getElementById('route-strip');
  const message = document.getElementById('message');
  const overlay = document.getElementById('overlay');
  const dialogTitle = document.getElementById('dialog-title');
  const dialogCopy = document.getElementById('dialog-copy');
  const dialogButton = document.getElementById('dialog-button');
  const leftButton = document.getElementById('left');
  const rightButton = document.getElementById('right');
  const restartButton = document.getElementById('restart');
  const laneButtons = [...course.querySelectorAll('button')];
  const pilot = createIcon('pilot', 'runner');

  let route = 1;
  let unlockedRoute = 1;
  let campaignCompleted = false;
  let starMap = {};
  let distance = 0;
  let parcels = 0;
  let bonusPoints = 0;
  let streak = 0;
  let peakStreak = 0;
  let shieldTime = 0;
  let contractState = 'none'; // 'waiting' | 'carrying' | 'delivered' | 'missed'
  let lane = 1;
  let objects = [];
  let active = false;
  let initialized = false;
  let frame = null;
  let lastTime = null;

  function createIcon(symbol, className) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', `#${symbol}`);
    svg.setAttribute('class', className);
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  }

  function updateHud() {
    const km = Math.floor(distance);
    const target = routes[route - 1];
    const c = contracts[route];
    level.textContent = route;
    distanceDisplay.textContent = `${km}/${target}`;
    parcelDisplay.textContent = parcels;
    if (shieldTime > 0) {
      mission.textContent = `Turbo shield! (${(shieldTime / 1000).toFixed(1)}s)`;
    } else if (c) {
      if (contractState === 'waiting') {
        mission.textContent = `Contract: Pickup ${laneNames[c.pickupLane]} @ ${c.pickupAt}km`;
      } else if (contractState === 'carrying') {
        const tag = c.fragile ? 'Fragile → ' : 'Deliver → ';
        mission.textContent = `${tag}Gate ${laneNames[c.gateLane]} @ ${c.gateAt}km`;
      } else if (contractState === 'delivered') {
        mission.textContent = `Delivered ✓ · Fly to ${target} km`;
      } else if (contractState === 'missed') {
        mission.textContent = 'Contract missed! Retry route';
      } else {
        mission.textContent = `Fly ${target} km`;
      }
    } else {
      mission.textContent = `Fly ${target} km`;
    }
    pilot.classList.toggle('shielded', shieldTime > 0);
    kit.progress(distance / target);
    const fill = routeStrip?.querySelector('.route-fill');
    if (fill) fill.style.width = `${Math.min(100, (distance / target) * 100).toFixed(1)}%`;
  }

  function setControls() {
    const gameLocked = !active || kit.isPaused();
    for (const control of [...laneButtons, leftButton, rightButton, restartButton]) {
      control.disabled = gameLocked;
    }
    dialogButton.disabled = !initialized || kit.isPaused();
  }

  function setLane(nextLane) {
    lane = Math.max(0, Math.min(laneButtons.length - 1, nextLane));
    for (const [index, button] of laneButtons.entries()) {
      button.setAttribute('aria-pressed', String(index === lane));
    }
    laneButtons[lane].append(pilot);
  }

  function steer(nextLane) {
    if (active && !kit.isPaused()) {
      const prev = lane;
      setLane(nextLane);
      if (lane !== prev) {
        const cls = lane < prev ? 'bank-left' : 'bank-right';
        pilot.classList.remove('bank-left', 'bank-right');
        pilot.classList.add(cls);
        setTimeout(() => pilot.classList.remove(cls), 170);
      }
      kit.tone(310 + lane * 45, 0.04, 'sine', 0.03);
    }
  }

  function clearObjects() {
    for (const object of objects) object.icon.remove();
    objects = [];
  }

  function addObj(arrival, idx, kind) {
    const storm = kind === 'X' || kind === 'W';
    const wind = kind === 'W';
    const boost = kind === 'B';
    const contractPickup = kind === 'C';
    const gate = kind === 'G';
    const sym = storm ? 'storm' : boost ? 'boost' : contractPickup ? 'contract' : gate ? 'gate' : 'package';
    const cls = storm ? (wind ? 'obstacle wind' : 'obstacle') : boost ? 'boost' : 'parcel';
    const icon = createIcon(sym, cls);
    icon.setAttribute('hidden', '');
    icon.setAttribute('data-arrival', arrival);
    laneButtons[idx].append(icon);
    objects.push({ arrival, lane: idx, storm, wind, boost, contractPickup, gate, shifted: false, icon });
  }

  function createCourse() {
    const pattern = patterns[route - 1];
    const offset = route % pattern.length;
    const c = contracts[route];
    for (let arrival = 3; arrival < routes[route - 1]; arrival++) {
      if (c && arrival === c.pickupAt) {
        addObj(arrival, c.pickupLane, 'C');
        continue;
      }
      if (c && arrival === c.gateAt) {
        addObj(arrival, c.gateLane, 'G');
        continue;
      }
      if (c && route >= 7 && arrival === c.gateAt - 2) {
        addObj(arrival, (c.gateLane + 1) % 3, 'B');
        continue;
      }
      // Keep approach 1km before contract gate storm-free
      const stormFree = c && arrival === c.gateAt - 1;
      const row = pattern[(arrival - 3 + offset) % pattern.length];
      for (const [index, marker] of [...row].entries()) {
        if (marker === '-') continue;
        if (stormFree && (marker === 'X' || marker === 'W')) continue;
        addObj(arrival, index, marker);
      }
    }
  }

  function updateCourse() {
    for (const object of objects) {
      const gap = object.arrival - distance;
      if (object.wind && !object.shifted && gap <= 1.55 && gap > 0) {
        object.shifted = true;
        const nextLane = object.lane === 0 ? 1 : object.lane === 2 ? 1 : (Math.floor(object.arrival) % 2 === 0 ? 0 : 2);
        object.lane = nextLane;
        laneButtons[nextLane].append(object.icon);
      }
      const visible = gap <= 2.75 && gap > 0;
      object.icon.toggleAttribute('hidden', !visible);
      if (visible) object.icon.style.top = `${82 - 30 * gap}%`;
    }
  }

  function stopFrames() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    lastTime = null;
  }

  function runFrames() {
    if (active && !kit.isPaused() && frame === null) frame = requestAnimationFrame(advance);
  }

  function showDialog(title, description, action, handler) {
    dialogTitle.textContent = title;
    dialogCopy.textContent = description;
    dialogButton.textContent = action;
    dialogButton.onclick = () => {
      if (!initialized || kit.isPaused()) return;
      handler();
    };
    overlay.classList.remove('hidden');
  }

  function finish(won, reason) {
    active = false;
    stopFrames();
    setControls();
    updateHud();
    if (!won) {
      kit.fanfare(false);
      kit.shake();
      kit.vibrate([22, 30, 22]);
      message.textContent = reason || 'Storm hit!';
      showDialog(
        'Route interrupted',
        reason || 'A storm cloud hit your plane. Grab golden rings for a turbo shield!',
        'Retry route',
        start
      );
    } else {
      const final = route === routes.length;
      unlockedRoute = Math.max(unlockedRoute, final ? route : route + 1);
      campaignCompleted ||= final;
      const starCount = parcels >= 8 ? 3 : parcels >= 4 ? 2 : 1;
      const stars = '★'.repeat(starCount) + '☆'.repeat(3 - starCount);
      starMap[String(route)] = Math.max(starMap[String(route)] || 0, starCount);
      void kit.save(gameKey, { best: unlockedRoute, completed: campaignCompleted, stars: starMap });
      kit.burst();
      kit.fanfare(true);
      message.textContent = 'Checkpoint & contract complete!';
      const description = `Delivered contract + ${parcels} ordinary ${parcels === 1 ? 'parcel' : 'parcels'} (peak streak ${peakStreak}).`;
      showDialog(
        final ? 'All 10 routes complete' : `Route complete ${stars}`,
        description,
        final ? 'Replay from route 1' : 'Next route',
        () => {
          route = final ? 1 : route + 1;
          start();
        }
      );
    }
    dialogButton.focus();
  }

  function advance(time) {
    frame = null;
    if (!active || kit.isPaused()) return;
    const elapsed = lastTime === null ? 0 : Math.min(time - lastTime, 50);
    lastTime = time;
    const prevShield = shieldTime > 0;
    if (shieldTime > 0) shieldTime = Math.max(0, shieldTime - elapsed);
    const speedFactor = shieldTime > 0 ? 1.38 : 1;
    const target = routes[route - 1];
    const nextDistance = Math.min(target, distance + (elapsed * speedFactor) / (680 - (route - 1) * 24));

    const crossings = objects.filter(object => object.arrival <= nextDistance);
    if (crossings.length) {
      const arrivals = [...new Set(crossings.map(o => o.arrival))].sort((a, b) => a - b);
      for (const arr of arrivals) {
        const rowItems = crossings.filter(o => o.arrival === arr);
        // 1. Resolve hazards first
        for (const obj of rowItems) {
          if (!obj.storm || obj.lane !== lane) continue;
          if (shieldTime > 0) {
            shieldTime = 0;
            const c = contracts[route];
            if (c?.fragile && contractState === 'carrying') {
              contractState = 'missed';
              kit.pop(pilot, '💥 Fragile broke!', '#dc2626');
              finish(false, 'Your shield saved the plane, but the storm impact broke your fragile cargo!');
              return;
            }
            kit.tone(440, 0.12, 'triangle', 0.08);
            kit.vibrate(14);
            kit.pop(pilot, '🛡 SAVED!', '#b45309');
            message.textContent = 'Tailwind shield absorbed the storm!';
          } else {
            distance = obj.arrival;
            for (const o of crossings) o.icon.remove();
            finish(false);
            return;
          }
        }
        // 2. Resolve contracts & boosts
        for (const obj of rowItems) {
          if (obj.contractPickup) {
            if (obj.lane === lane) {
              contractState = 'carrying';
              kit.tone(620, 0.12, 'triangle', 0.08);
              kit.vibrate(14);
              kit.pop(pilot, '📦 Contract Aboard!', '#059669');
              message.textContent = `Contract aboard! Deliver to ${laneNames[contracts[route].gateLane]} gate.`;
            } else {
              contractState = 'missed';
              distance = obj.arrival;
              for (const o of crossings) o.icon.remove();
              finish(false, 'You flew past the contract pickup lane!');
              return;
            }
          } else if (obj.gate) {
            if (obj.lane === lane && contractState === 'carrying') {
              contractState = 'delivered';
              bonusPoints += 5;
              kit.tone(760, 0.14, 'triangle', 0.08);
              kit.vibrate(14);
              kit.pop(pilot, '✓ DELIVERED!', '#059669');
              message.textContent = 'Contract delivered! Finish the route!';
            } else {
              contractState = 'missed';
              distance = obj.arrival;
              for (const o of crossings) o.icon.remove();
              finish(false, 'You missed the delivery gate!');
              return;
            }
          } else if (obj.boost && obj.lane === lane) {
            shieldTime = 2800;
            bonusPoints += 2;
            kit.tone(740, 0.12, 'triangle', 0.07);
            kit.vibrate(14);
            kit.pop(pilot, '⚡ TURBO SHIELD!', '#b45309');
            message.textContent = 'Turbo shield active!';
          }
        }
        // 3. Resolve ordinary parcels per arrival row (boost-only/empty rows are neutral)
        const ordinary = rowItems.filter(o => !o.storm && !o.boost && !o.contractPickup && !o.gate);
        if (ordinary.length) {
          const picked = ordinary.some(o => o.lane === lane);
          if (picked) {
            parcels++;
            streak++;
            if (streak > peakStreak) peakStreak = streak;
            if (streak >= 3) bonusPoints++;
            kit.tone(520 + Math.min(streak, 6) * 40, 0.08, 'sine', 0.06);
            kit.vibrate(8);
            kit.pop(pilot, streak >= 3 ? `🔥 Streak x${streak}` : '+1 📦', '#1d4ed8');
            message.textContent = streak >= 3 ? `Parcel streak x${streak}!` : 'Parcel collected!';
          } else {
            streak = 0;
          }
        }
      }
      for (const object of crossings) object.icon.remove();
      objects = objects.filter(object => object.arrival > nextDistance);
    }

    const hudChanged = crossings.length > 0 || prevShield !== (shieldTime > 0) || shieldTime > 0 || Math.floor(distance) !== Math.floor(nextDistance);
    distance = nextDistance;
    if (hudChanged) updateHud();
    updateCourse();
    if (distance >= target) {
      const c = contracts[route];
      if (c && contractState !== 'delivered') finish(false, 'Reached checkpoint without completing the contract delivery.');
      else finish(true);
    } else {
      runFrames();
    }
  }

  function start() {
    if (!initialized || kit.isPaused()) return;
    stopFrames();
    clearObjects();
    distance = 0;
    parcels = 0;
    bonusPoints = 0;
    streak = 0;
    peakStreak = 0;
    shieldTime = 0;
    contractState = contracts[route] ? 'waiting' : 'none';
    active = true;
    overlay.classList.add('hidden');
    const c = contracts[route];
    message.textContent = c
      ? `Pick up contract in ${laneNames[c.pickupLane]} @ ${c.pickupAt}km${c.fragile ? ' (Fragile!)' : ''}.`
      : 'Collect parcels and dodge storms.';
    const skies = [
      'linear-gradient(#b8e0ff, #f1fbff)',
      'linear-gradient(#ffe0b5, #fff3e0)',
      'linear-gradient(#8ca6db, #d7e1ec)'
    ];
    const skyIdx = route >= 8 ? 2 : route >= 5 ? 1 : 0;
    document.querySelector('.courier')?.style.setProperty('--sky', skies[skyIdx]);
    if (routeStrip) {
      const target = routes[route - 1];
      const fill = kit.el('div', 'route-fill');
      const nodes = [fill];
      if (c) {
        const p = kit.el('span', 'route-pin', '📦');
        p.style.left = `${(c.pickupAt / target) * 100}%`;
        const g = kit.el('span', 'route-pin', '🏁');
        g.style.left = `${(c.gateAt / target) * 100}%`;
        nodes.push(p, g);
      }
      routeStrip.replaceChildren(...nodes);
    }
    setLane(1);
    createCourse();
    updateHud();
    updateCourse();
    setControls();
    runFrames();
  }

  let swipeX = null;
  let didSwipe = false;
  for (const [index, button] of laneButtons.entries()) {
    button.addEventListener('click', () => {
      if (didSwipe) { didSwipe = false; return; }
      steer(index);
    });
  }
  leftButton.addEventListener('click', () => steer(lane - 1));
  rightButton.addEventListener('click', () => steer(lane + 1));
  restartButton.addEventListener('click', start);

  course.addEventListener('pointerdown', (e) => { if (active && !kit.isPaused()) { swipeX = e.clientX; didSwipe = false; } });
  course.addEventListener('pointermove', (e) => {
    if (swipeX === null || !active || kit.isPaused()) return;
    const dx = e.clientX - swipeX;
    if (Math.abs(dx) < 24) return;
    swipeX = null;
    didSwipe = true;
    steer(lane + (dx > 0 ? 1 : -1));
  });
  window.addEventListener('pointerup', () => { swipeX = null; });
  window.addEventListener('pointercancel', () => { swipeX = null; didSwipe = false; });

  document.addEventListener('keydown', event => {
    if (!active || kit.isPaused()) return;
    const key = event.key.toLowerCase();
    if (key === 'arrowleft' || key === 'a') {
      if (key === 'arrowleft') event.preventDefault();
      steer(lane - 1);
    } else if (key === 'arrowright' || key === 'd') {
      if (key === 'arrowright') event.preventDefault();
      steer(lane + 1);
    }
  });

  kit.setLifecycle(
    () => { stopFrames(); setControls(); },
    () => { setControls(); runFrames(); }
  );

  async function initialize() {
    const save = await kit.load(gameKey);
    const best = Number(save?.best);
    if (Number.isInteger(best)) unlockedRoute = Math.max(1, Math.min(routes.length, best));
    campaignCompleted = save?.completed === true;
    starMap = save?.stars || {};
    route = unlockedRoute;
    setLane(1);
    updateHud();
    kit.stagePicker(routes.length, () => route, () => unlockedRoute, () => starMap, (n) => { route = n; start(); });
    if (campaignCompleted) {
      showDialog('All 10 routes complete', 'Your campaign is saved. Fly the routes again to complete contracts and collect parcels.', 'Replay from route 1', () => {
        route = 1;
        start();
      });
    } else {
      showDialog(
        'Ready, pilot?',
        'Pick up the green contract parcel, deliver it through the marked gate, and dodge storm clouds.',
        route === 1 ? 'Start flying' : 'Continue flying',
        start
      );
    }
    initialized = true;
    setControls();
    kit.ready();
  }

  void initialize();
})();
