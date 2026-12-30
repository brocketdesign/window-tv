// Webcam eye tracking. Reports the point between the eyes in cm, relative to the camera,
// in the screen's own axes (x right, y up, z towards viewer). Smoothing happens in follow.js.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Head position from one camera frame, in cm. It uses the pose of the whole head, not the pupils:
// pupils jump when the eyelids close, the skull does not. `f` is the camera's focal length in pixels.
const MODEL_FOV = 63;                 // the up/down view angle the face model assumes
const BETWEEN_EYES = [0, 2.6, 3.4];   // the point between the eyes, in the model's own cm
const LIDS = [[159, 145, 33, 133], [386, 374, 263, 362]]; // upper lid, lower lid, eye corners
function measure(face, pose, w, h, f) {
  const p = [0, 1, 2].map(i => pose[i] * BETWEEN_EYES[0] + pose[4 + i] * BETWEEN_EYES[1] + pose[8 + i] * BETWEEN_EYES[2] + pose[12 + i]);
  const seen = h / 2 / Math.tan(MODEL_FOV * Math.PI / 360) / f, far = -p[2]; // correct for the real camera's lens
  const d = (i, j) => Math.hypot((face[i].x - face[j].x) * w, (face[i].y - face[j].y) * h, (face[i].z - face[j].z) * w);
  return { x: -p[0], y: p[1], z: far / seen, half: [w / 2 / f, h / 2 / f],
    open: Math.min(...LIDS.map(([u, l, a, b]) => d(u, l) / d(a, b))) }; // the more closed eye counts, so winks do too
}

export async function startTracking(video, getFov, onEye) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } }, audio: false });
  let running = true, landmarker;
  const stop = () => {
    running = false;
    stream.getTracks().forEach(t => t.stop());
    video.srcObject = null;
    landmarker?.close();
  };
  let create;
  try {
    video.srcObject = stream;
    await video.play();
    const { FaceLandmarker, FilesetResolver } = await import(`${CDN}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    create = () => FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numFaces: 1, outputFacialTransformationMatrixes: true });
    landmarker = await create();
  } catch (e) { stop(); throw e; }

  let lastVideo = -1, restarts = 0;
  const loop = () => {
    if (!running) return;
    requestAnimationFrame(loop);
    if (!landmarker || video.currentTime === lastVideo || !video.videoWidth) return;
    lastVideo = video.currentTime;
    const now = performance.now();
    let found;
    try { found = landmarker.detectForVideo(video, now); }
    catch (e) { // the face finder can crash; start a new one instead of freezing the view
      console.warn('Restarting the face finder', e); landmarker = null; onEye(null, now);
      if (restarts++ < 5) create().then(l => { if (running) landmarker = l; else l.close(); }, console.error);
      return;
    }
    const face = found.faceLandmarks[0], pose = found.facialTransformationMatrixes?.[0]?.data;
    if (!face || !pose) { onEye(null, now); return; }
    const w = video.videoWidth, h = video.videoHeight;
    onEye(measure(face, pose, w, h, w / 2 / Math.tan(getFov() * Math.PI / 360)), now);
  };
  loop();
  return stop;
}
