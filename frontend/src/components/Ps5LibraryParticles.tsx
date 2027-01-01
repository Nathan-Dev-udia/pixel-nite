import { useEffect, useRef } from 'react';

interface Ps5LibraryParticlesProps {
  paused?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  layer: 0 | 1 | 2 | 3;
  spriteIdx: number;
  phase: number;
  alphaSpeed: number;
  swayAmp: number;
  swaySpeed: number;
  minAlpha: number;
  maxAlpha: number;
  pulseSpeed: number;
  pulseAmp: number;
}

function makeSprite(
  size: number,
  stops: Array<[number, string]>
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createParticle(layer: 0 | 1 | 2 | 3, w: number, h: number): Particle {
  if (layer === 0) {
    // Far tiny sharp dust sparks.
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      vx: rand(-3.5, 9.5),
      vy: rand(-14, -4),
      baseRadius: rand(1.4, 3.2),
      layer: 0,
      spriteIdx: Math.random() < 0.65 ? 0 : 1,
      phase: Math.random() * Math.PI * 2,
      alphaSpeed: rand(0.9, 2.2),
      swayAmp: rand(3, 10),
      swaySpeed: rand(0.25, 0.7),
      minAlpha: rand(0.05, 0.16),
      maxAlpha: rand(0.55, 0.92),
      pulseSpeed: rand(0.5, 1.4),
      pulseAmp: rand(0.08, 0.22),
    };
  }
  if (layer === 1) {
    // Mid-ground glowing golden/amber motes.
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      vx: rand(-5, 11),
      vy: rand(-20, -7.5),
      baseRadius: rand(4.0, 9.2),
      layer: 1,
      spriteIdx: Math.random() < 0.58 ? 1 : 2,
      phase: Math.random() * Math.PI * 2,
      alphaSpeed: rand(0.48, 1.25),
      swayAmp: rand(8, 22),
      swaySpeed: rand(0.22, 0.58),
      minAlpha: rand(0.06, 0.18),
      maxAlpha: rand(0.48, 0.82),
      pulseSpeed: rand(0.35, 0.95),
      pulseAmp: rand(0.12, 0.28),
    };
  }
  if (layer === 2) {
    // Foreground out-of-focus bokeh circles drifting in and out of focus.
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      vx: rand(-8, 12),
      vy: rand(-24, -9),
      baseRadius: rand(12, 30),
      layer: 2,
      spriteIdx: Math.random() < 0.55 ? 3 : 2,
      phase: Math.random() * Math.PI * 2,
      alphaSpeed: rand(0.28, 0.72),
      swayAmp: rand(12, 30),
      swaySpeed: rand(0.18, 0.42),
      minAlpha: 0,
      maxAlpha: rand(0.2, 0.48),
      pulseSpeed: rand(0.26, 0.68),
      pulseAmp: rand(0.18, 0.34),
    };
  }
  // Layer 3: ultra-soft broad ambient golden wisps for depth.
  return {
    x: Math.random() * w,
    y: Math.random() * h,
    vx: rand(-3, 5),
    vy: rand(-6, -2),
    baseRadius: rand(120, 230),
    layer: 3,
    spriteIdx: 4,
    phase: Math.random() * Math.PI * 2,
    alphaSpeed: rand(0.14, 0.32),
    swayAmp: rand(18, 40),
    swaySpeed: rand(0.08, 0.18),
    minAlpha: rand(0.02, 0.04),
    maxAlpha: rand(0.07, 0.13),
    pulseSpeed: rand(0.1, 0.24),
    pulseAmp: rand(0.08, 0.18),
  };
}

