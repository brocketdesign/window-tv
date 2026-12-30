import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { shared } from './shared.js';
import { SCENES } from './scenes.js';
import { raysPass, finishPass } from './post.js';
import { buildRoom, TV_W } from './room.js';
import { startTracking } from './tracker.js';
import { Follower, Glide, place } from './follow.js';

const $ = id => document.getElementById(id);
const canvas = $('view');
const GLASS_H = 3.1;                // height of the opening, in motel metres
const glass = { w: 5.5, h: GLASS_H };

// ---- settings ---------------------------------------------------------------
const cfg = { width: 34, fov: 65, gain: 1, rain: .35 };
try { Object.assign(cfg, JSON.parse(localStorage.getItem('motel-window') || '{}')); } catch {}
const show = { width: v => `${v} cm`, fov: v => `${v}°`, gain: v => `${v}×`, rain: v => `${Math.round(v * 100)}%` };
for (const k in show) {
  const i = $(`s-${k}`), apply = () => { cfg[k] = +i.value; $(`o-${k}`).textContent = show[k](cfg[k]); shared.uRain.value = cfg.rain; };
  i.value = cfg[k]; apply();
  i.addEventListener('input', () => { apply(); try { localStorage.setItem('motel-window', JSON.stringify(cfg)); } catch {} });
}

// ---- rendering --------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap; renderer.shadowMap.autoUpdate = false;

const room = buildRoom(renderer);
let view = null, change = 1;
const glowNow = new THREE.Color();
const camera = new THREE.PerspectiveCamera(), mirrorCam = new THREE.PerspectiveCamera(), roomCam = new THREE.PerspectiveCamera(46, 1, .05, 30);
const mirror = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthBuffer: false }));
// Only the scene itself needs smoothed edges; the effects after it run on a plain copy.
const smooth = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
const scenePass = new RenderPass(null, camera), copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: smooth.texture } }, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; void main(){ gl_FragColor=texture2D(t,u); }' }));
scenePass.setSize = (w, h) => smooth.setSize(w, h);
scenePass.render = (r, write, read) => { r.setRenderTarget(smooth); r.render(scenePass.scene, camera); r.setRenderTarget(read); copy.render(r); };
const bloom = new UnrealBloomPass(new THREE.Vector2(16, 16), .4, .6, 1);
{ const full = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => full(w / 2, h / 2); } // glow is soft, half size is plenty
composer.addPass(scenePass); composer.addPass(bloom);
const rays = raysPass(), finish = finishPass(), snapshot = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
finish.uniforms.uNoise.value = shared.uFbm.value; finish.uniforms.uPrev.value = snapshot.texture;
composer.addPass(rays); composer.addPass(new OutputPass()); composer.addPass(finish);

// ?record renders the promo video frame by frame (record.js); film stays null in normal use.
const film = new URLSearchParams(location.search).has('record') ? {} : null;
let roomMode = false, quality = +new URLSearchParams(location.search).get('quality') || 1;
function resize() {
  change = 1; finish.uniforms.uMix.value = 1; // the saved picture no longer fits, so finish any scene change now
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio, 1.5) * quality;
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  let w = W, h = H;
  if (roomMode) { w = Math.min(W, H * 16 / 9); h = w * 9 / 16; }
  glass.w = GLASS_H * w / h;
  // In the room the TV covers part of the window, so it needs fewer pixels.
  const res = roomMode ? dpr * .8 : dpr;
  composer.setPixelRatio(res); composer.setSize(Math.round(w), Math.round(h));
  snapshot.setSize(Math.round(w * res), Math.round(h * res)); finish.uniforms.uAspect.value = w / h;
  mirror.setSize(Math.ceil(w * res * .4), Math.ceil(h * res * .4)); room.resize(W * dpr, H * dpr);
  roomCam.aspect = W / H; roomCam.fov = W < H ? 70 : 40; roomCam.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true;
}
addEventListener('resize', resize);

