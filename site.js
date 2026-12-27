/* Practice Floor: springs, the dragged controls, the gallery and everything that follows the scroll. */

const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const find = (selector) => document.querySelector(selector);

const findAll = (selector, parent = document) => [...parent.querySelectorAll(selector)];

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const motionOff = () => calm || root.classList.contains('still');

/* A spring described by damping (1 means no overshoot) and response in seconds.
   A new target keeps the current position and speed, so it can change at any time. */

const MAX_FRAME = 1 / 30;
const SUBSTEP = 1 / 240;

class Spring {
  value = 0;
  speed = 0;
  target = 0;
  #frame = 0;
  #last = 0;

  constructor(apply, { rest = 0.001 } = {}) {
    this.apply = apply;
    this.rest = rest;
  }

  get moving() {
    return this.#frame !== 0;
  }

  jump(value) {
    this.stop();
    this.value = value;
    this.target = value;
    this.apply(value);
  }

  stop() {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.speed = 0;
  }

  to(target, { speed = this.speed, damping = 1, response = 0.35 } = {}) {
    if (calm) {
      this.jump(target);

      return;
    }

    this.target = target;
    this.speed = speed;
    this.stiffness = ((2 * Math.PI) / response) ** 2;
    this.friction = (4 * Math.PI * damping) / response;

    if (!this.moving) {
      this.#last = performance.now();
      this.#frame = requestAnimationFrame((now) => this.#step(now));
    }
  }

  #step(now) {
    let left = clamp((now - this.#last) / 1000, 0, MAX_FRAME);

    this.#last = now;

    while (left > 0) {
      const time = Math.min(SUBSTEP, left);

      this.speed += (this.stiffness * (this.target - this.value) - this.friction * this.speed) * time;
      this.value += this.speed * time;
      left -= time;
    }

    if (Math.abs(this.target - this.value) < this.rest && Math.abs(this.speed) < this.rest * 10) {
      this.jump(this.target);

      return;
    }

    this.apply(this.value);
    this.#frame = requestAnimationFrame((later) => this.#step(later));
  }
}

/* Drags: a small threshold, then 1:1 tracking, then the speed at release. */

const THRESHOLD = 8;
const SPEED_WINDOW = 100;

// Where a flick would come to rest, in the same way that scrolling slows down.
const project = (speed, rate = 0.99) => ((speed / 1000) * rate) / (1 - rate);

const rubberBand = (over, size) => (over * size * 0.55) / (size + 0.55 * Math.abs(over));

function onDrag(element, { accepts = () => true, start, move, end }) {
  let drag;

  element.addEventListener('pointerdown', (event) => {
    if (event.button === 0 && accepts(event)) {
      drag = { from: event.clientX, id: event.pointerId, track: [{ time: event.timeStamp, x: event.clientX }] };
    }
  });

  element.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) {
      return;
    }

    if (!drag.active) {
      if (Math.abs(event.clientX - drag.from) < THRESHOLD) {
        return;
      }

      drag.active = true;
      drag.from = event.clientX;
      element.setPointerCapture(event.pointerId);
      start();
    }

    drag.track.push({ time: event.timeStamp, x: event.clientX });
    drag.track = drag.track.filter(({ time }) => event.timeStamp - time < SPEED_WINDOW);
    move(event.clientX - drag.from);
  });

  const finish = (event) => {
    if (event.pointerId !== drag?.id) {
      return;
    }

    const { active, from, track } = drag;
    const [first] = track;
    const time = event.timeStamp - (first?.time ?? event.timeStamp);

    drag = undefined;

    if (active) {
      // The click that follows a drag is not a choice.
      element.addEventListener('click', stopClick, { capture: true, once: true });
      setTimeout(() => element.removeEventListener('click', stopClick, { capture: true }), 0);
      end(event.clientX - from, time > 0 ? ((event.clientX - first.x) / time) * 1000 : 0);
    }
  };

  element.addEventListener('pointerup', finish);
  element.addEventListener('pointercancel', finish);
}

