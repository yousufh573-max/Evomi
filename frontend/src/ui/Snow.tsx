'use client';

import { useEffect, useRef } from 'react';

/**
 * Light snowfall over the whole site: small, soft white dots drifting down on a fixed canvas.
 * It never takes clicks, pauses while the tab is hidden, and stays still for people who ask for reduced motion.
 */
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    type Flake = { x: number; y: number; r: number; vy: number; vx: number; a: number; phase: number };
    let flakes: Flake[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;

    const make = (anywhere: boolean): Flake => ({
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -4,
      r: 0.6 + Math.random() * 1.6,
      vy: 12 + Math.random() * 26,
      vx: -6 + Math.random() * 12,
      a: 0.25 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // About one flake per 16,000 px²: sparse on phones, never crowded on wide screens.
      const count = Math.min(110, Math.max(24, Math.round((width * height) / 16000)));
      flakes = Array.from({ length: count }, (_, i) => flakes[i] ?? make(true));
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      const dt = Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.phase += dt * 0.8;
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(f.phase) * 8) * dt;
        if (f.y > height + 4 || f.x < -8 || f.x > width + 8) flakes[i] = make(false);
      }
      draw();
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      if (still || frame) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    ctx.fillStyle = '#ffffff';
    resize();
    ctx.fillStyle = '#ffffff';
    draw();
    start();
    const onResize = () => {
      resize();
      ctx.fillStyle = '#ffffff';
      draw();
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 2147483000 }}
    />
  );
}
