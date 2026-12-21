/* Visuales 3D de las 8 verticales. WebGPU si hay adaptador; si no, WebGL.
   Con prefers-reduced-motion se dibuja un solo cuadro. */
(async function () {
  const cards = [...document.querySelectorAll("[data-vertical]")];
  if (!cards.length) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dark = () => document.documentElement.getAttribute("data-theme") === "dark";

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
    const THREE = await import("./vendor/three.module.js");
    return { THREE, webgpu: false };
  }

  const { THREE, webgpu } = await loadThree();

  async function makeRenderer(canvas) {
    if (webgpu) {
      const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
      await renderer.init();
      return renderer;
    }
    return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  }

  function palette() {
    return dark()
      ? { ink: 0xf5f4ef, violet: 0xb18cff, lilac: 0xd7c4ff, paper: 0x191723 }
      : { ink: 0x14134d, violet: 0x7b37e5, lilac: 0xa77bff, paper: 0xfbfbf7 };
  }

  function mat(THREE, color, extras) {
    return new THREE.MeshStandardMaterial(Object.assign({
      color,
      roughness: 0.42,
      metalness: 0.18,
    }, extras || {}));
  }

  function build(kind, colors) {
    const group = new THREE.Group();
    const violet = mat(THREE, colors.violet);
    const ink = mat(THREE, colors.ink);
    const lilac = mat(THREE, colors.lilac, { transparent: true, opacity: 0.9 });

    if (kind === "mineria") {
      for (let i = 0; i < 5; i += 1) {
        const crystal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.7 + (i % 3) * 0.18, 6), i % 2 ? violet : lilac);
        crystal.position.set((i - 2) * 0.38, 0.1, (i % 2) * 0.2 - 0.1);
        group.add(crystal);
      }
      const salar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.08, 6), ink);
      salar.position.y = -0.42;
      group.add(salar);
    }

    if (kind === "agro") {
      for (let i = 0; i < 4; i += 1) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.15, 8), violet);
        stalk.position.set(-0.55 + i * 0.22, 0.1, 0.15);
        group.add(stalk);
      }
      for (let i = 0; i < 3; i += 1) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lilac);
        leaf.scale.set(1.3, 0.18, 0.7);
        leaf.position.set(0.35, -0.05 + i * 0.28, -0.15);
        leaf.rotation.z = 0.5;
        group.add(leaf);
      }
      for (let i = 0; i < 3; i += 1) {
        const furrow = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.08), ink);
        furrow.position.set(0, -0.55, -0.35 + i * 0.28);
        group.add(furrow);
      }
    }

    if (kind === "comercio") {
      const points = [
        [-0.6, 0.2, 0], [0.1, 0.55, 0.2], [0.65, 0.1, -0.1],
        [-0.2, -0.35, 0.25], [0.45, -0.4, 0],
      ];
      points.forEach((p, i) => {
        const node = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), i % 2 ? violet : lilac);
        node.position.set(...p);
        group.add(node);
      });
      const lineMat = new THREE.LineBasicMaterial({ color: colors.ink });
      for (let i = 0; i < points.length; i += 1) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        const geo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(...a),
          new THREE.Vector3(...b),
        ]);
        group.add(new THREE.Line(geo, lineMat));
      }
    }

    if (kind === "turismo") {
      const bands = [0x7b37e5, 0xa77bff, 0x14134d, 0xc9b6ff];
      bands.forEach((color, i) => {
        const layer = new THREE.Mesh(new THREE.BoxGeometry(1.5 - i * 0.18, 0.16, 0.7), mat(THREE, dark() && i === 2 ? 0xf5f4ef : color));
        layer.position.set(0, -0.4 + i * 0.22, 0);
        group.add(layer);
      });
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.7, -0.2, 0.4),
        new THREE.Vector3(-0.1, 0.15, 0.45),
        new THREE.Vector3(0.55, 0.05, 0.35),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.035, 8, false), violet));
    }

    if (kind === "industria") {
      function gear(radius, teeth, color) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.16, 20), color));
        for (let i = 0; i < teeth; i += 1) {
          const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.16), color);
          const a = (i / teeth) * Math.PI * 2;
          tooth.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius);
          tooth.rotation.y = -a;
          g.add(tooth);
        }
        g.rotation.x = Math.PI / 2;
        return g;
      }
      const a = gear(0.42, 10, violet);
      const b = gear(0.28, 8, lilac);
      a.position.x = -0.28;
      b.position.set(0.42, 0.05, 0);
      group.add(a, b);
      group.userData.spin = [a, b];
    }

    if (kind === "salud") {
      for (let i = 0; i < 18; i += 1) {
        const t = i / 17;
        const y = -0.7 + t * 1.4;
        const a = t * Math.PI * 3;
        const left = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), violet);
        const right = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), lilac);
        left.position.set(Math.cos(a) * 0.32, y, Math.sin(a) * 0.32);
        right.position.set(Math.cos(a + Math.PI) * 0.32, y, Math.sin(a + Math.PI) * 0.32);
        group.add(left, right);
        if (i % 3 === 0) {
          const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.64, 6), ink);
          rung.position.y = y;
          rung.rotation.z = Math.PI / 2;
          rung.rotation.y = -a;
          group.add(rung);
        }
      }
    }

    if (kind === "construccion") {
      const frame = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(1.1, 0.9, 0.8)),
        new THREE.LineBasicMaterial({ color: colors.violet })
      );
      group.add(frame);
      for (let i = 0; i < 3; i += 1) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.04), ink);
        beam.position.y = -0.3 + i * 0.3;
        group.add(beam);
      }
      const volume = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.4), lilac);
      volume.position.set(0.15, -0.1, 0);
      group.add(volume);
    }

    if (kind === "energia") {
      for (let r = 0; r < 2; r += 1) {
        for (let c = 0; c < 3; c += 1) {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.32), violet);
          panel.position.set(-0.42 + c * 0.42, 0.05, -0.2 + r * 0.34);
          panel.rotation.x = -0.45;
          group.add(panel);
        }
      }
      const sun = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), lilac);
      sun.position.set(0.55, 0.55, 0.2);
      group.add(sun);
    }

    return group;
  }

  const views = [];
  for (const card of cards) {
    const canvas = card.querySelector("canvas");
    const kind = card.getAttribute("data-vertical");
    const renderer = await makeRenderer(canvas);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 20);
    camera.position.set(0, 0.28, 2.55);
    const colors = palette();
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(2, 3, 4);
    scene.add(key);
    const model = build(kind, colors);
    scene.add(model);
    views.push({ card, canvas, renderer, scene, camera, model, hot: false });
  }

  function resize(view) {
    const w = view.canvas.clientWidth || 160;
    const h = view.canvas.clientHeight || 120;
    view.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    view.renderer.setSize(w, h, false);
    view.camera.aspect = w / Math.max(h, 1);
    view.camera.updateProjectionMatrix();
  }

  function draw(view, t) {
    const speed = view.hot ? 0.9 : 0.35;
    if (!reduced) view.model.rotation.y = t * speed;
    if (view.model.userData.spin && !reduced) {
      view.model.userData.spin[0].rotation.z = t * 0.8;
      view.model.userData.spin[1].rotation.z = -t * 1.1;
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

  new MutationObserver(() => {
    const colors = palette();
    views.forEach((view) => {
      view.scene.remove(view.model);
      view.model = build(view.card.getAttribute("data-vertical"), colors);
      view.scene.add(view.model);
      draw(view, performance.now() * 0.001);
    });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  const section = document.getElementById("verticales");
  let visible = true;
  if ("IntersectionObserver" in window && section) {
    visible = false;
    new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
    }, { threshold: 0.08 }).observe(section);
  }

  function frame(now) {
    if (visible) views.forEach((view) => draw(view, now * 0.001));
    if (!reduced) requestAnimationFrame(frame);
  }

  views.forEach((view) => draw(view, 0.4));
  if (!reduced) requestAnimationFrame(frame);

  window.__JUJUY_VERTICALES__ = {
    backend: webgpu ? "webgpu" : "webgl",
    count: views.length,
    reduced,
  };
})().catch((error) => {
  console.error("No se pudieron iniciar los visuales 3D de las verticales.", error);
});
