/* ==========================================================================
   StudyAgent × Focus Room Pro Max
   6 Hand-Crafted Pixel Art Scenes + Lofi/Rain/YouTube Audio Engine
   + Tactile Vinyl Turntable + Precision Pomodoro Synced to Neon Postgres
   ========================================================================== */
(function () {
  const WIDTH = 320;
  const HEIGHT = 180;
  const SCENES = ['forest', 'attic', 'rain', 'sakura', 'roadtrip', 'nostalgia'];
  const SCENE_META = {
    forest:    { label: 'Rừng đêm',        sub: 'Đom đóm & ánh trăng giữa rừng thông' },
    attic:     { label: 'Gác mái',         sub: 'Đèn bàn ấm & hạt bụi trong nắng trăng' },
    rain:      { label: 'Thành phố mưa',   sub: 'Mưa đêm, ánh đèn phản chiếu & sấm nhẹ' },
    sakura:    { label: 'Hoa anh đào',     sub: 'Cánh đào bay & đèn lồng đêm tĩnh lặng' },
    roadtrip:  { label: 'Đêm đường dài',   sub: 'Dải ngân hà & ánh đèn cao tốc chạy mãi' },
    nostalgia: { label: 'Kỷ niệm tuổi thơ', sub: 'TV cổ điển, bóng bay & buổi chiều dịu ấm' },
  };

  /* ---------------- 1. Pixel Art Canvas Renderer (6 Scenes) ---------------- */
  const PixelEngine = (() => {
    let canvas = null;
    let ctx = null;
    let theme = localStorage.getItem('sa_fr_scene') || 'forest';
    if (!SCENES.includes(theme)) theme = 'forest';
    let rafId = null;
    let active = false;
    let time = 0;
    const layers = { far: 0, mid: 0, near: 0 };

    const drops = Array.from({ length: 110 }, () => ({
      x: Math.random() * WIDTH,
      y: Math.random() * HEIGHT,
      speed: 3 + Math.random() * 4,
      length: 7 + Math.random() * 12,
    }));
    const stars = Array.from({ length: 48 }, (_, i) => ({
      x: (i * 137.5) % WIDTH,
      y: (i * 61.7) % (HEIGHT * 0.55),
      phase: Math.random() * Math.PI * 2,
    }));
    const fireflies = Array.from({ length: 8 }, (_, i) => ({
      x: 10 + Math.random() * (WIDTH - 20),
      y: HEIGHT - 30 - Math.random() * 42,
      phase: (i / 8) * Math.PI * 2,
      amp: 3 + Math.random() * 5,
      speed: 0.4 + Math.random() * 0.5,
    }));
    const motes = Array.from({ length: 26 }, () => ({
      x: Math.random() * WIDTH,
      y: Math.random() * HEIGHT,
      drift: 0.2 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    }));
    const windows = Array.from({ length: 120 }, () => ({ on: Math.random() > 0.42 }));
    const shrooms = [
      { x: 34, color: 'rgba(255, 170, 170, 0.9)' },
      { x: 96, color: 'rgba(255, 200, 140, 0.9)' },
      { x: 168, color: 'rgba(170, 210, 255, 0.9)' },
      { x: 248, color: 'rgba(255, 170, 220, 0.9)' },
    ];
    const petals = Array.from({ length: 32 }, () => ({
      x: Math.random() * WIDTH,
      y: -Math.random() * HEIGHT,
      phase: Math.random() * Math.PI * 2,
      speed: 0.3 + Math.random() * 0.4,
      size: 1 + Math.random() * 1.5,
      drift: -0.5 + Math.random(),
    }));
    const carColors = ['#ff6b6b', '#4ecdc4', '#ffe66d', '#a8e6cf', '#ff8b94', '#c7ceea'];
    const cars = Array.from({ length: 6 }, (_, i) => ({
      x: Math.random() * WIDTH,
      y: HEIGHT - 20 - Math.random() * 6,
      speed: 1.5 + Math.random() * 2.5,
      color: carColors[i % carColors.length],
      hasLights: Math.random() > 0.3,
    }));
    const streetLights = Array.from({ length: 8 }, (_, i) => ({
      x: (i * 45 + 10) % (WIDTH + 60) - 30,
      y: HEIGHT - 26,
      phase: Math.random() * Math.PI * 2,
    }));
    const balloonColors = ['#ff9ebf', '#a8e6cf', '#ffd3b6', '#c7ceea', '#ffb3c6'];
    const balloons = Array.from({ length: 5 }, (_, i) => ({
      x: 50 + i * 55,
      y: HEIGHT - 60 - Math.random() * 40,
      phase: Math.random() * Math.PI * 2,
      color: balloonColors[i % balloonColors.length],
      stringPhase: Math.random() * Math.PI * 2,
    }));
    const tvScreen = { x: 60, y: HEIGHT - 80, frame: 0 };

    const reduceMotion = () =>
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function sky(top, bottom, stop = 0.65) {
      const g = ctx.createLinearGradient(0, 0, 0, HEIGHT * stop);
      g.addColorStop(0, top);
      g.addColorStop(1, bottom);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    function drawForest(rm) {
      sky('#0b1220', '#1d2b3a');
      ctx.fillStyle = 'rgba(220, 235, 255, 0.75)';
      for (const star of stars) {
        ctx.globalAlpha = rm ? 1 : 0.55 + 0.45 * Math.sin(time * 1.6 + star.phase);
        ctx.fillRect(star.x, star.y, 1, 1);
      }
      ctx.globalAlpha = 1;

      const moonX = WIDTH - 44, moonY = 34;
      const pulse = rm ? 1 : 1 + 0.1 * Math.sin(time * 1.1);
      const glow = ctx.createRadialGradient(moonX, moonY, 2, moonX, moonY, 34 * pulse);
      glow.addColorStop(0, 'rgba(240, 226, 190, 0.42)');
      glow.addColorStop(1, 'rgba(240, 226, 190, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(moonX - 40, moonY - 40, 80, 80);
      ctx.fillStyle = '#f4ead2';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 11, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#16301f';
      for (let i = 0; i < 7; i++) {
        const x = ((i * 52 + layers.far * 0.4) % (WIDTH + 60)) - 30;
        const h = 44 + ((i * 17) % 34);
        ctx.beginPath();
        ctx.moveTo(x, HEIGHT - 46);
        ctx.lineTo(x + 16, HEIGHT - 46 - h);
        ctx.lineTo(x + 32, HEIGHT - 46);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#0f2418';
      for (let i = 0; i < 6; i++) {
        const x = ((i * 68 + layers.mid * 0.7) % (WIDTH + 80)) - 40;
        const h = 62 + ((i * 23) % 40);
        ctx.beginPath();
        ctx.moveTo(x, HEIGHT - 32);
        ctx.lineTo(x + 22, HEIGHT - 32 - h);
        ctx.lineTo(x + 44, HEIGHT - 32);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#08140d';
      ctx.fillRect(0, HEIGHT - 32, WIDTH, 32);

      ctx.fillStyle = '#2c5b39';
      for (let x = 0; x < WIDTH; x += 5) {
        const h = rm ? 3 : 2 + Math.sin(time * 1.2 + x * 0.12) * 1.6;
        ctx.fillRect(x, HEIGHT - 32, 2, -h);
      }
      for (const f of fireflies) {
        const x = (f.x + time * f.speed) % WIDTH;
        const y = f.y + Math.sin(time * f.speed * 2 + f.phase) * f.amp;
        const a = rm ? 0.8 : 0.45 + 0.5 * Math.sin(time * 3 + f.phase);
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(255, 226, 140, 0.95)';
        ctx.fillRect(x | 0, y | 0, 1, 1);
        ctx.globalAlpha = a * 0.4;
        ctx.fillRect((x | 0) - 1, y | 0, 3, 1);
        ctx.fillRect(x | 0, (y | 0) - 1, 1, 3);
      }
      ctx.globalAlpha = 1;
      for (const s of shrooms) {
        const sx = (s.x + layers.near * 0.4) % WIDTH;
        const gy = HEIGHT - 30;
        ctx.fillStyle = 'rgba(230, 210, 180, 0.55)';
        ctx.fillRect(sx, gy - 3, 1, 3);
        ctx.fillStyle = s.color;
        ctx.fillRect(sx - 1, gy - 4, 3, 1);
      }
    }

    function drawAttic(rm) {
      ctx.fillStyle = '#0c0b14';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      const wx = WIDTH - 96, wy = 18, ww = 62, wh = 82;
      ctx.fillStyle = '#3a2f22';
      ctx.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      ctx.fillStyle = '#101426';
      ctx.fillRect(wx, wy, ww, wh);
      const night = ctx.createLinearGradient(0, wy, 0, wy + wh);
      night.addColorStop(0, 'rgba(120, 145, 200, 0.5)');
      night.addColorStop(1, 'rgba(60, 80, 130, 0.15)');
      ctx.fillStyle = night;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = 'rgba(235, 235, 255, 0.9)';
      for (const star of stars.slice(0, 14)) {
        ctx.fillRect(wx + (star.x % (ww - 6)) + 3, wy + (star.y % (wh - 10)) + 5, 1, 1);
      }
      ctx.fillStyle = '#e9e3cd';
      ctx.beginPath();
      ctx.arc(wx + ww - 18, wy + 22, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#241c14';
      ctx.lineWidth = 2;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.beginPath();
      ctx.moveTo(wx + ww / 2, wy);
      ctx.lineTo(wx + ww / 2, wy + wh);
      ctx.moveTo(wx, wy + wh / 2);
      ctx.lineTo(wx + ww, wy + wh / 2);
      ctx.stroke();

      const flick = rm ? 1 : 1 + 0.12 * Math.sin(time * 0.8);
      const ray = ctx.createLinearGradient(wx, wy, 40, HEIGHT);
      ray.addColorStop(0, `rgba(150, 170, 220, ${0.18 * flick})`);
      ray.addColorStop(1, 'rgba(150, 170, 220, 0)');
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(wx, wy + wh);
      ctx.lineTo(wx + ww, wy + wh);
      ctx.lineTo(120, HEIGHT);
      ctx.lineTo(-20, HEIGHT);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#2a2016';
      for (let y = HEIGHT - 40; y < HEIGHT; y += 8) {
        ctx.fillRect(0, y, WIDTH, 5);
        ctx.fillStyle = '#1a130d';
        ctx.fillRect(0, y + 5, WIDTH, 1);
        ctx.fillStyle = '#2a2016';
      }
      ctx.fillStyle = '#3b2a1a';
      ctx.fillRect(26, HEIGHT - 66, 108, 7);
      ctx.fillRect(32, HEIGHT - 59, 6, 26);
      ctx.fillRect(122, HEIGHT - 59, 6, 26);
      ctx.fillStyle = '#7a4a35';
      ctx.fillRect(40, HEIGHT - 78, 13, 12);
      ctx.fillStyle = '#3f4a6a';
      ctx.fillRect(58, HEIGHT - 82, 11, 16);
      ctx.fillStyle = '#5a6a3a';
      ctx.fillRect(74, HEIGHT - 80, 15, 14);

      ctx.fillStyle = '#4a3a2a';
      ctx.fillRect(104, HEIGHT - 96, 4, 30);
      const lampX = 106, lampY = HEIGHT - 98;
      const lp = rm ? 1 : 0.85 + 0.15 * Math.sin(time * 9) * Math.sin(time * 3.3);
      const lamp = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, 28 * lp);
      lamp.addColorStop(0, `rgba(255, 214, 130, ${0.55 * lp})`);
      lamp.addColorStop(1, 'rgba(255, 214, 130, 0)');
      ctx.fillStyle = lamp;
      ctx.fillRect(lampX - 30, lampY - 30, 60, 60);
      ctx.fillStyle = '#ffd77a';
      ctx.beginPath();
      ctx.arc(lampX, lampY, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1b120b';
      for (let i = 0; i < 4; i++) {
        const x = ((i * 78 + layers.near * 0.6) % (WIDTH + 60)) - 30;
        ctx.fillRect(x, HEIGHT - 14, 18, 14);
      }
      for (const m of motes) {
        const x = (m.x + time * m.drift * 4) % WIDTH;
        const y = m.y + Math.sin(time * 0.6 + m.phase) * 4;
        const lit = x > wx - 10 && y > wy && y < HEIGHT - 20;
        const base = rm ? 0.4 : 0.18 + 0.25 * (0.5 + 0.5 * Math.sin(time * 2 + m.phase));
        ctx.globalAlpha = base * (lit ? 1 : 0.3);
        ctx.fillStyle = 'rgba(255, 236, 200, 0.9)';
        ctx.fillRect(x | 0, y | 0, 1, 1);
      }
      ctx.globalAlpha = 1;
    }

    function drawRain(rm) {
      sky('#070a14', '#141a2c', 1);
      if (!rm && Math.random() < 0.003) {
        ctx.fillStyle = 'rgba(190, 205, 255, 0.3)';
        ctx.fillRect(0, 0, WIDTH, HEIGHT * 0.7);
      }
      let wi = 0;
      for (let i = 0; i < 9; i++) {
        const bx = ((i * 39 + layers.far * 0.3) % (WIDTH + 50)) - 25;
        const bw = 26 + ((i * 11) % 22);
        const bh = 46 + ((i * 19) % 54);
        ctx.fillStyle = '#0a0d18';
        ctx.fillRect(bx, HEIGHT - 64, bw, bh);
        for (let cx = bx + 4; cx < bx + bw - 4; cx += 7) {
          for (let cy = HEIGHT - 58; cy > HEIGHT - 64 - bh + 8; cy -= 10) {
            if (wi < windows.length && (cx * 7 + cy * 3 + i * 13) % 11 < 4) {
              const cell = windows[wi] || { on: false };
              const on = rm ? true : cell.on || Math.sin(time * 0.7 + i + cx) > 0.85;
              ctx.fillStyle = on ? 'rgba(240, 200, 120, 0.6)' : 'rgba(60, 55, 40, 0.35)';
              ctx.fillRect(cx, cy, 3, 4);
            }
            wi++;
          }
        }
      }
      ctx.fillStyle = '#05070f';
      ctx.fillRect(0, HEIGHT - 22, WIDTH, 22);
      ctx.fillStyle = 'rgba(80, 110, 170, 0.25)';
      for (let i = 0; i < 14; i++) {
        const x = (i * 29 + (rm ? 0 : time * 8)) % WIDTH;
        ctx.fillRect(x, HEIGHT - 22, 12, 22);
      }
      ctx.strokeStyle = 'rgba(170, 190, 255, 0.55)';
      ctx.lineWidth = 1;
      for (const drop of drops) {
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - 2, drop.y + drop.length);
        ctx.stroke();
        if (!rm) {
          drop.y += drop.speed;
          drop.x -= 0.5;
          if (drop.y > HEIGHT) {
            drop.y = -drop.length;
            drop.x = Math.random() * WIDTH;
          }
        }
      }
      ctx.fillStyle = 'rgba(200, 215, 255, 0.35)';
      for (let i = 0; i < 24; i++) {
        const x = (i * 17 + (rm ? 0 : time * 40)) % WIDTH;
        const y = HEIGHT - 22 + Math.sin(time * 8 + i) * 2;
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.fillStyle = '#0e1424';
      for (let x = 0; x < WIDTH; x += 6) {
        const h = rm ? 4 : 4 + Math.sin(time * 1.4 + x * 0.15) * 2.4;
        ctx.fillRect(x, HEIGHT - 22, 3, -h);
      }
    }

    function drawSakura(rm) {
      sky('#140d18', '#261428', 0.7);
      ctx.fillStyle = '#22101f';
      for (let i = 0; i < 5; i++) {
        const x = ((i * 80 + layers.far * 0.2) % (WIDTH + 100)) - 50;
        const h = 60 + ((i * 21) % 40);
        ctx.beginPath();
        ctx.moveTo(x, HEIGHT - 40);
        ctx.lineTo(x + 30, HEIGHT - 40 - h);
        ctx.lineTo(x + 60, HEIGHT - 40);
        ctx.closePath();
        ctx.fill();
      }
      const moonX = WIDTH - 40, moonY = 30;
      const pulse = rm ? 1 : 1 + 0.08 * Math.sin(time * 0.9);
      const glow = ctx.createRadialGradient(moonX, moonY, 2, moonX, moonY, 38 * pulse);
      glow.addColorStop(0, 'rgba(255, 220, 230, 0.35)');
      glow.addColorStop(1, 'rgba(255, 220, 230, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(moonX - 45, moonY - 45, 90, 90);
      ctx.fillStyle = '#ffeef5';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 240, 245, 0.6)';
      for (const star of stars.slice(0, 20)) {
        ctx.globalAlpha = rm ? 1 : 0.6 + 0.4 * Math.sin(time * 1.4 + star.phase);
        ctx.fillRect(star.x, star.y, 1, 1);
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#3d1530';
      for (let i = 0; i < 4; i++) {
        const x = ((i * 90 + layers.far * 0.3) % (WIDTH + 80)) - 40;
        const trunkX = x + 30;
        ctx.fillRect(trunkX - 2, HEIGHT - 40, 4, 40);
        for (let cx = -18; cx <= 18; cx += 6) {
          for (let cy = -24; cy <= 0; cy += 6) {
            const dx = cx + (rm ? 0 : Math.sin(time * 0.5 + i + cx) * 1.5);
            const dy = cy + (rm ? 0 : Math.sin(time * 0.7 + i + cy) * 1);
            if (dx * dx + dy * dy < 200) {
              ctx.globalAlpha = rm ? 0.5 : 0.4 + 0.3 * Math.sin(time * 1.2 + i * 2 + cx);
              ctx.fillStyle = '#ffb3c6';
              ctx.fillRect((trunkX + dx) | 0, (HEIGHT - 40 + dy) | 0, 2, 2);
            }
          }
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#180f18';
      ctx.fillRect(0, HEIGHT - 28, WIDTH, 28);
      ctx.fillStyle = '#2d1525';
      for (let x = 0; x < WIDTH; x += 4) {
        const h = rm ? 4 : 3 + Math.sin(time * 1.1 + x * 0.1) * 2;
        ctx.fillRect(x, HEIGHT - 28, 2, -h);
      }
      for (const p of petals) {
        if (!rm) {
          p.y += p.speed + Math.sin(time + p.phase) * 0.3;
          p.x += p.drift + Math.cos(time * 0.7 + p.phase) * 0.4;
        }
        if (p.y > HEIGHT - 28) {
          p.y = -10;
          p.x = Math.random() * WIDTH;
        }
        ctx.globalAlpha = rm ? 0.7 : 0.5 + 0.3 * Math.sin(time * 2 + p.phase);
        ctx.fillStyle = '#ffcce0';
        const sz = p.size | 0;
        ctx.fillRect(p.x | 0, p.y | 0, sz, sz);
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 3; i++) {
        const x = ((i * 110 + layers.mid * 0.5) % (WIDTH + 100)) - 50;
        const trunkX = x + 35;
        ctx.fillStyle = '#4a1a3a';
        ctx.fillRect(trunkX - 3, HEIGHT - 40, 6, 40);
        for (let cx = -24; cx <= 24; cx += 8) {
          for (let cy = -30; cy <= 0; cy += 8) {
            const dx = cx + (rm ? 0 : Math.sin(time * 0.6 + i * 3 + cx) * 2);
            const dy = cy + (rm ? 0 : Math.cos(time * 0.8 + i * 2 + cy) * 1.5);
            if (dx * dx + dy * dy < 400) {
              const pink = rm ? 0.8 : 0.6 + 0.4 * Math.sin(time * 1.5 + i + cx * 0.3);
              ctx.globalAlpha = pink;
              ctx.fillStyle = '#ffb3c6';
              ctx.fillRect((trunkX + dx) | 0, (HEIGHT - 40 + dy) | 0, 2, 2);
            }
          }
        }
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 3; i++) {
        const x = ((i * 110 + layers.near * 0.7) % (WIDTH + 60)) - 30;
        const y = HEIGHT - 32;
        const flicker = rm ? 1 : 0.7 + 0.3 * Math.sin(time * 4 + i * 2);
        ctx.fillStyle = '#3a1525';
        ctx.fillRect(x + 2, y - 2, 4, 16);
        ctx.fillStyle = `rgba(255, 180, 100, ${0.7 * flicker})`;
        ctx.beginPath();
        ctx.arc(x + 4, y - 6, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 100, 150, ${0.5 * flicker})`;
        ctx.beginPath();
        ctx.arc(x + 4, y - 6, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawRoadtrip(rm) {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, HEIGHT * 0.5);
      skyGrad.addColorStop(0, '#070b18');
      skyGrad.addColorStop(0.5, '#111b33');
      skyGrad.addColorStop(1, '#090e1c');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      for (const star of stars) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.globalAlpha = rm ? 1 : 0.5 + 0.5 * Math.sin(time * 1.8 + star.phase);
        ctx.fillRect(star.x, star.y, 1, 1);
        if (!rm && Math.sin(time * 0.5 + star.phase * 3) > 0.95) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#fff';
          ctx.fillRect(star.x - 1, star.y - 1, 3, 3);
        }
      }
      ctx.globalAlpha = 1;

      if (!rm) {
        ctx.fillStyle = 'rgba(140, 210, 255, 0.1)';
        for (let i = 0; i < 60; i++) {
          const x = ((i * 7 + time * 3) % (WIDTH + 40)) - 20;
          const y = HEIGHT * 0.15 + Math.sin(time * 0.2 + i * 0.3) * 20;
          ctx.fillRect(x | 0, y | 0, 1, 1);
        }
      }
      ctx.fillStyle = '#121a2d';
      for (let i = 0; i < 6; i++) {
        const x = ((i * 65 + layers.far * 0.15) % (WIDTH + 80)) - 40;
        const h = 50 + ((i * 17) % 30);
        ctx.beginPath();
        ctx.moveTo(x, HEIGHT - 30);
        ctx.lineTo(x + 25, HEIGHT - 30 - h);
        ctx.lineTo(x + 50, HEIGHT - 30);
        ctx.closePath();
        ctx.fill();
      }
      const roadY = HEIGHT - 28;
      ctx.fillStyle = '#0e1320';
      ctx.fillRect(0, roadY, WIDTH, 28);
      ctx.fillStyle = '#e2e8f0';
      for (let i = 0; i < 12; i++) {
        const x = ((i * 32 + (rm ? 0 : time * 120)) % (WIDTH + 20)) - 10;
        ctx.fillRect(x, HEIGHT - 16, 16, 2);
      }
      ctx.fillRect(0, roadY, WIDTH, 1);
      ctx.fillRect(0, HEIGHT - 2, WIDTH, 2);

      for (const car of cars) {
        if (!rm) {
          car.x += car.speed;
          if (car.x > WIDTH + 30) car.x = -30;
        }
        ctx.fillStyle = car.color;
        ctx.fillRect(car.x | 0, car.y | 0, 18, 8);
        ctx.fillRect((car.x + 4) | 0, (car.y - 4) | 0, 10, 4);
        if (car.hasLights) {
          ctx.fillStyle = '#fff';
          ctx.fillRect((car.x + 18) | 0, (car.y + 1) | 0, 4, 2);
          ctx.fillRect((car.x + 18) | 0, (car.y + 5) | 0, 4, 2);
          const beam = ctx.createLinearGradient(car.x + 18, 0, car.x + 60, 0);
          beam.addColorStop(0, 'rgba(255, 255, 200, 0.32)');
          beam.addColorStop(1, 'rgba(255, 255, 200, 0)');
          ctx.fillStyle = beam;
          ctx.fillRect(car.x + 18, car.y, 42, 8);
          ctx.fillStyle = '#ff3333';
          ctx.fillRect((car.x - 2) | 0, (car.y + 1) | 0, 2, 2);
          ctx.fillRect((car.x - 2) | 0, (car.y + 5) | 0, 2, 2);
        }
      }
      for (const sl of streetLights) {
        const flicker = rm ? 1 : 0.85 + 0.15 * Math.sin(time * 3 + sl.phase);
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(sl.x + 1, sl.y - 24, 2, 24);
        ctx.fillStyle = '#334155';
        ctx.fillRect(sl.x - 3, sl.y - 26, 8, 4);
        const glow = ctx.createRadialGradient(sl.x + 1, sl.y - 26, 1, sl.x + 1, sl.y - 26, 22 * flicker);
        glow.addColorStop(0, `rgba(255, 240, 180, ${0.5 * flicker})`);
        glow.addColorStop(1, 'rgba(255, 240, 180, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(sl.x - 25, sl.y - 50, 50, 50);
        ctx.fillStyle = `rgba(255, 255, 200, ${0.9 * flicker})`;
        ctx.beginPath();
        ctx.arc(sl.x + 1, sl.y - 26, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1e2436';
      for (let i = 0; i < 16; i++) {
        const x = ((i * 22 + (rm ? 0 : time * 80)) % (WIDTH + 30)) - 15;
        ctx.fillRect(x, HEIGHT - 32, 3, 10);
      }
    }

    function drawNostalgia(rm) {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
      skyGrad.addColorStop(0, '#1f1826');
      skyGrad.addColorStop(0.5, '#332433');
      skyGrad.addColorStop(1, '#14101a');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      ctx.fillStyle = 'rgba(255, 240, 220, 0.5)';
      for (const star of stars.slice(0, 15)) {
        ctx.globalAlpha = rm ? 1 : 0.4 + 0.3 * Math.sin(time * 1.2 + star.phase);
        ctx.fillRect(star.x, star.y, 1, 1);
      }
      ctx.globalAlpha = 1;

      for (let i = 0; i < 8; i++) {
        const x = ((i * 45 + layers.far * 0.2) % (WIDTH + 60)) - 30;
        const w = 30 + ((i * 13) % 20);
        const h = 35 + ((i * 19) % 25);
        ctx.fillStyle = '#18121e';
        ctx.fillRect(x, HEIGHT - 50, w, h);
        ctx.fillStyle = '#120d17';
        ctx.beginPath();
        ctx.moveTo(x - 2, HEIGHT - 50);
        ctx.lineTo(x + w / 2, HEIGHT - 60);
        ctx.lineTo(x + w + 2, HEIGHT - 50);
        ctx.closePath();
        ctx.fill();
        for (let wx = x + 4; wx < x + w - 4; wx += 10) {
          for (let wy = HEIGHT - 46; wy > HEIGHT - 50 - h + 8; wy -= 12) {
            const lit = !rm && Math.sin(time * 0.4 + i * 2 + wx) > 0.6;
            ctx.fillStyle = lit ? 'rgba(255, 220, 150, 0.7)' : 'rgba(60, 40, 30, 0.5)';
            ctx.fillRect(wx, wy, 4, 6);
          }
        }
      }
      ctx.fillStyle = '#121018';
      ctx.fillRect(0, HEIGHT - 30, WIDTH, 30);

      // Retro CRT TV
      ctx.fillStyle = '#2a1f2e';
      ctx.fillRect(tvScreen.x - 6, tvScreen.y + 22, 52, 14);
      ctx.fillStyle = '#1a1220';
      ctx.fillRect(tvScreen.x, tvScreen.y, 40, 30);
      ctx.fillStyle = '#251a2a';
      ctx.fillRect(tvScreen.x + 3, tvScreen.y + 3, 34, 24);
      if (!rm) tvScreen.frame += 1;
      for (let sy = 0; sy < 20; sy += 2) {
        for (let sx = 0; sx < 30; sx += 2) {
          const on = ((tvScreen.frame + sy * 31 + sx * 7) % 17) < 8;
          ctx.fillStyle = on ? 'rgba(100, 180, 255, 0.6)' : 'rgba(20, 15, 30, 0.5)';
          ctx.fillRect(tvScreen.x + 5 + sx, tvScreen.y + 5 + sy, 2, 2);
        }
      }
      const tvGlow = ctx.createRadialGradient(tvScreen.x + 20, tvScreen.y + 15, 2, tvScreen.x + 20, tvScreen.y + 15, 30);
      tvGlow.addColorStop(0, 'rgba(100, 180, 255, 0.15)');
      tvGlow.addColorStop(1, 'rgba(100, 180, 255, 0)');
      ctx.fillStyle = tvGlow;
      ctx.fillRect(tvScreen.x - 15, tvScreen.y - 15, 70, 60);

      // Bedroom window with lamp
      const winX = 200, winY = HEIGHT - 85;
      ctx.fillStyle = '#2a1f2e';
      ctx.fillRect(winX - 3, winY - 3, 50, 40);
      ctx.fillStyle = 'rgba(30, 20, 40, 0.7)';
      ctx.fillRect(winX, winY, 44, 34);
      const lf = rm ? 1 : 0.8 + 0.2 * Math.sin(time * 8) * Math.sin(time * 2.5);
      const lg = ctx.createRadialGradient(winX + 35, winY + 28, 1, winX + 35, winY + 28, 25 * lf);
      lg.addColorStop(0, `rgba(255, 220, 140, ${0.5 * lf})`);
      lg.addColorStop(1, 'rgba(255, 220, 140, 0)');
      ctx.fillStyle = lg;
      ctx.fillRect(winX + 10, winY + 10, 50, 40);
      ctx.fillStyle = '#fdc76a';
      ctx.beginPath();
      ctx.arc(winX + 35, winY + 28, 4, 0, Math.PI * 2);
      ctx.fill();

      // Balloons
      for (const b of balloons) {
        const fx = b.x + Math.sin(time * 0.6 + b.phase) * 3;
        const fy = b.y + Math.sin(time * 0.8 + b.phase) * 4;
        const sx = fx + Math.sin(time * 1.2 + b.stringPhase) * 1.5;
        ctx.strokeStyle = 'rgba(120, 100, 120, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx | 0, (fy + 8) | 0);
        ctx.lineTo(sx | 0, HEIGHT - 30);
        ctx.stroke();
        ctx.fillStyle = b.color;
        ctx.globalAlpha = 0.82;
        ctx.beginPath();
        ctx.arc(fx | 0, fy | 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.arc((fx - 2) | 0, (fy - 2) | 0, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      for (const f of fireflies.slice(0, 4)) {
        const x = (f.x + time * f.speed * 0.5) % WIDTH;
        const y = HEIGHT - 35 + Math.sin(time * f.speed + f.phase) * f.amp;
        const a = rm ? 0.6 : 0.3 + 0.4 * Math.sin(time * 2.5 + f.phase);
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(255, 230, 160, 0.9)';
        ctx.fillRect(x | 0, y | 0, 1, 1);
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#1a1525';
      for (let x = 0; x < WIDTH; x += 3) {
        const h = rm ? 5 : 4 + Math.sin(time * 0.9 + x * 0.12) * 2.5;
        ctx.fillRect(x, HEIGHT - 30, 2, -h);
      }
      for (let i = 0; i < 8; i++) {
        const x = ((i * 42 + layers.near * 0.4) % (WIDTH + 40)) - 20;
        const y = HEIGHT - 30 + Math.sin(time * 0.7 + i) * 2;
        ctx.fillStyle = '#ff9ebf';
        ctx.fillRect(x, y, 1, -3);
        ctx.fillStyle = '#fff';
        ctx.fillRect(x, y - 3, 1, 1);
      }
    }

    function renderFrame() {
      if (!ctx) return;
      const rm = reduceMotion();
      time += 0.016;
      if (!rm) {
        layers.far += 0.08;
        layers.mid += 0.18;
        layers.near += 0.32;
      }
      if (theme === 'forest') drawForest(rm);
      else if (theme === 'attic') drawAttic(rm);
      else if (theme === 'rain') drawRain(rm);
      else if (theme === 'sakura') drawSakura(rm);
      else if (theme === 'roadtrip') drawRoadtrip(rm);
      else drawNostalgia(rm);

      // Soft cinematic vignette so glass panels always stay razor readable
      const vig = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.22, WIDTH / 2, HEIGHT / 2, HEIGHT * 0.96);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(4, 7, 14, 0.56)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    function loop() {
      if (!active) return;
      renderFrame();
      rafId = requestAnimationFrame(loop);
    }

    return {
      attach(el) {
        canvas = el;
        if (!canvas) return;
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        ctx = canvas.getContext('2d');
        if (ctx) ctx.imageSmoothingEnabled = false;
        renderFrame();
      },
      start() {
        if (active) return;
        active = true;
        renderFrame();
        if (!reduceMotion()) rafId = requestAnimationFrame(loop);
      },
      stop() {
        active = false;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = null;
      },
      setTheme(next) {
        if (!SCENES.includes(next)) return;
        theme = next;
        localStorage.setItem('sa_fr_scene', next);
        renderFrame();
      },
      getTheme() { return theme; },
    };
  })();

  /* ---------------- 2. Lofi + Stereo Rain + YouTube Audio Engine ---------------- */
  const FrAudio = (() => {
    const CHORDS = [
      [220.0, 261.63, 329.63],  // Am
      [246.94, 293.66, 369.99], // Bm
      [261.63, 329.63, 392.0],  // C
      [293.66, 349.23, 440.0],  // Dm
      [329.63, 392.0, 493.88],  // Em
      [349.23, 440.0, 523.25],  // F
    ];
    let ctx = null, master = null, lofiBus = null, rainBus = null;
    let chordTimer = null, chordIdx = 0, chordVoices = [];
    let rainBuf = null, rainSrc = null;
    let playing = false, lofiOn = true, rainOn = true, volume = 0.7;

    let ytPlayer = null, ytUrl = '', ytPlaying = false, ytReady = false, ytLoading = false;
    const stateListeners = new Set();

    function notify() {
      const anyPlaying = playing || ytPlaying;
      stateListeners.forEach((fn) => fn({ playing, lofiOn, rainOn, volume, ytUrl, ytPlaying, anyPlaying }));
    }

    function createRainBuffer(audio) {
      const len = audio.sampleRate * 4;
      const buf = audio.createBuffer(2, len, audio.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856;
          b4 = 0.55 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.06;
          b6 = w * 0.115926;
        }
        const fade = Math.floor(audio.sampleRate * 0.12);
        for (let i = 0; i < fade; i++) {
          const g = i / fade;
          d[i] *= g;
          d[len - 1 - i] *= g;
        }
      }
      return buf;
    }

    function ensureCtx() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
      lofiBus = ctx.createGain();
      lofiBus.gain.value = 0.5;
      lofiBus.connect(master);
      rainBus = ctx.createGain();
      rainBus.gain.value = 0.42;
      rainBus.connect(master);
      rainBuf = createRainBuffer(ctx);
      return ctx;
    }

    function playChord() {
      const audio = ensureCtx();
      if (!audio || !playing || !lofiOn || !lofiBus) return;
      const chord = CHORDS[chordIdx % CHORDS.length];
      chordIdx++;
      const now = audio.currentTime;
      chord.forEach((freq, idx) => {
        const osc = audio.createOscillator();
        const env = audio.createGain();
        const flt = audio.createBiquadFilter();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        osc.detune.value = idx === 0 ? -4 : idx === 1 ? 3 : -2;
        flt.type = 'lowpass';
        flt.frequency.value = 1400;
        flt.Q.value = 0.6;
        const peak = idx === 0 ? 0.16 : 0.1;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(peak, now + 0.9);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 4.6);
        osc.connect(flt).connect(env).connect(lofiBus);
        osc.start(now);
        osc.stop(now + 4.7);
        osc.onended = () => {
          chordVoices = chordVoices.filter((v) => v !== osc);
          try { osc.disconnect(); flt.disconnect(); env.disconnect(); } catch {}
        };
        chordVoices.push(osc);
      });
    }

    function startLofi() {
      if (chordTimer !== null || !lofiOn || !playing) return;
      playChord();
      chordTimer = window.setInterval(playChord, 4200);
    }

    function stopLofi() {
      if (chordTimer !== null) {
        clearInterval(chordTimer);
        chordTimer = null;
      }
      chordVoices.forEach((v) => { try { v.stop(); } catch {} });
      chordVoices = [];
    }

    function startRain() {
      const audio = ensureCtx();
      if (!audio || !rainOn || !playing || !rainBuf || !rainBus || rainSrc) return;
      rainSrc = audio.createBufferSource();
      rainSrc.buffer = rainBuf;
      rainSrc.loop = true;
      const flt = audio.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 3200;
      rainSrc.connect(flt).connect(rainBus);
      rainSrc.start();
      rainSrc.onended = () => {
        try { rainSrc?.disconnect(); flt.disconnect(); } catch {}
        rainSrc = null;
      };
    }

    function stopRain() {
      if (!rainSrc) return;
      try { rainSrc.stop(); } catch {}
      rainSrc = null;
    }

    function extractVideoId(url) {
      const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/v\/)([^&\n?#]+)/,
        /youtube\.com\/watch\?.*v=([^&\n?#]+)/,
      ];
      for (const re of patterns) {
        const m = String(url || '').match(re);
        if (m && m[1]) return m[1];
      }
      return null;
    }

    function loadYtApi() {
      return new Promise((resolve, reject) => {
        if (ytReady || (window.YT && window.YT.Player)) {
          ytReady = true;
          return resolve();
        }
        if (ytLoading) {
          const id = setInterval(() => {
            if (ytReady) { clearInterval(id); resolve(); }
          }, 120);
          return;
        }
        ytLoading = true;
        window.onYouTubeIframeAPIReady = () => {
          ytReady = true;
          ytLoading = false;
          resolve();
        };
        const s = document.createElement('script');
        s.id = 'sa-yt-api';
        s.src = 'https://www.youtube.com/iframe_api';
        s.async = true;
        s.onerror = () => { ytLoading = false; reject(new Error('Không tải được trình phát YouTube.')); };
        document.head.appendChild(s);
      });
    }

    function stopYoutube() {
      if (ytPlayer) {
        try { ytPlayer.stopVideo(); ytPlayer.destroy(); } catch {}
        ytPlayer = null;
      }
      ytPlaying = false;
      notify();
    }

    async function playYoutube(url) {
      const videoId = extractVideoId(url);
      if (!videoId) {
        window.StudyAgentBridge?.toast?.('Link YouTube chưa hợp lệ.', { tone: 'err' });
        return null;
      }
      ytUrl = url;
      stopYoutube();
      try {
        await loadYtApi();
        let box = document.getElementById('fr-yt-host');
        if (!box) {
          box = document.createElement('div');
          box.id = 'fr-yt-host';
          box.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0';
          document.body.appendChild(box);
        }
        box.innerHTML = '<div id="fr-yt-inner"></div>';
        ytPlayer = new window.YT.Player('fr-yt-inner', {
          videoId,
          playerVars: { autoplay: 1, controls: 0, rel: 0, playsinline: 1, loop: 1, playlist: videoId },
          events: {
            onReady: (ev) => {
              ev.target.setVolume(Math.round(volume * 100));
              ev.target.playVideo();
              ytPlaying = true;
              notify();
            },
            onStateChange: (ev) => {
              if (ev.data === window.YT.PlayerState.PLAYING) { ytPlaying = true; notify(); }
              else if (ev.data === window.YT.PlayerState.PAUSED || ev.data === window.YT.PlayerState.ENDED) { ytPlaying = false; notify(); }
            },
            onError: (ev) => {
              ytPlaying = false;
              notify();
              const msg = (ev.data === 101 || ev.data === 150)
                ? 'Video YouTube này chặn phát nhúng — thử video Lofi khác nhé!'
                : 'Không phát được video YouTube này.';
              window.StudyAgentBridge?.toast?.(msg, { tone: 'err' });
            },
          },
        });
        return videoId;
      } catch (e) {
        window.StudyAgentBridge?.toast?.(e.message || 'Lỗi YouTube Player', { tone: 'err' });
        return null;
      }
    }

    return {
      extractVideoId,
      onChange(fn) { stateListeners.add(fn); notify(); return () => stateListeners.delete(fn); },
      togglePlay() {
        const audio = ensureCtx();
        if (playing) {
          playing = false;
          stopLofi();
          stopRain();
        } else {
          if (audio && audio.state === 'suspended') audio.resume();
          playing = true;
          if (!lofiOn && !rainOn) lofiOn = true;
          startLofi();
          startRain();
        }
        notify();
      },
      toggleLofi() {
        lofiOn = !lofiOn;
        if (lofiOn) {
          const audio = ensureCtx();
          if (audio && audio.state === 'suspended') audio.resume();
          if (!playing) playing = true;
          startLofi();
        } else {
          stopLofi();
          if (!rainOn) playing = false;
        }
        notify();
      },
      toggleRain() {
        rainOn = !rainOn;
        if (rainOn) {
          const audio = ensureCtx();
          if (audio && audio.state === 'suspended') audio.resume();
          if (!playing) playing = true;
          startRain();
        } else {
          stopRain();
          if (!lofiOn) playing = false;
        }
        notify();
      },
      setVolume(v) {
        volume = Math.max(0, Math.min(1, Number(v) || 0));
        if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
        if (ytPlayer && ytPlayer.setVolume) ytPlayer.setVolume(Math.round(volume * 100));
        notify();
      },
      playYoutube,
      stopYoutube,
    };
  })();

  /* ---------------- 3. Focus Room Controller & Pomodoro ---------------- */
  const RING_R = 104;
  const RING_C = 2 * Math.PI * RING_R;

  let durationSec = 25 * 60;
  let remainingSec = 25 * 60;
  let elapsedSec = 0;
  let running = false;
  let endAtMs = 0;
  let startedAtIso = null;
  let tickId = null;
  let autoCycle = false;
  let autoCycleId = null;
  let immersive = false;
  let mounted = false;

  const $ = (id) => document.getElementById(id);

  function fmtClock(sec) {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function paintClock() {
    const progress = durationSec > 0 ? 1 - remainingSec / durationSec : 0;
    const offset = RING_C * (1 - progress);
    if ($('frRingProg')) $('frRingProg').style.strokeDashoffset = String(offset);
    if ($('frClock')) $('frClock').textContent = fmtClock(remainingSec);
    if ($('frStatusPill')) {
      $('frStatusPill').classList.toggle('live', running);
      $('frStatusText').textContent = running ? 'Đang tập trung' : (remainingSec === 0 ? 'Hoàn thành' : 'Sẵn sàng');
    }
    if ($('frPlayBtn')) {
      $('frPlayBtn').innerHTML = running
        ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg><span>Tạm dừng</span>'
        : `<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg><span>${remainingSec === 0 ? 'Bắt đầu lại' : (elapsedSec > 0 ? 'Tiếp tục' : 'Bắt đầu')}</span>`;
    }
    $('frTimerCard')?.classList.toggle('is-running', running);
    $('frSaveBtn')?.classList.toggle('hide', elapsedSec < 60);
  }

  function applyDuration(mins, autoStart = false) {
    clearInterval(tickId);
    running = false;
    durationSec = Math.max(60, Math.min(36000, Math.round(mins * 60)));
    remainingSec = durationSec;
    elapsedSec = 0;
    startedAtIso = null;
    document.querySelectorAll('.fr-preset-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.frmins) === Math.round(mins));
    });
    paintClock();
    if (autoStart) toggleClock();
  }

  async function saveFocusSession(sec, noteSuffix) {
    if (sec < 30) return;
    const subId = $('frSubjectSel')?.value ? Number($('frSubjectSel').value) : null;
    const label = ($('frSessionLabel')?.value || 'Phiên Focus Room').trim();
    const mins = Math.round(sec / 60);
    const mode = durationSec >= 5400 ? 'exam_sim' : (durationSec >= 3000 ? 'deep_focus' : 'pomodoro');
    await window.StudyAgentBridge?.saveSession?.({
      subject_id: subId,
      duration_sec: sec,
      mode,
      note: `${label}${noteSuffix ? ' · ' + noteSuffix : ''}`,
      started_at: startedAtIso || undefined,
    });
    window.Scene3D?.celebrate?.(24);
    window.StudyAgentBridge?.toast?.(`Hoàn tất ${Math.max(1, mins)} phút "${label}" — đã lưu vào Neon!`, { tone: 'xp' });
  }

  function toggleClock() {
    if (running) {
      running = false;
      clearInterval(tickId);
      paintClock();
      return;
    }
    if (remainingSec <= 0) {
      remainingSec = durationSec;
      elapsedSec = 0;
    }
    if (!startedAtIso) startedAtIso = new Date().toISOString();
    running = true;
    const baseRemaining = remainingSec;
    const startedTickMs = Date.now();
    endAtMs = startedTickMs + baseRemaining * 1000;
    const prevElapsed = elapsedSec;

    tickId = window.setInterval(() => {
      const now = Date.now();
      const left = Math.max(0, Math.round((endAtMs - now) / 1000));
      const delta = Math.max(0, Math.round((now - startedTickMs) / 1000));
      remainingSec = left;
      elapsedSec = prevElapsed + delta;
      paintClock();
      if (left <= 0) {
        clearInterval(tickId);
        running = false;
        const doneSec = Math.max(durationSec, elapsedSec);
        elapsedSec = 0;
        paintClock();
        void saveFocusSession(doneSec, 'Trọn phiên Focus Room');
        startedAtIso = null;
      }
    }, 250);
    paintClock();
  }

  function setScene(name) {
    if (!SCENES.includes(name)) return;
    PixelEngine.setTheme(name);
    const stage = $('frStage');
    if (stage) {
      SCENES.forEach((s) => stage.classList.remove('fr-scene-' + s));
      stage.classList.add('fr-scene-' + name);
    }
    document.querySelectorAll('.fr-scene-btn').forEach((b) => {
      const on = b.dataset.frscene === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const meta = SCENE_META[name];
    if ($('frSceneTitle') && meta) $('frSceneTitle').textContent = meta.label;
    if ($('frSceneDesc') && meta) $('frSceneDesc').textContent = meta.sub;
  }

  function setImmersive(on) {
    immersive = !!on;
    document.body.classList.toggle('fr-immersive', immersive);
    $('frStage')?.classList.toggle('is-immersive', immersive);
    $('frExitImmersive')?.classList.toggle('hide', !immersive);
    if ($('frImmersiveBtn')) {
      $('frImmersiveBtn').classList.toggle('active', immersive);
    }
  }

  function updateVinylThumb(url) {
    const vid = FrAudio.extractVideoId(url);
    const img = $('frVinylThumb');
    const def = $('frVinylDefaultLabel');
    if (!img || !def) return;
    if (!vid) {
      img.classList.add('hide');
      def.classList.remove('hide');
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      img.src = probe.src;
      img.classList.remove('hide');
      def.classList.add('hide');
    };
    probe.onerror = () => {
      if (probe.src.includes('maxresdefault')) {
        probe.src = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
      } else {
        img.classList.add('hide');
        def.classList.remove('hide');
      }
    };
    probe.src = `https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`;
  }

  function mount() {
    if (mounted) return;
    mounted = true;

    PixelEngine.attach($('frCanvas'));
    setScene(PixelEngine.getTheme());
    paintClock();

    // Scene switcher
    document.querySelectorAll('.fr-scene-btn').forEach((btn) => {
      btn.onclick = () => setScene(btn.dataset.frscene);
    });

    $('frAutoCycleBtn')?.addEventListener('click', () => {
      autoCycle = !autoCycle;
      $('frAutoCycleBtn').classList.toggle('active', autoCycle);
      $('frAutoCycleBtn').setAttribute('aria-pressed', String(autoCycle));
      if (autoCycleId) { clearInterval(autoCycleId); autoCycleId = null; }
      if (autoCycle) {
        window.StudyAgentBridge?.toast?.('Đã bật tự xoay khung cảnh mỗi 30 giây');
        autoCycleId = window.setInterval(() => {
          const cur = PixelEngine.getTheme();
          const next = SCENES[(SCENES.indexOf(cur) + 1) % SCENES.length];
          setScene(next);
        }, 30000);
      } else {
        window.StudyAgentBridge?.toast?.('Đã tắt tự xoay khung cảnh');
      }
    });

    $('frImmersiveBtn')?.addEventListener('click', () => setImmersive(!immersive));
    $('frExitImmersive')?.addEventListener('click', () => setImmersive(false));

    // Pomodoro buttons
    $('frPlayBtn')?.addEventListener('click', toggleClock);
    $('frResetBtn')?.addEventListener('click', () => {
      clearInterval(tickId);
      running = false;
      remainingSec = durationSec;
      elapsedSec = 0;
      startedAtIso = null;
      paintClock();
    });
    $('frQuick25Btn')?.addEventListener('click', () => applyDuration(25, false));
    $('frSaveBtn')?.addEventListener('click', async () => {
      if (elapsedSec < 60) return;
      const toSave = elapsedSec;
      clearInterval(tickId);
      running = false;
      remainingSec = durationSec;
      elapsedSec = 0;
      paintClock();
      await saveFocusSession(toSave, 'Lưu sớm');
      startedAtIso = null;
    });

    document.querySelectorAll('.fr-preset-btn').forEach((btn) => {
      btn.onclick = () => applyDuration(Number(btn.dataset.frmins), false);
    });

    const startCustom = () => {
      const m = Number($('frCustomMins')?.value);
      if (!Number.isFinite(m) || m < 1) return window.StudyAgentBridge?.toast?.('Nhập số phút hợp lệ (1–300).', { tone: 'err' });
      applyDuration(Math.min(300, Math.round(m)), true);
      if ($('frCustomMins')) $('frCustomMins').value = '';
    };
    $('frCustomStartBtn')?.addEventListener('click', startCustom);
    $('frCustomMins')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') startCustom(); });

    // Audio Studio Controls
    $('frAudioPlayBtn')?.addEventListener('click', () => FrAudio.togglePlay());
    $('frLofiChip')?.addEventListener('click', () => FrAudio.toggleLofi());
    $('frRainChip')?.addEventListener('click', () => FrAudio.toggleRain());
    $('frVolumeRange')?.addEventListener('input', (e) => FrAudio.setVolume(e.target.value));

    // YouTube Lofi Player
    $('frYtForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = ($('frYtInput')?.value || '').trim();
      if (!url) return;
      const vid = await FrAudio.playYoutube(url);
      if (vid) {
        updateVinylThumb(url);
        window.StudyAgentBridge?.toast?.('Đang phát nhạc YouTube trên đĩa than!');
      }
    });
    $('frYtStopBtn')?.addEventListener('click', () => {
      FrAudio.stopYoutube();
      updateVinylThumb('');
      window.StudyAgentBridge?.toast?.('Đã dừng nhạc YouTube.');
    });

    // Quick Lofi YouTube preset chips
    document.querySelectorAll('[data-ytpreset]').forEach((btn) => {
      btn.onclick = async () => {
        const url = btn.dataset.ytpreset;
        if ($('frYtInput')) $('frYtInput').value = url;
        const vid = await FrAudio.playYoutube(url);
        if (vid) {
          updateVinylThumb(url);
          window.StudyAgentBridge?.toast?.('Đang phát: ' + btn.textContent);
        }
      };
    });

    // Audio state -> Vinyl Turntable + Audio Bar UI
    FrAudio.onChange((st) => {
      $('frAudioPlayBtn')?.classList.toggle('active', st.playing);
      if ($('frAudioPlayBtn')) {
        $('frAudioPlayBtn').innerHTML = st.playing
          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>'
          : '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
      }
      $('frLofiChip')?.classList.toggle('active', st.lofiOn && st.playing);
      $('frRainChip')?.classList.toggle('active', st.rainOn && st.playing);
      $('frYtStopBtn')?.classList.toggle('hide', !st.ytPlaying);
      if ($('frVolPct')) $('frVolPct').textContent = Math.round(st.volume * 100) + '%';

      // Vinyl spinning + Tonearm movement!
      $('frVinylDisc')?.classList.toggle('spinning', st.anyPlaying);
      $('frTurntable')?.classList.toggle('is-playing', st.anyPlaying);
      if ($('frVinylStatus')) {
        $('frVinylStatus').textContent = st.ytPlaying
          ? 'Đang phát YouTube · Đĩa đang quay'
          : (st.playing ? 'Đang phát Lofi & Mưa · Đĩa đang quay' : 'Đĩa đang nghỉ · Bấm Play để mở nhạc');
      }
    });

    // Escape exits immersive mode cleanly without pausing timer
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && immersive) {
        setImmersive(false);
      }
    });
  }

  window.FocusRoom = {
    mount,
    enter() {
      mount();
      PixelEngine.start();
    },
    leave() {
      PixelEngine.stop();
      if (immersive) setImmersive(false);
    },
    syncSubjects(subs) {
      const sel = $('frSubjectSel');
      if (!sel) return;
      const cur = sel.value;
      sel.innerHTML = '<option value="">Tự học chung (tự lưu Neon)</option>' +
        (subs || []).map((s) => `<option value="${s.id}">${String(s.name).replace(/</g, '&lt;')}</option>`).join('');
      if (cur) sel.value = cur;
    },
    syncStats(an) {
      if (!an) return;
      const todayMin = an.todayMin || 0;
      const goalMin = an.dailyGoalMin || 120;
      const pct = Math.min(100, Math.round((todayMin / Math.max(1, goalMin)) * 100));
      if ($('frTodayMin')) $('frTodayMin').textContent = todayMin >= 60 ? `${(todayMin / 60).toFixed(1)}h` : `${todayMin}p`;
      if ($('frGoalPct')) $('frGoalPct').textContent = `${pct}% mục tiêu ${goalMin}p`;
      if ($('frGoalFill')) $('frGoalFill').style.width = pct + '%';
      if ($('frStreakVal')) $('frStreakVal').textContent = `${an.currentStreak || 0} ngày`;
      if ($('frTotalHours')) $('frTotalHours').textContent = `${Number(an.totalHours || 0).toFixed(1)}h`;
    },
    toggleImmersive() { setImmersive(!immersive); },
    exitImmersive() { setImmersive(false); },
    isImmersive() { return immersive; },
    startQuick() { if (!running) toggleClock(); },
  };
})();
