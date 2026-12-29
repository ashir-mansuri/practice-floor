/* Practice Floor: the switches you can drag, the examples, the phone menu, the game views and the marks that follow the scroll. */

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const find = (selector) => document.querySelector(selector);

const findAll = (selector, parent = document) => [...parent.querySelectorAll(selector)];

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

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

const EASE = 'cubic-bezier(.22, 1, .36, 1)';

const orderOf = (element) => Number(element.style.getPropertyValue('--n')) || 0;

// A real minus sign, not a hyphen.
const written = (value) => String(value).replace('-', '−');

function showText(element, text, order) {
  const isStamp = element.classList.contains('mark');

  const frames = isStamp
    ? [{ opacity: 0, transform: 'scale(1.15)' }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 0 }, { opacity: 1 }];

  if (element.textContent === text) {
    return;
  }

  element.textContent = text;

  if (!calm) {
    element.animate(frames, { delay: isStamp ? 350 : order * 70, duration: 350, easing: EASE, fill: 'backwards' });
  }
}

function showExample(example, choice) {
  example.dataset.on = choice;

  for (const element of findAll('[data-n]', example)) {
    const value = Number(element.dataset.n.split(',')[choice]);

    element.style.setProperty('--v', value);
    (element.querySelector('.val') ?? element).textContent = written(value);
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

/* Menu on phones */

const bar = find('#bar');
const burger = find('#burger');

function setMenu(open) {
  bar.classList.toggle('open', open);
  burger.setAttribute('aria-expanded', open);
  burger.textContent = open ? 'Close' : 'Menu';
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

/* Views. The style sheet swaps the front page for the game in the address.
   This part names the page after the game and finds the old place on the front page again. */

const title = document.title;
const root = document.documentElement;
const openGame = () => findAll('.game').find(({ id }) => `#${id}` === location.hash);

let shown = openGame();
let homePlace = 0;
let followed = false;

// Swapping views should be instant, not a long glide past everything in between.
function jump(top) {
  root.style.scrollBehavior = 'auto';
  scrollTo(0, top);
  requestAnimationFrame(() => {
    root.style.scrollBehavior = '';
  });
}

function nameView() {
  const heading = shown?.querySelector('h2');

  document.title = heading ? `${heading.textContent} | ${title}` : title;

  return heading;
}

addEventListener(
  'click',
  ({ target }) => {
    const link = target.closest?.('a[href^="#"]');

    if (link) {
      followed = true;

      if (!shown) {
        homePlace = scrollY;
      }

      if (find(link.hash)?.matches('.game') || shown) {
        root.style.scrollBehavior = 'auto';
        setTimeout(() => {
          root.style.scrollBehavior = '';
        }, 100);
      }
    }
  },
  { capture: true },
);

addEventListener('hashchange', () => {
  const before = shown;

  shown = openGame();

  const heading = nameView();

  if (shown) {
    if (followed) {
      jump(0);
    }

    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  } else if (before) {
    // Back returns to the place you left. A menu link goes where it says.
    if (followed) {
      find(location.hash || '#main').scrollIntoView({ behavior: 'instant' });
    } else {
      jump(homePlace);
    }
  }

  followed = false;
});

nameView();

if (shown) {
  jump(0);
}

/* The menu marks the part you are reading, and the big line darkens word by word. */

const menuLinks = findAll('.links a');
const chapters = menuLinks.map((link) => find(link.hash));
const line = find('#line');
const words = findAll('span', line);

let chapterTops = [];

function measure() {
  chapterTops = chapters.map((chapter) => chapter.getBoundingClientRect().top + scrollY);
}

function followScroll() {
  const reading = scrollY + innerHeight * 0.4;
  // Inside a game the menu marks Games, the first link.
  const current = openGame() ? 0 : chapterTops.findLastIndex((top) => top <= reading);
  const box = line.getBoundingClientRect();
  const progress = (innerHeight * 0.85 - box.top) / (innerHeight * 0.4 + box.height * 0.5);

  for (const [index, link] of menuLinks.entries()) {
    if (index === current) {
      link.setAttribute('aria-current', 'true');
    } else {
      link.removeAttribute('aria-current');
    }
  }

  for (const [index, word] of words.entries()) {
    word.classList.toggle('dim', !calm && index / words.length >= progress);
  }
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
}).observe(document.body);