export function Ps5LibraryParticles({ paused = false }: Ps5LibraryParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sprites = [
      // 0: crisp warm-white / pale-gold dust spark
      makeSprite(48, [
        [0, 'rgba(255, 250, 228, 1)'],
        [0.24, 'rgba(255, 224, 140, 0.92)'],
        [0.52, 'rgba(235, 168, 52, 0.28)'],
        [1, 'rgba(210, 128, 22, 0)'],
      ]),
      // 1: glowing gold mote
      makeSprite(72, [
        [0, 'rgba(255, 240, 186, 0.98)'],
        [0.28, 'rgba(246, 189, 68, 0.78)'],
        [0.62, 'rgba(220, 142, 34, 0.2)'],
        [1, 'rgba(180, 96, 16, 0)'],
      ]),
      // 2: warm amber / copper orb
      makeSprite(80, [
        [0, 'rgba(255, 224, 154, 0.9)'],
        [0.34, 'rgba(223, 142, 40, 0.65)'],
        [0.68, 'rgba(184, 96, 20, 0.16)'],
        [1, 'rgba(140, 62, 10, 0)'],
      ]),
      // 3: soft out-of-focus bokeh disc
      makeSprite(112, [
        [0, 'rgba(255, 226, 152, 0.42)'],
        [0.52, 'rgba(236, 174, 58, 0.34)'],
        [0.78, 'rgba(224, 152, 42, 0.18)'],
        [0.92, 'rgba(196, 120, 24, 0.05)'],
        [1, 'rgba(160, 88, 14, 0)'],
      ]),
      // 4: ambient golden haze wisp
      makeSprite(192, [
        [0, 'rgba(218, 152, 46, 0.35)'],
        [0.42, 'rgba(168, 104, 24, 0.16)'],
        [0.75, 'rgba(110, 62, 12, 0.04)'],
        [1, 'rgba(60, 32, 6, 0)'],
      ]),
    ];

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles: Particle[] = [];
    for (let i = 0; i < 4; i++) particles.push(createParticle(3, width, height));
    for (let i = 0; i < 68; i++) particles.push(createParticle(0, width, height));
    for (let i = 0; i < 40; i++) particles.push(createParticle(1, width, height));
    for (let i = 0; i < 18; i++) particles.push(createParticle(2, width, height));

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (timeSec: number, dtSec: number) => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, width, height);

      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (dtSec > 0) {
          p.x += (p.vx + Math.sin(timeSec * p.swaySpeed + p.phase) * p.swayAmp * 0.14) * dtSec;
          p.y += p.vy * dtSec;

          const margin = p.baseRadius + 16;
          if (p.y < -margin) {
            p.y = height + margin;
            p.x = Math.random() * width;
          } else if (p.y > height + margin) {
            p.y = -margin;
            p.x = Math.random() * width;
          }
          if (p.x < -margin) {
            p.x = width + margin;
          } else if (p.x > width + margin) {
            p.x = -margin;
          }
        }

        const alphaWave = 0.5 + 0.5 * Math.sin(timeSec * p.alphaSpeed + p.phase);
        const easedAlpha = alphaWave * alphaWave * (3 - 2 * alphaWave);
        const alpha = p.minAlpha + (p.maxAlpha - p.minAlpha) * easedAlpha;
        if (alpha <= 0.008) continue;

        const scale = 1 + Math.sin(timeSec * p.pulseSpeed + p.phase * 1.37) * p.pulseAmp;
        const r = p.baseRadius * scale;
        const sprite = sprites[p.spriteIdx];
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    renderFrame(0, 0);

    let rafId: number | null = null;
    let lastMs = performance.now();

    const loop = (nowMs: number) => {
      rafId = null;
      if (pausedRef.current) return;
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      renderFrame(nowMs / 1000, dtSec);
      rafId = window.requestAnimationFrame(loop);
    };

    const startIfActive = () => {
      if (reducedMotion || pausedRef.current || rafId !== null) return;
      lastMs = performance.now();
      rafId = window.requestAnimationFrame(loop);
    };

    const handleResize = () => {
      resize();
      if (reducedMotion || pausedRef.current) {
        renderFrame(performance.now() / 1000, 0);
      }
    };

    window.addEventListener('resize', handleResize);
    startIfActive();

    return () => {
      window.removeEventListener('resize', handleResize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [paused]);

  return (
    <canvas
      ref={canvasRef}
      className="ps5-particles-canvas"
      aria-hidden="true"
    />
  );
}
