import {soundscape} from './atmosphere.mjs'
import {createMediaFoley} from './media-foley.mjs'
import {standby} from './standby.mjs'
import {shuffledDeck} from './shuffle.mjs'
import {$,notice} from './params.mjs'

const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x))
import {AudioEngine, soundFile, contacts, objectContacts, music} from './audio.mjs'
const gap={focus:.116,dial:.032,browse:.041,press:.026,type:.031,flutter:.19,align:.14,sdDrop:.044,usbDrop:.05,air:.11,release:.026,touch:.08,shelf:.14}
const pan={dial:.39,press:.12,browse:-.28,confirm:-.22,pause:.33,advance:.36,doorOpen:.42,doorClose:.42,motor:.42,motorBack:.42,spindle:.42,jackIn:-.4,jackOut:-.4,usbIn:-.28,usbOut:-.28,sdIn:-.32,sdOut:-.32,project:-.48,lightOut:-.48,dust:.36,type:.38}

// One calibrated bank of non-overlapping PCM slices. Start and stop on actual
// sample boundaries; the first click doesn't have to wait for a codec.
function bufferOf(ctx,info,bytes){
 const data=new Int16Array(bytes,44)
 const buffer=ctx.createBuffer(1,data.length,info.rate),x=buffer.getChannelData(0)
 for(let i=0;i<x.length;i++)x[i]=data[i]/32768
 return buffer
}
export function mixer(bank,strings){
 const direct=new Map(),solos=new Map()
 const space=soundscape(soundFile,()=>ctx,()=>master,unlock)
 function cut(channel){
    requests.delete(channel)
    const last=solos.get(channel)
    if(!last)return
    solos.delete(channel)
    const now=ctx.currentTime
    last.trim.gain.setTargetAtTime(0,now,.007)
    last.src.stop(now+.04)
 }
 const notes=new Map(),requests=new Map()
 async function sample(id,pan,pluck,stringIndex=null){
    unlock()
    const bass=id.startsWith('strings')
    const single=bass&&Number.isInteger(stringIndex)&&stringIndex>=0&&stringIndex<strings.notes.length
    const slot=single?'string'+stringIndex:bass?'instrument':'speech'
    if(single)cut('instrument')
    else if(bass)for(const key of solos.keys())if(key.startsWith('string'))cut(key)
    cut(slot)
    if(!enabled||document.hidden||!volume){if(single)pluck?.(stringIndex);return}
    const kind=single?id+'-notes':id
    if(!direct.has(kind)){
       const token=Symbol();requests.set(slot,token)
       if(!notes.has(kind))notes.set(kind,soundFile(kind).then(data=>bufferOf(ctx,strings,data)))
       try{direct.set(kind,await notes.get(kind))}catch{return}
       finally{notes.delete(kind)}
       if(requests.get(slot)!==token||!enabled||!roomActive||document.hidden)return
    }
    const src=ctx.createBufferSource(),trim=ctx.createGain(),stereo=ctx.createStereoPanner()
    const at=ctx.currentTime+.008
    src.buffer=direct.get(kind)
    trim.gain.value=bass?.88:.77
    stereo.pan.value=clamp(.48*pan,-.45,.45)
    src.connect(trim).connect(stereo).connect(output)
    const item={src,trim,at,pluck,index:0,id}
    solos.set(slot,item)
    src.onended=()=>{
       if(solos.get(slot)===item)solos.delete(slot)
       src.disconnect();trim.disconnect();stereo.disconnect()
    }
    if(single){
       const length=strings.perString/strings.rate
       src.start(at,stringIndex*length,length)
       pluck?.(stringIndex)
    }else src.start(at)
 }
 function vibrations(){
    space.tick(enabled&&volume>0,running,solos.size>0)
    const duck=space.id==='knightMusic'
    if(ambience&&duck!==behindKnight){
       behindKnight=duck
       ambience.gain.setTargetAtTime(duck?.048:.74,ctx.currentTime,duck?.064:.20)
    }
    mixRoom()
    const item=solos.get('instrument')
    if(!item)return
    const clock=ctx.currentTime-item.at
    while(item.index<strings.onsets.length&&clock>=strings.onsets[item.index]){
       const i=item.index++
       if(clock-strings.onsets[i]<.19)item.pluck?.(i)
    }
 }
 let ctx,master,output,ambience,foley,compressor,levels=[],musicBuffer,track,started=0,offset=0
 let available=!!contacts
 let index=-1,enabled=available,running=false,volume=.64,serial=0
 const deck=shuffledDeck(music.length)
 const storageKey='studio-records'
 if(window===parent){
    try{deck.restore(JSON.parse(localStorage.getItem(storageKey)))}catch{/* Private browsing. */}
 }else{
    window.addEventListener('studio-restore',event=>{
       if(!serial)deck.restore(event.detail)
    })
    window.dispatchEvent(new Event('studio-load'))
 }
 function remember(id){
    const progress=deck.played(id)
    if(window===parent){
       try{localStorage.setItem(storageKey,JSON.stringify(progress))}catch{/* Keep the live round. */}
    }else window.dispatchEvent(new CustomEvent('studio-record',{detail:progress}))
 }
 let bed,roomActive=false,suspendTimer,mediaVoice,behindKnight=false
 function mixRoom(){
    bed?.mix(running,!!space.id||solos.size>0)
 }
 function setRoomActive(active){
    roomActive=active
    clearTimeout(suspendTimer)
    if(active){
       if(!document.hidden&&enabled&&volume)unlock()
       gain()
    }else if(ctx){
       space.silence()
       master.gain.setTargetAtTime(0,ctx.currentTime,.04)
       suspendTimer=setTimeout(()=>ctx.suspend(),220)
    }
 }
 const last={},variant={},active=new Set()
 let decoding
 function display(){
   $('sound').disabled=!available
   const heard=enabled&&volume>0
   $('sound').setAttribute('aria-pressed',String(heard))
   const en=document.documentElement.lang==='en'
   $('sound').setAttribute('aria-label',heard?(en?'Mute':'静音'):(en?'Unmute':'恢复声音'))
 }
 // Mobile can display the desk before the contact sounds finish downloading.
 function contactsReady(){
    if(available||!contacts)return
    available=enabled=true
    gain()
 }
 function unlock(){
    if(!available)return
    if(!ctx){
       try{ctx=new AudioEngine({latencyHint:'interactive'})}
       catch{available=enabled=false;display();return}
       master=ctx.createGain();output=ctx.createGain();ambience=ctx.createGain()
       compressor=ctx.createDynamicsCompressor()
       compressor.threshold.value=-10;compressor.knee.value=9;compressor.ratio.value=4
       compressor.attack.value=.003;compressor.release.value=.13
       master.gain.value=roomActive&&enabled?volume**1.38:0
       master.connect(compressor).connect(ctx.destination)
       output.gain.value=1.31;output.connect(master)
       ambience.gain.value=.74
       ambience.connect(master)
       const split=ctx.createChannelSplitter(2)
       ambience.connect(split)
       levels=[0,1].map(i=>{
          const analyzer=ctx.createAnalyser()
          analyzer.fftSize=1024;analyzer.smoothingTimeConstant=.38
          split.connect(analyzer,i)
          return {analyzer,wave:new Float32Array(analyzer.fftSize),bins:new Uint8Array(analyzer.frequencyBinCount)}
       })
       foley=bufferOf(ctx,bank,contacts)
       const objects=objectContacts&&bufferOf(ctx,bank,objectContacts)
       mediaVoice=createMediaFoley(ctx,output,foley,bank,objects)
    }
    if(roomActive&&!document.hidden){
       if(ctx.state==='suspended')ctx.resume().catch(()=>{})
       if(!bed&&enabled&&volume){
          bed=standby(ctx,master,soundFile('studioStandby'))
          mixRoom()
       }
    }
 }
 function gain(){
    if(roomActive&&enabled&&volume&&!bed)unlock()
    if(master)master.gain.setTargetAtTime(roomActive&&enabled?volume**1.38:0,ctx.currentTime,.012)
    display()
 }
 function adjust(step){
    unlock()
    if(!ctx)return volume
    volume=clamp(Math.round((volume+.025*step)*1000)/1000)
    if(step>0)enabled=true
    gain()
    return volume
 }
 function medium(slot,action,opt={}){
    if(!enabled||!roomActive||document.hidden||volume===0)return false
    if(!ctx)unlock()
    return mediaVoice?.(slot,action,opt)??false
 }
 function play(name,opt={}){
    if(!ctx||!enabled||document.hidden||volume===0)return
    const now=ctx.currentTime
    const dt=now-(last[name]??-2)
    if(dt<(gap[name]??.018))return
    const samples=bank.cues[name]
    if(!samples)throw Error('Missing recorded sound: '+name)
    if(active.size>18)return
    const i=((variant[name]??Math.floor(Math.random()*samples.length))+1)%samples.length
    variant[name]=i;last[name]=now
    const [from,length]=samples[i]
    const voice=ctx.createBufferSource(),trim=ctx.createGain(),stereo=ctx.createStereoPanner()
    voice.buffer=foley
    const variance=(name==='project'||name==='lightOut'||name==='dust')?.012:.047
    voice.playbackRate.value=clamp((opt.rate??(name==='print'?1.48:1))*(1+(Math.random()*2-1)*variance),.5,2)
    const rolloff=dt<.105?.74:dt<.165?.89:1
    trim.gain.value=clamp((opt.gain??1)*rolloff*(.94+.10*Math.random()),0,1.55)
    stereo.pan.value=clamp((opt.pan??pan[name]??0)*.76,-.78,.78)
    voice.connect(trim).connect(stereo).connect(output)
    active.add(voice)
    voice.onended=()=>{active.delete(voice);voice.disconnect();trim.disconnect();stereo.disconnect()}
    voice.start(now+(opt.delay||0),from/bank.rate,length/bank.rate)
 }
 function stopVoice(seconds){
    if(!track)return
    const {sound,fade}=track,t=ctx.currentTime
    sound.onended=null
    const level=fade.gain.value
    fade.gain.cancelScheduledValues(t)
    fade.gain.setValueAtTime(level,t)
    fade.gain.linearRampToValueAtTime(0,t+seconds)
    sound.onended=()=>{sound.disconnect();fade.disconnect()}
    sound.stop(t+seconds+.012)
    track=null
 }
 async function start(cross,fromRoom=false,resume=false){
    mixRoom()
    const key=++serial
    const id=resume?index:deck.pick()
    let buffer=musicBuffer
    try{
       if(!resume){
          // Bound memory on fast skips. Only the newest request starts another decode.
          if(decoding)await decoding
          if(key!==serial)return
          decoding=soundFile(music[id][0]).then(data=>ctx.decodeAudioData(data))
          try{buffer=await decoding}
          finally{decoding=null}
       }
    }catch(e){
       if(key===serial){stopVoice(.08);running=false;mixRoom();notice(document.documentElement.lang==='en'?'Could not decode track':'无法解码音乐');console.error(e)}
       return
    }
    if(key!==serial||!running)return
    const t=ctx.currentTime
    stopVoice(cross?.42:.04)
    if(!resume)offset=0
    const sound=ctx.createBufferSource(),fade=ctx.createGain()
    index=id;musicBuffer=buffer;track={sound,fade}
    fade.gain.setValueAtTime(0,t)
    fade.gain.linearRampToValueAtTime(music[id][2],t+(fromRoom?1.05:cross?.43:.07))
    sound.buffer=buffer;sound.connect(fade).connect(ambience)
    started=t-offset
    sound.onended=()=>{
       if(!running||key!==serial)return
       sound.disconnect();fade.disconnect();track=null;offset=0
       musicBuffer=null
       start(false)
    }
    sound.start(t,offset)
    if(!resume)remember(id)
 }
 function toggle(){
    unlock()
    if(!ctx)return
    if(running){
      ++serial
      if(track)offset=(ctx.currentTime-started)%musicBuffer.duration
      stopVoice(.16);running=false;mixRoom();play('pause');return
    }
    running=true;play('press',{pan:.33});return start(false,true,!!musicBuffer)
 }
 function next(){
    unlock()
    if(!ctx)return
    const fromRoom=!running
    play('advance');running=true
    return start(true,fromRoom)
 }
 $('sound').onclick=()=>{unlock();if(!ctx)return;enabled=!enabled;if(!enabled){for(const key of solos.keys())cut(key);space.silence()}if(enabled&&!volume)volume=.48;gain();if(enabled)play('release')}
 display()
 window.addEventListener('studio-language',display)
 if(window===parent)setRoomActive(true)
 for(const e of ['pointerdown','keydown','touchend'])document.addEventListener(e,unlock,{capture:true,once:true})
 document.addEventListener('visibilitychange',()=>{
    if(document.hidden){space.silence();ctx?.suspend().catch(()=>{})}
    else if(roomActive)unlock()
 })
 return {contactsReady,unlock,play,medium,toggle,next,adjust,sample,space,vibrations,setRoomActive,get standby(){return bed},get sounding(){return solos.get('instrument')?.id??[...solos.values()].find(sound=>sound.id.startsWith('strings'))?.id},get greeting(){return solos.has('speech')},get spoken(){return solos.get('speech')?.id},get volume(){return volume},get audible(){return running&&enabled&&volume>0},
    get on(){return running},get active(){return enabled},get index(){return index},get channels(){return levels},get trackName(){return track?music[index][1].replace(/^.*? - /,''):''},
    get context(){return ctx},get mix(){return compressor}}
}
