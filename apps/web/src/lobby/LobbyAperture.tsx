import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, type RefObject } from "react";
import {
  CanvasTexture, DepthTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, PlaneGeometry,
  ShaderMaterial, SRGBColorSpace, Vector2, WebGLRenderTarget,
} from "three";
import { sampleLobbyDefocus, type LobbyShatterClock } from "./startLobbyIntroShatter";
import type { LobbyTypeHover } from "./startLobbyTypeHover";
import type { StartLobbyBarrageHandle } from "./StartLobbyBarrage";

// Sample the premultiplied title only. The transparent gaps must let the sharp text field show through.
function createAperture(hover: LobbyTypeHover) {
  const target = new WebGLRenderTarget(1, 1, {
    colorSpace: SRGBColorSpace,
    depthTexture: new DepthTexture(1, 1),
    samples: 4,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  const uniforms = {
    image: { value: target.texture },
    backdrop: { value: null as CanvasTexture | null },
    finish: hover.finish,
    depth: { value: target.depthTexture },
    radius: { value: new Vector2() },
    clip: { value: new Vector2() },
    field: { value: hover.field },
    lens: { value: hover.lens },
    aspect: hover.aspect,
  };
  const material = new ShaderMaterial({
    uniforms,
    blending: NoBlending,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D image, depth, backdrop;
      uniform float finish;
      uniform vec2 radius, clip;
      uniform vec4 field, lens;
      uniform float aspect;
      varying vec2 coord;

      // The outer contour bends the text field. Obtain its normal from the existing
      // alpha mip chain, including counters and detached dots, at any viewing angle.
      vec4 glassBody(vec2 at, vec4 body) {
        vec2 px = 1. / vec2(textureSize(image, 0));
        vec2 dx = vec2(px.x,0.) * 4., dy = vec2(0.,px.y) * 4.;
        vec2 n = vec2(
          textureLod(image,at + dx,3.).a - textureLod(image,at - dx,3.).a,
          textureLod(image,at + dy,3.).a - textureLod(image,at - dy,3.).a
        );
        float bevel = smoothstep(.04,.82, length(n));
        float broad = 1. - textureLod(image,at,4.).a;
        float fine = 1. - textureLod(image,at,1.7).a;
        vec2 ray = n * px * (7.5 + 13.*broad) + (at-.5)*.017;
        vec2 uv = at - ray;
        vec2 fringe = n * px * 1.45;
        vec3 density = vec3(textureLod(backdrop,uv-fringe,0.).a,textureLod(backdrop,uv,0.).a,textureLod(backdrop,uv+fringe,0.).a);
        // The two low-opacity pointer guides are behind the glass. In smoke
        // transmit the stronger moving type, never a copy of the guide grid.
        if (finish > 1.5) density = max(vec3(0.), density - .22) / .78;
        vec3 through = vec3(.886,.871,.822) * (1.-min(vec3(.87),density*2.2));
        float light = dot(n,vec2(.68,-.74));
        float clear = 1. - step(1.5,finish);
        vec3 color = body.rgb / max(body.a,.001);
        float spec = smoothstep(.53,.93,max(color.r,max(color.g,color.b)));
        float face = smoothstep(.70,.97,body.a);
        float pass = mix(.046,.538,clear) * (1.-.74*bevel) * (1.-.9*spec) * face;
        color = mix(color,through,pass);
        color *= 1.-clamp(broad*.66+bevel*.31,0.,.75);
        float caustic = exp(-pow(abs(broad-.26)*11.,2.))*max(0.,-light);
        color += vec3(.75,.91,1.)*(caustic*.43 + .78*max(0.,light)*bevel);
        color += vec3(.86,.95,1.)*smoothstep(.11,.44,fine)*(.13+.72*max(0.,-light))*(.16+.84*face);
        return vec4(color*body.a,body.a);
      }

      vec4 refractType() {
        vec2 metric = vec2(aspect, 1.);
        vec2 p = (coord-field.xy)*metric/max(.01,lens.y);
        float r = min(1., length(p));
        float clock = field.w*6.2831853;
        float mask = field.z*(1.-smoothstep(.58,1.,r));
        vec2 direction = p/max(.001,r);
        vec2 shift = vec2(0.);
        float shine = 0.;
        if (lens.x < 1.5) {
          float focus = .70+.04*sin(clock);
          shift = -p*(1.-r*r)*2.5;
          shine = .63*exp(-abs(r-focus)*43.)+.2*exp(-abs(r-focus-.05)*23.);
        } else if (lens.x < 2.5) {
          float wave = r*14.-clock;
          shift = direction*sin(wave)*smoothstep(.0,.16,r);
          shine = .266*pow(.5+.5*cos(wave),6.);
        } else if (lens.x < 3.5) {
          direction = vec2(.89,.456);
          float across = dot(p,direction) - .27*sin(clock);
          shift = direction*sign(across)*smoothstep(.0,.10,abs(across));
          shine = .48*exp(-abs(across)*16.)+.24*exp(-abs(across-.18)*28.);
        } else {
          direction = vec2(-p.y,p.x);
          float angle = 4.*r - clock;
          shift = direction*(1.5+.6*cos(angle))*(1.-r*.55);
          shine = .34*pow(.5+.5*cos(atan(p.y,p.x)*2.+angle*2.),5.)*smoothstep(.05,.4,r);
        }
        vec2 local = coord + shift*mask*lens.z/metric;
        vec2 split = direction*lens.w*mask/metric;
        vec4 mid = textureLod(image,local,0.);
        vec4 left = textureLod(image,local-split,0.), right = textureLod(image,local+split,0.);
        if (finish > .5 && mid.a > .001) {
          vec4 coated = glassBody(local, mid);
          left.r += coated.r - mid.r;
          right.b += coated.b - mid.b;
          mid = coated;
        }
        float cover = max(mid.a, max(left.a,right.a));
        vec3 glass = vec3(left.r, mid.g, right.b);
        return vec4(glass + vec3(.64,.82,1.)*shine*mask*cover,cover);
      }
      vec4 defocusedType() {
        // Extend foreground depth across silhouettes so the disc also spreads outside the shard.
        float z = texture2D(depth, coord).r;
        for (int i = 0; i < 8; i++) {
          float angle = float(i) * 0.785398;
          z = min(z, texture2D(depth, coord + radius * 1.08 * vec2(cos(angle), sin(angle))).r);
        }
        float distanceZ = clip.x * clip.y / mix(clip.y, clip.x, z);
        float coc = 0.48 + 0.52 * smoothstep(0., 0.12, 1. / distanceZ - 1. / 12.);
        vec2 aperture = radius * coc;

        // Equal-area golden-angle samples with a soft mip footprint suppress polygonal ghost edges.
        vec4 sum = vec4(0.);
        float level = max(0., log2(aperture.x * float(textureSize(image, 0).x) * 0.32));
        for (int i = 0; i < 32; i++) {
          float angle = float(i) * 2.399963;
          vec2 p = sqrt((float(i) + 0.5) / 32.) * vec2(cos(angle), sin(angle));
          sum += textureLod(image, coord + aperture * p, level);
        }
        return sum / 32.;
      }
      void main() {
        // Let the shell and its soft shadow recede with the focal plane, so the
        // first blurred frame never changes the entire title's optical density.
        float focus = 1. - smoothstep(0.,.009,radius.y);
        vec4 col = vec4(0.);
        if (radius.x == 0. && field.z > 0.) {
          col = refractType();
        } else {
          col = radius.x == 0. ? textureLod(image,coord,0.) : defocusedType();
          if (finish > .5 && col.a > .001 && focus > 0.) {
            col = mix(col, glassBody(coord,col), focus);
          }
        }
        if (focus > 0.) {
          vec2 offset = vec2(.003 / aspect,.007);
          float shadow = textureLod(image,coord + offset,4.).a * .14 * (1.-col.a);
          col += vec4(.021,.034,.046,1.) * shadow * focus;
        }
        gl_FragColor = vec4(col.rgb / max(col.a, 0.0001), col.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= col.a;
      }
    `,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  // Only the two transmission proofs need a live sample of the underlying field.
  // Reuse its existing drawing, downsampled to at most 960 px wide at 30 Hz.
  let lastCapture = -Infinity;
  function capture(field: HTMLCanvasElement | null) {
    if (!field || !field.width || !field.height) return;
    const now = performance.now();
    if (now - lastCapture < 1000 / 30) return;
    lastCapture = now;
    if (!uniforms.backdrop.value) {
      const texture = new CanvasTexture(document.createElement("canvas"));
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
      uniforms.backdrop.value = texture;
    }
    const texture = uniforms.backdrop.value;
    const copy = texture.image as HTMLCanvasElement;
    const width = Math.min(960, field.width);
    const height = Math.max(1, Math.round(field.height * width / field.width));
    if (copy.width !== width || copy.height !== height) {
      texture.dispose();
      copy.width = width;
      copy.height = height;
    }
    const ctx = copy.getContext("2d")!;
    ctx.globalCompositeOperation = "copy";
    ctx.drawImage(field, 0, 0, width, height);
    texture.needsUpdate = true;
  }
  return { target, uniforms, quad, capture };
}

export function LobbyAperture({ clock, hover, barrage }: {
  clock: LobbyShatterClock; hover: LobbyTypeHover; barrage: RefObject<StartLobbyBarrageHandle | null>;
}) {
  const { target, uniforms, quad, capture } = useMemo(() => createAperture(hover), [hover]);
  useEffect(() => () => {
    target.dispose();
    uniforms.backdrop.value?.dispose();
    quad.material.dispose();
    quad.geometry.dispose();
  }, [target, quad, uniforms]);

  useFrame(({ gl, scene, camera, size }) => {
    if (!size.width || !size.height) return;
    const amount = sampleLobbyDefocus(clock.value * 1000, clock.dive);
    const scale = Math.min(1, 1920 / size.width, 1080 / size.height);
    target.setSize(Math.round(size.width * scale), Math.round(size.height * scale));
    const radius = amount < .02 ? 0 : amount * Math.min(size.width, size.height) * 0.032;
    if (hover.finish.value && radius < .009 * size.height) {
      capture(barrage.current?.field() ?? null);
    }
    uniforms.radius.value.set(radius / size.width, radius / size.height);
    uniforms.clip.value.set(camera.near, camera.far);
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(quad, camera);
  }, 1);
  return null;
}
