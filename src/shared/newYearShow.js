import { t } from "/src/i18n/i18n.js";

const DURATION = 15.5;
const FADE_OUT_MS = 900;
const YEAR_AT = 5.2;
const YEAR_ENDS = 10.2;
const TRAIL_STEP = 1 / 30;
const TRAIL_LENGTH = 13;
const LONG_TRAIL = 24;
const RAYS = 16;
const FULL_TRAIL = [[0, 0.45, 0.3], [0.5, 1, 0.7]];
const SIMPLE_TRAIL = [[0.3, 0.8, 0.7]];
const SLOW_FRAME = 1 / 42;
const LIGHT_SCALE = 0.05;
const MAX_PARTICLES = 2200;
const SPRITE_SIZE = 32;

const GOLD = [255, 205, 120];
const AMBER = [255, 176, 84];
const CHAMPAGNE = [255, 236, 200];
const WHITE = [255, 255, 255];
const BLUE = [140, 185, 255];
const ROSE = [255, 140, 170];
const LILAC = [190, 165, 255];
const TINTS = [GOLD, CHAMPAGNE, BLUE, ROSE, LILAC];

const SHELLS = [
  [0.2, 0.5, 0.3, "peony", GOLD], [0.9, 0.24, 0.42, "ring", BLUE], [1.3, 0.76, 0.26, "peony", ROSE],
  [2, 0.4, 0.2, "willow", GOLD], [2.5, 0.8, 0.44, "crackle", LILAC], [2.9, 0.18, 0.28, "peony", BLUE],
  [3.4, 0.58, 0.36, "heart", ROSE], [YEAR_AT - 1.1, 0.5, 0.42, "year", CHAMPAGNE],
  [6.3, 0.16, 0.18, "peony", BLUE], [7, 0.84, 0.2, "crackle", GOLD], [7.8, 0.3, 0.14, "ring", LILAC],
  [8.5, 0.72, 0.16, "peony", ROSE], [9.1, 0.14, 0.24, "peony", CHAMPAGNE],
  [9.7, 0.5, 0.26, "willow", GOLD], [10, 0.2, 0.36, "willow", CHAMPAGNE], [10.2, 0.8, 0.34, "willow", GOLD],
  [10.7, 0.36, 0.18, "crackle", BLUE], [10.9, 0.66, 0.2, "crackle", ROSE], [11.2, 0.5, 0.4, "peony", LILAC],
  [11.6, 0.5, 0.22, "willow", GOLD], [11.7, 0.22, 0.28, "willow", GOLD], [11.8, 0.78, 0.28, "willow", CHAMPAGNE]
];

const random = (min, max) => min + Math.random() * (max - min);
const pick = list => list[Math.floor(Math.random() * list.length)];
const solid = color => `rgb(${color.join()})`;
const rgba = ([r, g, b], alpha) => `rgba(${r},${g},${b},${alpha})`;
const easeOut = value => 1 - (1 - value) ** 3;

function createSprite(color) {
  const sprite = document.createElement("canvas");
  const half = SPRITE_SIZE / 2;
  sprite.width = sprite.height = SPRITE_SIZE;

  const context = sprite.getContext("2d");
  const glow = context.createRadialGradient(half, half, 0, half, half, half);
  glow.addColorStop(0, "#fff");
  glow.addColorStop(0.16, rgba(color, 0.95));
  glow.addColorStop(0.42, rgba(color, 0.24));
  glow.addColorStop(1, rgba(color, 0));
  context.fillStyle = glow;
  context.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  return sprite;
}

