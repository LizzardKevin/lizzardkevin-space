/**
 * r184's WebGL async texture read allocates a pixel-pack buffer on every call.
 * Reuse one buffer and poll its fence from the existing render loop.
 */
export class ParticlePixelReadback {
  private readonly buffer: WebGLBuffer;
  private readonly pixels: Uint8Array;
  private readonly gl: WebGL2RenderingContext;
  private request: {
    fence: WebGLSync;
    resolve: (pixels: Uint8Array) => void;
    reject: (error: Error) => void;
  } | null = null;

  constructor(gl: WebGL2RenderingContext, width: number) {
    this.gl = gl;
    this.pixels = new Uint8Array(width * 4);
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error('Unable to allocate particle readback buffer');
    this.buffer = buffer;
    this.withBuffer(() => gl.bufferData(gl.PIXEL_PACK_BUFFER, this.pixels.byteLength, gl.STREAM_READ));
  }

  read() {
    const gl = this.gl;
    const source: WebGLFramebuffer | null = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    if (!source) throw new Error('Particle readback target is unavailable');
    const previous: WebGLFramebuffer | null = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
    try {
      this.withBuffer(() => gl.readPixels(0, 0, this.pixels.length / 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0));
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
    }
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) throw new Error('Unable to fence particle depth readback');
    gl.flush();
    return new Promise<Uint8Array>((resolve, reject) => { this.request = { fence, resolve, reject }; });
  }

  poll() {
    const request = this.request;
    if (!request) return;
    const gl = this.gl;
    const result = gl.clientWaitSync(request.fence, 0, 0);
    if (result === gl.TIMEOUT_EXPIRED) return;
    this.request = null;
    gl.deleteSync(request.fence);
    if (result === gl.WAIT_FAILED) {
      request.reject(new Error('Particle depth readback interrupted'));
      return;
    }
    this.withBuffer(() => gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.pixels));
    request.resolve(this.pixels);
  }

  private withBuffer(action: () => void) {
    const gl = this.gl;
    const previous: WebGLBuffer | null = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    try {
      action();
    } finally {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, previous);
    }
  }

  dispose() {
    if (this.request) {
      this.gl.deleteSync(this.request.fence);
      this.request.reject(new Error('Particle readback disposed'));
      this.request = null;
    }
    this.gl.deleteBuffer(this.buffer);
  }
}
