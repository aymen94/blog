---
title: "CUDA C++: First Steps"
description: "Move a plain C++ loop to an NVIDIA GPU, then make it run on a million threads. Learn threads, blocks and grids by doing. No GPU at home? Use Google Colab."
author: "Aymen Naghmouchi"
pubDate: 2026-12-09
draft: false
tags: ["cuda", "gpu", "cpp"]
---

# CUDA C++: First Steps

Take a normal C++ loop, move it to an NVIDIA GPU, then spread it across a million threads. You will learn threads, blocks and grids by writing them, and you will measure every step. No libraries, just one `.cu` file.

---

## Hands-on tutorial

This article has two halves:

- **Theory (5 minutes):** what CUDA is, how the GPU organizes its threads, and where the data lives.
- **Practice:** one small C++ program that adds two arrays of 1 million numbers. You will make it faster step by step.

If you have read [GPU Textures and Pixels: First Steps](/blog/posts/textures-and-pixels-from-zero-to-first-steps/), you already know the main idea: the GPU runs the **same small function on many items at the same time**. There it was one fragment shader per pixel. Here it is one CUDA thread per array element.

One sentence to keep in mind for the whole article:

> **You write the work for one element. CUDA runs it for all the elements, in parallel.**

---

## Setup

You need **one** of these:

