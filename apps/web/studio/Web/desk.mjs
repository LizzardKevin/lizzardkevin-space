import {bindArchive} from '../Archive/room.mjs'
import {bindBass} from '../Bass/bass.mjs'
import {SUGI_BASE} from '../Bass/placement.mjs'
import {bindStation} from './station.mjs'
import {bindBanyan} from '../Banyan/banyan.mjs'

export async function desk(a,fx,project,data,props){
 const tree=bindBanyan(a)
 if(a.touch)await a.yieldInput()
 const archive=bindArchive(a,fx,tree,project,data)
 if(a.touch)await a.yieldInput()
 const subway=bindStation(a,fx)
 if(a.touch)await a.yieldInput()
 const instruments=[bindBass(a,fx,props.bass)]
 if(a.touch)await a.yieldInput()
 instruments.push(bindBass(a,fx,props.sugi,{id:'sugi',position:SUGI_BASE}))
 const inspecting=()=>instruments.find(b=>b.inspecting)
 function close(){
    const current=inspecting()
    if(!current)return false
    current.close()
    a.controls.enabled=true
    a.invalidate()
    return true
 }
 function hits(ray,out){
    const street=subway.hit(ray)
    if(street)out.push(street)
    archive.hit(ray,out)
    for(const bass of instruments){
       const hit=bass.hit(ray)
       if(hit)out.push({...hit,bass})
    }
 }
 function over(hit){
    subway.hover(hit?.id==='station')
    archive.over(hit?.id)
    for(const bass of instruments)bass.hover(hit)
 }
 function press(act,x,y){
    if(act.id==='station'){subway.press(true);return true}
    if(archive.press(act,x,y))return true
    if(act.bass){
       act.bass.press(act,x,y)
       if(act.id.endsWith('Stand'))fx.play('touch',{gain:.52,pan:.46})
       return true
    }
    return false
 }
 function move(act,x,y){
    if(archive.move(act,x,y))return true
    if(!act.bass)return false
    act.bass.move(act,x,y)
    return true
 }
 function release(act,cancel){
    if(act.id==='station'){
       subway.press(false)
       if(!cancel&&!act.drag)subway.toggle()
       return true
    }
    if(archive.release(act,cancel))return true
    if(!act.bass)return false
    const play=act.bass.release(act,cancel)
    if(act.bass.inspecting)a.controls.enabled=false
    if(play&&!act.drag&&!cancel){
       fx.sample(act.bass.id==='bass'?'stringsSTR':'stringsSugi',2*act.x/a.size[0]-1,act.bass.pluck,act.stringIndex)
    }else if(act.guide&&!cancel)fx.play('touch',{gain:.47,pan:.41})
    return true
 }
 function tick(now,dt){
    let dirty=archive.tick(now,dt)
    if(subway.tick(now,dt))dirty=true
    for(const item of instruments)if(item.tick(dt))dirty=true
    return dirty
 }
 return {instruments,tree,archive,subway,close,get inspecting(){return inspecting()},hits,over,press,move,release,tick,get held(){return archive.held||instruments.some(b=>b.held)}}
}
