/* Dioramas 3D de las 8 verticales.
   Un solo renderer (WebGPU si hay adaptador; si no, WebGL) dibuja cada escena y la copia al canvas de su tarjeta,
   así hay un único contexto de GPU para toda la sección. */
(async function () {
  const cards = [...document.querySelectorAll("[data-vertical]")];
  if (!cards.length) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Safari/iOS (WebKit): su WebGPU todavía dibuja bandas grises en las sombras y la transparencia de los
  // dioramas; ahí usamos WebGL, que es estable. Con ?webgpu en la URL se fuerza WebGPU para pruebas.
  const ua = navigator.userAgent || "";
  const isWebKit = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    || (/Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|Android/.test(ua));
  const forceWebGPU = /[?&]webgpu/.test(location.search);

  async function loadThree() {
    if (navigator.gpu && (!isWebKit || forceWebGPU)) {
      try {
        const adapter = await navigator.gpu.requestAdapter();
        if (adapter) return { THREE: await import("./vendor/three.webgpu.js"), webgpu: true };
      } catch (error) {
        console.warn("WebGPU no disponible, se usa WebGL.", error);
      }
    }
    return { THREE: await import("./vendor/three.module.js"), webgpu: false };
  }

  const { THREE, webgpu } = await loadThree();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const UP = V(0, 1, 0);
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  /* ---------- ruido y utilidades ---------- */
  function hash(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct = 5) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let o = 0; o < oct; o += 1) { s += a * noise(x * f, y * f); n += a; a *= 0.5; f *= 2.03; }
    return s / n;
  }
  function ridged(x, y, oct = 4) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let o = 0; o < oct; o += 1) {
      const r = 1 - Math.abs(noise(x * f, y * f) * 2 - 1);
      s += a * r * r; n += a; a *= 0.5; f *= 2.07;
    }
    return s / n;
  }
  function pnoise(u, v, f) {
    const x = u * f, y = v * f;
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const m = (k) => ((k % f) + f) % f;
    const a = hash(m(xi), m(yi)), b = hash(m(xi + 1), m(yi)), c = hash(m(xi), m(yi + 1)), d = hash(m(xi + 1), m(yi + 1));
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function pfbm(u, v, f, oct = 4) {
    let s = 0, a = 0.5, n = 0;
    for (let o = 0; o < oct; o += 1) { s += a * pnoise(u, v, f * (1 << o)); n += a; a *= 0.5; }
    return s / n;
  }
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  let seed = 11;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const range = (a, b) => a + (b - a) * rand();

  /* ---------- texturas procedurales ---------- */
  function canvasTexture(w, h, draw, srgb, repeat) {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    draw(canvas.getContext("2d"), w, h);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    if (repeat) texture.repeat.set(repeat[0], repeat[1]);
    return texture;
  }
  function paint(ctx, w, h, fn) {
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const c = [0, 0, 0];
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        fn(x / w, y / h, x, y, c);
        const i = (y * w + x) * 4;
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  function line(ctx, x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }

  const T = {};
  T.grain = canvasTexture(256, 256, (ctx, w, h) => paint(ctx, w, h, (u, v, x, y, c) => {
    const g = 255 * (0.3 + 0.7 * pfbm(u, v, 8, 5));
    c[0] = c[1] = c[2] = g;
  }), false, [4, 4]);
  T.brushed = canvasTexture(256, 256, (ctx, w, h) => paint(ctx, w, h, (u, v, x, y, c) => {
    const g = 255 * Math.min(1, Math.max(0, 0.5 + 0.38 * (hash(3, y) - 0.5) + 0.22 * (pfbm(u, v, 4, 3) - 0.5)));
    c[0] = c[1] = c[2] = g;
  }), false, [6, 6]);

  function hexPattern(ctx, w, h, bump) {
    const r = 15;
    const hw = Math.sqrt(3) * r;
    ctx.fillStyle = bump ? "#000" : "#b9b1a3";
    ctx.fillRect(0, 0, w, h);
    for (let row = -1; row * 1.5 * r < h + r; row += 1) {
      for (let col = -1; col * hw < w + hw; col += 1) {
        const cx = col * hw + (row % 2 ? hw / 2 : 0) + (hash(col, row) - 0.5) * 3;
        const cy = row * 1.5 * r + (hash(row, col) - 0.5) * 3;
        ctx.beginPath();
        for (let k = 0; k < 6; k += 1) {
          const a = Math.PI / 6 + (k * Math.PI) / 3;
          const rr = r - 1.6 + (hash(col + k, row) - 0.5) * 2;
          ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        ctx.closePath();
        if (bump) {
          const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
          g.addColorStop(0, "#fff");
          g.addColorStop(1, "#6a6a6a");
          ctx.fillStyle = g;
        } else {
          const l = 236 + Math.floor(hash(col, row + 9) * 19);
          ctx.fillStyle = `rgb(${l},${l - 3},${l - 9})`;
        }
        ctx.fill();
      }
    }
  }
  T.salt = canvasTexture(1024, 1024, (ctx, w, h) => hexPattern(ctx, w, h, false), true);
  T.saltBump = canvasTexture(1024, 1024, (ctx, w, h) => hexPattern(ctx, w, h, true), false);

  T.soil = canvasTexture(512, 512, (ctx, w, h) => paint(ctx, w, h, (u, v, x, y, c) => {
    let g = 0.72 + 0.28 * pfbm(u, v, 16, 4);
    if (hash(x, y) > 0.986) g *= 0.5;
    if (hash(y + 3, x) > 0.992) g = Math.min(1, g * 1.3);
    c[0] = 255 * g; c[1] = 247 * g; c[2] = 238 * g;
  }), true, [3, 3]);

  T.sand = canvasTexture(512, 512, (ctx, w, h) => {
    paint(ctx, w, h, (u, v, x, y, c) => {
      const g = 0.8 + 0.2 * pfbm(u, v, 12, 5);
      c[0] = 255 * g; c[1] = 250 * g; c[2] = 242 * g;
    });
    for (let i = 0; i < 900; i += 1) {
      const x = rand() * w, y = rand() * h, r = range(0.6, 2.6);
      ctx.fillStyle = rand() > 0.5 ? "rgba(90,70,55,0.45)" : "rgba(255,250,240,0.6)";
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }, true, [3, 3]);

  T.caneLeaf = canvasTexture(512, 64, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "#3f7f2c");
    g.addColorStop(0.6, "#5f9a35");
    g.addColorStop(0.9, "#9fb24e");
    g.addColorStop(1, "#b5a45a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const edge = ctx.createLinearGradient(0, 0, 0, h);
    edge.addColorStop(0, "rgba(20,50,15,0.45)");
    edge.addColorStop(0.5, "rgba(0,0,0,0)");
    edge.addColorStop(1, "rgba(20,50,15,0.45)");
    ctx.fillStyle = edge; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(220,235,170,0.85)"; ctx.lineWidth = 2.5;
    line(ctx, 0, h / 2, w, h / 2);
    ctx.strokeStyle = "rgba(200,225,150,0.25)"; ctx.lineWidth = 1;
    for (let k = 6; k < h; k += 7) line(ctx, 0, k, w, k);
  }, true);

  function tobaccoPattern(ctx, w, h, bump) {
    if (bump) {
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#b8ab4a");
      g.addColorStop(0.3, "#6e9b38");
      g.addColorStop(0.5, "#5b8c31");
      g.addColorStop(0.7, "#6e9b38");
      g.addColorStop(1, "#b8ab4a");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i += 1) {
        ctx.fillStyle = `rgba(${rand() > 0.5 ? "230,215,120" : "40,80,25"},0.12)`;
        ctx.beginPath(); ctx.arc(rand() * w, rand() * h, range(2, 9), 0, Math.PI * 2); ctx.fill();
      }
    }
    const vein = bump ? "#fff" : "rgba(222,226,160,0.9)";
    ctx.strokeStyle = vein; ctx.lineWidth = bump ? 7 : 5;
    line(ctx, 0, h / 2, w * 0.97, h / 2);
    ctx.lineWidth = bump ? 3 : 2;
    for (let i = 0; i < 11; i += 1) {
      const x = 20 + i * 44;
      [1, -1].forEach((s) => {
        ctx.beginPath();
        ctx.moveTo(x, h / 2);
        ctx.quadraticCurveTo(x + 40, h / 2 - s * 60, x + 88, h / 2 - s * 118);
        ctx.stroke();
      });
    }
  }
  T.tobacco = canvasTexture(512, 256, (ctx, w, h) => tobaccoPattern(ctx, w, h, false), true);
  T.tobaccoBump = canvasTexture(512, 256, (ctx, w, h) => tobaccoPattern(ctx, w, h, true), false);

  T.tiles = canvasTexture(1024, 1024, (ctx, w, h) => {
    const n = 12, s = w / n;
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        const l = 214 + Math.floor(hash(i, j) * 22);
        ctx.fillStyle = `rgb(${l},${l - 4},${l - 10})`;
        ctx.fillRect(i * s, j * s, s, s);
      }
    }
    ctx.strokeStyle = "#8e877c"; ctx.lineWidth = 3;
    for (let k = 0; k <= n; k += 1) { line(ctx, k * s, 0, k * s, h); line(ctx, 0, k * s, w, k * s); }
  }, true);

  function treadPattern(ctx, w, h, bump) {
    ctx.fillStyle = bump ? "#000" : "#4d535b"; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      for (let x = 0; x < w; x += 32) {
        const ox = (y / 32) % 2 ? 16 : 0;
        ctx.save();
        ctx.translate(x + ox + 8, y + 8);
        ctx.rotate(((y / 32) % 2 ? 1 : -1) * 0.8);
        ctx.fillStyle = bump ? "#fff" : "#646b74";
        ctx.fillRect(-9, -2.2, 18, 4.4);
        ctx.restore();
      }
    }
  }
  T.tread = canvasTexture(512, 512, (ctx, w, h) => treadPattern(ctx, w, h, false), true, [2, 2]);
  T.treadBump = canvasTexture(512, 512, (ctx, w, h) => treadPattern(ctx, w, h, true), false, [2, 2]);
  T.stripes = canvasTexture(256, 32, (ctx, w, h) => {
    ctx.fillStyle = "#f2c230"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#16161a";
    for (let x = -h; x < w + h; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + 16, h); ctx.lineTo(x + 16 + h, 0); ctx.lineTo(x + h, 0); ctx.fill();
    }
  }, true, [8, 1]);
  T.belt = canvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = "#1c1e22"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#3a3e45"; ctx.lineWidth = 3;
    for (let x = 0; x < w; x += 16) line(ctx, x, 0, x, h);
  }, true, [10, 1]);

  T.concrete = canvasTexture(256, 256, (ctx, w, h) => {
    paint(ctx, w, h, (u, v, x, y, c) => {
      const g = 0.82 + 0.18 * pfbm(u, v, 8, 5);
      c[0] = 255 * g; c[1] = 252 * g; c[2] = 246 * g;
    });
    for (let i = 0; i < 160; i += 1) {
      ctx.fillStyle = "rgba(80,80,80,0.35)";
      ctx.beginPath(); ctx.arc(rand() * w, rand() * h, range(0.5, 1.4), 0, Math.PI * 2); ctx.fill();
    }
  }, true, [2, 2]);

  const toPx = (x, size) => ((x + 1.17) / 2.34) * size;
  T.blueprint = canvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = "#0a2556"; ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.7);
    glow.addColorStop(0, "rgba(70,130,235,0.35)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(120,170,255,0.2)"; ctx.lineWidth = 1;
    for (let i = 0; i <= w; i += 16) { line(ctx, i, 0, i, h); line(ctx, 0, i, w, i); }
    ctx.strokeStyle = "rgba(150,195,255,0.45)"; ctx.lineWidth = 2;
    for (let i = 0; i <= w; i += 128) { line(ctx, i, 0, i, h); line(ctx, 0, i, w, i); }
    ctx.strokeStyle = "rgba(220,235,255,0.9)"; ctx.lineWidth = 3;
    const bx0 = toPx(-0.38, w), bx1 = toPx(0.68, w), bz0 = toPx(-0.46, h), bz1 = toPx(0.36, h);
    ctx.strokeRect(bx0, bz0, bx1 - bx0, bz1 - bz0);
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.arc(toPx(-0.78, w), toPx(-0.62, h), 1.25 / 2.34 * w, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    const dy = toPx(0.62, h);
    line(ctx, bx0, dy, bx1, dy);
    line(ctx, bx0, dy - 12, bx0, dy + 12);
    line(ctx, bx1, dy - 12, bx1, dy + 12);
    const dx = toPx(0.92, w);
    line(ctx, dx, bz0, dx, bz1);
    line(ctx, dx - 12, bz0, dx + 12, bz0);
    line(ctx, dx - 12, bz1, dx + 12, bz1);
    ctx.strokeRect(w - 250, h - 140, 210, 100);
    for (let k = 0; k < 4; k += 1) line(ctx, w - 240, h - 120 + k * 22, w - 60 - k * 25, h - 120 + k * 22);
  }, true);

  T.solar = canvasTexture(512, 352, (ctx, w, h) => {
    ctx.fillStyle = "#d6dce5"; ctx.fillRect(0, 0, w, h);
    const cols = 10, rows = 6, m = 8, gap = 3;
    const cw = (w - 2 * m - gap * (cols - 1)) / cols;
    const ch = (h - 2 * m - gap * (rows - 1)) / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let k = 0; k < cols; k += 1) {
        const x = m + k * (cw + gap), y = m + r * (ch + gap);
        const g = ctx.createLinearGradient(x, y, x + cw, y + ch);
        g.addColorStop(0, "#123a86");
        g.addColorStop(0.5, "#0a2257");
        g.addColorStop(1, "#1a4aa0");
        ctx.fillStyle = g; ctx.fillRect(x, y, cw, ch);
        ctx.strokeStyle = "rgba(205,214,228,0.8)"; ctx.lineWidth = 1.1;
        [0.25, 0.5, 0.75].forEach((f) => line(ctx, x + cw * f, y, x + cw * f, y + ch));
        ctx.strokeStyle = "rgba(140,165,210,0.22)"; ctx.lineWidth = 0.6;
        for (let f = 1; f < 8; f += 1) line(ctx, x, y + (ch * f) / 8, x + cw, y + (ch * f) / 8);
      }
    }
  }, true);

  T.dataGrid = canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#0c1222"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(80,220,230,0.22)"; ctx.lineWidth = 1;
    for (let i = 0; i <= w; i += 32) { line(ctx, i, 0, i, h); line(ctx, 0, i, w, i); }
    ctx.fillStyle = "rgba(120,240,240,0.6)";
    for (let i = 0; i < 60; i += 1) ctx.fillRect(Math.floor(rand() * 16) * 32 - 1.5, Math.floor(rand() * 16) * 32 - 1.5, 3, 3);
  }, true, [2, 2]);

  T.glow = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, true);

  /* ---------- materiales ---------- */
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const M = {
    plinth: std({ color: 0x1b1a2b, roughness: 0.38, metalness: 0.4, roughnessMap: T.grain }),
    trim: std({ color: 0x000000, emissive: 0x8a4cf0, emissiveIntensity: 2.4 }),
    lip: std({ color: 0x2b1e3f, roughness: 0.32, metalness: 0.45 }),
    steel: std({ color: 0xd7dce3, metalness: 0.92, roughness: 0.3, roughnessMap: T.brushed }),
    darkSteel: std({ color: 0x2a2f37, metalness: 0.85, roughness: 0.36, roughnessMap: T.brushed }),
    titanium: std({ color: 0x3a3f48, metalness: 0.9, roughness: 0.28, roughnessMap: T.brushed }),
    chrome: std({ color: 0xf2f4f7, metalness: 1, roughness: 0.12 }),
    aluminum: std({ color: 0xc9ced6, metalness: 0.9, roughness: 0.32, roughnessMap: T.brushed }),
    white: phys({ color: 0xf3f2ee, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    concrete: std({ color: 0xbdbab3, roughness: 0.9, map: T.concrete, bumpMap: T.concrete, bumpScale: 0.6 }),
    darkGlass: phys({ color: 0x0b1220, roughness: 0.05, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 }),
    glass: phys({ color: 0xa8cdea, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.38, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }),
    warmLight: std({ color: 0xffe2bf, emissive: 0xffb268, emissiveIntensity: 2.2 }),
    cyanLed: std({ color: 0x000000, emissive: 0x41e4ff, emissiveIntensity: 3.2 }),
    violetLed: std({ color: 0x000000, emissive: 0xa77bff, emissiveIntensity: 3.2 }),
    yellow: std({ color: 0xf2b705, roughness: 0.42, metalness: 0.35 }),
    wood: std({ color: 0xbf9156, roughness: 0.7, roughnessMap: T.grain }),
  };
  // Sobre fondo claro los brillos aditivos se pierden: en el tema claro se mezclan normal y con un tono más saturado.
  const themed = [];
  const themedMat = (material, light, dark) => { themed.push({ material, light, dark }); return material; };
  function applyTheme(isDark) {
    themed.forEach(({ material, light, dark }) => {
      Object.entries(isDark ? dark : light).forEach(([key, value]) => {
        if (material[key] && material[key].isColor) material[key].setHex(value);
        else material[key] = value;
      });
      material.needsUpdate = true;
    });
  }
  const glowMat = (color, opacity = 1, lightColor = color, lightOpacity = opacity) => themedMat(new THREE.MeshBasicMaterial({
    color, map: T.glow, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }), { color: lightColor, opacity: lightOpacity, blending: THREE.NormalBlending }, { color, opacity, blending: THREE.AdditiveBlending });

  /* ---------- geometrías ---------- */
  function roundedRect(w, h, r) {
    r = Math.max(0.0005, Math.min(r, w / 2 - 0.0001, h / 2 - 0.0001));
    const s = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }
  // Caja biselada centrada: ancho x, alto y, profundidad z.
  function rbox(w, h, d, b = 0.008, r = 0.01) {
    b = Math.min(b, w / 4, h / 4, d / 4);
    const geo = new THREE.ExtrudeGeometry(roundedRect(w - 2 * b, h - 2 * b, r), {
      depth: Math.max(0.0005, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 6,
    });
    geo.translate(0, 0, -(d - 2 * b) / 2);
    return geo;
  }
  // Losa biselada con esquinas redondeadas en planta; base en y = 0.
  function flatSlab(w, d, h, r = 0.03, b = 0.008) {
    b = Math.min(b, h / 3);
    const geo = new THREE.ExtrudeGeometry(roundedRect(w - 2 * b, d - 2 * b, r), {
      depth: Math.max(0.0005, h - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 10,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, b, 0);
    return geo;
  }
  function mesh(geo, mat, x = 0, y = 0, z = 0, shadow = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }
  function lathe(profile, mat, segs = 32) {
    return mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs), mat);
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3();
  function segmentMatrix(a, b, target) {
    _d.subVectors(b, a);
    const len = _d.length();
    _p.addVectors(a, b).multiplyScalar(0.5);
    _q.setFromUnitVectors(UP, _d.normalize());
    _s.set(1, len, 1);
    return target.compose(_p, _q, _s);
  }
  // Barras instanciadas entre pares de puntos (celosías, andamios, cables).
  function beams(segments, radius, mat, radial = 6) {
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(radius, radius, 1, radial, 1), mat, segments.length);
    segments.forEach(([a, b], i) => im.setMatrixAt(i, segmentMatrix(a, b, _m)));
    im.castShadow = true;
    im.receiveShadow = true;
    return im;
  }
  function setSegment(object, a, b) {
    segmentMatrix(a, b, _m);
    _m.decompose(object.position, object.quaternion, object.scale);
  }
  const SIZE = 2.34;
  const HALF = SIZE / 2;
  const edgeMask = (x, z) => smooth(HALF, HALF - 0.16, Math.max(Math.abs(x), Math.abs(z)));
  function terrain(segs, heightFn, mat, colorFn) {
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = colorFn ? new Float32Array(pos.count * 3) : null;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = 0.004 + heightFn(x, z);
      pos.setY(i, y);
      if (colorFn) {
        colorFn(x, y, z, c);
        colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      }
    }
    if (colors) geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return mesh(geo, mat);
  }
  function pedestal(group) {
    const base = mesh(flatSlab(2.5, 2.5, 0.2, 0.16, 0.03), M.plinth, 0, -0.2, 0, false);
    const trim = mesh(flatSlab(2.53, 2.53, 0.012, 0.17, 0.004), M.trim, 0, -0.17, 0, false);
    const lipShape = roundedRect(2.5, 2.5, 0.16);
    lipShape.holes.push(roundedRect(2.37, 2.37, 0.1));
    const lipGeo = new THREE.ExtrudeGeometry(lipShape, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 10 });
    lipGeo.rotateX(-Math.PI / 2);
    const lip = mesh(lipGeo, M.lip, 0, 0, 0, false);
    group.add(base, trim, lip);
  }
  // Instancias que miran siempre a la cámara (partículas y destellos).
  function billboards(count, color, opacity = 1, lightColor = color, lightOpacity = opacity) {
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glowMat(color, opacity, lightColor, lightOpacity), count);
    im.frustumCulled = false;
    return im;
  }
  function placeBillboard(im, i, pos, size, camera) {
    _s.set(size, size, size);
    im.setMatrixAt(i, _m.compose(pos, camera.quaternion, _s));
  }
  // Balanceo de instancias alrededor de la base de cada planta.
  function swayer() {
    const owners = [];
    const records = [];
    return {
      owner(base, amp, phase) { owners.push({ base: base.clone(), amp, phase, m: new THREE.Matrix4() }); return owners.length - 1; },
      add(im, index, owner) { const initial = new THREE.Matrix4(); im.getMatrixAt(index, initial); records.push({ im, index, owner, initial }); },
      update(t, gain = 1) {
        const tmp = new THREE.Matrix4();
        owners.forEach((o) => {
          const ax = Math.sin(t * 0.9 + o.phase) * o.amp * gain;
          const az = Math.cos(t * 0.7 + o.phase * 1.3) * o.amp * 0.6 * gain;
          o.m.makeTranslation(o.base.x, o.base.y, o.base.z);
          o.m.multiply(tmp.makeRotationFromEuler(new THREE.Euler(az, 0, ax)));
          o.m.multiply(tmp.makeTranslation(-o.base.x, -o.base.y, -o.base.z));
        });
        const dirty = new Set();
        records.forEach((r) => {
          r.im.setMatrixAt(r.index, tmp.multiplyMatrices(owners[r.owner].m, r.initial));
          dirty.add(r.im);
        });
        dirty.forEach((im) => { im.instanceMatrix.needsUpdate = true; });
      },
    };
  }

  /* ---------- 1. Minería ---------- */
  function buildMineria() {
    const g = new THREE.Group();
    pedestal(g);
    const saltMat = std({ map: T.salt, bumpMap: T.saltBump, bumpScale: 2.2, roughness: 0.82 });
    g.add(terrain(80, (x, z) => edgeMask(x, z) * 0.012 * fbm(x * 3 + 5, z * 3), saltMat));

    const rimMat = std({ color: 0xf6f2ea, roughness: 0.7, bumpMap: T.grain, bumpScale: 0.6 });
    const ripple = T.grain.clone();
    ripple.needsUpdate = true;
    ripple.repeat.set(5, 5);
    const waters = [];
    const ponds = [
      { x: -0.55, z: -0.5, h: 0.1, color: 0x2fd0e4 },
      { x: 0.17, z: -0.5, h: 0.08, color: 0x18b4d6 },
      { x: -0.55, z: 0.17, h: 0.065, color: 0x5ee8cf },
      { x: 0.17, z: 0.17, h: 0.05, color: 0x1b9fd0 },
    ];
    ponds.forEach((p) => {
      const w = 0.68, d = 0.6;
      const outer = roundedRect(w, d, 0.07);
      outer.holes.push(roundedRect(w - 0.08, d - 0.08, 0.045));
      const frameGeo = new THREE.ExtrudeGeometry(outer, { depth: p.h, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 10 });
      frameGeo.rotateX(-Math.PI / 2);
      g.add(mesh(frameGeo, rimMat, p.x, 0, p.z));
      const bed = mesh(flatSlab(w - 0.07, d - 0.07, p.h - 0.03, 0.045, 0.004), std({ color: 0xeee7da, roughness: 0.9 }), p.x, 0, p.z);
      g.add(bed);
      const waterMat = phys({
        color: p.color, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04,
        emissive: p.color, emissiveIntensity: 0.32, envMapIntensity: 1.2, bumpMap: ripple, bumpScale: 0.35,
      });
      const water = mesh(new THREE.ShapeGeometry(roundedRect(w - 0.08, d - 0.08, 0.045), 10), waterMat, p.x, p.h - 0.012, p.z, false);
      water.rotation.x = -Math.PI / 2;
      g.add(water);
      waters.push(waterMat);
    });

    const silo = [[0, 0], [0.13, 0], [0.13, 0.02], [0.12, 0.03], [0.12, 0.44], [0.115, 0.48], [0.08, 0.54], [0.03, 0.57], [0, 0.575]];
    const siloMat = phys({ color: 0xe9edf2, metalness: 0.55, roughness: 0.24, clearcoat: 0.6 });
    [[0.82, -0.72], [0.82, -0.36]].forEach(([x, z]) => {
      const s = lathe(silo, siloMat, 40);
      s.position.set(x, 0.004, z);
      g.add(s);
      [0.15, 0.3].forEach((y) => {
        const band = mesh(new THREE.TorusGeometry(0.123, 0.006, 8, 40), M.darkSteel, x, y, z);
        band.rotation.x = Math.PI / 2;
        g.add(band);
      });
    });
    g.add(mesh(rbox(0.36, 0.26, 0.44, 0.012, 0.02), M.white, 0.82, 0.134, 0.2));
    g.add(mesh(rbox(0.37, 0.035, 0.3, 0.006, 0.01), M.darkGlass, 0.82, 0.19, 0.2));
    g.add(mesh(rbox(0.3, 0.02, 0.46, 0.006, 0.01), M.darkSteel, 0.82, 0.27, 0.2));
    const stack = lathe([[0, 0], [0.04, 0], [0.035, 0.75], [0.042, 0.76], [0.042, 0.8], [0, 0.8]], M.aluminum, 24);
    stack.position.set(0.98, 0.004, 0.48);
    g.add(stack);
    const stackBand = mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.05, 24), std({ color: 0xd4492f, roughness: 0.5 }), 0.98, 0.66, 0.48);
    g.add(stackBand);

    const pipeMat = M.chrome;
    [
      [V(0.7, 0.05, -0.72), V(0.62, 0.05, -0.72), V(0.6, 0.12, -0.6), V(0.57, 0.22, -0.45)],
      [V(0.7, 0.05, -0.36), V(0.6, 0.05, -0.3), V(0.58, 0.17, -0.25), V(0.56, 0.17, -0.1)],
      [V(0.64, 0.05, 0.2), V(0.6, 0.08, 0.22), V(0.58, 0.12, 0.25), V(0.56, 0.07, 0.3)],
    ].forEach((pts) => g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.016, 10), pipeMat)));

    const mound = [[0, 0], [0.13, 0], [0.11, 0.04], [0.07, 0.09], [0.02, 0.12], [0, 0.122]];
    [[0.3, 0.86, 1.5], [0.62, 0.92, 1.15], [0.05, 0.95, 0.9], [-0.98, -0.98, 0.9]].forEach(([x, z, s]) => {
      const m = lathe(mound, std({ map: T.salt, bumpMap: T.saltBump, bumpScale: 1.4, roughness: 0.8 }), 24);
      m.position.set(x, 0.004, z);
      m.scale.setScalar(s);
      g.add(m);
    });

    const crystalGeo = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.032, 0), new THREE.Vector2(0.034, 0.13), new THREE.Vector2(0, 0.2)], 6);
    const crystalMat = phys({ color: 0xdffbff, roughness: 0.04, metalness: 0, clearcoat: 1, emissive: 0x6fe6f5, emissiveIntensity: 0.55, flatShading: true });
    const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, 14);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 14; i += 1) {
      dummy.position.set(-0.62 + range(-0.14, 0.14), 0.004, 0.82 + range(-0.1, 0.1));
      dummy.rotation.set(range(-0.55, 0.55), range(0, 6), range(-0.55, 0.55));
      dummy.scale.setScalar(i < 3 ? range(1.5, 1.9) : range(0.7, 1.3));
      dummy.updateMatrix();
      crystals.setMatrixAt(i, dummy.matrix);
    }
    crystals.castShadow = true;
    g.add(crystals);
    const glow = new THREE.PointLight(0x7ff0ff, 0.9, 1.0, 2);
    glow.position.set(-0.62, 0.2, 0.82);
    g.add(glow);
    const halo = mesh(new THREE.PlaneGeometry(0.75, 0.75), glowMat(0x6fe6f5, 0.45, 0x5fd8ea, 0.5), -0.62, 0.012, 0.82, false);
    halo.rotation.x = -Math.PI / 2;
    g.add(halo);
    const floaters = [[-0.7, 0.3, 0.78, 1.1], [-0.54, 0.4, 0.88, 0.8], [-0.62, 0.5, 0.74, 0.6]].map(([x, y, z, sc], i) => {
      const c = new THREE.Mesh(crystalGeo, crystalMat);
      c.position.set(x, y, z);
      c.scale.setScalar(sc);
      c.rotation.z = 0.25 * (i - 1);
      c.castShadow = true;
      g.add(c);
      return { c, y, phase: i * 2.1 };
    });
    return {
      group: g,
      update(t, camera, energy = 0) {
        ripple.offset.set(t * 0.03, t * 0.017);
        waters.forEach((m, i) => { m.emissiveIntensity = 0.3 + (0.1 + 0.08 * energy) * Math.sin(t * 1.3 + i * 1.7); });
        floaters.forEach(({ c, y, phase }) => {
          c.position.y = y + Math.sin(t * 0.9 + phase) * 0.035;
          c.rotation.y = t * 0.45 + phase;
        });
        glow.intensity = 0.9 + 0.25 * Math.sin(t * 1.6);
      },
    };
  }

  /* ---------- 2. Agro ---------- */
  function bladeGeometry(segs = 16) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const w = 0.05 * Math.pow(1 - t, 0.75) * Math.min(1, t * 7 + 0.3);
      const y = 0.5 * t - 0.78 * t * t;
      for (let j = 0; j <= 2; j += 1) {
        const s = j - 1;
        pos.push(t, y + (s === 0 ? 0.012 * (1 - t) : 0), s * w);
        uv.push(t, j / 2);
      }
    }
    for (let i = 0; i < segs; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        const a = i * 3 + j, b = a + 1, c = a + 3, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  function broadLeafGeometry(su = 18, sv = 10) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= su; i += 1) {
      const u = i / su;
      const half = 0.34 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.94 + 0.04)), 0.8) * (1 - 0.2 * u);
      for (let j = 0; j <= sv; j += 1) {
        const v = (j / sv) * 2 - 1;
        const y = 0.24 * u - 0.42 * u * u + 0.55 * v * v * half + 0.02 * Math.sin(u * 20) * v * v;
        pos.push(u, y, v * half);
        uv.push(u, (v + 1) / 2);
      }
    }
    for (let i = 0; i < su; i += 1) {
      for (let j = 0; j < sv; j += 1) {
        const a = i * (sv + 1) + j, b = a + 1, c = a + sv + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  function buildAgro() {
    const g = new THREE.Group();
    pedestal(g);
    const furrow = (z) => 0.5 + 0.5 * Math.cos((z / 0.24) * Math.PI * 2);
    const hA = (x, z) => edgeMask(x, z) * (0.03 + 0.045 * furrow(z) + 0.012 * fbm(x * 6, z * 6));
    const dark = new THREE.Color(0x3a2415), light = new THREE.Color(0x7a5434);
    g.add(terrain(140, hA, std({ map: T.soil, bumpMap: T.soil, bumpScale: 3, roughness: 0.96, vertexColors: true }), (x, y, z, c) => {
      c.copy(dark).lerp(light, furrow(z) * 0.8 + 0.2 * fbm(x * 9, z * 9));
    }));

    const sway = swayer();
    const stalkGeo = new THREE.CylinderGeometry(0.019, 0.022, 1, 12, 1);
    const nodeGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.014, 12, 1);
    const stalkCount = 18, segN = 8;
    const stalks = new THREE.InstancedMesh(stalkGeo, std({ roughness: 0.45, metalness: 0.05 }), stalkCount * segN);
    const nodes = new THREE.InstancedMesh(nodeGeo, std({ color: 0x6a7a33, roughness: 0.6 }), stalkCount * segN);
    const leaves = new THREE.InstancedMesh(bladeGeometry(), std({ map: T.caneLeaf, side: THREE.DoubleSide, roughness: 0.55 }), stalkCount * 9);
    const segColors = [0xb9c45a, 0xa6b84f, 0x9c8a4e, 0x8f6c58];
    let si = 0, li = 0;
    const ridges = [-0.48, -0.24, 0, 0.24, 0.48];
    for (let s = 0; s < stalkCount; s += 1) {
      const z = ridges[s % ridges.length] + range(-0.03, 0.03);
      const x = range(-0.98, -0.2);
      const base = V(x, hA(x, z) + 0.004, z);
      const H = range(0.95, 1.35);
      const segLen = H / segN;
      const qd = new THREE.Quaternion().setFromEuler(new THREE.Euler(range(-0.12, 0.12), 0, range(-0.12, 0.12)));
      const dir = UP.clone().applyQuaternion(qd);
      const owner = sway.owner(base, 0.035, rand() * 6);
      for (let k = 0; k < segN; k += 1) {
        const p = base.clone().addScaledVector(dir, (k + 0.5) * segLen);
        stalks.setMatrixAt(si, _m.compose(p, qd, _s.set(1, segLen, 1)));
        stalks.setColorAt(si, new THREE.Color(segColors[Math.min(3, Math.floor((1 - k / segN) * 2.2 + rand() * 0.8))]));
        const n = base.clone().addScaledVector(dir, (k + 1) * segLen);
        nodes.setMatrixAt(si, _m.compose(n, qd, _s.set(1, 1, 1)));
        sway.add(stalks, si, owner);
        sway.add(nodes, si, owner);
        si += 1;
      }
      for (let k = 0; k < 9; k += 1) {
        const level = k < 7 ? 0.42 + k * 0.08 : 0.98;
        const p = base.clone().addScaledVector(dir, H * level);
        const yaw = k * 2.4 + rand() * 0.6;
        const pitch = k < 7 ? range(0.1, 0.5) : range(0.7, 1.0);
        const q = qd.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(range(-0.4, 0.4), yaw, pitch, "YZX")));
        const L = k < 7 ? range(0.5, 0.72) : range(0.35, 0.5);
        leaves.setMatrixAt(li, _m.compose(p, q, _s.set(L, L, L)));
        leaves.setColorAt(li, new THREE.Color(k < 2 ? 0xd8c48a : 0xffffff));
        sway.add(leaves, li, owner);
        li += 1;
      }
    }
    [stalks, nodes, leaves].forEach((m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); });

    const leafGeo = broadLeafGeometry();
    const tobaccoMat = std({ map: T.tobacco, bumpMap: T.tobaccoBump, bumpScale: 2.5, side: THREE.DoubleSide, roughness: 0.62 });
    const plants = [[0.36, -0.48], [0.78, -0.24], [0.36, 0], [0.8, 0.24], [0.4, 0.48], [0.82, -0.72], [0.4, -0.96 + 0.24]];
    const perPlant = 11;
    const tLeaves = new THREE.InstancedMesh(leafGeo, tobaccoMat, plants.length * perPlant);
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.018, 1, 10), std({ color: 0x7f9e4a, roughness: 0.6 }), plants.length);
    const flowerGeo = new THREE.LatheGeometry([[0, 0], [0.006, 0], [0.007, 0.03], [0.017, 0.045], [0.019, 0.052]].map(([r, y]) => new THREE.Vector2(r, y)), 10);
    const flowers = new THREE.InstancedMesh(flowerGeo, std({ color: 0xf08fb8, roughness: 0.5, emissive: 0x7a2d4d, emissiveIntensity: 0.2 }), plants.length * 6);
    let ti = 0, fi = 0;
    plants.forEach(([x, z], pIndex) => {
      const base = V(x, hA(x, z) + 0.004, z);
      const H = range(0.42, 0.56);
      const owner = sway.owner(base, 0.02, rand() * 6);
      stems.setMatrixAt(pIndex, _m.compose(base.clone().setY(base.y + H / 2), _q.identity(), _s.set(1, H, 1)));
      sway.add(stems, pIndex, owner);
      for (let k = 0; k < perPlant; k += 1) {
        const f = k / perPlant;
        const p = base.clone().setY(base.y + 0.03 + f * H * 0.86);
        const L = 0.44 * (1 - f * 0.62);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(range(-0.2, 0.2), k * 2.399, 0.35 + f * 0.5, "YZX"));
        tLeaves.setMatrixAt(ti, _m.compose(p, q, _s.set(L, L, L)));
        tLeaves.setColorAt(ti, new THREE.Color().lerpColors(new THREE.Color(0xf2dc8a), new THREE.Color(0xffffff), Math.min(1, f * 2)));
        sway.add(tLeaves, ti, owner);
        ti += 1;
      }
      for (let k = 0; k < 6; k += 1) {
        const p = base.clone().add(V(range(-0.03, 0.03), H + range(0, 0.04), range(-0.03, 0.03)));
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(range(-0.6, 0.6), 0, range(-0.6, 0.6)));
        flowers.setMatrixAt(fi, _m.compose(p, q, _s.set(1, 1, 1)));
        sway.add(flowers, fi, owner);
        fi += 1;
      }
    });
    [tLeaves, stems, flowers].forEach((m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); });
    return { group: g, update: (t, camera, energy = 0) => sway.update(t, 1 + 0.9 * energy) };
  }

  /* ---------- 3. Turismo ---------- */
  function carShape(L, H, nose) {
    const s = new THREE.Shape();
    s.moveTo(-L / 2 + 0.02, 0.012);
    if (nose) {
      s.lineTo(L / 2 - 0.035, 0.012);
      s.quadraticCurveTo(L / 2, 0.012, L / 2, 0.045);
      s.quadraticCurveTo(L / 2 - 0.004, H, L / 2 - 0.07, H);
    } else {
      s.lineTo(L / 2 - 0.02, 0.012);
      s.quadraticCurveTo(L / 2, 0.012, L / 2, 0.032);
      s.lineTo(L / 2, H - 0.02);
      s.quadraticCurveTo(L / 2, H, L / 2 - 0.02, H);
    }
    s.lineTo(-L / 2 + 0.02, H);
    s.quadraticCurveTo(-L / 2, H, -L / 2, H - 0.02);
    s.lineTo(-L / 2, 0.032);
    s.quadraticCurveTo(-L / 2, 0.012, -L / 2 + 0.02, 0.012);
    return s;
  }
  function trainCar(nose) {
    const car = new THREE.Group();
    const L = 0.34, H = 0.1, W = 0.088, b = 0.007;
    const bodyGeo = new THREE.ExtrudeGeometry(carShape(L, H, nose), { depth: W - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.6, bevelSegments: 3, curveSegments: 12 });
    bodyGeo.translate(0, 0, -(W - 2 * b) / 2);
    car.add(mesh(bodyGeo, phys({ color: 0xf6f4ef, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 })));
    const stripeGeo = new THREE.ExtrudeGeometry(carShape(L * 0.99, 0.036, false), { depth: W + 0.003, bevelEnabled: false });
    stripeGeo.translate(0, 0.008, -(W + 0.003) / 2);
    car.add(mesh(stripeGeo, phys({ color: 0xe8662a, roughness: 0.3, clearcoat: 0.8 })));
    car.add(mesh(rbox(L * (nose ? 0.62 : 0.84), 0.034, W + 0.003, 0.004, 0.008), M.darkGlass, nose ? -0.04 : 0, 0.07, 0));
    car.add(mesh(rbox(L * 0.66, 0.008, W * 0.78, 0.002, 0.004), phys({ map: T.solar, roughness: 0.15, metalness: 0.4, clearcoat: 1 }), -0.02, H + 0.012, 0));
    car.add(mesh(rbox(L * 0.85, 0.025, W * 0.8, 0.004, 0.004), M.darkSteel, 0, 0.005, 0));
    if (nose) {
      [-0.026, 0.026].forEach((z) => {
        car.add(mesh(new THREE.SphereGeometry(0.008, 12, 10), std({ color: 0xfff3d8, emissive: 0xffd08a, emissiveIntensity: 4 }), L / 2 - 0.002, 0.036, z, false));
      });
      const windshield = mesh(rbox(0.03, 0.05, W * 0.86, 0.004, 0.008), M.darkGlass, L / 2 - 0.05, 0.075, 0);
      windshield.rotation.z = -0.75;
      car.add(windshield);
      const beam = mesh(new THREE.PlaneGeometry(0.24, 0.07), glowMat(0xffd59a, 0.35), L / 2 + 0.1, 0.04, 0, false);
      beam.rotation.x = -Math.PI / 2;
      car.add(beam);
    }
    return car;
  }
  function buildTurismo() {
    const g = new THREE.Group();
    pedestal(g);
    const railZ = (x) => 0.6 + 0.16 * Math.sin(x * 1.9 + 0.4);
    const gauss = (dx, dz, s) => Math.exp(-(dx * dx + dz * dz) / (2 * s * s));
    const hT = (x, z) => {
      const back = smooth(railZ(x) - 0.13, railZ(x) - 0.6, z);
      const peaks = 0.58 * gauss(x + 0.42, z + 0.5, 0.27) + 0.47 * gauss(x - 0.4, z + 0.68, 0.25)
        + 0.3 * gauss(x - 0.02, z + 0.05, 0.2) + 0.36 * gauss(x + 0.95, z + 0.88, 0.22) + 0.33 * gauss(x - 0.98, z + 0.05, 0.22)
        + 0.2 * gauss(x + 0.62, z - 0.12, 0.18) + 0.16 * gauss(x - 0.62, z - 0.22, 0.17);
      const detail = ridged(x * 2.4 + 4, z * 2.4, 5);
      const mountain = (peaks * (0.58 + 0.72 * detail) + 0.03 * fbm(x * 7, z * 7)) * back;
      return edgeMask(x, z) * Math.max(0.022 + 0.006 * fbm(x * 12, z * 12), mountain);
    };
    const strata = [0xb4532f, 0xd9a24a, 0x8e3a2b, 0xe8d7b5, 0xc8743f, 0x9a7ab6, 0xa8452c, 0x7f8a64].map((h) => new THREE.Color(h));
    const gravel = new THREE.Color(0xc8b38f);
    const terrainMesh = terrain(190, hT, std({ vertexColors: true, roughness: 0.92, bumpMap: T.grain, bumpScale: 2.2 }), (x, y, z, c) => {
      const s = y * 2.1 + x * 0.16 - z * 0.08 + 0.05 * fbm(x * 2 + 3, z * 2);
      const f = (((s % 1) + 1) % 1) * strata.length;
      const i = Math.floor(f);
      c.copy(strata[i]).lerp(strata[(i + 1) % strata.length], smooth(0.55, 1, f - i));
      c.lerp(gravel, 1 - smooth(0.03, 0.07, y));
      c.multiplyScalar(0.9 + 0.16 * fbm(x * 10, z * 10));
    });
    g.add(terrainMesh);

    const pts = [];
    for (let x = -1.1; x <= 1.1001; x += 0.05) pts.push(V(x, hT(x, railZ(x)) + 0.006, railZ(x)));
    const track = new THREE.CatmullRomCurve3(pts);
    const ballastPos = [], ballastIdx = [];
    const samples = 120;
    for (let i = 0; i <= samples; i += 1) {
      const u = i / samples;
      const p = track.getPointAt(u), tg = track.getTangentAt(u);
      const side = V(-tg.z, 0, tg.x).normalize();
      [-0.085, -0.06, 0.06, 0.085].forEach((o, k) => {
        const q = p.clone().addScaledVector(side, o);
        ballastPos.push(q.x, q.y + (k === 0 || k === 3 ? -0.006 : 0.004), q.z);
      });
      if (i < samples) {
        const a = i * 4;
        for (let k = 0; k < 3; k += 1) ballastIdx.push(a + k, a + k + 4, a + k + 1, a + k + 1, a + k + 4, a + k + 5);
      }
    }
    const ballastGeo = new THREE.BufferGeometry();
    ballastGeo.setAttribute("position", new THREE.Float32BufferAttribute(ballastPos, 3));
    ballastGeo.setIndex(ballastIdx);
    ballastGeo.computeVertexNormals();
    g.add(mesh(ballastGeo, std({ color: 0x8a8279, roughness: 1, bumpMap: T.grain, bumpScale: 2 }), 0, 0, 0, false));
    const sleeperCount = 62;
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.008, 0.02), std({ color: 0x4a3626, roughness: 0.85 }), sleeperCount);
    for (let i = 0; i < sleeperCount; i += 1) {
      const u = i / (sleeperCount - 1);
      const p = track.getPointAt(u), tg = track.getTangentAt(u);
      const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-tg.z, tg.x) + Math.PI / 2);
      sleepers.setMatrixAt(i, _m.compose(p.clone().setY(p.y + 0.006), q, _s.set(1, 1, 1)));
    }
    sleepers.receiveShadow = true;
    g.add(sleepers);
    [-0.036, 0.036].forEach((o) => {
      const rail = [];
      for (let i = 0; i <= 60; i += 1) {
        const u = i / 60;
        const p = track.getPointAt(u), tg = track.getTangentAt(u);
        rail.push(p.clone().addScaledVector(V(-tg.z, 0, tg.x).normalize(), o).setY(p.y + 0.014));
      }
      g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 160, 0.005, 6), M.chrome, 0, 0, 0, false));
    });

    const cactusMat = std({ color: 0x506d3b, roughness: 0.75, bumpMap: T.grain, bumpScale: 1 });
    [[-0.7, 0.95], [-0.2, 0.98], [0.55, 0.98], [0.95, 0.84], [-1.0, 0.82], [0.2, 0.92]].forEach(([x, z], i) => {
      const H = 0.12 + (i % 3) * 0.04;
      const y0 = hT(x, z);
      const trunk = lathe([[0, 0], [0.016, 0], [0.018, H * 0.9], [0.012, H], [0, H + 0.004]], cactusMat, 10);
      trunk.position.set(x, y0, z);
      g.add(trunk);
      if (i % 2 === 0) {
        const arm = new THREE.CatmullRomCurve3([V(x, y0 + H * 0.45, z), V(x + 0.035, y0 + H * 0.47, z), V(x + 0.045, y0 + H * 0.75, z)]);
        g.add(mesh(new THREE.TubeGeometry(arm, 10, 0.01, 8), cactusMat));
      }
    });

    const lead = trainCar(true), tail = trainCar(true);
    lead.scale.setScalar(1.4);
    tail.scale.setScalar(1.4);
    g.add(lead, tail);
    const length = track.getLength();
    const place = (car, u) => {
      const p = track.getPointAt(u), tg = track.getTangentAt(u);
      car.position.set(p.x, p.y + 0.014, p.z);
      car.rotation.y = Math.atan2(-tg.z, tg.x);
    };
    const update = (t) => {
      const u = 0.18 + 0.64 * (0.5 - 0.5 * Math.cos(t * 0.22));
      place(lead, u);
      place(tail, Math.max(0, u - 0.5 / length));
      tail.rotation.y += Math.PI;
    };
    update(1.2);
    return { group: g, update };
  }

  /* ---------- 4. Comercio ---------- */
  function buildComercio() {
    const g = new THREE.Group();
    pedestal(g);
    g.add(terrain(4, () => 0, std({ map: T.tiles, roughness: 0.55, roughnessMap: T.grain })));
    const P = V(-0.1, 0, -0.12);
    g.add(mesh(flatSlab(1.28, 0.98, 0.06, 0.04, 0.012), phys({ color: 0xeae6df, roughness: 0.35, clearcoat: 0.4 }), P.x, 0.004, P.z));
    g.add(mesh(flatSlab(1.5, 1.18, 0.07, 0.05, 0.014), phys({ color: 0xe4e7ec, metalness: 0.75, roughness: 0.26, clearcoat: 0.5 }), P.x, 0.64, P.z));
    g.add(mesh(rbox(0.96, 0.03, 0.012, 0.004, 0.008), M.violetLed, P.x, 0.675, P.z + 0.592, false));
    [[-0.6, -0.45], [0.6, -0.45], [-0.6, 0.45], [0.6, 0.45]].forEach(([x, z]) => {
      g.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.58, 16), M.aluminum, P.x + x, 0.35, P.z + z));
    });
    const glassH = 0.56;
    const front = mesh(new THREE.PlaneGeometry(1.18, glassH), M.glass, P.x, 0.345, P.z + 0.46, false);
    const left = mesh(new THREE.PlaneGeometry(0.9, glassH), M.glass, P.x - 0.6, 0.345, P.z, false);
    left.rotation.y = Math.PI / 2;
    const right = left.clone();
    right.position.x = P.x + 0.6;
    g.add(front, left, right);
    const mullions = [];
    for (let x = -0.56; x <= 0.561; x += 0.14) mullions.push([V(P.x + x, 0.066, P.z + 0.465), V(P.x + x, 0.63, P.z + 0.465)]);
    for (let z = -0.42; z <= 0.421; z += 0.14) {
      mullions.push([V(P.x - 0.605, 0.066, P.z + z), V(P.x - 0.605, 0.63, P.z + z)]);
      mullions.push([V(P.x + 0.605, 0.066, P.z + z), V(P.x + 0.605, 0.63, P.z + z)]);
    }
    g.add(beams(mullions, 0.005, std({ color: 0x8e96a1, metalness: 0.9, roughness: 0.3 })));
    g.add(mesh(rbox(1.16, 0.56, 0.03, 0.006, 0.01), std({ color: 0xf4e3cf, emissive: 0xffa95a, emissiveIntensity: 1.1, roughness: 0.6 }), P.x, 0.345, P.z - 0.43));
    [0.2, 0.33, 0.46].forEach((y) => g.add(mesh(rbox(0.92, 0.012, 0.09, 0.003, 0.004), M.wood, P.x, y, P.z - 0.37)));
    const goods = new THREE.InstancedMesh(rbox(0.05, 0.07, 0.05, 0.006, 0.01), std({ roughness: 0.4 }), 27);
    const palette = [0x7b37e5, 0xe8662a, 0x2fb6c4, 0xf2c230, 0xf4f1ea, 0x3a3f48];
    let gi = 0;
    [0.2, 0.33, 0.46].forEach((y) => {
      for (let k = 0; k < 9; k += 1) {
        goods.setMatrixAt(gi, _m.compose(V(P.x - 0.4 + k * 0.1, y + 0.042, P.z - 0.37), _q.identity(), _s.set(1, range(0.7, 1.15), 1)));
        goods.setColorAt(gi, new THREE.Color(palette[(k + Math.floor(y * 10)) % palette.length]));
        gi += 1;
      }
    });
    goods.castShadow = true;
    g.add(goods);
    g.add(mesh(rbox(0.46, 0.14, 0.16, 0.01, 0.02), M.white, P.x + 0.12, 0.135, P.z + 0.12));
    g.add(mesh(rbox(0.48, 0.016, 0.18, 0.004, 0.02), M.wood, P.x + 0.12, 0.212, P.z + 0.12));
    [-0.3, 0, 0.3].forEach((x) => {
      g.add(mesh(new THREE.SphereGeometry(0.03, 16, 12), M.warmLight, P.x + x, 0.5, P.z, false));
      g.add(beams([[V(P.x + x, 0.53, P.z), V(P.x + x, 0.64, P.z)]], 0.0025, M.darkSteel));
    });
    const inner = new THREE.PointLight(0xffb46b, 3.2, 1.8, 2);
    inner.position.set(P.x, 0.45, P.z);
    g.add(inner);

    const cardMat = themedMat(
      phys({ color: 0xffffff, roughness: 0.12, transparent: true, opacity: 0.62, clearcoat: 1, emissive: 0xd9ccff, emissiveIntensity: 0.12, depthWrite: false }),
      { color: 0xe4dbff, opacity: 0.92, emissiveIntensity: 0.04 },
      { color: 0xffffff, opacity: 0.62, emissiveIntensity: 0.12 },
    );
    const lineMat = themedMat(
      std({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 }),
      { color: 0x5d5383, emissiveIntensity: 0 },
      { color: 0xffffff, emissiveIntensity: 0.6 },
    );
    const cards3d = [];
    [[-0.78, 0.98, -0.46], [0.48, 1.08, -0.5], [0.82, 0.86, 0.3], [-0.6, 1.12, 0.3], [0.06, 1.24, 0.04]].forEach(([x, y, z], i) => {
      const card = new THREE.Group();
      card.add(mesh(rbox(0.3, 0.18, 0.012, 0.004, 0.026), cardMat, 0, 0, 0, false));
      const accent = [M.violetLed, M.cyanLed][i % 2];
      card.add(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.006, 20), accent, -0.09, 0.035, 0.008, false).rotateX(Math.PI / 2));
      [0.045, 0.012, -0.03, -0.06].forEach((yy, k) => {
        card.add(mesh(rbox(k < 2 ? 0.12 : 0.22, 0.012, 0.004, 0.002, 0.004), k === 0 ? accent : lineMat, k < 2 ? 0.03 : -0.0, yy, 0.008, false));
      });
      card.position.set(x, y, z);
      card.rotation.set(-0.18, 0.62, 0);
      g.add(card);
      cards3d.push({ card, y, phase: i * 1.3 });
    });

    const nodesPos = [[-0.98, 0.78], [0.98, 0.74], [0.98, -0.9], [-0.98, -0.92], [0.2, 0.98]];
    const arcs = [];
    nodesPos.forEach(([x, z], i) => {
      g.add(lathe([[0, 0], [0.06, 0], [0.065, 0.02], [0.05, 0.08], [0.04, 0.1], [0, 0.1]], M.aluminum, 28).translateX(x).translateZ(z));
      g.add(mesh(new THREE.IcosahedronGeometry(0.052, 2), phys({ color: 0xffe6b8, emissive: i % 2 ? 0xa77bff : 0xffa94d, emissiveIntensity: 1.4, roughness: 0.1, clearcoat: 1 }), x, 0.16, z, false));
      const a = V(P.x, 0.72, P.z), b = V(x, 0.2, z);
      const c = a.clone().add(b).multiplyScalar(0.5).setY(1.18);
      const curve = new THREE.QuadraticBezierCurve3(a, c, b);
      g.add(mesh(new THREE.TubeGeometry(curve, 60, 0.0055, 8), std({ color: 0x000000, emissive: 0x8f72ff, emissiveIntensity: 1.2, transparent: true, opacity: 0.75 }), 0, 0, 0, false));
      arcs.push(curve);
    });
    const pulses = billboards(arcs.length * 3, 0xff9a3a, 1, 0xf2701c, 0.95);
    g.add(pulses);
    const tmp = new THREE.Vector3();
    return {
      group: g,
      update(t, camera) {
        cards3d.forEach(({ card, y, phase }) => { card.position.y = y + Math.sin(t * 1.1 + phase) * 0.03; });
        arcs.forEach((curve, i) => {
          for (let k = 0; k < 3; k += 1) {
            const u = (((t * 0.32 + i * 0.21 - k * 0.025) % 1) + 1) % 1;
            curve.getPoint(u, tmp);
            placeBillboard(pulses, i * 3 + k, tmp, 0.1 - k * 0.028, camera);
          }
        });
        pulses.instanceMatrix.needsUpdate = true;
      },
    };
  }

  /* ---------- 5. Industria ---------- */
  function linkShape(r0, r1, len) {
    const s = new THREE.Shape();
    s.moveTo(r0, 0);
    s.lineTo(r1, len);
    s.absarc(0, len, r1, 0, Math.PI, false);
    s.lineTo(-r0, 0);
    s.absarc(0, 0, r0, Math.PI, Math.PI * 2, false);
    return s;
  }
  function linkGeo(r0, r1, len, depth) {
    const geo = new THREE.ExtrudeGeometry(linkShape(r0, r1, len), { depth, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 4, curveSegments: 20 });
    geo.translate(0, 0, -depth / 2);
    return geo;
  }
  function joint(radius, width, mat) {
    const j = mesh(new THREE.CylinderGeometry(radius, radius, width, 32), mat);
    j.rotation.x = Math.PI / 2;
    return j;
  }
  function buildIndustria() {
    const g = new THREE.Group();
    pedestal(g);
    g.add(terrain(4, () => 0, std({ map: T.tread, bumpMap: T.treadBump, bumpScale: 1.5, metalness: 0.65, roughness: 0.42 })));
    [[0, -1.1, SIZE, 0], [0, 1.1, SIZE, 0], [-1.1, 0, SIZE, Math.PI / 2], [1.1, 0, SIZE, Math.PI / 2]].forEach(([x, z, w, r]) => {
      const strip = mesh(new THREE.PlaneGeometry(w, 0.07), std({ map: T.stripes, roughness: 0.5 }), x, 0.006, z, false);
      strip.rotation.set(-Math.PI / 2, 0, r);
      g.add(strip);
    });

    const beltZ = -0.3, beltY = 0.25;
    [-0.135, 0.135].forEach((dz) => g.add(mesh(rbox(2.0, 0.07, 0.03, 0.008, 0.012), M.steel, 0, beltY - 0.01, beltZ + dz)));
    for (let x = -0.9; x <= 0.91; x += 0.36) {
      [-0.12, 0.12].forEach((dz) => g.add(mesh(rbox(0.035, beltY - 0.04, 0.035, 0.006, 0.006), M.darkSteel, x, (beltY - 0.04) / 2, beltZ + dz)));
    }
    const rollers = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.25, 16), M.chrome, 24);
    for (let i = 0; i < 24; i += 1) {
      rollers.setMatrixAt(i, _m.compose(V(-0.94 + i * 0.082, beltY - 0.01, beltZ), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2), _s.set(1, 1, 1)));
    }
    g.add(rollers);
    const beltTex = T.belt;
    const belt = mesh(new THREE.PlaneGeometry(2.0, 0.24), std({ map: beltTex, roughness: 0.75 }), 0, beltY + 0.014, beltZ, false);
    belt.rotation.x = -Math.PI / 2;
    g.add(belt);
    const partGeo = new THREE.LatheGeometry([[0, 0], [0.055, 0], [0.058, 0.012], [0.058, 0.022], [0.035, 0.026], [0.032, 0.06], [0.022, 0.064], [0.02, 0.05], [0, 0.05]].map(([r, y]) => new THREE.Vector2(r, y)), 32);
    const parts = [];
    for (let i = 0; i < 5; i += 1) {
      const part = mesh(partGeo, i % 2 ? M.chrome : std({ color: 0xc78a3a, metalness: 1, roughness: 0.22 }), 0, beltY + 0.016, beltZ);
      g.add(part);
      parts.push(part);
    }

    const gx = 0.48;
    [-0.18, 0.18].forEach((dz) => g.add(mesh(rbox(0.035, 0.62, 0.035, 0.006, 0.008), M.titanium, gx, 0.31, beltZ + dz)));
    g.add(mesh(rbox(0.05, 0.04, 0.42, 0.008, 0.01), M.titanium, gx, 0.62, beltZ));
    g.add(mesh(rbox(0.09, 0.06, 0.12, 0.01, 0.012), M.white, gx, 0.58, beltZ));
    g.add(mesh(rbox(0.06, 0.006, 0.06, 0.002, 0.006), M.cyanLed, gx, 0.548, beltZ, false));
    const fanShape = new THREE.Shape();
    fanShape.moveTo(0, 0.29);
    fanShape.lineTo(-0.115, 0);
    fanShape.lineTo(0.115, 0);
    fanShape.closePath();
    const laserMat = new THREE.MeshBasicMaterial({ color: 0x55eaff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const fanGeo = new THREE.ShapeGeometry(fanShape);
    fanGeo.translate(0, -0.29, 0);
    const laser = new THREE.Mesh(fanGeo, laserMat);
    laser.position.set(gx, beltY + 0.306, beltZ);
    laser.rotation.order = "YXZ";
    laser.rotation.y = Math.PI / 2;
    g.add(laser);
    const scanLine = mesh(new THREE.BoxGeometry(0.006, 0.002, 0.23), new THREE.MeshBasicMaterial({ color: 0x9ff6ff, toneMapped: false }), gx, beltY + 0.017, beltZ, false);
    g.add(scanLine);

    const pallet = new THREE.Group();
    pallet.position.set(0.66, 0.004, 0.56);
    pallet.rotation.y = 0.15;
    g.add(pallet);
    pallet.add(mesh(rbox(0.42, 0.05, 0.36, 0.006, 0.008), M.wood, 0, 0.025, 0));
    const crate = rbox(0.18, 0.14, 0.16, 0.01, 0.014);
    const crateMat = std({ color: 0xc89a5e, roughness: 0.75, bumpMap: T.grain, bumpScale: 0.8 });
    [[-0.1, 0.12, -0.08], [0.1, 0.12, -0.08], [-0.1, 0.12, 0.09], [0.1, 0.12, 0.09], [0, 0.26, 0]].forEach(([x, y, z]) => pallet.add(mesh(crate, crateMat, x, y, z)));

    const robot = new THREE.Group();
    robot.position.set(-0.3, 0.004, 0.42);
    robot.scale.setScalar(1.22);
    robot.add(lathe([[0, 0], [0.22, 0], [0.22, 0.03], [0.2, 0.05], [0.16, 0.06], [0.15, 0.12], [0, 0.12]], M.titanium, 48));
    const ring1 = mesh(new THREE.TorusGeometry(0.152, 0.008, 10, 48), M.violetLed, 0, 0.122, 0, false);
    ring1.rotation.x = Math.PI / 2;
    robot.add(ring1);
    const j1 = new THREE.Group();
    j1.position.y = 0.125;
    robot.add(j1);
    j1.add(lathe([[0, 0], [0.14, 0], [0.14, 0.03], [0.12, 0.1], [0.09, 0.16], [0, 0.16]], M.white, 48));
    const shoulder = joint(0.088, 0.22, M.titanium);
    shoulder.position.y = 0.2;
    j1.add(shoulder);
    [-0.112, 0.112].forEach((z) => {
      const ring = mesh(new THREE.TorusGeometry(0.068, 0.007, 10, 40), M.cyanLed, 0, 0.2, z, false);
      j1.add(ring);
    });
    const j2 = new THREE.Group();
    j2.position.y = 0.2;
    j1.add(j2);
    j2.add(mesh(linkGeo(0.075, 0.055, 0.55, 0.09), M.white));
    j2.add(mesh(rbox(0.05, 0.3, 0.096, 0.006, 0.01), M.titanium, -0.035, 0.27, 0));
    const j3 = new THREE.Group();
    j3.position.y = 0.55;
    j2.add(j3);
    j3.add(joint(0.064, 0.16, M.titanium));
    [-0.082, 0.082].forEach((z) => j3.add(mesh(new THREE.TorusGeometry(0.05, 0.006, 10, 40), M.violetLed, 0, 0, z, false)));
    j3.add(mesh(linkGeo(0.052, 0.038, 0.42, 0.07), M.white));
    const j4 = new THREE.Group();
    j4.position.y = 0.42;
    j3.add(j4);
    j4.add(joint(0.044, 0.11, M.titanium));
    const j5 = new THREE.Group();
    j4.add(j5);
    j5.add(mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.1, 24), M.white, 0, 0.06, 0));
    j5.add(mesh(new THREE.TorusGeometry(0.036, 0.005, 8, 32), M.cyanLed, 0, 0.1, 0, false).rotateX(Math.PI / 2));
    const j6 = new THREE.Group();
    j6.position.y = 0.11;
    j5.add(j6);
    j6.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.018, 28), M.chrome));
    [-0.022, 0.022].forEach((z) => j6.add(mesh(rbox(0.018, 0.07, 0.012, 0.003, 0.004), M.titanium, 0, 0.045, z)));
    const pistonBody = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 16), M.titanium);
    const pistonRod = mesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 12), M.chrome);
    j1.add(pistonBody, pistonRod);
    g.add(robot);

    const A = V(-0.14, 0.08, 0.075), Bl = V(-0.06, 0.26, 0.075), B = V(), mid = V();
    const update = (t) => {
      j1.rotation.y = Math.PI / 2 - 0.2 + Math.sin(t * 0.45) * 0.45;
      j2.rotation.z = -0.32 + Math.sin(t * 0.7) * 0.2;
      j3.rotation.z = -1.25 + Math.sin(t * 0.7 + 0.9) * 0.28;
      j4.rotation.y = Math.sin(t * 0.5) * 0.6;
      j5.rotation.z = -0.95 + Math.sin(t * 0.9) * 0.25;
      j6.rotation.y = t * 1.2;
      B.copy(Bl).applyAxisAngle(V(0, 0, 1), j2.rotation.z).add(j2.position);
      mid.copy(A).lerp(B, 0.55);
      setSegment(pistonBody, A, mid);
      setSegment(pistonRod, A, B);
      beltTex.offset.x = -t * 0.72;
      parts.forEach((part, i) => {
        const x = -1.0 + ((t * 0.18 + i * 0.4) % 2.0);
        part.position.x = x;
        part.scale.setScalar(smooth(-1.0, -0.88, x) * smooth(1.0, 0.88, x));
      });
      laserMat.opacity = 0.22 + 0.12 * Math.sin(t * 14);
      laser.rotation.x = Math.sin(t * 1.8) * 0.3;
      scanLine.position.x = gx - 0.29 * Math.sin(laser.rotation.x);
    };
    update(1);
    return { group: g, update };
  }

  /* ---------- 6. Salud ---------- */
  function buildSalud() {
    const g = new THREE.Group();
    pedestal(g);
    g.add(terrain(4, () => 0, std({ map: T.dataGrid, emissiveMap: T.dataGrid, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.35 })));
    g.add(lathe([[0, 0], [0.7, 0], [0.72, 0.02], [0.7, 0.06], [0.56, 0.085], [0, 0.085]], phys({ color: 0xf2f4f7, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }), 64));
    const ring = mesh(new THREE.TorusGeometry(0.6, 0.007, 10, 80), M.cyanLed, 0, 0.088, 0, false);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);

    const helix = new THREE.Group();
    helix.position.y = 0.16;
    g.add(helix);
    const R = 0.23, H = 1.4, turns = 1.7;
    const strand = (offset) => {
      const p = [];
      for (let i = 0; i <= 80; i += 1) {
        const t = i / 80, a = t * Math.PI * 2 * turns + offset;
        p.push(V(Math.cos(a) * R, t * H, Math.sin(a) * R));
      }
      return new THREE.CatmullRomCurve3(p);
    };
    const frosted = phys({ color: 0xd8efff, roughness: 0.32, metalness: 0, transmission: 0.85, thickness: 0.25, ior: 1.45, clearcoat: 1, clearcoatRoughness: 0.12, transparent: true, opacity: 0.95 });
    helix.add(mesh(new THREE.TubeGeometry(strand(0), 200, 0.03, 16), frosted, 0, 0, 0, false));
    helix.add(mesh(new THREE.TubeGeometry(strand(Math.PI), 200, 0.03, 16), frosted, 0, 0, 0, false));
    const rungsN = 24;
    const rungs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 10), M.chrome, rungsN);
    const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 20, 14), phys({ roughness: 0.15, clearcoat: 1, emissiveIntensity: 0.6 }), rungsN * 2);
    for (let i = 0; i < rungsN; i += 1) {
      const t = (i + 0.5) / rungsN, a = t * Math.PI * 2 * turns;
      const p1 = V(Math.cos(a) * R, t * H, Math.sin(a) * R);
      const p2 = V(-Math.cos(a) * R, t * H, -Math.sin(a) * R);
      rungs.setMatrixAt(i, segmentMatrix(p1, p2, _m));
      caps.setMatrixAt(i * 2, _m.compose(p1.clone().multiplyScalar(0.72).setY(p1.y), _q.identity(), _s.set(1, 1, 1)));
      caps.setMatrixAt(i * 2 + 1, _m.compose(p2.clone().multiplyScalar(0.72).setY(p2.y), _q.identity(), _s.set(1, 1, 1)));
      caps.setColorAt(i * 2, new THREE.Color(i % 2 ? 0x58e6f0 : 0xff7a6b));
      caps.setColorAt(i * 2 + 1, new THREE.Color(i % 2 ? 0xff7a6b : 0x58e6f0));
    }
    helix.add(rungs, caps);

    const ecgY = (x) => {
      const p = (((x + 1.08) / 0.72) % 1 + 1) % 1;
      const gk = (c, w, a) => a * Math.exp(-((p - c) * (p - c)) / (2 * w * w));
      return gk(0.16, 0.035, 0.05) + gk(0.38, 0.01, -0.05) + gk(0.42, 0.012, 0.36) + gk(0.46, 0.01, -0.12) + gk(0.66, 0.045, 0.08);
    };
    const ecgPts = [];
    for (let i = 0; i <= 320; i += 1) {
      const x = -1.08 + (i / 320) * 2.16;
      ecgPts.push(V(x, 0.78 + ecgY(x), 0.42));
    }
    const ecgCurve = new THREE.CatmullRomCurve3(ecgPts);
    const tubular = 640, radial = 8;
    const ecgGeo = new THREE.TubeGeometry(ecgCurve, tubular, 0.011, radial);
    g.add(mesh(ecgGeo, themedMat(std({ color: 0x000000, emissive: 0x2ad4d8, emissiveIntensity: 1.6 }), { emissive: 0x0f9fb4, emissiveIntensity: 1.25 }, { emissive: 0x2ad4d8, emissiveIntensity: 1.6 }), 0, 0, 0, false));
    const comet = new THREE.Mesh(new THREE.TubeGeometry(ecgCurve, tubular, 0.017, radial), std({ color: 0x000000, emissive: 0xff7a6b, emissiveIntensity: 4 }));
    g.add(comet);
    const head = billboards(2, 0xff9a8a, 1, 0xff5a46, 0.95);
    g.add(head);

    const pCount = 120;
    const particles = billboards(pCount, 0x7fefff, 0.8, 0x23b3c6, 0.7);
    const pData = [];
    for (let i = 0; i < pCount; i += 1) pData.push({ x: range(-1.05, 1.05), y: range(0.1, 1.6), z: range(-1.0, 1.0), s: range(0.012, 0.03), v: range(0.02, 0.06) });
    g.add(particles);

    const vitals = [];
    [[0.62, 1.05, -0.35], [-0.6, 1.2, 0.05], [0.5, 0.45, 0.55]].forEach(([x, y, z]) => {
      const orb = new THREE.Group();
      orb.add(mesh(new THREE.SphereGeometry(0.075, 28, 20), phys({ color: 0xffffff, roughness: 0.05, transmission: 0.9, thickness: 0.2, ior: 1.5, clearcoat: 1, transparent: true, opacity: 0.9 }), 0, 0, 0, false));
      orb.add(mesh(new THREE.SphereGeometry(0.028, 16, 12), std({ color: 0x000000, emissive: 0xff7a6b, emissiveIntensity: 3 }), 0, 0, 0, false));
      orb.position.set(x, y, z);
      g.add(orb);
      vitals.push({ orb, y });
    });
    const tmp = V();
    return {
      group: g,
      update(t, camera) {
        helix.rotation.y = t * 0.3;
        const win = 90;
        const start = Math.floor(((t * 0.18) % 1) * (tubular + win)) - win;
        const s0 = Math.max(0, start), s1 = Math.min(tubular, start + win);
        comet.geometry.setDrawRange(s0 * radial * 6, Math.max(0, s1 - s0) * radial * 6);
        const hu = Math.min(0.999, Math.max(0, s1 / tubular));
        ecgCurve.getPointAt(hu, tmp);
        placeBillboard(head, 0, tmp, s1 > s0 ? 0.16 : 0.0001, camera);
        placeBillboard(head, 1, tmp, s1 > s0 ? 0.07 : 0.0001, camera);
        head.instanceMatrix.needsUpdate = true;
        pData.forEach((p, i) => {
          const y = 0.1 + ((p.y - 0.1 + t * p.v) % 1.5);
          placeBillboard(particles, i, tmp.set(p.x, y, p.z), p.s, camera);
        });
        particles.instanceMatrix.needsUpdate = true;
        vitals.forEach(({ orb, y }, i) => { orb.position.y = y + Math.sin(t * 0.9 + i * 2) * 0.04; });
      },
    };
  }

  /* ---------- 7. Construcción ---------- */
  function buildConstruccion() {
    const g = new THREE.Group();
    pedestal(g);
    g.add(terrain(4, () => 0, std({ map: T.blueprint, emissiveMap: T.blueprint, emissive: 0xffffff, emissiveIntensity: 0.38, roughness: 0.55 })));
    const bx = 0.15, bz = -0.05, bw = 0.95, bd = 0.72, fh = 0.22;
    for (let i = 0; i < 5; i += 1) g.add(mesh(flatSlab(bw, bd, 0.035, 0.025, 0.008), M.concrete, bx, 0.006 + i * fh, bz));
    g.add(mesh(rbox(0.22, 1.12, 0.2, 0.01, 0.012), M.concrete, bx + 0.22, 0.56, bz - 0.2));
    const cols = [];
    const xs = [-0.43, 0, 0.43], zs = [-0.32, 0, 0.32];
    for (let i = 0; i < 4; i += 1) xs.forEach((x) => zs.forEach((z) => cols.push([V(bx + x, 0.04 + i * fh, bz + z), V(bx + x, (i + 1) * fh + 0.006, bz + z)])));
    const colMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.034, 1, 0.034), M.concrete, cols.length);
    cols.forEach(([a, b], i) => colMesh.setMatrixAt(i, segmentMatrix(a, b, _m)));
    colMesh.castShadow = true; colMesh.receiveShadow = true;
    g.add(colMesh);
    const rebar = [];
    xs.forEach((x) => zs.forEach((z) => [[-0.01, -0.01], [0.01, -0.01], [-0.01, 0.01], [0.01, 0.01]].forEach(([dx, dz]) => {
      rebar.push([V(bx + x + dx, 4 * fh + 0.04, bz + z + dz), V(bx + x + dx, 4 * fh + 0.17, bz + z + dz)]);
    })));
    g.add(beams(rebar, 0.0028, std({ color: 0x7a4a34, roughness: 0.6, metalness: 0.5 }), 5));

    const glassMat = phys({ color: 0x8fc0ea, roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.55, clearcoat: 1, side: THREE.DoubleSide, envMapIntensity: 1.6 });
    const mull = [];
    for (let level = 0; level < 3; level += 1) {
      const y = 0.04 + level * fh + (fh - 0.04) / 2;
      const span = level < 2 ? bw : bw * 0.55;
      const fx = bx - bw / 2 + span / 2;
      const front = mesh(new THREE.PlaneGeometry(span - 0.02, fh - 0.045), glassMat, fx, y, bz + bd / 2 + 0.004, false);
      g.add(front);
      for (let x = 0; x <= span + 0.001; x += span / 8) mull.push([V(bx - bw / 2 + x, level * fh + 0.04, bz + bd / 2 + 0.008), V(bx - bw / 2 + x, (level + 1) * fh, bz + bd / 2 + 0.008)]);
      if (level < 2) {
        const side = mesh(new THREE.PlaneGeometry(bd - 0.02, fh - 0.045), glassMat, bx - bw / 2 - 0.004, y, bz, false);
        side.rotation.y = Math.PI / 2;
        g.add(side);
        for (let z = 0; z <= bd + 0.001; z += bd / 6) mull.push([V(bx - bw / 2 - 0.008, level * fh + 0.04, bz - bd / 2 + z), V(bx - bw / 2 - 0.008, (level + 1) * fh, bz - bd / 2 + z)]);
      }
    }
    g.add(beams(mull, 0.004, M.aluminum, 5));

    const sx0 = bx + bw / 2 + 0.05, sx1 = sx0 + 0.11;
    const sc = [];
    const szs = [-0.38, -0.13, 0.12, 0.37];
    [sx0, sx1].forEach((x) => szs.forEach((z) => sc.push([V(x, 0.006, bz + z), V(x, 4 * fh + 0.12, bz + z)])));
    for (let i = 1; i <= 4; i += 1) {
      const y = i * fh;
      [sx0, sx1].forEach((x) => sc.push([V(x, y, bz - 0.38), V(x, y, bz + 0.37)]));
      szs.forEach((z) => sc.push([V(sx0, y, bz + z), V(sx1, y, bz + z)]));
      for (let k = 0; k < 3; k += 1) sc.push([V(sx1, y - fh, bz + szs[k]), V(sx1, y, bz + szs[k + 1])]);
      g.add(mesh(flatSlab(0.12, 0.76, 0.012, 0.004, 0.003), M.wood, (sx0 + sx1) / 2, y + 0.004, bz));
    }
    g.add(beams(sc, 0.0045, std({ color: 0xb8bec6, metalness: 0.85, roughness: 0.3 }), 6));

    const crane = new THREE.Group();
    crane.position.set(-0.78, 0, -0.62);
    g.add(crane);
    crane.add(mesh(flatSlab(0.24, 0.24, 0.06, 0.02, 0.008), M.concrete, 0, 0.004, 0));
    const side = 0.1, h2 = side / 2, Hm = 1.5, n = 15, step = Hm / n;
    const corners = [[-h2, -h2], [h2, -h2], [h2, h2], [-h2, h2]];
    const mast = [];
    corners.forEach(([x, z]) => mast.push([V(x, 0.06, z), V(x, 0.06 + Hm, z)]));
    for (let i = 0; i < n; i += 1) {
      const y0 = 0.06 + i * step, y1 = y0 + step;
      for (let k = 0; k < 4; k += 1) {
        const [x0, z0] = corners[k], [x1, z1] = corners[(k + 1) % 4];
        mast.push([V(x0, y1, z0), V(x1, y1, z1)]);
        mast.push(i % 2 ? [V(x0, y0, z0), V(x1, y1, z1)] : [V(x1, y0, z1), V(x0, y1, z0)]);
      }
    }
    crane.add(beams(mast, 0.0055, M.yellow, 6));
    const top = new THREE.Group();
    top.position.y = 0.06 + Hm;
    crane.add(top);
    top.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.035, 28), M.darkSteel, 0, 0.018, 0));
    top.add(mesh(rbox(0.1, 0.085, 0.085, 0.01, 0.012), M.yellow, 0.07, -0.02, 0.09));
    top.add(mesh(rbox(0.07, 0.05, 0.012, 0.003, 0.006), M.darkGlass, 0.07, -0.015, 0.135, false));
    const jib = [], Lj = 1.25, js = 0.125;
    const jy = 0.04;
    [[0, -0.045], [0, 0.045]].forEach(([, z]) => jib.push([V(0, jy, z), V(Lj, jy, z)]));
    jib.push([V(0, jy + 0.09, 0), V(Lj - 0.06, jy + 0.03, 0)]);
    for (let x = 0; x < Lj - 0.001; x += js) {
      const ty = jy + 0.09 - (x / Lj) * 0.06;
      jib.push([V(x, jy, -0.045), V(x, jy, 0.045)]);
      jib.push([V(x, jy, -0.045), V(x + js / 2, ty, 0)]);
      jib.push([V(x, jy, 0.045), V(x + js / 2, ty, 0)]);
      jib.push([V(x + js, jy, -0.045), V(x + js / 2, ty, 0)]);
      jib.push([V(x + js, jy, 0.045), V(x + js / 2, ty, 0)]);
    }
    const cj = 0.46;
    [-0.05, 0.05].forEach((z) => jib.push([V(0, jy, z), V(-cj, jy, z)]));
    for (let x = 0; x <= cj; x += 0.092) {
      jib.push([V(-x, jy, -0.05), V(-x, jy, 0.05)]);
      jib.push([V(-x, jy, -0.05), V(-x - 0.046, jy, 0.05)]);
    }
    [[-h2, -h2], [h2, -h2], [h2, h2], [-h2, h2]].forEach(([x, z]) => jib.push([V(x, jy, z), V(0, 0.32, 0)]));
    top.add(beams(jib, 0.005, M.yellow, 6));
    top.add(beams([[V(0, 0.32, 0), V(0.85, jy + 0.07, 0)], [V(0, 0.32, 0), V(-cj + 0.02, jy, 0)]], 0.0025, M.darkSteel, 4));
    [0, 1, 2].forEach((k) => top.add(mesh(rbox(0.07, 0.06, 0.1, 0.006, 0.008), M.concrete, -cj + 0.04 + k * 0.075, jy - 0.035, 0)));
    const trolley = mesh(rbox(0.06, 0.03, 0.1, 0.005, 0.006), M.darkSteel, 0.86, jy - 0.02, 0);
    top.add(trolley);
    const hookY = -0.62;
    top.add(beams([[V(0.86 - 0.012, jy - 0.03, 0), V(0.86 - 0.012, hookY, 0)], [V(0.86 + 0.012, jy - 0.03, 0), V(0.86 + 0.012, hookY, 0)]], 0.0018, M.darkSteel, 4));
    top.add(mesh(rbox(0.035, 0.045, 0.03, 0.005, 0.006), M.yellow, 0.86, hookY - 0.02, 0));
    const I = new THREE.Shape();
    const fw = 0.05, ih = 0.06, tf = 0.01, tw = 0.008;
    I.moveTo(-fw / 2, -ih / 2); I.lineTo(fw / 2, -ih / 2); I.lineTo(fw / 2, -ih / 2 + tf); I.lineTo(tw / 2, -ih / 2 + tf);
    I.lineTo(tw / 2, ih / 2 - tf); I.lineTo(fw / 2, ih / 2 - tf); I.lineTo(fw / 2, ih / 2); I.lineTo(-fw / 2, ih / 2);
    I.lineTo(-fw / 2, ih / 2 - tf); I.lineTo(-tw / 2, ih / 2 - tf); I.lineTo(-tw / 2, -ih / 2 + tf); I.lineTo(-fw / 2, -ih / 2 + tf);
    I.closePath();
    const beamGeo = new THREE.ExtrudeGeometry(I, { depth: 0.38, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 });
    beamGeo.translate(0, 0, -0.19);
    const ibeam = mesh(beamGeo, std({ color: 0x9b3b2a, metalness: 0.6, roughness: 0.4 }), 0.86, hookY - 0.16, 0);
    ibeam.rotation.y = Math.PI / 2;
    top.add(ibeam);
    top.add(beams([[V(0.86, hookY - 0.04, 0), V(0.7, hookY - 0.13, 0)], [V(0.86, hookY - 0.04, 0), V(1.02, hookY - 0.13, 0)]], 0.0018, M.darkSteel, 4));
    return {
      group: g,
      update(t) {
        top.rotation.y = 0.32 + Math.sin(t * 0.28) * 0.22;
        ibeam.rotation.y = Math.PI / 2 + Math.sin(t * 0.5) * 0.35;
        ibeam.rotation.x = Math.sin(t * 0.9) * 0.04;
      },
    };
  }

  /* ---------- 8. Energía ---------- */
  function buildEnergia() {
    const g = new THREE.Group();
    pedestal(g);
    const hE = (x, z) => edgeMask(x, z) * (0.02 * fbm(x * 2.2 + 9, z * 2.2) + 0.34 * smooth(-0.6, -1.12, z) * (0.35 + 0.65 * ridged(x * 1.8 + 2, z * 1.4)));
    const sandA = new THREE.Color(0xd0ab72), sandB = new THREE.Color(0xb88a55), hill = new THREE.Color(0x8c6a62);
    g.add(terrain(150, hE, std({ map: T.sand, bumpMap: T.sand, bumpScale: 2, roughness: 0.95, vertexColors: true }), (x, y, z, c) => {
      c.copy(sandA).lerp(sandB, fbm(x * 4 + 1, z * 4));
      c.lerp(hill, smooth(0.05, 0.25, y));
    }));

    const panelGeo = new THREE.BoxGeometry(0.3, 0.012, 0.2);
    const solarMat = phys({ map: T.solar, roughness: 0.4, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.2, envMapIntensity: 0.25 });
    const rows = [-0.36, 0.04, 0.44];
    const perRow = 5;
    const panels = new THREE.InstancedMesh(panelGeo, solarMat, rows.length * perRow);
    const frames = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.aluminum, rows.length * perRow * 4);
    const posts = [];
    const tubes = [];
    const tilt = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.34);
    const local = new THREE.Matrix4(), world = new THREE.Matrix4();
    let pi = 0, fi = 0;
    rows.forEach((z) => {
      for (let k = 0; k < perRow; k += 1) {
        const x = -0.28 + (k - 2) * 0.312;
        const y = hE(x, z) + 0.17;
        world.compose(V(x, y, z), tilt, _s.set(1, 1, 1));
        panels.setMatrixAt(pi, world);
        pi += 1;
        [[0, 0.1, 0.3, 0.012], [0, -0.1, 0.3, 0.012], [0.15, 0, 0.012, 0.2], [-0.15, 0, 0.012, 0.2]].forEach(([lx, lz, sx, sz]) => {
          local.compose(V(lx, 0.004, lz), _q.identity(), _s.set(sx, 0.018, sz));
          frames.setMatrixAt(fi, _m.multiplyMatrices(world, local));
          fi += 1;
        });
        posts.push([V(x - 0.156, hE(x - 0.156, z), z), V(x - 0.156, y - 0.02, z)]);
      }
      const xe = -0.28 + 2.5 * 0.312;
      posts.push([V(xe, hE(xe, z), z), V(xe, hE(-0.28, z) + 0.15, z)]);
      tubes.push([V(-0.28 - 2.55 * 0.312, hE(-0.28, z) + 0.15, z), V(xe, hE(-0.28, z) + 0.15, z)]);
    });
    [panels, frames].forEach((m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); });
    g.add(beams(posts, 0.011, M.darkSteel, 10));
    g.add(beams(tubes, 0.014, M.steel, 12));

    const sunPos = V(-0.92, 1.25, -0.8);
    const sunMat = themedMat(new THREE.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: false }), { color: 0xffb13d }, { color: 0xfff0c8 });
    const sun = mesh(new THREE.SphereGeometry(0.11, 32, 24), sunMat, sunPos.x, sunPos.y, sunPos.z, false);
    g.add(sun);
    const haloMat = (opacity, lightOpacity) => themedMat(
      new THREE.SpriteMaterial({ map: T.glow, color: 0xffc46b, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      { color: 0xffa634, opacity: lightOpacity, blending: THREE.NormalBlending },
      { color: 0xffc46b, opacity, blending: THREE.AdditiveBlending },
    );
    const halo = new THREE.Sprite(haloMat(0.85, 0.62));
    halo.position.copy(sunPos);
    halo.scale.setScalar(0.62);
    const halo2 = new THREE.Sprite(haloMat(0.3, 0.2));
    halo2.position.copy(sunPos);
    halo2.scale.setScalar(1.25);
    g.add(halo, halo2);

    const sx = 0.84;
    const gy = hE(sx, 0) + 0.004;
    g.add(mesh(flatSlab(0.48, 0.98, 0.03, 0.02, 0.006), M.concrete, sx, gy - 0.004, 0.02));
    [-0.2, 0.2].forEach((z) => {
      g.add(mesh(rbox(0.17, 0.2, 0.36, 0.012, 0.016), phys({ color: 0xe9edf2, roughness: 0.3, clearcoat: 0.7 }), sx - 0.06, gy + 0.126, z));
      g.add(mesh(rbox(0.175, 0.03, 0.365, 0.006, 0.01), M.titanium, sx - 0.06, gy + 0.21, z));
      g.add(mesh(rbox(0.004, 0.014, 0.28, 0.002, 0.004), std({ color: 0x000000, emissive: 0x48ffa0, emissiveIntensity: 3 }), sx + 0.027, gy + 0.16, z, false));
      for (let k = 0; k < 5; k += 1) g.add(mesh(rbox(0.004, 0.08, 0.035, 0.0015, 0.002), M.darkSteel, sx + 0.027, gy + 0.09, z - 0.12 + k * 0.06, false));
    });
    g.add(mesh(rbox(0.12, 0.13, 0.12, 0.01, 0.012), M.darkSteel, sx + 0.14, gy + 0.08, 0.38));
    const fins = [];
    for (let k = 0; k < 6; k += 1) fins.push([V(sx + 0.205, gy + 0.03, 0.33 + k * 0.02), V(sx + 0.205, gy + 0.13, 0.33 + k * 0.02)]);
    g.add(beams(fins, 0.004, M.aluminum, 4));

    const flows = rows.map((z, i) => {
      const a = V(0.42, hE(0.42, z) + 0.2, z);
      const b = V(sx - 0.06, gy + 0.24, i === 0 ? -0.2 : 0.2);
      return new THREE.CatmullRomCurve3([a, V((a.x + b.x) / 2, Math.max(a.y, b.y) + 0.22, (a.z + b.z) / 2), b]);
    });
    rows.forEach((z) => flows.push(new THREE.CatmullRomCurve3([sunPos.clone(), V(-0.5, 0.75, (sunPos.z + z) / 2), V(-0.28, hE(-0.28, z) + 0.2, z)])));
    const per = 16;
    const sparks = billboards(flows.length * per, 0xffc65a, 1, 0xf0a01e, 0.95);
    g.add(sparks);
    const tmp = V();
    return {
      group: g,
      update(t, camera) {
        flows.forEach((curve, i) => {
          for (let k = 0; k < per; k += 1) {
            const u = ((t * (i < 3 ? 0.28 : 0.18) + k / per + i * 0.13) % 1);
            curve.getPoint(u, tmp);
            placeBillboard(sparks, i * per + k, tmp, (i < 3 ? 0.055 : 0.04) * (0.6 + 0.4 * Math.sin(u * Math.PI)), camera);
          }
        });
        sparks.instanceMatrix.needsUpdate = true;
        halo.scale.setScalar(0.62 + Math.sin(t * 1.4) * 0.06);
        halo2.scale.setScalar(1.25 + Math.sin(t * 1.4 + 0.8) * 0.1);
        sun.scale.setScalar(1 + Math.sin(t * 1.4) * 0.04);
      },
    };
  }

  const builders = {
    mineria: { build: buildMineria, key: 0xffe6c8, el: 0.66 },
    agro: { build: buildAgro, key: 0xffcf8a, keyI: 3.0 },
    turismo: { build: buildTurismo, key: 0xffd9b0, keyI: 2.9 },
    comercio: { build: buildComercio, key: 0xffe4c8, el: 0.56 },
    industria: { build: buildIndustria, key: 0xfff0e0, rim: 0x9db8ff, el: 0.58 },
    salud: { build: buildSalud, key: 0xf0f6ff, rim: 0x7fefff },
    construccion: { build: buildConstruccion, key: 0xffe6c8, poses: [5.61, 16.83] },
    energia: { build: buildEnergia, key: 0xffd49a, keyI: 2.8, keyPos: V(-1.2, 4.4, 2.6) },
  };

  /* ---------- renderer, entorno y luces ---------- */
  const glCanvas = document.createElement("canvas");
  let renderer;
  if (webgpu) {
    renderer = new THREE.WebGPURenderer({ canvas: glCanvas, antialias: true, alpha: true });
    await renderer.init();
  } else {
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true });
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  function studioEnvironment() {
    const env = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x77757e, side: THREE.BackSide, roughness: 1 }));
    room.scale.set(22, 14, 22);
    room.position.y = 5;
    env.add(room);
    env.add(new THREE.AmbientLight(0xffffff, 0.8));
    const panel = (w, h, color, intensity, pos) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
      m.position.copy(pos);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    panel(9, 6, 0xffffff, 5, V(0, 11.5, 0));
    panel(5, 7, 0xffe0bd, 9, V(9, 4, 6));
    panel(4, 6, 0xc7d6ff, 4.5, V(-9, 3, 5));
    panel(8, 2, 0xffffff, 7, V(0, 3, -10.5));
    panel(12, 1.4, 0xd9ccff, 3, V(0, 1.2, 10.5));
    const pmrem = new THREE.PMREMGenerator(renderer);
    const texture = pmrem.fromScene(env, 0.035).texture;
    pmrem.dispose();
    return texture;
  }
  let envTexture = null;
  try {
    envTexture = studioEnvironment();
  } catch (error) {
    console.warn("No se pudo generar el entorno de estudio.", error);
  }

  function lightRig(scene, o) {
    scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x2a2230, 0.4));
    const key = new THREE.DirectionalLight(o.key ?? 0xffe2c2, o.keyI ?? 2.6);
    key.position.copy(o.keyPos ?? V(2.6, 4.2, 2.0));
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera;
    sc.left = -2; sc.right = 2; sc.top = 2.2; sc.bottom = -2; sc.near = 0.5; sc.far = 12;
    key.shadow.radius = 2;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.015;
    scene.add(key, key.target);
    const fill = new THREE.DirectionalLight(0xbfd0ff, 0.5);
    fill.position.set(-3, 1.6, 2.4);
    const rim = new THREE.DirectionalLight(o.rim ?? 0xc0aaff, 2.2);
    rim.position.set(-1.8, 2.6, -3.2);
    scene.add(fill, rim);
  }

  /* ---------- vistas ---------- */
  const VIEW_AZ = 0.62, VIEW_EL = 0.5;
  const dirFor = (az, el) => V(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  function samplePoints(root) {
    const pts = [];
    const v = V();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (o.isInstancedMesh) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const c = o.geometry.boundingSphere.center;
        for (let i = 0; i < o.count; i += Math.max(1, Math.floor(o.count / 60))) {
          o.getMatrixAt(i, _m);
          pts.push(c.clone().applyMatrix4(_m).applyMatrix4(o.matrixWorld));
        }
      } else if (o.isMesh && o.geometry && o.geometry.attributes.position) {
        if (o.material && o.material.blending === THREE.AdditiveBlending) return;
        const pos = o.geometry.attributes.position;
        const step = Math.max(1, Math.floor(pos.count / 400));
        for (let i = 0; i < pos.count; i += step) pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).clone());
      }
    });
    return pts;
  }
  // Silueta para encuadrar: por franja de altura y sector angular, el punto más alejado del eje vertical.
  function silhouette(points) {
    let y0 = Infinity, y1 = -Infinity;
    points.forEach((p) => { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    const YB = 24, AB = 36, best = new Map();
    points.forEach((p) => {
      const yb = Math.min(YB - 1, Math.floor(((p.y - y0) / (y1 - y0 || 1)) * YB));
      const ab = Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (Math.PI * 2)) * AB) % AB;
      const key = yb * AB + ab, r = p.x * p.x + p.z * p.z;
      const cur = best.get(key);
      if (!cur || r > cur.r) best.set(key, { p, r });
    });
    return [...best.values()].map((b) => b.p);
  }
  function fitFor(pts, el, aspect, cam) {
    const box = new THREE.Box3().setFromPoints(pts);
    const target = box.getCenter(V());
    const dir = dirFor(VIEW_AZ, el);
    const v = V();
    const extents = (d) => {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      pts.forEach((p) => {
        v.copy(p).project(cam);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      });
      return { x0, x1, y0, y1 };
    };
    let d = 6;
    for (let pass = 0; pass < 3; pass += 1) {
      let lo = 0.5, hi = 40;
      for (let k = 0; k < 24; k += 1) {
        d = (lo + hi) / 2;
        const e = extents(d);
        if (e.x0 >= -0.9 && e.x1 <= 0.9 && e.y0 >= -0.86 && e.y1 <= 0.86) hi = d; else lo = d;
      }
      d = hi;
      const e = extents(d);
      const right = V().setFromMatrixColumn(cam.matrixWorld, 0);
      const up = V().setFromMatrixColumn(cam.matrixWorld, 1);
      const halfH = d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      target.addScaledVector(right, ((e.x0 + e.x1) / 2) * halfH * aspect).addScaledVector(up, ((e.y0 + e.y1) / 2) * halfH);
    }
    return { target, distance: d };
  }
  // Encuadre precalculado para varios ángulos de giro; al rotar se interpola entre ellos.
  const RING = 12;
  const TAU = Math.PI * 2;
  function frameRing(view, aspect) {
    view.camera.aspect = aspect;
    view.camera.updateProjectionMatrix();
    const frames = [];
    for (let k = 0; k < RING; k += 1) {
      const a = (k / RING) * TAU, c = Math.cos(a), sn = Math.sin(a);
      const pts = view.points.map((p) => V(p.x * c + p.z * sn, p.y, -p.x * sn + p.z * c));
      frames.push(fitFor(pts, view.el, aspect, view.camera));
    }
    return frames;
  }

  const views = [];
  // Sombra de contacto bajo cada pedestal. Se pinta en el canvas 2D (entre el fondo y la escena 3D) y no como un
  // plano con textura dentro de la escena: así no depende del filtrado, el wrap ni la transparencia de la GPU
  // (en Safari iOS ese plano de 3,8 × 3,8 dejaba rayas diagonales grises fuera del pedestal).
  let contactAlpha = 1;
  const CONTACT_Y = -0.205, CONTACT_HALF = 1.9;
  const _c0 = V(), _cx = V(), _cz = V();
  function drawContactShadow(view) {
    const { ctx, canvas, camera } = view;
    const toScreen = (v, x, z) => {
      v.set(x, CONTACT_Y, z).project(camera);
      return [(v.x + 1) / 2 * canvas.width, (1 - v.y) / 2 * canvas.height];
    };
    const [cx, cy] = toScreen(_c0, 0, 0);
    const [ax, ay] = toScreen(_cx, CONTACT_HALF, 0);
    const [bx, by] = toScreen(_cz, 0, CONTACT_HALF);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(0,0,0,0.65)");
    g.addColorStop(0.6, "rgba(0,0,0,0.3)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    ctx.globalAlpha = contactAlpha;
    ctx.setTransform(ax - cx, ay - cy, bx - cx, by - cy, cx, cy);
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  for (const card of cards) {
    const kind = card.getAttribute("data-vertical");
    const spec = builders[kind];
    if (!spec) continue;
    const scene = new THREE.Scene();
    if (envTexture) {
      scene.environment = envTexture;
      scene.environmentIntensity = 0.75;
    }
    lightRig(scene, spec);
    const built = spec.build();
    scene.add(built.group);
    const camera = new THREE.PerspectiveCamera(28, 1.7, 0.05, 40);
    const canvas = card.querySelector("canvas");
    const view = {
      card, kind, scene, camera, el: spec.el ?? VIEW_EL, model: built.group, update: built.update, canvas, ctx: canvas.getContext("2d"),
      hover: 0, hot: false, px: 0, py: 0, tx: 0, ty: 0, clock: 1.5, spin: 0, spinVel: 0,
      dragging: false, moved: false, lastDrag: -Infinity, visible: true, dirty: true, draws: 0,
    };
    const samples = [];
    (spec.poses || []).forEach((t) => { built.update(t, camera, 1); samples.push(...samplePoints(built.group)); });
    built.update(1.5, camera, 0);
    samples.push(...samplePoints(built.group));
    view.points = silhouette(samples);
    views.push(view);
  }

  let bg = null;
  const root = document.documentElement;
  const isDark = () => root.getAttribute("data-theme") === "dark";
  function paintBackground() {
    const cw = bg.width, ch = bg.height;
    const b = bg.getContext("2d");
    const dark = isDark();
    b.clearRect(0, 0, cw, ch);
    const lg = b.createLinearGradient(0, 0, 0, ch);
    lg.addColorStop(0, dark ? "#1d1530" : "#fbfbf7");
    lg.addColorStop(0.55, dark ? "#171126" : "#f6f3ff");
    lg.addColorStop(1, dark ? "#100c1b" : "#ede8ff");
    b.fillStyle = lg; b.fillRect(0, 0, cw, ch);
    const rg = b.createRadialGradient(cw * 0.5, ch * 0.5, 0, cw * 0.5, ch * 0.5, cw * 0.55);
    rg.addColorStop(0, dark ? "rgba(150,100,255,0.22)" : "rgba(170,130,255,0.16)");
    rg.addColorStop(1, "rgba(170,130,255,0)");
    b.fillStyle = rg; b.fillRect(0, 0, cw, ch);
  }
  function layout() {
    const ref = views[0].canvas;
    const w = Math.max(160, ref.clientWidth || 300);
    const h = Math.max(120, ref.clientHeight || 188);
    renderer.setPixelRatio(DPR);
    renderer.setSize(w, h, false);
    const cw = Math.round(w * DPR), ch = Math.round(h * DPR);
    bg = document.createElement("canvas");
    bg.width = cw; bg.height = ch;
    paintBackground();
    views.forEach((view) => {
      view.canvas.width = cw;
      view.canvas.height = ch;
      view.frames = frameRing(view, w / h);
    });
  }

  const tmpTarget = V();
  function frameAt(view, angle) {
    const f = ((((angle % TAU) + TAU) % TAU) / TAU) * RING;
    const i = Math.floor(f) % RING, j = (i + 1) % RING, w = f - Math.floor(f);
    const A = view.frames[i], B = view.frames[j];
    tmpTarget.copy(A.target).lerp(B.target, w);
    return A.distance + (B.distance - A.distance) * w;
  }

  function draw(view) {
    const drift = reduced ? 0 : Math.sin(view.clock * 0.22) * 0.07;
    const dir = dirFor(VIEW_AZ + drift + view.tx * 0.16 * view.hover, view.el + view.ty * 0.07 * view.hover + view.hover * 0.03);
    view.model.rotation.y = view.spin;
    const distance = frameAt(view, view.spin);
    view.camera.position.copy(tmpTarget).addScaledVector(dir, distance);
    view.camera.lookAt(tmpTarget);
    view.camera.updateMatrixWorld();
    view.update(reduced ? 1.5 : view.clock, view.camera, view.hover);
    renderer.render(view.scene, view.camera);
    const { ctx, canvas } = view;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bg, 0, 0);
    drawContactShadow(view);
    ctx.drawImage(glCanvas, 0, 0, canvas.width, canvas.height);
    view.dirty = false;
    view.draws += 1;
  }

  /* ---------- giro: hover, arrastre con inercia y vuelta al encuadre ---------- */
  const SPIN = 0.85;
  const DRAG = 0.011;
  const MAX_SPIN = 4;
  function step(view, dt, now) {
    const ease = (rate) => 1 - Math.exp(-dt * rate);
    view.hover += ((view.hot ? 1 : 0) - view.hover) * ease(5);
    view.tx += (view.px - view.tx) * ease(5);
    view.ty += (view.py - view.ty) * ease(5);
    if (!reduced) view.clock += dt * (1 + 0.8 * view.hover);
    if (view.dragging) return;
    const sinceDrag = now - view.lastDrag;
    if (reduced) {
      view.spinVel = 0;
    } else if (view.hot && sinceDrag > 1200) {
      view.spinVel += (SPIN - view.spinVel) * ease(1.8);
    } else if (sinceDrag < 2500) {
      view.spinVel *= Math.exp(-dt * 1.4);
    } else {
      const turns = view.spin / TAU;
      const back = Math.floor(turns) * TAU, fwd = Math.ceil(turns) * TAU;
      let home;
      if (view.spinVel >= 0) home = view.spin - back < 0.9 ? back : fwd;
      else home = fwd - view.spin < 0.9 ? fwd : back;
      view.spinVel += (1.6 * (home - view.spin) - 2.5 * view.spinVel) * dt;
      view.spinVel = Math.max(-SPIN, Math.min(SPIN, view.spinVel));
      if (Math.abs(home - view.spin) < 0.0005 && Math.abs(view.spinVel) < 0.003) {
        view.spin = 0;
        view.spinVel = 0;
        return;
      }
    }
    view.spin += view.spinVel * dt;
  }
  const moving = (view) => view.dragging || Math.abs(view.spinVel) > 0.002 || (!reduced && view.spin !== 0)
    || Math.abs((view.hot ? 1 : 0) - view.hover) > 0.005 || Math.abs(view.px - view.tx) > 0.002 || Math.abs(view.py - view.ty) > 0.002;

  // Solo se dibujan las tarjetas visibles; la que tiene el mouse o el dedo va primero en cada cuadro,
  // y en equipos lentos el resto se turna dentro de un presupuesto de tiempo.
  let running = false, last = 0, cursor = 0;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const shown = views.filter((view) => view.visible);
    shown.forEach((view) => step(view, dt, now));
    const pending = shown.filter((view) => !reduced || view.dirty || moving(view));
    if (!pending.length) { running = false; return; }
    const start = performance.now();
    pending.filter((view) => view.hot || view.dragging).forEach(draw);
    for (let k = 0; k < views.length; k += 1) {
      const view = views[cursor];
      cursor = (cursor + 1) % views.length;
      if (!pending.includes(view) || view.hot || view.dragging) continue;
      draw(view);
      if (performance.now() - start > 12) break;
    }
    requestAnimationFrame(frame);
  }
  function wake() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  const poke = (view) => { view.dirty = true; wake(); };

  views.forEach((view) => {
    const { card, canvas } = view;
    const point = (event) => {
      const r = canvas.getBoundingClientRect();
      view.px = Math.max(-1, Math.min(1, ((event.clientX - r.left) / r.width) * 2 - 1));
      view.py = Math.max(-1, Math.min(1, ((event.clientY - r.top) / r.height) * 2 - 1));
    };
    card.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      view.hot = true;
      point(event);
      poke(view);
    });
    card.addEventListener("pointerleave", () => {
      view.hot = false;
      view.px = 0;
      view.py = 0;
      poke(view);
    });
    card.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "touch") point(event);
      if (view.dragging && event.pointerId === view.pointerId) {
        const dx = event.clientX - view.lastX;
        const dts = Math.max(0.008, (event.timeStamp - view.lastT) / 1000);
        view.spin += dx * DRAG;
        view.spinVel = view.spinVel * 0.5 + ((dx * DRAG) / dts) * 0.5;
        view.lastX = event.clientX;
        view.lastT = event.timeStamp;
        if (Math.abs(event.clientX - view.startX) > 6) view.moved = true;
      }
      poke(view);
    });
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      view.dragging = true;
      view.moved = false;
      view.pointerId = event.pointerId;
      view.startX = view.lastX = event.clientX;
      view.lastT = event.timeStamp;
      view.spinVel = 0;
      canvas.setPointerCapture(event.pointerId);
      poke(view);
    });
    const release = (event) => {
      if (!view.dragging || event.pointerId !== view.pointerId) return;
      view.dragging = false;
      view.lastDrag = performance.now();
      view.spinVel = reduced ? 0 : Math.max(-MAX_SPIN, Math.min(MAX_SPIN, view.spinVel));
      poke(view);
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    card.addEventListener("click", () => {
      if (view.moved) { view.moved = false; return; }
      views.forEach((item) => item.card.classList.toggle("is-active", item === view));
    });
  });

  function paintContactShadows() {
    contactAlpha = isDark() ? 1 : 0.42;
  }
  applyTheme(isDark());
  paintContactShadows();
  layout();
  views.forEach(draw);
  new MutationObserver(() => {
    applyTheme(isDark());
    paintContactShadows();
    paintBackground();
    views.forEach(draw);
  }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { layout(); views.forEach(draw); }, 150);
  });

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const view = views.find((item) => item.card === entry.target);
        if (view) view.visible = entry.isIntersecting;
      });
      if (views.some((view) => view.visible)) wake();
    }, { rootMargin: "80px 0px" });
    views.forEach((view) => { view.visible = false; io.observe(view.card); });
  } else {
    wake();
  }

  window.__JUJUY_VERTICALES__ = {
    backend: webgpu ? "webgpu" : "webgl",
    count: views.length,
    reduced,
    environment: Boolean(envTexture),
    get running() { return running; },
    inspect: () => views.map((view) => ({
      kind: view.kind, visible: view.visible, rotationY: view.model.rotation.y, spinVel: view.spinVel,
      hover: view.hover, clock: view.clock, draws: view.draws,
    })),
  };
})().catch((error) => {
  console.error("No se pudieron iniciar los dioramas 3D de las verticales.", error);
});
