(() => {
  'use strict';

  const kit = window.PlayableKit;
  const gameKey = 'cloud-courier';
  const routes = [16, 20, 24, 28, 32, 36, 40, 44, 48, 52];
  const patterns = [
    ['P-X', 'XP-', '-XP', 'X-P', 'PX-', '-PX'],
    ['-PX', 'PX-', 'XP-', '-XP', 'P-X', 'X-P'],
    ['X-P', 'PX-', '-PX', 'XP-', 'P-X', '-XP'],
    ['PX-', '-PX', 'X-P', 'XP-', '-XP', 'P-X'],
    ['PXX', 'XP-', '-XP', 'XXP', '-PX', 'X-P'],
    ['XXP', '-PX', 'PXX', 'XP-', 'X-P', 'PX-'],
    ['XPX', 'P-X', 'XXP', '-PX', 'PXX', 'X-P'],
    ['PXX', 'X-P', 'XPX', '-XP', 'XXP', 'PX-'],
    ['XXP', 'XPX', 'PX-', 'PXX', '-PX', 'XPX'],
    ['XPX', 'XXP', 'PXX', 'XPX', 'PXX', 'XXP']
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
    mission.textContent = `Fly ${target} km`;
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
    if (active && !kit.isPaused()) setLane(nextLane);
  }

  function clearObjects() {
    for (const object of objects) object.icon.remove();
    objects = [];
  }

  function createCourse() {
    const pattern = patterns[route - 1];
    for (let arrival = 3; arrival < routes[route - 1]; arrival++) {
      const row = pattern[(arrival - 3) % pattern.length];
      for (const [index, marker] of [...row].entries()) {
        if (marker === '-') continue;
        const storm = marker === 'X';
        const icon = createIcon(storm ? 'storm' : 'package', storm ? 'obstacle' : 'parcel');
        icon.setAttribute('hidden', '');
        icon.setAttribute('data-arrival', arrival);
        laneButtons[index].append(icon);
        objects.push({ arrival, lane: index, storm, icon });
      }
    }
  }

  function updateCourse() {
    for (const object of objects) {
      const gap = object.arrival - distance;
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
      message.textContent = 'Storm hit';
      showDialog('Route interrupted', 'A storm cloud hit your plane. Try the same route again.', 'Retry route', start);
    } else {
      const final = route === routes.length;
      unlockedRoute = Math.max(unlockedRoute, final ? route : route + 1);
      campaignCompleted ||= final;
      void kit.save(gameKey, { best: unlockedRoute, completed: campaignCompleted });
      message.textContent = 'Checkpoint reached';
      const description = `Collected ${parcels} ${parcels === 1 ? 'parcel' : 'parcels'} on this route.`;
      showDialog(
        final ? 'All 10 routes complete' : 'Route complete',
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
    const target = routes[route - 1];
    const nextDistance = Math.min(target, distance + elapsed / (680 - (route - 1) * 24));
    const crossings = objects.filter(object => object.arrival <= nextDistance);
    for (const object of crossings) {
      object.icon.remove();
      if (object.lane !== lane) continue;
      if (object.storm) {
        distance = object.arrival;
        finish(false);
        return;
      }
      parcels++;
    }
    if (crossings.length) objects = objects.filter(object => object.arrival > nextDistance);
    const hudChanged = crossings.length > 0 || Math.floor(distance) !== Math.floor(nextDistance);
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
    active = true;
    overlay.classList.add('hidden');
    message.textContent = 'Collect parcels and steer clear of storms.';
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
        'Dodge storm clouds and pick up parcels. Reach each checkpoint to unlock the next route.',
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
