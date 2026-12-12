import type { ProfileTimeline } from './profileTimeline.ts';

/** Shared optical treatment for the name card and every Profile particle cloud. */
export const PROFILE_DIFFUSION={strength:.18,radius:.32,threshold:.52} as const;
export const PROFILE_HALFTONE={spacing:4.4,maxDots:80000} as const;

export function profileCardMix(state:Pick<ProfileTimeline,'from'|'to'|'progress'>){
  const card=(stage:string)=>stage==='hero'||stage==='links'?1:0;
  return card(state.from)+(card(state.to)-card(state.from))*state.progress;
}

export const PROFILE_CARD_RESOLUTION = .42;
const PROFILE_NATIVE_PIXELS = 720_000;
export const PROFILE_NATIVE_DOTS = Math.ceil(PROFILE_NATIVE_PIXELS * PROFILE_CARD_RESOLUTION ** 2 / 4);
export function profileNativeDpr(width:number,height:number) {
  return Math.min(.8, Math.sqrt(PROFILE_NATIVE_PIXELS/(width*height)));
}

// Snap native points to alternating texels on the target. Fractional cell pitch
// creates moving bands as a window resizes or the page crosses display scales.
function nativeCardGrid(width:number,height:number) {
  const ratio=profileNativeDpr(width,height);
  const w=Math.max(1,Math.floor(width*ratio*PROFILE_CARD_RESOLUTION));
  const h=Math.max(1,Math.floor(height*ratio*PROFILE_CARD_RESOLUTION));
  const columns=Math.max(1,Math.floor(w/2)),rows=Math.max(1,Math.floor(h/2));
  const coordinates=new Float32Array(columns*rows*2);
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const i=(row*columns+col)*2;
    coordinates[i]=(2*col+(w>1?row%2:0)+.5)/w*2-1;
    coordinates[i+1]=(2*row+.5)/h*2-1;
  }
  return {coordinates,spacing:2/(ratio*PROFILE_CARD_RESOLUTION)};
}

export function createProfileCardGrid(width:number,height:number,native=false){
  if(native)return nativeCardGrid(width,height);
  const limit=PROFILE_HALFTONE.maxDots;
  let spacing=Math.max(PROFILE_HALFTONE.spacing,Math.sqrt(width*height/limit));
  let columns=Math.max(1,Math.ceil(width/spacing)),rows=Math.max(1,Math.ceil(height/spacing));
  while(columns*rows>limit){spacing*=1.01;columns=Math.ceil(width/spacing);rows=Math.ceil(height/spacing);}
  const coordinates=new Float32Array(columns*rows*2);
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const i=(row*columns+col)*2;
    coordinates[i]=(col+.5+(row%2)*.28)/columns*2-1;
    coordinates[i+1]=(row+.5)/rows*2-1;
  }
  return {coordinates,spacing};
}
