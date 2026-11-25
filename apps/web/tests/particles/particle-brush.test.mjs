import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { ParticleBrush } from '../../src/particles/ParticleBrush.ts';
import { ParticlePixelReadback } from '../../src/particles/ParticlePixelReadback.ts';

const center = new Vector3(2, 3, -4);
const right = new Vector3(.6, 0, 0);
const still = new Vector3();

test('sweeping an empty ray path leaves every brush slot inactive', () => {
  const brush = new ParticleBrush();
  brush.move(-.7, 0, 0, 1.5);
  brush.samplePath();
  brush.move(.7, 0, 35, 1.5);
  brush.samplePath();
  assert.equal(brush.sampleCount, 5);
  assert.ok(Math.abs(brush.samples[4].x - .7) < 1e-6);
  for (let i = 0; i < brush.sampleCount; i++) brush.resolveContact(null, 1, right, 9, i === 4);
  brush.advance(.05);
  assert.equal(brush.uniforms.count.value, 0);
});

test('a stationary hit builds exposure, survives a missed sample, and releases on leave', () => {
  const brush = new ParticleBrush();
  brush.move(0, 0, 0, 1);
  brush.resolveContact(center, 1, still, 0, true);
  brush.advance(.25);
  const exposure = brush.getState().exposure;
  assert.ok(exposure > .6);
  brush.resolveContact(null, 1, still, 0, true);
  brush.advance(.02);
  assert.ok(brush.getState().exposure >= exposure);
  brush.leave();
  brush.advance(.1);
  assert.ok(brush.getState().exposure < exposure);
  assert.equal(brush.uniforms.count.value, 1);
  brush.advance(.5);
  assert.equal(brush.uniforms.count.value, 0);
});

test('hits along each sweep retain its direction after the pointer exits', () => {
  for (const sign of [-1, 1]) {
    const brush = new ParticleBrush();
    brush.move(0, 0, 0, 1);
    brush.resolveContact(center, 1, right.clone().multiplyScalar(sign), 8, false);
    brush.leave();
    brush.advance(.08);
    assert.equal(brush.uniforms.count.value, 1);
    assert.equal(Math.sign(brush.uniforms.impulses[0].x), sign);
    brush.advance(.5);
    assert.equal(brush.uniforms.count.value, 0);
  }
});

test('a moving camera rebases saved contacts and resetting invalidates pending depth reads', () => {
  const brush = new ParticleBrush();
  brush.move(.1, .2, 0, 1);
  brush.resolveContact(center, .4, still, 0, true);
  brush.advance(.03, new Matrix4().makeTranslation(10, 0, 0));
  assert.deepEqual(brush.uniforms.centers[0].toArray(), [12, 3, -4, .4]);
  const pendingGeneration = brush.generation;
  brush.reset(true);
  assert.equal(brush.uniforms.count.value, 0);
  assert.ok(brush.generation > pendingGeneration);
  assert.equal(brush.active, true);
});

test('WebGL depth reads reuse one pixel buffer and release an outstanding fence on disposal', async () => {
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