// ---- where the viewer's eye is ----------------------------------------------
// Kept in motel metres, relative to the centre of the glass.
const HOME = [0, 0, 8.6];
const eye = [...HOME], target = [...HOME];
const mouse = { x: 0, y: 0, z: 8.6 };
let neutralY = null; // eye height that counts as level, since webcams are rarely aimed straight
let lastMouse = -1e9, tracked = false, lastFace = -1e9, stopTracking = null;
const head = new Follower(), glide = new Glide(eye);
const HOLD = 1500; // how long the view waits for a lost face before it drifts back to the middle
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

canvas.addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = 1 - e.clientY / innerHeight * 2; lastMouse = performance.now(); });
canvas.addEventListener('wheel', e => { e.preventDefault();
  if (canWalk() && (walkTo ? e.deltaY > 0 : mouse.z <= 3.5 && e.deltaY < 0)) { push += Math.abs(e.deltaY); if (push > 260) { push = 0; walk(!walkTo); } lastMouse = performance.now(); return; } // keep scrolling in to step through the glass
  push = 0; mouse.z = clamp(mouse.z + e.deltaY * .01, 3.5, 14); lastMouse = performance.now(); }, { passive: false });

// ---- walking up to the edge ---------------------------------------------------
// A second way to look at a scene that has an `edge`: step through the glass, walk there and lean over.
let walkTo = 0, walked = 0, push = 0;
const look = [0, 0], ahead = new THREE.Matrix4(), ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const canWalk = () => !!view?.edge && !roomMode;
function walk(on) {
  if (on && roomMode) { roomMode = false; press('room', false); resize(); }
  walkTo = on && view?.edge ? 1 : 0; press('edge', walkTo); $('edge').textContent = walkTo ? 'Step back' : 'Walk to the edge';
}
function updateWalk(now, dt) {
  walked = still ? walkTo : clamp(walked + Math.sign(walkTo - walked) * dt / 4.6, 0, 1);
  if (Math.abs(walkTo - walked) < .001) walked = walkTo;
  let x = 0, y = -.25; const t = now / 1000;
  if (stopTracking && tracked) { x = clamp((eye[0] - HOME[0]) / 5, -1, 1); y = clamp((eye[1] - view.lift) / 1.6 - .25, -1, 1); }
  else if (still || now - lastMouse < 6000) { if (lastMouse > 0) { x = mouse.x; y = mouse.y; } }
  else { x = Math.sin(t * .3) * .45; y = -.3 + Math.sin(t * .23) * .35; }
  const a = 1 - Math.exp(-3.5 * dt); look[0] += (x - look[0]) * a; look[1] += (y - look[1]) * a;
}
function aimWalk() {
  if (!walked || !view?.edge) return;
  const e = ease(0, 1, walked), turn = ease(.35, 1, walked), [x, y, z] = view.edge, p = camera.position, tall = innerWidth < innerHeight;
  p.set(p.x + (x + look[0] * .35 - p.x) * e, p.y + (y - p.y) * e, p.z + (z - p.z) * e);
  camera.rotation.set((-24 + look[1] * 34) * Math.PI / 180 * turn, -look[0] * 42 * Math.PI / 180 * turn, 0, 'YXZ'); camera.updateMatrixWorld();
  // The lopsided view of the window becomes the ordinary view of someone standing there.
  const top = .05 * Math.tan((tall ? 68 : 56) * Math.PI / 360), side = top * glass.w / glass.h, k = ease(0, .55, walked);
  ahead.makePerspective(-side, side, top, -top, .05, .05 + view.far);
  camera.projectionMatrix.elements.forEach((v, i, m) => { m[i] = v + (ahead.elements[i] - v) * k; });
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function updateEye(now, dt) {
  const low = -GLASS_H / 2 + .25;
  let speed = 7;
  if (stopTracking) {
    const held = tracked && now - lastFace < HOLD;
    const spot = held && place(head.at(now), { scale: glass.w / cfg.width, gain: cfg.gain, level: neutralY, lift: view.lift, low, high: view.max, rest: 8.6 });
    glide.step(held ? spot.eye : [HOME[0], view.lift, HOME[2]], dt, held ? .07 : 1);
    showLimit(spot.near, dt);
    return;
  }
  glide.rest(); showLimit(null, dt);
  if (still || now - lastMouse < 6000) {
    target[0] = lastMouse < 0 ? HOME[0] : HOME[0] + mouse.x * 6.5; target[1] = lastMouse < 0 ? 0 : mouse.y * view.up; target[2] = mouse.z;
  } else {
    const t = now / 1000; speed = 1.6;
    target[0] = Math.sin(t * .32) * 5.2; target[1] = Math.sin(t * .23) * .45; target[2] = mouse.z + Math.sin(t * .19) * 1.4;
  }
  target[0] = clamp(target[0], -14, 14); target[1] = clamp(target[1] + view.lift, low, view.max); target[2] = clamp(target[2], 2, 40);
  const a = 1 - Math.exp(-speed * dt);
  for (let i = 0; i < 3; i++) eye[i] += (target[i] - eye[i]) * a;
}

// A soft line on the side where the view is about to stop. It grows from the middle of that side.
const limits = Object.fromEntries(['left', 'right', 'top', 'bottom'].map(k => [k, { el: $('limits').querySelector(`.${k}`), now: 0 }]));
function showLimit(near, dt) {
  for (const k in limits) {
    const l = limits[k], n = clamp(((near?.[k] ?? 0) - .15) / .85, 0, 1), was = l.now;
    l.now += (n * n * (3 - 2 * n) - l.now) * (1 - Math.exp(-dt * 7)); if (l.now < .003) l.now = 0;
    if (l.now !== was) l.el.style.setProperty('--n', l.now.toFixed(3));
  }
}

// The whole trick: a lopsided frustum whose edges run from the eye through the
// edges of the screen. The camera never turns; only the frustum shears.
function aim() {
  const [x, y, z] = eye, { w, h } = glass, far = view.far;
  const ox = Math.max(0, (w - 5.5) / 2); // on ultrawide screens keep the building's roof off the glass
  camera.rotation.set(0, 0, 0); camera.position.set(x + ox, h / 2 + y, z); camera.updateMatrixWorld();
  camera.projectionMatrix.makePerspective(-w / 2 - x, w / 2 - x, h / 2 - y, -h / 2 - y, z, z + far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); aimWalk();
  // Reflection: the same eye mirrored below the ground, rolled 180 degrees.
  mirrorCam.position.set(x + ox, -(h / 2 + y), z); mirrorCam.rotation.z = Math.PI; mirrorCam.updateMatrixWorld();
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix); mirrorCam.projectionMatrix.elements[8] *= -1;
  mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
  shared.uMirrorMatrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1)
    .multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
}

