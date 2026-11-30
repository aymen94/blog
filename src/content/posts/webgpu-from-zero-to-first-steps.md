---
title: "WebGPU from Zero to First Steps"
description: "A hands-on intro to WebGPU: draw a spinning triangle or cube, run a compute shader, and practice with small exercises. No build step, no libraries."
pubDate: 2026-11-30
tags:
  - WebGPU
  - WGSL
  - GPU
  - JavaScript
  - Web Development
draft: false
---

## Hands-on tutorial

Learn WebGPU step by step, with real code you can run and break:

1. 🔺 a spinning **triangle**, or a 🧊 **3D cube**
2. 🧮 a **compute shader** that squares 1,000 numbers
3. 🧪 **exercises** after each part, with solutions

Two files, a browser and a local server. No framework, no bundler.

---

## Setup

**JavaScript you'll use:** `async`/`await`, ES modules, typed arrays (`Float32Array`), and template strings for shader code. One `f32` is 4 bytes, and WebGPU sizes are always in bytes.

**Browser:** Chrome / Edge 113+, Firefox 141+ (Windows), Safari 26. On Linux, check your browser's current status.

**Local server:** WebGPU only works on `https://` or `localhost`. Opening the file directly (`file://`) gives you `navigator.gpu === undefined`.

```bash
npx serve .            # or: python3 -m http.server
```

**Check your GPU:** open `chrome://gpu` and look for *"WebGPU: Hardware accelerated"*.

**Keep DevTools open.** WebGPU errors show up in the console.

Create two files:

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

Then add each snippet below to **main.js**, in order.

---

## How it works (5 minutes of theory)

Read this once before the code, and come back to it when a step feels confusing. Every step below uses these ideas.

### 1. WebGPU does two things

- **Render:** draw triangles, lines or points into an image (a *texture*). The canvas shows that image.
- **Compute:** run a function over many items and write the results to memory.

Part 1 renders (triangle or cube). Part 2 computes.

### 2. Shaders are functions that run on the GPU

Shaders are written in **WGSL**. If you know Rust, it will look familiar: `fn`, `let`, `var`, and types like `f32` and `u32`.

| Shader | Runs once per... | Returns |
|---|---|---|
| `@vertex` | corner (vertex) | where the corner goes on screen |
| `@fragment` | pixel covered by a shape | the pixel's color |
| `@compute` | item of work you ask for | nothing; it writes into buffers |

The GPU runs thousands of these calls in parallel. Think of `Array.map`, but on the GPU.

### 3. The objects you'll meet

| Object | Role |
|---|---|
| **Adapter** | The physical graphics card |
| **Device** | Your connection to it; you create everything else from it |
| **Canvas context** | Connects a `<canvas>` to the device |
| **Shader module** | Your compiled WGSL code |
| **Pipeline** | Shaders plus settings, ready to run (like a compiled program) |
| **Buffer** | A block of GPU memory holding numbers |
| **Texture** | A GPU image |
| **Bind group** | Tells the shader which buffers and textures to use |
| **Command encoder** | Writes a to-do list for the GPU |
| **Queue** | Where you hand that list to the GPU |

### 4. Record first, run later

- Calls like `setPipeline()` and `draw()` **only record commands**. Nothing is drawn yet.
- `device.queue.submit([...])` sends the list to the GPU. That's when the work happens.

If something should be drawn but isn't, check this first.

### 5. Clip space: the GPU's coordinates

Positions aren't pixels. The visible area goes from **-1 to +1** on both axes, whatever the canvas size:

```
        (0, +1)
           ▲
(-1, 0) <--|--> (+1, 0)
           ▼
        (0, -1)
```

### 6. Data has to live on the GPU

A shader can't see your JavaScript variables. To send a value:

1. **Create a buffer** and declare what it's for (its `usage` flags).
2. **Copy your data** into it with `device.queue.writeBuffer()`.
3. **Connect it** to the shader with a **bind group**.

### 7. Most objects are fixed after creation

You can change a buffer's *contents*, but not its size or usage. Need a different size? Create a new buffer and destroy the old one.

### The whole flow

**device -> shader -> pipeline -> buffers + bind group -> record commands -> submit**

Keep this in mind. Every example below follows it.

---

## Part 1: Draw something

### Step 1: Get the GPU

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

The **adapter** is your graphics card. The **device** is your connection to it. You create everything else from the device.

### Step 2: Set up the canvas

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

A canvas is 300×150 pixels by default, so CSS stretches it and it looks blurry. `resizeCanvas()` fixes that.

