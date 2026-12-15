// Adaptive internal render resolution.
// Keeps the DOM UI crisp at native resolution while the 3D canvas lowers its
// internal pixel ratio when the device can't hold a smooth frame rate, and
// gently climbs back up once there is headroom again.

export class AdaptiveResolution {
  constructor({ apply, constrained = false, software = false }) {
    this.apply = apply;
    this.constrained = constrained;
    this.software = software;
    this.hardMax = constrained ? 1.25 : 1.5;
    this.deviceDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.min = software ? 0.5 : constrained ? 0.58 : 0.62;
    this.max = Math.min(this.deviceDpr, this.hardMax);
    this.current = software ? 0.7 : constrained ? Math.min(this.deviceDpr, 1.0) : this.max;
    this.current = Math.max(this.min, Math.min(this.current, this.max));

    this.emaMs = 16.7;
    this.slowTime = 0;
    this.fastTime = 0;
    this.cooldown = 0.8;
    this.warmup = 1.3;
    this.recoverWait = 8;
    this.lastDownAt = -100;
    this.downCount = 0;
    this.upCount = 0;
    this.paused = false;
    this.clock = 0;
  }

  get value() {
    return this.current;
  }

  refreshBounds() {
    this.deviceDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.max = Math.min(this.deviceDpr, this.hardMax);
    this.min = Math.min(this.min, this.max);
    this.current = Math.max(this.min, Math.min(this.current, this.max));
    return this.current;
  }

  // Allow e.g. manual quality overrides / automation.
  set(dpr, reason = "manual") {
    const before = this.current;
    this.current = Math.max(this.min, Math.min(this.max, dpr));
    this.emaMs = 16.7;
    this.slowTime = 0;
    this.fastTime = 0;
    this.cooldown = 1.0;
    this.apply(this.current, { reason, from: before });
    return this.current;
  }

  // rawMs = un-clamped time between animation frames, simTime = scene clock in seconds.
  sample(rawMs, simTime) {
    if (this.paused) return;
    if (!(rawMs > 0) || rawMs > 2500) return; // suspended tab / multi-second stall

    // Use real elapsed time (capped) so even very slow devices adapt promptly.
    const sec = Math.min(0.5, rawMs / 1000);
    this.clock += sec;
    if (this.warmup > 0) {
      this.warmup -= sec;
      return;
    }

    const cappedMs = Math.min(rawMs, 220);
    this.emaMs += (cappedMs - this.emaMs) * (rawMs > 80 ? 0.22 : 0.07);
    this.cooldown -= sec;
    if (this.cooldown > 0) return;

    if (this.emaMs > 20.0) {
      this.slowTime += sec;
      this.fastTime = 0;
    } else if (this.emaMs < 17.2) {
      this.fastTime += sec;
      this.slowTime = Math.max(0, this.slowTime - sec * 0.6);
    } else {
      this.slowTime = Math.max(0, this.slowTime - sec * 0.3);
      this.fastTime = 0;
    }

    if (this.slowTime > 0.5 && this.current > this.min + 0.004) {
      const before = this.current;
      this.current = Math.max(this.min, this.current - Math.max(0.08, this.current * 0.14));
      if (this.clock - this.lastDownAt < 20) this.recoverWait = Math.min(60, this.recoverWait * 1.7);
      else this.recoverWait = 8;
      this.lastDownAt = this.clock;
      this.downCount++;
      this.slowTime = 0;
      this.fastTime = 0;
      this.cooldown = 1.0;
      this.emaMs = 16.7;
      this.apply(this.current, { reason: "down", from: before });
    } else if (this.fastTime > this.recoverWait && this.current < this.max - 0.004) {
      const before = this.current;
      this.current = Math.min(this.max, this.current + 0.05);
      this.upCount++;
      this.fastTime = 0;
      this.cooldown = 1.6;
      this.emaMs = 16.7;
      this.apply(this.current, { reason: "up", from: before });
    }
  }
}