class Fireworks {
  constructor(sky, light, year) {
    this.sky = sky;
    this.light = light;
    this.year = String(year);
    this.context = sky.getContext("2d");
    this.lightContext = light.getContext("2d");
    this.strokes = new Map([...TINTS, WHITE].map(color => [color, solid(color)]));
    this.sprites = new Map([...TINTS, WHITE].map(color => [color, createSprite(color)]));
    this.particles = [];
    this.rockets = [];
    this.flashes = [];
    this.queue = [...SHELLS];
    this.time = 0;
    this.quality = 1;
    this.pace = 1 / 60;
    this.warmup = 0;
    this.resize();
    this.dust = Array.from({ length: 46 }, () => ({
      x: random(0, this.width), y: random(0, this.height), speed: random(5, 18), size: random(1.2, 3.4), phase: random(0, 7)
    }));
  }

  resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2) * (this.quality < 0.8 ? 0.7 : 1);
    this.width = innerWidth;
    this.height = innerHeight;
    this.unit = Math.min(Math.min(this.width, this.height) / 390, 1.9);
    this.sky.width = this.width * ratio;
    this.sky.height = this.height * ratio;
    this.light.width = Math.ceil(this.width * LIGHT_SCALE);
    this.light.height = Math.ceil(this.height * LIGHT_SCALE);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.lightContext.setTransform(LIGHT_SCALE, 0, 0, LIGHT_SCALE, 0, 0);
  }

  yearLayout() {
    const width = Math.min(this.width * 0.84, 760);
    const size = width / (this.year.length * 0.58);
    return { size, x: this.width / 2, y: this.height * 0.42 };
  }

  yearPoints() {
    const { size, x, y } = this.yearLayout();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    canvas.width = Math.ceil(size * this.year.length * 0.8);
    canvas.height = Math.ceil(size * 1.2);
    context.font = `700 ${size}px -apple-system, "SF Pro Display", Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(this.year, canvas.width / 2, canvas.height / 2);

    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const step = Math.max(3.2, size / 40);
    const points = [];

    for (let py = 0; py < canvas.height; py += step) {
      for (let px = 0; px < canvas.width; px += step) {
        if (data[(Math.floor(py) * canvas.width + Math.floor(px)) * 4 + 3] < 128) continue;
        points.push({ scale: Math.min(1.7, step / 3.2), x: x + px - canvas.width / 2 + random(-0.4, 0.4) * step, y: y + py - canvas.height / 2 + random(-0.4, 0.4) * step, shade: py / canvas.height });
      }
    }

    return points;
  }

  launch([, x, y, type, color]) {
    const targetX = this.width * (x + (type === "year" ? 0 : random(-0.04, 0.04)));
    this.rockets.push({
      type, color, age: 0, duration: random(0.95, 1.15),
      fromX: targetX + random(-40, 40) * this.unit, fromY: this.height + 10,
      toX: targetX, toY: this.height * y, x: targetX, y: this.height + 10, trail: LONG_TRAIL, path: []
    });
  }

  add(particle) {
    if (this.particles.length >= MAX_PARTICLES * Math.max(0.75, this.quality) && !particle.target) return;
    this.particles.push({ age: 0, drag: 1.7, gravity: 46 * this.unit, size: 5, trail: TRAIL_LENGTH, path: [], ...particle });
  }

  burst({ type, color, x, y }) {
    const speed = random(255, 310) * this.unit;
    const count = Math.round((type === "willow" ? 165 : 150) * this.quality);

    this.flashes.push({ x, y, color, age: 0, power: type === "year" ? 1.5 : 1 });

    if (type === "year") {
      this.yearPoints().forEach(point => {
        const angle = random(0, Math.PI * 2);
        const push = random(80, 420) * this.unit;
        this.add({
          x, y, target: point, phase: random(0, 7), life: 99, size: random(4, 6) * point.scale,
          color: Math.random() > (point.shade - 0.2) * 1.8 ? CHAMPAGNE : GOLD, vx: Math.cos(angle) * push, vy: Math.sin(angle) * push
        });
      });
      return;
    }

    const tilt = random(0.35, 0.8);
    const spin = random(0, Math.PI);
    const second = pick([WHITE, CHAMPAGNE]);

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      let vx = Math.cos(angle);
      let vy = Math.sin(angle);
      let extra = { life: random(1.3, 2) };

      if (type === "ring") {
        const flat = vy * tilt;
        [vx, vy] = [vx * Math.cos(spin) - flat * Math.sin(spin), vx * Math.sin(spin) + flat * Math.cos(spin)];
        if (i % 3 === 0) [vx, vy] = [vx * 0.4, vy * 0.4];
      } else if (type === "heart") {
        vx = Math.sin(angle) ** 3 * 0.95;
        vy = -(13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) / 17;
        extra = { life: random(1.5, 1.8), gravity: 20 * this.unit };
      } else {
        const depth = Math.sqrt(1 - Math.random() ** 2);
        const free = random(0, Math.PI * 2);
        [vx, vy] = [Math.cos(free) * depth, Math.sin(free) * depth];
        if (type === "willow") extra = { life: random(2.2, 3.1), trail: LONG_TRAIL, drag: 1.5, gravity: 62 * this.unit, twinkle: true };
        if (type === "crackle") extra = { life: random(0.8, 1.3), crackle: Math.random() < 0.45 };
      }

      this.add({ x, y, vx: vx * speed, vy: vy * speed, color: type !== "heart" && i % 4 === 0 ? second : color, size: random(4, 7), ...extra });
    }
  }

  remember(item) {
    item.path.push(item.x, item.y);
    if (item.path.length > item.trail * 2) item.path.splice(0, 2);
  }

  update(dt) {
    this.time += dt;
    this.trailClock = (this.trailClock || 0) + dt;

    if (this.trailClock >= TRAIL_STEP * 0.9) {
      this.trailClock = 0;
      this.particles.forEach(particle => this.remember(particle));
      this.rockets.forEach(rocket => this.remember(rocket));
    }

    while (this.queue.length && this.queue[0][0] <= this.time) this.launch(this.queue.shift());

    this.rockets = this.rockets.filter(rocket => {
      rocket.age += dt;
      const progress = Math.min(1, rocket.age / rocket.duration);
      rocket.x = rocket.fromX + (rocket.toX - rocket.fromX) * progress;
      rocket.y = rocket.fromY + (rocket.toY - rocket.fromY) * easeOut(progress);
      this.add({ x: rocket.x, y: rocket.y, vx: random(-20, 20), vy: random(20, 80), life: random(0.25, 0.7), color: GOLD, size: 3.4, trail: 2 });
      if (progress < 1) return true;
      this.burst(rocket);
      return false;
    });

    const born = [];

    this.particles = this.particles.filter(particle => {
      particle.age += dt;

      if (particle.target) {
        if (this.time < YEAR_ENDS) {
          const pull = Math.min(1, particle.age / 0.9) ** 2 * 60;
          particle.vx += (particle.target.x - particle.x) * pull * dt;
          particle.vy += (particle.target.y - particle.y) * pull * dt;
          const damping = Math.exp(-(particle.age < 0.35 ? 2 : 11) * dt);
          particle.vx *= damping;
          particle.vy *= damping;
          particle.x += particle.vx * dt;
          particle.y += particle.vy * dt;
          return true;
        }

        particle.vx = random(-55, 55) * this.unit;
        particle.vy = random(-90, 20) * this.unit;
        Object.assign(particle, { target: null, age: 0, life: random(1.4, 2.8), drag: 0.8, gravity: 80 * this.unit, twinkle: true });
      }

      const damping = Math.exp(-particle.drag * dt);
      particle.vx *= damping;
      particle.vy = particle.vy * damping + particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;

      if (particle.age < particle.life) return true;
      if (particle.crackle) born.push(particle);
      return false;
    });

    born.forEach(({ x, y }) => {
      for (let i = 0; i < 4; i++) {
        this.add({ x, y, vx: random(-85, 85) * this.unit, vy: random(-85, 85) * this.unit, life: random(0.15, 0.4), color: WHITE, size: 4, trail: 3 });
      }
    });

    this.flashes = this.flashes.filter(flash => (flash.age += dt) < 1.3);
  }

  drawLight() {
    const context = this.lightContext;
    const reach = Math.max(this.width, this.height);

    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, this.width + 20, this.height + 20);
    context.globalCompositeOperation = "lighter";

    const paint = (x, y, radius, color, alpha) => {
      const glow = context.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, rgba(color, alpha));
      glow.addColorStop(0.35, rgba(color, alpha * 0.35));
      glow.addColorStop(1, rgba(color, 0));
      context.fillStyle = glow;
      context.fillRect(0, 0, this.width + 20, this.height + 20);
    };

    this.flashes.forEach(({ x, y, color, age, power }) => {
      const strength = Math.min(1, age / 0.08) * (1 - age / 1.3) ** 2 * power;
      paint(x, y, reach * 0.55, color, 0.34 * strength);
      paint(x, this.height * 1.05, reach * 0.4, color, 0.16 * strength);
    });

    const hold = Math.min(1, Math.max(0, this.time - YEAR_AT) / 1.2) * Math.min(1, Math.max(0, YEAR_ENDS + 1 - this.time));
    if (hold <= 0) return;

    const centerX = this.width / 2;
    const centerY = this.height * 0.42;
    paint(centerX, centerY, reach * 0.42, AMBER, (0.26 + Math.sin(this.time * 1.8) * 0.03) * hold);

    const beam = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, reach * 0.75);
    beam.addColorStop(0, rgba(AMBER, 0.2 * hold));
    beam.addColorStop(0.5, rgba(AMBER, 0.07 * hold));
    beam.addColorStop(1, rgba(AMBER, 0));
    context.fillStyle = beam;

    for (let i = 0; i < RAYS; i++) {
      const angle = (i / RAYS) * Math.PI * 2 + this.time * 0.09;
      const spread = 0.05 + 0.035 * Math.sin(this.time * 0.8 + i * 1.9);
      context.beginPath();
      context.moveTo(centerX, centerY);
      context.lineTo(centerX + Math.cos(angle - spread) * reach, centerY + Math.sin(angle - spread) * reach);
      context.lineTo(centerX + Math.cos(angle + spread) * reach, centerY + Math.sin(angle + spread) * reach);
      context.fill();
    }
  }

  drawSky(dt) {
    const context = this.context;

    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, this.width, this.height);
    context.globalCompositeOperation = "lighter";
    context.lineCap = "round";
    context.lineJoin = "round";

    const stamp = (color, x, y, size, alpha) => {
      context.globalAlpha = Math.max(0, Math.min(1, alpha));
      context.drawImage(this.sprites.get(color), x - size / 2, y - size / 2, size, size);
    };

    const grow = 1.5 * Math.sqrt(this.unit);

    const streak = ({ color, path, x, y }, width, alpha) => {
      if (path.length < 4 || alpha < 0.02) return;
      context.strokeStyle = this.strokes.get(color);

      for (const [part, thickness, strength] of this.quality < 0.8 ? SIMPLE_TRAIL : FULL_TRAIL) {
        const from = Math.floor(path.length / 2 * part) * 2;
        context.beginPath();
        context.moveTo(path[from], path[from + 1]);
        for (let i = from + 2; i < path.length; i += 2) context.lineTo(path[i], path[i + 1]);
        context.lineTo(x, y);
        context.lineWidth = width * thickness;
        context.globalAlpha = Math.min(1, alpha * strength);
        context.stroke();
      }
    };

    this.particles.forEach(particle => {
      if (particle.target) {
        const settled = Math.min(1, particle.age / 1.2);
        const shimmer = 0.6 + 0.4 * Math.sin(this.time * 5 + particle.phase);
        if (settled < 1) streak(particle, particle.size * 0.3 * grow, 0.8 - settled * 0.8);
        stamp(particle.color, particle.x, particle.y, particle.size * grow * 1.15, 0.62 + shimmer * 0.38);
        if (settled === 1 && Math.random() < 0.003) stamp(WHITE, particle.x, particle.y, particle.size * grow * 4, 0.9);
        return;
      }

      const left = 1 - particle.age / particle.life;
      const twinkle = particle.twinkle && left < 0.6 ? random(0.25, 1) : 1;
      const alpha = Math.min(1, left * 1.6) * twinkle;
      streak(particle, particle.size * 0.26 * grow, alpha);
      stamp(particle.color, particle.x, particle.y, particle.size * grow * (0.7 + left * 0.7), alpha);
    });

    this.rockets.forEach(rocket => {
      streak({ ...rocket, color: GOLD }, 2.2 * grow, 0.9);
      stamp(CHAMPAGNE, rocket.x, rocket.y, 13 * grow, 1);
    });

    this.dust.forEach(mote => {
      mote.y -= mote.speed * dt;
      mote.x += Math.sin(this.time * 0.7 + mote.phase) * 6 * dt;
      if (mote.y < -5) mote.y = this.height + 5;
      stamp(GOLD, mote.x, mote.y, mote.size * grow * 1.6, 0.4 + 0.35 * Math.sin(this.time * 2 + mote.phase));
    });
  }

  adapt(elapsed) {
    this.pace += (elapsed - this.pace) * 0.08;
    this.warmup++;

    if (this.warmup < 25 || this.pace < SLOW_FRAME || this.quality <= 0.45) return;

    this.quality -= 0.25;
    this.warmup = 0;
    this.resize();
  }

  frame(dt) {
    const elapsed = Math.min(dt, 0.25);

    this.adapt(elapsed);
    for (let left = elapsed; left > 0; left -= TRAIL_STEP) this.update(Math.min(left, TRAIL_STEP));
    this.drawLight();
    this.drawSky(elapsed);
  }
}

function createStage(year, still) {
  const stage = document.createElement("div");
  const wish = document.createElement("p");

  stage.className = "new-year-show";
  stage.setAttribute("role", "status");
  wish.className = "new-year-wish";
  wish.textContent = t("newYear.wish");

  if (still) {
    const title = document.createElement("strong");
    title.className = "new-year-number";
    title.textContent = year;
    stage.append(title);
  }

  stage.append(wish);
  return { stage, wish };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function playNewYearShow(year) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { stage, wish } = createStage(year, still);
  let stop = () => {};
  const dismissed = new Promise(resolve => { stop = resolve; });
  const onKey = event => event.key === "Escape" && stop();
  let cleanup = () => {};

  stage.classList.toggle("still", still);
  stage.addEventListener("click", stop);
  document.addEventListener("keydown", onKey);

  if (still) {
    document.body.append(stage);
    wish.classList.add("visible");
    setTimeout(stop, 5000);
  } else {
    const light = document.createElement("canvas");
    const sky = document.createElement("canvas");
    light.className = "new-year-light";
    sky.className = "new-year-sky";
    stage.prepend(light, sky);
    document.body.append(stage);

    const show = new Fireworks(sky, light, year);
    const placeWish = () => {
      const { size, y } = show.yearLayout();
      wish.style.top = `${y + size * 0.5 + 18}px`;
    };
    const onResize = () => {
      show.resize();
      placeWish();
    };
    let last = 0;
    let request = requestAnimationFrame(function loop(now) {
      show.frame(last ? (now - last) / 1000 : 1 / 60);
      last = now;
      wish.classList.toggle("visible", show.time > YEAR_AT + 0.9 && show.time < YEAR_ENDS);
      if (show.time >= DURATION) stop();
      request = requestAnimationFrame(loop);
    });

    placeWish();
    addEventListener("resize", onResize);
    cleanup = () => {
      cancelAnimationFrame(request);
      removeEventListener("resize", onResize);
    };
  }

  void stage.offsetWidth;
  stage.classList.add("visible");
  await dismissed;
  stage.classList.remove("visible");
  await wait(FADE_OUT_MS);
  cleanup();
  document.removeEventListener("keydown", onKey);
  stage.remove();
}
