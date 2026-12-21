/* Dioramas 3D de las 8 verticales. WebGPU si hay adaptador; si no, WebGL. */
(async function () {
  const cards = [...document.querySelectorAll("[data-vertical]")];
  if (!cards.length) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  async function loadThree() {
    if (navigator.gpu) {
      try {
        const adapter = await navigator.gpu.requestAdapter();
        if (adapter) {
          const THREE = await import("./vendor/three.webgpu.js");
          return { THREE, webgpu: true };
        }
      } catch (error) {
        console.warn("WebGPU no disponible, se usa WebGL.", error);
      }
    }
    return { THREE: await import("./vendor/three.module.js"), webgpu: false };
  }

  const { THREE, webgpu } = await loadThree();

  async function makeRenderer(canvas) {
    if (webgpu) {
      const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: false });
      await renderer.init();
      renderer.shadowMap.enabled = true;
      return renderer;
    }
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    return renderer;
  }

  function std(color, extras) {
    return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, metalness: 0.08 }, extras || {}));
  }
  function phys(color, extras) {
    return new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: 0.25, metalness: 0.05 }, extras || {}));
  }
  function mesh(geo, material, x, y, z) {
    const item = new THREE.Mesh(geo, material);
    item.position.set(x || 0, y || 0, z || 0);
    item.castShadow = true;
    item.receiveShadow = true;
    return item;
  }

  function stage() {
    const group = new THREE.Group();
    const floor = mesh(new THREE.CylinderGeometry(1.35, 1.42, 0.08, 48), std(0x1c1a33, { roughness: 0.8 }), 0, -0.62, 0);
    floor.receiveShadow = true;
    group.add(floor);
    const rim = mesh(new THREE.TorusGeometry(1.34, 0.018, 8, 48), std(0x8d86c9, { metalness: 0.6, roughness: 0.3 }), 0, -0.57, 0);
    rim.rotation.x = Math.PI / 2;
    group.add(rim);
    return group;
  }

  function buildMineria() {
    const g = stage();
    const salt = std(0xf4f1ea, { roughness: 0.9 });
    const water = [
      phys(0x3ec6d8, { transmission: 0.45, transparent: true, opacity: 0.92, roughness: 0.12 }),
      phys(0x2aa7c4, { transmission: 0.4, transparent: true, opacity: 0.92, roughness: 0.14 }),
      phys(0x1f8fb0, { transmission: 0.35, transparent: true, opacity: 0.94, roughness: 0.16 }),
    ];
    for (let i = 0; i < 3; i += 1) {
      const y = -0.48 + i * 0.16;
      const w = 1.7 - i * 0.28;
      g.add(mesh(new THREE.BoxGeometry(w, 0.08, 0.95 - i * 0.12), salt, 0, y, 0));
      g.add(mesh(new THREE.BoxGeometry(w - 0.12, 0.05, 0.78 - i * 0.1), water[i], 0, y + 0.05, 0));
    }
    const plant = new THREE.Group();
    plant.add(mesh(new THREE.BoxGeometry(0.28, 0.22, 0.22), std(0xd9dde6, { metalness: 0.35, roughness: 0.4 }), 0, 0.2, 0));
    plant.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.55, 12), std(0xc5ccd6, { metalness: 0.55, roughness: 0.28 }), 0.16, 0.38, 0));
    plant.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12), std(0x7ad7e6, { emissive: 0x1aa, emissiveIntensity: 0.4 }), 0.16, 0.68, 0));
    plant.position.set(0.62, -0.2, 0.28);
    g.add(plant);
    [[-0.55, -0.28, 0.32], [-0.38, -0.22, 0.4], [0.15, -0.05, -0.38]].forEach((p, i) => {
      const crystal = mesh(new THREE.OctahedronGeometry(0.07 + i * 0.015, 0), phys(0xd7fbff, { emissive: 0x7fe7f2, emissiveIntensity: 0.55, roughness: 0.1, transmission: 0.3, transparent: true }));
      crystal.position.set(p[0], p[1], p[2]);
      g.add(crystal);
    });
    return g;
  }

  function caneStalk(x, z) {
    const stalk = new THREE.Group();
    const green = std(0x3f8f3a, { roughness: 0.62 });
    const node = std(0xc6d36a, { roughness: 0.5 });
    for (let i = 0; i < 5; i += 1) {
      stalk.add(mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.2, 8), green, 0, i * 0.2, 0));
      stalk.add(mesh(new THREE.TorusGeometry(0.042, 0.01, 6, 10), node, 0, i * 0.2 + 0.1, 0));
    }
    for (let i = 0; i < 3; i += 1) {
      const leaf = mesh(new THREE.SphereGeometry(0.16, 8, 6), std(0x2f7a32, { roughness: 0.7 }), 0.12, 0.72 + i * 0.08, 0);
      leaf.scale.set(1.6, 0.12, 0.35);
      leaf.rotation.z = -0.7 - i * 0.15;
      stalk.add(leaf);
    }
    stalk.position.set(x, -0.48, z);
    return stalk;
  }

  function tobaccoPlant(x, z) {
    const plant = new THREE.Group();
    plant.add(mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.42, 8), std(0x6b8f3a), 0, 0.1, 0));
    const tones = [0x3e7a32, 0x6f9a3c, 0xb7a24a];
    for (let i = 0; i < 5; i += 1) {
      const leaf = mesh(new THREE.SphereGeometry(0.16, 10, 8), std(tones[i % 3], { roughness: 0.68 }), 0, 0.08 + i * 0.07, 0);
      leaf.scale.set(1.45, 0.18, 0.85);
      leaf.rotation.y = i * 1.15;
      leaf.rotation.z = 0.35;
      leaf.position.x = Math.cos(i * 1.15) * 0.1;
      leaf.position.z = Math.sin(i * 1.15) * 0.1;
      plant.add(leaf);
    }
    plant.position.set(x, -0.42, z);
    return plant;
  }

  function buildAgro() {
    const g = stage();
    g.add(mesh(new THREE.BoxGeometry(1.9, 0.1, 1.25), std(0x6b4428, { roughness: 0.95 }), 0, -0.52, 0));
    for (let i = 0; i < 5; i += 1) {
      g.add(mesh(new THREE.BoxGeometry(1.8, 0.03, 0.06), std(0x4e301c, { roughness: 1 }), 0, -0.46, -0.42 + i * 0.2));
    }
    [-0.55, -0.32, -0.1].forEach((x, i) => g.add(caneStalk(x, 0.18 - i * 0.08)));
    g.add(tobaccoPlant(0.42, -0.05));
    g.add(tobaccoPlant(0.68, 0.22));
    return g;
  }

  function buildTurismo() {
    const g = stage();
    const bands = [0xb85a32, 0xd7a15a, 0x9c3a30, 0xf3e6cc, 0x6e549c, 0xc9844a, 0x8d4a32];
    bands.forEach((color, i) => {
      const radius = 0.95 - i * 0.11;
      const hill = mesh(new THREE.CylinderGeometry(radius * 0.72, radius, 0.11, 7), std(color, { roughness: 0.82 }), -0.12, -0.48 + i * 0.1, -0.12);
      hill.rotation.y = i * 0.18;
      g.add(hill);
    });
    g.add(mesh(new THREE.ConeGeometry(0.22, 0.28, 7), std(0xf0e2c8, { roughness: 0.8 }), -0.12, 0.28, -0.12));
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.85, -0.46, 0.42),
      new THREE.Vector3(-0.2, -0.46, 0.55),
      new THREE.Vector3(0.45, -0.46, 0.28),
      new THREE.Vector3(0.8, -0.46, 0.48),
    ]);
    g.add(mesh(new THREE.TubeGeometry(curve, 40, 0.035, 8, false), std(0x3a3a42, { roughness: 0.7 }), 0, 0, 0));
    const train = new THREE.Group();
    train.add(mesh(new THREE.BoxGeometry(0.36, 0.12, 0.12), std(0xf7f4ee, { roughness: 0.35 }), 0, 0.08, 0));
    train.add(mesh(new THREE.BoxGeometry(0.3, 0.05, 0.13), std(0xe07a32), 0, 0.03, 0));
    train.add(mesh(new THREE.BoxGeometry(0.22, 0.05, 0.02), std(0x1b2433, { metalness: 0.4 }), 0, 0.1, 0.06));
    train.add(mesh(new THREE.BoxGeometry(0.08, 0.03, 0.13), std(0x22262e), -0.16, 0.01, 0));
    g.add(train);
    g.userData.curve = curve;
    g.userData.train = train;
    return g;
  }

  function buildComercio() {
    const g = stage();
    g.add(mesh(new THREE.BoxGeometry(0.7, 0.42, 0.5), std(0xf3efe6, { roughness: 0.45 }), -0.15, -0.28, 0));
    g.add(mesh(new THREE.BoxGeometry(0.74, 0.06, 0.54), std(0xc4533a, { roughness: 0.5 }), -0.15, -0.04, 0.02));
    const windowMat = std(0xffd7a1, { emissive: 0xffb15a, emissiveIntensity: 0.85, roughness: 0.2 });
    g.add(mesh(new THREE.BoxGeometry(0.22, 0.16, 0.02), windowMat, -0.28, -0.28, 0.26));
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.22, 0.02), std(0x3c2a24), -0.02, -0.32, 0.26));
    const nodes = [[0.62, -0.2, 0.28], [0.55, 0.05, -0.35], [-0.7, -0.15, -0.3]];
    nodes.forEach((p) => {
      g.add(mesh(new THREE.SphereGeometry(0.07, 12, 12), std(0xf0c27a, { emissive: 0xc9843a, emissiveIntensity: 0.35 }), p[0], p[1], p[2]));
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-0.15, -0.05, 0.2),
        new THREE.Vector3((p[0] - 0.15) * 0.5, 0.45, (p[2] + 0.2) * 0.5),
        new THREE.Vector3(p[0], p[1], p[2])
      );
      g.add(mesh(new THREE.TubeGeometry(curve, 20, 0.012, 6, false), std(0xffe0a8, { emissive: 0xffc978, emissiveIntensity: 0.7 }), 0, 0, 0));
    });
    const pack = mesh(new THREE.BoxGeometry(0.1, 0.08, 0.08), std(0xd9a066), 0.2, -0.1, 0.35);
    g.add(pack);
    g.userData.pack = pack;
    return g;
  }

  function buildIndustria() {
    const g = stage();
    g.add(mesh(new THREE.BoxGeometry(1.7, 0.06, 0.38), std(0x2c3138, { metalness: 0.4, roughness: 0.45 }), 0, -0.48, 0.15));
    g.add(mesh(new THREE.BoxGeometry(1.7, 0.02, 0.28), std(0x1a1d22, { roughness: 0.6 }), 0, -0.44, 0.15));
    const steel = std(0xe4e8ee, { metalness: 0.9, roughness: 0.22 });
    const dark = std(0x3a404a, { metalness: 0.55, roughness: 0.35 });
    const arm = new THREE.Group();
    arm.scale.set(1.35, 1.35, 1.35);
    arm.add(mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.1, 16), dark, 0, -0.42, -0.28));
    const shoulder = new THREE.Group();
    shoulder.position.set(0, -0.34, -0.28);
    shoulder.add(mesh(new THREE.SphereGeometry(0.07, 12, 12), steel, 0, 0, 0));
    shoulder.add(mesh(new THREE.BoxGeometry(0.1, 0.46, 0.1), steel, 0, 0.24, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, 0.4, 0);
    elbow.add(mesh(new THREE.SphereGeometry(0.055, 12, 12), dark, 0, 0, 0));
    elbow.add(mesh(new THREE.BoxGeometry(0.08, 0.38, 0.08), steel, 0, 0.2, 0));
    elbow.add(mesh(new THREE.BoxGeometry(0.12, 0.04, 0.04), dark, 0, 0.34, 0));
    const led = mesh(new THREE.TorusGeometry(0.08, 0.012, 8, 20), std(0x7ef0ff, { emissive: 0x3ad0ea, emissiveIntensity: 1.1 }), 0, 0.02, 0);
    led.rotation.x = Math.PI / 2;
    shoulder.add(led);
    shoulder.add(elbow);
    arm.add(shoulder);
    g.add(arm);
    const boxA = mesh(new THREE.BoxGeometry(0.14, 0.1, 0.12), std(0xc9844a), -0.45, -0.38, 0.15);
    const boxB = mesh(new THREE.BoxGeometry(0.12, 0.1, 0.12), std(0xd7c4a0), 0.15, -0.38, 0.15);
    g.add(boxA, boxB);
    g.userData.arm = shoulder;
    g.userData.elbow = elbow;
    g.userData.boxes = [boxA, boxB];
    return g;
  }

  function buildSalud() {
    const g = stage();
    const glass = phys(0xb9f3ff, { transmission: 0.55, transparent: true, opacity: 0.55, roughness: 0.08, thickness: 0.4 });
    for (let i = 0; i < 14; i += 1) {
      const t = i / 13;
      const y = -0.42 + t * 0.95;
      const a = t * Math.PI * 3.2;
      g.add(mesh(new THREE.SphereGeometry(0.045, 10, 10), glass, Math.cos(a) * 0.22, y, Math.sin(a) * 0.22));
      g.add(mesh(new THREE.SphereGeometry(0.045, 10, 10), glass, Math.cos(a + Math.PI) * 0.22, y, Math.sin(a + Math.PI) * 0.22));
    }
    const pts = [];
    for (let i = 0; i <= 40; i += 1) {
      const x = -0.85 + (i / 40) * 1.7;
      let y = -0.05;
      const p = i % 20;
      if (p === 8) y = 0.08;
      if (p === 9) y = -0.18;
      if (p === 10) y = 0.38;
      if (p === 11) y = -0.28;
      if (p === 12) y = 0.02;
      pts.push(new THREE.Vector3(x, y, 0.38));
    }
    const ecg = new THREE.CatmullRomCurve3(pts);
    g.add(mesh(new THREE.TubeGeometry(ecg, 80, 0.018, 8, false), std(0x5ef0e6, { emissive: 0x2ad4c8, emissiveIntensity: 0.9, roughness: 0.25 }), 0, 0, 0));
    g.add(mesh(new THREE.SphereGeometry(0.05, 12, 12), std(0xff6b6b, { emissive: 0xff4d4d, emissiveIntensity: 0.7 }), 0.15, 0.33, 0.38));
    return g;
  }

  function buildConstruccion() {
    const g = stage();
    const plan = mesh(new THREE.BoxGeometry(1.8, 0.03, 1.3), std(0x1d3a62, { roughness: 0.7 }), 0, -0.56, 0);
    g.add(plan);
    const beam = std(0xd5dde6, { metalness: 0.45, roughness: 0.35 });
    for (let x = -0.35; x <= 0.35; x += 0.35) {
      for (let z = -0.22; z <= 0.22; z += 0.44) {
        g.add(mesh(new THREE.BoxGeometry(0.04, 0.7, 0.04), beam, x, -0.18, z));
      }
    }
    for (let i = 0; i < 3; i += 1) {
      g.add(mesh(new THREE.BoxGeometry(0.85, 0.035, 0.55), std(0xc5b49a, { roughness: 0.7 }), 0, -0.42 + i * 0.24, 0));
    }
    const scaffold = std(0x9aa3ad, { metalness: 0.7, roughness: 0.3 });
    g.add(mesh(new THREE.BoxGeometry(0.02, 0.62, 0.02), scaffold, 0.52, -0.22, 0.32));
    g.add(mesh(new THREE.BoxGeometry(0.02, 0.62, 0.02), scaffold, 0.52, -0.22, -0.32));
    g.add(mesh(new THREE.BoxGeometry(0.02, 0.02, 0.66), scaffold, 0.52, 0.05, 0));
    const crane = new THREE.Group();
    crane.add(mesh(new THREE.BoxGeometry(0.05, 0.95, 0.05), std(0xf0c23a, { roughness: 0.4 }), 0, 0, 0));
    crane.add(mesh(new THREE.BoxGeometry(0.7, 0.04, 0.04), std(0xf0c23a), 0.28, 0.46, 0));
    crane.add(mesh(new THREE.BoxGeometry(0.16, 0.08, 0.1), std(0xd9dde4, { metalness: 0.4 }), -0.12, 0.42, 0));
    crane.position.set(-0.62, -0.1, 0.28);
    g.add(crane);
    g.userData.crane = crane;
    return g;
  }

  function buildEnergia() {
    const g = stage();
    g.add(mesh(new THREE.CylinderGeometry(1.2, 1.25, 0.06, 32), std(0xc4a574, { roughness: 0.95 }), 0, -0.54, 0));
    const panelMat = std(0x123a78, { metalness: 0.35, roughness: 0.28 });
    const grid = std(0xd5dde8, { metalness: 0.6, roughness: 0.3 });
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        const panel = new THREE.Group();
        panel.add(mesh(new THREE.BoxGeometry(0.38, 0.025, 0.26), panelMat, 0, 0, 0));
        panel.add(mesh(new THREE.BoxGeometry(0.38, 0.008, 0.012), grid, 0, 0.016, 0));
        panel.add(mesh(new THREE.BoxGeometry(0.012, 0.008, 0.26), grid, 0, 0.016, 0));
        panel.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 8), std(0x8d939c, { metalness: 0.7 }), 0, -0.08, 0));
        panel.position.set(-0.46 + c * 0.4, -0.32, -0.22 + r * 0.34);
        panel.rotation.x = -0.5;
        g.add(panel);
      }
    }
    const sun = mesh(new THREE.SphereGeometry(0.14, 20, 16), std(0xffd27a, { emissive: 0xffb347, emissiveIntensity: 1.2, roughness: 0.3 }), 0.62, 0.42, -0.15);
    const halo = mesh(new THREE.SphereGeometry(0.22, 16, 12), phys(0xffe2a8, { transparent: true, opacity: 0.22, roughness: 0.2 }), 0.62, 0.42, -0.15);
    g.add(sun, halo);
    g.add(mesh(new THREE.BoxGeometry(0.22, 0.28, 0.16), std(0x2c333c, { metalness: 0.4, roughness: 0.4 }), 0.62, -0.38, 0.38));
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.04, 0.02), std(0x7dffb2, { emissive: 0x3dcc7a, emissiveIntensity: 0.8 }), 0.62, -0.3, 0.47));
    const sparks = [];
    for (let i = 0; i < 10; i += 1) {
      const spark = mesh(new THREE.SphereGeometry(0.018, 8, 8), std(0xffd27a, { emissive: 0xffc15a, emissiveIntensity: 1 }), 0, 0, 0);
      sparks.push(spark);
      g.add(spark);
    }
    g.userData.sparks = sparks;
    return g;
  }

  const builders = {
    mineria: buildMineria,
    agro: buildAgro,
    turismo: buildTurismo,
    comercio: buildComercio,
    industria: buildIndustria,
    salud: buildSalud,
    construccion: buildConstruccion,
    energia: buildEnergia,
  };

  function addLights(scene) {
    scene.add(new THREE.HemisphereLight(0xc9d7ff, 0x3a2a22, 0.85));
    const key = new THREE.DirectionalLight(0xffe2c4, 1.55);
    key.position.set(2.2, 3.4, 2.4);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 12;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9eb6ff, 0.7);
    rim.position.set(-2.4, 1.4, -2.2);
    scene.add(rim);
  }

  const views = [];
  for (const card of cards) {
    const canvas = card.querySelector("canvas");
    const kind = card.getAttribute("data-vertical");
    const renderer = await makeRenderer(canvas);
    renderer.setClearColor(0x14132c, 1);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x14132c);
    scene.fog = new THREE.Fog(0x14132c, 4.5, 8);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    camera.position.set(1.85, 1.25, 2.05);
    camera.lookAt(0, -0.08, 0);
    addLights(scene);
    const model = builders[kind]();
    scene.add(model);
    views.push({ card, canvas, renderer, scene, camera, model, hot: false, kind });
  }

  function resize(view) {
    const w = view.canvas.clientWidth || 220;
    const h = view.canvas.clientHeight || 180;
    view.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    view.renderer.setSize(w, h, false);
    view.camera.aspect = w / Math.max(h, 1);
    view.camera.updateProjectionMatrix();
  }

  function animateModel(view, t) {
    const m = view.model;
    if (view.kind === "turismo" && m.userData.train) {
      const p = m.userData.curve.getPoint((t * 0.12) % 1);
      const tangent = m.userData.curve.getTangent((t * 0.12) % 1);
      m.userData.train.position.copy(p);
      m.userData.train.rotation.y = Math.atan2(tangent.x, tangent.z);
    }
    if (view.kind === "industria") {
      m.userData.arm.rotation.z = Math.sin(t * 1.1) * 0.35;
      m.userData.elbow.rotation.z = Math.sin(t * 1.1 + 0.8) * 0.45;
      m.userData.boxes.forEach((box, i) => {
        box.position.x = -0.7 + ((t * 0.25 + i * 0.55) % 1.5);
      });
    }
    if (view.kind === "construccion" && m.userData.crane) m.userData.crane.rotation.y = t * 0.35;
    if (view.kind === "comercio" && m.userData.pack) m.userData.pack.position.y = -0.1 + Math.sin(t * 2) * 0.04;
    if (view.kind === "energia" && m.userData.sparks) {
      m.userData.sparks.forEach((spark, i) => {
        const u = (t * 0.35 + i / 10) % 1;
        spark.position.set(0.62 - u * 0.7, 0.35 - u * 0.6, -0.1 + u * 0.4);
      });
    }
  }

  function draw(view, t) {
    if (!reduced) {
      view.model.rotation.y = Math.sin(t * 0.25) * 0.35 + (view.hot ? 0.25 : 0);
      view.model.rotation.x = view.hot ? -0.08 : 0;
      animateModel(view, t);
    }
    view.renderer.render(view.scene, view.camera);
  }

  views.forEach((view) => {
    resize(view);
    view.card.addEventListener("pointerenter", () => { view.hot = true; });
    view.card.addEventListener("pointerleave", () => { view.hot = false; });
    view.card.addEventListener("click", () => {
      views.forEach((item) => item.card.classList.toggle("is-active", item === view));
      view.hot = true;
    });
  });
  window.addEventListener("resize", () => views.forEach(resize));

  const section = document.getElementById("verticales");
  let visible = true;
  if ("IntersectionObserver" in window && section) {
    visible = false;
    new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
    }, { threshold: 0.05 }).observe(section);
  }

  function frame(now) {
    if (visible) views.forEach((view) => draw(view, now * 0.001));
    if (!reduced) requestAnimationFrame(frame);
  }
  views.forEach((view) => draw(view, 0.6));
  if (!reduced) requestAnimationFrame(frame);

  window.__JUJUY_VERTICALES__ = { backend: webgpu ? "webgpu" : "webgl", count: views.length, reduced };
})().catch((error) => {
  console.error("No se pudieron iniciar los dioramas 3D de las verticales.", error);
});
