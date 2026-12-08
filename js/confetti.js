// Lightweight confetti / emoji rain on a fixed full-screen canvas.
const COLORS = ['#ff7a3d', '#ffd166', '#06d6a0', '#3a86ff', '#ef476f', '#8e7dbe', '#c8a17f'];

export function confetti({ emoji = null, count = 150, duration = 3000 } = {}) {
  const cv = document.getElementById('confetti');
  if (!cv || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = cv.getContext('2d');
  const W = (cv.width = innerWidth);
  const H = (cv.height = innerHeight);
  const parts = Array.from({ length: emoji ? Math.round(count / 3) : count }, () => ({
    x: Math.random() * W,
    y: -20 - Math.random() * H * 0.6,
    vx: (Math.random() - 0.5) * 3,
    vy: 2 + Math.random() * 3.5,
    r: emoji ? 22 + Math.random() * 14 : 5 + Math.random() * 7,
    c: COLORS[Math.floor(Math.random() * COLORS.length)],
    a: Math.random() * 6,
    va: (Math.random() - 0.5) * 0.25,
  }));
  const end = performance.now() + duration;
  function frame(now) {
    ctx.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.04;
      p.a += p.va;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      if (emoji) {
        ctx.font = `${p.r}px serif`;
        ctx.fillText(emoji, -p.r / 2, p.r / 2);
      } else {
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      }
      ctx.restore();
    }
    if (now < end) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, W, H);
  }
  requestAnimationFrame(frame);
}
