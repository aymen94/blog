// Live bonus for "WebGPU from Zero to First Steps".
// Loaded only when the reader opens the 🎁 box, and paused when it's closed or off screen.
const box = document.getElementById('bonus');
const canvas = document.getElementById('bonus-canvas');

const adapter = await navigator.gpu?.requestAdapter();
if (!adapter) {
  document.getElementById('bonus-msg').textContent = 'No WebGPU in this browser yet. Try Chrome, Edge, Firefox or Safari 26.';
} else {
  start(await adapter.requestDevice());
}

function start(device) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
  canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
  const context = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format });

  const module = device.createShaderModule({ code: /* wgsl */ `
    struct Uniforms { angle: f32, aspect: f32, cube: f32 };
    @group(0) @binding(0) var<uniform> u: Uniforms;
    struct VertexOut { @builtin(position) position: vec4f, @location(0) color: vec4f };

    @vertex
    fn vs(@builtin(vertex_index) i: u32) -> VertexOut {
      var out: VertexOut;
      let a = u.angle;
      if (u.cube < 0.5) {
        let corners = array(vec2f(0, 0.6), vec2f(-0.6, -0.5), vec2f(0.6, -0.5));
        let colors = array(vec3f(1, 0.2, 0.3), vec3f(0.2, 0.9, 0.4), vec3f(0.2, 0.5, 1));
        let p = corners[i];
        let r = vec2f(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a));
        out.position = vec4f(r.x / u.aspect, r.y, 0.5, 1);
        out.color = vec4f(colors[i], 1);
        return out;
      }
      let corners = array(
        vec3f(-1, -1, -1), vec3f(1, -1, -1), vec3f(1, 1, -1), vec3f(-1, 1, -1),
        vec3f(-1, -1,  1), vec3f(1, -1,  1), vec3f(1, 1,  1), vec3f(-1, 1,  1),
      );
      let indices = array<u32, 36>(
        0, 1, 2, 0, 2, 3,   4, 5, 6, 4, 6, 7,   0, 3, 7, 0, 7, 4,
        1, 5, 6, 1, 6, 2,   0, 4, 5, 0, 5, 1,   3, 2, 6, 3, 6, 7,
      );
      let p = corners[indices[i]];
      var q = vec3f(p.x * cos(a) + p.z * sin(a), p.y, -p.x * sin(a) + p.z * cos(a));
      let b = a * 0.7;
      q = vec3f(q.x, q.y * cos(b) - q.z * sin(b), q.y * sin(b) + q.z * cos(b));
      let d = q.z + 4.0;
      out.position = vec4f(q.x * 2.0 / u.aspect, q.y * 2.0, d - 1.0, d);
      out.color = vec4f(p * 0.5 + 0.5, 1);
      return out;
    }

    @fragment
    fn fs(fsIn: VertexOut) -> @location(0) vec4f { return fsIn.color; }
  ` });

  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  });
  const uniformBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const uniformData = new Float32Array([0, canvas.width / canvas.height, 1, 0]);
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
  });
  const depthTexture = device.createTexture({
    size: [canvas.width, canvas.height],
    format: 'depth24plus',
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  });

  let cube = true;
  canvas.addEventListener('click', () => { cube = !cube; });

  function frame(timeMs) {
    uniformData[0] = timeMs / 1000;
    uniformData[2] = cube ? 1 : 0;
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: [0.07, 0.07, 0.1, 1],
        loadOp: 'clear',
        storeOp: 'store',
      }],
      depthStencilAttachment: {
        view: depthTexture.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(cube ? 36 : 3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    rafId = requestAnimationFrame(frame);
  }

  // Only render while the box is open and the canvas is on screen
  let rafId = 0;
  let visible = true;
  const update = () => {
    const shouldRun = box.open && visible;
    if (shouldRun && !rafId) rafId = requestAnimationFrame(frame);
    if (!shouldRun && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
  box.addEventListener('toggle', update);
  update();
}
