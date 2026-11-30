---
title: "WebGPU from Zero: Key Concepts and Your First GPU Program"
description: A beginner-friendly start to WebGPU. What to know before you begin, the minimum setup, the core concepts, and three small programs you can run and see in your browser.
pubDate: 2026-11-30
tags:
  - WebGPU
  - WGSL
  - GPU
  - GPU Compute
  - JavaScript
  - Web Development
draft: false
---
 
WebGPU lets a web page talk directly to the graphics card. It's the modern replacement for WebGL, and it can also run general calculations on the GPU, not just draw pictures.
 
This guide is for people starting from zero. It explains only the ideas you really need, then puts each one into practice right away, so that by the end you have three small programs you can run and see:
 
1. A **colorful triangle** on the screen.
2. The same triangle **spinning**, driven by data you send from JavaScript.
3. A **GPU calculation**, with the result printed on the page.
---
 
## Part 1: Before you start
 
### JavaScript you should be comfortable with
 
You don't need to be an expert, but WebGPU code uses these all the time:
 
- **`async` / `await` and Promises.** Getting the GPU is asynchronous, and so is reading results back.
- **ES modules** (`<script type="module">`, `import` / `export`). They also let you use `await` at the top level of a file.
- **Objects and arrays as configuration.** Almost every WebGPU function takes one big options object, like `{ label, size, usage }`.
- **Typed arrays** (`Float32Array`, `Uint32Array`) and **`ArrayBuffer`**. The GPU doesn't understand JS objects; it understands raw bytes. Typed arrays are how you build those bytes.
- **Bitwise OR (`|`)** to combine flags, for example `GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST`.
- **Template strings** (backticks). Shader code is usually written inside one.
- **`requestAnimationFrame`** for animation loops.
### Other basics that help
 
- **Bytes and sizes.** A `float` (`f32`) is 4 bytes, so 3 floats are 12 bytes. GPU buffers are sized in bytes.
- **A little vector math.** A position is `(x, y)` and a color is `(r, g, b, a)`. That's enough to begin. Rotation uses `sin` and `cos`, and we'll use them once.
- **CPU vs GPU.** A CPU has a few very fast cores that do one thing after another. A GPU has thousands of simpler cores that do the **same small job on lots of data at once**. WebGPU is about writing those small jobs.
### Minimum setup to run WebGPU
 
**1. A browser with WebGPU**
 
- **Chrome / Edge:** 113 or newer on Windows, macOS and ChromeOS. Version 121 or newer on Android (Android 12+, with Qualcomm or ARM GPUs).
- **Firefox:** 141 or newer on Windows; 145 or newer on Apple Silicon Macs running macOS Tahoe 26.
- **Safari:** 26 on macOS, iOS, iPadOS and visionOS.
- **Linux:** support has been rolling out more slowly. Check the current status for your browser before you start.
**2. Serve your files from a local server, don't double-click them**
 
WebGPU only works in a **secure context**: a page loaded over `https://` or from `localhost`. If you open `index.html` straight from disk (`file://`), `navigator.gpu` will be `undefined`.
 
Pick any of these from your project folder:
 
```bash
npx serve .                # Node.js
npx http-server .          # Node.js, alternative
python3 -m http.server     # Python
```
 
Or use the **Live Server** extension in VS Code. Then open the `http://localhost:...` address it prints.
 
**3. Check that your GPU is really available**
 
In Chrome or Edge, open `chrome://gpu` (or `edge://gpu`) and look for **"WebGPU: Hardware accelerated"**. If it says software only, updating your GPU drivers usually fixes it.
 
**4. Optional but nice**
 
- A **WGSL syntax highlighting** extension for your editor.
- Keep the **DevTools console** open at all times. WebGPU's error messages show up there and are usually very clear.
### Project structure
 
That's all you need: two files, no build tools.
 
```
webgpu-start/
├── index.html
└── main.js
```
 
**index.html**
 
