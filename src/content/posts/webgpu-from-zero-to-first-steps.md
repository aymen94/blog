---
title: "Getting Started with WebGPU"
description: A simple introduction to WebGPU, with the basics and three small programs you can run in your browser.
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
 
WebGPU lets a web page use the graphics card. You can use it to draw images or run calculations on the GPU. It is a newer way to work with graphics on the web.
 
If you're new to WebGPU, this guide will help you get started. We'll look at the main ideas and try them in the browser. By the end, you'll have three small examples to run:
 
1. A **colorful triangle** on the screen.
2. The same triangle **spinning**, driven by data you send from JavaScript.
3. A **GPU calculation**, with the result printed on the page.
---
 
## Part 1: Before you start
 
### JavaScript basics that will help
 
You don't need to know everything, but these JavaScript features come up often:
 
- **`async` / `await` and Promises.** Requesting a GPU and reading results both take time, so these operations are asynchronous.
- **ES modules** (`<script type="module">`, `import` / `export`). They let you organize JavaScript into files and use `await` at the top level.
- **Objects and arrays.** WebGPU functions often take an options object, such as `{ label, size, usage }`.
- **Typed arrays** (`Float32Array`, `Uint32Array`) and **`ArrayBuffer`**. These let you prepare the bytes that WebGPU uses.
- **Bitwise OR (`|`)** to combine flags, for example `GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST`.
- **Template strings** (backticks), which are handy for writing shader code.
- **`requestAnimationFrame`** to run an animation.
### Other basics that help
 
- **Bytes and sizes.** A `float` (`f32`) uses 4 bytes, so 3 floats use 12 bytes. GPU buffer sizes are measured in bytes.
- **A little vector math.** A position can be written as `(x, y)`, and a color as `(r, g, b, a)`. That's enough to start. We'll use `sin` and `cos` to rotate the triangle.
- **CPU vs GPU.** A CPU handles a few tasks one after another. A GPU can handle many similar tasks at the same time. WebGPU lets you send that kind of work to the GPU.
### Minimum setup to run WebGPU
 
**1. A browser with WebGPU**
 
- **Chrome / Edge:** 113 or newer on Windows, macOS and ChromeOS. Version 121 or newer on Android (Android 12+, with Qualcomm or ARM GPUs).
- **Firefox:** 141 or newer on Windows; 145 or newer on Apple Silicon Macs running macOS Tahoe 26.
- **Safari:** 26 on macOS, iOS, iPadOS and visionOS.
- **Linux:** support has been rolling out more slowly. Check the current status for your browser before you start.
**2. Serve your files from a local server, don't double-click them**
 
WebGPU needs a **secure context**: a page served over `https://` or from `localhost`. If you open `index.html` directly from disk (`file://`), `navigator.gpu` will be `undefined`.
 
Pick any of these from your project folder:
 
```bash
npx serve .                # Node.js
npx http-server .          # Node.js, alternative
python3 -m http.server     # Python
```
 
You can also use the **Live Server** extension in VS Code, then open the `http://localhost:...` address it shows.
 
**3. Check that your GPU is really available**
 
In Chrome or Edge, open `chrome://gpu` (or `edge://gpu`) and look for **"WebGPU: Hardware accelerated"**. If it says software only, check whether your GPU drivers need an update.
 
**4. Optional but nice**
 
- A **WGSL syntax highlighting** extension for your editor.
- Keep the **DevTools console** open while you work. WebGPU errors appear there and can help you find problems.
### Project structure
 
You only need two files to get started. No build tools are required.
 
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
 
Put the JavaScript examples below into **main.js**, in the order shown.
 
---
 
## Part 2: Key concepts
 
These are the main ideas used in the examples below.
 
### 1. WebGPU does two things
 
- **Render:** draw triangles, lines or points into an image (a *texture*). The canvas is an image.
- **Compute:** run a function many times at once and save the results in memory.
Many graphics and computing tasks use one or both of these.
 
### 2. Shaders are functions that run on the GPU
 
You write them in **WGSL** (WebGPU Shading Language). There are three kinds:
 
| Shader | Runs once per... | Returns |
|---|---|---|
| `@vertex` | corner (vertex) | where the corner goes on screen |
| `@fragment` | pixel covered by a shape | the pixel's color |
| `@compute` | item of work you ask for | nothing; it writes into buffers |
 
A shader is a little like the function you pass to `array.map()`. The difference is that the GPU can run it on many items at the same time.
 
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
 
This is an important idea to understand:
 
- Calls like `setPipeline()` and `draw()` **do nothing right away**. They only **write steps onto a list**.
- The GPU does the work when you call `device.queue.submit([...])`.
Think of it like writing a shopping list and handing it over when you're ready for the shopping to begin.
 
### 5. Clip space: the GPU's coordinate system
 
GPU positions are not measured in pixels. The visible area goes from **-1 to +1**:
 
```
        (0, +1)
           ▲
(-1, 0) <--|--> (+1, 0)
           ▼
        (0, -1)
```
 
`(0, 0)` is the center of the canvas, no matter its size.
 
### 6. Data must live on the GPU
 
Shaders cannot read JavaScript variables directly. To share data with a shader:
 
1. **Create a buffer** on the GPU, saying what it will be used for (its `usage` flags).
2. **Copy your data** into it with `device.queue.writeBuffer()`.
3. **Connect it** to the shader with a **bind group**.
### 7. Most objects can't be changed after creation
 