function stopClick(event) {
  event.preventDefault();
  event.stopPropagation();
}

/* Segmented control */

function segments(control, mark, pick) {
  const buttons = findAll('button', control);
  const thumb = control.querySelector('.thumb');
  const last = buttons.length - 1;
  const width = () => thumb.offsetWidth;
  let current = -1;
  let grabbedAt = 0;

  const spring = new Spring((place) => {
    thumb.style.transform = `translateX(${place * 100}%)`;
  });

  function select(index) {
    if (index === current) {
      return;
    }

    current = index;

    for (const [place, button] of buttons.entries()) {
      button.setAttribute(mark, place === index);
    }

    pick(index);
  }

  function choose(index) {
    if (current === -1) {
      control.classList.add('ready');
      spring.jump(index);
    } else {
      spring.to(index);
    }

    select(index);
  }

  const place = (distance) => {
    const wanted = grabbedAt + distance / width();
    const inside = clamp(wanted, 0, last);

    return inside + rubberBand(wanted - inside, 1);
  };

  onDrag(control, {
    // Only the thumb can be dragged. A press anywhere else is a tap.
    accepts: ({ clientX }) => {
      const box = thumb.getBoundingClientRect();

      return clientX >= box.left && clientX <= box.right;
    },
    end: (distance, speed) => {
      const units = speed / width();
      const index = clamp(Math.round(place(distance) + project(units)), 0, last);

      control.classList.remove('pressed');
      spring.to(index, { damping: 0.8, response: 0.3, speed: units });
      select(index);
    },
    move: (distance) => {
      const now = place(distance);

      spring.jump(now);
      select(clamp(Math.round(now), 0, last));
    },
    start: () => {
      grabbedAt = spring.value;
      spring.stop();
      control.classList.add('pressed');
    },
  });

  for (const [index, button] of buttons.entries()) {
    button.addEventListener('click', () => choose(index));
  }

  return choose;
}

/* Hands on examples: a choice picks one entry from every data-n and data-t list. */

const COUNT_TIME = 500;
const EASE = 'cubic-bezier(.22, 1, .36, 1)';
const shown = new WeakMap();
const latest = new WeakMap();

const orderOf = (element) => Number(element.style.getPropertyValue('--n')) || 0;

function showNumber(element, value) {
  shown.set(element, value);
  element.textContent = String(Math.round(value)).replace('-', '−');
}

function countTo(element, goal, delay) {
  const from = shown.get(element) ?? (Number(element.textContent) || 0);
  const start = performance.now() + delay;
  const run = {};

  latest.set(element, run);

  if (motionOff()) {
    showNumber(element, goal);

    return;
  }

  function step(now) {
    // A newer choice has taken over this number.
    if (latest.get(element) !== run) {
      return;
    }

    const progress = clamp((now - start) / COUNT_TIME, 0, 1);

    showNumber(element, from + (goal - from) * (1 - (1 - progress) ** 3));

    if (progress < 1) {
      requestAnimationFrame(step);
    }
  }

  requestAnimationFrame(step);
}

function showText(element, text, order) {
  const isStamp = element.classList.contains('mark');

  const frames = isStamp
    ? [{ opacity: 0, transform: 'scale(1.4)' }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 0 }, { opacity: 1 }];

  element.textContent = text;

  if (!motionOff()) {
    element.animate(frames, { delay: isStamp ? 350 : order * 70, duration: 350, easing: EASE, fill: 'backwards' });
  }
}

function showExample(example, choice) {
  example.dataset.on = choice;

  for (const element of findAll('[data-n]', example)) {
    const value = Number(element.dataset.n.split(',')[choice]);

    element.style.setProperty('--v', value);
    countTo(element.querySelector('.val') ?? element, value, orderOf(element) * 40);
  }

  for (const element of findAll('[data-t]', example)) {
    showText(element, element.dataset.t.split('|')[choice], orderOf(element));
  }
}