| Option             | What you need                                                                          |
| ------------------ | -------------------------------------------------------------------------------------- |
| Local machine      | An NVIDIA GPU, a recent driver, and the free [CUDA Toolkit](https://developer.nvidia.com/cuda-downloads) (Linux, Windows, or WSL) |
| Google Colab       | A Google account. Choose **Runtime ->Change runtime type ->GPU**                       |

Check that everything works:

```bash
nvidia-smi       # shows your GPU and driver
nvcc --version   # shows the CUDA compiler
```

The project is a single file, plus a CPU version for comparison:

```
cuda-demo/
├-- add.cpp   # CPU version (Step 1)
└-- add.cu    # GPU version (all the other steps)
```

**On Colab**, put the code in a cell that starts with `%%writefile`, and compile in the next cell with `!`:

```
%%writefile add.cu
// ...your code here...
```

```
!nvcc -arch=native add.cu -o add_cuda && ./add_cuda
```

`-arch=native` tells `nvcc` to compile for the GPU you have right now. Keep it on every command in this article.

---

## How it works (5 minutes of theory)

Every step below uses these ideas. Read them once, then come back when something feels strange.

### 1. Two computers in one box

With CUDA you program two processors, and each one has its own memory:

| Name in CUDA | What it is   | Memory      | Good at                                   |
| ------------ | ------------ | ----------- | ----------------------------------------- |
| **Host**     | the CPU      | RAM         | few complex tasks, one after another      |
| **Device**   | the GPU      | VRAM        | the same simple task on millions of items |

Your `main()` always runs on the host. The host **asks** the device to do work.

### 2. A kernel is a function that runs many times

A **kernel** is a function that runs on the GPU. You mark it with `__global__`:

```cpp
__global__ void add(int n, float *x, float *y) { /* ... */ }
```

When you launch it, CUDA does not call it once. It calls it once **per thread**, and you choose how many threads. Every thread runs the same code. The only difference between them is their ID.

Here is how the main CUDA keywords compare to things you already know:

| CUDA                  | Closest idea you know                                |
| --------------------- | ---------------------------------------------------- |
| `__global__` function | a fragment shader / a WebGPU compute shader          |
| `kernel<<<...>>>()`   | `dispatchWorkgroups()` / starting many workers       |
| `cudaDeviceSynchronize()` | `await` / `thread.join()`                        |

### 3. Threads, blocks, grid

Threads are organized in two levels:

```
 grid  (one kernel launch)
 ┌--------------------------------------------------------------┐
 |  block 0              block 1              block 2      ...  |
 | ┌------------------┐ ┌------------------┐ ┌----------------┐ |
 | | t0 t1 t2 ... t255| | t0 t1 t2 ... t255| | t0 t1 ... t255 | |
 | └------------------┘ └------------------┘ └----------------┘ |
 └--------------------------------------------------------------┘
```

- A **thread** does the work for (usually) one element.
- A **block** is a group of threads. All threads in a block run on the same part of the GPU, called a **Streaming Multiprocessor (SM)**. A GPU has many SMs.
- The **grid** is all the blocks of one launch.

You choose the sizes when you launch:

```cpp
add<<<numBlocks, threadsPerBlock>>>(n, x, y);
```

### 4. Every thread computes its own index

Inside a kernel, CUDA gives you four built-in variables:

| Variable      | Meaning                                         |
| ------------- | ----------------------------------------------- |
| `threadIdx.x` | my position inside my block (0 … blockDim.x−1)  |
| `blockIdx.x`  | my block's position inside the grid             |
| `blockDim.x`  | how many threads in each block                  |
| `gridDim.x`   | how many blocks in the grid                     |

With these, every thread finds its **global** index:

```cpp
int i = blockIdx.x * blockDim.x + threadIdx.x;
```

This is the same trick as `y * width + x` for pixels: the block is the "row", the thread is the "column". Thread 3 of block 2, with 256 threads per block, gets `i = 2 * 256 + 3 = 515`.

### 5. Warps: threads move in groups of 32

The GPU does not run threads one by one. It runs them in groups of **32**, called **warps**. The 32 threads of a warp run the same instruction at the same time on different data.

Two practical rules come from this:

- Choose a block size that is a **multiple of 32**. 128, 256 or 512 are common. We will use 256.
- Avoid `if`s where threads of the same warp take different paths. Both paths run, one after the other. (You don't need to worry about this today.)

### 6. Data has to be reachable from the GPU

A normal `new float[N]` lives in host RAM. The GPU cannot just read it. You have two choices:

| Way                                     | How                                                        | When                      |
| --------------------------------------- | ---------------------------------------------------------- | ------------------------- |
| **Unified Memory**                      | `cudaMallocManaged()`: one pointer, works on CPU and GPU   | learning, prototypes      |
| **Explicit device memory**              | `cudaMalloc()` + `cudaMemcpy()` to move data by hand       | full control, production  |

With Unified Memory, the data is moved for you, page by page, the first time each side touches it. That is easy, but the first access is slow. Keep this in mind: you will see it in Step 7.

We use Unified Memory first. You will try explicit memory in the practice section.

### 7. Launches are asynchronous

`add<<<...>>>()` does not wait. It puts the work in a queue and returns at once. The CPU continues with the next line while the GPU works.

So before the CPU reads the results, it must wait:

```cpp
cudaDeviceSynchronize(); // block the CPU until the GPU has finished
```

Forget this line and the CPU reads the arrays before the GPU writes them.

### The whole flow

```
 HOST (CPU)                                   DEVICE (GPU)
 ----------                                   ---------------------------------
 cudaMallocManaged(x, y)  -- one pointer, visible on both sides --
 fill x and y
 add<<<blocks, threads>>>() ---- queue ---->  blocks spread over the SMs
 (CPU continues, does not wait)               warps of 32 threads run the kernel
                                              each thread: i = block*dim + thread
 cudaDeviceSynchronize()  <---- done ------   y[i] = x[i] + y[i]
 check results on the CPU
 cudaFree(x, y)
```

---

## Part 1: Run it on the GPU

### Step 1: The CPU baseline

Start with plain C++. We add two arrays of 2²⁰ (1,048,576) floats.

```cpp
// add.cpp
#include <cmath>
#include <iostream>

void add(int n, float *x, float *y) {
    for (int i = 0; i < n; i++) {
        y[i] = x[i] + y[i];
    }
}

int main() {
    int N = 1 << 20; // 1M elements

    float *x = new float[N];
    float *y = new float[N];

    for (int i = 0; i < N; i++) {
        x[i] = 1.0f;
        y[i] = 2.0f;
    }

    add(N, x, y);

    // every value should be 3.0f
    float maxError = 0.0f;
    for (int i = 0; i < N; i++) {
        maxError = std::fmax(maxError, std::fabs(y[i] - 3.0f));
    }
    std::cout << "Max error: " << maxError << std::endl;

    delete[] x;
    delete[] y;
    return 0;
}
```

>️ **Run it.**

```bash
g++ add.cpp -o add_cpu && ./add_cpu
```

You should see `Max error: 0`. This is the answer the GPU version must also give.

<figure>
  <pre aria-label="Example CPU program output" style="margin: 0; padding: 1rem; overflow-x: auto; border-radius: 6px; background: #161b22; color: #e6edf3;"><code>Max error: 0</code></pre>
  <figcaption>Example terminal output. The maximum difference from the expected value (3.0) is zero.</figcaption>
</figure>

### Step 2: Turn the function into a kernel

Copy `add.cpp` to `add.cu`. The `.cu` extension tells `nvcc` the file contains GPU code.

Add `__global__` in front of the function. Nothing else changes yet:

```cpp
// add.cu
__global__ void add(int n, float *x, float *y) {
    for (int i = 0; i < n; i++) {
        y[i] = x[i] + y[i];
    }
}
```

`__global__` means: "this runs on the device, and the host can launch it" (theory, point 2).

### Step 3: Allocate memory the GPU can reach

Replace `new` and `delete[]` with Unified Memory (theory, point 6):

```cpp
    float *x, *y;
    cudaMallocManaged(&x, N * sizeof(float));
    cudaMallocManaged(&y, N * sizeof(float));

    // ...same fill loop as before...

    // at the end, instead of delete[]
    cudaFree(x);
    cudaFree(y);
```

### Step 4: Launch and wait

Replace the call `add(N, x, y);` with a launch, and wait for the GPU (theory, point 7):

```cpp
    add<<<1, 1>>>(N, x, y); // 1 block, 1 thread
    cudaDeviceSynchronize();
```

>️ **Run it.**

```bash
nvcc -arch=native add.cu -o add_cuda && ./add_cuda
```

`Max error: 0`.  Your code just ran on the GPU.

<figure>
  <pre aria-label="Example single-thread CUDA program output" style="margin: 0; padding: 1rem; overflow-x: auto; border-radius: 6px; background: #161b22; color: #e6edf3;"><code>Max error: 0</code></pre>
  <figcaption>Example output from the GPU version. The result matches the CPU version.</figcaption>
</figure>

But be honest: `<<<1, 1>>>` is **one** GPU thread running the whole loop. A single GPU thread is much slower than a CPU core. We need numbers to see that.

### Step 5: Measure the kernel

Guessing is not measuring. CUDA **events** are timestamps recorded by the GPU itself. Put them around the launch:

```cpp
    cudaEvent_t start, stop;
    cudaEventCreate(&start);
    cudaEventCreate(&stop);

    cudaEventRecord(start);
    add<<<1, 1>>>(N, x, y);
    cudaEventRecord(stop);

    cudaEventSynchronize(stop); // wait until "stop" happened (replaces cudaDeviceSynchronize here)

    float ms = 0.0f;
    cudaEventElapsedTime(&ms, start, stop);
    std::cout << "Kernel time: " << ms << " ms" << std::endl;
```

>️ **Run it.** Write down the time. On most GPUs it is tens or hundreds of milliseconds. This is our "before" number.

<figure>
  <pre aria-label="Illustrative CUDA kernel timing output" style="margin: 0; padding: 1rem; overflow-x: auto; border-radius: 6px; background: #161b22; color: #e6edf3;"><code>Kernel time: (your measured time) ms</code></pre>
  <figcaption>The timing depends on your GPU. This is a placeholder, not a measurement from your machine.</figcaption>
</figure>

If you have Nsight Systems installed (it comes with the CUDA Toolkit on most platforms), you can also profile the whole program:

```bash
nsys profile --stats=true ./add_cuda
```

Look for the **CUDA GPU Kernel Summary** in the output.

---

## Part 2: Go parallel

### Step 6: One block of 256 threads

Now give the kernel more threads. Each thread starts at its own position and jumps forward by the block size:

```cpp
__global__ void add(int n, float *x, float *y) {
    int index  = threadIdx.x; // who am I in the block? (theory, point 4)
    int stride = blockDim.x;  // how many of us are there?
    for (int i = index; i < n; i += stride) {
        y[i] = x[i] + y[i];
    }
}
```

```cpp
    add<<<1, 256>>>(N, x, y); // 1 block, 256 threads
```

Thread 0 does elements 0, 256, 512, … Thread 1 does 1, 257, 513, … Together, they cover the whole array, and no element is done twice.

>️ **Run it.** The time should drop a lot. In NVIDIA's own version of this tutorial, going from 1 to 256 threads took the kernel from about 75 ms to about 4 ms. Your numbers will be different, but the shape is the same.

<figure>
  <div role="img" aria-label="Illustration of 256 CUDA threads sharing the array work, compared with one thread" style="display: flex; flex-wrap: wrap; gap: .3rem; max-width: 330px; padding: .8rem; border: 1px solid #57606a; border-radius: 6px;">
    <span style="padding: .25rem .4rem; border-radius: 3px; background: #1f6feb; color: white;">thread 0: 0, 256, 512…</span>
    <span style="padding: .25rem .4rem; border-radius: 3px; background: #238636; color: white;">thread 1: 1, 257, 513…</span>
    <span style="padding: .25rem .4rem; border-radius: 3px; background: #8957e5; color: white;">…</span>
    <span style="padding: .25rem .4rem; border-radius: 3px; background: #9e6a03; color: white;">thread 255: 255, 511…</span>
  </div>
  <figcaption>Each thread handles its own sequence of array indices; together the 256 threads cover the array.</figcaption>
</figure>

Still, one block runs on **one** SM. The other SMs of your GPU do nothing.

### Step 7: Many blocks: the grid-stride loop

Use the whole GPU. Each thread computes its **global** index, and the stride becomes the total number of threads in the grid:

```cpp
__global__ void add(int n, float *x, float *y) {
    int index  = blockIdx.x * blockDim.x + threadIdx.x; // global index
    int stride = blockDim.x * gridDim.x;                // threads in the whole grid
    for (int i = index; i < n; i += stride) {
        y[i] = x[i] + y[i];
    }
}
```

Launch enough blocks to cover all `N` elements. This is a **ceiling division**: round up, so the last partial block is not lost.

```cpp
    int blockSize = 256;
    int numBlocks = (N + blockSize - 1) / blockSize; // 4096 blocks for 1M elements

    add<<<numBlocks, blockSize>>>(N, x, y);
```

`4096 × 256 = 1,048,576` threads, one per element. 

This pattern is called a **grid-stride loop**, and you will see it in a lot of real CUDA code. Why the loop, if we have one thread per element anyway?

- **Any size works.** If `N` grows, or you launch fewer blocks, every element is still done, and no thread reads past the end.
- **Easy debugging.** Launch with `<<<1, 1>>>` and the same kernel runs one element after another, without changing a line.

>️ **Run it.** The kernel time drops again.

<figure>
  <div role="img" aria-label="A grid of CUDA blocks, each containing 256 threads, covering one million array elements" style="display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 3px; max-width: 330px; padding: .8rem; border: 1px solid #57606a; border-radius: 6px;">
    <span style="height: 16px; background: #1f6feb;"></span><span style="height: 16px; background: #238636;"></span><span style="height: 16px; background: #8957e5;"></span><span style="height: 16px; background: #9e6a03;"></span><span style="height: 16px; background: #1f6feb;"></span><span style="height: 16px; background: #238636;"></span><span style="height: 16px; background: #8957e5;"></span><span style="height: 16px; background: #9e6a03;"></span>
    <span style="height: 16px; background: #238636;"></span><span style="height: 16px; background: #8957e5;"></span><span style="height: 16px; background: #9e6a03;"></span><span style="height: 16px; background: #1f6feb;"></span><span style="height: 16px; background: #238636;"></span><span style="height: 16px; background: #8957e5;"></span><span style="height: 16px; background: #9e6a03;"></span><span style="height: 16px; background: #1f6feb;"></span>
    <span style="height: 16px; background: #8957e5;"></span><span style="height: 16px; background: #9e6a03;"></span><span style="height: 16px; background: #1f6feb;"></span><span style="height: 16px; background: #238636;"></span><span style="height: 16px; background: #8957e5;"></span><span style="height: 16px; background: #9e6a03;"></span><span style="height: 16px; background: #1f6feb;"></span><span style="height: 16px; background: #238636;"></span>
    <span style="height: 16px; background: #9e6a03;"></span><span style="height: 16px; background: #1f6feb;"></span><span style="height: 16px; background: #238636;"></span><span style="height: 16px; background: #8957e5;"></span><span style="height: 16px; background: #9e6a03;"></span><span style="height: 16px; background: #1f6feb;"></span><span style="height: 16px; background: #238636;"></span><span style="height: 16px; background: #8957e5;"></span>
  </div>
  <figcaption>Each tile represents a block of 256 threads. The real grid has 4096 blocks; this is a small schematic.</figcaption>
</figure>

Now look closely. A big part of what you measure may not be the addition at all. With Unified Memory, the data is still in CPU memory when the kernel starts. The GPU stops at every page it needs and waits for it to move (theory, point 6). Let's remove that cost.

### Step 8: Create the data on the GPU

If the GPU fills the arrays itself, the pages are already in GPU memory when `add` runs. Add a second kernel:

```cpp
__global__ void init(int n, float *x, float *y) {
    int index  = blockIdx.x * blockDim.x + threadIdx.x;
    int stride = blockDim.x * gridDim.x;
    for (int i = index; i < n; i += stride) {
        x[i] = 1.0f;
        y[i] = 2.0f;
    }
}
```

Remove the CPU fill loop and launch `init` before you start the timer:

```cpp
    init<<<numBlocks, blockSize>>>(N, x, y);
    cudaDeviceSynchronize();
```

>️ **Run it.** Now the timer measures only the addition, and the time drops into the tens of microseconds on most recent GPUs. Same work, same code for `add`, very different number. Lesson: **where the data is matters as much as how many threads you have.**

<figure>
  <pre aria-label="Illustrative final CUDA program output" style="margin: 0; padding: 1rem; overflow-x: auto; border-radius: 6px; background: #161b22; color: #e6edf3;"><code>Kernel time: (varies by GPU) ms
Max error: 0</code></pre>
  <figcaption>The final program should report zero error. Kernel time varies by GPU and is shown here as a placeholder.</figcaption>
</figure>

The final file, all together:

```cpp
// add.cu
#include <cmath>
#include <iostream>

__global__ void init(int n, float *x, float *y) {
    int index  = blockIdx.x * blockDim.x + threadIdx.x;
    int stride = blockDim.x * gridDim.x;
    for (int i = index; i < n; i += stride) {
        x[i] = 1.0f;
        y[i] = 2.0f;
    }
}

__global__ void add(int n, float *x, float *y) {
    int index  = blockIdx.x * blockDim.x + threadIdx.x;
    int stride = blockDim.x * gridDim.x;
    for (int i = index; i < n; i += stride) {
        y[i] = x[i] + y[i];
    }
}

int main() {
    int N = 1 << 20;

    float *x, *y;
    cudaMallocManaged(&x, N * sizeof(float));
    cudaMallocManaged(&y, N * sizeof(float));

    int blockSize = 256;
    int numBlocks = (N + blockSize - 1) / blockSize;

    init<<<numBlocks, blockSize>>>(N, x, y);
    cudaDeviceSynchronize();

    cudaEvent_t start, stop;
    cudaEventCreate(&start);
    cudaEventCreate(&stop);

    cudaEventRecord(start);
    add<<<numBlocks, blockSize>>>(N, x, y);
    cudaEventRecord(stop);
    cudaEventSynchronize(stop);

    float ms = 0.0f;
    cudaEventElapsedTime(&ms, start, stop);
    std::cout << "Kernel time: " << ms << " ms" << std::endl;

    float maxError = 0.0f;
    for (int i = 0; i < N; i++) {
        maxError = std::fmax(maxError, std::fabs(y[i] - 3.0f));
    }
    std::cout << "Max error: " << maxError << std::endl;

    cudaEventDestroy(start);
    cudaEventDestroy(stop);
    cudaFree(x);
    cudaFree(y);
    return 0;
}
```

---

## Practice

Try each one yourself before opening the solution.

**1. Check for errors.** Right now, if a launch fails, nothing tells you. You only see a wrong `Max error`. Write a `CUDA_CHECK` macro and use it on every CUDA call, and check the kernel launch too.

Hint: CUDA API functions return a `cudaError_t`. A launch returns nothing, but `cudaGetLastError()` tells you if it failed.

<details>
<summary><strong>Solution</strong></summary>

```cpp
#include <cstdio>
#include <cstdlib>

#define CUDA_CHECK(call)                                                   \
    do {                                                                   \
        cudaError_t err = (call);                                          \
        if (err != cudaSuccess) {                                          \
            std::fprintf(stderr, "CUDA error: %s at %s:%d\n",              \
                         cudaGetErrorString(err), __FILE__, __LINE__);     \
            std::exit(1);                                                  \
        }                                                                  \
    } while (0)

// usage
CUDA_CHECK(cudaMallocManaged(&x, N * sizeof(float)));

add<<<numBlocks, blockSize>>>(N, x, y);
CUDA_CHECK(cudaGetLastError());       // bad launch configuration?
CUDA_CHECK(cudaDeviceSynchronize());  // error while the kernel was running?
```

Test it: launch with `<<<numBlocks, 2048>>>`. Most GPUs allow at most 1024 threads per block, so you now get a clear error message instead of a silent wrong result.

</details>

**2. Say hello from the GPU.** Write a kernel that prints its block and thread index, and launch it with `<<<2, 4>>>`. Run it a few times. What do you notice about the order?

Hint: `printf` works inside kernels.

<details>
<summary><strong>Solution</strong></summary>

```cpp
#include <cstdio>

__global__ void hello() {
    printf("block %d, thread %d\n", blockIdx.x, threadIdx.x);
}

int main() {
    hello<<<2, 4>>>();
    cudaDeviceSynchronize(); // without this, the program may exit before the output
    return 0;
}
```

You get 8 lines. The order between blocks is not guaranteed. Never write code that depends on which block runs first.

<figure>
  <pre aria-label="One possible ordering of output from eight CUDA threads" style="margin: 0; padding: 1rem; overflow-x: auto; border-radius: 6px; background: #161b22; color: #e6edf3;"><code>block 0, thread 0
block 0, thread 1
block 0, thread 2
block 0, thread 3
block 1, thread 0
block 1, thread 1
block 1, thread 2
block 1, thread 3</code></pre>
  <figcaption>One possible output order only. CUDA does not guarantee this ordering.</figcaption>
</figure>

</details>

**3. SAXPY.** Write a kernel for `y[i] = a * x[i] + y[i]`, with `a` as a parameter. This is one of the most famous GPU "hello world" examples.

<details>
<summary><strong>Solution</strong></summary>

```cpp
__global__ void saxpy(int n, float a, float *x, float *y) {
    int index  = blockIdx.x * blockDim.x + threadIdx.x;
    int stride = blockDim.x * gridDim.x;
    for (int i = index; i < n; i += stride) {
        y[i] = a * x[i] + y[i];
    }
}

saxpy<<<numBlocks, blockSize>>>(N, 2.0f, x, y); // with x = 1, y = 2 ->expect 4.0f
```

<figure>
  <pre aria-label="Example SAXPY calculation" style="margin: 0; padding: 1rem; overflow-x: auto; border-radius: 6px; background: #161b22; color: #e6edf3;"><code>y[i] = 2.0 × 1.0 + 2.0
y[i] = 4.0</code></pre>
  <figcaption>For the example inputs x = 1, y = 2, and a = 2, SAXPY produces 4.</figcaption>
</figure>

</details>

**4. Explicit device memory.** Replace `cudaMallocManaged` with `cudaMalloc` + `cudaMemcpy`. Keep normal `new` arrays on the host, copy them to the GPU, run `add`, and copy `y` back.

Hint: theory, point 6. You need two pointers for each array: one on the host, one on the device.

<details>
<summary><strong>Solution</strong></summary>

```cpp
float *hx = new float[N], *hy = new float[N]; // host
for (int i = 0; i < N; i++) { hx[i] = 1.0f; hy[i] = 2.0f; }

float *dx, *dy;                               // device
cudaMalloc(&dx, N * sizeof(float));
cudaMalloc(&dy, N * sizeof(float));

cudaMemcpy(dx, hx, N * sizeof(float), cudaMemcpyHostToDevice);
cudaMemcpy(dy, hy, N * sizeof(float), cudaMemcpyHostToDevice);

add<<<numBlocks, blockSize>>>(N, dx, dy);

cudaMemcpy(hy, dy, N * sizeof(float), cudaMemcpyDeviceToHost); // also waits for the kernel

// check hy on the CPU, then:
cudaFree(dx); cudaFree(dy);
delete[] hx; delete[] hy;
```

`cudaMemcpy` from device to host waits for the kernel to finish, so you don't need `cudaDeviceSynchronize()` here. Time the copies with events too: for a simple addition, moving the data often costs more than the math.

</details>

**5. Add two matrices.** Add two 1024×1024 matrices stored as flat arrays. Use 2D blocks of 16×16 threads.

Hint: `dim3` lets you give 2 dimensions to blocks and grids. Use `threadIdx.y` and `blockIdx.y`, and `index = row * width + col`.

<details>
<summary><strong>Solution</strong></summary>

```cpp
__global__ void addMatrix(int width, int height, float *a, float *b) {
    int col = blockIdx.x * blockDim.x + threadIdx.x;
    int row = blockIdx.y * blockDim.y + threadIdx.y;
    if (col < width && row < height) {
        int i = row * width + col;
        b[i] = a[i] + b[i];
    }
}

int W = 1024, H = 1024;
dim3 block(16, 16);                                // 256 threads
dim3 grid((W + block.x - 1) / block.x,
          (H + block.y - 1) / block.y);            // 64 × 64 blocks
addMatrix<<<grid, block>>>(W, H, a, b);
```

The `if` protects you when the size is not a multiple of 16. It is the 2D version of the ceiling division from Step 7.

</details>

---

## When something breaks

| Symptom                                           | Likely cause                                                                                   |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `nvcc: command not found`                         | CUDA Toolkit not installed, or its `bin` folder not in your `PATH`                             |
| `Max error: 1` (values still 2.0)                 | The kernel did not run. Add `CUDA_CHECK` (practice 1) and compile with `-arch=native`          |
| `invalid configuration argument`                  | More than 1024 threads per block, or 0 blocks                                                  |
| `no kernel image is available for execution`      | Compiled for a different GPU architecture. Use `-arch=native`                                  |
| Wrong results, sometimes                          | Missing `cudaDeviceSynchronize()` before reading results on the CPU                            |
| Some elements are not updated                     | Integer division without rounding up: use `(N + blockSize - 1) / blockSize`                    |
| GPU version slower than CPU                       | Still `<<<1, 1>>>`, or you are timing memory migration, not the kernel (see Step 8)           |
| `printf` in kernel prints nothing                 | Program ended before the GPU finished: add `cudaDeviceSynchronize()`                           |
| Colab: `no CUDA-capable device`                   | Runtime is CPU only. Change it to GPU and run the cells again                                  |

---

## One more thing…

Look at what you wrote today. The `add` kernel has three lines of real work, and none of them knows how big the GPU is. You described the job for **one** element. CUDA turned it into a million threads, packed them into warps and blocks, and spread them over every SM of your GPU.

That is the whole CUDA idea. Everything else (shared memory, streams, tensor cores) is about doing this faster.

You can talk to the GPU in C++ now. 

**Go further:**

- [An Even Easier Introduction to CUDA](https://developer.nvidia.com/blog/even-easier-introduction-cuda/), by Mark Harris (NVIDIA Technical Blog): the classic version of this exercise
- [CUDA Programming Guide](https://docs.nvidia.com/cuda/cuda-programming-guide/): the official reference
- [CUDA C++ Best Practices Guide](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/): what to learn next about performance

[← Back to articles](/blog/)
