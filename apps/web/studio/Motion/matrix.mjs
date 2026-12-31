import {createScenes} from './idle.mjs'
import {sourceForSlot,slotOffsets,mediumNames,hasSideB} from './graphics.mjs'
// The fascia is a real 64 × 32 field. Glyphs use integral pitches and the
// same 3 × 5 face as the media counter, even with the clock at double size.
const font={
 A:'25755',B:'65656',C:'34443',D:'65556',E:'74747',F:'74744',G:'34553',
 H:'55755',I:'72227',J:'11152',K:'55655',L:'44447',M:'57755',N:'57775',
 O:'25552',P:'65644',Q:'25573',R:'65655',S:'34216',T:'72222',U:'55557',
 V:'55552',W:'55775',X:'55255',Y:'55222',Z:'71247',
 0:'75557',1:'26227',2:'71247',3:'71717',4:'55711',5:'74717',6:'24757',7:'71122',8:'75757',9:'75712',
 ':':'02020','-':'00700','/':'11244','.':'00002','+':'02720','&':'25253',
 '?':'61202',"'":'22000','!':'22202'
}
const names=['LizzardKevin','光脚的大树']
// Each punch line has one row of sixteen 3 × 5 glyphs on the physical display.
export const idleEnglish={
  你看我:'YOU SEE ME',我也看你:'I SEE YOU TOO',
  我没摸鱼:'I DID NOT FISH',鱼摸的我:'IT CAUGHT ME',
  说好早睡:'EARLY NIGHT?',咖啡没睡:'COFFEE SAID NO',
  这张唱片:'THIS RECORD',有点圆滑:'IS WELL ROUNDED',
  灵感来了:'A BRIGHT IDEA!',是外卖:'JUST TAKEOUT',
  少了一个:'ONE IS MISSING',请勿投喂:'DO NOT FEED',除了薯条:'EXCEPT FRIES',
  我会画饼:'PIE IN THE SKY',就改一处:'ONE LAST EDIT',
  猫呢:"WHERE'S THE CAT?",出差去了:'BUSINESS TRIP',
  今天种树:'PLANT TODAY',明天乘凉:'SHADE TOMORROW',
  有点心动:'SKIPPED A BEAT',闹钟响了:'ALARM RINGS',我装没电:'I PLAY DEAD',
  我有点卡:'A BIT OF LAG',是张好卡:'A GOOD CARD',
  我在待机:'ON STANDBY',机在等你:'WAITING FOR YOU',
  有空吗:'GOT SPACE?',我有太空:'OUTER SPACE!',
  慢点开:'SLOW DOWN',我在爬:"I'M CRAWLING",
  怕黑吗:'SCARED AT NIGHT?',我有背光:'BACKLIGHT ON',
  快看流星:'SHOOTING STAR!',刚刚那颗:'YOU MISSED IT',
  有信号吗:'GOT A SIGNAL?',有点想你:'I MISS YOU',
  面煮好了:'NOODLES READY',面面相觑:'FACE TO FACE',
  风有多大:'WIND SPEED?',看我发型:'CHECK MY HAIR',
  正在加载:'NOW LOADING',我的耐心:'MY PATIENCE',
  摘下耳机:'HEADPHONES OFF',还有蝉鸣:'CICADAS ON',
  穿鞋了吗:'GOT SHOES ON?',问错树了:'WRONG TREE',
  今天加班:'WORKING LATE',月亮值班:'MOON ON DUTY'
}
// The lowercase is deliberate. Both the dot on i and the tall K survive the 64-dot panel.
const latin={
  L:[4,8,8,8,8,8,8,15],i:[1,1,0,1,1,1,1,1],z:[4,0,0,15,1,6,8,15],
  a:[4,0,0,14,1,15,9,15],r:[3,0,0,5,6,4,4,4],d:[4,1,1,7,9,9,9,7],
  K:[4,9,10,12,8,12,10,9],e:[4,0,0,6,9,15,8,7],v:[5,0,0,17,17,10,10,4],
  n:[4,0,0,14,9,9,9,9]
}
function signature(name){
  let ctx
  const points=[]
  let x=0
  for(const ch of name){
    const glyph=latin[ch],center=x+(glyph?glyph[0]/2:6)
    if(glyph){
      for(let i=0;i<glyph[0];i++)for(let j=0;j<7;j++){
        if(glyph[j+1]&(1<<(glyph[0]-1-i)))points.push([x+i,j,1,center])
      }
      x+=glyph[0]+1
    }else{
      ctx??=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
      ctx.clearRect(0,0,16,16)
      ctx.textBaseline='top';ctx.font='12px SimSun,"Microsoft YaHei",sans-serif'
      ctx.fillText(ch,0,0)
      const alpha=ctx.getImageData(0,0,12,14).data
      for(let j=0;j<14;j++)for(let i=0;i<12;i++){
        const v=alpha[(j*12+i)*4+3]
        if(v>=64)points.push([x+i,j,Math.min(1,v/176),center])
      }
      x+=12
    }
  }
  const left=Math.round((64-x)/2)
  return points.map(([u,v,p,center])=>[u+left,v+(name===names[0]?11:8),p,center+left])
}
export function standbyCells(){
  const white=signature(names[0]).map(([x,y])=>y*64+x).sort((a,b)=>a-b)
  return {white,name:names[0]}
}
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'})
const shenzhenTime=()=>clock.format(new Date())
const duration=5600
// Keep 180 seconds of intervening material even across a round boundary.
// Each draw releases the next eligible card from the previous order.
function shuffle(count,previous){
  const gap=Math.ceil(180000/duration)
  const pool=previous?previous.slice(0,count-gap):Array.from({length:count},(_,i)=>i)
  const order=[]
  for(let i=0;i<count;i++){
    const pick=Math.floor(Math.random()*pool.length)
    order.push(pool.splice(pick,1)[0])
    if(previous&&i<gap)pool.push(previous[count-gap+i])
  }
  return order
}
const clip=x=>Math.min(1,Math.max(0,x))
const smooth=x=>{const t=clip(x);return t*t*(3-2*t)}
const pad=n=>String(n).padStart(2,'0')
function lines(str){
  const out=['']
  for(let word of str.toUpperCase().split(/\s+/)){
    if(!word)continue
    if(out.at(-1)&&(out.at(-1).length+word.length>=15))out.push('')
    while(word.length>15){out[out.length-1]=word.slice(0,15);word=word.slice(15);out.push('')}
    out[out.length-1]=(out.at(-1)+' '+word).trim()
  }
  return out
}
export function matrix(a,hand){
  const signs=names.map(signature)
  const pixels=new Float32Array(2048),old=pixels.slice(),target=pixels.slice()
  let key='',start=0,last=-Infinity,idleTime=0,lastTick=-1,prev=-1,stable=-1,hoverAt=0,held=-1
  let selection='',browseUntil=-1,fontCtx
  function dot(x,y,v=1){if(x>=0&&x<64&&y>=0&&y<32)target[64*y+x]=v}
  function print(s,y,size=1,value=1,center=32){
    const x0=Math.round(center-(4*s.length-1)*size/2)
    for(let i=0;i<s.length;i++){
      const bits=font[s[i]]
      if(!bits)continue
      for(let r=0;r<size*5;r++)for(let c=0;c<size*3;c++){
        if(bits[Math.floor(r/size)]&(4>>Math.floor(c/size)))dot(x0+i*size*4+c,y+r,value)
      }
    }
  }
  function title(str,cy){
    if(/[^\x00-\x7F]/.test(str)){
      if(!fontCtx){
        const canvas=document.createElement('canvas');canvas.width=64;canvas.height=24
        fontCtx=canvas.getContext('2d',{willReadFrequently:true})
      }
      fontCtx.clearRect(0,0,64,24);fontCtx.textAlign='center'
      const h=str.length<=6?12:10
      fontCtx.font='bold '+h+'px "Microsoft YaHei",sans-serif'
      const rows=str.length<=6?[str]:[str.slice(0,6),str.slice(6)]
      rows.forEach((line,i)=>fontCtx.fillText(line,32,12+h*(.36+i-(rows.length-1)/2),62))
      const alpha=fontCtx.getImageData(0,0,64,24).data
      for(let i=0;i<1536;i++)if(alpha[4*i+3]>48)dot(i%64,cy-12+Math.floor(i/64),Math.min(1,alpha[4*i+3]/148))
      return
    }
    const rows=lines(str),scale=rows.length===1&&rows[0].length<=8?2:1
    rows.forEach((line,i)=>print(line,Math.round(cy-scale*2.5+(i-(rows.length-1)/2)*8),scale))
  }
  const captions=new Map()
  function caption(text,y){
    if(document.documentElement.lang==='en')return print(idleEnglish[text],y-2)
    if(!captions.has(text))captions.set(text,signature(text))
    for(const [x,row,level] of captions.get(text))dot(x,row+y-14,level)
  }
  const scenes=createScenes(dot,print,caption,shenzhenTime)
  const count=scenes.length+4
  let order=shuffle(count),index=0
  function idle(page,sec){
    if(page<2){
      const u=(sec%5.6)/5.6,lead=u*93-14
      const nickname=page===1&&document.documentElement.lang==='en'
      if(nickname)print('BAREFOOT DASHU',12)
      else for(const [x,y,v,center] of signs[page]){
        const d=center-lead
        const jump=Math.exp(-.015*d*d)
        const delta=a.reduced?0:Math.round(-1.62*jump+.34*Math.sin(center*.12-sec*1.85))
        dot(x,y+delta,v*(.83+.17*jump))
      }
      if(!a.reduced){
        const k=Math.round(lead)
        for(let i=0;i<12;i++){
          const x=k-i
          const y=Math.round(24+1.6*Math.sin(.24*x-sec*2.4))
          dot(x,y,Math.exp(-.19*i))
          if(!i){
            dot(x,y-1,.83);dot(x,y+1,.83);dot(x+1,y,.91)
            if(Math.sin(sec*9)>.23){dot(x,y-2,.39);dot(x,y+2,.39);dot(x+2,y,.42)}
          }
        }
      }
    }else if(page===2){
      print('WELCOME TO',6,1,.76)
      print('SPACE',15,2)
      const x=8+Math.round(2*Math.cos(sec*2))
      for(const [u,v] of [[x,17],[63-x,22]]){
        dot(u,v,1);dot(u-1,v,.69);dot(u+1,v,.69);dot(u,v-1,.69);dot(u,v+1,.69)
      }
    }else if(page===3){
      print('SHENZHEN',6,1,.75)
      print(shenzhenTime(),15,2)
      if(!a.reduced)dot(Math.round(sec/5.6*59)+2,28,.7)
    }else scenes[page-4](sec)
  }
  function tick(now,{loaded,side,hover,hoverSide,selected,previewSide,progress,moving,content,browsing=false}){
    const st=hand.state
    if(sourceForSlot(hover)<0)hover=-1
    if(sourceForSlot(loaded)<0)loaded=-1
    if(sourceForSlot(selected)<0){selected=-1;moving=false;browsing=false}
    if(!hasSideB(selected))previewSide='A'
    if(!hasSideB(loaded))side='A'
    if(hover!==prev){prev=hover;hoverAt=now}
    if(hover===-1||moving)stable=-1
    else if(now-hoverAt>75)stable=hover
    if(stable!==held){held=stable;hand.hoverMedia(held)}
    const selectionNow=selected+':'+previewSide+':'+st.preview
    if(selection!==selectionNow){
      browseUntil=selection&&!moving&&!st.opened?now+2000:-1
      selection=selectionNow
    }
    if(moving)browseUntil=-1
    const preview=stable>=0?stable:browsing||now<browseUntil?selected:-1
    const slot=moving&&selected>=0?selected:preview>=0?preview:loaded
    const src=sourceForSlot(slot)
    const face=slot===hover&&hoverSide?hoverSide:slot===selected&&preview>=0?previewSide:slot===loaded?side:slot===selected?previewSide:'A'
    const playing=slot===loaded&&slot>=0&&!moving&&preview<0
    const info=slot>=0?content?.(slot,face):null
    if(lastTick>=0&&key.startsWith('idle')&&slot<0){
      idleTime+=Math.max(0,now-lastTick)
      if(idleTime>=duration){
        idleTime%=duration
        if(++index===count){order=shuffle(count,order);index=0}
      }
    }
    lastTick=now
    const elapsed=idleTime*.001
    const page=order[index]
    const next=slot<0?'idle'+page:[slot,face,playing,moving,info?.label].join('|')
    const change=key!==next
    if(!change&&now-last<(now-start<390?24:a.reduced?400:76))return false
    if(change){
      old.set(pixels)
      start=key&&!a.reduced?now:now-500
      key=next
    }
    last=now;target.fill(0)
    const t=a.reduced?0:now*.001
    if(slot<0)idle(page,a.reduced?3.5:elapsed)
    else{
      const id=mediumNames[src]+' '+pad(slot-slotOffsets[src]+1)+(src===0?' '+face:'')
      const name=info?.empty?'':info?.label||info?.title||''
      if(name){
        const wide=lines(name).length>2
        if(!wide)print(id,3,1,.68)
        title(name,wide?15:18)
      }else title(id,15)
      if(playing&&src===0&&name){
        for(let x=0;x<50;x++)dot(7+x,28,x<=progress*49?1:.18)
      }else if(moving){
        for(let x=0;x<19;x++)dot(23+x,28,.12+.88*Math.max(0,Math.cos(t*7-x*.33))**4)
      }
    }
    for(let i=0;i<2048;i++){
      const x=i%64
      const reveal=(now-start-2.7*x)/189
      pixels[i]=old[i]*(1-smooth(2*reveal))+target[i]*smooth(2*reveal-1)
    }
    a.display.pixels(pixels)
    return true
  }
  return {tick}
}
