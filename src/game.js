import * as THREE from "three";

const $ = (id) => document.getElementById(id);
const JOBS = [
  ["농부","🌾","#77b86b"],["나무꾼","🪓","#a8794f"],["요리사","🍳","#e9a56e"],
  ["광부","⛏️","#8297a5"],["어부","🎣","#5ca8bd"],["건축가","🔨","#d4a65f"],
  ["전사","⚔️","#c77c78"],["의사","⚕️","#e7a6b5"],["상인","🪙","#d8bd67"],["마법사","✨","#9d86cf"]
];
const BOSSES = [
  {at:1000,name:"슬라임 보스",kind:"slime",hp:100,color:0x73d7a1,scale:1.0,reward:"마법의 분수"},
  {at:3000,name:"숲의 골렘",kind:"golem",hp:260,color:0x8a9b69,scale:1.45,reward:"고대 숲"},
  {at:5000,name:"바다 괴물",kind:"sea",hp:420,color:0x559bb8,scale:1.7,reward:"산호 항구"},
  {at:10000,name:"드래곤",kind:"dragon",hp:800,color:0xd77a69,scale:2.0,reward:"하늘 성채"},
  {at:30000,name:"최종 보스",kind:"final",hp:1600,color:0x76649c,scale:2.5,reward:"왕국의 왕좌"}
];
const STAGES = [
  {at:0,name:"작은 무인도",radius:5.2},
  {at:25,name:"숲과 농장",radius:6.3},
  {at:100,name:"작은 마을",radius:7.5},
  {at:500,name:"성벽 도시",radius:9},
  {at:1500,name:"대형 항구",radius:10.5},
  {at:5000,name:"섬들의 왕국",radius:12.5}
];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fmt=(n)=>Math.floor(n).toLocaleString("ko-KR");
let state = loadState();
let paused=false, weatherIndex=0, elapsed=0, lastTime=0, toastTimer=0, bannerTimer=0;
let boss=null, bossIndex=0, bossMesh=null, bossHp=0, bossMax=0, bossAttack=0;
let resources=state.resources, population=state.subscribers;
let stageIndex=0, stageRadius=5.2, visibleCount=0, spawnFlash=0;
let seasonIndex=0, dayClock=0, weatherNames=["맑음","비","눈","폭풍"], weatherIcons=["☀️","🌧️","❄️","⛈️"];
let scene,camera,renderer,clock,worldGroup,islandGroup,water,skyLight,ambient,hemi;
let instancedBody,instancedHead,bodyDummy=new THREE.Object3D(),headDummy=new THREE.Object3D();
let villagers=[], bodyColors=[], headColors=[];
let trees=[], buildings=[], crops=[], clouds=[];
const MAX_RENDERED=850;
const bodyGeo=new THREE.CapsuleGeometry(.105,.22,3,6);
const headGeo=new THREE.SphereGeometry(.105,8,6);
const bodyMat=new THREE.MeshStandardMaterial({roughness:.88});
const headMat=new THREE.MeshStandardMaterial({roughness:.8});
const colors=JOBS.map(j=>new THREE.Color(j[2]));
const palettes=[0xf3b8a8,0xf4d28e,0xb6d9c4,0xb6c9ed,0xd6b9e8,0xe7c6a7];
const clock3=new THREE.Clock();

