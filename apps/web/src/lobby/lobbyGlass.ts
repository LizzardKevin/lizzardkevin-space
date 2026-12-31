import { Color, Float32BufferAttribute, ShaderMaterial, Vector4, type BufferGeometry } from "three";
import { shellTransmission } from "../styles/spaceOptics.ts";
import { LOBBY_GLASS } from "./lobbyGlassProfiles.ts";
import type { LobbyTypeHover } from "./startLobbyTypeHover.ts";

/** Carry the intact face coordinates through the pivot change of each moving fragment. */
export function mapLobbyGlass(geometry: BufferGeometry, x: number, y: number) {
  const positions = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const data = new Float32Array(positions.count * 4);
  for (const { start, count, materialIndex } of geometry.groups) {
    for (let i = start; i < start + count; i++) {
      const z = positions.getZ(i);
      data[4 * i] = positions.getX(i) + x;
      data[4 * i + 1] = positions.getY(i) + y;
      data[4 * i + 2] = z;
      // Only the recessed front cap transmits the display. Even the raised rim is satin.
      data[4 * i + 3] = materialIndex === 2 ? -1 : Number(materialIndex === 0 && normal.getZ(i) > .9);
    }
  }
  geometry.setAttribute("mould", new Float32BufferAttribute(data, 4));
}

