import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const half=Math.PI/2, both=[-1,1]
const finish=(name,color,roughness=.6,metalness=0)=>new T.MeshStandardMaterial({name,color,roughness,metalness})
function print(name,w,h,draw){
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const c=canvas.getContext('2d')
 const type=(text,x,y,size,color,align='left',font='"SPACE Ink", sans-serif')=>{
    c.font='400 '+size+'px '+font
    c.textAlign=align;c.fillStyle=color;c.fillText(text,x,y)
 }
 draw(c,type)
 const map=new T.CanvasTexture(canvas)
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
 return new T.MeshBasicMaterial({name,map,toneMapped:false})
}

// Construct in millimetres. Bake the scale and offsets into the geometry so
// sampling points and moving the whole object use the same metre coordinates.
function parts(kind){
 const batches=new Map()
 function add(g,m,x,y,z){
    g.translate(x,y,z)
    if(!batches.has(m))batches.set(m,[])
    batches.get(m).push(g.index?g.toNonIndexed():g)
 }
 function box(m,x,y,z,w,h,d,r=0,n=r>1?3:1){
    add(r?new RoundedBoxGeometry(w,h,d,n,r):new T.BoxGeometry(w,h,d),m,x,y,z)
 }
 function panel(m,x,y,z,w,d){
    add(new T.PlaneGeometry(w,d).rotateX(-half),m,x,y,z)
 }
 function round(m,x,y,z,w,h,d,r,b=.3,front=false){
    const s=new T.Shape()
    const a=w/2-r,t=d/2-r
    for(let i=0;i<4;i++)s.absarc(i===0||i===3?a:-a,i<2?t:-t,r-b,i*half,(i+1)*half,false)
    s.closePath()
    const g=new T.ExtrudeGeometry(s,{depth:h-2*b,curveSegments:4,bevelSegments:2,bevelThickness:b,bevelSize:b})
    if(front)add(g,m,x,y,z-h/2+b)
    else add(g.rotateX(-half),m,x,y-h/2+b,z)
 }
 function disk(m,x,y,z,r,h,n=32){
    add(new T.CylinderGeometry(r,r,h,n),m,x,y,z)
 }
 function button(m,x,y,z,r,h,b=.43){
    const profile=[[r,-h/2],[r,h/2-b],[r-.29*b,h/2-.29*b],[r-b,h/2],[r-2*b,h/2]]
    add(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),36),m,x,y,z)
    add(new T.CircleGeometry(r-2*b,36).rotateX(-half),m,x,y+h/2,z)
 }
 function socket(x,y,z,steel,dark,contact){
    // Rounded lip, dark cavity and the centred tongue are separate surfaces.
    round(steel,x,y,z-.375,9.6,.54,3.98,1.97,.085,true)
    round(dark,x,y,z-.162,8.84,.19,3.28,1.63,.055,true)
    box(contact,x,y,z-.07,6.34,.76,.14,.065)
 }
 function complete(){
    const root=new T.Group()
    root.name='Archive_'+kind
    for(const [material,items] of batches){
       const geo=items.length===1?items[0]:mergeGeometries(items)
       geo.scale(.001,.001,.001)
       if(!material.map)geo.deleteAttribute('uv')
       const mesh=new T.Mesh(geo,material)
       mesh.name=root.name+'_'+material.name
       root.add(mesh)
    }
    return root
 }
 return {add,box,panel,round,disk,button,socket,complete}
}

const paper='#f7f2e4', carbon='#222930', orange='#ff6326'
function mark(c,x,y,step,color){
 c.fillStyle=color
 for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){
   const r=i*i+j*j
   if(!r||(r>=4&&r<=10))c.fillRect(x+(i+3)*step,y+(j+3)*step,.81*step,.81*step)
 }
}
function book({box,round,add,panel,disk}){
 const cloth=finish('Buckram',0x1c262c,.92)
 const leaf=finish('Ivory',0xfffaea,.87)
 const edge=finish('Signatures',0xcdbfaa,.82)
 const webbing=finish('Elastic',0xff560d,.78)
 const wire=finish('Wire',0xb9c0c2,.26,.94)
 const eye=finish('Punch',0x0b1114)
 const cover=print('Cover',816,1152,(c,type)=>{
    c.fillStyle='#253037';c.fillRect(0,0,816,1152)
    type('STUDIO',84,115,46,paper)
    c.fillRect(87,155,511,6)
    type('DEV',75,416,172,paper);type('LOG',75,604,172,paper)
    mark(c,84,736,43,orange);type('/ 26',459,1021,50,paper)
    c.fillStyle='#ffffff06'
    for(let i=0;i<1152;i+=4)c.fillRect(0,i,816,1)
    for(let i=0;i<816;i+=3)c.fillRect(i,0,1,1152)
 })
 // Covers are proud of the text block. The elastic is continuous on all four faces.
 round(cloth,0,1.5,0,124,2,170,3,.5)
 round(leaf,0,8,0,121,11,167,2,.4)
 for(let i=0;i<12;i++)box(edge,0,3+i*.89,0,121.04,.084,165)
 for(const s of both)for(let i=0;i<12;i++)box(edge,0,3+i*.89,s*83.5,118,.084,.05)
 round(cloth,0,14.5,0,124,2,170,3,.5)
 panel(cover,0,15.54,0,120,167)
 for(const s of both){
    box(webbing,43,8,85.3*s,9,15.3,1.12,.49)
    box(webbing,43,8+s*7.58,0,9,.84,171,.39)
 }
 box(webbing,-33,4.3,88,10,.4,20,.18)
 for(let i=-7;i<=7;i++){
    const z=i*10.5
    disk(eye,-54.5,15.557,z,2.08,.08,14)
    add(new T.TorusGeometry(9,.78,7,28),wire,-61.2,9.78,z)
 }
}