### Step 3: Write the shader

The vertex shader places each corner, and the fragment shader colors each pixel (theory, point 2).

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

- **`@vertex`** runs once per corner and returns its position. **`@fragment`** runs once per pixel and returns its color.
- Positions are in **clip space** (theory, point 5), so `0.6` means 60% of the way to the edge.
- The GPU blends the color between the corners. That's where the gradient comes from.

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

A pipeline is your shaders plus settings, ready to run. Create it **once**, never inside the render loop.

### Step 5: Send the angle to the GPU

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

This is theory point 6 in practice: **buffer -> write data -> bind group**. `UNIFORM` lets the shader read the buffer, and `COPY_DST` lets us write into it.

### Step 6: Render every frame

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

▶️ **Run it.** You should see a spinning, colorful triangle. 🎉

Every frame does **update -> record -> submit**. Every WebGPU render loop has this shape, even in big engines. They just record more commands.

### Step 6b (optional): Make it a cube 🧊

Prefer 3D? Change three things.

**1. Replace the vertex shader** from Step 3 (the fragment shader stays the same):

```wgsl
@vertex
fn vs(@builtin(vertex_index) i: u32) -> VertexOut {
  let corners = array(
    vec3f(-1, -1, -1), vec3f(1, -1, -1), vec3f(1, 1, -1), vec3f(-1, 1, -1),
    vec3f(-1, -1,  1), vec3f(1, -1,  1), vec3f(1, 1,  1), vec3f(-1, 1,  1),
  );
  // 6 faces × 2 triangles × 3 corners = 36 vertices
  let indices = array<u32, 36>(
    0, 1, 2, 0, 2, 3,   4, 5, 6, 4, 6, 7,   0, 3, 7, 0, 7, 4,
    1, 5, 6, 1, 6, 2,   0, 4, 5, 0, 5, 1,   3, 2, 6, 3, 6, 7,
  );
  let p = corners[indices[i]];

  // Spin around Y, then tilt around X
  let a = u.angle;
  var q = vec3f(p.x * cos(a) + p.z * sin(a), p.y, -p.x * sin(a) + p.z * cos(a));
  let b = a * 0.7;
  q = vec3f(q.x, q.y * cos(b) - q.z * sin(b), q.y * sin(b) + q.z * cos(b));

  // Push it 4 units away; dividing by distance (w) gives perspective
  let d = q.z + 4.0;

  var vsOut: VertexOut;
  vsOut.position = vec4f(q.xy * 2.0, d - 1.0, d);
  vsOut.color = vec4f(p * 0.5 + 0.5, 1.0); // corner position -> color
  return vsOut;
}
```

**2. Add a depth test** to the pipeline in Step 4, so front faces hide the back ones:

```js
depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
```

**3. In Step 6**, add a depth texture that follows the canvas size, and draw 36 vertices:

```js
let depthTexture;

function frame(timeMs) {
  resizeCanvas();
  if (depthTexture?.width !== canvas.width || depthTexture?.height !== canvas.height) {
    depthTexture?.destroy();
    depthTexture = device.createTexture({
      size: [canvas.width, canvas.height],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
  }
  // ...same as before, then add to beginRenderPass({ ... }):
  //   depthStencilAttachment: {
  //     view: depthTexture.createView(),
  //     depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store',
  //   },
  // ...and replace pass.draw(3) with:
  pass.draw(36);
  // ...pass.end(), submit and requestAnimationFrame as before
}
```

Same flow as before, just more math in the shader and one extra texture.

### 🧪 Practice: render

Try each one yourself before opening the solution.

**1. Spin it twice as fast.**

<details>
<summary>Solution</summary>

```js
uniformData[0] = timeMs / 500;
```

</details>

**2. Break the shader on purpose.** Remove a `;` in the WGSL and read the console. Get used to these messages; they're usually clear.

**3. Draw a square instead of a triangle.** Hint: a square is two triangles, so 6 corners.

<details>
<summary>Solution</summary>

In the shader, use 6 corners and 6 colors:

```wgsl
let corners = array(
  vec2f(-0.5, -0.5), vec2f(0.5, -0.5), vec2f(0.5, 0.5),  // first triangle
  vec2f(-0.5, -0.5), vec2f(0.5, 0.5), vec2f(-0.5, 0.5),  // second triangle
);
let colors = array(
  vec3f(1, 0.2, 0.3), vec3f(0.2, 0.9, 0.4), vec3f(0.2, 0.5, 1),
  vec3f(1, 0.2, 0.3), vec3f(0.2, 0.5, 1), vec3f(1, 0.8, 0.2),
);
```