const vertexShader = /* glsl */ `
  attribute vec4 mould;
  varying vec4 profilePoint, clipPosition;
  varying vec3 eye, facing;
  varying float plane;
  void main() {
    profilePoint = mould;
    vec4 p = modelViewMatrix * vec4(position, 1.);
    eye = -p.xyz;
    facing = normalMatrix * normal;
    plane = normal.z;
    clipPosition = projectionMatrix * p;
    gl_Position = clipPosition;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec4 profilePoint, clipPosition;
  varying vec3 eye, facing;
  varying float plane;
  uniform vec4 smoke, satin, clearShell, smokeSkin, satinSkin, clearSkin;
  uniform vec3 smokeAbsorb, satinAbsorb, clearAbsorb;
  uniform float alpha, finish;
  uniform vec4 pulse, pixels, field, lens;
  uniform float aspect;

  float hash(vec2 v) {
    vec3 p = fract(v.xyx * vec3(.1031,.103,.0973));
    p += dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float gauss(float x) { return exp(-x*x); }

  // A brief light behind the glass exists only while a click is travelling.
  float clickLight(vec2 position) {
    float pitch = pixels.y;
    vec2 grid = position / pitch;
    vec2 cell = floor(grid + .5);
    float seed = hash(cell);
    float distanceToDot = length(grid-cell);
    float aa = clamp(fwidth(distanceToDot)*.52, .028, .32);
    float dotFace = 1.-smoothstep(.202-aa,.202+aa,distanceToDot);
    vec2 d = cell*pitch - pulse.xy;
    float r = length(d);
    float sweep = pulse.z*(pulse.w+pixels.z*2.);
    float width = pixels.z;
    float wave = (r-sweep)/width;
    float power;
    if (pixels.x < 1.5) {
      power = gauss(wave*1.85) + .5*gauss((wave+1.48)*2.8);
    } else if (pixels.x < 2.5) {
      float stripe = (abs(d.x) + .065*abs(d.y)-sweep) / width;
      power = gauss(stripe*4.1)+.58*gauss((stripe+.53)*1.65);
      power *= .65+.35*cos(cell.y*1.57);
    } else if (pixels.x < 3.5) {
      float spoke = hash(vec2(floor(atan(d.y,d.x)*9.),7.));
      float trail = (r-sweep*(.68+.45*spoke))/width;
      power = gauss((trail+seed*.58)*1.28)*smoothstep(.34,.92,seed);
      power += .45*gauss(trail*4.);
    } else {
      float lozenge = (abs(d.x)+abs(d.y)-sweep*1.24)/width;
      power = smoothstep(-2.85,-1.1,lozenge+seed*.44)*(1.-smoothstep(-.08,.14,lozenge));
      power *= .65+.35*seed;
    }
    float intensity = power*pixels.w*(1.-smoothstep(.76,1.,pulse.z))*(.88+.12*seed);
    float antiAlias = 1.-smoothstep(.48,1.1,length(fwidth(grid)));
    return intensity*(dotFace + .29*gauss(distanceToDot*2.15))*antiAlias;
  }

  void main() {
    float cap = smoothstep(.02,.96,profilePoint.w);
    float fracture = 1.-step(-.5,profilePoint.w);
    float matte = (1.-step(.5,finish))*(1.-cap);
    float clear = step(.5,finish)*(1.-step(1.5,finish));
    vec4 optics = mix(mix(smoke,satin,matte),clearShell,clear);
    vec4 skin = mix(mix(smokeSkin,satinSkin,matte),clearSkin,clear);
    vec3 absorb = mix(mix(smokeAbsorb,satinAbsorb,matte),clearAbsorb,clear);
    float grain = matte * (hash(floor((profilePoint.xy + profilePoint.z*vec2(.31,.74))*515.))-.5);
    vec3 N = normalize(facing);
    vec3 V = normalize(eye);
    vec2 uv = .5 + .5*clipPosition.xy / clipPosition.w;
    vec2 offset = (uv-field.xy)*vec2(aspect,1.)/max(.01,lens.y);
    float pressure = field.z*(1.-smoothstep(.15,1.,length(offset)));
    N = normalize(N + vec3(offset * pressure * .23 + grain*skin.z*.09,0.));
    vec3 R = reflect(-V,N);
    float rim = 1.-max(dot(N,V),0.);
    float f0 = pow((optics.x-1.)/(optics.x+1.),2.);
    float fresnel = f0 + (1.-f0)*pow(rim,4.);
    float haze = optics.w;
    vec3 dye = pow(absorb,vec3(optics.y/12.));
    vec3 refracted = refract(-V,N,1./optics.x);
    vec2 underneath = profilePoint.xy + refracted.xy*optics.y*.005;
    float split = skin.w * skin.x * .00066;
    float arc = R.x*.58+R.y*.82 + profilePoint.x*.096 + profilePoint.y*.025;
    vec3 chroma = vec3(gauss((arc-.19-split*2.)/.041),gauss((arc-.19)/.041),gauss((arc-.19+split*2.)/.041));
    float strip = gauss((arc-.34)/(.035+haze*.22));
    float key = gauss((arc-.18)/(.21+haze));
    float dome = clamp(.48 + .28*N.y - .17*N.x + .12*R.y,0.,1.);
    float facet = smoothstep(.001,.12,1.-abs(plane));

    vec3 frost = vec3(.58,.607,.64) + vec3(.53)*dome;
    frost *= mix(vec3(1.),dye,optics.z);
    frost += (.047 + .12*skin.z)*grain;
    frost -= fracture*(.046 + .035*(1.-dome));
    float edge = gauss((profilePoint.z-.327)/.01) + gauss((profilePoint.z+.009)/.01);
    frost += vec3(.10)*edge + .092*abs(plane);
    frost -= .11*(1.-abs(plane))*gauss((profilePoint.z-.16)/.11);
    vec3 panel = vec3(.355,.372,.39) + .10*(dome-.5) + .032*profilePoint.y;
    panel *= mix(vec3(1.),dye,optics.z);
    panel += .036*pressure;
    float box = arc + .04*profilePoint.y;
    float windowLight = smoothstep(-.11,-.085,box)*(1.-smoothstep(-.085,.14,box));
    panel += .043*key + .038*strip + .082*windowLight;
    vec3 led = vec3(0.);
    if (pulse.z >= 0. && cap > .01) {
      vec2 ray = split*(refracted.xy+vec2(.24,-.13));
      led = vec3(clickLight(underneath-ray),clickLight(underneath),clickLight(underneath+ray));
    }
    panel += led * vec3(.97,.997,1.);
    vec3 surface = mix(frost, panel, cap);
    surface += (.032+.11*skin.y)*key + (.12+.34*skin.y)*strip*facet;
    surface += chroma*(.012+.23*facet)*skin.y;
    surface = mix(surface, vec3(.98,.986,1.), fresnel*(.52+.35*skin.y));
    surface += vec3(.16,.174,.19)*pressure*gauss((length(offset)-.61)*5.);
    float coverage = mix(.85,.978,cap) + .12*fresnel + max(led.g,0.);
    if (finish > .5) {
      // Polished variants see the same studio and the same diode plane through the shell.
      float smoked = step(1.5, finish);
      float band = R.y*.73 + R.x*.51 + profilePoint.x*.064 - profilePoint.y*.109;
      float rail = gauss((band+.28)/.045) + .76*gauss((band-.41)/.063);
      float window = smoothstep(-.165,-.148,band)*(1.-smoothstep(-.148,.21,band));
      float thickness = 1.-cap;
      vec3 tint = mix(vec3(.63,.67,.705), vec3(.058,.077,.096), smoked);
      vec3 pane = tint + (.063+.051*smoked)*key + .21*window + .094*rail;
      vec3 edgeTint = mix(vec3(.205,.255,.285), vec3(.039,.055,.071), smoked);
      vec3 shell = edgeTint + .145*dome + .14*key + .32*rail;
      float reflection = smoothstep(.2,.97,abs(R.y-.3*R.x));
      shell += vec3(.89,.96,1.)*(reflection*.45 + strip*.78 + .22*edge);
      shell += chroma*.32;
      surface = mix(pane, shell, thickness);
      surface = mix(surface,vec3(.98,.99,1.),min(.97,fresnel*.78 + .4*strip));
      surface += led*vec3(.93,.99,1.)*(1.36-.36*smoked);
      float ring = lens.x == 2. ? .11 : .15;
      surface += pressure*(.04+ring*gauss((length(offset)-.6)*5.));
      // Reserve the highest coverage for a flat face. The side and fracture
      // walls have a longer optical path, and transmit much less of the field.
      coverage = mix(.67 + .33*cap, 1., smoked);
    }
    vec3 linear = sRGBTransferEOTF(vec4(clamp(surface,0.,1.),1.)).rgb;
    gl_FragColor = vec4(linear,alpha*min(1.,coverage));
    #include <colorspace_fragment>
  }
`;