function drive({box,round,add,disk,panel,socket}){
 const shell=finish('Bumper',0xff5809,.75)
 const gasket=finish('Reveal',0x232731,.8)
 const hole=finish('Recess',0x080911,.9)
 const alu=finish('Silver',0xbcc2c5,.365,.74)
 const screw=finish('Steel',0x676d74,.3,.87)
 const light=new T.MeshBasicMaterial({color:0x78f9d7,name:'Activity',toneMapped:false})
 // Independent perimeter ribs wrap the metal cartridge, leaving a gap for the connector.
 round(shell,0,11.5,0,90,21,132,11,3)
 round(gasket,0,21.25,0,77,3,118,7,.7)
 round(alu,0,22.1,0,75,2.4,116,6,.7)
 for(const s of both){
    for(let i=-8;i<=8;i++){
       box(shell,s*44.9,11.5,i*6.48,3,17,3.4,1.35,1)
    }
    box(shell,s*40.4,1,0,6,2,108,.95)
    for(let i=-5;i<=5;i++){
       if(s>0&&Math.abs(i)<3)continue
       box(shell,i*6.18,11.5,s*65.9,3.5,16,3.2,1.4,1)
    }
    for(const end of both){
       disk(gasket,s*31.5,23.31,end*52,2.18,.16)
       disk(screw,s*31.5,23.47,end*52,1.87,.24)
       add(new T.CylinderGeometry(.91,.91,.09,6),hole,s*31.5,23.605,end*52)
    }
 }
 round(gasket,0,11.4,66.1,27.5,2.3,13.3,3.1,.63,true)
 socket(-2.4,11.4,67.865,alu,hole,screw)
 box(light,8,11.4,67.39,2.4,1.28,.4,.19)
 const plate=print('Anodised',624,1164,(c,type)=>{
    c.fillStyle='#c5cbd0';c.fillRect(0,0,624,1164)
    for(let i=0;i<1164;i++){
       c.fillStyle=i%2?'#ffffff14':'#0000000b';c.fillRect(0,i,624,1)
    }
    type('STUDIO',17,87,52,carbon)
    c.fillRect(21,125,580,6)
    type('DEV',2,356,187,carbon);type('LOG',2,549,187,carbon)
    c.fillStyle='#232930';c.fillRect(18,635,585,174)
    type('SSD',38,750,97,paper)
    type('2 TB',571,749,58,paper,'right')
    for(let i=0;i<73;i++){
       if((i*13)%17>12)continue
       c.fillStyle=carbon;c.fillRect(23+i*5,917,2+i%4,109)
    }
    mark(c,470,915,19,orange)
    type('DL–26    /    USB–C',21,1108,36,carbon)
 })
 panel(plate,0,23.33,0,54,101)
}