const sunPoint = new THREE.Vector3();
function draw() {
  aim();
  film?.walk?.(camera);
  if (view.world.hideInMirror) {
    view.world.hideInMirror.forEach(o => o.visible = false);
    shared.uMirror.value = null;
    renderer.setRenderTarget(mirror); renderer.render(view.world.scene, mirrorCam); renderer.setRenderTarget(null);
    view.world.hideInMirror.forEach(o => o.visible = true);
    shared.uMirror.value = mirror.texture;
  }
  rays.enabled = !!view.world.sun && view.world.sun.z < -.1; rays.uniforms.uAmount.value = view.world.rays ?? .2;
  if (rays.enabled) {
    sunPoint.copy(view.world.sun).multiplyScalar(1000).add(camera.position).project(camera);
    rays.uniforms.uSun.value.set(sunPoint.x * .5 + .5, sunPoint.y * .5 + .5);
  }
  finish.uniforms.uTime.value = shared.uTime.value;
  composer.renderToScreen = !roomMode;
  composer.render();
  if (roomMode) {
    const s = TV_W / glass.w;
    // Same point as the motel's eye, otherwise the illusion slips.
    roomCam.position.set(eye[0] * s, eye[1] * s, eye[2] * s);
    roomCam.lookAt(eye[0] * s * .12, -.1, 0);
    film?.aim?.(roomCam);
    room.screen.material.uniforms.map.value = composer.readBuffer.texture;
    renderer.setRenderTarget(null); room.render(roomCam);
  }
}

