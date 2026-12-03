/*
 * ascii.js: <ascii-art piece="spiral-galaxy" size="9"></ascii-art>
 *
 * nhf.dev edit: trimmed from ASCII Magic's runtime (MIT, see LICENSE) down to the
 * one path this site uses: a piece drawn as coloured text on a canvas, animated
 * only while it is on screen, held still for anyone who prefers reduced motion.
 * The halftone/dither looks and export helpers were dropped (were player.js,
 * canvas.js and glyphs.js).
 */
const BASE = new URL(".", import.meta.url).href;
const FONT = 'Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';
const CELL_W = 0.602; // width of one monospace cell as a fraction of the font size

// Each glyph in each colour is drawn once into an offscreen tile and then
// stamped with drawImage, which is many times cheaper than fillText.
class GlyphAtlas {
  constructor() { this.key = ""; this.map = new Map(); }
  reset(cw, ch, dpr) {
    this.tw = Math.max(1, Math.ceil(cw * dpr)); this.th = Math.max(1, Math.ceil(ch * dpr));
    this.cols = Math.max(1, Math.floor(2048 / this.tw)); this.n = 0; this.map.clear();
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.cols * this.tw; this.canvas.height = this.th * 8;
    this.ctx = this.canvas.getContext("2d");
    this.font = `${(cw / CELL_W) * dpr}px ${FONT}`;
  }
  tile(g, col) {
    const k = g + col;
    let t = this.map.get(k);
    if (t) return t;
    const i = this.n++, sx = (i % this.cols) * this.tw, sy = Math.floor(i / this.cols) * this.th;
    if (sy + this.th > this.canvas.height) { // grow, keeping what is drawn
      const old = this.canvas; this.canvas = document.createElement("canvas");
      this.canvas.width = old.width; this.canvas.height = old.height * 2;
      this.ctx = this.canvas.getContext("2d"); this.ctx.drawImage(old, 0, 0);
    }
    const c = this.ctx;
    c.save(); c.beginPath(); c.rect(sx, sy, this.tw, this.th); c.clip();
    c.font = this.font; c.textBaseline = "middle"; c.fillStyle = col;
    c.fillText(g, sx, sy + this.th / 2); c.restore();
    t = [sx, sy]; this.map.set(k, t);
    return t;
  }
}

// One frame ({ text, color } or a plain string) onto the canvas, cells cw x ch.
function paintText(ctx, frame, palette, cw, ch, ink, atlas, dpr) {
  const T = (typeof frame === "string" ? frame : frame.text).split("\n");
  const C = typeof frame === "string" ? null : frame.color.split("\n");
  const key = cw + "x" + ch + "@" + dpr;
  if (atlas.key !== key) { atlas.reset(cw, ch, dpr); atlas.key = key; }
  const blocks = new Map(); // full blocks as rects: as glyphs they show gaps
  for (let r = 0; r < T.length; r++) {
    const col = C ? C[r] : null;
    let ci = 0;
    for (const g of T[r]) {
      const k = col && col[ci], c = ci++;
      if (g === " ") continue;
      const fill = (k && k !== " " && palette && palette[k]) || ink;
      if (g === "█") { let p = blocks.get(fill); if (!p) blocks.set(fill, (p = new Path2D())); p.rect(c * cw, r * ch, cw + 0.5, ch + 0.5); continue; }
      const [sx, sy] = atlas.tile(g, fill);
      ctx.drawImage(atlas.canvas, sx, sy, atlas.tw, atlas.th, c * cw, r * ch, cw, ch);
    }
  }
  for (const [fill, p] of blocks) { ctx.fillStyle = fill; ctx.fill(p); }
}

function play(cv, mod, px, ink) {
  const meta = mod.meta, draw = mod.default(), ctx = cv.getContext("2d"), atlas = new GlyphAtlas();
  const cw = px * CELL_W, ch = px, W = Math.ceil(meta.cols * cw), H = Math.ceil(meta.rows * ch);
  cv.style.width = W + "px"; cv.style.height = H + "px";
  const render = (t) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1); // re-read: zooming changes it
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    paintText(ctx, draw(t), meta.palette, cw, ch, ink, atlas, dpr);
  };
  render(0);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  let raf = 0, visible = true, elapsed = 0, prev = 0, last = 0;
  const step = 1000 / meta.fps;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    if (!visible) { prev = now; return; }
    if (prev) elapsed += (now - prev) / 1000;
    prev = now;
    if (now - last < step) return;
    last = now - ((now - last) % step); // keep the phase instead of snapping to this frame
    render(elapsed);
  };
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; }, { rootMargin: "100px" });
  io.observe(cv);
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); io.disconnect(); };
}

class AsciiArt extends HTMLElement {
  async connectedCallback() {
    const slug = (this.getAttribute("piece") || "").replace(/[^a-z0-9-]/g, "");
    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    root.innerHTML = '<style>:host{display:inline-block;max-width:100%;overflow:hidden} canvas{display:block;max-width:100%}</style><canvas aria-hidden="true"></canvas>';
    this.setAttribute("role", "img");
    try {
      const mod = await import(`${BASE}pieces/${slug}.js`);
      if (!this.getAttribute("aria-label")) this.setAttribute("aria-label", mod.meta.name + ", animated ASCII art");
      this.stop = play(root.querySelector("canvas"), mod, parseFloat(this.getAttribute("size")) || 12, getComputedStyle(this).color);
    } catch {
      root.textContent = `ascii-art: no piece "${slug}"`;
    }
  }
  disconnectedCallback() { this.stop?.(); }
}
customElements.define("ascii-art", AsciiArt);
