---
title: "GPU Textures and Pixels: First Steps"
description: "How the GPU turns a grid of numbers into the image on your screen. Build a texture by hand, put it on the screen with WebGPU, then change it every frame. No build step, no libraries."
pubDate: 2026-12-08
draft: false
tags: ["webgpu", "gpu", "wgsl", "javascript"]
---

# GPU Textures and Pixels: First Steps

Learn how the GPU turns a grid of numbers into the image on your screen. You will build a texture by hand, put it on the screen with WebGPU, edit its pixels in a shader, and animate it. No build step, no libraries.

---

## Hands-on tutorial

This article has two halves:

- **Theory (5 minutes):** what a texture is, what the screen is, and how the GPU goes from one to the other.
- **Practice:** about 100 lines of JavaScript and WGSL that draw a texture on a canvas.

If you have read [WebGPU from Zero to First Steps](/blog/posts/webgpu-from-zero-to-first-steps/), you already know the setup. If not, don't worry: everything you need is here.

One sentence to keep in mind for the whole article:

> **An image is a big matrix of numbers. The screen is a big matrix of numbers. The GPU's job is to fill the second one, using the first one.**

---

## Setup

You need a browser with WebGPU (recent Chrome, Edge, or Safari; Firefox on recent versions) and a local web server.

```
textures-demo/
├-- index.html
└-- main.js
```

```html
<!-- index.html -->
<!doctype html>
<html>
  <body style="margin: 0; background: #111">
    <canvas id="gpu" width="512" height="512"></canvas>
    <script type="module" src="main.js"></script>
  </body>
</html>
```

Start a server in the folder:

```bash
npx serve .
# or
python3 -m http.server 8000
```

Open the page and keep DevTools open. WebGPU errors show up in the console.

---

## How it works (5 minutes of theory)

Every step below uses these ideas. Read them once, then come back when something feels strange.

### 1. An image is a matrix of numbers

Take a tiny 4×3 image. Each cell is a **pixel**, and each pixel is 4 numbers: Red, Green, Blue, Alpha (transparency). With the most common format, each number is one byte, from 0 to 255.

```
        x=0        x=1        x=2        x=3
y=0  [255,0,0,255][0,255,0,255][0,0,255,255][255,255,255,255]
y=1  [  0,0,0,255][  0,0,0,255][  0,0,0,255][  0,  0,  0,255]
y=2  [ 40,40,40,255][ ...      ][ ...      ][ ...           ]
```

So "an image" is really `width × height × 4` bytes. The numbers grow fast:

| Image        | Pixels    | Bytes (RGBA, 1 byte each) |
| ------------ | --------- | ------------------------- |
| 8 × 8        | 64        | 256 B                     |
| 512 × 512    | 262,144   | 1 MiB                     |
| 1920 × 1080  | 2,073,600 | ~7.9 MiB                  |
| 3840 × 2160  | 8,294,400 | ~31.6 MiB                 |

### 2. In memory, the matrix is flat

Memory is one long line of bytes, not a grid. The rows are stored one after the other:

```
row 0                  row 1                  row 2
[R G B A][R G B A]...  [R G B A][R G B A]...  [R G B A]...
```

To find pixel `(x, y)` you use this formula. You will write it in JavaScript in Step 3:

```js
const index = (y * width + x) * 4; // R is at index, G at index+1, B at +2, A at +3
```

If you know C/Java or C++, this is the same trick as storing a 2D array in a flat `uint8_t[]`, `byte[]` or `std::vector<uint8_t>`.

### 3. A texture is that matrix, living on the GPU

A **texture** is an image stored in GPU memory (VRAM), in a layout the GPU can read very fast. Its cells are called **texels** (texture pixels), to make clear they are not the pixels on your screen.

Two details matter:

- **The format** says how the bytes are read. `rgba8unorm` means "4 channels, 8 bits each, unsigned, normalized". Normalized means the shader does not see `255`, it sees `1.0`. Byte `0` becomes `0.0`, byte `128` becomes about `0.5`.
- **The texture is not the screen.** One texel can cover many screen pixels (zoom in), or many texels can fall inside one screen pixel (zoom out).

### 4. The screen is a texture too

Your monitor is a grid of physical pixels, for example 1920×1080. The GPU keeps a matrix of the same size in memory. This matrix is called the **framebuffer**.

The GPU usually has two of them:

