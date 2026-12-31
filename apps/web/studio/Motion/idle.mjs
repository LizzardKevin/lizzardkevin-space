// Short scenes for the 64 × 32 white matrix. All positions use LED coordinates.
const {sin,cos,PI,abs,round,floor,exp,min,max,hypot}=Math
const TAU=2*PI
const sat=x=>min(1,max(0,x))
const ease=x=>sat(x)**2*(3-2*sat(x))
const tri=x=>1-abs(2*(x-floor(x))-1)
const heart=['.##.##.','#######','#######','.#####.','..###..','...#...']
const fish=['..####....','.######..#','##.#######','.######..#','..####....']
const tinyCat=['#.....#','##...##','#######','#.#.#.#','###.###','.#####.']
const saucer=['....####....','...#....#...','..########..','##..#..#..##','..########..']
const plane=['............##','.........####.','......######..','...####.###...','#####..###....','...##.###.....','....####......','....#.........']
export function createScenes(dot,print,caption,shenzhenTime){
  const p=(x,y,v=1)=>dot(round(x),round(y),sat(v))
  function line(x,y,X,Y,v=1){
    const n=max(1,Math.ceil(max(abs(X-x),abs(Y-y))))
    for(let i=0;i<=n;i++)p(x+(X-x)*i/n,y+(Y-y)*i/n,v)
  }
  function box(x,y,w,h,v=1){
    line(x,y,x+w,y,v);line(x,y+h,x+w,y+h,v)
    line(x,y,x,y+h,v);line(x+w,y,x+w,y+h,v)
  }
  function circle(x,y,r,v=1,ry=r){
    const n=Math.ceil(8*max(r,ry))
    for(let i=0;i<n;i++)p(x+r*cos(TAU*i/n),y+ry*sin(TAU*i/n),v)
  }
  function icon(data,x,y,k=1,v=1){
    for(let j=0;j<data.length;j++)for(let i=0;i<data[j].length;i++){
      if(data[j][i]!=='.')for(let b=0;b<k;b++)for(let a=0;a<k;a++)p(x+i*k+a,y+j*k+b,v)
    }
  }
  function star(x,y,s=1,v=1){
    line(x-s,y,x+s,y,v*.73);line(x,y-s,x,y+s,v*.73);p(x,y,v)
  }
  function night(t,count=18){
    for(let i=0;i<count;i++)p((i*17+3)%64,(i*i*11+6*i)%31,.25+.55*(.5+.5*sin(2.8*t+i)))
  }
  // Punch lines are revealed inside the scene instead of replacing it entirely.
  const scenes=[
    t=>{ // eye contact
      const blink=abs(sin(1.81*t))<.15
      for(const x of [18,44]){
        if(blink){line(x-7,9,x+7,9);continue}
        circle(x,9,8,1,6)
        const gaze=x+4*sin(t*2.1)
        for(let j=-2;j<=2;j++)line(gaze-1,9+j,gaze+1,9+j)
      }
      caption(t<2.45?'你看我':'我也看你',23)
    },
    t=>{ // afternoon match
      const x=5+53*tri(t*.47),y=3+24*tri(.21+t*.78)
      for(let i=2;i<31;i+=4)p(32,i,.35)
      for(const u of [3,60]){
        const goal=round(15+(y-15)*(1-abs(x-u)/75))
        line(u,goal-3,u,goal+3);line(u+1,goal-3,u+1,goal+3)
      }
      box(x-1,y-1,2,2)
    },
    t=>{
      const x=-9+t*14.6
      caption(t<2.42?'我没摸鱼':'鱼摸的我',8)
      icon(fish,53-x,19+sin(t*4)*1.7,2)
      for(let n=0;n<4;n++)circle((40-x-n*11+128)%64,27-((t*7+n*5)%11),1,.48)
    },
    t=>{ // pearl beneath the waves
      for(let x=0;x<64;x++)for(let n=0;n<4;n++){
        const y=11+3*n+5*sin(.14*x+1.9*t+.65*n)+2*cos(.29*x-t)
        p(x,y,1-n*.19)
      }
      circle(44+7*cos(t),7+2*sin(t*3),3)
    },
    t=>{ // coffee steadily disappears
      box(15,12,24,14);line(11,28,46,28)
      line(40,14,45,14);line(45,14,45,21);line(45,21,40,21)
      for(let y=14+floor(ease((t-.6)/3.6)*12);y<26;y++)line(16,y,38,y,.63)
      for(let k=0;k<3;k++)for(let j=0;j<9;j++)p(20+k*7+sin(t*4+j*.7),10-j,(1-j*.08)*(1-.7*ease(t-3.4)))
      if(t>3.6)print('Z',7,1,1,51)
    },
    t=>{ // insomnia at the coffee machine
      caption(t<2.5?'说好早睡':'咖啡没睡',10)
      for(const u of [25,39]){
        if(t<2.5)line(u-3,23,u+3,23)
        else{circle(u,23,4);line(u,22,u,24)}
      }
      const x=10+round(3*cos(t*5));star(x,23);star(63-x,23)
    },
    t=>{ // vinyl
      for(const r of [3,8,10,12])circle(26,15,r,r===12?1:.55)
      p(26,15)
      for(let i=4;i<12;i++){
        const u=t*2.28+.04*i
        p(26+i*cos(u),15+i*sin(u))
      }
      circle(49,5,2);line(48,6,44,18);line(44,18,36,22);box(34,20,3,3)
    },
    t=>{
      caption('这张唱片',8)
      if(t>2.15)caption('有点圆滑',23)
      else{const x=7+t*22;circle(x,23,5);p(x+2*cos(6*t),23+2*sin(6*t))}
    },
    t=>{ // Shenzhen skyline
      const buildings=[[2,15,5],[10,10,6],[19,17,4],[26,7,6],[35,12,4],[42,4,6],[51,15,4],[58,9,4]]
      for(const [x,y,w] of buildings){
        box(x,y,w,24-y,.73)
        for(let q=y+2;q<23;q+=3)p(x+2,q,.29+.61*(.5+.5*cos(q+t+x)))
      }
      line(45,0,45,4);p(45,0,t%1<.6?1:.1)
      line(0,28,63,28,.45)
      for(let k=0;k<4;k++)box(17*t-k*9-8,25,7,2)
    },
    t=>{ // paper plane
      const v=t/5.6
      for(let j=0;j<62;j++){
        const a=v-j*.009
        if(a<0)continue
        const x=2+50*a+8*sin(a*TAU),y=18+9*sin(TAU*a+.4)
        if(j===0)icon(plane,x-4,y-5)
        else if(j%6<3)p(x-3,y,.94-j*.014)
      }
    },
    t=>{
      caption('灵感来了',8)
      if(t<2.4){
        box(27,17,9,12);p(34,24)
        if(sin(t*12)>0){line(22,20,24,22);line(39,22,41,20)}
      }else caption('是外卖',23)
    },
    t=>{ // cellular starburst
      const u=t/5.6
      for(let i=0;i<52;i++){
        const a=i*2.39996+t*.63
        const r=1+((i*.463+u)%1)**2*32
        p(31.5+r*cos(a),15.5+r*.59*sin(a),.35+.65*r/32)
      }
    },
    t=>{ // one pixel runs off
      caption('少了一个',8)
      for(let j=0;j<3;j++)for(let i=0;i<9;i++)if(i!==5||j!==1)p(12+4*i,18+j*4,.82)
      const x=32+21*ease(t/4)
      star(x,22-4*abs(sin(4*t)),1)
    },
    t=>{ // cat nap
      icon(tinyCat,17,9+round(sin(3*t)),3)
      for(let j=0;j<3;j++){
        const v=(t*.46+j/3)%1
        print('Z',round(15-13*v),1,1-v*.68,42+10*v)
      }
    },
    t=>{
      caption(t<2.65?'请勿投喂':'除了薯条',8)
      for(let i=0;i<7;i++)line(25+2*i,18+round(1.7*cos(t*5+i)),25+2*i,23)
      box(23,23,16,6);icon(heart,28,23)
    },
    t=>{ // ripples
      for(let i=0;i<5;i++){
        const r=(i*8+t*9)%40
        circle(31,18,r,1-r/42,r*.32)
      }
      const h=(t*16)%16
      line(31,h,31,h+2)
    },
    t=>{ // pie chart becomes a pizza
      caption('我会画饼',7)
      const a=TAU*ease(t/2.6)
      for(let i=0;i<a;i+=.05)p(31+12*cos(i),22+7*sin(i))
      if(t>2.55){
        for(let i=0;i<6;i++)line(31,22,31+12*cos(i*PI/3+t),22+7*sin(i*PI/3+t),.65)
        for(let i=0;i<6;i++)p(31+7*cos(i*PI/3+t+.5),22+4*sin(i*PI/3+t+.5))
      }
    },
    t=>{ // three-dimensional wire cube
      const pts=[]
      for(let i=0;i<8;i++){
        const x=i&1?1:-1,y=i&2?1:-1,z=i&4?1:-1
        const u=x*cos(t)-z*sin(t),v=x*sin(t)+z*cos(t)
        pts.push([31+u*11,15+8*(y*cos(t*.62)+v*sin(t*.62))])
      }
      for(let i=0;i<8;i++)for(const b of [1,2,4])if(!(i&b))line(...pts[i],...pts[i|b],b===4?.58:1)
    },
    t=>{
      caption('就改一处',8)
      const text=['FINAL','FINAL 2','FINAL 2 OK','FINAL 2 OK 7'][min(3,floor(t*.77))]
      print(text,21,1);if(t%1<.6)line(34+2*text.length,21,34+2*text.length,25)
    },
    t=>{ // magnetic tape
      box(10,5,43,22);box(14,9,35,12,.43)
      for(const x of [22,41]){
        circle(x,15,5)
        for(let q=0;q<3;q++)line(x,15,x+3*cos(t*4+q*TAU/3),15+3*sin(t*4+q*TAU/3))
      }
      line(20,24,43,24,.68)
    },
    t=>{ // geostationary visitor
      night(t)
      const x=round(32+21*cos(t*1.75)),y=8+2*sin(3.5*t)
      icon(saucer,x-6,y)
      if(t>1.15&&t<4.55){
        line(x-2,y+5,x-7,28,.36);line(x+2,y+5,x+7,28,.36)
        icon(tinyCat,x-3,23-9*ease((t-1.25)/3))
      }
    },
    t=>{
      caption('猫呢',8)
      if(t>1.9)caption('出差去了',23)
      else icon(tinyCat,18+t*12,17,2)
    },
    t=>{ // raindrops water a sprout
      for(let i=0;i<18;i++){
        const y=(i*17+t*21)%26
        line((i*23)%64,y,(i*23)%64,y+2,.46*(1-ease(t-3.2)))
      }
      const h=18*ease((t-.7)/3.75)
      line(7,28,55,28,.52);line(32,27,32,27-h)
      if(h>2){circle(32-h*.27,26-h,h*.27,1,h*.15);circle(32+h*.25,30-h,h*.25,1,h*.14)}
    },
    t=>{
      caption('今天种树',8)
      if(t<2.1){line(32,28,32,22);circle(32,20,4);p(34,18+sin(t*7))}
      else caption('明天乘凉',23)
    },
    t=>{ // orbital transit
      night(t,13)
      const rot=.25*sin(t)
      for(let i=0;i<TAU;i+=.027){
        const x=24*cos(i),y=4*sin(i)
        p(32+x*cos(rot)-y*sin(rot),15+x*sin(rot)+y*cos(rot),.58)
      }
      circle(32,15,10);star(32+24*cos(2*t)*cos(rot)-4*sin(2*t)*sin(rot),15+24*cos(2*t)*sin(rot)+4*sin(2*t)*cos(rot),1)
    },
    t=>{
      caption('有点心动',8)
      const beats=abs(sin(t*3))
      for(let x=1;x<63;x++){
        const d=x-(t*24)%64
        p(x,23+6*sin(d*1.16)*exp(-.095*d*d),.8)
      }
      if(beats>.58)icon(heart,28,19)
    },
    t=>{ // hands off the snooze button
      circle(31,17,11)
      const [h,m,s]=shenzhenTime().split(':').map(Number)
      const hour=TAU*((h%12)+m/60)/12,minute=TAU*(m+s/60)/60
      line(31,17,31+6*sin(hour),17-6*cos(hour))
      line(31,17,31+9*sin(minute),17-9*cos(minute),.77)
      p(31+9*sin(TAU*s/60),17-9*cos(TAU*s/60),.68)
      const k=round(sin(t*16))
      line(19,7+k,24,3+k);line(38,3-k,43,7-k)
      line(24,26,21,29);line(38,26,41,29)
    },
    t=>{
      caption('闹钟响了',8)
      if(t<2.55)print('Z Z Z',21,1,.82,32+sin(4*t)*4)
      else caption('我装没电',23)
    },
    t=>{ // an impossible staircase
      const k=t*3.5
      for(let i=-1;i<=9;i++){
        const x=8*(i-(k%1)),y=26-i*2.4
        line(x,y,x+8,y,.72);line(x+8,y,x+8,y-2.4,.72)
      }
      const y=11-5*abs(sin(k*PI))
      box(29,y-4,5,5)
    },
    t=>{
      caption('我有点卡',8)
      if(t>2.38)caption('是张好卡',23)
      else{
        const x=22+t*5
        box(x,16,10,13);for(let i=0;i<3;i++)line(x+2+2*i,16,x+2+2*i,20)
      }
    },
    t=>{ // fireworks
      for(let i=0;i<4;i++){
        const phase=(t*.51+i*.25)%1,r=15*phase**.7
        const x=[16,46,30,51][i],y=[11,16,19,9][i]
        for(let j=0;j<14;j++){
          const a=j*TAU/14+.41*i
          p(x+1.28*r*cos(a),y+r*sin(a)+5*phase**2,1-phase**2)
        }
      }
    },
    t=>{
      caption('我在待机',8)
      if(t>1.86)caption('机在等你',23)
      else for(let i=0;i<3;i++)p(28+4*i,23-3*max(0,sin(t*6-i)))
    },
    t=>{ // A spout opens into an umbrella.
      const x=28+4*sin(t),y=20+sin(3*t)
      for(let u=0;u<TAU;u+=.08)p(x+14*cos(u),y+6*sin(u))
      p(x-8,y-2);line(x-12,y+1,x-6,y+1,.63)
      for(const k of [-1,1])line(x+13,y,x+20,y+k*(4+2*sin(4*t)))
      for(let i=0;i<14;i++){
        const z=(t*.76+i/14)%1
        for(const k of [-1,1])p(x-3+k*12*z*z,y-6-33*z*(1-z)-4*z,1-.59*z)
      }
      for(let i=0;i<64;i++)p(i,27+1.2*sin(i*.38+4*t),.6)
    },
    t=>{
      caption(t<2.15?'有空吗':'我有太空',8)
      const a=2*t
      circle(31,23,6)
      for(let i=0;i<TAU;i+=.06)p(31+15*cos(i),23+2*sin(i)+3*cos(i),.63)
      star(31+15*cos(a),23+2*sin(a)+3*cos(a))
    },
    t=>{ // A two-stage launch
      const y=16-18*ease((t-1.2)/3.6)
      const x=31+(t<1.2?round(.7*sin(t*21)):0)
      night(t,13)
      icon(['...#...','..###..','.##.##.','.##.##.','.#####.','#######','#.###.#'],x-6,y-9,2)
      for(let i=-2;i<=2;i++)line(x+i,y+6,x+i,y+9+sin(t*13+i)*2+3*ease(t-1.1),.78)
      for(let i=0;i<8;i++){
        const v=(i+t*1.45)%4
        circle(31+(i%2?1:-1)*(v*4+4),28+cos(i),2+v*.84,1-v*.23)
      }
    },
    t=>{ // drifting bell and tentacles
      const x=32+14*sin(.82*t),y=12+3*cos(t*3.2),r=9+1.4*cos(t*3.2)
      for(let i=0;i<PI;i+=.065)p(x+r*cos(i),y-8*sin(i))
      for(let i=-r;i<=r;i++)p(x+i,y+sin(i*1.25))
      for(let n=-2;n<=2;n++)for(let j=0;j<12+2*cos(n*2);j++)p(x+n*3+sin(j*.57-t*4+n),y+1+j,1-j*.052)
      for(let i=1;i<=3;i++)circle(i*16+(i===2?21:-9),29-(t*5+7*i)%27,1,.56)
    },
    t=>{
      caption(t<2.45?'慢点开':'我在爬',8)
      const x=5+7*t
      circle(x,22,5);circle(x,22,2,.76)
      line(x-5,27,x+10,27);line(x+10,27,x+10,21)
      for(const a of [-1,1])line(x+10,21,x+10+2*a+sin(4*t),18)
      for(let j=0;j<6;j++)p(x-8-3*j,27,.58-.08*j)
    },
    t=>{ // beacon across the harbour
      const a=.85*sin(t*1.8)
      for(const s of [-1,1])line(15,9,63,9+16*a+s*5,.48)
      box(11,7,6,5);line(12,6,14,4);line(14,4,16,6)
      line(12,12,9,25);line(16,12,19,25);star(15,9)
      for(let i=0;i<64;i++)p(i,26+sin(i*.39+4*t),.75)
      const x=37+t*2
      line(x,17,x,24);line(x,17,x+6,22);line(x-4,24,x+7,24)
    },
    t=>{ // double helix
      for(let x=3;x<=60;x++){
        const a=.24*x-t*2
        if(x%4===0)line(x,15-9*sin(a),x,15+9*sin(a),.28)
        for(const side of [-1,1])p(x,15+side*9*sin(a),.74+.26*side*cos(a))
      }
    },
    t=>{
      caption(t<2.6?'怕黑吗':'我有背光',8)
      const v=t<2.6?.5:1
      circle(31,21,5,v);line(29,26,33,26,v);line(30,28,32,28,v)
      for(let i=0;i<10;i++){
        const a=TAU*i/10
        if(sin(a)>.45)continue
        const r=8+3*(.5+.5*cos(6*t+i))
        line(31+7*cos(a),21+7*sin(a),31+r*cos(a),21+r*sin(a),v)
      }
    },
    t=>{ // Newton's cradle
      line(11,3,51,3)
      for(let i=-2;i<=2;i++){
        const a=i===-2?min(0,sin(4*t)):i===2?max(0,sin(4*t)):0
        const x=31+i*7,X=x+16*sin(a),Y=3+16*cos(a)
        line(x,3,X,Y,.65);circle(X,Y,3)
      }
    },
    t=>{ // seed clock
      line(14,29,17,15,.74)
      for(let j=0;j<18;j++){
        const a=j*2.4,u=ease((t-.14*j)/3.1)
        const x=17+7*cos(a)+u*(33+j%5*2),y=14+6*sin(a)+u*(5*sin(t*3+j)-3)
        line(x,y,x-4*cos(a),y-4*sin(a),.44);star(x,y,1,1-.4*u)
      }
    },
    t=>{
      caption('快看流星',7)
      if(t>2.38)caption('刚刚那颗',23)
      else{
        for(let j=0;j<14;j++)p(71-t*38+j,15+t*7-j*.19,1-j/14)
        for(let i=0;i<6;i++)p(4+11*i,17+(i*7)%13,.65)
      }
    },
    t=>{ // single stroke house sketch, then the chimney wakes up
      const path=[[8,27],[8,15],[22,4],[37,15],[37,27],[8,27],[19,27],[19,19],[25,19],[25,27],[47,27],[47,14],[37,6],[22,4]]
      const step=t*3.8
      for(let i=0;i<min(step,path.length-1);i++){
        const [x,y]=path[i],[X,Y]=path[i+1],v=sat(step-i)
        line(x,y,x+v*(X-x),y+v*(Y-y))
        if(v<1)star(x+v*(X-x),y+v*(Y-y))
      }
      if(t>3.25){box(34,3,4,4);for(let i=0;i<3;i++)p(39+i*4,3+2*sin(i+4*t),.75)}
      line(3,28,57,28,.28)
    },
    t=>{ // A never-ending ink line
      for(let i=0;i<166;i++){
        const a=t*2-i*.038
        p(31+24*sin(a),15+11*sin(2*a+.38*sin(t)),1-i/205)
      }
      star(31+24*sin(t*2),15+11*sin(4*t+.38*sin(t)),2)
    },
    t=>{
      const x=round(13+38*ease((t-.6)/3.7))
      caption(t<2.46?'有信号吗':'有点想你',8)
      for(let i=0;i<7;i++){
        const h=2+round(6*exp(-((x-(13+i*6))**2)/80))
        line(13+i*6,25-h,13+i*6,26)
      }
    },
    t=>{ // roller coaster
      const y=x=>18+6*sin(.19*x)-3*cos(.32*x)-6*exp(-((x-18)**2)/84)
      for(let x=0;x<64;x++){p(x,y(x));if(x%6===2)line(x,y(x)+1,x,30,.31)}
      for(let i=0;i<4;i++){
        const x=t*14-i*5
        box(x-1,y(x)-4,3,2)
        p(x,y(x)-5)
      }
    },
    t=>{
      caption(t<2.55?'面煮好了':'面面相觑',8)
      for(const x of [17,46]){
        line(x-9,20,x+9,20)
        for(let j=0;j<PI;j+=.08)p(x+9*cos(j),20+7*sin(j))
        line(x-4,28,x+4,28)
        for(let j=-1;j<=1;j++)p(x+j*4+sin(j+5*t),17+cos(j+5*t),.78)
        for(const j of [-1,1])p(x+3*j+(x<30?1:-1),23)
      }
    },
    t=>{ // a turntable of orbiting hoops
      for(let ring=0;ring<9;ring++){
        const a=ring*TAU/9+t
        const scale=.68+.27*sin(a)
        const x=32+18*cos(a),y=15+6*sin(a)
        circle(x,y,6*scale,scale,8*scale)
      }
    },
    t=>{
      caption(t<2.1?'风有多大':'看我发型',7)
      line(31,23,31,29);line(27,30,35,30)
      for(let i=-4;i<=4;i++){
        const x=31+i*2+7*sin(t*3+i*.14)
        line(31,24,x,18+abs(i),.63);circle(x,17+abs(i),2)
      }
    },
    t=>{ // linked gears
      for(const [x,dir] of [[22,1],[41,-1]]){
        circle(x,15,3)
        for(let j=0;j<160;j++){
          const a=TAU*j/160,r=8+(cos(10*(a+t*dir)+PI*(dir+1)/2)>.1?2:0)
          p(x+r*cos(a),15+r*sin(a))
        }
        for(let j=0;j<3;j++){const a=j*TAU/3-t*dir;line(x+3*cos(a),15+3*sin(a),x+8*cos(a),15+8*sin(a),.63)}
      }
    },
    t=>{ // eclipse with a ring of fire
      night(t,15)
      const offset=17*cos(t*.56)
      for(let y=-11;y<=11;y++)for(let x=-11;x<=11;x++){
        const r=hypot(x,y)
        if(r<=11&&hypot(x-offset,y)>9.8)p(31+x,15+y,r>9.5?1:.69)
      }
      star(31+11*cos(t*2),15+11*sin(t*2),1)
    },
    t=>{
      caption('正在加载',8)
      if(t<3.2){
        box(8,20,47,6)
        for(let x=10;x<10+43*ease(t/2);x+=2)line(x,22,x,24)
      }else caption('我的耐心',23)
    },
    t=>{ // pixel loom
      for(let y=3;y<30;y+=3)for(let x=3;x<62;x+=3){
        const a=.46*x+.24*y+t*3
        p(x+sin(a),y+cos(a),.2+.8*(.5+.5*sin(a+sin(.36*y-t))))
      }
    },
    t=>{ // over-ear cans
      for(let j=0;j<PI;j+=.05)p(31+16*cos(j),17-13*sin(j))
      for(const d of [-1,1]){
        box(28+15*d,16,6,11);line(31+11*d,18,31+11*d,25)
        for(let i=0;i<3;i++){
          const h=2+round(3*abs(sin(t*6+i)))
          line(31+d*(21+3*i),22-h,31+d*(21+3*i),22+h,.9-i*.2)
        }
      }
    },
    t=>{
      caption(t<2.4?'摘下耳机':'还有蝉鸣',8)
      for(let i=0;i<46;i++){
        const f=t<2.4?sin(i*.54+t*5):sin(i*2.32-t*9)*max(0,cos(.46*i+3*t))
        p(9+i,23+4*f)
      }
    },
    t=>{ // bouncing footprints
      for(let i=0;i<8;i++){
        const v=t*1.88-i
        if(v<0||v>4.6)continue
        const x=5+i*7,y=15+6*(i%2?1:-1),s=1-v/4.8
        circle(x,y,2,s,3);p(x-1,y+1,s)
        for(let j=0;j<3;j++)p(x+4,y-2+2*j,s)
      }
    },
    t=>{
      caption(t<2.6?'穿鞋了吗':'问错树了',8)
      for(const x of [11,35]){
        const y=19+2*sin(5*t+x)
        line(x,y,x,y+6);line(x,y,x+6,y);line(x+6,y,x+12,y+4)
        line(x+12,y+4,x+16,y+4);line(x+16,y+4,x+16,y+7);line(x,y+7,x+16,y+7)
      }
    },
    t=>{ // sunset on the bay
      const h=7+18*ease(t/5.6)
      for(let y=0;y<18;y++)for(let x=19;x<45;x++)if(hypot(x-32,y-h)<10&&y%3!==2)p(x,y,.92)
      line(1,18,62,18,.72)
      for(let i=0;i<6;i++){
        const x=32+4*sin(t*4-i*1.7),r=10-i
        line(x-r,20+2*i,x+r,20+2*i,1-i*.12)
      }
      for(const x of [12,48]){
        const y=6+3*cos(t*.8+x)
        for(const j of [-1,1])line(x,y,x+j*3,y+2*sin(t*4+x))
      }
    },
    t=>{
      caption(t<2.5?'今天加班':'月亮值班',7)
      for(let i=0;i<5;i++)p(5+i*12,18+(i*5)%11,.46+.4*sin(t*3+i))
      const x=24+t*3
      for(let y=-5;y<=5;y++)for(let j=-5;j<=5;j++)if(hypot(j,y)<5.6&&hypot(j-3,y+2)>5.2)p(x+j,23+y)
    }
  ]
  return scenes
}