let prev = performance.now(), slow = 0, frames = 0;
function frame(now) {
  if (film?.on) return;
  requestAnimationFrame(frame);
  const raw = now - prev, dt = clamp(raw / 1000, .001, .1); prev = now;
  shared.uTime.value = still ? 0 : (now / 1000) % 3600;
  // Drop resolution if this machine cannot keep up.
  if (document.hidden || change < 1) { frames = 0; slow = 0; }   // never resize in the middle of a scene change
  else if (++frames > 20) { slow += (Math.min(raw, 300) - slow) * .06; if (slow > 25 && frames > 60 && quality > .45) { quality *= .82; slow = 0; frames = 0; resize(); } }
  if (!view) return;
  view.world.update?.(shared.uTime.value, glass.w);
  if (change < 1) { change = Math.min(1, change + Math.min(raw / 1000, .25) / (still ? .5 : 2.1)); finish.uniforms.uMix.value = change; }
  room.glow(glowNow.lerp(view.glowColor, 1 - Math.exp(-dt * 2)));
  updateEye(now, dt); updateWalk(now, dt); draw();
}

// ---- controls ---------------------------------------------------------------
const say = (t, ms) => { $('msg').textContent = t; clearTimeout(say.t); if (ms) say.t = setTimeout(() => $('msg').textContent = '', ms); };
const press = (id, on) => $(id).setAttribute('aria-pressed', on);

const remember = v => { try { localStorage.setItem('motel-window-eyes', v); } catch {} };
let starting = false;
$('track').onclick = async () => {
  if (starting) return;
  if (stopTracking) { stopTracking(); stopTracking = neutralY = null; tracked = false; head.reset(); press('track', false); say(''); remember('off'); return; }
  starting = true; say('Allow the camera so the view can follow your eyes. The video stays on this computer.');
  try {
    let seen = false;
    stopTracking = await startTracking($('cam'), () => cfg.fov, (p, now) => {
      if (!p) {
        if (seen && now - lastFace > HOLD) {
          seen = false; const { nearX, nearY } = head.at(lastFace);
          say(Math.max(Math.abs(nearX), Math.abs(nearY)) > .5 ? 'You’re outside the camera’s view. Move back towards the middle.' : 'I can’t see your face. Face the camera, or add some light.');
        }
        return;
      }
      if (now - lastFace > 200) glide.soften();             // found again: ease back in instead of jumping
      head.sample(p, now); tracked = true; lastFace = now; neutralY ??= head.at(now).y;
      if (!seen) { seen = true; say('Tracking. Move your head side to side; closing one eye makes the depth stronger.', 5000); }
    });
    press('track', true); remember('on'); if (!tracked) say('Looking for your face…');
  } catch (e) {
    console.error(e);
    say(e.name === 'NotAllowedError' ? 'Camera access was blocked. Allow it in the browser’s site settings, or move the mouse instead.'
      : e.name === 'NotFoundError' ? 'No camera found. Move the mouse instead.'
      : 'Eye following could not start. Check your connection and try again, or move the mouse instead.', 9000);
  }
  starting = false;
};
// ---- scenes -----------------------------------------------------------------
const quad = new FullScreenQuad(new THREE.MeshBasicMaterial({ toneMapped: false }));
const prepare = sc => sc.ready ??= (async () => {
  const build = await sc.load(); await new Promise(r => setTimeout(r, 30)); // let the page paint first
  sc.world = build(renderer); sc.glowColor = new THREE.Color(sc.glow);
  await renderer.compileAsync(sc.world.scene, camera);
  return sc;
})().catch(e => { sc.ready = null; throw e; });