```
   GPU draws here           display shows this
  ┌--------------┐          ┌--------------┐
  | back buffer  |  --swap->| front buffer |--> HDMI / DisplayPort --> monitor
  └--------------┘          └--------------┘
```

- The GPU draws the next frame into the **back buffer**.
- The display controller reads the **front buffer** line by line, at the refresh rate (60, 120, 144 times per second). This reading is called **scan-out**.
- When the new frame is ready, the two buffers swap. This is why you don't see half-drawn images.

On the web there is one more layer: your canvas is a texture, and the browser (with the operating system) **composites** it together with the rest of the page into the final framebuffer. In WebGPU you get this texture with `context.getCurrentTexture()`. Keep this in mind: **you render into a texture, and that texture becomes part of the screen.**

### 5. The GPU does not copy, it recomputes

This is the most important idea. The GPU does not "paste" the texture onto the screen. For every frame, it computes a brand-new color for every screen pixel. It uses a pipeline with three stages:

1. **Vertex shader: place the shapes.** Everything is made of triangles. A small program runs once per corner (vertex) and says where that corner lands on the screen.
2. **Rasterization: find the covered pixels.** Fixed hardware looks at each 2D triangle and finds which screen pixels have their center inside it. You don't write code for this.
3. **Fragment shader: choose the color.** A small program runs once per covered pixel. It reads the texture, maybe adds light or effects, and returns one color. That color goes into the framebuffer matrix.

So the texture is only an **input**. The output matrix is new every time.

### 6. UV coordinates: how a pixel finds its texel

The fragment shader needs to know *which* texel to read. It uses **UV coordinates**: a position in the texture from `0.0` to `1.0`, no matter the texture size.

```
 (0,0) --------------- (1,0)
   |  ■ □ ■ □ ■ □ ■ □  |
   |  □ ■ □ ■ □ ■ □ ■  |     u goes right ->
   |  ■ □ ■ □ ■ □ ■ □  |     v goes down  ⌄
   |  ...              |
 (0,1) --------------- (1,1)
```

`(0.5, 0.5)` is always the middle, for an 8×8 texture or a 4096×4096 one. This is why the same shader works with any image.

Reading a texture at a UV position is called **sampling**. A **sampler** decides what happens when the UV falls between texels:

| Filter      | What it does                              | Looks like          |
| ----------- | ----------------------------------------- | ------------------- |
| `"nearest"` | takes the closest texel                   | sharp, pixel-art    |
| `"linear"`  | mixes the 4 closest texels by distance    | smooth, a bit blurry|

When the image is much smaller on screen than in memory, GPUs also use **mipmaps**: smaller copies of the texture (½, ¼, ⅛ …) prepared in advance, so far-away objects don't flicker. We won't need them today, but now you know the word.

### 7. Why the GPU is so fast at this

The color of pixel `(10, 20)` does not depend on pixel `(500, 800)`. So the GPU runs the fragment shader on thousands of pixels **at the same time**, using thousands of small cores.

At 1080p and 60 FPS that is about 2 million fragment shader calls per frame, or about 124 million per second. A CPU core would do them one by one. A GPU does them in big groups, a bit like a giant `Promise.all()` over every pixel.

### The whole flow

```
 CPU (JavaScript)                         GPU
 ----------------                         -------------------------------------------
 build bytes (Uint8Array) --upload-->     texture (input matrix)
                                                 |
 draw(6) -------------------------->      vertex shader   -> where are the corners?
                                          rasterizer      -> which pixels are inside?
                                          fragment shader -> sample texture at UV
                                                 |
                                                 ˅
                                          canvas texture (output matrix)
                                                 |
                                          browser compositor -> framebuffer -> monitor
```

---

## Part 1: Put a texture on the screen

Add each snippet below to `main.js`, in order.

### Step 1: Get the GPU

```js
// main.js
if (!navigator.gpu) throw new Error("WebGPU is not supported in this browser.");

const adapter = await navigator.gpu.requestAdapter();
if (!adapter) throw new Error("No GPU adapter found.");
const device = await adapter.requestDevice();
```

The **adapter** is your physical GPU. The **device** is your private connection to it.

### Step 2: Set up the canvas

```js
const canvas = document.getElementById("gpu");
const context = canvas.getContext("webgpu");
const format = navigator.gpu.getPreferredCanvasFormat(); // often "bgra8unorm"

context.configure({ device, format });
```

The canvas is 512×512, so the output matrix (theory, point 4) has 262,144 pixels.

### Step 3: Build the texture matrix by hand