function loadState(){
  try{
    const s=JSON.parse(localStorage.getItem("followerIslandSave")||"{}");
    return {subscribers:clamp(Number(s.subscribers)||0,0,10000000),resources:{wood: s.resources?.wood??20,stone:s.resources?.stone??15,iron:s.resources?.iron??5,food:s.resources?.food??20,gold:s.resources?.gold??0,gems:s.resources?.gems??0},buildings:s.buildings||{house:0,farm:0,tower:0},defeated:s.defeated||[],stage:s.stage||0};
  }catch{return {subscribers:0,resources:{wood:20,stone:15,iron:5,food:20,gold:0,gems:0},buildings:{house:0,farm:0,tower:0},defeated:[],stage:0};}
}
function saveState(){state.subscribers=population;state.resources=resources;state.stage=stageIndex;localStorage.setItem("followerIslandSave",JSON.stringify(state));}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2400);}
function init(){
  scene=new THREE.Scene();scene.background=new THREE.Color(0xc9e9eb);scene.fog=new THREE.Fog(0xc9e9eb,22,48);
  camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.1,100);camera.position.set(13,13,17);camera.lookAt(0,0,0);
  renderer=new THREE.WebGLRenderer({canvas:$("world"),antialias:innerWidth>700,alpha:false,powerPreference:"high-performance"});
  renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<700?1.25:1.7));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=innerWidth>700;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
  hemi=new THREE.HemisphereLight(0xe9fbff,0x759b78,2.1);scene.add(hemi);
  skyLight=new THREE.DirectionalLight(0xfff1d9,2.5);skyLight.position.set(-8,14,8);skyLight.castShadow=innerWidth>700;skyLight.shadow.mapSize.set(1024,1024);scene.add(skyLight);
  ambient=new THREE.AmbientLight(0xffffff,.28);scene.add(ambient);
  worldGroup=new THREE.Group();scene.add(worldGroup);islandGroup=new THREE.Group();worldGroup.add(islandGroup);
  createWater();buildIsland();createVillagers();createClouds();setupControls();checkStage();checkBosses();updateUI();$("loading").style.opacity="0";setTimeout(()=>$("loading").remove(),550);
  window.addEventListener("resize",onResize);renderer.setAnimationLoop(animate);
}
function mat(color,roughness=.9){return new THREE.MeshStandardMaterial({color,roughness});}
function addMesh(parent,geo,material,x,y,z,sx=1,sy=1,sz=1){const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function createWater(){
  const geo=new THREE.CircleGeometry(40,64),m=new THREE.Mesh(geo,mat(0x79c9d0,.35));m.rotation.x=-Math.PI/2;m.position.y=-.62;scene.add(m);water=m;
  const ring=addMesh(scene,new THREE.TorusGeometry(11,.12,6,80),mat(0xa6ded7));ring.rotation.x=Math.PI/2;ring.position.y=-.24;
}
function buildIsland(){
  islandGroup.clear();trees=[];buildings=[];crops=[];
  const radius=STAGES[stageIndex].radius;stageRadius=radius;
  const ground=addMesh(islandGroup,new THREE.CylinderGeometry(radius,radius*.88,.95,48,1),mat(0xd8bd91),0,-.05,0);ground.position.y=-.18;
  addMesh(islandGroup,new THREE.CylinderGeometry(radius*.99,radius*.91,.16,48),mat(stageIndex>=1?0x83c77f:0x9ed18a),0,.39,0);
  const shore=addMesh(islandGroup,new THREE.TorusGeometry(radius*.96,.16,6,80),mat(0xf3dbad));shore.rotation.x=Math.PI/2;shore.position.y=.31;
  // paths and central plaza
  const plaza=addMesh(islandGroup,new THREE.CylinderGeometry(1.45,1.45,.07,32),mat(0xe8d7b9),0,.49,0);
  for(let i=0;i<8;i++){let a=i*Math.PI/4;const path=addMesh(islandGroup,new THREE.BoxGeometry(.18,.035,radius*.72),mat(0xd8c49e),Math.cos(a)*radius*.34,.49,Math.sin(a)*radius*.34);path.rotation.y=-a;}
  // central town hall
  createHouse(0,.5,0,1.0,0xe9d5b5);
  // decorative forest
  const treeCount=stageIndex===0?5:stageIndex===1?13:stageIndex===2?18:25;
  for(let i=0;i<treeCount;i++){const a=i*2.399,r=radius*(.54+((i*17)%31)/100);const x=Math.cos(a)*r,z=Math.sin(a)*r;if(Math.hypot(x,z)<2.4)continue;createTree(x,z,.75+((i*13)%7)/10);}
  // homes and farms evolve with island
  const homeCount=[0,2,5,9,13,18][stageIndex];
  for(let i=0;i<homeCount;i++){const a=i*2.4,r=2.7+(i%3)*.9;createHouse(Math.cos(a)*r,.5,Math.sin(a)*r,.55+(i%2)*.12,[0xf1c9a9,0xc5d9c3,0xd1c6e8][i%3]);}
  if(stageIndex>=1){for(let i=0;i<4+stageIndex*2;i++){let a=i*2.1,r=radius*.4;createCropPatch(Math.cos(a)*r,Math.sin(a)*r);}}
  if(stageIndex>=3){for(let i=0;i<Math.max(5,stageIndex*3);i++){let a=i*Math.PI*2/Math.max(5,stageIndex*3),r=radius*.88;addMesh(islandGroup,new THREE.BoxGeometry(.32,.9,.32),mat(0xd2c6ae),Math.cos(a)*r,.7,Math.sin(a)*r);}}
  if(stageIndex>=4){for(let i=0;i<6;i++){let a=i*Math.PI/3;const dock=addMesh(islandGroup,new THREE.BoxGeometry(1.2,.12,.55),mat(0xb98a60),Math.cos(a)*(radius+.6),.05,Math.sin(a)*(radius+.6));dock.rotation.y=-a;}}
  // a few rocks and flowers
  for(let i=0;i<18;i++){let a=i*2.4,r=radius*(.5+((i*7)%40)/100);addMesh(islandGroup,new THREE.DodecahedronGeometry(.12+((i%3)*.04),0),mat(i%2?0xb1b7a0:0xe6d8ba),Math.cos(a)*r,.48,Math.sin(a)*r);}
  if(stageIndex>=5){const extra=addMesh(islandGroup,new THREE.CylinderGeometry(2.2,2.6,.5,32),mat(0xb6d5a4),radius+4,-.05,0);extra.position.y=-.05;createHouse(radius+4,.3,0,1.4,0xe8d4ad);}
  updateVillagerTargets();
}
function createHouse(x,y,z,s,color){
  const g=new THREE.Group();g.position.set(x,y,z);islandGroup.add(g);
  addMesh(g,new THREE.BoxGeometry(1.05*s,.72*s,.9*s),mat(color),0,.42*s,0);
  const roof=addMesh(g,new THREE.ConeGeometry(.82*s, .58*s,4),mat(0x9b7770),0,1.02*s,0);roof.rotation.y=Math.PI/4;
  addMesh(g,new THREE.BoxGeometry(.2*s,.38*s,.035),mat(0x789a8d),.18*s,.2*s,.46*s);
  buildings.push(g);return g;
}
function createTree(x,z,s){
  const g=new THREE.Group();g.position.set(x,.48,z);islandGroup.add(g);
  addMesh(g,new THREE.CylinderGeometry(.09*s,.14*s,.55*s,6),mat(0x99724f),0,.27*s,0);
  addMesh(g,new THREE.SphereGeometry(.48*s,9,7),mat([0x78b982,0x8fc98d,0x6eae7d][Math.floor((x+z+30)%3)]),0,.75*s,0);
  trees.push({mesh:g,grow:Math.random()});return g;
}
function createCropPatch(x,z){
  const g=new THREE.Group();g.position.set(x,.49,z);islandGroup.add(g);
  addMesh(g,new THREE.BoxGeometry(1.1,.06,.7),mat(0x9b7955),0,0,0);
  for(let i=0;i<6;i++){let xx=(i%3-.95)*.3,zz=(Math.floor(i/3)-.5)*.24;const sprout=addMesh(g,new THREE.ConeGeometry(.07,.25,5),mat(0x80bd6e),xx,.12,zz);crops.push({mesh:sprout,phase:Math.random()});}
}
function createVillagers(){
  instancedBody=new THREE.InstancedMesh(bodyGeo,bodyMat,MAX_RENDERED);instancedHead=new THREE.InstancedMesh(headGeo,headMat,MAX_RENDERED);
  instancedBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage);instancedHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  instancedBody.castShadow=instancedHead.castShadow=false;scene.add(instancedBody,instancedHead);
  for(let i=0;i<MAX_RENDERED;i++){const job=i%JOBS.length;instancedBody.setColorAt(i,colors[job]);instancedHead.setColorAt(i,new THREE.Color(palettes[i%palettes.length]));}
  instancedBody.instanceColor.needsUpdate=true;instancedHead.instanceColor.needsUpdate=true;
  resizeVillagers();
}
function resizeVillagers(){
  visibleCount=Math.min(population,MAX_RENDERED);villagers.length=visibleCount;
  for(let i=0;i<visibleCount;i++){
    if(!villagers[i]){const a=Math.random()*Math.PI*2,r=Math.random()*stageRadius*.7;villagers[i]={x:Math.cos(a)*r,z:Math.sin(a)*r,tx:0,tz:0,phase:Math.random()*6.28,speed:.45+Math.random()*.35,job:i%JOBS.length,action:0};}
    const v=villagers[i];if(!v.tx&&!v.tz)pickTarget(v);
  }
  instancedBody.count=visibleCount;instancedHead.count=visibleCount;
}
function pickTarget(v){
  const a=Math.random()*Math.PI*2,r=Math.random()*stageRadius*.72;v.tx=Math.cos(a)*r;v.tz=Math.sin(a)*r;v.action=Math.random()*6;
}
function updateVillagerTargets(){for(const v of villagers)pickTarget(v);}
function createClouds(){for(let i=0;i<7;i++){let g=new THREE.Group();for(let j=0;j<3;j++)addMesh(g,new THREE.SphereGeometry(.5,8,6),mat(0xffffff),j*.55,.0,0,1.2,.75,1);g.position.set((Math.random()-.5)*28,7+Math.random()*3,(Math.random()-.5)*22);scene.add(g);clouds.push(g);}}
function setupControls(){
  $("applyBtn").onclick=()=>setPopulation(Number($("subscriberInput").value));
  $("plusBtn").onclick=()=>setPopulation(population+1);
  $("subscriberInput").addEventListener("keydown",e=>{if(e.key==="Enter")setPopulation(Number(e.target.value));});
  $("pauseBtn").onclick=()=>{paused=!paused;$("pauseBtn").textContent=paused?"▶ 계속":"Ⅱ 일시정지";toast(paused?"섬의 시간이 멈췄어요.":"다시 움직이기 시작했어요.");};
  $("weatherBtn").onclick=()=>{weatherIndex=(weatherIndex+1)%weatherNames.length;applyWeather();};
  $("resetBtn").onclick=()=>{if(confirm("저장된 구독자, 자원, 건설, 보스 진행을 모두 초기화할까요?")){localStorage.removeItem("followerIslandSave");location.reload();}};
  document.querySelectorAll(".build-btn").forEach(b=>b.onclick=()=>build(b.dataset.build));
}
function setPopulation(n){
  n=Math.floor(clamp(Number(n)||0,0,10000000));const old=population;if(n===old){toast("이미 같은 구독자 수예요.");return;}
  population=n;state.subscribers=n;resizeVillagers();$("subscriberInput").value=n;checkStage();checkBosses();updateUI();saveState();
  if(n>old){spawnFlash=1;toast(`새 주민 ${fmt(n-old)}명이 섬에 합류했어요!`);}else toast(`주민 수가 ${fmt(n)}명으로 조정됐어요.`);
}
function checkStage(){
  let next=0;for(let i=0;i<STAGES.length;i++)if(population>=STAGES[i].at)next=i;
  if(next!==stageIndex){stageIndex=next;buildIsland();resizeVillagers();camera.position.multiplyScalar(1.06);toast(`섬이 확장됐어요 · ${STAGES[stageIndex].name}`);$("tipText").textContent=`새로운 모습의 ${STAGES[stageIndex].name}이 열렸어요!`;}
}
function checkBosses(){
  for(let i=0;i<BOSSES.length;i++){const b=BOSSES[i];if(population>=b.at&&!state.defeated.includes(i)&&(!boss||boss.index!==i)){if(i>=bossIndex){spawnBoss(i);bossIndex=i+1;}break;}}
}
function spawnBoss(index){
  const data=BOSSES[index];boss={...data,index};bossHp=bossMax=data.hp;bossAttack=0;
  if(bossMesh)scene.remove(bossMesh);bossMesh=new THREE.Group();bossMesh.position.set(0,.65,0);scene.add(bossMesh);
  const core=addMesh(bossMesh,new THREE.SphereGeometry(.8,18,14),mat(data.color),0,.9,0,data.scale,data.scale,data.scale);
  if(data.kind==="golem"){for(let i=0;i<4;i++)addMesh(bossMesh,new THREE.BoxGeometry(.35,.8,.35),mat(0x687d55),(i<2?-1:1)*.75,.4,(i%2?-.5:.5),data.scale,data.scale,data.scale);}
  else if(data.kind==="dragon"){const wingMat=mat(0x9d625b);for(let side of [-1,1]){const wing=addMesh(bossMesh,new THREE.ConeGeometry(.7,1.5,3),wingMat,side*1.0,1.5,0,1,1,.35);wing.rotation.z=side*.7;}}
  else if(data.kind==="sea"){for(let i=0;i<5;i++)addMesh(bossMesh,new THREE.ConeGeometry(.18,.9,5),mat(0x397c9c),Math.cos(i*1.25)*.75,.1,Math.sin(i*1.25)*.75);}
  else {for(let side of [-1,1])addMesh(bossMesh,new THREE.SphereGeometry(.13,8,6),mat(0xffffff),side*.28,1.05,.68);}
  const ring=addMesh(bossMesh,new THREE.TorusGeometry(1.2,.05,6,32),mat(0xf5d18a),0,.08,0);ring.rotation.x=Math.PI/2;
  $("bossBanner").classList.remove("hidden");$("bannerText").textContent=data.name;bannerTimer=3.2;
  $("bossHealthWrap").classList.remove("hidden");toast(`${data.name}이(가) 섬에 나타났어요!`);
}
function defeatBoss(){
  if(!boss)return;const defeated=boss.index;state.defeated.push(defeated);
  const reward=[{wood:30,gold:10},{stone:50,iron:20},{food:80,gems:5},{gold:100,gems:15},{wood:200,stone:200,iron:100,gold:300,gems:50}][defeated];
  Object.entries(reward).forEach(([k,v])=>resources[k]+=v);
  if(bossMesh){const p=bossMesh.position.clone();scene.remove(bossMesh);const burst=new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),mat(0xffe29b));burst.position.copy(p);scene.add(burst);setTimeout(()=>scene.remove(burst),900);}
  toast(`보스 처치! 보상 획득 · ${boss.reward} 해금`);$("tipText").textContent=`${boss.reward}이(가) 해금됐어요!`;
  boss=null;bossMesh=null;$("bossHealthWrap").classList.add("hidden");$("bossStatus").textContent="처치 완료";saveState();updateUI();
}
function build(type){
  const costs={house:{wood:15,stone:5},farm:{wood:10,stone:8},tower:{wood:20,iron:5}}[type];if(!costs)return;
  for(const [k,v] of Object.entries(costs)){if(resources[k]<v){toast("자원이 부족해요. 주민 활동을 기다려 주세요.");return;}}
  for(const [k,v] of Object.entries(costs))resources[k]-=v;state.buildings[type]++;
  const a=(state.buildings.house+state.buildings.farm+state.buildings.tower)*2.4,r=stageRadius*.48,x=Math.cos(a)*r,z=Math.sin(a)*r;
  if(type==="house")createHouse(x,.5,z,.68,0xf0cba8);
  if(type==="farm")createCropPatch(x,z);
  if(type==="tower"){const tower=addMesh(islandGroup,new THREE.CylinderGeometry(.25,.42,1.7,8),mat(0xb5a68d),x,1.35,z);addMesh(islandGroup,new THREE.ConeGeometry(.48,.55,8),mat(0x8c9c83),x,2.45,z);}
  toast(`${{house:"집",farm:"농장",tower:"감시탑"}[type]} 건설 완료!`);updateUI();saveState();
}
function applyWeather(){
  $("weather").textContent=weatherNames[weatherIndex];$("weatherIcon").textContent=weatherIcons[weatherIndex];
  scene.fog.color.set(weatherIndex===1?0xb4c9cc:weatherIndex===2?0xe0e9ed:weatherIndex===3?0x879ca7:0xc9e9eb);
  hemi.intensity=weatherIndex===3?1.2:weatherIndex===1?1.55:2.1;skyLight.intensity=weatherIndex===3?1.0:weatherIndex===1?1.6:2.5;
}
function updateUI(){
  $("subs").textContent=fmt(population);$("people").textContent=fmt(population);$("stage").textContent=`${stageIndex+1} / 6`;
  $("subscriberInput").value=population;
  const threshold=STAGES[Math.min(stageIndex+1,STAGES.length-1)].at,base=STAGES[stageIndex].at;
  $("stageProgressText").textContent=`${fmt(population)} / ${fmt(threshold)}`;$("stageProgress").style.width=`${clamp((population-base)/(threshold-base||1)*100,0,100)}%`;
  for(const k of ["wood","stone","iron","food","gold","gems"])$(k).textContent=fmt(resources[k]);
  const counts=JOBS.map(()=>0);for(let i=0;i<population;i++)counts[i%JOBS.length]++;
  $("jobs").innerHTML=JOBS.map((j,i)=>`<div class="job"><span>${j[0]}</span><b>${fmt(counts[i])}</b></div>`).join("");
  const next=BOSSES.find((b,i)=>!state.defeated.includes(i)&&population<b.at);
  if(next){$("bossName").textContent=next.name;$("bossNext").textContent=`${fmt(next.at)}명에서 등장 · ${fmt(next.at-population)}명 남음`;$("bossProgress").style.width=`${clamp(population/next.at*100,0,100)}%`;}
  else{$("bossName").textContent="모든 보스 처치 완료";$("bossNext").textContent="섬의 평화를 지켜냈어요!";$("bossProgress").style.width="100%";}
  if(boss){$("bossStatus").textContent="전투 중";$("bossHealthName").textContent=boss.name;$("bossHealthText").textContent=`${Math.ceil(bossHp/bossMax*100)}%`;$("bossHealth").style.width=`${bossHp/bossMax*100}%`;}
  else if(!next)$("bossStatus").textContent="평화";else $("bossStatus").textContent="대기 중";
}
function animate(now){
  const dt=Math.min((now-lastTime)/1000||0,.05);lastTime=now;if(!paused){elapsed+=dt;dayClock=(dayClock+dt*.018)%1;simulate(dt);}
  renderer.render(scene,camera);
}
function simulate(dt){
  // Resident population is exact in the simulation; only a capped representative crowd is drawn.
  for(let i=0;i<visibleCount;i++){
    const v=villagers[i];v.phase+=dt*5;
    let dx=v.tx-v.x,dz=v.tz-v.z,d=Math.hypot(dx,dz);if(d<.16)pickTarget(v);else{const step=Math.min(d,v.speed*dt);v.x+=dx/d*step;v.z+=dz/d*step;}
    const bob=Math.sin(v.phase)*.035,scale=1+(v.job===6?.08:0);
    bodyDummy.position.set(v.x,.55+bob,v.z);bodyDummy.rotation.set(0,Math.atan2(dx,dz),0);bodyDummy.scale.set(scale,scale,scale);bodyDummy.updateMatrix();instancedBody.setMatrixAt(i,bodyDummy.matrix);
    headDummy.position.set(v.x,.79+bob,v.z);headDummy.scale.setScalar(1);headDummy.updateMatrix();instancedHead.setMatrixAt(i,headDummy.matrix);
  }
  instancedBody.instanceMatrix.needsUpdate=true;instancedHead.instanceMatrix.needsUpdate=true;
  // Abstract job simulation scales with actual residents, not rendered crowd.
  if(Math.floor(elapsed)%4===0&&Math.floor(elapsed)!==Math.floor(elapsed-dt)){
    const factor=Math.max(1,Math.floor(population/10));
    resources.wood+=Math.floor(factor*.22);resources.food+=Math.floor(factor*.25);resources.stone+=Math.floor(factor*.12);resources.iron+=Math.floor(factor*.035);resources.gold+=Math.floor(factor*.012);
    if(state.buildings.farm)resources.food+=state.buildings.farm*2;
    if(state.buildings.tower)resources.iron+=state.buildings.tower;
    if(boss){const warriors=Math.floor(population*.1);bossHp-=Math.max(1,warriors*.08);if(bossHp<=0)defeatBoss();}
    updateUI();saveState();
  }
  if(boss&&bossMesh){bossAttack+=dt;bossMesh.position.y=.65+Math.sin(elapsed*2)*.17;bossMesh.rotation.y+=dt*.35;if(bossAttack>2.5){bossAttack=0;const shake=.18;camera.position.x+=Math.random()*shake-shake/2;}}
  if(bannerTimer>0){bannerTimer-=dt;if(bannerTimer<=0)$("bossBanner").classList.add("hidden");}
  clouds.forEach((c,i)=>{c.position.x+=dt*(.08+i*.008);if(c.position.x>18)c.position.x=-18;});
  trees.forEach((t,i)=>{t.grow+=dt*.0008;t.mesh.scale.y=1+Math.sin(elapsed*.1+i)*.012;});
  crops.forEach((c,i)=>{c.mesh.scale.y=.7+.3*(.5+.5*Math.sin(elapsed*.3+c.phase));});
  const night=dayClock>.5? (dayClock-.5)*2:(.5-dayClock)*2;
  skyLight.intensity=(weatherIndex===0?2.5:1.4)-night*.9;scene.background.setHSL(.52,.38,.82-night*.2);
  $("clock").textContent=`${dayClock<.5?"낮":"밤"} · ${["봄","여름","가을","겨울"][Math.floor(elapsed/90)%4]}`;
  if(Math.floor(elapsed)%60===0&&Math.floor(elapsed)!==Math.floor(elapsed-dt)){seasonIndex=(seasonIndex+1)%4;}
  if(spawnFlash>0)spawnFlash=Math.max(0,spawnFlash-dt);
}
function onResize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<700?1.25:1.7));}
init();
