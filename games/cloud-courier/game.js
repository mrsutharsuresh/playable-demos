(() => {
  'use strict';

  const kit = window.PlayableKit;
  const gameKey = 'cloud-courier';
  const routes = [16, 20, 24, 28, 32, 36, 40, 44, 48, 52];
  // P = parcel, X = storm, B = tailwind boost+shield, W = crosswind shifting storm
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
  let distance = 0;
  let parcels = 0;
  let streak = 0;
  let shieldTime = 0; // ms remaining for tailwind boost + shield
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
    level.textContent = route;
    distanceDisplay.textContent = `${km}/${target}`;
    parcelDisplay.textContent = parcels;
    mission.textContent = shieldTime > 0
      ? `Turbo shield! (${(shieldTime / 1000).toFixed(1)}s)`
      : `Fly ${target} km`;
    pilot.classList.toggle('shielded', shieldTime > 0);
    kit.progress(distance / target);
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

  function createCourse() {
    const pattern = patterns[route - 1];
    const offset = route % pattern.length;
    for (let arrival = 3; arrival < routes[route - 1]; arrival++) {
      const row = pattern[(arrival - 3 + offset) % pattern.length];
      for (const [index, marker] of [...row].entries()) {
        if (marker === '-') continue;
        const storm = marker === 'X' || marker === 'W';
        const wind = marker === 'W';
        const boost = marker === 'B';
        const sym = storm ? 'storm' : boost ? 'boost' : 'package';
        const cls = storm ? (wind ? 'obstacle wind' : 'obstacle') : boost ? 'boost' : 'parcel';
        const icon = createIcon(sym, cls);
        icon.setAttribute('hidden', '');
        icon.setAttribute('data-arrival', arrival);
        laneButtons[index].append(icon);
        objects.push({ arrival, lane: index, storm, wind, boost, shifted: false, icon });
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

  function finish(won) {
    active = false;
    stopFrames();
    setControls();
    updateHud();
    if (!won) {
      kit.fanfare(false);
      kit.shake();
      kit.vibrate([22, 30, 22]);
      message.textContent = 'Storm hit!';
      showDialog('Route interrupted', 'A storm cloud hit your plane. Grab golden rings for a turbo shield!', 'Retry route', start);
    } else {
      const final = route === routes.length;
      unlockedRoute = Math.max(unlockedRoute, final ? route : route + 1);
      campaignCompleted ||= final;
      void kit.save(gameKey, { best: unlockedRoute, completed: campaignCompleted });
      kit.burst();
      kit.fanfare(true);
      message.textContent = 'Checkpoint reached!';
      const stars = parcels >= 8 ? '★★★' : parcels >= 4 ? '★★☆' : '★☆☆';
      const description = `Collected ${parcels} ${parcels === 1 ? 'parcel' : 'parcels'} on this route.`;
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
    for (const object of crossings) {
      object.icon.remove();
      if (object.lane !== lane) continue;
      if (object.storm) {
        if (shieldTime > 0) {
          shieldTime = 0;
          kit.tone(440, 0.12, 'triangle', 0.08);
          kit.vibrate(14);
          kit.pop(pilot, '🛡 SAVED!', '#b45309');
          message.textContent = 'Tailwind shield absorbed the storm!';
          continue;
        }
        distance = object.arrival;
        finish(false);
        return;
      }
      if (object.boost) {
        shieldTime = 2800;
        parcels += 2;
        kit.tone(740, 0.12, 'triangle', 0.07);
        kit.vibrate(14);
        kit.pop(pilot, '⚡ TURBO +2!', '#b45309');
        message.textContent = 'Turbo shield active! (+2 parcels)';
      } else {
        streak++;
        const bonus = streak >= 3 ? 2 : 1;
        parcels += bonus;
        kit.tone(520 + Math.min(streak, 6) * 40, 0.08, 'sine', 0.06);
        kit.vibrate(8);
        kit.pop(pilot, bonus > 1 ? `🔥 x${streak} (+2)` : '+1 📦', '#1d4ed8');
        message.textContent = bonus > 1 ? `Parcel streak x${streak}! (+2)` : 'Parcel collected!';
      }
    }
    if (crossings.length) objects = objects.filter(object => object.arrival > nextDistance);
    const hudChanged = crossings.length > 0 || prevShield !== (shieldTime > 0) || shieldTime > 0 || Math.floor(distance) !== Math.floor(nextDistance);
    distance = nextDistance;
    if (hudChanged) updateHud();
    updateCourse();
    if (distance >= target) finish(true);
    else runFrames();
  }

  function start() {
    if (!initialized || kit.isPaused()) return;
    stopFrames();
    clearObjects();
    distance = 0;
    parcels = 0;
    streak = 0;
    shieldTime = 0;
    active = true;
    overlay.classList.add('hidden');
    message.textContent = route >= 4
      ? 'Watch for drifting crosswind storms & grab boost rings!'
      : 'Collect parcels, grab boost rings, and dodge storms.';
    const skies = [
      'linear-gradient(#b8e0ff, #f1fbff)',
      'linear-gradient(#ffe0b5, #fff3e0)',
      'linear-gradient(#8ca6db, #d7e1ec)'
    ];
    const skyIdx = route >= 8 ? 2 : route >= 5 ? 1 : 0;
    document.querySelector('.courier')?.style.setProperty('--sky', skies[skyIdx]);
    setLane(1);
    createCourse();
    updateHud();
    updateCourse();
    setControls();
    runFrames();
  }

  for (const [index, button] of laneButtons.entries()) button.addEventListener('click', () => steer(index));
  leftButton.addEventListener('click', () => steer(lane - 1));
  rightButton.addEventListener('click', () => steer(lane + 1));
  restartButton.addEventListener('click', start);

  // Horizontal swipe steering on flight lanes
  let swipeX = null;
  course.addEventListener('pointerdown', (e) => { if (active && !kit.isPaused()) swipeX = e.clientX; });
  course.addEventListener('pointermove', (e) => {
    if (swipeX === null || !active || kit.isPaused()) return;
    const dx = e.clientX - swipeX;
    if (Math.abs(dx) < 24) return;
    swipeX = null;
    steer(lane + (dx > 0 ? 1 : -1));
  });
  window.addEventListener('pointerup', () => { swipeX = null; });
  window.addEventListener('pointercancel', () => { swipeX = null; });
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
    route = unlockedRoute;
    setLane(1);
    updateHud();
    if (campaignCompleted) {
      showDialog('All 10 routes complete', 'Your campaign is saved. Fly the routes again to collect more parcels.', 'Replay from route 1', () => {
        route = 1;
        start();
      });
    } else {
      showDialog(
        'Ready, pilot?',
        'Dodge storm clouds (some drift in crosswinds!), collect parcels, and grab golden rings for a turbo shield.',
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
