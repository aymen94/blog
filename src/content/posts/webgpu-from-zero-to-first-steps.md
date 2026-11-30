---
title: "WebGPU: A Triangle and a Compute Shader"
description: A hands-on WebGPU guide: set up a canvas, draw a rotating triangle, and read results from a compute shader.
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
 
WebGPU is the browser API for sending rendering and compute work to the GPU. This guide starts with a triangle: first draw it, then pass an angle from JavaScript to make it spin. After that, a compute shader squares 1,000 numbers and JavaScript reads a few results. The setup is just an HTML file and a JavaScript file served from `localhost` or HTTPS.
---
 
## Part 1: Setup
 
### JavaScript used in the examples
 
The examples use a few JavaScript features:
 
- **`async` / `await` and Promises.** The adapter and device requests are asynchronous. Reading a result from the GPU is too.
- **ES modules** (`<script type="module">`, `import` / `export`). The examples use a module script, which also allows top-level `await`.
- **Objects and arrays.** Many WebGPU calls take an options object, for example `{ label, size, usage }`.
- **Typed arrays** (`Float32Array`, `Uint32Array`) and **`ArrayBuffer`**. Use these to prepare the bytes sent to the GPU.
- **Bitwise OR (`|`)** combines usage flags: `GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST`.
- **Template strings** (backticks) hold the WGSL shader source.
- **`requestAnimationFrame`** calls the render function again for the next frame.
### A couple of useful basics
 
- **Bytes and sizes.** One `f32` takes 4 bytes; three take 12. Buffer sizes are given in bytes.
- **A little vector math.** Positions use values such as `(x, y)` and colors use `(r, g, b, a)`. The triangle rotation also uses `sin` and `cos`.
- **CPU vs GPU.** A CPU is suited to a small number of different tasks. A GPU can do the same operation across many values at once. That's useful for graphics and for calculations like the one later in this guide.
### Browser and local setup
 
**1. A browser with WebGPU**
 
- **Chrome / Edge:** 113 or newer on Windows, macOS and ChromeOS. Version 121 or newer on Android (Android 12+, with Qualcomm or ARM GPUs).
- **Firefox:** 141 or newer on Windows; 145 or newer on Apple Silicon Macs running macOS Tahoe 26.
- **Safari:** 26 on macOS, iOS, iPadOS and visionOS.
- **Linux:** support has been rolling out more slowly. Check the current status for your browser before you start.
**2. Serve the page locally**
 
WebGPU needs a **secure context**. Serve the page over `https://` or from `localhost`; opening `index.html` directly (`file://`) leaves `navigator.gpu` as `undefined`.
 
From the project folder, start a server with one of these commands:
 
```bash
npx serve .                # Node.js
npx http-server .          # Node.js, alternative
python3 -m http.server     # Python
```
 
The **Live Server** extension in VS Code works too. Open the `http://localhost:...` address it shows.
 
**3. Check that your GPU is really available**
 
In Chrome or Edge, open `chrome://gpu` (or `edge://gpu`). Find **"WebGPU: Hardware accelerated"**. If the page reports software rendering, check your GPU drivers.
 
**4. Editor and debugging**
 
- A **WGSL syntax highlighting** extension for your editor.
- Keep the **DevTools console** open. WebGPU validation errors are reported there.
### Project structure
 
The example uses two files and does not need a build step.
 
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
 
Add the JavaScript snippets below to **main.js** as you work through the example.
 
---
 
## Part 2: How the pieces fit together
 
The code is easier to follow if you know what WebGPU is doing with each call.
 
### 1. WebGPU does two things
 
- **Render:** draw triangles, lines or points into an image (a *texture*). The canvas displays that image.
- **Compute:** run a function across many items and save the results in memory.
The triangle uses rendering; the second example uses compute.
 
### 2. Shaders are functions that run on the GPU
 
WebGPU shaders are written in **WGSL** (WebGPU Shading Language). This guide uses three kinds:
 
| Shader | Runs once per... | Returns |
|---|---|---|
| `@vertex` | corner (vertex) | where the corner goes on screen |
| `@fragment` | pixel covered by a shape | the pixel's color |
| `@compute` | item of work you ask for | nothing; it writes into buffers |
 
Each shader call handles one vertex, pixel, or work item. WebGPU runs many of those calls as part of the same operation.
 
### 3. The objects you'll meet
 
| Object | Role |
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
 
WebGPU records commands first; submitting them is what sends the work to the GPU:
 
- Calls like `setPipeline()` and `draw()` **record commands**; they do not immediately draw anything.
- `device.queue.submit([...])` sends the recorded command buffer to the GPU.
 
### 5. Clip space: the GPU's coordinate system
 
GPU positions are not pixel coordinates. In clip space, the visible area goes from **-1 to +1**:
 
