import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { ParticleWake } from '../../src/particles/ParticleWake.ts';
import { ParticlePixelReadback } from '../../src/particles/ParticlePixelReadback.ts';

test('cursor movement is sampled along its path, and an idle cursor emits no strokes', () => {
  const wake = new ParticleWake();
  wake.move(-.5, 0, 0, 1);
  assert.equal(wake.samplePath(), false);
  wake.move(.5, 0, 40, 1);
  assert.equal(wake.samplePath(), true);
  assert.equal(wake.sampleCount, 5);
  assert.ok(wake.samples[0].x < wake.samples[4].x);
  assert.ok(wake.velocity.x > 0);
  assert.equal(wake.samplePath(), false);
  wake.move(.5, 0, 50, 1);
  assert.equal(wake.samplePath(), false);
  wake.move(.7, 0, 70, 1);
  wake.leave();
  assert.equal(wake.active, false);
  assert.equal(wake.pending, true);
  assert.equal(wake.samplePath(), true, 'the final stroke survives a fast exit');
});

test('surface strokes retain direction, fade after leaving, and follow the camera transform', () => {
  for (const sign of [-1, 1]) {
    const wake = new ParticleWake();
    wake.move(0, 0, 0, 1);
    wake.add(new Vector3(2, 3, -4), .5, new Vector3(sign, 0, 0), 2);
    wake.leave();
    wake.advance(.1, new Matrix4().makeTranslation(10, 0, 0));
    assert.deepEqual(wake.centers[0].toArray(), [12, 3, -4, .5]);
    assert.equal(Math.sign(wake.impulses[0].x), sign);
    const first = Math.abs(wake.impulses[0].x);
    wake.advance(.3);
    assert.ok(Math.abs(wake.impulses[0].x) < first);
    wake.advance(1);
    assert.equal(wake.uniforms.count.value, 0);
  }
});

test('reset invalidates pending picks and prevents a jump on re-entry', () => {
  const wake = new ParticleWake();
  wake.move(-.8, 0, 0, 1);
  wake.move(-.6, 0, 20, 1);
  const generation = wake.generation;
  wake.add(new Vector3(), 1, new Vector3(1, 0, 0), 2);
  wake.reset();
  assert.ok(wake.generation > generation);
  assert.equal(wake.uniforms.count.value, 0);
  wake.move(.8, 0, 30, 1);
  assert.equal(wake.samplePath(), false);
  wake.move(.7, 0, 230, 1);
  assert.equal(wake.samplePath(), false);
});

test('WebGL readback reuses its buffer and releases an outstanding fence', async () => {
  const created = [], deleted = [], fences = [], finished = [];
  const initial = {};
  const gl = {
    PIXEL_PACK_BUFFER: 1, PIXEL_PACK_BUFFER_BINDING: 2, DRAW_FRAMEBUFFER_BINDING: 3,
    READ_FRAMEBUFFER: 4, READ_FRAMEBUFFER_BINDING: 5, TIMEOUT_EXPIRED: 6, WAIT_FAILED: 7,
    framebuffer: initial,
    getParameter(key) { return key === 2 ? this.pack : key === 3 ? 'target' : this.framebuffer; },
    createBuffer() { const buffer = {}; created.push(buffer); return buffer; },
    deleteBuffer(buffer) { deleted.push(buffer); },
    bindBuffer(_, buffer) { this.pack = buffer; },
    bindFramebuffer(_, framebuffer) { this.framebuffer = framebuffer; },
    bufferData() {},
    readPixels() { assert.equal(this.framebuffer, 'target'); assert.equal(this.pack, created[0]); },
    fenceSync() { const fence = {}; fences.push(fence); return fence; },
    clientWaitSync() { return this.wait; },
    deleteSync(fence) { finished.push(fence); },
    flush() {},
    getBufferSubData(_, __, pixels) { pixels[3] = 1; },
  };
  const readback = new ParticlePixelReadback(gl, 5);
  const first = readback.read();
  assert.equal(gl.framebuffer, initial);
  gl.wait = gl.TIMEOUT_EXPIRED;
  readback.poll();
  assert.equal(finished.length, 0);
  gl.wait = 8;
  readback.poll();
  assert.equal((await first)[3], 1);
  const pending = readback.read();
  readback.dispose();
  await assert.rejects(pending, /disposed/);
  assert.equal(created.length, 1);
  assert.deepEqual(deleted, created);
  assert.deepEqual(finished, fences);
});