And in `frame()`:

```js
pass.draw(6);
```

</details>

**4. Fix the stretch.** On a wide screen the shape looks stretched, because clip space is -1..+1 on both axes. Send the aspect ratio to the shader and correct `x`.

<details>
<summary>Solution</summary>

The uniform buffer already has room for 4 floats. Add a field:

```wgsl
struct Uniforms {
  angle: f32,
  aspect: f32,
};
```

```wgsl
vsOut.position = vec4f(rotated.x / u.aspect, rotated.y, 0.0, 1.0);
```

And in `frame()`, after `resizeCanvas()`:

```js
uniformData[1] = canvas.width / canvas.height;
```

</details>

**5. Make the colors pulse.** Hint: the fragment shader can read `u` too.

<details>
<summary>Solution</summary>

```wgsl
@fragment
fn fs(fsIn: VertexOut) -> @location(0) vec4f {
  let pulse = 0.6 + 0.4 * sin(u.angle * 3.0);
  return vec4f(fsIn.color.rgb * pulse, 1.0);
}
```

</details>

---

## Part 2: Compute with the GPU

### Step 7: Square 1,000 numbers

The GPU isn't only for drawing. A **compute shader** runs the same function over many values at once, like `Array.map` but in parallel. This is the same machinery behind the matrix math in the local LLMs I like to experiment with.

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

▶️ **Run it.** Below the canvas you'll see:

```
GPU squared 1000 numbers.
First 10: 0, 1, 4, 9, 16, 25, 36, 49, 64, 81
Last: 998001
```

- **Workgroups:** `@workgroup_size(64)` runs 64 calls per group. For `n` items, dispatch `Math.ceil(n / 64)` groups, and **check bounds** in the shader because the last group may go past the end.
- **Two buffers:** JavaScript can only read a `MAP_READ` buffer, and that can't also be `STORAGE`. So copy the result over, then read it.
- **`.slice(0)` before `unmap()`**, or your data disappears.

### 🧪 Practice: compute

**1. Cube the numbers instead of squaring them.**

<details>
<summary>Solution</summary>

```wgsl
numbers[i] = numbers[i] * numbers[i] * numbers[i];
```

</details>

**2. Use a workgroup size of 256.** What else has to change?

<details>
<summary>Solution</summary>

Two places, and they must agree:

```wgsl
@compute @workgroup_size(256)
```

```js
pass.dispatchWorkgroups(Math.ceil(input.length / 256));
```

</details>

**3. Square 1,000,000 numbers.** Look at the last result. Is it exact?

<details>
<summary>Solution</summary>

```js
const input = Float32Array.from({ length: 1_000_000 }, (_, i) => i);
```

It runs just as fast, but the last value isn't exactly `999998000001`. An `f32` only keeps about 7 significant digits. Precision matters on the GPU, so keep it in mind.

</details>

---

## When something breaks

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

## My habits

- 🏷️ **Label everything.** Error messages use the labels.
- 🏗️ **Create once, update often.** Pipelines and buffers at startup; in the loop, only update, record and submit.
- 🔌 **Handle `device.lost`** in real apps.
- 🐢 **One small step at a time.** When something breaks, you know what changed.

## What's next

Vertex buffers, textures, instancing, then matrices and real 3D. I'll cover some of these in future posts, including how they map onto a Rust and WebAssembly engine like wamr3d.

If you build something with this, or get stuck, find me on [GitHub](https://github.com/aymen94). Happy hacking! 🚀

## One more thing…

<details id="bonus">
<summary>🎁 Open me</summary>
<p>🎉 <strong>Congratulations!</strong> You can talk to the GPU now. 🥳</p>
<p>This is the code from this post, running live on <strong>your</strong> GPU, right here on the page. 👇 <strong>Click it</strong> to switch between the cube 🧊 and the triangle 🔺. Have fun! 😄</p>
<canvas id="bonus-canvas" style="display:block;width:100%;max-width:480px;aspect-ratio:3/2;background:#111;cursor:pointer"></canvas>
<p id="bonus-msg" class="muted"></p>
</details>

<script type="module">
const box = document.getElementById('bonus');
box.addEventListener('toggle', () => box.open && import('/blog/bonus/webgpu-bonus.js'), { once: true });
</script>

No libraries, no build step: the whole thing is one small file, [webgpu-bonus.js](/blog/bonus/webgpu-bonus.js). 😉