```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>WebGPU from Zero</title>
  <style>
    html, body { margin: 0; height: 100%; background: #111; color: #eee; font-family: system-ui; }
    canvas { display: block; width: 100%; height: 80vh; }
    pre { padding: 1rem; }
  </style>
</head>
<body>
  <canvas></canvas>
  <pre id="output"></pre>
  <script type="module" src="./main.js"></script>
</body>
</html>
```
 
All the JavaScript below goes into **main.js**, in order.
 
---
 
## Part 2: The key concepts (the short version)
 
Read this once. Everything in Part 3 maps back to it.
 
### 1. WebGPU does two things
 
- **Render:** draw triangles, lines or points into an image (a *texture*). The canvas is one of those images.
- **Compute:** run a function many times in parallel and write the results into memory.
Everything else, from 3D engines to AI in the browser, is built from those two.
 
### 2. Shaders are functions that run on the GPU
 
You write them in **WGSL** (WebGPU Shading Language). There are three kinds:
 
| Shader | Runs once per... | Returns |
|---|---|---|
| `@vertex` | corner (vertex) | where the corner goes on screen |
| `@fragment` | pixel covered by a shape | the pixel's color |
| `@compute` | item of work you ask for | nothing; it writes into buffers |
 
A simple way to picture it: a shader is like the callback you pass to `array.map()`, except the GPU calls it thousands of times at once.
 
### 3. The objects you'll meet
 
| Object | Think of it as... |
|---|---|
| **Adapter** | The physical graphics card |
| **Device** | Your private connection to it; you create everything else from it |
| **Canvas context** | Connects a `<canvas>` to the device |
| **Shader module** | Your compiled WGSL code |
| **Pipeline** | Shaders plus settings, ready to run (like a compiled program) |
| **Buffer** | A block of GPU memory holding numbers |
| **Texture** | A GPU image |
| **Bind group** | Tells the shader which buffers and textures to use |
| **Command encoder** | Writes a to-do list for the GPU |
| **Queue** | Where you hand that list to the GPU |
 
### 4. Record first, run later
 
This is the most important idea, and the one that confuses most beginners:
 
- Calls like `setPipeline()` and `draw()` **do nothing right away**. They only **write steps onto a list**.
- The GPU does the work when you call `device.queue.submit([...])`.
It's like writing a shopping list and then handing it to someone to do the shopping.
 
### 5. Clip space: the GPU's coordinate system
 
Positions aren't in pixels. The visible area always goes from **-1 to +1**:
 
```
        (0, +1)
           ▲
(-1, 0) <--|--> (+1, 0)
           ▼
        (0, -1)
```
 
`(0, 0)` is the center, whatever the canvas size is.
 
### 6. Data must live on the GPU
 
Shaders can't see your JavaScript variables. You must:
 
1. **Create a buffer** on the GPU, saying what it will be used for (its `usage` flags).
2. **Copy your data** into it with `device.queue.writeBuffer()`.
3. **Connect it** to the shader with a **bind group**.
### 7. Most objects can't be changed after creation
 
You can change the *contents* of a buffer, but not its size or usage. If you need a bigger one, create a new one and destroy the old one.
 
---
 
## Part 3: Practice, step by step
 
### Step 1: Get the device
 
```js
// main.js
const output = document.querySelector('#output');
 
if (!navigator.gpu) {
  output.textContent = 'WebGPU is not available. Use a supported browser and open the page from localhost or https.';
  throw new Error('WebGPU not supported');
}
 
const adapter = await navigator.gpu.requestAdapter();
if (!adapter) {
  output.textContent = 'WebGPU is supported, but no GPU adapter was found.';
  throw new Error('No adapter');
}
 
const device = await adapter.requestDevice();
 
// Print any WebGPU error clearly in the console
device.addEventListener('uncapturederror', (e) => console.error('WebGPU error:', e.error.message));
```
 
**What's happening:** you ask the browser for a graphics card (the *adapter*), then open a connection to it (the *device*). Every check gives a friendly message instead of a crash.
 
### Step 2: Connect the canvas
 