const firstLook = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        firstLook.unobserve(target);
        starters.get(target)();
      }
    }
  },
  { threshold: 0.35 },
);

const starters = new Map();

for (const example of findAll('.try')) {
  const choose = segments(example.querySelector('.seg'), 'aria-pressed', (choice) => showExample(example, choice));

  starters.set(example, () => {
    if (!example.dataset.on) {
      choose(0);
    }
  });
  firstLook.observe(example);
}

/* Learn, Skills, At work */

for (const study of findAll('.study')) {
  const tabs = findAll('[role=tab]', study);
  const panels = findAll('.panel', study);

  const choose = segments(study.querySelector('.seg'), 'aria-selected', (current) => {
    for (const [index, panel] of panels.entries()) {
      panel.classList.toggle('on', index === current);
      panel.style.setProperty('--from', Math.sign(index - current));
      tabs[index].tabIndex = index === current ? 0 : -1;
    }
  });

  choose(0);

  study.querySelector('.seg').addEventListener('keydown', ({ key }) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[key];

    if (step) {
      const next = clamp(tabs.indexOf(document.activeElement) + step, 0, tabs.length - 1);

      choose(next);
      tabs[next].focus();
    }
  });
}

/* Gallery: touch uses the browser's own scrolling. A mouse can drag and flick it too. */

const gallery = find('#gallery');
const tiles = findAll('.tile', gallery);
const earlier = find('#prev');
const later = find('#next');

const furthest = () => gallery.scrollWidth - gallery.clientWidth;

const restingPlaces = () => tiles.map((tile) => Math.min(furthest(), tile.offsetLeft - tiles[0].offsetLeft));

const nearest = (places, wanted) =>
  places.reduce((best, place) => (Math.abs(place - wanted) < Math.abs(best - wanted) ? place : best));

const slide = new Spring(
  (left) => {
    gallery.scrollLeft = left;

    if (!slide.moving && !dragging) {
      gallery.classList.remove('held');
    }
  },
  { rest: 0.5 },
);

let dragging = false;
let grabbedScroll = 0;

function slideTo(left, options) {
  if (!slide.moving) {
    slide.value = gallery.scrollLeft;
  }

  gallery.classList.add('held');
  slide.to(left, options);
}

function markEnds() {
  earlier.disabled = gallery.scrollLeft < 4;
  later.disabled = gallery.scrollLeft > furthest() - 4;
}

function turn(direction) {
  const from = slide.moving ? slide.target : gallery.scrollLeft;
  const places = restingPlaces();
  const next = direction > 0 ? places.find((place) => place > from + 4) : places.findLast((place) => place < from - 4);

  if (next !== undefined) {
    slideTo(next, { response: 0.45 });
  }
}

function letGo() {
  if (slide.moving) {
    slide.stop();
    gallery.classList.remove('held');
  }
}

onDrag(gallery, {
  accepts: ({ pointerType }) => pointerType === 'mouse',
  end: (distance, speed) => {
    const wanted = grabbedScroll - distance - project(speed, 0.996);

    dragging = false;
    slide.value = gallery.scrollLeft;
    slideTo(nearest(restingPlaces(), wanted), { response: 0.45, speed: -speed });
  },
  move: (distance) => {
    gallery.scrollLeft = grabbedScroll - distance;
  },
  start: () => {
    dragging = true;
    slide.stop();
    grabbedScroll = gallery.scrollLeft;
    gallery.classList.add('held');
  },
});

earlier.addEventListener('click', () => turn(-1));

later.addEventListener('click', () => turn(1));

gallery.addEventListener('dragstart', (event) => event.preventDefault());

gallery.addEventListener('wheel', letGo, { passive: true });

gallery.addEventListener('touchstart', letGo, { passive: true });

gallery.addEventListener('scroll', markEnds, { passive: true });

/* Menu on phones */

const bar = find('#bar');
const burger = find('#burger');