export function createLobbyGlass(hover: LobbyTypeHover) {
  const { smoke, satin, clear } = LOBBY_GLASS;
  type Profile = typeof LOBBY_GLASS[keyof typeof LOBBY_GLASS];
  const optics = (p: Profile) => new Vector4(p.ior, p.wall, shellTransmission(p), p.roughness);
  const skin = (p: Profile) => new Vector4(p.dispersion, p.coat, p.pattern, p.aberration);
  return new ShaderMaterial({
    transparent: true, toneMapped: false,
    uniforms: {
      clearShell: { value: optics(clear) }, clearSkin: { value: skin(clear) },
      clearAbsorb: { value: new Color(clear.absorb).convertLinearToSRGB() },
      smoke: { value: optics(smoke) }, satin: { value: optics(satin) },
      smokeSkin: { value: skin(smoke) }, satinSkin: { value: skin(satin) },
      smokeAbsorb: { value: new Color(smoke.absorb).convertLinearToSRGB() },
      satinAbsorb: { value: new Color(satin.absorb).convertLinearToSRGB() },
      field: { value: hover.field }, lens: { value: hover.lens }, pulse: { value: hover.pulse },
      pixels: { value: hover.matrix }, aspect: hover.aspect, finish: hover.finish, alpha: { value: 1 },
    },
    vertexShader, fragmentShader,
  });
}