let wanted = null;
async function goTo(sc) {
  if (wanted === sc) return;
  wanted = sc; mark(sc);
  const card = cards.get(sc); card.classList.add('loading');
  try { await prepare(sc); } catch (e) { console.error(e); if (wanted === sc) { wanted = view; mark(view); say('That scene could not load. Check your connection and try again.', 6000); } return; }
  finally { card.classList.remove('loading'); }
  if (wanted !== sc) return;                        // another scene was picked meanwhile
  if (view) {                                       // keep the last picture to walk out of
    composer.renderToScreen = false; aim(); composer.render();
    quad.material.map = composer.readBuffer.texture; renderer.setRenderTarget(snapshot); quad.render(renderer); renderer.setRenderTarget(null);
    change = 0; finish.uniforms.uMix.value = 0; finish.uniforms.uTint.value.set(sc.tint).convertLinearToSRGB();
  } else { eye[0] = sc.home; eye[1] = sc.lift; glowNow.copy(sc.glowColor); }
  view = sc; scenePass.scene = sc.world.scene; HOME[0] = sc.home; walk(false); walked = 0; $('edge').hidden = !sc.edge;
  [bloom.strength, bloom.radius, bloom.threshold] = sc.bloom;
  document.title = sc.name; $('rainrow').hidden = !sc.rain; mixSound();
  $('name').textContent = sc.name; $('count').textContent = `${SCENES.indexOf(sc) + 1} of ${SCENES.length}`;
  $('title').classList.remove('show'); void $('title').offsetWidth; $('title').classList.add('show');
  wake();
}
const cards = new Map();
SCENES.forEach((sc, i) => {
  const b = document.createElement('button'); b.className = 'card'; b.title = `Press ${i + 1}`;
  b.innerHTML = `<img src="./thumbs/${sc.id}.jpg" alt="" width="160" height="90"><span></span>`; b.lastChild.textContent = sc.name;
  b.onclick = () => goTo(sc); cards.set(sc, b); $('scenes').append(b);
});
function mark(sc) { cards.forEach((b, k) => k === sc ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')); }
const step = d => goTo(SCENES[(SCENES.indexOf(wanted) + d + SCENES.length) % SCENES.length]);
addEventListener('keydown', e => {
  if (e.target.matches?.('input') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (SCENES[e.key - 1]) goTo(SCENES[e.key - 1]);
});

$('edge').onclick = () => walk(!walkTo);
$('room').onclick = () => { if (walkTo || walked) { walk(false); walked = 0; } roomMode = !roomMode; press('room', roomMode); resize(); };
$('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
$('level').onclick = () => { neutralY = tracked ? head.at(performance.now()).y : null; say(tracked ? 'Your current eye height is now level.' : 'Turn on “Follow my eyes” first.', 3000); };
$('showcam').onclick = () => press('showcam', document.body.classList.toggle('showcam'));

let audio, buses;
function mixSound() { if (buses) for (const k in buses) buses[k].gain.setTargetAtTime(k === view?.sound ? 1 : 0, audio.currentTime, .6); }
// Slow plucked notes on a five-note scale, like a distant guqin.
function pluck() {
  if (audio.state === 'running' && view?.sound === 'mountain') {
    const f = [98, 110, 130.8, 146.8, 164.8, 196, 220, 261.6][Math.random() * 8 | 0], t = audio.currentTime;
    for (const [m, a, d] of [[1, .16, 5], [2, .06, 3], [3.01, .025, 1.6]]) {
      const o = audio.createOscillator(), g = audio.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * m * 1.012, t); o.frequency.exponentialRampToValueAtTime(f * m, t + .12);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(buses.mountain); o.start(t); o.stop(t + d);
    }
  }
  setTimeout(pluck, 2200 + Math.random() * 4200);
}
$('sound').onclick = async () => {
  if (!audio) {
    audio = new AudioContext(); await audio.suspend();
    const out = audio.createGain(); out.gain.value = .5; out.connect(audio.destination);
    buses = { motel: audio.createGain(), mountain: audio.createGain(), station: audio.createGain() }; for (const k in buses) { buses[k].gain.value = k === view?.sound ? 1 : 0; buses[k].connect(out); }
    const buf = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const [type, f, g] of [['lowpass', 420, .16], ['bandpass', 3800, .05]]) {
      const n = audio.createBufferSource(), fl = audio.createBiquadFilter(), v = audio.createGain();
      n.buffer = buf; n.loop = true; fl.type = type; fl.frequency.value = f; v.gain.value = g; n.connect(fl).connect(v).connect(buses.motel); n.start(0, Math.random() * 4);
    }
    const hum = audio.createOscillator(), hg = audio.createGain(); hum.type = 'sawtooth'; hum.frequency.value = 120; hg.gain.value = .004; hum.connect(hg).connect(buses.motel); hum.start();
    const wind = audio.createBufferSource(), wf = audio.createBiquadFilter(), wg = audio.createGain(), lfo = audio.createOscillator(), lg = audio.createGain();
    wind.buffer = buf; wind.loop = true; wf.type = 'lowpass'; wf.frequency.value = 340; wg.gain.value = .09; lfo.frequency.value = .07; lg.gain.value = .05;
    lfo.connect(lg).connect(wg.gain); lfo.start(); wind.connect(wf).connect(wg).connect(buses.mountain); wind.start(); pluck();
    // Station: air vents, and a slow, wide chord that swells and fades
    const vent = audio.createBufferSource(), vf = audio.createBiquadFilter(), vg = audio.createGain(); vent.buffer = buf; vent.loop = true; vf.type = 'lowpass'; vf.frequency.value = 210; vg.gain.value = .13; vent.connect(vf).connect(vg).connect(buses.station); vent.start(0, 1.3);
    [[55, .05, .031], [82.4, .035, .043], [110, .03, .027], [164.8, .018, .052], [246.9, .010, .037], [329.6, .006, .061]].forEach(([f, a, r]) => { for (const off of [-.18, .18]) {
      const o = audio.createOscillator(), g = audio.createGain(), l = audio.createOscillator(), d = audio.createGain(); o.type = 'sine'; o.frequency.value = f + off; g.gain.value = a * .5; l.frequency.value = r; d.gain.value = a * .45; l.connect(d).connect(g.gain); o.connect(g).connect(buses.station); o.start(); l.start(); } });
  }
  const on = audio.state !== 'running'; await (on ? audio.resume() : audio.suspend()); press('sound', on);
};

let idle;
const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => { if (!document.querySelector('details[open]')) document.body.classList.add('idle'); }, 3500); };
['pointermove', 'keydown', 'pointerdown'].forEach(e => addEventListener(e, wake)); wake();

