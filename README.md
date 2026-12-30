# Cloud Mountain: a window in your screen

**[Try it in your browser](https://brocketdesign.github.io/window-tv/)**. Free, nothing to install, no account.

![Cloud Mountain](thumbs/share.jpg)

A 3D scene that behaves like a real window: move, and the view moves with you.

- **Mouse or finger:** move to look around. Scroll to come closer.
- **Walk to the edge:** step through the glass and look down into the valley.
- **Follow my eyes:** optional. Your camera tracks your head so the picture shifts as you move. The video is processed on your device and never uploaded.
- **Show TV in a room:** see the scene on a TV in a living room.
- Three scenes: Cloud Mountain, Roadside Motel, Space Station.

Best on a computer with a recent browser. Phones work too, but take longer to load.

## Run it yourself

No build step. Serve the folder and open it:

```bash
python3 -m http.server 8796
```

Everything is drawn in code with [three.js](https://threejs.org). Eye following uses [MediaPipe](https://ai.google.dev/edge/mediapipe). Coded with Claude.