```js
const canvas = document.querySelector('canvas');
const context = canvas.getContext('webgpu');
const format = navigator.gpu.getPreferredCanvasFormat();
context.configure({ device, format });
 
// Keep the canvas resolution equal to its size on screen (otherwise it looks blurry)
function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const max = device.limits.maxTextureDimension2D;
  canvas.width  = Math.max(1, Math.min(Math.round(canvas.clientWidth  * dpr), max));
  canvas.height = Math.max(1, Math.min(Math.round(canvas.clientHeight * dpr), max));
}
```
 
**Key points:**
 
- `getPreferredCanvasFormat()` picks the color format that's fastest on this machine. Always use it.
- A canvas is **300×150 pixels** unless you set its size. CSS only stretches it, which makes it blurry. That's why we set `width` and `height` from the displayed size.
- The size must **never be 0** and **never be bigger than the GPU's limit**, or you'll get errors.
### Step 3: Write the shader (a colorful triangle)
 
```js
const shaderCode = /* wgsl */ `
  struct Uniforms {
    angle: f32,
  };
  @group(0) @binding(0) var<uniform> u: Uniforms;
 
  // What the vertex shader passes on to the fragment shader
  struct VertexOut {
    @builtin(position) position: vec4f,
    @location(0) color: vec4f,
  };
 
  @vertex
  fn vs(@builtin(vertex_index) i: u32) -> VertexOut {
    let corners = array(
      vec2f( 0.0,  0.6),   // top
      vec2f(-0.6, -0.5),   // bottom left
      vec2f( 0.6, -0.5),   // bottom right
    );
    let colors = array(
      vec3f(1.0, 0.2, 0.3), // pink-red
      vec3f(0.2, 0.9, 0.4), // green
      vec3f(0.2, 0.5, 1.0), // blue
    );
 
    // Rotate the corner by u.angle (radians)
    let p = corners[i];
    let c = cos(u.angle);
    let s = sin(u.angle);
    let rotated = vec2f(p.x * c - p.y * s, p.x * s + p.y * c);
 
    var vsOut: VertexOut;
    vsOut.position = vec4f(rotated, 0.0, 1.0);
    vsOut.color = vec4f(colors[i], 1.0);
    return vsOut;
  }
 
  @fragment
  fn fs(fsIn: VertexOut) -> @location(0) vec4f {
    return fsIn.color; // already blended between the 3 corners by the GPU
  }
`;
 
const module = device.createShaderModule({ label: 'triangle shader', code: shaderCode });
```
 
**How to read it:**
 
- `vertex_index` counts calls: 0, 1, 2. We use it to pick a corner and a color.
- The vertex shader returns a **position** plus a **color**. Anything it outputs with `@location(n)` is passed to the fragment shader.
- The GPU **blends** those values across the triangle. Each pixel gets a mix of the three corner colors, which is where the smooth gradient comes from. These values are called **inter-stage variables**.
- `var<uniform>` is a small piece of read-only data from JavaScript, the same for every call. We'll use it for the rotation angle.
- `vec2f`, `vec3f` and `vec4f` hold 2, 3 and 4 floats. Colors go from `0.0` to `1.0`, not 0 to 255.
- The last two numbers of the position (`0.0, 1.0`) are for depth and perspective. In 2D, always use these values.
### Step 4: Create the pipeline
 
```js
const pipeline = device.createRenderPipeline({
  label: 'triangle pipeline',
  layout: 'auto',                         // let WebGPU figure out the bindings from the shader
  vertex:   { module, entryPoint: 'vs' },
  fragment: { module, entryPoint: 'fs', targets: [{ format }] },
  primitive: { topology: 'triangle-list' }, // every 3 vertices = 1 triangle
});
```
 
**Key points:**
 
- A pipeline is created **once** and reused every frame. Creating one is slow, so never do it inside the render loop.
- `targets[0].format` must match the canvas format, and it pairs with `@location(0)` in the fragment shader.
### Step 5: Send data with a uniform buffer
 