function setMenu(open) {
  bar.classList.toggle('open', open);
  burger.setAttribute('aria-expanded', open);
}

burger.addEventListener('click', () => setMenu(!bar.classList.contains('open')));

find('#links').addEventListener('click', () => setMenu(false));

// A tap outside only closes the menu. It doesn't also press what is underneath.
addEventListener(
  'click',
  (event) => {
    if (bar.classList.contains('open') && !bar.contains(event.target)) {
      stopClick(event);
      setMenu(false);
    }
  },
  { capture: true },
);

addEventListener('keydown', ({ key }) => {
  if (key === 'Escape' && bar.classList.contains('open')) {
    setMenu(false);
    burger.focus();
  }
});

/* Loops stop by hand, and when they are off the screen. */

find('#pause').addEventListener('click', ({ currentTarget }) => {
  const paused = root.classList.toggle('still');

  currentTarget.textContent = paused ? 'Play animations' : 'Pause animations';
});

const offScreen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    target.classList.toggle('off', !isIntersecting);
  }
});

for (const scene of findAll('.hero, .tile, .last')) {
  offScreen.observe(scene);
}

/* Cards that arrive once. What is already on the screen stays as it is. */

const reveal = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        reveal.unobserve(target);
        target.classList.remove('wait');
      }
    }
  },
  { rootMargin: '0px 0px -8% 0px' },
);

for (const card of findAll('.rise')) {
  if (card.getBoundingClientRect().top > innerHeight) {
    card.classList.add('wait');
    reveal.observe(card);
  }
}

/* Everything that follows the scroll: the menu mark, the truck and the big line. */

const RIG_WIDTH = 56;
const road = find('#road');
const rig = find('.rig');
const stops = findAll('.road a');
const games = findAll('.game');
const menuLinks = findAll('.links a');
const chapters = menuLinks.map((link) => find(link.hash));
const line = find('#line');
const words = findAll('span', line);

let gameTops = [];
let gamesEnd = 0;
let chapterTops = [];

const topOf = (element) => element.getBoundingClientRect().top + scrollY;

function measure() {
  gameTops = games.map(topOf);
  gamesEnd = topOf(games.at(-1)) + games.at(-1).offsetHeight;
  chapterTops = chapters.map(topOf);
}

function markCurrent(links, current) {
  for (const [index, link] of links.entries()) {
    if (index === current) {
      link.setAttribute('aria-current', 'true');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

function driveTruck(reading) {
  const current = gameTops.findLastIndex((top) => top <= reading);
  const from = gameTops[current] ?? gameTops[0] - innerHeight * 0.6;
  const to = gameTops[current + 1] ?? gamesEnd;
  const stopWidth = (road.clientWidth - 16) / games.length;
  const center = 8 + (current + (reading - from) / (to - from) + 0.5) * stopWidth;
  const left = clamp(center - RIG_WIDTH / 2, 16, road.clientWidth - RIG_WIDTH - 16);

  rig.style.transform = `translateX(${left}px)`;
  road.classList.toggle('on', reading > gameTops[0] && scrollY + innerHeight * 0.6 < gamesEnd);
  markCurrent(stops, current);
}

function lightWords() {
  const box = line.getBoundingClientRect();
  const progress = (innerHeight * 0.85 - box.top) / (innerHeight * 0.4 + box.height * 0.5);

  for (const [index, word] of words.entries()) {
    word.classList.toggle('dim', !calm && index / words.length >= progress);
  }
}

function followScroll() {
  const reading = scrollY + innerHeight * 0.4;

  markCurrent(menuLinks, chapterTops.findLastIndex((top) => top <= reading));
  driveTruck(reading);
  lightWords();
}

let waiting = false;

addEventListener(
  'scroll',
  () => {
    if (waiting) {
      return;
    }

    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      followScroll();
    });
  },
  { passive: true },
);

new ResizeObserver(() => {
  measure();
  followScroll();
  markEnds();
}).observe(document.body);