resize();
const query = new URLSearchParams(location.search), embed = query.has('embed'); // ?embed: shown inside another page, where the camera is not available
$('track').hidden = embed;
const first = SCENES.find(x => x.id === new URLSearchParams(location.search).get('scene')) || SCENES[0];
if (!film) say('Building the scene. This takes a few seconds.');
goTo(first).then(async () => {
  if (view && !stopTracking && !starting) say(''); // the tracking messages stay
  if (embed) requestAnimationFrame(() => requestAnimationFrame(() => parent.postMessage('window-ready', '*'))); // the page around us can take its poster away
  if (film) return (await import('./record.js')).record({ film, renderer, composer, snapshot, finish, room, eye, glass, shared, draw, view, setRoom: on => { roomMode = on; } });
  // then get the others ready quietly, so changing is instant
  if (matchMedia('(pointer: coarse)').matches) return; // phones have less memory: load the others only when asked
  await new Promise(r => setTimeout(r, 2500));
  for (const sc of SCENES) { await prepare(sc).catch(() => {}); await new Promise(r => setTimeout(r, 400)); }
});
requestAnimationFrame(frame);

// Follow the viewer's eyes from the start if they had it on last time, or came through an ?eyes link.
let eyesOn = query.has('eyes') && !embed;
try { eyesOn ||= !embed && localStorage.getItem('motel-window-eyes') === 'on'; } catch {}
const clean = new URLSearchParams(location.search).has('clean'); // ?clean hides every control, for filming
document.body.classList.toggle('clean', clean);
if (eyesOn && !clean) $('track').click();

// Console helper: average milliseconds to fully render one frame.
window.benchmark = (n = 20, mix) => { // mix (0 to 1) also previews that moment of the last scene change
  if (mix != null) finish.uniforms.uMix.value = mix;
  const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  draw(); sync(); const t = performance.now();
  for (let i = 0; i < n; i++) { draw(); sync(); }
  finish.uniforms.uMix.value = change;
  return { ms: +((performance.now() - t) / n).toFixed(1), pixels: `${canvas.width}x${canvas.height}`, quality };
};
