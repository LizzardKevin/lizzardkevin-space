import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as THREE from 'three';
import { Matrix4, Vector3 } from 'three';
import { ParticleWake } from '../../src/particles/ParticleWake.ts';
import { ParticlePixelReadback } from '../../src/particles/ParticlePixelReadback.ts';
import { createProfileUniforms } from '../../src/particles/profile/profileParticleMaterial.ts';
import { resolveProfileTimeline } from '../../src/particles/profile/profileTimeline.ts';
import { createProfilePointer, profileParallaxMatrix } from '../../src/particles/profile/profilePointer.ts';
import { profileCardMix } from '../../src/particles/profile/profileAtmosphere.ts';
import { profileFlightHandoff } from '../../src/particles/profile/profileCardFlight.ts';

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
  assert.deepEqual(wake.uniforms.cursor.value.toArray(), [.7, 0], 'the fading trail keeps the last pointer position');
});

test('Profile enables waves in its six chapters and disables them on both bookends', () => {
  const source = readFileSync(new URL('../../src/particles/profile/ProfileParticleRenderer.ts', import.meta.url), 'utf8');
  const parsed = ts.createSourceFile('ProfileParticleRenderer.ts', source, ts.ScriptTarget.Latest, true);
  const declaration = parsed.statements.find(statement => ts.isClassDeclaration(statement) && statement.name?.text === 'ProfileParticleRenderer');
  const javascript = ts.transpileModule(declaration.getText(parsed).replace('export class', 'class'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const Renderer = vm.runInNewContext(`${javascript}; ProfileParticleRenderer;`, {
    ...THREE, ParticleWake, createProfileUniforms, resolveProfileTimeline, createProfilePointer,
    profileParallaxMatrix, profileCardMix, profileFlightHandoff,
  });
  const renderer = new Renderer();
  const timeline = (from, to = from, progress = 0) => ({ from, to, progress, cameraProgress: 0, viewOffset: 0, motionTime: 0 });
  const move = () => { renderer.moveWake(0, 0, 0); renderer.moveWake(.2, 0, 20); };
  renderer.setTimeline(timeline('hero'));
  move();
  assert.deepEqual(renderer.getWakeState().velocity, [0, 0]);
  renderer.setTimeline(timeline('hero', 'student', .5));
  move();
  assert.deepEqual(renderer.getWakeState().velocity, [0, 0]);
  for (const stage of ['student', 'career', 'photo', 'band', 'culture', 'experiments']) {
    renderer.setTimeline(timeline(stage));
    renderer.resetWake();
    move();
    assert.ok(renderer.getWakeState().velocity[0] > 0, stage);
  }
  renderer.setTimeline(timeline('experiments', 'links', .9));
  move();
  assert.deepEqual(renderer.getWakeState().velocity, [0, 0]);
  renderer.setTimeline(timeline('links'));
  move();
  assert.deepEqual(renderer.getWakeState().velocity, [0, 0]);
  renderer.dispose();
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
    wake.advance(2.3);
    assert.equal(wake.uniforms.count.value, 0);
  }
});

test('strongest strokes return in about 2.5 seconds while weaker strokes settle sooner', () => {
  const strong = new ParticleWake();
  const weak = new ParticleWake();
  strong.add(new Vector3(), 1, new Vector3(1, 0, 0), 6);
  weak.add(new Vector3(), 1, new Vector3(1, 0, 0), .5);
  strong.advance(0);
  assert.equal(strong.impulses[0].x, .9, 'the maximum initial displacement stays unchanged');
  strong.advance(1);
  assert.ok(strong.impulses[0].x > .12, 'the stroke remains visible after one second');
  strong.advance(1.4);
  weak.advance(2.4);
  assert.equal(strong.uniforms.count.value, 1, 'the strongest stroke still exists just before 2.5 seconds');
  assert.equal(weak.uniforms.count.value, 0, 'a weaker stroke settles sooner');
  strong.advance(.2);
  assert.equal(strong.uniforms.count.value, 0, 'the strongest stroke is gone shortly after 2.5 seconds');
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