No image file. We write the bytes ourselves, so you can see that a texture really is just numbers.

```js
const SIZE = 8; // 8×8 texels
const data = new Uint8Array(SIZE * SIZE * 4); // 4 bytes per texel: R, G, B, A

function paintCheckerboard() {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4; // theory, point 2
      const light = (x + y) % 2 === 0;
      data[i + 0] = light ? 240 : 30;  // R
      data[i + 1] = light ? 240 : 30;  // G
      data[i + 2] = light ? 240 : 110; // B
      data[i + 3] = 255;               // A (fully opaque)
    }
  }
}

paintCheckerboard();
```

### Step 4: Upload it to the GPU

```js
const texture = device.createTexture({
  size: [SIZE, SIZE],
  format: "rgba8unorm", // theory, point 3
  usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
});

function uploadTexture() {
  device.queue.writeTexture(
    { texture },              // where
    data,                     // what
    { bytesPerRow: SIZE * 4 },// how the flat bytes form rows
    [SIZE, SIZE],             // how much
  );
}

uploadTexture();

const sampler = device.createSampler({
  magFilter: "nearest", // theory, point 6
  minFilter: "nearest",
});
```

`usage` is a promise you make to the GPU: "I will sample this texture (`TEXTURE_BINDING`) and copy data into it (`COPY_DST`)". Most objects are fixed after creation, so you choose this now.

### Step 5: Write the shader

We want to cover the whole canvas. Two triangles make a rectangle, so 6 vertices. We don't even need a vertex buffer: the shader builds the corners from `vertex_index`.

```js
const shaderCode = /* wgsl */ `
struct VSOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VSOut {
  // two triangles that cover the whole screen (clip space: -1..1, y up)
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f( 1.0, -1.0), vec2f(-1.0,  1.0),
    vec2f(-1.0,  1.0), vec2f( 1.0, -1.0), vec2f( 1.0,  1.0),
  );
  let p = corners[i];

  var out: VSOut;
  out.pos = vec4f(p, 0.0, 1.0);
  // clip space (-1..1, y up) -> UV (0..1, v down)
  out.uv = vec2f((p.x + 1.0) * 0.5, (1.0 - p.y) * 0.5);
  return out;
}

@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

@fragment
fn fs(in: VSOut) -> @location(0) vec4f {
  // runs once per screen pixel: "which texel am I?"
  return textureSample(tex, samp, in.uv);
}
`;
```

Look at `uv`. The vertex shader only sets it on the 6 corners. The rasterizer **interpolates** it for every pixel in between, so each fragment receives its own UV for free.

### Step 6: Create the pipeline and the bind group

```js
const module = device.createShaderModule({ code: shaderCode });

const pipeline = device.createRenderPipeline({
  layout: "auto",
  vertex: { module, entryPoint: "vs" },
  fragment: { module, entryPoint: "fs", targets: [{ format }] },
  primitive: { topology: "triangle-list" },
});

const bindGroup = device.createBindGroup({
  layout: pipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: texture.createView() }, // -> var tex
    { binding: 1, resource: sampler },              // -> var samp
  ],
});
```

The **bind group** connects your JavaScript objects to the `@group(0) @binding(N)` variables in the shader.

### Step 7: Render

```js
function render() {
  const encoder = device.createCommandEncoder();

  const pass = encoder.beginRenderPass({
    colorAttachments: [{
      view: context.getCurrentTexture().createView(), // the output matrix!
      clearValue: [0, 0, 0, 1],
      loadOp: "clear",
      storeOp: "store",
    }],
  });

  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(6); // 6 vertices = 2 triangles
  pass.end();

  device.queue.submit([encoder.finish()]);
}

render();
```

**Run it.** You should see an 8×8 checkerboard filling the canvas.

<figure>
  <div role="img" aria-label="An 8 by 8 checkerboard texture enlarged to fill a square" style="width: min(100%, 160px); aspect-ratio: 1; border: 1px solid #888; background: conic-gradient(#f0f0f0 25%, #1e1e6e 0 50%, #f0f0f0 0 75%, #1e1e6e 0); background-size: 40px 40px;"></div>
  <figcaption>Preview: the 8×8 texture enlarged to fill the canvas.</figcaption>
</figure>

Think about what happened. Your texture has 64 texels. Your canvas has 262,144 pixels. The fragment shader ran 262,144 times, and each run picked one of the 64 texels. Every texel now covers a 64×64 block of screen pixels.

