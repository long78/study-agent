/* ==========================================================================
   StudyAgent — Three.js 3D Spatial Engine & Interactive 3D Card Tilt
   Single WebGL context: Knowledge Astrolabe + Floating Polyhedra + Stardust
   ========================================================================== */
(function () {
  const prefersReduced = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- 1. 3D Pointer Tilt & Specular Sheen ---------------- */
  function initTilt3D() {
    if (prefersReduced()) return;
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;

    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest('.card-3d');
      if (!card || card.dataset.noTilt === 'true') return;
      const rect = card.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;

      card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      card.style.setProperty('--my', (py * 100).toFixed(1) + '%');

      // Gentle tilt only on compact interactive cards (not tall form/analysis panels)
      if (card.dataset.tilt === 'true') {
        const maxDeg = Number(card.dataset.tiltMax || 5.5);
        const rx = (0.5 - py) * maxDeg * 2;
        const ry = (px - 0.5) * maxDeg * 2;
        card.style.transform = `perspective(950px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(6px)`;
      }
    }, { passive: true });

    document.addEventListener('pointerout', (e) => {
      const card = e.target.closest('.card-3d');
      if (!card || card.dataset.tilt !== 'true') return;
      if (e.relatedTarget && card.contains(e.relatedTarget)) return;
      card.style.transform = '';
    }, { passive: true });
  }

  /* ---------------- 2. Celebratory 3D Confetti Burst ---------------- */
  function burstConfetti(count = 28) {
    if (prefersReduced()) return;
    const layer = document.getElementById('confettiLayer');
    if (!layer) return;
    const colors = ['#14e2c6', '#38bdf8', '#fbbf24', '#22c55e', '#fb7185', '#f3f6fb'];
    const cx = window.innerWidth * 0.5;
    const cy = window.innerHeight * 0.38;

    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      const size = 6 + Math.random() * 6;
      el.style.cssText = `
        position:absolute;
        left:${cx}px;top:${cy}px;
        width:${size}px;height:${size * (0.5 + Math.random() * 0.8)}px;
        background:${colors[i % colors.length]};
        border-radius:${Math.random() > 0.5 ? '2px' : '50%'};
        box-shadow:0 0 10px ${colors[i % colors.length]}88;
        will-change:transform,opacity;
      `;
      layer.appendChild(el);
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const dist = 90 + Math.random() * 210;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist - 70;

      if (window.gsap) {
        gsap.to(el, {
          x: dx,
          y: dy + 160,
          rotationX: (Math.random() - 0.5) * 720,
          rotationY: (Math.random() - 0.5) * 720,
          rotationZ: (Math.random() - 0.5) * 540,
          opacity: 0,
          duration: 1.05 + Math.random() * 0.55,
          ease: 'power3.out',
          onComplete: () => el.remove(),
        });
      } else {
        setTimeout(() => el.remove(), 1200);
      }
    }
  }

  /* ---------------- 3. Three.js WebGL 3D Scene ---------------- */
  const state = {
    mode: 'auth',
    analyzing: false,
    pulseEnergy: 0,
    targetX: -2.4,
    targetY: 0.45,
    targetZ: -0.2,
    targetScale: 1.02,
    mouseX: 0,
    mouseY: 0,
    smoothMX: 0,
    smoothMY: 0,
    accentColor: 0x14e2c6,
    secondaryColor: 0x38bdf8,
  };

  const MODE_PRESETS = {
    auth:   { x: -2.45, y: 1.28, z: -0.45, scale: 0.78, accent: 0x14e2c6, sec: 0x38bdf8 },
    dash:   { x: 3.45,  y: 0.45, z: -3.4,  scale: 1.12, accent: 0x14e2c6, sec: 0x38bdf8 },
    agent:  { x: 3.2,   y: 0.2,  z: -3.0,  scale: 1.18, accent: 0x0ea5e9, sec: 0x14e2c6 },
    sched:  { x: -3.3,  y: 0.35, z: -3.3,  scale: 1.08, accent: 0xfbbf24, sec: 0xfb7185 },
    stages: { x: 2.8,   y: -0.05, z: -2.5, scale: 1.16, accent: 0xfbbf24, sec: 0x14e2c6 },
    prog:   { x: -3.2,  y: 0.35, z: -3.3,  scale: 1.12, accent: 0x22c55e, sec: 0x14e2c6 },
  };

  function getResponsivePreset(mode) {
    const p = MODE_PRESETS[mode] || MODE_PRESETS.dash;
    const isNarrow = window.innerWidth <= 1024;
    if (mode === 'auth' && isNarrow) {
      return { ...p, x: 0, y: 2.05, z: -1.4, scale: 0.65 };
    }
    if (isNarrow) {
      return { ...p, x: 0, y: 0.9, z: -4.4, scale: 0.8 };
    }
    return p;
  }

  let lightAccent = null;
  let lightSec = null;
  let shockRing = null;
  let coreWireMat = null;
  let outerWireMat = null;

  function initWebGL() {
    const canvas = document.getElementById('bg3d');
    if (!canvas || !window.THREE) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return; // Fallback smoothly to CSS ambient mesh
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06090f, 0.055);

    const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 60);
    camera.position.set(0, 0.2, 7.6);

    // Lighting
    const ambient = new THREE.AmbientLight(0x9cb3d1, 0.65);
    scene.add(ambient);

    lightAccent = new THREE.PointLight(0x14e2c6, 2.8, 22);
    lightAccent.position.set(-4, 3.5, 5);
    scene.add(lightAccent);

    lightSec = new THREE.PointLight(0x38bdf8, 2.2, 22);
    lightSec.position.set(4.5, -2.5, 4);
    scene.add(lightSec);

    const rimLight = new THREE.PointLight(0xfbbf24, 1.35, 18);
    rimLight.position.set(0, 5, -3);
    scene.add(rimLight);

    // ---- Central 3D Knowledge Astrolabe ----
    const coreGroup = new THREE.Group();
    const initialP = getResponsivePreset('auth');
    coreGroup.position.set(initialP.x, initialP.y, initialP.z);
    coreGroup.scale.setScalar(initialP.scale);
    scene.add(coreGroup);

    // Inner Obsidian Faceted Crystal
    const innerGeo = new THREE.IcosahedronGeometry(1.18, 0);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x0c1626,
      metalness: 0.78,
      roughness: 0.18,
      emissive: 0x052b2a,
      emissiveIntensity: 0.55,
      flatShading: true,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    coreGroup.add(innerMesh);

    // Inner Glowing Energy Edges
    coreWireMat = new THREE.MeshBasicMaterial({
      color: 0x14e2c6,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    });
    const innerWire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.22, 0), coreWireMat);
    coreGroup.add(innerWire);

    // Outer Geodesic Lattice
    outerWireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.17,
    });
    const outerMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), outerWireMat);
    coreGroup.add(outerMesh);

    // 3 Gyroscopic Orbital Rings
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.022, 14, 96),
      new THREE.MeshBasicMaterial({ color: 0x14e2c6, transparent: true, opacity: 0.58 })
    );
    ring1.rotation.set(Math.PI * 0.36, Math.PI * 0.12, 0);
    coreGroup.add(ring1);

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(2.55, 0.015, 12, 96),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.34 })
    );
    ring2.rotation.set(-Math.PI * 0.28, Math.PI * 0.42, 0);
    coreGroup.add(ring2);

    const ring3 = new THREE.Mesh(
      new THREE.TorusGeometry(1.92, 0.014, 12, 84),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.45 })
    );
    ring3.rotation.set(Math.PI * 0.15, -Math.PI * 0.35, Math.PI * 0.2);
    coreGroup.add(ring3);

    // Orbiting Satellite Nodes on Ring 1 & Ring 3
    const sat1 = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({ color: 0x14e2c6, emissive: 0x14e2c6, emissiveIntensity: 0.9, metalness: 0.5, roughness: 0.2 })
    );
    sat1.position.set(2.15, 0, 0);
    ring1.add(sat1);

    const sat2 = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.09, 0),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xfbbf24, emissiveIntensity: 0.95, metalness: 0.4, roughness: 0.2 })
    );
    sat2.position.set(-1.92, 0, 0);
    ring3.add(sat2);

    // Shockwave Pulse Ring (expands on XP gain / login)
    shockRing = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 1.56, 64),
      new THREE.MeshBasicMaterial({ color: 0x14e2c6, side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    coreGroup.add(shockRing);

    // ---- Floating Polyhedra Shards ----
    const shards = [];
    const shardGeos = [
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.TetrahedronGeometry(0.2, 0),
      new THREE.IcosahedronGeometry(0.14, 0),
    ];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0x14e2c6 : i % 3 === 1 ? 0x38bdf8 : 0xfbbf24,
        metalness: 0.6,
        roughness: 0.25,
        wireframe: i % 2 === 0,
        transparent: true,
        opacity: 0.45,
      });
      const m = new THREE.Mesh(shardGeos[i % shardGeos.length], mat);
      const angle = (i / 14) * Math.PI * 2;
      const rad = 4.2 + (i % 4) * 1.4;
      m.position.set(
        Math.cos(angle) * rad,
        (Math.random() - 0.5) * 5.2,
        -2.5 - Math.random() * 5.5
      );
      m.userData = {
        baseY: m.position.y,
        speed: 0.4 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        rotX: (Math.random() - 0.5) * 0.014,
        rotY: (Math.random() - 0.5) * 0.018,
      };
      scene.add(m);
      shards.push(m);
    }

    // ---- Spatial Perspective Horizon Grid ----
    const grid = new THREE.GridHelper(34, 34, 0x14e2c6, 0x142238);
    grid.position.set(0, -3.9, -4);
    grid.material.transparent = true;
    grid.material.opacity = 0.2;
    scene.add(grid);

    // ---- Volumetric Starfield Dust ----
    const starCount = 380;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const c1 = new THREE.Color(0x14e2c6);
    const c2 = new THREE.Color(0x38bdf8);
    const c3 = new THREE.Color(0xfbbf24);

    for (let i = 0; i < starCount; i++) {
      positions[i * 3]     = (Math.random() - 0.5) * 24;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 16 - 3;
      const pick = i % 5 === 0 ? c3 : i % 2 === 0 ? c1 : c2;
      colors[i * 3]     = pick.r;
      colors[i * 3 + 1] = pick.g;
      colors[i * 3 + 2] = pick.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.052,
      vertexColors: true,
      transparent: true,
      opacity: 0.7,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Pointer tracking
    window.addEventListener('pointermove', (e) => {
      state.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      state.mouseY = -(e.clientY / window.innerHeight) * 2 + 1;
    }, { passive: true });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      applyModeTarget(state.mode);
    });

    function applyModeTarget(mode) {
      const p = getResponsivePreset(mode);
      state.targetX = p.x;
      state.targetY = p.y;
      state.targetZ = p.z;
      state.targetScale = p.scale;
      state.accentColor = p.accent;
      state.secondaryColor = p.sec;
    }

    const tmpColorA = new THREE.Color();
    const tmpColorB = new THREE.Color();
    const clock = new THREE.Clock();
    const reduced = prefersReduced();

    function animate() {
      if (!reduced) requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const speedMul = (state.analyzing ? 3.2 : 1) + state.pulseEnergy * 3.8;

      state.pulseEnergy *= 0.94;
      state.smoothMX += (state.mouseX - state.smoothMX) * 0.045;
      state.smoothMY += (state.mouseY - state.smoothMY) * 0.045;

      // Smoothly transition Astrolabe position & scale
      coreGroup.position.x += (state.targetX + state.smoothMX * 0.45 - coreGroup.position.x) * 0.05;
      coreGroup.position.y += (state.targetY + Math.sin(t * 0.9) * 0.14 + state.smoothMY * 0.35 - coreGroup.position.y) * 0.05;
      coreGroup.position.z += (state.targetZ - coreGroup.position.z) * 0.05;
      const s = coreGroup.scale.x + (state.targetScale - coreGroup.scale.x) * 0.05;
      coreGroup.scale.setScalar(s);

      // Rotate crystal & gyro rings
      innerMesh.rotation.y += 0.0055 * speedMul;
      innerMesh.rotation.x += 0.0028 * speedMul;
      innerWire.rotation.copy(innerMesh.rotation);
      outerMesh.rotation.y -= 0.0032 * speedMul;
      outerMesh.rotation.z += 0.002 * speedMul;

      ring1.rotation.z += 0.0085 * speedMul;
      ring1.rotation.x = Math.PI * 0.36 + Math.sin(t * 0.4) * 0.14;
      ring2.rotation.z -= 0.006 * speedMul;
      ring2.rotation.y += 0.003 * speedMul;
      ring3.rotation.z += 0.011 * speedMul;

      // Subtle color morph
      tmpColorA.setHex(state.accentColor);
      tmpColorB.setHex(state.secondaryColor);
      lightAccent.color.lerp(tmpColorA, 0.04);
      lightSec.color.lerp(tmpColorB, 0.04);
      coreWireMat.color.lerp(tmpColorA, 0.04);
      outerWireMat.color.lerp(tmpColorB, 0.04);

      // Shockwave decay
      if (shockRing.material.opacity > 0.01) {
        shockRing.scale.addScalar(0.065);
        shockRing.material.opacity *= 0.91;
      }

      // Shards floating
      for (let i = 0; i < shards.length; i++) {
        const sh = shards[i];
        sh.position.y = sh.userData.baseY + Math.sin(t * sh.userData.speed + sh.userData.phase) * 0.35;
        sh.rotation.x += sh.userData.rotX;
        sh.rotation.y += sh.userData.rotY;
      }

      // Subtle starfield drift & camera parallax
      stars.rotation.y = t * 0.016 + state.smoothMX * 0.06;
      stars.rotation.x = state.smoothMY * 0.04;
      grid.position.z = -4 + ((t * 0.35) % 1);

      camera.position.x += (state.smoothMX * 0.35 - camera.position.x) * 0.04;
      camera.position.y += (0.2 + state.smoothMY * 0.22 - camera.position.y) * 0.04;
      camera.lookAt(0, 0, -1.5);

      renderer.render(scene, camera);
    }

    animate();

    // Public controller hooks
    window.Scene3D = {
      setMode(mode) {
        state.mode = mode;
        applyModeTarget(mode);
      },
      setAnalyzing(on) {
        state.analyzing = !!on;
      },
      pulse(hex = 0x14e2c6) {
        state.pulseEnergy = 1.0;
        if (shockRing) {
          shockRing.material.color.setHex(hex);
          shockRing.scale.setScalar(0.8);
          shockRing.material.opacity = 0.78;
        }
      },
      celebrate(count = 28) {
        this.pulse(0xfbbf24);
        burstConfetti(count);
      },
    };
  }

  // Fallback stub if WebGL unavailable
  window.Scene3D = {
    setMode() {},
    setAnalyzing() {},
    pulse() {},
    celebrate(count = 24) { burstConfetti(count); },
  };

  window.addEventListener('DOMContentLoaded', () => {
    initTilt3D();
    initWebGL();
  });
})();
