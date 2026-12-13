import { frameAt, frameUrl, sequences } from './sequences';
type Job = { key: string; scene: number; frame: number; priority: number };
type Bitmap = ImageBitmap | HTMLImageElement;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const MAX_CONCURRENT_DECODES = 2;

/** Compressed frames are cached separately from the small decoded render window. */
export class FrameEngine {
  private blobs = new Map<string, Blob>();
  private decoded = new Map<string, Bitmap>();
  private pending = new Set<string>();
  private decoding = new Set<string>();
  private decodeQueue = new Map<string, number>();
  private failed = new Map<string, number>();
  private queue: Job[] = [];
  private controller = new AbortController();
  private active = 0;
  private disposed = false;
  private raf = 0;
  private scene = 0;
  private frame = 0;
  private blend = 0;
  private width = 0;
  private height = 0;
  private step: number;
  private slowDraws = 0;
  private idle = new Map<number, ReturnType<typeof setTimeout>>();
  private lastDraw = '';
  private ready = false;
  private context: CanvasRenderingContext2D;
  constructor(private canvas: HTMLCanvasElement, private mobile: boolean, private reduced: boolean, private onReady: (ok: boolean) => void) {
    this.context = canvas.getContext('2d', { alpha: false })!;
    this.step = mobile || (navigator.hardwareConcurrency || 8) <= 4 ? 2 : 1;
    this.resize();
    this.request(0, 0, 100);
    if (!reduced) this.scheduleWarm(0, 0, 24);
  }
  resize() {
    this.width = window.innerWidth; this.height = window.innerHeight;
    // Cap internal backing canvas width to 960px (desktop) / 640px (mobile) so drawImage
    // pushes up to 4x fewer pixels per frame while the GPU compositor upscales cleanly.
    const maxBackingWidth = this.mobile ? 640 : 960;
    const scale = Math.min(1, maxBackingWidth / Math.max(1, this.width));
    this.canvas.width = Math.max(1, Math.round(this.width * scale));
    this.canvas.height = Math.max(1, Math.round(this.height * scale));
    this.context.setTransform(scale, 0, 0, scale, 0, 0);
    this.context.imageSmoothingQuality = 'low';
    this.lastDraw = ''; this.drawSoon();
  }
  update(scene: number, progress: number) {
    const nextFrame = this.reduced ? 0 : frameAt(progress, sequences[scene].count, this.step);
    const nextBlend = this.reduced || scene === 4 ? 0 : clamp((progress - .93) / .07, 0, 1);
    const changed = scene !== this.scene;
    if (!changed && nextFrame === this.frame && Math.abs(nextBlend - this.blend) < 0.005) {
      return;
    }
    this.scene = scene; this.frame = nextFrame; this.blend = nextBlend;
    // Drop stale urgent work when scrubbing quickly. The latest target must not
    // sit behind requests accumulated while the network was slower than scroll.
    this.queue = this.queue.filter(job => job.priority < 60 || (job.scene === scene && Math.abs(job.frame - nextFrame) <= 12) || (job.scene === scene + 1 && job.frame === 0));
    // Also prune stale queued decodes so CPU decode threads only work on nearby frames.
    for (const key of this.decodeQueue.keys()) {
      const idx = key.indexOf(':');
      const s = Number(key.slice(0, idx));
      const f = Number(key.slice(idx + 1));
      if (!((s === scene && Math.abs(f - nextFrame) <= 4 * this.step) || (s === scene + 1 && f === 0))) {
        this.decodeQueue.delete(key);
      }
    }
    if (changed) {
      this.queue = this.queue.filter(j => Math.abs(j.scene - scene) <= 1);
      this.trim(); this.lastDraw = '';
    }
    this.request(scene, nextFrame, 100);
    if (!this.reduced) {
      for (let i = 1; i <= 3; i++) {
        this.request(scene, Math.min(sequences[scene].count - 1, nextFrame + i * this.step), 58 - i);
      }
      this.request(scene, Math.max(0, nextFrame - this.step), 48);
      this.scheduleWarm(scene, nextFrame, 32);
      if (progress > .55 && scene < 4) this.scheduleWarm(scene + 1, 0, 20);
    }
    if (this.blend > 0) this.request(scene + 1, 0, 95);
    this.draw();
  }
  prefetch(scene: number) { if (!this.reduced) this.request(scene, 0, 35); }
  private scheduleWarm(scene: number, start: number, count: number) {
    // Delay noncritical work to an idle window; never enqueue the whole library.
    if (this.idle.has(scene)) return;
    this.idle.set(scene, setTimeout(() => {
      this.idle.delete(scene);
      if (this.disposed || Math.abs(scene - this.scene) > 1) return;
      const run = () => {
        for (let i = 0; i < count; i += this.step) this.request(scene, Math.min(sequences[scene].count - 1, start + i), 10);
      };
      if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 600 }); else run();
    }, 90));
  }
  private request(scene: number, frame: number, priority: number) {
    if (this.disposed) return;
    // Mobile assets use source indices 0,2,...238,239, including the exact endpoint.
    if (frame !== sequences[scene].count - 1) frame = Math.floor(frame / this.step) * this.step;
    const key = `${scene}:${frame}`;
    if (this.blobs.has(key)) { if (priority >= 55) this.enqueueDecode(key, priority); return; }
    if (this.pending.has(key) || (this.failed.get(key) || 0) > Date.now()) return;
    const old = this.queue.find(j => j.key === key);
    if (old) old.priority = Math.max(old.priority, priority);
    else this.queue.push({ key, scene, frame, priority });
    this.pump();
  }
  private enqueueDecode(key: string, priority: number) {
    if (this.decoded.has(key) || this.decoding.has(key) || this.disposed) return;
    const prev = this.decodeQueue.get(key) ?? -1;
    if (priority > prev) this.decodeQueue.set(key, priority);
    this.pumpDecode();
  }
  private pumpDecode() {
    while (this.decoding.size < MAX_CONCURRENT_DECODES && this.decodeQueue.size > 0 && !this.disposed) {
      let bestKey = '';
      let bestPriority = -1;
      let bestDist = Infinity;
      for (const [key, priority] of this.decodeQueue) {
        const idx = key.indexOf(':');
        const s = Number(key.slice(0, idx));
        const f = Number(key.slice(idx + 1));
        const dist = Math.abs(s - this.scene) * 500 + Math.abs(f - this.frame);
        if (priority > bestPriority || (priority === bestPriority && dist < bestDist)) {
          bestKey = key; bestPriority = priority; bestDist = dist;
        }
      }
      if (!bestKey) break;
      this.decodeQueue.delete(bestKey);
      void this.decode(bestKey);
    }
  }
  private pump() {
    this.queue.sort((a, b) => b.priority - a.priority || Math.abs(a.frame - this.frame) - Math.abs(b.frame - this.frame));
    while (this.active < 4 && this.queue.length && !this.disposed) {
      const job = this.queue.shift()!;
      this.active++; this.pending.add(job.key);
      fetch(frameUrl(job.scene, job.frame, this.mobile), { signal: this.controller.signal, cache: 'force-cache' })
        .then(r => { if (!r.ok) throw new Error('Frame unavailable'); return r.blob(); })
        .then(blob => {
          if (this.disposed) return;
          this.blobs.set(job.key, blob); this.trim();
          if (job.priority >= 60 || (job.scene === this.scene && Math.abs(job.frame - this.frame) <= 2 * this.step)) {
            this.enqueueDecode(job.key, job.priority);
          }
        })
        .catch(() => {
          if (!this.disposed) {
            this.failed.set(job.key, Date.now() + 15000);
            if (!this.ready && job.key === '0:0') this.onReady(false);
          }
        })
        .finally(() => { this.active--; this.pending.delete(job.key); this.pump(); });
    }
  }
  private async decode(key: string) {
    if (this.decoded.has(key) || this.decoding.has(key) || this.disposed) return;
    const blob = this.blobs.get(key); if (!blob) return;
    this.decoding.add(key);
    try {
      let bitmap: Bitmap;
      if ('createImageBitmap' in window) bitmap = await createImageBitmap(blob);
      else {
        const url = URL.createObjectURL(blob); const img = new Image();
        try { img.src = url; await img.decode(); bitmap = img; } finally { URL.revokeObjectURL(url); }
      }
      if (this.disposed) { if ('close' in bitmap) bitmap.close(); return; }
      this.decoded.set(key, bitmap); this.trim();
      if (!this.ready) { this.ready = true; this.onReady(true); }
      this.drawSoon();
    } catch { this.failed.set(key, Date.now() + 15000); }
    finally {
      this.decoding.delete(key);
      this.pumpDecode();
    }
  }
  private trim() {
    for (const [map, max] of [[this.blobs, this.mobile ? 160 : 300], [this.decoded, this.mobile ? 18 : 24]] as const) {
      if (map.size <= max) continue;
      const scored: { key: string; dist: number }[] = [];
      for (const key of map.keys()) {
        const idx = key.indexOf(':');
        const s = Number(key.slice(0, idx));
        const f = Number(key.slice(idx + 1));
        const dist = (s === this.scene + 1 && f === 0) ? -1 : Math.abs(s - this.scene) * 500 + Math.abs(f - this.frame);
        scored.push({ key, dist });
      }
      scored.sort((a, b) => b.dist - a.dist);
      for (const item of scored.slice(0, map.size - max)) {
        const value = map.get(item.key);
        if (value && 'close' in value) value.close();
        map.delete(item.key);
      }
    }
  }
  private closest(scene: number, frame: number): [string, Bitmap] | undefined {
    const exactKey = `${scene}:${frame}`;
    const exact = this.decoded.get(exactKey);
    if (exact) return [exactKey, exact];

    for (let delta = this.step; delta <= 24; delta += this.step) {
      const upKey = `${scene}:${frame + delta}`;
      const up = this.decoded.get(upKey);
      if (up) return [upKey, up];
      const downKey = `${scene}:${frame - delta}`;
      const down = this.decoded.get(downKey);
      if (down) return [downKey, down];
    }

    let best: [string, Bitmap] | undefined;
    let distance = Infinity;
    this.decoded.forEach((image, key) => {
      const idx = key.indexOf(':');
      const s = Number(key.slice(0, idx));
      if (s === scene) {
        const f = Number(key.slice(idx + 1));
        const dist = Math.abs(f - frame);
        if (dist < distance) {
          distance = dist;
          best = [key, image];
        }
      }
    });
    return best;
  }
  private cover(image: Bitmap, scene: number) {
    const scale = Math.max(this.width / image.width, this.height / image.height);
    const w = image.width * scale, h = image.height * scale;
    const dx = Math.round((this.width - w) * sequences[scene].focal);
    const dy = Math.round((this.height - h) * .5);
    const dw = Math.round(w);
    const dh = Math.round(h);
    this.context.drawImage(image, dx, dy, dw, dh);
  }
  private draw() {
    if (this.disposed) return;
    const current = this.closest(this.scene, this.frame); if (!current) return; // Keep the previous drawn frame while loading.
    const next = this.blend > 0 ? this.closest(this.scene + 1, 0) : undefined;
    const signature = `${current[0]}:${next?.[0]}:${this.blend.toFixed(3)}`;
    if (signature === this.lastDraw) return;
    const start = performance.now();
    this.context.globalAlpha = 1; this.cover(current[1], this.scene);
    if (next) { this.context.globalAlpha = this.blend; this.cover(next[1], this.scene + 1); this.context.globalAlpha = 1; }
    if (!this.canvas.dataset.frame) this.canvas.dataset.frame = current[0];
    this.lastDraw = signature;
    if (performance.now() - start > 12) this.slowDraws++;
    if (this.slowDraws > 3) this.step = 2;
  }
  private drawSoon() {
    if (this.raf || this.disposed) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }
  destroy() {
    this.disposed = true; this.controller.abort(); cancelAnimationFrame(this.raf);
    this.idle.forEach(timer => clearTimeout(timer)); this.idle.clear();
    this.decodeQueue.clear();
    this.decoded.forEach(b => { if ('close' in b) b.close(); });
    this.blobs.clear(); this.decoded.clear(); this.queue = [];
  }
}
