// The list of scenes. To add one:
//   1. write a file that exports a build function returning { scene, update?, hideInMirror?, sun? }
//   2. add an entry here   3. save a 320x180 preview as thumbs/<id>.jpg
//
// home  = resting left/right eye position      lift = resting eye height above centre
// up    = how far the mouse can raise the eye  max  = highest the eye may go
// edge  = optional place to walk to and look down from (x, y, z)
// far   = depth of the world in metres         bloom = [strength, radius, threshold]
// tint  = mist colour during the change of scene; glow = light the TV throws into the room
export const SCENES = [
  { id: 'mountain', name: 'Cloud Mountain', load: () => import('./mountain.js').then(m => m.buildMountain),
    edge: [.2, 1.85, -3.3], home: 0, lift: .4, up: 2.1, max: 5, far: 5000, bloom: [.22, .8, 1], tint: '#e9ddcf', glow: '#a9d2dc', sound: 'mountain' },
  { id: 'motel', name: 'Roadside Motel', load: () => import('./motel.js').then(m => m.buildMotel),
    home: 1.2, lift: 0, up: 1.15, max: 2.6, far: 260, bloom: [.38, .6, .95], tint: '#6d959c', glow: '#3f9fa8', sound: 'motel', rain: true },
  { id: 'station', name: 'Space Station', load: () => import('./station.js').then(m => m.buildStation),
    home: 0, lift: 0, up: 1.6, max: 3.2, far: 900, bloom: [.3, .75, 1], tint: '#2c4a70', glow: '#6f9fd8', sound: 'station' },
];