And look at `context.getCurrentTexture()`: the "screen" you drew into is just another texture (theory, point 4).

---

## Part 2: Change the matrix

### Step 8: Edit pixels in the shader

The fragment shader can do any math before returning the color. Replace `fs` with a grayscale version:

```wgsl
@fragment
fn fs(in: VSOut) -> @location(0) vec4f {
  let c = textureSample(tex, samp, in.uv);
  // human eyes are more sensitive to green, so it weighs more
  let gray = dot(c.rgb, vec3f(0.299, 0.587, 0.114));
  return vec4f(gray, gray, gray, c.a);
}
```

<figure>
  <div role="img" aria-label="A grayscale checkerboard" style="width: min(100%, 160px); aspect-ratio: 1; border: 1px solid #888; background: conic-gradient(#f0f0f0 25%, #1e1e6e 0 50%, #f0f0f0 0 75%, #1e1e6e 0); background-size: 40px 40px; filter: grayscale(1);"></div>
  <figcaption>Preview: the same checkerboard with its colors converted to grayscale.</figcaption>
</figure>

**Run it.** The blue squares become gray.

The texture did not change. Only the output matrix did. This is theory, point 5: the texture is input, the screen is computed.

### Step 9: Change the texture every frame

Now let's move a red texel across the board. The CPU edits the bytes, uploads them, and the GPU redraws everything.

Replace the single `render();` call at the end with a loop:

```js
function frame(time) {
  paintCheckerboard();

  // move one red texel along row 3, one step every 200 ms
  const x = Math.floor(time / 200) % SIZE;
  const y = 3;
  const i = (y * SIZE + x) * 4;
  data[i + 0] = 255; // R
  data[i + 1] = 40;  // G
  data[i + 2] = 40;  // B

  uploadTexture(); // send the new matrix to the GPU
  render();        // recompute the whole screen matrix

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
```

<figure>
  <div role="img" aria-label="A checkerboard with one red texel highlighted on the fourth row" style="position: relative; width: min(100%, 160px); aspect-ratio: 1; border: 1px solid #888; background: conic-gradient(#f0f0f0 25%, #1e1e6e 0 50%, #f0f0f0 0 75%, #1e1e6e 0); background-size: 40px 40px;">
    <span aria-hidden="true" style="position: absolute; left: 0; top: 60px; width: 20px; height: 20px; background: #ff2828;"></span>
  </div>
  <figcaption>Preview: one frame of the animation, with the red texel on row 3. It moves across the row as the code runs.</figcaption>
</figure>

**Run it.** A red square walks across the board.

Same flow as before, just repeated: **edit bytes -> upload -> draw -> the browser shows it at the next refresh.** Real engines do this too, but they try to upload as little as possible, because moving data from CPU to GPU is slow compared to the GPU's own work.

---

## Practice

Try each one yourself before opening the solution.

**1. Make it blurry.** Change the sampler so the checkerboard looks smooth instead of sharp.

Hint: theory, point 6.

<details>
<summary><strong>Solution</strong></summary>

```js
const sampler = device.createSampler({
  magFilter: "linear",
  minFilter: "linear",
});
```

<figure>
  <div style="width: min(100%, 160px); aspect-ratio: 1; overflow: hidden; border: 1px solid #888;">
    <div role="img" aria-label="A softly blurred checkerboard" style="width: 100%; height: 100%; background: conic-gradient(#f0f0f0 25%, #1e1e6e 0 50%, #f0f0f0 0 75%, #1e1e6e 0); background-size: 40px 40px; filter: blur(2px);"></div>
  </div>
  <figcaption>Preview: linear filtering softens the edges between texels.</figcaption>
</figure>

With only 8 texels for 512 pixels, `linear` mixes neighbours a lot, so you get soft gradients between the squares.

</details>

**2. Flip the image upside down.** Change only one line of WGSL.

Hint: look at how `uv.y` is computed in the vertex shader.

<details>
<summary><strong>Solution</strong></summary>

```wgsl
out.uv = vec2f((p.x + 1.0) * 0.5, (p.y + 1.0) * 0.5); // v now goes up
```

<figure>
  <div role="img" aria-label="A checkerboard with the red texel on the fifth row after flipping" style="position: relative; width: min(100%, 160px); aspect-ratio: 1; border: 1px solid #888; background: conic-gradient(#f0f0f0 25%, #1e1e6e 0 50%, #f0f0f0 0 75%, #1e1e6e 0); background-size: 40px 40px;">
    <span aria-hidden="true" style="position: absolute; left: 0; top: 80px; width: 20px; height: 20px; background: #ff2828;"></span>
  </div>
  <figcaption>Preview: the red texel appears one row lower after flipping the image.</figcaption>
