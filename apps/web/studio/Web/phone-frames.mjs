// Allow one full scene submission at a time. Polling never waits on the CPU.
// Resize and entry tickets belong to the latest pose actually drawn.
export function phoneFrames(gl,invalidate){
 let pending=null,complete=null
 function release(){
    if(pending)gl.deleteSync(pending)
    pending=null
 }
 function available(){
    if(!pending)return true
    if(gl.clientWaitSync(pending,0,0)===gl.TIMEOUT_EXPIRED)return false
    release()
    return true
 }
 function submitted(){
    pending=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
    const done=complete
    complete=null
    done?.()
 }
 return {
    available,submitted,
    get requested(){return !!complete},
    afterDraw(callback){complete=callback;invalidate()},
    stop(){release();complete=null}
 }
}