```
        (0, +1)
           ▲
(-1, 0) <--|--> (+1, 0)
           ▼
        (0, -1)
```
 
`(0, 0)` is the center. The canvas size does not change these coordinates.
 
### 6. Data must live on the GPU
 
JavaScript variables are not visible to a shader. To pass a value across, the example:
 
1. **Create a buffer** on the GPU, saying what it will be used for (its `usage` flags).
2. **Copy your data** into it with `device.queue.writeBuffer()`.
3. **Connect it** to the shader with a **bind group**.
### 7. Most objects can't be changed after creation
 
Buffer contents can change; the size and usage flags cannot. For a different size, create another buffer and destroy the old one.
 
---
 
## Part 3: Build the examples
 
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
 
The adapter represents the GPU the browser can use. The device is what you'll use to create WebGPU resources. These checks catch a missing WebGPU API or adapter and show a message before stopping.
 
### Step 2: Configure the canvas
 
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
 
**Canvas details:**
 
- `getPreferredCanvasFormat()` returns the format to use for this canvas.
- A canvas starts at **300×150 pixels**. CSS can stretch it, but the result may look blurry. The resize function sets the drawing size to match its displayed size.
- Keep both dimensions **above 0** and **within the GPU's limit**, or WebGPU will report an error.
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
 
The vertex shader picks a corner, rotates it, and passes its position and color to the fragment shader. The GPU fills in the colors between the three corners.
 
In this example, `vertex_index` is 0, 1 or 2, so it selects one of the three corners and its color. The output marked with `@location(0)` becomes input to the fragment shader. The GPU interpolates those values across the triangle; these are called **inter-stage variables**.

The uniform `u` carries the rotation angle from JavaScript. `vec2f`, `vec3f` and `vec4f` hold 2, 3 and 4 floats. Colors use values from `0.0` to `1.0`. The last two position values (`0.0, 1.0`) set depth and perspective; for this 2D example, leave them as they are.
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
 
**Pipeline details:**
 
- Create the pipeline **once**, then reuse it for each frame. Keep it outside the render loop.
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
 
**Buffer and binding details:**
 
- **Usage flags** say how a buffer can be used. `UNIFORM` lets a shader read it as a uniform, and `COPY_DST` lets us copy data into it.
- The **bind group** connects the shader's `@group(0) @binding(0)` to the matching layout and binding in JavaScript.
### Step 6: Render a frame
 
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
 
`getCurrentTexture()` returns the canvas image for the current frame, so call it each time you draw. With `loadOp: 'clear'`, WebGPU fills that image with `clearValue`; `'load'` keeps its previous contents.
 
The frame loop has three jobs: **update data -> record -> submit**.
> 🧪 **Try changing:** the colors, corner positions, or rotation speed (`timeMs / 500`). You can also make a small mistake in the WGSL and check the console message.
>
> The triangle may look stretched on a wide screen. Clip space uses the same range on both axes, so the shape does not adjust to the canvas size. Correcting for the aspect ratio is a good next exercise.
 
### Step 7: Square numbers with a compute shader
 
The triangle used WebGPU's render pipeline. This example uses a compute shader to **square 1,000 numbers** and prints a few results on the page.
 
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
 
**How the calculation is split up:**
 
- **Workgroups:** the GPU runs compute work in groups. `@workgroup_size(64)` means each group runs 64 calls. For `n` items, dispatch `Math.ceil(n / 64)` groups. The last group may include extra calls, so **always check the bounds** in the shader.
- **`global_invocation_id`** gives each call its item's index, much like the index in `map`.
- **Why two buffers?** JavaScript cannot read GPU memory directly. It has to **map** a buffer, but a `MAP_READ` buffer cannot also be used as shader `STORAGE`. So we copy the result from the work buffer into a second buffer before reading it.
- **`mapAsync` is async:** it waits for the GPU to finish. Copy the data with `.slice(0)` before calling `unmap()`, or you will lose access to it.
---
 
## Part 4: Habits worth keeping
 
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
 
## Part 6: After this example
 
1. **Vertex buffers:** send positions and colors from JavaScript instead of writing them directly in the shader.
2. **Storage buffers in render shaders:** use one array to draw many objects.
3. **Textures and samplers:** add images to shapes.
4. **Instancing:** draw many copies with one draw call.
5. **Matrices and the depth buffer:** use them to move from 2D to 3D.
6. **WGSL in depth:** learn more about types, structs, memory layout and alignment.
## The short version
 
Run the examples in a supported browser from a **local server** (`localhost` or `https`). The triangle uses vertex and fragment shaders; the number example uses a compute shader. In both cases, the basic flow is device -> shader module -> pipeline -> buffers + bind groups -> record commands -> **submit**. Keep the console open while you experiment.
 
