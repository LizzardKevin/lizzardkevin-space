// One inventory for hard contacts and cable contacts. Only an object in the
// user's hands or on the table is free. Mounted parts keep their constraints.
export function deskBodies({props,pad,finder,lead,paper,loose,floor},cards,grip,cam){
  const {instruments,archive}=props
  const inventory=new WeakMap()
  const media=cards.map(({slot})=>slot===10?'sd1':'usb'+(slot-12))
  const all=[],extras=[]
  function add(id,object,held=false,moving=false,fixed=false,project,lifting=false){
    if(!object?.visible)return
    let body=inventory.get(object)
    if(!body){
      body={id,object,held,moving,fixed,project,media:media.includes(id)||id.startsWith('vinyl')}
      inventory.set(object,body)
    }
    body.held=held;body.moving=moving;body.fixed=fixed;body.lifting=lifting
    all.push(body)
    if(id!=='pad'&&id!=='finder'&&id!=='jack'&&id!=='headset')extras.push(body)
  }
  function collect(){
    all.length=0;extras.length=0
    add('headset',lead.headset,lead.headHeld,false,true)
    add('jack',lead.jack,lead.jackHeld,lead.jackMoving,lead.jackFixed)
    if(pad.cableActive)add('pad',pad.root,pad.held,pad.airborne,false,pad.contactShadow)
    if(finder.cableActive)add('finder',finder.root,finder.held,finder.falling,false,finder.contactShadow)
    if(!archive.projecting)add('journal',archive.object,archive.held,archive.falling,false,archive.contactShadow,archive.lifting)
    for(const part of instruments){
      add(part.id+'Stand',part.stand,false,false,true)
      if(!part.inspecting)add(part.id,part.instrument,part.held,part.falling,part.mounted||!!part.candidate,part.updateBounds)
    }
    for(let i=0;i<media.length;i++){
      const state=loose.state(i)
      const moving=state==='moving'
      if(state==='inserted')continue
      add(media[i],loose.node(i),state==='held',moving,state==='tray'||moving&&loose.destination(i)!=='floor')
    }
    for(const {index,disc,falling} of floor.bodies())add('vinyl'+index,disc,false,falling)
    const hand=grip()
    if(hand?.i<10&&hand.stage==='held'&&!floor.has(hand.i))
      add('vinyl'+hand.i,hand.object,true,false,hand.destination==='insert'||hand.destination==='rack')
    for(const item of paper.sheets){
      if(item===paper.picked)continue
      const held=paper.grabbed===item
      if(item.landed||held||item.drop||item.feed>=1)add('paper'+item.i,item.sheet,held,!held&&!item.landed)
    }
    return all
  }
  collect()
  cam.bindPickups(()=>all)
  lead.collideWith(pad,finder,()=>extras)
  return collect
}