function recorder({round,box,add,panel,disk,button,socket}){
 const graphite=finish('Body',0x252931,.59,.19)
 const dark=finish('Black',0x0b0d11,.48)
 const silver=finish('Alloy',0xb9c0c5,.31,.83)
 const titanium=finish('Bezel',0x707984,.41,.79)
 const red=finish('Record',0xff3a10,.33,.22)
 const ink=finish('Padprint',0xfafaf0)
 const gold=finish('Contacts',0xae8a50,.35,.87)
 const grille=print('Grille',384,96,(c)=>{
    c.fillStyle='#7c838c';c.fillRect(0,0,384,96)
    for(let y=0;y<12;y++)for(let x=0;x<48;x++){
       c.fillStyle='#262933'
       c.beginPath();c.arc(x*8+(y%2?6:2),y*8+4,2.51,0,2*Math.PI);c.fill()
    }
 })
 round(graphite,0,11.25,14,56,20.5,126,7,2.6)
 round(dark,0,12,14,56.2,.7,126.2,7,.16)
 round(titanium,0,20.8,14,54,3.5,124,6,.78)
 round(graphite,0,22.35,14,52,2.5,122,5,.7)
 for(const s of both){
    for(const end of both)disk(dark,s*19,1,end*39,4.1,2,16)
    box(titanium,s*17,14,-49,19,17,6,2.1)
    const angle=s*.543
    const mic=(m,r,h,offset,n=32)=>{
       const g=new T.CylinderGeometry(r,r,h,n)
       g.rotateX(-half).translate(0,0,-offset).rotateY(-angle)
       add(g,m,s*8.3,15,-48)
    }
    mic(dark,6.4,13,4.4)
    mic(silver,8.05,7,10)
    mic(dark,8,14,20)
    mic(grille,8.18,12.8,20)
    for(const t of [13.5,26.5])mic(silver,8.82,1.65,t)
    for(const t of [16.6,20,23.4])mic(titanium,8.38,.5,t)
    mic(dark,7.85,.84,27.43)
    mic(grille,6.9,.78,28.12)
    for(const sign of both){
       const g=new T.BoxGeometry(.88,1.04,13.7).translate(sign*5.5,5.96,-20).rotateY(-angle)
       add(g,silver,s*8.3,15,-48)
    }
    box(dark,s*28,16,-15,1.4,5.5,19,.63)
    box(silver,s*28.8,16,-15,1.4,3.7,16,.63)
    box(dark,s*28,14,15,1.4,11.8,17,.52)
    const jack=(m,r,x)=>add(new T.CylinderGeometry(r,r,.5,28).rotateZ(half),m,s*x,14,15)
    jack(silver,4.85,28.9);jack(gold,3.12,29.14);jack(dark,2.56,29.34)
    for(let j=0;j<7;j++)box(dark,s*28.1,14,36+j*3,1,8,1.25,.48)
 }
 const lcd=print('LCD',576,552,(c,type)=>{
    const bg=c.createLinearGradient(0,0,390,551)
    bg.addColorStop(0,'#26313c');bg.addColorStop(.42,'#111923');bg.addColorStop(1,'#101620')
    c.fillStyle=bg;c.fillRect(0,0,576,552)
    const mint='#aff7e7'
    type('DEV LOG',36,110,88,paper)
    c.fillStyle=orange;c.beginPath();c.arc(485,79,19,0,Math.PI*2);c.fill()
    c.fillStyle=mint
    for(let i=0;i<81;i++){
       const height=(.12+.88*Math.abs(Math.sin(i*39.3)*Math.cos(i*.8)))*78
       c.fillRect(41+6*i,245-height,4,2*height)
    }
    type('00:12:26',36,435,82,mint)
    for(let j=0;j<2;j++)for(let i=0;i<34;i++){
       c.fillStyle=i>29-j*4?'#333940':i>25?orange:mint
       c.fillRect(42+14.3*i,474+j*20,11,10)
    }
 })
 round(dark,0,23.8,-16.5,48,1.7,46,3,.43)
 panel(lcd,0,24.68,-16.5,45,43.125)
 // Record, stop and play / pause sit above the monitor wheel.
 for(const s of both){
    disk(dark,17*s,24.4,18,6.75,1.8)
    button(titanium,17*s,25.32,18,5.86,1.2)
 }
 box(ink,-17,26,18,4.6,.23,4.6)
 add(new T.CylinderGeometry(3.16,3.16,.24,3).rotateY(half),ink,16.2,26,18)
 for(const x of [19.2,20.5])box(ink,x,26,18,.61,.24,4.5)
 disk(dark,0,24.5,18,9.75,2.1)
 button(silver,0,25.56,18,8.9,1.1)
 button(red,0,26.5,18,7.8,1.95,.7)
 disk(ink,0,27.51,18,2.42,.16)
 disk(dark,0,23.9,46,16.4,1.9,48)
 button(silver,0,24.96,46,15.6,1.1)
 button(graphite,0,25.6,46,14.9,1.24)
 disk(dark,0,26.16,46,8.9,.39)
 button(titanium,0,26.58,46,7.98,1.1,.53)
 for(const s of both){
    for(const i of [0,1])add(new T.CylinderGeometry(1.5,1.5,.24,3).rotateY(s*half),ink,s*(10.62+i*1.99),26.3,46)
    box(ink,0,26.3,46-s*12,4.1,.23,.77)
 }
 box(ink,0,26.3,34,.77,.23,4.1)
 for(let i=-6;i<=6;i++)box(dark,i*3.05,23.61,67,1.53,.64,6.4,.26)
 round(dark,0,11,77,14,.8,6.4,2.5,.21,true)
 socket(0,11,78.005,silver,dark,titanium)
}

export function makeObject(kind){
 const model=parts(kind)
 if(kind==='book')book(model)
 else if(kind==='drive')drive(model)
 else if(kind==='recorder')recorder(model)
 else throw new Error('未定义的日志载体 '+kind)
 return model.complete()
}
