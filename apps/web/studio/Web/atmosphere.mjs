// The standee's song yields to the deck. Station ambience can still duck under it.
// Play through the same master bus as the player, never through the VU meter.
const scenes={
 station:{id:'subway',level:.275,pan:-.18,offset:.87},
 standee:{id:'cabin',level:.295,pan:.105,offset:0},
 knight:{id:'knightMusic',level:.32,pan:-.13,offset:0}
}
const labels={
 musicLabel:{id:'record-2',level:.26,pan:-.12,offset:0},
 idSticker:{id:'record-3',level:.26,pan:.12,offset:0}
}
export function soundscape(read,context,output,unlock){
 const decoded=new Map(),progress=new Map()
 let wanted=null,at=0,playing=null,pending=null,until=Infinity
 let allowed=false,pinned=false
 function end(){
    if(!playing)return
    const {spec,source,fader,start,offset}=playing,now=context().currentTime
    progress.set(spec.id,(offset+Math.max(0,now-start))%source.buffer.duration)
    fader.gain.cancelScheduledValues(now)
    fader.gain.setTargetAtTime(0,now,.064)
    source.stop(now+.39)
    playing=null
 }
 function focus(id,touch=false,immediate=false){
    if(pinned)return
    const choice=scenes[id]??null
    // Ignore a touch's synthetic leave, but not an explicit change of object.
    if(!id&&performance.now()<until&&Number.isFinite(until))return
    if(choice===wanted&&!touch&&!immediate)return
    until=touch&&choice?performance.now()+2500:Infinity
    wanted=choice
    at=performance.now()+(touch||immediate?0:135)
    if(!choice)return
    if(!context())unlock()
 }
 function pin(id){
    silence()
    wanted=labels[id]??scenes[id]
    pinned=true
    at=performance.now()
    if(!context())unlock()
 }
 function silence(){
    pinned=false
    wanted=null;until=Infinity
    end()
 }
 function tick(enabled,music,dialogue){
    const now=performance.now()
    if(now>=until){wanted=null;until=Infinity}
    const ctx=context()
    allowed=!!ctx&&enabled&&!document.hidden&&ctx.state==='running'&&(pinned||!(music&&wanted===scenes.standee))
    if(!allowed||!wanted){end();return}
    const next=wanted
    if(playing?.spec!==next&&now>=at){
       end()
       if(!pending){
          const {id}=next
          if(!decoded.has(id))decoded.set(id,read(id).then(bytes=>ctx.decodeAudioData(bytes)))
          pending=decoded.get(id)
          pending.then(buffer=>{
             if(!allowed||wanted!==next||performance.now()<at)return
             const source=ctx.createBufferSource(),fader=ctx.createGain(),location=ctx.createStereoPanner()
             source.buffer=buffer;source.loop=true
             fader.gain.value=0
             location.pan.value=next.pan
             source.connect(fader).connect(location).connect(output())
             source.onended=()=>{source.disconnect();fader.disconnect();location.disconnect()}
             const offset=progress.get(id)??next.offset
             playing={spec:next,source,fader,volume:0,start:ctx.currentTime,offset}
             source.start(playing.start,offset)
          }).catch(()=>{decoded.delete(id);if(wanted===next)silence()}).finally(()=>{pending=null})
       }
    }
    if(playing){
       const g=playing.spec.level*(dialogue?.19:music&&playing.spec!==scenes.knight?.42:1)
       if(playing.volume!==g){
          playing.fader.gain.setTargetAtTime(g,ctx.currentTime,g<playing.volume?.046:.135)
          playing.volume=g
       }
    }
 }
 return {focus,tick,pin,silence,get id(){return playing?.spec.id??null},get position(){
    if(!playing)return 0
    return (playing.offset+context().currentTime-playing.start)%playing.source.buffer.duration
 }}
}
