export function ramp(x,a=0,b=1){
 const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
 return t*t*t*(t*(6*t-15)+10)
}
export const mix=(a,b,p)=>a.map((v,i)=>v+(b[i]-v)*p)
