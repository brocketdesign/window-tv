// Turns raw head positions from the camera into calm, natural eye movement.
// Pure maths with no page or camera access, so it can be tested on its own.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (c, dt) => 1 - Math.exp(-2 * Math.PI * c * dt); // share of the way to go for a cutoff of c Hz

// Follows v exactly up to `from`, then slows evenly and comes to rest at `stop`.
// `near` tells how close it is: 0 up to `from`, 1 once it has stopped.
export function ease(v, from, stop) {
  const a = Math.abs(v), t = clamp(a, from, stop) - from, span = stop - from;
  return { v: Math.sign(v) * (Math.min(a, from) + t - t * t / (2 * span)), near: t / span };
}
// The same, described by the furthest value it may give.
const easeTo = (v, max, share) => ease(v, max * share, max * (2 - share));

// The face is lost when the eyes come within about a tenth of the picture's edge,
// so the view has to be at rest shortly before that.
const PICTURE_FROM = .45, PICTURE_STOP = .88;
const LEAD = .035;      // seconds to look ahead, making up for the smoothing

// Smooths the head position in cm. Slow when still, quick when moving, and blinks are ignored.
export class Follower {
  constructor() { this.reset(); }
  reset() { this.p = null; this.vel = [0, 0, 0]; this.pace = [0, 0, 0]; this.open = null; this.shut = this.calm = 0; this.time = 0; }

  // m: { x, y, z } in cm, `open` = how open the eyes are, `half` = half the picture size as x/z and y/z
  sample(m, now) {
    const gap = (now - this.time) / 1000;
    if (gap > .5) this.reset();
    this.time = now; this.half = m.half;
    const raw = [m.x / m.z, m.y / m.z, m.z];
    if (!this.p) { this.p = [m.x, m.y, m.z]; this.open = m.open; return; }
    const dt = clamp(gap, .005, .1);

    // A blink is a quick drop in eye opening. Looking down for longer becomes the new normal.
    const shut = m.open < this.open * .8;
    this.open += (m.open - this.open) * mix(shut ? .12 : .8, dt);
    this.shut = shut ? this.shut + dt : 0;
    this.calm = shut && this.shut < .5 ? .1 : Math.max(0, this.calm - dt); // and a moment after reopening
    const blink = this.calm > 0;

    // Depth first: sideways movement is measured against it, so it has to be the steadiest.
    for (const i of [2, 0, 1]) {
      const v = i === 2 ? raw[2] : raw[i] * this.p[2], d = v - this.p[i];
      // During a blink keep the pace from just before it: a still view stays still, a moving one moves on.
      if (!blink) this.pace[i] += (d / dt - this.pace[i]) * mix(1.5, dt);
      const speed = Math.max(0, Math.abs(this.pace[i]) - (i === 2 ? 3 : 1));
      const cut = (i === 2 ? .5 + .035 * speed : .9 + .14 * speed) * (blink ? .35 + Math.min(.65, speed / 15) : 1);
      const old = this.p[i];
      this.p[i] += d * mix(Math.min(cut, 9), dt);
      this.vel[i] += ((this.p[i] - old) / dt - this.vel[i]) * mix(5, dt);
    }
  }

  // Where the head is now, in cm, slowing down softly towards the edge of the camera picture.
  at(now) {
    const ahead = Math.min((now - this.time) / 1000, .034) + LEAD;
    const q = this.p.map((v, i) => {
      const s = Math.abs(this.vel[i]);                    // only look ahead when clearly moving
      return v + this.vel[i] * ahead * clamp((s - 2) / 8, 0, 1) * (i === 2 ? .5 : 1);
    });
    const [hx, hy] = this.half, z = q[2];
    const x = ease(q[0] / z / hx, PICTURE_FROM, PICTURE_STOP), y = ease(q[1] / z / hy, PICTURE_FROM, PICTURE_STOP);
    return { x: x.v * hx * z, y: y.v * hy * z, z, nearX: Math.sign(q[0]) * x.near, nearY: Math.sign(q[1]) * y.near };
  }
}

const CALM = .75;      // a little less than life-size movement feels more natural

// From cm in front of the camera to metres in the scene, with a soft stop at the limits.
// Returns the eye position and how near each side's limit is (0 to 1).
export function place(head, { scale, gain, level, lift, low, high, rest }) {
  const x = easeTo(head.x * scale * gain * CALM, 14, .5);
  const dy = (head.y - level) * scale * gain * CALM, y = easeTo(dy, dy < 0 ? lift - low : high - lift, .3);
  const dz = (head.z * scale - rest) * CALM, z = easeTo(dz, dz < 0 ? rest - 2.2 : 40 - rest, .5);
  const side = (camera, scene, sign) => Math.max(camera * sign, scene * sign, 0);
  const sx = Math.sign(dy) * y.near, wx = Math.sign(head.x) * x.near;
  return { eye: [x.v, y.v + lift, rest + z.v],
    near: { right: side(head.nearX, wx, 1), left: side(head.nearX, wx, -1), top: side(head.nearY, sx, 1), bottom: side(head.nearY, sx, -1) } };
}

// Moves the eye to its goal like a weight on a soft spring: speed never changes abruptly and it does not bounce.
export class Glide {
  constructor(eye) { this.eye = eye; this.vel = eye.map(() => 0); this.time = 1; }
  // Take over gently, for example when the face comes back.
  soften(seconds = .45) { this.time = Math.max(this.time, seconds); }
  step(goal, dt, time) {
    this.time = time > this.time ? time : this.time + (time - this.time) * (1 - Math.exp(-dt * 3.5));
    const w = 2 / this.time, e = Math.exp(-w * dt);
    for (let i = 0; i < goal.length; i++) {
      const d = this.eye[i] - goal[i], k = (this.vel[i] + w * d) * dt;
      this.vel[i] = (this.vel[i] - w * k) * e;
      this.eye[i] = goal[i] + (d + k) * e;
    }
  }
  rest() { this.vel.fill(0); }
}
