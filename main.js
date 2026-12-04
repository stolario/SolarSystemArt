'use strict';

(() => {
  // ───────────────────────── constants ─────────────────────────
  const DEG = Math.PI / 180;
  const SENSOR_MM = 36;            // ширина кадра «полного кадра» 36 мм
  const STORE_KEY = 'solar-system-bw:v1';
  const NEAR = 0.05;
  const KEPLER_K = 20;             // среднее движение n = K · a^-1.5 (рад/с)
  const ORBIT_SAMPLES = 240;

  const planetTemplate = () => ({
    name: 'Planet', a: 20, e: 0, inc: 0, node: 0, peri: 0,
    radius: 1, speed: 1, albedo: 0.9, theta: 0,
    orbit: 0.35,                   // видимость орбиты: 0 — скрыта … 1 — толстая яркая линия
    moons: [],
  });

  const moonTemplate = () => ({
    a: 2.5, radius: 0.25, inc: 0, node: 0, speed: 1, albedo: 0.8, theta: 0, showOrbit: true,
  });
  const MOON_K = 4;                // среднее движение спутника n = K · a^-1.5

  const DEFAULTS = {
    ver: 2,                         // версия сохранения: старые сохранения получают новые настройки звёзд
    // значения по умолчанию взяты из пресета dark8.solarSystemArt
    camera: { focal: 12, distance: 49.5, yaw: 125.5723, pitch: -29.5046, roll: 79.0660, projection: 'fisheye' },
    sun: { radius: 0.7, glow: 0.55, limb: 1 },
    render: {
      mode: 'contrast', threshold: 0.41, orbitBright: 0.7, ambient: 0.3, specular: 2, shininess: 198,
      outline: 0, orbits: true, stars: true, labels: false,
      shadowBlack: 1,               // 0 — тень подсвечена ambient, 1 — абсолютно чёрная
      starDepth: 0,                 // 0 — звёзды на бесконечности (плоский купол), 1 — дальний слой в 1000 раз дальше ближнего, 2 — в 500 000
      starDist: 199.53,             // ближний слой звёзд — столько радиусов системы от камеры
      starCount: 6250,
      starWarp: 1,                  // рыбий глаз: 1 — звёзды искажаются как сцена, 0 — мягкая проекция без сжатия
      starBright: 0.27,             // общая яркость звёзд (1 — как было раньше)
      starDepthCue: 1,              // «Глубина по виду»: 0 — все звёзды одинаковые, 1 — дальние мельче и в 10 раз тусклее
      starParallax: 0.15,           // 0 — звёзды неподвижны в мире; больше — дальние при вращении камеры ползут медленнее ближних
      orbitFade: 0.82,              // 0 — орбита везде одинаковая, 1 — дальний край исчезает полностью
      orbitFadeStart: 0.04,         // с какой доли глубины орбиты (0 — ближняя точка, 1 — дальняя) начинать гасить
    },
    // фон: базовый цвет есть всегда; поверх — градиент none | radial (от Солнца) | linear (сверху вниз) с прозрачностью
    bg: {
      solid: '#000000', type: 'radial', opacity: 0.65,
      radialInner: '#ffffff', radialOuter: '#09132a', radialSize: 0.05,
      radialFalloff: 'inverse', radialCore: 0.21,   // спад центрального цвета: 'inverse' — обратно квадрату расстояния, 'linear' — равномерно
      linearTop: '#000000', linearBottom: '#262626',
    },
    time: { playing: true, speed: 0.2 },
    // динамика камеры: скорость вращения по осям в °/с, общий множитель, наезд/отъезд
    anim: { on: true, speed: 0.25, yaw: -12, pitch: 5, roll: 3, dolly: 0.17, dollyPeriod: 101 },
    // затухание у краёв экрана: объекты постепенно становятся прозрачными, остаётся фон
    edge: { on: true, width: 0.24, soft: 1, round: 1, opacity: 0.61 },
    planets: [
      { name: 'Iris',   a: 9,   e: 0.15, inc: 6,   node: 30,  peri: 0,  radius: 0.45, speed: 1, albedo: 0.75, theta: 2.5500, orbit: 0.35 },
      { name: 'Tethys',   a: 15,  e: 0.05, inc: -3,  node: 110, peri: 0,  radius: 0.3,  speed: 1, albedo: 0.95, theta: 0.6475, orbit: 0.35 },
      { name: 'Gaia',     a: 22,  e: 0.03, inc: 2,   node: 0,   peri: 0,  radius: 0.25, speed: 1, albedo: 0.9,  theta: 1.3113, orbit: 0.5,
        moons: [{ a: 2.6, radius: 0.07, inc: 8, node: 0, speed: 1, albedo: 0.7, theta: 6.0652, showOrbit: true }] },
      { name: 'Colossus',  a: 43,  e: 0.08, inc: 12,  node: 250, peri: 0,  radius: 0.9,  speed: 1, albedo: 1.0,  theta: 4.8945, orbit: 0.52,
        moons: [
          { a: 4.2, radius: 0.13, inc: 3,  node: 40,  speed: 1,   albedo: 0.85, theta: 1.0135, showOrbit: true },
          { a: 6.5, radius: 0.2,  inc: -6, node: 120, speed: 0.8, albedo: 0.6,  theta: 4.9428, showOrbit: true },
        ] },
      { name: 'Far One', a: 300, e: 0.3,  inc: -25, node: 60,  peri: 90, radius: 2.75, speed: 1, albedo: 0.8,  theta: 3.1411, orbit: 0.39 },
    ],
  };

  // ───────────────────────── state ─────────────────────────
  let S = load();
  let selected = -1;

  function load() {
    const d = structuredClone(DEFAULTS);
    d.planets = normalizePlanets(d.planets);
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && typeof s === 'object') applyState(d, s);
    } catch { /* ignore broken storage */ }
    return d;
  }

  function applyState(d, s) {
    if ((s.ver || 1) < 2 && s.render) { // до v2 звёзды настраивались иначе — берём новые значения по умолчанию
      for (const k of ['starDepth', 'starDist', 'starCount', 'starPersp', 'starWarp']) delete s.render[k];
    }
    for (const k of ['camera', 'sun', 'render', 'time', 'bg', 'anim', 'edge']) Object.assign(d[k], s[k] || {});
    // «Перспектива» и «Тусклость дальних» объединены в «Глубину по виду»
    if (s.render && s.render.starDepthCue === undefined && s.render.starFarDim !== undefined) d.render.starDepthCue = s.render.starFarDim;
    delete d.render.starPersp; delete d.render.starFarDim; delete d.camera.spin;
    if (d.bg.type === 'solid') d.bg.type = 'none'; // старые сохранения: «сплошной» = без градиента
    d.planets = normalizePlanets(Array.isArray(s.planets) ? s.planets : d.planets);
  }

  function normalizePlanets(list) {
    return list.map(p => {
      const q = Object.assign(planetTemplate(), p);
      q.moons = Array.isArray(p.moons) ? p.moons.map(m => Object.assign(moonTemplate(), m)) : [];
      return q;
    });
  }

  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch { /* quota */ }
    }, 300);
  }

  // ───────────────────────── vector math ─────────────────────────
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const wrap180 = v => ((v + 180) % 360 + 360) % 360 - 180;
  // горизонтальный угол обзора: в рыбьем глазе половина ширины кадра = f·θ
  const fovDeg = focal => (S.camera.projection === 'fisheye'
    ? SENSOR_MM / focal
    : 2 * Math.atan(SENSOR_MM / (2 * focal))) / DEG;

  // Позиция на орбите: эллипс с Солнцем в фокусе, затем повороты
  // ω (аргумент перицентра) → i (наклон вокруг линии узлов) → Ω (долгота узла).
  function orbitPoint(p, theta) {
    const e = clamp(p.e, 0, 0.95);
    const r = p.a * (1 - e * e) / (1 + e * Math.cos(theta));
    let x = r * Math.cos(theta), y = 0, z = r * Math.sin(theta);
    let c = Math.cos(p.peri * DEG), s = Math.sin(p.peri * DEG);
    [x, z] = [x * c + z * s, -x * s + z * c];
    c = Math.cos(p.inc * DEG); s = Math.sin(p.inc * DEG);
    [y, z] = [y * c - z * s, y * s + z * c];
    c = Math.cos(p.node * DEG); s = Math.sin(p.node * DEG);
    [x, z] = [x * c + z * s, -x * s + z * c];
    return [x, y, z];
  }

  // Спутник: круговая орбита вокруг планеты, наклон i и узел Ω относительно эклиптики.
  function moonOffset(m, theta) {
    let x = m.a * Math.cos(theta), y = 0, z = m.a * Math.sin(theta);
    let c = Math.cos(m.inc * DEG), s = Math.sin(m.inc * DEG);
    [y, z] = [y * c - z * s, y * s + z * c];
    c = Math.cos(m.node * DEG); s = Math.sin(m.node * DEG);
    [x, z] = [x * c + z * s, -x * s + z * c];
    return [x, y, z];
  }
  const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  // сегмент орбиты (середина) внутри сферы тела — не рисуем, чтобы линия не перечёркивала планету
  const insideSphere = (a, b, c, r) => {
    for (const t of [0, 0.5, 1]) {
      const x = a[0] + (b[0] - a[0]) * t - c[0], y = a[1] + (b[1] - a[1]) * t - c[1], z = a[2] + (b[2] - a[2]) * t - c[2];
      if (Math.hypot(x, y, z) < r * 1.02) return true;
    }
    return false;
  };

  // ───────────────────────── camera ─────────────────────────
  // ── «Параллакс вращения» звёзд ──
  // Каждый кадр берём настоящий поворот камеры (как бы он ни случился: мышь, ползунки, «Движение камеры»)
  // и поворачиваем слой звёзд вокруг Солнца на долю ЭТОГО ЖЕ поворота: дальний слой — на большую долю.
  // Все слои смещаются в одну сторону, только с разной скоростью — без «броуновского» разброса.
  const PLX_LAYERS = 64;
  let plxQ = null;      // для каждого слоя — матрица поворота 3×3 (по строкам)
  let plxPrev = null;   // базис камеры прошлого кадра
  const resetParallax = () => { plxQ = null; plxPrev = null; };
  const matMul = (A, B) => A.map(row => [0, 1, 2].map(j => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
  function orthonormalize(M) {          // против накопления ошибок округления
    const a = norm(M[0]);
    let b = sub(M[1], a.map(x => x * dot(a, M[1]))); b = norm(b);
    return [a, b, cross(a, b)];
  }
  function rotAxis(ax, ang) {           // формула Родрига
    const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c, [x, y, z] = ax;
    return [
      [c + x * x * t, x * y * t - z * s, x * z * t + y * s],
      [y * x * t + z * s, c + y * y * t, y * z * t - x * s],
      [z * x * t - y * s, z * y * t + x * s, c + z * z * t],
    ];
  }
  function updateParallax(cam, P) {
    const B = [cam.r, cam.u, cam.f];
    if (!(P > 0)) { plxQ = null; plxPrev = B; return; }
    if (!plxQ) plxQ = Array.from({ length: PLX_LAYERS }, () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    if (plxPrev) {
      // поворот мира, переводящий камеру из прошлого положения в нынешнее: Rc = Bnᵀ · Bo
      const Rc = [0, 1, 2].map(i => [0, 1, 2].map(j => B[0][i] * plxPrev[0][j] + B[1][i] * plxPrev[1][j] + B[2][i] * plxPrev[2][j]));
      const ang = Math.acos(clamp((Rc[0][0] + Rc[1][1] + Rc[2][2] - 1) / 2, -1, 1));
      let ax = [Rc[2][1] - Rc[1][2], Rc[0][2] - Rc[2][0], Rc[1][0] - Rc[0][1]];
      const al = Math.hypot(ax[0], ax[1], ax[2]);
      if (ang > 1e-7 && al > 1e-9) {
        ax = ax.map(v => v / al);
        for (let li = 0; li < PLX_LAYERS; li++) {
          const frac = P * (li + 0.5) / PLX_LAYERS;
          plxQ[li] = orthonormalize(matMul(rotAxis(ax, ang * frac), plxQ[li]));
        }
      }
    }
    plxPrev = B;
  }

  function makeCamera(W, H) {
    const { focal, yaw, pitch, roll = 0 } = S.camera;
    // наезд/отъезд из «Динамики камеры» колеблет расстояние вокруг заданного
    const D = S.camera.distance * (1 + (S.anim.on ? S.anim.dolly * Math.sin(dollyPhase) : 0));
    const cp = Math.cos(pitch * DEG);
    const c = [D * cp * Math.sin(yaw * DEG), D * Math.sin(pitch * DEG), D * cp * Math.cos(yaw * DEG)];
    const f = norm([-c[0], -c[1], -c[2]]);
    // «вправо» зависит только от азимута: высота может проходить через полюс (полный оборот) без рывка
    const r0 = [Math.cos(yaw * DEG), 0, -Math.sin(yaw * DEG)];
    const u0 = cross(r0, f);
    // крен: поворот камеры вокруг оси взгляда (третья ось после азимута и высоты)
    const cr = Math.cos(roll * DEG), sr = Math.sin(roll * DEG);
    const r = [r0[0] * cr - u0[0] * sr, r0[1] * cr - u0[1] * sr, r0[2] * cr - u0[2] * sr];
    const u = [u0[0] * cr + r0[0] * sr, u0[1] * cr + r0[1] * sr, u0[2] * cr + r0[2] * sr];
    return { c, f, r, u, fpx: focal / SENSOR_MM * W, cx: W / 2, cy: H / 2, W, H, fish: S.camera.projection === 'fisheye' };
  }

  // Обычная (прямолинейная) проекция: r = f·tg θ — прямые остаются прямыми, угол < 180°.
  // Рыбий глаз (равноугольная): r = f·θ — расстояние от центра пропорционально углу, видно и больше 180°.
  // z в результате — глубина для сортировки и масштаба (в рыбьем глазе — расстояние до точки);
  // z < 0 — точку не видно.
  const FISH_MAX = 175 * DEG;
  function project(cam, p) {
    const v = sub(p, cam.c);
    const x = dot(v, cam.r), y = dot(v, cam.u), z = dot(v, cam.f);
    if (!cam.fish) return { sx: cam.cx + x / z * cam.fpx, sy: cam.cy - y / z * cam.fpx, x, y, z };
    return fishMap(cam, x, y, z);
  }

  function fishMap(cam, x, y, z) {
    const rho = Math.hypot(x, y);
    const th = Math.atan2(rho, z);
    if (th > FISH_MAX) return { sx: 0, sy: 0, x, y, z: -1 };
    const k = rho > 1e-9 ? cam.fpx * th / rho : cam.fpx / Math.max(z, 1e-9);
    return { sx: cam.cx + x * k, sy: cam.cy - y * k, x, y, z: Math.hypot(rho, z) };
  }

  // Звёзды в рыбьем глазе — своя, более мягкая проекция: задние звёзды не сжимаются в кольцо у края,
  // небо ведёт себя как далёкая сфера, а гнётся только система.
  // «Искажение звёзд»: 1 — как у сцены, 0 — почти обычная перспектива.
  function starFishMap(cam, x, y, z) {
    const rho = Math.hypot(x, y);
    const th = Math.atan2(rho, z);
    if (th > FISH_MAX) return { sx: 0, sy: 0, z: -1 };
    // семейство r = f·tg(κθ)/κ: κ → 0 — как сцена (r = f·θ), κ = 0.5 — стереографическая,
    // κ → 0.9 — почти обычная перспектива: небо почти не гнётся, задние звёзды уходят за кадр
    const kap = (1 - clamp(S.render.starWarp, 0, 1)) * 0.9;
    let g = th;
    if (kap > 1e-3) {
      if (kap * th > Math.PI / 2 * 0.97) return { sx: 0, sy: 0, z: -1 };
      g = Math.tan(kap * th) / kap;
    }
    const k = rho > 1e-9 ? cam.fpx * g / rho : cam.fpx / Math.max(z, 1e-9);
    return { sx: cam.cx + x * k, sy: cam.cy - y * k, z: Math.hypot(rho, z) };
  }

  // в рыбьем глазе отрезок у «полюса» за спиной может перескочить через весь кадр — такие не рисуем
  const segOk = (cam, a, b) => !cam.fish || Math.hypot(a.sx - b.sx, a.sy - b.sy) < cam.W * 0.25;

  // ───────────────────────── dithering ─────────────────────────
  const BAYER = (() => {
    let m = [[0]];
    while (m.length < 8) {
      const s = m.length, q = [[0, 2], [3, 1]], r = [];
      for (let y = 0; y < 2 * s; y++) {
        r[y] = [];
        for (let x = 0; x < 2 * s; x++) r[y][x] = m[y % s][x % s] * 4 + q[(y / s) | 0][(x / s) | 0];
      }
      m = r;
    }
    return Float32Array.from(m.flat(), v => (v + 0.5) / 64);
  })();

  // ───────────────────────── stars ─────────────────────────
  const MAX_STARS = 20000;   // первые 5000 — те же, что раньше (генератор последовательный)
  const STARS = (() => {
    let seed = 1234567;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const out = [];
    // d — направление, b — собственная яркость, u — «слой» глубины (0 — ближние, 1 — дальние)
    for (let i = 0; i < MAX_STARS; i++) {
      const z = rnd() * 2 - 1, t = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z);
      out.push({ d: [q * Math.cos(t), z, q * Math.sin(t)], b: Math.pow(rnd(), 3), u: rnd() });
    }
    return out;
  })();

  // ───────────────────────── canvas ─────────────────────────
  const canvas = document.getElementById('view');
  const out = canvas.getContext('2d');
  // сцена рисуется на прозрачный слой, потом кладётся поверх фона:
  // так фон любого цвета не зависит от режима (1-бит растрирует только сцену)
  const layer = document.createElement('canvas');
  const ctx = layer.getContext('2d', { willReadFrequently: true });
  const scratch = document.createElement('canvas');
  const sctx = scratch.getContext('2d');
  let dpr = 1;
  let lastPlanets = [];
  let starsDrawn = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    layer.width = canvas.width;
    layer.height = canvas.height;
  }

  const hexRgb = h => {
    const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
    const n = m ? parseInt(m[1], 16) : 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };

  // ── затухание у краёв: объекты и градиент у краёв экрана постепенно становятся прозрачными ──
  // (остаётся базовый цвет фона). Маска применяется к слою сцены до наложения на фон.
  // ширина — где затухание наполовину, в долях половины короткой стороны (одинаково со всех сторон);
  // постепенность: 0 — резкая граница, 1 — переход от самого края до двойной ширины;
  // скругление: как сходятся две стороны в углах (0 — почти прямой угол, 1 — широкая мягкая дуга)
  const edgeCv = document.createElement('canvas');
  let edgeKey = '';
  function applyEdgeFade(W, H) {
    const E = S.edge;
    if (!E.on || E.opacity <= 0 || E.width <= 0) return;
    const key = [W, H, E.width, E.soft, E.round, E.opacity].join('|');
    if (key !== edgeKey) {
      edgeKey = key;
      const sc = 4;                                   // маска гладкая — хватает четверти разрешения
      const w = Math.max(2, Math.ceil(W / sc)), h = Math.max(2, Math.ceil(H / sc));
      edgeCv.width = w; edgeCv.height = h;
      const c2 = edgeCv.getContext('2d');
      const img = c2.createImageData(w, h), d = img.data;
      const band = Math.max(1e-3, E.width * Math.min(w, h) / 2);
      const s = Math.max(0.02, clamp(E.soft, 0, 1));
      const a0 = 1 - s, a1 = 1 + s;                   // переход — симметрично вокруг «ширины»
      // степень «мягкого минимума» расстояний до двух краёв: большая — прямой угол, малая — дуга
      const p = 1 + 9 * Math.pow(1 - clamp(E.round, 0, 1), 2);
      const ix = new Float32Array(w), iy = new Float32Array(h);
      for (let x = 0; x < w; x++) ix[x] = Math.pow(band / Math.max(1e-3, Math.min(x + 0.5, w - x - 0.5)), p);
      for (let y = 0; y < h; y++) iy[y] = Math.pow(band / Math.max(1e-3, Math.min(y + 0.5, h - y - 0.5)), p);
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i += 4) {
          // t — «расстояние до края» в ширинах полосы; в углах оба края складываются плавно
          const t = Math.pow(ix[x] + iy[y], -1 / p);
          let v;
          if (t >= a1) v = 1; else if (t <= a0) v = 0;
          else { const u = (t - a0) / (a1 - a0); v = u * u * u * (u * (u * 6 - 15) + 10); }   // плавно с обоих концов
          const keep = 1 - E.opacity * (1 - v);
          d[i] = d[i + 1] = d[i + 2] = 255;
          d[i + 3] = Math.round(keep * 255);
        }
      }
      c2.putImageData(img, 0, 0);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';   // оставить слой сцены только там, где маска непрозрачна
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(edgeCv, 0, 0, W, H);
    ctx.restore();
  }

  // фон: базовый цвет — сразу на экран; градиент — подкладывается ПОД сцену в её слой,
  // чтобы затухание у краёв гасило и объекты, и градиент, оставляя чистый базовый цвет
  function drawBackground() {
    out.globalAlpha = 1;
    out.globalCompositeOperation = 'source-over';
    out.fillStyle = S.bg.solid;       // базовый цвет — всегда
    out.fillRect(0, 0, canvas.width, canvas.height);
  }
  function drawGradientUnder(sun) {
    const B = S.bg, W = canvas.width, H = canvas.height, gc = ctx;
    if (B.type === 'none' || B.opacity <= 0) return;
    gc.save();
    gc.globalCompositeOperation = 'destination-over';
    if (B.type === 'radial') {
      // центр — Солнце на экране (если оно за камерой — центр кадра)
      const cx = sun ? sun.sx : W / 2, cy = sun ? sun.sy : H / 2;
      const r = Math.max(1, Math.hypot(W, H) * B.radialSize);
      const g = gc.createRadialGradient(cx, cy, 0, cx, cy, r);
      if (B.radialFalloff === 'linear') {
        g.addColorStop(0, B.radialInner);
        g.addColorStop(1, B.radialOuter);
      } else {
        // как притяжение/освещённость: вклад центрального цвета ∝ 1 / (1 + (d/ядро)²),
        // нормирован так, что на краю градиента остаётся чисто дальний цвет
        const k = 1 / Math.max(0.01, B.radialCore);
        const wEdge = 1 / (1 + k * k);
        const ci = hexRgb(B.radialInner), co = hexRgb(B.radialOuter);
        const N = 40;
        for (let i = 0; i <= N; i++) {
          const t = Math.pow(i / N, 2);               // точки гуще у центра, где спад крутой
          const w = (1 / (1 + (t * k) * (t * k)) - wEdge) / (1 - wEdge);
          g.addColorStop(t, `rgb(${co.map((o, j) => Math.round(o + (ci[j] - o) * w)).join(',')})`);
        }
      }
      gc.fillStyle = g;
    } else if (B.type === 'linear') {
      const g = gc.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, B.linearTop);
      g.addColorStop(1, B.linearBottom);
      gc.fillStyle = g;
    }
    gc.globalAlpha = B.opacity;      // градиент поверх базового цвета, с прозрачностью
    gc.fillRect(0, 0, W, H);
    gc.restore();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  function blit(img, x, y) {
    if (scratch.width < img.width || scratch.height < img.height) {
      scratch.width = Math.max(scratch.width, img.width);
      scratch.height = Math.max(scratch.height, img.height);
    }
    sctx.putImageData(img, 0, 0);
    ctx.drawImage(scratch, 0, 0, img.width, img.height, x, y, img.width, img.height);
  }

  // ───────────────────────── sun sprites ─────────────────────────
  const MAX_SPRITE = 1200;
  const glowRadius = rs => rs * (1 + 4 * S.sun.glow);
  const glowI = t => 0.45 * Math.min(1, S.sun.glow) * Math.pow(1 - t, 4); // t: 0 у края диска … 1 на краю сияния
  let sunCache = { key: '', disk: null, glow: null };

  function sunSprites(rs) {
    const R = S.render, sun = S.sun;
    const key = `${R.mode}|${R.threshold}|${Math.round(rs * 4)}|${sun.glow}|${sun.limb}`;
    if (sunCache.key === key) return sunCache;
    const dither = R.mode === 'dither';
    const contrast = R.mode === 'contrast';
    const glowR = glowRadius(rs);

    const disk = (() => {
      const s = Math.ceil(2 * rs + 3);
      if (s > MAX_SPRITE) return null;
      const img = new ImageData(s, s), d = img.data, c = s / 2;
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const dist = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        const cov = clamp(rs - dist + 0.5, 0, 1);
        if (cov <= 0) continue;
        const q = dist / rs, mu = Math.sqrt(Math.max(0, 1 - q * q));
        const g = Math.pow(1 - sun.limb * (1 - mu), 1 / 2.2);
        const o = (y * s + x) * 4;
        if (contrast) {
          d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = cov * 255; // белый диск со сглаженным краем
        } else if (dither) {
          if (cov < 0.5) continue;
          const v = g > BAYER[(y & 7) * 8 + (x & 7)] ? 255 : 0;
          d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
        } else {
          d[o] = d[o + 1] = d[o + 2] = g * 255; d[o + 3] = cov * 255;
        }
      }
      return img;
    })();

    const glow = (() => {
      if (sun.glow <= 0 || contrast) return null; // в «Контрасте» мягкого сияния нет
      const s = Math.ceil(2 * glowR + 3);
      if (s > MAX_SPRITE) return null;
      const img = new ImageData(s, s), d = img.data, c = s / 2;
      const span = Math.max(1e-6, glowR - rs);
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const dist = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        const t = clamp((dist - rs) / span, 0, 1);
        const I = glowI(t);
        if (I <= 0) continue;
        const o = (y * s + x) * 4;
        if (dither) {
          // стохастический пунктир: у большого мягкого градиента Bayer даёт заметную решётку
          const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
          if (Math.pow(I, 1 / 1.4) <= h - Math.floor(h)) continue;
          d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = 255;
        } else {
          d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.pow(I, 1 / 1.6) * 255;
        }
      }
      return img;
    })();

    sunCache = { key, disk, glow, glowR };
    return sunCache;
  }

  function drawSunGlow(sp) {
    const { glow, glowR } = sunSprites(sp.rs);
    if (glow) { ctx.drawImage(spriteCanvas(glow), Math.round(sp.sx - glow.width / 2), Math.round(sp.sy - glow.height / 2)); return; }
    if (S.sun.glow <= 0 || S.render.mode === 'contrast') return;
    const g = ctx.createRadialGradient(sp.sx, sp.sy, sp.rs, sp.sx, sp.sy, glowR);
    for (let k = 0; k <= 8; k++) g.addColorStop(k / 8, `rgba(255,255,255,${Math.pow(glowI(k / 8), 1 / 1.6)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function drawSunDisk(sp) {
    const { disk } = sunSprites(sp.rs);
    if (disk) { ctx.drawImage(spriteCanvas(disk), Math.round(sp.sx - disk.width / 2), Math.round(sp.sy - disk.height / 2)); return; }
    if (S.render.mode === 'gray') {
      const g = ctx.createRadialGradient(sp.sx, sp.sy, 0, sp.sx, sp.sy, sp.rs);
      const edge = Math.round(255 * Math.pow(1 - S.sun.limb, 1 / 2.2));
      g.addColorStop(0, '#fff');
      g.addColorStop(1, `rgb(${edge},${edge},${edge})`);
      ctx.fillStyle = g;
    } else ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(sp.sx, sp.sy, sp.rs, 0, Math.PI * 2); ctx.fill();
  }

  // ImageData → canvas (кэш, чтобы drawImage учитывал прозрачность)
  const spriteCanvases = new WeakMap();
  function spriteCanvas(img) {
    let c = spriteCanvases.get(img);
    if (!c) {
      c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d').putImageData(img, 0, 0);
      spriteCanvases.set(img, c);
    }
    return c;
  }

  // ───────────────────────── planet shading ─────────────────────────
  // Попиксельно: Ламберт (свет от Солнца) + блик Блинна-Фонга + слабый ambient.
  // Как диск сферы ориентирован на экране (в мировых осях).
  function diskBasis(cam, it) {
    const toCam = norm(sub(cam.c, it.pos));
    if (!cam.fish) {
      // прямолинейная: экранные оси ≈ оси камеры, спроецированные на плоскость, перпендикулярную взгляду
      const X = norm(sub(cam.r, toCam.map(t => t * dot(cam.r, toCam))));
      return { X, Y: cross(toCam, X), Z: toCam };
    }
    // рыбий глаз: экранное «от центра» = рост угла θ, поперёк — поворот вокруг оси камеры
    const rho = Math.hypot(it.x, it.y);
    const cphi = rho > 1e-9 ? it.x / rho : 1, sphi = rho > 1e-9 ? it.y / rho : 0;
    const th = Math.atan2(rho, dot(sub(it.pos, cam.c), cam.f));
    const ct = Math.cos(th), st = Math.sin(th);
    const rhoDir = [0, 1, 2].map(k => cphi * cam.r[k] + sphi * cam.u[k]);
    const eRad = [0, 1, 2].map(k => ct * rhoDir[k] - st * cam.f[k]);
    const eTan = [0, 1, 2].map(k => -sphi * cam.r[k] + cphi * cam.u[k]);
    const X = [0, 1, 2].map(k => cphi * eRad[k] - sphi * eTan[k]);
    const Y = [0, 1, 2].map(k => sphi * eRad[k] + cphi * eTan[k]);
    return { X, Y, Z: cross(X, Y) };
  }

  function drawPlanet(cam, it) {
    const { sx, sy, rs, p } = it;
    const R = S.render;
    const Lw = norm([-it.pos[0], -it.pos[1], -it.pos[2]]); // направление на Солнце (0,0,0)

    if (rs < 1.2) { // точка: яркость по фазе
      const toCam = norm(sub(cam.c, it.pos));
      const phase = (1 + dot(Lw, toCam)) / 2;
      const g = Math.pow(clamp(R.ambient * (1 - R.shadowBlack) + p.albedo * phase, 0, 1), 1 / 2.2);
      if (R.mode === 'contrast' && g <= R.threshold) return;
      const v = R.mode === 'contrast' ? 255 : R.mode === 'dither' ? (g > 0.35 ? 255 : 90) : Math.round(g * 255);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      const s = Math.max(1, rs * 2);
      ctx.fillRect(sx - s / 2, sy - s / 2, s, s);
      return;
    }

    const x0 = Math.max(0, Math.floor(sx - rs - 1)), x1 = Math.min(cam.W, Math.ceil(sx + rs + 1));
    const y0 = Math.max(0, Math.floor(sy - rs - 1)), y1 = Math.min(cam.H, Math.ceil(sy + rs + 1));
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return;

    // Локальный базис диска на экране: X — вправо, Y — вверх, Z — к камере.
    const { X, Y, Z } = diskBasis(cam, it);
    const L0 = dot(Lw, X), L1 = dot(Lw, Y), L2 = dot(Lw, Z);
    const Hv = norm([L0, L1, L2 + 1]);                   // V = (0,0,1): камера смотрит точно на центр диска
    const H0 = Hv[0], H1 = Hv[1], H2 = Hv[2];
    const amb = R.ambient * (1 - R.shadowBlack), alb = p.albedo, spK = R.specular, sh = R.shininess;
    const dither = R.mode === 'dither';
    const contrast = R.mode === 'contrast', thr = R.threshold;
    const inv = 1 / rs;
    // «Контраст»: ширина сглаживания границы (в единицах g) — производная g по пикселю у самого порога.
    // Не больше thr, чтобы абсолютно тёмная точка (g = 0) всегда оставалась чистым чёрным.
    const cBand = Math.min(thr, Math.max(1e-3, 0.45 * Math.pow(Math.pow(thr, 2.2), -0.55) * (alb + 0.2) * inv));

    const img = new ImageData(w, h), d = img.data;
    for (let y = 0; y < h; y++) {
      const dy = (y0 + y + 0.5 - sy) * inv, ny = -dy;
      const row = ((y0 + y) & 7) * 8;
      for (let x = 0; x < w; x++) {
        const dx = (x0 + x + 0.5 - sx) * inv;
        const d2 = dx * dx + dy * dy;
        let cov = rs - Math.sqrt(d2) * rs + 0.5;
        if (cov <= 0) continue;
        if (cov > 1) cov = 1;
        const nz = d2 < 1 ? Math.sqrt(1 - d2) : 0;
        const ndl = dx * L0 + ny * L1 + nz * L2;
        let I = amb;
        if (ndl > 0) {
          I += alb * ndl;
          const ndh = dx * H0 + ny * H1 + nz * H2;
          if (ndh > 0) I += spK * Math.pow(ndh, sh) * Math.min(1, ndl * 4);
        }
        const g = I >= 1 ? 1 : Math.pow(I, 1 / 2.2);
        const o = (y * w + x) * 4;
        if (contrast) {
          // без оттенков, но граница света и тени сглажена примерно на 1 пиксель:
          // ширина перехода — на сколько меняется g при сдвиге на пиксель
          const a = clamp((g - thr) / cBand + 0.5, 0, 1);
          d[o] = d[o + 1] = d[o + 2] = a * 255; d[o + 3] = cov * 255;
        } else if (dither) {
          if (cov < 0.5) continue;
          const v = g > BAYER[row + ((x0 + x) & 7)] ? 255 : 0;
          d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
        } else {
          const v = g * 255;
          d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = cov * 255;
        }
      }
    }
    blit(img, x0, y0);

    if (R.outline > 0) {
      ctx.lineWidth = dpr;
      ctx.strokeStyle = `rgba(255,255,255,${R.outline})`;
      ctx.beginPath(); ctx.arc(sx, sy, rs, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // Затухание дальнего края орбиты: по глубине каждой орбиты от ближней к камере точки (t = 0)
  // до самой дальней (t = 1). До «начала» линия полной яркости, дальше плавно гаснет;
  // сила 1 — самый дальний край исчезает полностью.
  // Орбита ломаной с адаптивным делением: базовые N отрезков делятся пополам, пока середина дуги
  // на экране отходит от прямой больше чем на ~⅓ пикселя (до ×32). Вблизи и в «рыбьем глазе»,
  // где дуга сильно гнётся, отрезков становится много, вдали — остаётся мало.
  const ORBIT_MAX_DEPTH = 5;
  function traceOrbit(cam, f, N, isInside, vis) {
    const out = [];
    const tol = 0.35 * dpr;
    const node = t => { const w = f(t); return { t, w, pr: project(cam, w) }; };
    const emit = (a, b) => {
      if (a.pr.z > NEAR && b.pr.z > NEAR && !isInside(a.w, b.w) && segOk(cam, a.pr, b.pr)) {
        out.push({ type: 'seg', z: (a.pr.z + b.pr.z) / 2, a: a.pr, b: b.pr, vis });
      }
    };
    const split = (a, b, depth) => {
      if (depth < ORBIT_MAX_DEPTH) {
        const aOk = a.pr.z > NEAR, bOk = b.pr.z > NEAR;
        if (aOk || bOk) {
          const m = node((a.t + b.t) / 2);
          let need;
          if (aOk && bOk && m.pr.z > NEAR) {
            const dx = b.pr.sx - a.pr.sx, dy = b.pr.sy - a.pr.sy, L = Math.hypot(dx, dy);
            const ex = m.pr.sx - a.pr.sx, ey = m.pr.sy - a.pr.sy;
            const dev = L > 1e-6 ? Math.abs(ex * dy - ey * dx) / L : Math.hypot(ex, ey);
            need = dev > tol;
          } else need = true;                       // у края видимости — уточняем, где дуга обрывается
          if (need) { split(a, m, depth + 1); split(m, b, depth + 1); return; }
        }
      }
      emit(a, b);
    };
    let a = node(0);
    for (let k = 1; k <= N; k++) {
      const b = node(k / N * Math.PI * 2);
      split(a, b, 0);
      a = b;
    }
    return out;
  }

  function pushOrbit(items, segs) {
    const R = S.render;
    let zMin = Infinity, zMax = -Infinity;
    for (const s of segs) { if (s.z < zMin) zMin = s.z; if (s.z > zMax) zMax = s.z; }
    const span = zMax - zMin;
    for (const s of segs) {
      let fade = 1;
      if (R.orbitFade > 0 && span > 1e-6) {
        const t = (s.z - zMin) / span;
        const start = Math.min(R.orbitFadeStart, 0.99);
        const u = clamp((t - start) / (1 - start), 0, 1);
        fade = 1 - R.orbitFade * u * u * (3 - 2 * u); // smoothstep
      }
      s.fade = fade;
      if (fade > 0.002) items.push(s);
    }
  }

  // радиус системы: самая дальняя точка орбит (с учётом спутников)
  function sceneRadius() {
    let r = S.sun.radius * 4;
    for (const p of S.planets) {
      const moonR = p.moons.reduce((m, q) => Math.max(m, q.a), 0);
      r = Math.max(r, p.a * (1 + clamp(p.e, 0, 0.95)) + moonR);
    }
    return Math.max(20, r);
  }

  function drawStar(s, bits) {
    if (bits) {
      // «Контраст» и «1-бит»: полутонов нет, звезда всегда белая — поэтому тусклость передаём площадью:
      // площадь точки ∝ яркости. Точка меньше пикселя ложится сглаженным краем и выглядит тусклее.
      const side = s.size * Math.sqrt(s.alpha);
      if (side < 0.2 * dpr) return;
      ctx.fillStyle = '#fff';
      if (side <= 2 * dpr) ctx.fillRect(s.sx - side / 2, s.sy - side / 2, side, side);
      else { ctx.beginPath(); ctx.arc(s.sx, s.sy, side / 2, 0, Math.PI * 2); ctx.fill(); }
      return;
    }
    // мельче пикселя — не округляем размер вверх, а гасим яркость пропорционально площади:
    // так дальние звёзды действительно мельче и тусклее ближних, а не одинаковые точки
    const q = Math.max(dpr, s.size);
    const cover = s.size < dpr ? (s.size / dpr) * (s.size / dpr) : 1;
    const a = s.alpha * cover;
    if (a < 0.02) return;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    if (s.size <= 2 * dpr) {
      // позиция с точностью до долей пикселя (без округления): в движении звезда скользит плавно,
      // а не прыгает по целым пикселям — иначе у краёв широкого кадра прыжки сливаются в чёрточки
      ctx.fillRect(s.sx - q / 2, s.sy - q / 2, q, q);
    } else { // крупные близкие звёзды — кружком, в оттенках серого с мягким ореолом
      const R = s.size * 2.2;
      const g = ctx.createRadialGradient(s.sx, s.sy, s.size * 0.3, s.sx, s.sy, R);
      g.addColorStop(0, `rgba(255,255,255,${0.35 * a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(s.sx - R, s.sy - R, 2 * R, 2 * R);
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath(); ctx.arc(s.sx, s.sy, s.size / 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ───────────────────────── frame ─────────────────────────
  function draw() {
    const W = canvas.width, H = canvas.height;
    const R = S.render;
    const bits = R.mode !== 'gray';   // 1-бит или контраст: только чёрное и белое
    const cam = makeCamera(W, H);
    updateParallax(cam, S.render.stars ? clamp(S.render.starParallax || 0, 0, 0.98) : 0);

    ctx.clearRect(0, 0, W, H);

    const items = [];

    // Солнце — всегда в центре сцены
    const sunPr = project(cam, [0, 0, 0]);

    // звёзды: при глубине 0 — на бесконечности (купол), иначе — в объёме вокруг системы,
    // разнесены по расстоянию (логарифмически): ближние крупнее, ярче и сильнее смещаются при движении камеры.
    // Звёзды дальше Солнца рисуются фоном до сияния, ближние — вместе со сценой по глубине.
    const bgStars = [];
    if (R.stars) {
      const n = Math.min(MAX_STARS, R.starCount);
      const deep = R.starDepth > 0;
      const sR = sceneRadius();
      // «Удалённость»: зазор от края системы (самой дальней орбиты) — или от камеры, если она дальше, —
      // до ближнего слоя звёзд, в радиусах системы. Звёзды никогда не попадают внутрь системы
      // (иначе они висят между планетами «как планктон») и всегда окружают камеру.
      // «Глубина»: во сколько раз дальний слой дальше ближнего (до ×500 000)
      const near = Math.max(S.camera.distance, sR) + sR * R.starDist;
      const far = near * Math.pow(10, 0.3 + 2.7 * R.starDepth);
      // «Глубина по виду» — одна настройка: дальние звёзды и мельче, и тусклее ближних
      const cue = clamp(R.starDepthCue, 0, 1);
      // чем дальше всё звёздное поле, тем оно целиком мельче и тусклее (×8 — обычный размер)
      const distScale = Math.pow(8 / Math.max(1, R.starDist), 0.2);
      // диапазон реальных расстояний от камеры до звёзд — для затухания дальних
      const zMin = Math.max(1e-3, near - S.camera.distance), zMax = far + S.camera.distance;
      const zLog = Math.log(zMax / zMin);
      // «Параллакс вращения»: слой звезды повёрнут вслед за камерой (см. updateParallax);
      // 0 — все звёзды неподвижны в мире, как в реальности
      const Q = plxQ;
      for (let i = 0; i < n; i++) {
        const s = STARS[i];
        let sd = s.d;
        if (Q) {
          const M = Q[Math.min(PLX_LAYERS - 1, Math.floor(s.u * PLX_LAYERS))];
          sd = [dot(M[0], s.d), dot(M[1], s.d), dot(M[2], s.d)];
        }
        let sx, sy, z, k = 1;
        if (deep) {
          const dist = near * Math.pow(far / near, s.u);
          const w = [sd[0] * dist, sd[1] * dist, sd[2] * dist];
          let pr;
          if (cam.fish) {
            const v = sub(w, cam.c);
            pr = starFishMap(cam, dot(v, cam.r), dot(v, cam.u), dot(v, cam.f));
          } else pr = project(cam, w);
          if (pr.z <= NEAR) continue;
          sx = pr.sx; sy = pr.sy; z = pr.z;
          // положение по глубине: 0 — ближний слой, 1 — дальний (в логарифмической шкале)
          // слой звезды (0 — ближний, 1 — дальний) по её расстоянию от Солнца
          const t = s.u;
          // «Глубина по виду» (размер): мягко — ближние до ×1.6, дальние до ×0.6 от обычного,
          // чтобы звёзды оставались маленькими точками (яркость — ниже, той же настройкой)
          k = Math.pow(1.6, (1 - 2 * t) * cue) * distScale;
          // плюс настоящая близость к камере: со стороны камеры чуть крупнее, чем за Солнцем
          k *= clamp(Math.pow(dist / z, 0.25 * cue), 0.8, 1.3);
        } else {
          const dz = dot(sd, cam.f);
          if (cam.fish) {
            const q = starFishMap(cam, dot(sd, cam.r), dot(sd, cam.u), dz);
            if (q.z < 0) continue;
            sx = q.sx; sy = q.sy;
          } else {
            if (dz <= 0) continue;
            sx = cam.cx + dot(sd, cam.r) / dz * cam.fpx;
            sy = cam.cy - dot(sd, cam.u) / dz * cam.fpx;
          }
          z = Infinity;
        }
        if (sx < -8 || sy < -8 || sx >= W + 8 || sy >= H + 8) continue;
        // «Тусклость дальних»: яркость падает с реальным расстоянием от камеры (в логарифмической шкале),
        // у самых дальних — до 10% от исходной при максимуме ползунка
        const tz = deep ? clamp(Math.log(z / zMin) / zLog, 0, 1) : 0;
        const fade = 1 - 0.9 * cue * Math.pow(tz, 0.7);
        // ближние — яркие (почти белые), дальние гаснут; раньше потолок яркости был ~0.4,
        // и ближние отличались от дальних лишь размером, а не яркостью
        // «Яркость звёзд» — общий множитель: звёзды не должны спорить с Солнцем и планетами
        const alpha = clamp((0.6 + 0.4 * s.b) * fade * R.starBright, 0, 1);
        const star = { type: 'star', z, sx, sy, size: Math.min(4 * dpr, dpr * (0.7 + 1.3 * s.b) * k), alpha };   // звёзды всегда «маленькие»
        if (z > sunPr.z || !(sunPr.z > 0)) bgStars.push(star); else items.push(star);
      }
    }
    for (const s of bgStars) drawStar(s, bits);
    starsDrawn = bgStars.length + items.filter(i => i.type === 'star').length;
    let sunItem = null;
    if (sunPr.z > NEAR + S.sun.radius * 0.2) {
      sunItem = { type: 'sun', z: sunPr.z - S.sun.radius, sx: sunPr.sx, sy: sunPr.sy, rs: cam.fpx * S.sun.radius / sunPr.z };
      items.push(sunItem);
    }

    // орбиты
    if (R.orbits) {
      S.planets.forEach((p, i) => {
        const vis = i === selected ? Math.max(p.orbit, 0.25) : p.orbit;
        if (vis <= 0) return;
        const here = orbitPoint(p, p.theta);
        const segs = traceOrbit(cam, t => orbitPoint(p, t), ORBIT_SAMPLES,
          (wa, wb) => insideSphere(wa, wb, here, p.radius), vis);
        pushOrbit(items, segs);
      });
    }

    // планеты
    lastPlanets = [];
    S.planets.forEach((p, i) => {
      const pos = orbitPoint(p, p.theta);
      const pr = project(cam, pos);
      if (pr.z <= NEAR + p.radius) return;
      const it = { type: 'planet', z: pr.z - p.radius, pos, p, i, ...pr, rs: cam.fpx * p.radius / pr.z };
      items.push(it);
      lastPlanets.push(it);

      for (const m of p.moons) {
        if (R.orbits && m.showOrbit) {
          const mHere = add3(pos, moonOffset(m, m.theta));
          const segs = traceOrbit(cam, t => add3(pos, moonOffset(m, t)), 96,
            (wa, wb) => insideSphere(wa, wb, mHere, m.radius) || insideSphere(wa, wb, pos, p.radius), 0.18);
          pushOrbit(items, segs);
        }
        const mpos = add3(pos, moonOffset(m, m.theta));
        const mp = project(cam, mpos);
        if (mp.z <= NEAR + m.radius) continue;
        items.push({ type: 'planet', z: mp.z - m.radius, pos: mpos, p: m, i: -1, ...mp, rs: cam.fpx * m.radius / mp.z });
      }
    });

    if (sunItem) drawSunGlow(sunItem);

    // painter's algorithm: дальнее — раньше
    items.sort((a, b) => b.z - a.z);
    ctx.lineCap = 'butt'; // при 240 сегментах стыки без зазоров, а полупрозрачные концы не накладываются
    for (const it of items) {
      if (it.type === 'seg') {
        // vis 0…1: от еле заметной нити до толстой яркой линии
        // яркость: общий множитель «Яркость орбит»
        const v = it.vis;
        const b = Math.min(1, (0.12 + 0.88 * v) * R.orbitBright) * it.fade;
        if (b <= 0) continue;
        ctx.lineWidth = dpr * (0.6 + 4.4 * v * v);
        // яркость = непрозрачность белой сплошной линии: тусклая орбита просвечивает фоном
        ctx.strokeStyle = `rgba(255,255,255,${b})`;
        ctx.beginPath(); ctx.moveTo(it.a.sx, it.a.sy); ctx.lineTo(it.b.sx, it.b.sy); ctx.stroke();
      } else if (it.type === 'star') {
        drawStar(it, bits);
      } else if (it.type === 'sun') {
        ctx.setLineDash([]);
        drawSunDisk(it);
      } else {
        ctx.setLineDash([]);
        drawPlanet(cam, it);
      }
    }
    ctx.setLineDash([]);

    // подписи поверх
    if (R.labels) {
      ctx.font = `${11 * dpr}px ui-monospace, Consolas, monospace`;
      ctx.textBaseline = 'bottom';
      for (const it of lastPlanets) {
        ctx.fillStyle = it.i === selected || bits ? '#fff' : 'rgba(255,255,255,0.55)';
        ctx.fillText(it.p.name, it.sx + Math.max(it.rs, 2 * dpr) + 4 * dpr, it.sy - Math.max(it.rs, 2 * dpr) * 0.6);
      }
    }

    // в 1-бит убираем серые пиксели сглаживания (края линий, кругов, текста);
    // «Контраст» сглаживание сохраняет
    if (R.mode === 'dither') {
      const img = ctx.getImageData(0, 0, W, H), d = img.data;
      // тем же Bayer-растром, что и планеты: серые линии орбит превращаются в растр, а не пропадают
      // непрозрачное (тела) → белое/чёрное; полупрозрачное (линии, края, текст) → белые точки поверх фона
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        const a = d[i + 3];
        if (a === 0) continue;
        const x = p % W, y = (p / W) | 0;
        const t = BAYER[(y & 7) * 8 + (x & 7)];
        const lum = (d[i] + d[i + 1] + d[i + 2]) / 765;
        if (a >= 250) {
          const v = lum > t ? 255 : 0;
          d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
        } else if (lum * a / 255 > t) {
          d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 255;
        } else d[i + 3] = 0;
      }
      ctx.putImageData(img, 0, 0);
    }

    drawGradientUnder(sunItem);    // градиент фона — под сцену, в тот же слой
    applyEdgeFade(W, H);           // объекты и градиент у краёв → прозрачные (остаётся базовый цвет фона)
    drawBackground();
    out.drawImage(layer, 0, 0);

    hud.textContent =
      `f ${S.camera.focal} mm · angle ${fovDeg(S.camera.focal).toFixed(1)}° · D ${S.camera.distance.toFixed(1)}` +
      `${S.time.playing ? '' : ' · PAUSED'}`;
  }

  // ───────────────────────── animation ─────────────────────────
  let lastT = performance.now();
  let drawMs = 0;
  window.solarStats = () => ({ drawMs: +drawMs.toFixed(2), stars: starsDrawn });
  let dollyPhase = 0;
  let camUiTimer = 0, camSaveTimer = 0;
  function tick(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    const A = S.anim;
    if (A.on && !drag) {
      const k = A.speed * dt;
      S.camera.yaw = wrap180(S.camera.yaw + A.yaw * k);
      S.camera.pitch = wrap180(S.camera.pitch + A.pitch * k);
      S.camera.roll = wrap180(S.camera.roll + A.roll * k);
      dollyPhase = (dollyPhase + 2 * Math.PI * k / Math.max(1, A.dollyPeriod)) % (2 * Math.PI);
      camUiTimer += dt;
      camSaveTimer += dt;
      if (camUiTimer > 0.1) { // ползунки камеры — ~10 раз в секунду, не каждый кадр
        camUiTimer = 0;
        camCtl.yaw.refresh(); camCtl.pitch.refresh(); camCtl.roll.refresh();
      }
      if (camSaveTimer > 1) { camSaveTimer = 0; save(); } // реже, чем задержка save(), иначе она не сработает
    }
    if (S.time.playing && S.time.speed > 0) {
      for (const p of S.planets) {
        const e = clamp(p.e, 0, 0.95);
        const n = KEPLER_K * Math.pow(Math.max(0.5, p.a), -1.5) * p.speed;
        // 2-й закон Кеплера: dθ/dt = n (1 + e cosθ)² / (1 − e²)^1.5
        p.theta += n * Math.pow(1 + e * Math.cos(p.theta), 2) / Math.pow(1 - e * e, 1.5) * dt * S.time.speed;
        p.theta %= Math.PI * 2;
        for (const m of p.moons) {
          m.theta = (m.theta + MOON_K * Math.pow(Math.max(0.3, m.a), -1.5) * m.speed * dt * S.time.speed) % (Math.PI * 2);
        }
      }
    }
    const t0 = performance.now();
    draw();
    drawMs = drawMs * 0.9 + (performance.now() - t0) * 0.1;
    requestAnimationFrame(tick);
  }

  // ───────────────────────── UI helpers ─────────────────────────
  const $ = s => document.querySelector(s);
  const hud = $('#hud');

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  const decimals = step => (String(step).split('.')[1] || '').length;

  function slider(parent, { label, min, max, step, get, set, fmt }) {
    const row = el('label', 'ctl');
    const val = el('span', 'ctl-val');
    const input = el('input');
    Object.assign(input, { type: 'range', min, max, step });
    const show = () => { val.textContent = fmt ? fmt(get()) : (+get()).toFixed(decimals(step)); };
    input.addEventListener('input', () => { set(parseFloat(input.value)); show(); save(); });
    row.append(el('span', 'ctl-name', label), val, input);
    parent.append(row);
    const api = { refresh() { input.value = get(); show(); } };
    api.refresh();
    return api;
  }

  function checkbox(parent, label, get, set) {
    const row = el('label', 'chk');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = get();
    input.addEventListener('change', () => { set(input.checked); save(); });
    row.append(input, el('span', null, label));
    parent.append(row);
    return input;
  }

  function select(parent, label, options, get, set) {
    const row = el('label', 'ctl');
    const sel = el('select');
    for (const [v, t] of options) { const o = el('option', null, t); o.value = v; sel.append(o); }
    sel.value = get();
    sel.addEventListener('change', () => { set(sel.value); save(); });
    row.append(el('span', 'ctl-name', label), el('span'));
    sel.style.gridColumn = '1 / -1';
    row.append(sel);
    parent.append(row);
  }

  function colorInput(parent, label, get, set) {
    const row = el('label', 'clr');
    const input = el('input');
    input.type = 'color';
    input.value = get();
    const hex = el('span', 'ctl-val', get());
    input.addEventListener('input', () => { set(input.value); hex.textContent = input.value; save(); });
    row.append(input, el('span', null, label), hex);
    parent.append(row);
  }

  function buildBackground() {
    const bb = $('#bgCtl'); bb.innerHTML = '';
    const B = S.bg;
    colorInput(bb, 'Base color (always)', () => B.solid, v => { B.solid = v; });
    select(bb, 'Gradient overlay', [['none', 'None'], ['radial', 'Radial (from the Sun)'], ['linear', 'Linear (top to bottom)']],
      () => B.type, v => { B.type = v; buildBackground(); });
    if (B.type !== 'none') {
      slider(bb, { label: 'Gradient opacity', min: 0, max: 1, step: 0.01, get: () => B.opacity, set: v => { B.opacity = v; },
        fmt: v => `${Math.round(v * 100)}%` });
    }
    if (B.type === 'radial') {
      colorInput(bb, 'Center (at the Sun)', () => B.radialInner, v => { B.radialInner = v; });
      colorInput(bb, 'Outer color', () => B.radialOuter, v => { B.radialOuter = v; });
      slider(bb, { label: 'Gradient size', min: 0.05, max: 2, step: 0.01, get: () => B.radialSize, set: v => { B.radialSize = v; },
        fmt: v => `${Math.round(v * 100)}% of diagonal` });
      select(bb, 'Falloff', [['inverse', 'Inverse square'], ['linear', 'Linear']],
        () => B.radialFalloff, v => { B.radialFalloff = v; buildBackground(); });
      if (B.radialFalloff !== 'linear') {
        slider(bb, { label: 'Core (full-strength center)', min: 0.01, max: 1, step: 0.01, get: () => B.radialCore, set: v => { B.radialCore = v; },
          fmt: v => `${Math.round(v * 100)}% of radius` });
      }
    } else if (B.type === 'linear') {
      colorInput(bb, 'Top of screen', () => B.linearTop, v => { B.linearTop = v; });
      colorInput(bb, 'Bottom of screen', () => B.linearBottom, v => { B.linearBottom = v; });
    }
  }

  // ───────────────────────── UI ─────────────────────────
  const camCtl = {};
  let planetRefs = [];
  let playBtn = null;

  function buildUI() {
    // камера
    const cb = $('#cameraCtl'); cb.innerHTML = '';
    select(cb, 'Projection', [['rect', 'Normal (rectilinear)'], ['fisheye', 'Fisheye']],
      () => S.camera.projection, v => { S.camera.projection = v; buildUI(); });
    camCtl.focal = slider(cb, {
      label: 'Lens (focal length)', min: 4, max: 400, step: 1,
      get: () => S.camera.focal, set: v => { S.camera.focal = v; },
      fmt: v => `${v} mm · ${fovDeg(v).toFixed(1)}°`,
    });
    const presets = el('div', 'row');
    for (const f of S.camera.projection === 'fisheye' ? [4, 6, 8, 10, 12, 16] : [14, 24, 35, 50, 85, 135, 200]) {
      const b = el('button', 'small', String(f));
      b.title = `${f} mm — angle ${fovDeg(f).toFixed(1)}°`;
      b.onclick = () => { S.camera.focal = f; camCtl.focal.refresh(); save(); };
      presets.append(b);
    }
    cb.append(presets);
    camCtl.distance = slider(cb, {
      label: 'Distance to scene', min: 5, max: 800, step: 0.5,
      get: () => S.camera.distance, set: v => { S.camera.distance = v; },
    });
    camCtl.yaw = slider(cb, {
      label: 'Azimuth', min: -180, max: 180, step: 1,
      get: () => Math.round(S.camera.yaw), set: v => { S.camera.yaw = v; }, fmt: v => `${v}°`,
    });
    camCtl.pitch = slider(cb, {
      label: 'Elevation', min: -180, max: 180, step: 1,
      get: () => Math.round(S.camera.pitch), set: v => { S.camera.pitch = v; }, fmt: v => `${v}°`,
    });
    camCtl.roll = slider(cb, {
      label: 'Roll (frame tilt)', min: -180, max: 180, step: 1,
      get: () => Math.round(S.camera.roll), set: v => { S.camera.roll = v; }, fmt: v => `${v}°`,
    });

    // динамика камеры
    const A = S.anim;
    const ab = $('#animCtl'); ab.innerHTML = '';
    camCtl.animOn = checkbox(ab, 'Camera moves (key C)', () => A.on, v => { A.on = v; });
    const degps = v => v === 0 ? 'still' : `${v > 0 ? '+' : ''}${v}°/s`;
    slider(ab, { label: 'Overall speed', min: 0, max: 5, step: 0.05, get: () => A.speed, set: v => { A.speed = v; }, fmt: v => `×${v.toFixed(2)}` });
    slider(ab, { label: 'Azimuth rotation', min: -90, max: 90, step: 1, get: () => A.yaw, set: v => { A.yaw = v; }, fmt: degps });
    slider(ab, { label: 'Elevation rotation', min: -90, max: 90, step: 1, get: () => A.pitch, set: v => { A.pitch = v; }, fmt: degps });
    slider(ab, { label: 'Roll rotation', min: -90, max: 90, step: 1, get: () => A.roll, set: v => { A.roll = v; }, fmt: degps });
    slider(ab, { label: 'Dolly in/out (amount)', min: 0, max: 0.8, step: 0.01, get: () => A.dolly, set: v => { A.dolly = v; },
      fmt: v => v <= 0 ? 'off' : `±${Math.round(v * 100)}%` });
    slider(ab, { label: 'Dolly period', min: 2, max: 120, step: 1, get: () => A.dollyPeriod, set: v => { A.dollyPeriod = v; }, fmt: v => `${v} s` });

    // солнце
    const sb = $('#sunCtl'); sb.innerHTML = '';
    slider(sb, { label: 'Radius', min: 0.5, max: 20, step: 0.1, get: () => S.sun.radius, set: v => { S.sun.radius = v; } });
    slider(sb, { label: 'Glow', min: 0, max: 2, step: 0.05, get: () => S.sun.glow, set: v => { S.sun.glow = v; } });
    slider(sb, { label: 'Limb darkening', min: 0, max: 1, step: 0.05, get: () => S.sun.limb, set: v => { S.sun.limb = v; } });

    const R = S.render;

    // стиль рендера
    const yb = $('#styleCtl'); yb.innerHTML = '';
    select(yb, 'Style', [['gray', 'Grayscale'], ['dither', '1-bit (dithering)'], ['contrast', 'Contrast (no shades)']],
      () => R.mode, v => { R.mode = v; });
    slider(yb, { label: 'Light threshold (dither / contrast)', min: 0.02, max: 0.95, step: 0.01, get: () => R.threshold, set: v => { R.threshold = v; } });
    checkbox(yb, 'Planet labels', () => R.labels, v => { R.labels = v; });

    // свет и тень
    const lb = $('#lightCtl'); lb.innerHTML = '';
    slider(lb, { label: 'Shadow fill (ambient)', min: 0, max: 0.3, step: 0.005, get: () => R.ambient, set: v => { R.ambient = v; } });
    slider(lb, { label: 'Shadow blackness', min: 0, max: 1, step: 0.01, get: () => R.shadowBlack, set: v => { R.shadowBlack = v; },
      fmt: v => v >= 1 ? '100% · pure black' : `${Math.round(v * 100)}%` });
    slider(lb, { label: 'Highlight strength', min: 0, max: 2, step: 0.05, get: () => R.specular, set: v => { R.specular = v; } });
    slider(lb, { label: 'Highlight sharpness', min: 2, max: 256, step: 1, get: () => R.shininess, set: v => { R.shininess = v; } });
    slider(lb, { label: 'Planet outline', min: 0, max: 0.6, step: 0.01, get: () => R.outline, set: v => { R.outline = v; } });

    // орбиты
    const ob = $('#orbitCtl'); ob.innerHTML = '';
    checkbox(ob, 'Show orbits', () => R.orbits, v => { R.orbits = v; });
    slider(ob, { label: 'Brightness', min: 0, max: 3, step: 0.05, get: () => R.orbitBright, set: v => { R.orbitBright = v; },
      fmt: v => v <= 0 ? 'off' : `×${v.toFixed(2)}` });
    slider(ob, { label: 'Far side fade', min: 0, max: 1, step: 0.01, get: () => R.orbitFade, set: v => { R.orbitFade = v; },
      fmt: v => v <= 0 ? 'off' : v >= 1 ? '100% · vanishes' : `${Math.round(v * 100)}%` });
    slider(ob, { label: 'Fade start', min: 0, max: 0.95, step: 0.01, get: () => R.orbitFadeStart, set: v => { R.orbitFadeStart = v; },
      fmt: v => v <= 0 ? 'right from the near point' : `from ${Math.round(v * 100)}% depth` });

    // звёзды
    const zb = $('#starCtl'); zb.innerHTML = '';
    // «Натуральное небо»: звёзды на бесконечности, двигаются как одна сфера —
    // дальность читается по контрасту с системой, которая при облёте сдвигается в перспективе
    const natRow = el('div', 'row');
    const natBtn = el('button', null, 'Natural sky');
    natBtn.title = 'Stars at infinity, no parallax, same distortion as the scene, 30% brightness, 8000 stars';
    natBtn.onclick = () => {
      Object.assign(R, { stars: true, starDepth: 0, starParallax: 0, starWarp: 1, starBright: 0.3, starCount: 8000 });
      resetParallax(); buildUI(); save();
    };
    natRow.append(natBtn);
    zb.append(natRow);
    checkbox(zb, 'Show stars', () => R.stars, v => { R.stars = v; });
    slider(zb, { label: 'Brightness', min: 0.05, max: 1, step: 0.01, get: () => R.starBright, set: v => { R.starBright = v; },
      fmt: v => `${Math.round(v * 100)}%` });
    slider(zb, { label: 'Count', min: 0, max: MAX_STARS, step: 50, get: () => R.starCount, set: v => { R.starCount = v; },
      fmt: v => String(v) });
    // логарифмическая шкала: равные шаги ползунка — равные «ступени» удалённости
    slider(zb, { label: 'Distance (beyond the system)', min: -1.3, max: 2.3, step: 0.01,
      get: () => Math.log10(R.starDist), set: v => { R.starDist = +Math.pow(10, v).toFixed(2); },
      fmt: v => { const d = Math.pow(10, v); return `×${d < 1 ? d.toFixed(2) : d < 10 ? d.toFixed(1) : Math.round(d)} system radii`; } });
    slider(zb, { label: 'Depth', min: 0, max: 2, step: 0.01, get: () => R.starDepth, set: v => { R.starDepth = v; },
      fmt: v => v <= 0 ? 'flat (at infinity)' : `far ones ×${Math.round(Math.pow(10, 0.3 + 2.7 * v)).toLocaleString('en-US')} farther than near` });
    slider(zb, { label: 'Depth cue (far ones smaller and dimmer)', min: 0, max: 1, step: 0.01, get: () => R.starDepthCue, set: v => { R.starDepthCue = v; },
      fmt: v => v <= 0 ? 'all the same' : `far ones ×${(1 - 0.9 * v).toFixed(2)} brightness, ×${Math.pow(1.6, -v).toFixed(2)} size` });
    slider(zb, { label: 'Rotation parallax (far ones slower)', min: 0, max: 0.98, step: 0.01, get: () => R.starParallax, set: v => { R.starParallax = v; },
      fmt: v => v <= 0 ? 'off — like reality' : `far ones ×${(1 - v).toFixed(2)} speed` });
    slider(zb, { label: 'Fisheye distortion', min: 0, max: 1, step: 0.01, get: () => R.starWarp, set: v => { R.starWarp = v; },
      fmt: v => v <= 0 ? 'minimal' : v >= 1 ? 'same as scene' : `${Math.round(v * 100)}%` });

    // фон
    buildBackground();

    // затухание у краёв
    const E = S.edge;
    const eb = $('#edgeCtl'); eb.innerHTML = '';
    checkbox(eb, 'Enable', () => E.on, v => { E.on = v; });
    slider(eb, { label: 'Band width (fade midpoint)', min: 0.02, max: 1, step: 0.01, get: () => E.width, set: v => { E.width = v; },
      fmt: v => `${Math.round(v * 100)}% to center` });
    slider(eb, { label: 'Softness', min: 0, max: 1, step: 0.01, get: () => E.soft, set: v => { E.soft = v; },
      fmt: v => v <= 0 ? 'hard edge' : v >= 1 ? 'softest' : `${Math.round(v * 100)}%` });
    slider(eb, { label: 'Corner rounding', min: 0, max: 1, step: 0.01, get: () => E.round, set: v => { E.round = v; },
      fmt: v => v <= 0 ? 'square corner' : v >= 1 ? 'wide arc' : `${Math.round(v * 100)}%` });
    slider(eb, { label: 'Strength', min: 0, max: 1, step: 0.01, get: () => E.opacity, set: v => { E.opacity = v; },
      fmt: v => `${Math.round(v * 100)}%` });

    // время
    const tb = $('#timeCtl'); tb.innerHTML = '';
    const row = el('div', 'row');
    playBtn = el('button');
    playBtn.onclick = togglePlay;
    row.append(playBtn);
    tb.append(row);
    updatePlayBtn();
    slider(tb, { label: 'Time speed', min: 0, max: 10, step: 0.1, get: () => S.time.speed, set: v => { S.time.speed = v; }, fmt: v => `×${v.toFixed(1)}` });

    buildPlanets();
  }

  function updatePlayBtn() {
    playBtn.textContent = S.time.playing ? '❚❚ pause' : '▶ play';
    playBtn.classList.toggle('on', !S.time.playing);
  }

  function togglePlay() { S.time.playing = !S.time.playing; updatePlayBtn(); save(); }

  function buildPlanets() {
    const list = $('#planetList'); list.innerHTML = '';
    planetRefs = [];
    S.planets.forEach((p, i) => {
      const card = el('details', 'planet');
      card.open = i === selected;
      card.classList.toggle('selected', i === selected);

      const sum = el('summary');
      const title = el('span');
      const nameSpan = el('span', null, p.name);
      title.append(nameSpan, el('span', 'meta', `a=${p.a}`));
      const del = el('button', 'small', '×');
      del.title = 'Delete planet';
      del.onclick = e => {
        e.preventDefault(); e.stopPropagation();
        S.planets.splice(i, 1);
        if (selected === i) selected = -1; else if (selected > i) selected--;
        buildPlanets(); save();
      };
      sum.append(title, del);
      card.append(sum);

      const nameIn = el('input');
      nameIn.type = 'text'; nameIn.value = p.name;
      nameIn.addEventListener('input', () => { p.name = nameIn.value; nameSpan.textContent = p.name; save(); });
      card.append(nameIn);

      const meta = title.lastChild;
      const refs = [];
      const add = (o) => refs.push(slider(card, o));
      add({ label: 'Semi-major axis a', min: 2, max: 300, step: 0.5, get: () => p.a, set: v => { p.a = v; meta.textContent = `a=${v}`; } });
      add({ label: 'Eccentricity e', min: 0, max: 0.9, step: 0.01, get: () => p.e, set: v => { p.e = v; } });
      add({ label: 'Inclination i', min: -180, max: 180, step: 1, get: () => Math.round(p.inc), set: v => { p.inc = v; }, fmt: v => `${v}°` });
      add({ label: 'Longitude of node Ω', min: -180, max: 180, step: 1, get: () => Math.round(wrap180(p.node)), set: v => { p.node = v; }, fmt: v => `${v}°` });
      add({ label: 'Periapsis ω', min: -180, max: 180, step: 1, get: () => Math.round(wrap180(p.peri)), set: v => { p.peri = v; }, fmt: v => `${v}°` });
      add({ label: 'Planet size', min: 0.1, max: 8, step: 0.05, get: () => p.radius, set: v => { p.radius = v; } });
      add({ label: 'Orbit visibility', min: 0, max: 1, step: 0.01, get: () => p.orbit, set: v => { p.orbit = v; },
        fmt: v => v <= 0 ? 'hidden' : v >= 0.85 ? `${Math.round(v * 100)}% · thick` : `${Math.round(v * 100)}%` });
      add({ label: 'Albedo', min: 0.05, max: 1, step: 0.01, get: () => p.albedo, set: v => { p.albedo = v; } });
      add({ label: 'Speed (× Kepler)', min: 0, max: 5, step: 0.05, get: () => p.speed, set: v => { p.speed = v; } });
      add({ label: 'Position on orbit', min: 0, max: 359, step: 1,
        get: () => Math.round(((p.theta / DEG) % 360 + 360) % 360), set: v => { p.theta = v * DEG; }, fmt: v => `${v}°` });

      const moonBox = el('div', 'moons');
      card.append(moonBox);
      buildMoons(p, moonBox);

      card.addEventListener('toggle', () => {
        if (card.open) {
          selected = i;
          refs.forEach(r => r.refresh());
          list.querySelectorAll('details.planet').forEach((c, j) => {
            if (j !== i) c.open = false;
            c.classList.toggle('selected', j === i);
          });
        } else if (selected === i) {
          selected = -1;
          card.classList.remove('selected');
        }
      });

      planetRefs.push(refs);
      list.append(card);
    });
  }

  function buildMoons(p, box) {
    box.innerHTML = '';
    const head = el('div', 'moons-head');
    head.append(el('span', null, `Moons: ${p.moons.length}`));
    const addBtn = el('button', 'small', '+ moon');
    addBtn.onclick = () => {
      const far = p.moons.reduce((m, q) => Math.max(m, q.a), p.radius * 1.6);
      p.moons.push(Object.assign(moonTemplate(), {
        a: Math.round((far + Math.max(1, p.radius)) * 10) / 10,
        radius: Math.round(Math.max(0.08, p.radius * (0.15 + Math.random() * 0.2)) * 100) / 100,
        inc: Math.round(Math.random() * 20 - 10),
        node: Math.round(Math.random() * 360 - 180),
        theta: Math.random() * Math.PI * 2,
      }));
      buildMoons(p, box); save();
    };
    head.append(addBtn);
    box.append(head);

    p.moons.forEach((m, k) => {
      const mc = el('div', 'moon');
      const top = el('div', 'moon-top');
      top.append(el('span', null, `Moon ${k + 1}`));
      const del = el('button', 'small', '×');
      del.title = 'Delete moon';
      del.onclick = () => { p.moons.splice(k, 1); buildMoons(p, box); save(); };
      top.append(del);
      mc.append(top);
      slider(mc, { label: 'Size', min: 0.03, max: 3, step: 0.01, get: () => m.radius, set: v => { m.radius = v; } });
      slider(mc, { label: 'Distance from planet', min: 0.3, max: 30, step: 0.1, get: () => m.a, set: v => { m.a = v; } });
      slider(mc, { label: 'Inclination', min: -180, max: 180, step: 1, get: () => Math.round(m.inc), set: v => { m.inc = v; }, fmt: v => `${v}°` });
      slider(mc, { label: 'Longitude of node', min: -180, max: 180, step: 1, get: () => Math.round(wrap180(m.node)), set: v => { m.node = v; }, fmt: v => `${v}°` });
      slider(mc, { label: 'Speed', min: 0, max: 5, step: 0.05, get: () => m.speed, set: v => { m.speed = v; } });
      checkbox(mc, 'Show orbit', () => m.showOrbit, v => { m.showOrbit = v; });
      box.append(mc);
    });
  }

  function selectPlanet(i) {
    selected = i;
    const cards = document.querySelectorAll('#planetList details.planet');
    cards.forEach((c, j) => { c.open = j === i; c.classList.toggle('selected', j === i); });
    if (i >= 0 && cards[i]) cards[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  $('#addPlanet').onclick = () => {
    const last = S.planets.reduce((m, p) => Math.max(m, p.a), S.sun.radius * 1.5);
    const rnd = (a, b) => a + Math.random() * (b - a);
    S.planets.push(Object.assign(planetTemplate(), {
      name: `Planet ${S.planets.length + 1}`,
      a: Math.round((last * 1.35 + 4) * 2) / 2,
      e: +rnd(0, 0.15).toFixed(2),
      inc: Math.round(rnd(-15, 15)),
      node: Math.round(rnd(-180, 180)),
      radius: +rnd(0.4, 2).toFixed(2),
      albedo: +rnd(0.6, 1).toFixed(2),
      theta: rnd(0, Math.PI * 2),
    }));
    selected = S.planets.length - 1;
    buildPlanets();
    selectPlanet(selected);
    save();
  };

  $('#savePng').onclick = () => {
    canvas.toBlob(b => download(b, 'solar-system.png'), 'image/png');
  };

  // ── файл настроек .solarSystemArt (внутри — JSON с пометкой формата) ──
  const FILE_EXT = '.solarSystemArt';
  const FILE_FORMAT = 'solarSystemArt';
  let lastFileName = 'solar-system' + FILE_EXT;

  async function saveSettingsFile() {
    const text = JSON.stringify({ format: FILE_FORMAT, version: 1, savedAt: new Date().toISOString(), scene: S }, null, 2);
    const blob = new Blob([text], { type: 'application/json' });
    // окно «Сохранить как» (Chrome/Edge); в остальных браузерах — обычное скачивание
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({
          suggestedName: lastFileName,
          types: [{ description: 'Solar System Art settings', accept: { 'application/json': [FILE_EXT] } }],
        });
        const w = await h.createWritable();
        await w.write(blob); await w.close();
        lastFileName = h.name;
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;   // пользователь закрыл окно
        // иначе (нет доступа, file:// и т. п.) — запасной путь ниже
      }
    }
    download(blob, lastFileName);
  }

  function loadSettingsText(text, name) {
    const raw = JSON.parse(text);
    // свой формат — сцена в поле scene; старый «Экспорт JSON» — сцена целиком
    const scene = raw && raw.format === FILE_FORMAT ? raw.scene : raw;
    if (!scene || typeof scene !== 'object') throw new Error('no scene settings');
    const d = structuredClone(DEFAULTS);
    applyState(d, scene);
    S = d; selected = -1; resetParallax(); buildUI(); save();
    if (name && name.endsWith(FILE_EXT)) lastFileName = name;
  }

  $('#saveFile').onclick = saveSettingsFile;
  $('#openFile').onclick = () => $('#importFile').click();
  $('#importFile').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try { loadSettingsText(await f.text(), f.name); }
    catch (err) { alert('Could not read file: ' + err.message); }
    e.target.value = '';
  };
  // файл можно просто перетащить на окно
  window.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', async e => {
    const f = e.dataTransfer.files[0];
    if (!f) return;
    e.preventDefault();
    try { loadSettingsText(await f.text(), f.name); }
    catch (err) { alert('Could not read file: ' + err.message); }
  });
  // Ctrl+S — сохранить, Ctrl+O — открыть
  window.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (e.code === 'KeyS') { e.preventDefault(); saveSettingsFile(); }
    else if (e.code === 'KeyO') { e.preventDefault(); $('#importFile').click(); }
  });
  $('#resetAll').onclick = () => {
    if (!confirm('Reset the scene to defaults?')) return;
    S = structuredClone(DEFAULTS); S.planets = normalizePlanets(S.planets); selected = -1; resetParallax(); buildUI(); save();
  };

  function download(blob, name) {
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ───────────────────────── mouse ─────────────────────────
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, moved: 0, orbit: e.shiftKey && selected >= 0, roll: e.altKey };
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.orbit && S.planets[selected]) {
      const p = S.planets[selected];
      p.node = wrap180(p.node + dx * 0.5);
      p.inc = clamp(p.inc + dy * 0.5, -180, 180);
      planetRefs[selected]?.forEach(r => r.refresh());
    } else if (drag.roll) {
      S.camera.roll = wrap180(S.camera.roll + dx * 0.3);
      camCtl.roll.refresh();
    } else {
      S.camera.yaw = wrap180(S.camera.yaw - dx * 0.3);
      S.camera.pitch = wrap180(S.camera.pitch + dy * 0.3);
      camCtl.yaw.refresh(); camCtl.pitch.refresh();
    }
    save();
  });
  const endDrag = e => {
    if (!drag) return;
    if (drag.moved < 4) pick(e);
    drag = null;
    canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { drag = null; canvas.classList.remove('dragging'); });

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    S.camera.distance = clamp(S.camera.distance * Math.exp(e.deltaY * 0.0012), 5, 800);
    camCtl.distance.refresh();
    save();
  }, { passive: false });

  function pick(e) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * dpr, y = (e.clientY - rect.top) * dpr;
    let best = null;
    for (const it of lastPlanets) {
      const r = Math.max(it.rs, 10 * dpr);
      if (Math.hypot(it.sx - x, it.sy - y) <= r && (!best || it.z < best.z)) best = it;
    }
    selectPlanet(best ? best.i : -1);
  }

  // F10 — скрыть/показать панель настроек (холст сам подстроится через ResizeObserver)
  const PANEL_KEY = 'solarSystemArt.panelHidden';
  const setPanelHidden = h => {
    document.body.classList.toggle('panel-hidden', h);
    resize();
    try { localStorage.setItem(PANEL_KEY, h ? '1' : '0'); } catch (e) { /* без сохранения */ }
  };
  // на мобильных панель при загрузке всегда закрыта (иначе закрывает почти весь экран), на десктопе — как запомнили
  const isMobile = matchMedia('(pointer: coarse), (max-width: 800px)').matches;
  if (isMobile) document.body.classList.add('panel-hidden');
  else try { if (localStorage.getItem(PANEL_KEY) === '1') document.body.classList.add('panel-hidden'); } catch (e) { /* нет хранилища */ }

  // мобильные: ✕ закрывает панель; свайп от левого края к центру — открывает
  $('#panelClose').addEventListener('click', () => setPanelHidden(true));
  {
    const strip = $('#edgeSwipe');
    let sw = null;
    strip.addEventListener('pointerdown', e => {
      sw = { id: e.pointerId, x: e.clientX, y: e.clientY };
      strip.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    strip.addEventListener('pointermove', e => {
      if (!sw || e.pointerId !== sw.id) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (dx > 40 && dx > Math.abs(dy) * 1.5) { sw = null; setPanelHidden(false); }
    });
    const end = e => { if (sw && e.pointerId === sw.id) sw = null; };
    strip.addEventListener('pointerup', end);
    strip.addEventListener('pointercancel', end);
  }

  window.addEventListener('keydown', e => {
    if (e.code === 'F10' || e.key === 'F10') {
      e.preventDefault();   // иначе браузер активирует строку меню
      if (document.body.classList.contains('panel-hidden') && $('#panel').contains(document.activeElement)) document.activeElement.blur();
      setPanelHidden(!document.body.classList.contains('panel-hidden'));
      return;
    }
    if (e.code === 'Space' && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) {
      e.preventDefault();
      togglePlay();
    }
    if (e.code === 'KeyC' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
      S.anim.on = !S.anim.on;
      if (camCtl.animOn) camCtl.animOn.checked = S.anim.on;
      save();
    }
  });

  // группы панели: запоминаем, какие раскрыты (отдельно от сцены — не попадает в экспорт JSON)
  const GRP_KEY = 'solarSystemArt.panelGroups';
  let grpOpen = {};
  try { grpOpen = JSON.parse(localStorage.getItem(GRP_KEY)) || {}; } catch (e) { grpOpen = {}; }
  document.querySelectorAll('details.grp').forEach(d => {
    const k = d.dataset.key;
    if (k in grpOpen) d.open = !!grpOpen[k];
    d.addEventListener('toggle', () => {
      grpOpen[k] = d.open;
      try { localStorage.setItem(GRP_KEY, JSON.stringify(grpOpen)); } catch (e) { /* без сохранения */ }
    });
  });

  buildUI();
  requestAnimationFrame(tick);
})();
