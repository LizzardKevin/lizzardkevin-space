// Model exporters need synchronous objects. On the phone, the same builders
// can release the UI thread between groups without changing assembly order.
export const yieldInput=()=>new Promise(done=>setTimeout(done,0))
export function assemble(steps,pause){
 function run(){
    const start=performance.now()
    for(;;){
       const part=steps.next()
       if(part.done)return part.value
       if(pause&&performance.now()-start>=8)return pause().then(run)
    }
 }
 return run()
}