You can update the *contents* of a buffer, but its size and usage stay the same. If you need a different size, create a new buffer and remove the old one.
 
---
 
## Part 3: Practice, step by step
 
### Step 1: Request a GPU device
 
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
 
**What's happening:** first, you ask the browser for an adapter. Then you request a device, which you use to create WebGPU resources. The checks show a message if either step fails.
 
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
 
**A few things to know:**
 
- `getPreferredCanvasFormat()` picks a suitable canvas color format. Use it for this example.
- A canvas is **300×150 pixels** unless you set its size. CSS only stretches it, which makes it blurry. That's why we set `width` and `height` from the displayed size.
- The size must **not be 0** or **larger than the GPU's limit**. Either can cause an error.
### Step 3: Write a shader for a colorful triangle
 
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
 
**What the shader does:**
 
- `vertex_index` is 0, 1 or 2 here. We use it to choose a corner and its color.
- The vertex shader returns a **position** and a **color**. Values marked with `@location(n)` are passed to the fragment shader.
- The GPU **blends** the corner colors across the triangle. That is what creates the smooth gradient. These values are called **inter-stage variables**.
- `var<uniform>` holds read-only data from JavaScript. Every shader call sees the same value, which we use for the rotation angle.
- `vec2f`, `vec3f` and `vec4f` hold 2, 3 and 4 floats. Colors use values from `0.0` to `1.0`.
- The last two position values (`0.0, 1.0`) set depth and perspective. For this 2D example, leave them as shown.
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
 
**A few things to know:**
 
- Create the pipeline **once** and reuse it each frame. Do not create it inside the render loop.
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
 
**A few things to know:**
 
- **Usage flags** say how a buffer can be used. `UNIFORM` lets a shader read it as a uniform, and `COPY_DST` lets us copy data into it.
- The **bind group** connects the shader's `@group(0) @binding(0)` to the matching layout and binding in JavaScript.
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
 
▶️ **Run it:** start your local server and open its `localhost` address. You should see the triangle spin and its colors blend together.
 
**A few things to know:**
 
- Call `getCurrentTexture()` **every frame** to get the canvas image for that frame.
- `loadOp: 'clear'` fills the image with `clearValue` before drawing. `'load'` keeps the existing image.
- Each frame follows the same steps: **update data -> record -> submit**.
> 🧪 **Try changing:** the colors, corner positions, or rotation speed (`timeMs / 500`). You can also make a small mistake in the WGSL and check the console message.
>
> The triangle may look stretched on a wide screen. Clip space uses the same range on both axes, so the shape does not adjust to the canvas size. Correcting for the aspect ratio is a good next exercise.
 
### Step 7: A GPU calculation (compute shader)
 
Now let's use WebGPU for a calculation. The compute shader will **square 1,000 numbers** on the GPU, and we'll print some of the results on the page.
 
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
 
▶️ **Run it:** the results will appear below the triangle:
 
```
GPU squared 1000 numbers.
First 10: 0, 1, 4, 9, 16, 25, 36, 49, 64, 81
Last: 998001
```
 
**A few things to know:**
 
- **Workgroups:** the GPU runs compute work in groups. `@workgroup_size(64)` means each group runs 64 calls. For `n` items, dispatch `Math.ceil(n / 64)` groups. The last group may include extra calls, so **always check the bounds** in the shader.
- **`global_invocation_id`** gives each call its item's index, much like the index in `map`.
- **Why two buffers?** JavaScript cannot read GPU memory directly. It has to **map** a buffer, but a `MAP_READ` buffer cannot also be used as shader `STORAGE`. So we copy the result from the work buffer into a second buffer before reading it.
- **`mapAsync` is async:** it waits for the GPU to finish. Copy the data with `.slice(0)` before calling `unmap()`, or you will lose access to it.
---
 
## Part 4: Good habits
 
- 🏷️ **Add labels** (`label: 'player buffer'`) to your resources. Labels make error messages easier to understand.
- 🏗️ **Create once, update often.** Create pipelines, buffers and bind groups at startup. In the loop, update data, record commands and submit them.
- 📦 **Submit once per frame.** Put that frame's work into one encoder.
- 🧯 **Check for WebGPU support** and show a clear message if it is missing.
- 🔌 **Handle device loss** in real apps. Listen to `device.lost` and recreate resources if the GPU resets.
- 🐢 **Take it step by step.** Start by drawing one triangle.
## Part 5: Common problems
 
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
 
## Part 6: Where to go next
 
1. **Vertex buffers:** send positions and colors from JavaScript instead of writing them directly in the shader.
2. **Storage buffers in render shaders:** use one array to draw many objects.
3. **Textures and samplers:** add images to shapes.
4. **Instancing:** draw many copies with one draw call.
5. **Matrices and the depth buffer:** use them to move from 2D to 3D.
6. **WGSL in depth:** learn more about types, structs, memory layout and alignment.
## Recap
 
- **Before you start:** know some async JavaScript, modules and typed arrays. Use a WebGPU browser and a **local server** (`localhost` or `https`).
- **WebGPU = render + compute.**
- **Shaders** are functions written in WGSL: vertex shaders handle positions, fragment shaders set colors, and compute shaders do calculations.
- **Workflow:** get a device -> create a shader and pipeline -> set up buffers and bind groups -> record commands -> **submit**.
- The GPU starts work only after you submit the commands.
- Start small, add labels, keep the console open, and build one step at a time.
 
