const NAVY = 0x14134d;
const VIOLET = 0x7b37e5;
const LILAC = 0xa77bff;

async function canUseWebGPU() {
  if (typeof navigator === "undefined" || !navigator.gpu) return false;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    return !!adapter;
  } catch {
    return false;
  }
}

async function createRenderer(canvas) {
  if (await canUseWebGPU()) {
    try {
      const { WebGPURenderer } = await import("three/webgpu");
      const renderer = new WebGPURenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
      await renderer.init();
      const THREE = await import("three/webgpu");
      return { renderer, THREE, backend: "webgpu" };
    } catch (error) {
      console.warn("WebGPU no inició; se usa WebGL.", error);
    }
  }

  const THREE = await import("three");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  return { renderer, THREE, backend: "webgl" };
}

function buildScene(THREE) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(NAVY, 0.045);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  camera.position.set(0, 0.4, 9.2);

  const group = new THREE.Group();
  scene.add(group);

  const ambient = new THREE.AmbientLight(0x8f86d8, 0.55);
  const key = new THREE.PointLight(LILAC, 18, 28);
  key.position.set(3.2, 2.4, 4);
  const fill = new THREE.PointLight(VIOLET, 10, 24);
  fill.position.set(-4, -1.5, 2);
  scene.add(ambient, key, fill);

  const nodeCount = 86;
  const positions = [];
  const nodes = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.045, 12, 12),
    new THREE.MeshStandardMaterial({
      color: LILAC,
      emissive: VIOLET,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.2,
    }),
    nodeCount
  );

  const dummy = new THREE.Object3D();
  for (let i = 0; i < nodeCount; i += 1) {
    const t = i / nodeCount;
    const radius = 1.6 + (i % 7) * 0.28;
    const angle = t * Math.PI * 8.4;
    const x = Math.cos(angle) * radius * (0.72 + (i % 5) * 0.05);
    const y = Math.sin(angle * 0.7) * 1.35 + ((i % 9) - 4) * 0.08;
    const z = Math.sin(angle) * radius * 0.55 - 1.2;
    positions.push(new THREE.Vector3(x, y, z));
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(0.7 + (i % 4) * 0.18);
    dummy.updateMatrix();
    nodes.setMatrixAt(i, dummy.matrix);
  }
  group.add(nodes);

  const linePositions = [];
  for (let i = 0; i < nodeCount; i += 1) {
    const a = positions[i];
    const b = positions[(i + 7) % nodeCount];
    const c = positions[(i + 13) % nodeCount];
    if (a.distanceTo(b) < 2.4) linePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    if (a.distanceTo(c) < 2.1) linePositions.push(a.x, a.y, a.z, c.x, c.y, c.z);
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
  const lines = new THREE.LineSegments(
    lineGeo,
    new THREE.LineBasicMaterial({ color: 0x8d78ff, transparent: true, opacity: 0.28 })
  );
  group.add(lines);

  const rings = new THREE.Group();
  for (let i = 0; i < 4; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.1 + i * 0.55, 0.008, 8, 128),
      new THREE.MeshBasicMaterial({
        color: i % 2 ? LILAC : VIOLET,
        transparent: true,
        opacity: 0.42 - i * 0.06,
      })
    );
    ring.rotation.x = Math.PI / 2.4 + i * 0.18;
    ring.rotation.y = i * 0.35;
    rings.add(ring);
  }
  group.add(rings);

  const field = new THREE.Points(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        Array.from({ length: 420 }, () => (Math.random() - 0.5) * 16),
        3
      )
    ),
    new THREE.PointsMaterial({
      color: 0xcbb8ff,
      size: 0.025,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  scene.add(field);

  return { scene, camera, group, rings, field };
}

export async function mountHero(canvas) {
  if (!canvas) return null;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { renderer, THREE, backend } = await createRenderer(canvas);
  const { scene, camera, group, rings, field } = buildScene(THREE);

  const pointer = { x: 0, y: 0 };
  const target = { x: 0, y: 0 };

  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  }

  function draw(time) {
    const t = time * 0.001;
    group.rotation.y = t * 0.08 + pointer.x * 0.18;
    group.rotation.x = Math.sin(t * 0.22) * 0.05 + pointer.y * 0.08;
    rings.rotation.z = t * 0.05;
    field.rotation.y = t * 0.015;
    camera.position.x += (pointer.x * 0.35 - camera.position.x) * 0.04;
    camera.position.y += (0.4 + pointer.y * 0.2 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }

  resize();
  renderer.render(scene, camera);
  canvas.dataset.backend = backend;
  canvas.dataset.ready = "true";
  window.__JUJUY_HERO__ = { backend, reduced };

  if (reduced) {
    window.addEventListener("resize", () => {
      resize();
      renderer.render(scene, camera);
    });
    return { backend, reduced };
  }

  const onPointer = (event) => {
    const rect = canvas.getBoundingClientRect();
    target.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    target.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("resize", resize);

  let frame = 0;
  const loop = (time) => {
    pointer.x += (target.x - pointer.x) * 0.05;
    pointer.y += (target.y - pointer.y) * 0.05;
    draw(time);
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  return {
    backend,
    reduced,
    stop() {
      cancelAnimationFrame(frame);
    },
  };
}