```js
// 16 bytes: room for our one float (plus padding; small uniform buffers are usually rounded up to 16)
const uniformBuffer = device.createBuffer({
  label: 'uniforms',
  size: 16,
  usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
});
const uniformData = new Float32Array(4); // [angle, 0, 0, 0]
 
const bindGroup = device.createBindGroup({
  label: 'triangle bind group',
  layout: pipeline.getBindGroupLayout(0),               // matches @group(0)
  entries: [{ binding: 0, resource: { buffer: uniformBuffer } }], // matches @binding(0)
});
```
 
**Key points:**
 
- **Usage flags** say what a buffer is for. `UNIFORM` means a shader can read it as a uniform. `COPY_DST` means we're allowed to copy data into it.
- The **bind group** is the bridge: `@group(0) @binding(0)` in WGSL ↔ `getBindGroupLayout(0)` plus `binding: 0` in JS.
### Step 6: Draw every frame
 
```js
function frame(timeMs) {
  resizeCanvas();
 
  // 1. Update data on the GPU
  uniformData[0] = timeMs / 1000;                 // angle = seconds -> about one turn every 6 s
  device.queue.writeBuffer(uniformBuffer, 0, uniformData);
 
  // 2. Record commands
  const encoder = device.createCommandEncoder({ label: 'frame' });
  const pass = encoder.beginRenderPass({
    colorAttachments: [{
      view: context.getCurrentTexture().createView(), // this frame's canvas image
      clearValue: [0.07, 0.07, 0.1, 1],               // dark background
      loadOp: 'clear',
      storeOp: 'store',
    }],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(3); // run the vertex shader 3 times -> 1 triangle
  pass.end();
 
  // 3. Hand the list to the GPU, which actually draws now
  device.queue.submit([encoder.finish()]);
 
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```
 
▶️ **Run it:** start your local server, open the `localhost` address, and you'll see a **spinning gradient triangle**.
 
**Key points:**
 
- `getCurrentTexture()` must be called **every frame**, because the canvas gives you a new image each time.
- `loadOp: 'clear'` wipes the image with `clearValue` before drawing. `'load'` keeps what was already there.
- The pattern is the same every frame: **update data -> record -> submit**.
> 🧪 **Try changing:** the colors, the corner positions, or the speed (`timeMs / 500`). Make a mistake in the WGSL on purpose and see how clear the console error is.
>
> You may notice the triangle stretches on wide screens. That's because clip space is always -1 to +1 on both axes. Fixing it (aspect-ratio correction) is a good next exercise.
 
### Step 7: A GPU calculation (compute shader)
 
Now the other half of WebGPU: computing. We'll **square 1,000 numbers** on the GPU and print some of them on the page.
 
```js
const computeCode = /* wgsl */ `
  @group(0) @binding(0) var<storage, read_write> numbers: array<f32>;
 
  @compute @workgroup_size(64)
  fn main(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;
    if (i >= arrayLength(&numbers)) { return; } // the last group may go past the end
    numbers[i] = numbers[i] * numbers[i];
  }
`;
 
const computePipeline = device.createComputePipeline({
  label: 'square pipeline',
  layout: 'auto',
  compute: { module: device.createShaderModule({ code: computeCode }), entryPoint: 'main' },
});
 
// Input data: 0, 1, 2, ... 999
const input = Float32Array.from({ length: 1000 }, (_, i) => i);
 
// Buffer the shader reads and writes
const workBuffer = device.createBuffer({
  label: 'work buffer',
  size: input.byteLength,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
});
device.queue.writeBuffer(workBuffer, 0, input);
 
// Buffer that JavaScript is allowed to read
const readBuffer = device.createBuffer({
  label: 'read buffer',
  size: input.byteLength,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});
 
const computeBindGroup = device.createBindGroup({
  layout: computePipeline.getBindGroupLayout(0),
  entries: [{ binding: 0, resource: { buffer: workBuffer } }],
});
 
// Record: run the shader, then copy the result into the readable buffer
const encoder = device.createCommandEncoder({ label: 'compute' });
const pass = encoder.beginComputePass();
pass.setPipeline(computePipeline);
pass.setBindGroup(0, computeBindGroup);
pass.dispatchWorkgroups(Math.ceil(input.length / 64)); // 16 groups × 64 = 1024 ≥ 1000
pass.end();
encoder.copyBufferToBuffer(workBuffer, 0, readBuffer, 0, input.byteLength);
device.queue.submit([encoder.finish()]);
 
// Read the result back
await readBuffer.mapAsync(GPUMapMode.READ);
const result = new Float32Array(readBuffer.getMappedRange().slice(0)); // copy before unmap
readBuffer.unmap();
 
output.textContent =
  `GPU squared ${result.length} numbers.\n` +
  `First 10: ${Array.from(result.slice(0, 10)).join(', ')}\n` +
  `Last: ${result[result.length - 1]}`;
```
 