</figure>

The red texel from Step 9 now walks along row 4 from the top instead of row 3.

</details>

**3. Tile the texture 4 times.** Show a 4×4 grid of the 8×8 checkerboard.

Hint: UVs bigger than `1.0` are allowed. The sampler decides what to do with them.

<details>
<summary><strong>Solution</strong></summary>

```js
const sampler = device.createSampler({
  magFilter: "nearest",
  minFilter: "nearest",
  addressModeU: "repeat", // default is "clamp-to-edge"
  addressModeV: "repeat",
});
```

```wgsl
return textureSample(tex, samp, in.uv * 4.0);
```

<figure>
  <div role="img" aria-label="A tightly tiled blue-and-light checkerboard" style="width: min(100%, 160px); aspect-ratio: 1; border: 1px solid #888; background: conic-gradient(#f0f0f0 25%, #1e1e6e 0 50%, #f0f0f0 0 75%, #1e1e6e 0); background-size: 10px 10px;"></div>
  <figcaption>Preview: the 8×8 texture tiled 4 times in each direction.</figcaption>
</figure>

</details>

**4. Invert the colors.** Every bright pixel becomes dark and the reverse.

<details>
<summary><strong>Solution</strong></summary>

```wgsl
let c = textureSample(tex, samp, in.uv);
return vec4f(1.0 - c.rgb, c.a);
```

<figure>
  <div role="img" aria-label="An inverted checkerboard with dark and light colors swapped" style="width: min(100%, 160px); aspect-ratio: 1; border: 1px solid #888; background: conic-gradient(#0f0f0f 25%, #e1e191 0 50%, #0f0f0f 0 75%, #e1e191 0); background-size: 40px 40px;"></div>
  <figcaption>Preview: the checkerboard colors inverted.</figcaption>
</figure>

</details>

**5. Use a real image.** Load a PNG or JPG instead of the hand-made checkerboard.

Hint: `createImageBitmap()` and `device.queue.copyExternalImageToTexture()`. The texture needs one more usage flag.

<details>
<summary><strong>Solution</strong></summary>

```js
const blob = await (await fetch("photo.jpg")).blob();
const bitmap = await createImageBitmap(blob);

const texture = device.createTexture({
  size: [bitmap.width, bitmap.height],
  format: "rgba8unorm",
  usage:
    GPUTextureUsage.TEXTURE_BINDING |
    GPUTextureUsage.COPY_DST |
    GPUTextureUsage.RENDER_ATTACHMENT, // required by copyExternalImageToTexture
});

device.queue.copyExternalImageToTexture(
  { source: bitmap },
  { texture },
  [bitmap.width, bitmap.height],
);
```

Remove `paintCheckerboard()`, `uploadTexture()` and the Step 9 loop, and call `render()` once. If the image does not have the same aspect ratio as the canvas, it will look stretched. Fixing that is a nice extra exercise: scale `uv` in the shader.

</details>

---

## When something breaks

| Symptom                                      | Likely cause                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| `navigator.gpu` is `undefined`               | Browser without WebGPU, or page not on `localhost` / HTTPS                   |
| Black canvas, no errors                      | `draw()` not called, or `queue.submit()` missing                             |
| Error about texture usage                    | Missing `TEXTURE_BINDING`, `COPY_DST`, or `RENDER_ATTACHMENT` flag           |
| Image is upside down                         | UV `v` direction: texture rows start at the top, clip space `y` goes up      |
| Colors look wrong (red and blue swapped)     | You wrote bytes assuming one layout but read them in another (`rgba` vs `bgra`) |
| Checkerboard looks blurry                    | Sampler uses `"linear"`; use `"nearest"` for pixel-art                        |
| Only part of the texture shows / stripes     | Wrong `bytesPerRow` or wrong `size` in `writeTexture`                         |
| Animation does not update                    | Forgot `uploadTexture()` before `render()`, or no `requestAnimationFrame`     |

---

## One more thing…

Next time you look at a screen, remember what you built today. Behind every frame there are two matrices: a texture full of numbers, and a framebuffer full of numbers. In between, thousands of tiny programs run at the same time, each one asking a single question: *"which color am now?"*

Congrats! You've just expanded your vocabulary with a new words.