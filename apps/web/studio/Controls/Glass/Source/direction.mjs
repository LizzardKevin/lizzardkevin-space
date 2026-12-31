// Rasterize once per title. The texture runs bottom to top so turning the
// screen clockwise leaves an upright, left-scrolling line.
function titleStrip(text){
  const c=document.createElement('canvas')
  const font='600 14px "Segoe UI","Microsoft YaHei","Yu Gothic UI",sans-serif'
  const g=c.getContext('2d',{willReadFrequently:true})
  g.font=font
  c.width=Math.ceil(g.measureText(text).width)+2
  c.height=16
  g.font=font
  const metrics=g.measureText(text)
  const y=Math.round((16+metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2)
  g.fillText(text,1,y)
  const data=g.getImageData(0,0,c.width,16).data
  return {width:c.width,alpha:data}
}

export function bindDirection(k,reduced,invalidate){
  const ctx=k.ctx,center=310,pitch=20
  const clamp=x=>Math.min(1,Math.max(0,x))
  const ease=x=>clamp(x)**2*(3-2*clamp(x))
  let base=1,start=-Infinity,dir=1,from=0,energy=0
  let title='',strip,epoch=0,last=-1,displayed=false,resumeAt=0
  const cols=74,rows=16
  function setTrack(value){
    if(value===title)return
    title=value
    strip=title?titleStrip(title):null
    last=-1
    epoch=Math.max(performance.now(),resumeAt)
    if(!strip)sweep()
    invalidate()
  }
  function showTitle(now){
    const elapsed=Math.max(0,now-epoch)
    const width=strip.width
    const offset=width<=cols?-Math.floor((cols-width)/2):reduced?
      Math.min(width-cols,Math.floor(elapsed/2300)%Math.ceil(width/(cols-8))*(cols-8)):
      Math.max(0,Math.floor(elapsed/88)%(width+28)-13)
    if(displayed&&offset===last)return false
    displayed=true;last=offset
    ctx.save()
    ctx.fillStyle='#090b0e';ctx.fillRect(0,0,144,640)
    ctx.translate(0,640);ctx.rotate(-Math.PI/2);ctx.scale(640/cols,144/rows)
    const pitch=width+15
    for(let x=0;x<cols;x++){
      const col=width>cols?(x+offset)%pitch:x+offset
      for(let y=0;y<rows;y++){
        const v=col<0||col>=width?0:strip.alpha[4*(y*width+col)+3]
        ctx.fillStyle=v<48?'#222427':v<123?'#999ea2':'#fffef6'
        ctx.beginPath()
        ctx.roundRect(x+.075,y+.075,.85,.85,.23);ctx.fill()
      }
    }
    ctx.restore()
    k.tex.needsUpdate=true
    return true
  }
  function sample(now){
    const age=Math.max(0,now-start)
    const nudge=reduced?0:-dir*2*pitch
    const offset=(from+(nudge-from)*ease(age/106))*(1-ease((age-173)/327))
    const power=(energy+(1-energy)*ease(age/87))*(1-ease((age-133)/442))
    return {offset,power,active:age<575}
  }
  function pulse(direction,now=performance.now()){
    const previous=sample(now)
    from=previous.offset
    energy=dir===Math.sign(direction)?previous.power:0
    dir=direction<0?-1:1
    start=now
    epoch=resumeAt=now+1170
    invalidate()
  }
  function line(y,h,color){
    ctx.fillStyle=color
    ctx.beginPath()
    for(let x=12;x<144;x+=20)ctx.roundRect(x-h/2,y-h/2,h,h,2.5)
    ctx.fill()
  }
  function sweep(now=performance.now()){
    displayed=false
    const {offset,power}=sample(now)
    const y=center+Math.round(offset/pitch)*pitch
    const level=Math.round(16+17*base)
    ctx.fillStyle='#101012';ctx.fillRect(0,0,144,640)
    for(let i=0;i<32;i++){
      const row=(i+.5)*pitch
      if(base>0&&Math.abs(row-y)>pitch*.59)line(row,8.8,'rgb('+level+','+level+','+Math.round(18+15*base)+')')
    }
    // The trail is achromatic, anchored behind the marker and never runs past it.
    for(let j=1;j<=12;j++){
      const f=power*Math.exp(-(j-1)/4.1)*(1-ease((j-8)/5))
      if(f<.009)continue
      const l=Math.round(level+(255-level)*f)
      const cy=y+dir*j*pitch
      ctx.fillStyle='#101012';ctx.fillRect(0,cy-9.95,144,19.9)
      line(cy,9.5,'rgb('+l+','+l+','+l+')')
    }
    ctx.fillStyle='#101012';ctx.fillRect(0,y-9.8,144,19.6)
    line(y,11.4,'#ff702e')
    k.tex.needsUpdate=true
  }
  function setLineBase(value=1){
    const next=clamp(value)
    if(next===base)return
    base=next
    if(!displayed)sweep()
    invalidate()
  }
  function tick(now){
    if(strip&&now>=epoch)return showTitle(now)
    if(start===-Infinity)return false
    sweep(now)
    if(!sample(now).active)start=-Infinity
    return true
  }
  return {pulse,sweep,setLineBase,tick,setTrack}
}