▶️ **Run it:** under the triangle you'll see:
 
```
GPU squared 1000 numbers.
First 10: 0, 1, 4, 9, 16, 25, 36, 49, 64, 81
Last: 998001
```
 
**Key points:**
 
- **Workgroups:** the GPU runs compute work in groups. `@workgroup_size(64)` means 64 calls per group. To cover `n` items, dispatch `Math.ceil(n / 64)` groups, and **always check bounds** in the shader, because the last group can go past the end.
- **`global_invocation_id`** tells each call which item it owns, like the `index` in `map`.
- **Why two buffers?** JavaScript can't read GPU memory directly; it has to **map** a buffer. A mappable (`MAP_READ`) buffer can't also be shader `STORAGE`. So the shader works in one buffer, you copy the result into a second one, then read that.
- **`mapAsync` is async:** it waits until the GPU has finished. After `unmap()` the data is gone, so copy it first (`.slice(0)`).
---
 
## Part 4: Good habits from day one
 
- 🏷️ **Label everything** (`label: 'player buffer'`). Error messages will then name the exact object.
- 🏗️ **Create once, update often.** Make pipelines, buffers and bind groups at startup. In the loop, only `writeBuffer`, record and submit.
- 📦 **Submit once per frame.** Put all of a frame's work into one encoder.
- 🧯 **Always feature-detect** and show a human-readable message when WebGPU is missing.
- 🔌 **Handle device loss** in real apps. Listen to `device.lost` and recreate your resources if the GPU resets.
- 🐢 **Grow step by step.** Get one triangle on screen before adding anything else.
## Part 5: Common beginner mistakes
 
| Symptom | Likely cause |
|---|---|
| `navigator.gpu` is `undefined` | Page opened as `file://`, or the browser doesn't support WebGPU |
| Nothing is drawn, no error | Forgot `device.queue.submit()` |
| Error when writing to a buffer | Missing `COPY_DST` in `usage` |
| Error creating a readable buffer | Combined `MAP_READ` with `STORAGE` (use a second buffer) |
| Blurry or pixelated image | Canvas `width` and `height` don't match its displayed size |
| Error after resizing | Canvas size became 0 or exceeded `maxTextureDimension2D` |
| Pipeline / format error | Pipeline `targets` format differs from the canvas format |
| Result array is empty | Read the mapped data after `unmap()` |
| Last items not computed | Dispatched too few workgroups (use `Math.ceil`) |
 
## Part 6: What to learn next
 
1. **Vertex buffers:** send positions and colors from JS instead of hardcoding them in the shader.
2. **Storage buffers in render shaders:** draw many objects from one array.
3. **Textures and samplers:** put images on shapes.
4. **Instancing:** draw thousands of copies in one draw call.
5. **Matrices and the depth buffer:** go from 2D to 3D.
6. **WGSL in depth:** types, structs, memory layout and alignment rules.
## Recap
 
- **Before you start:** async JS, modules, typed arrays, a WebGPU browser, and a **local server** (`localhost` or `https`).
- **WebGPU = render + compute.**
- **Shaders** are GPU functions written in WGSL: vertex (positions), fragment (colors) and compute (anything).
- **Workflow:** device -> shader module -> pipeline -> buffers + bind groups -> record commands -> **submit**.
- **Nothing runs until you submit.**
- Start small, label everything, keep the console open, and build one piece at a time.
 
