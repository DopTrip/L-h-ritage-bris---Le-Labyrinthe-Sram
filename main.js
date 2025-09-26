// main.js - Assassin Maze with sprites
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const cols = 30, rows = 20;
const cell = 32;
canvas.width = cols * cell;
canvas.height = rows * cell;

const start = {x:0,y:0};
const goal = {x:cols-1,y:rows-1};

// load sprites
const SPR = {};
const imagesToLoad = [
  ['assassin','assassin.png'],
  ['guard','guard.png'],
  ['trap_spike','trap_spike.png'],
  ['trap_rune','trap_rune.png'],
  ['trap_skull','trap_skull.png'],
  ['artifact','artifact.png'],
  ['floor','floor_tile.png'],
  ['wall','wall_tile.png']
];

let loaded = 0;
for(const [key,src] of imagesToLoad){
  const img = new Image();
  img.src = src;
  img.onload = ()=>{ loaded++; if(loaded===imagesToLoad.length) init(); };
  SPR[key]=img;
}

// grid
function Cell(x,y){ this.x=x; this.y=y; this.walls={N:true,E:true,S:true,W:true}; this.visited=false; }
const grid = [];
for(let y=0;y<rows;y++) for(let x=0;x<cols;x++) grid.push(new Cell(x,y));
function idx(x,y){ if(x<0||y<0||x>=cols||y>=rows) return -1; return y*cols + x; }

// DFS maze gen with extra openings for loops
function genMaze(){
  const stack=[]; let current = grid[0]; current.visited=true;
  while(true){
    const neighbors=[]; const {x,y}=current;
    const check=(nx,ny,dir)=>{ const i=idx(nx,ny); if(i>=0 && !grid[i].visited) neighbors.push({cell:grid[i],dir}); };
    check(x,y-1,'N'); check(x+1,y,'E'); check(x,y+1,'S'); check(x-1,y,'W');
    if(neighbors.length>0){
      const n = neighbors[Math.floor(Math.random()*neighbors.length)];
      if(n.dir==='N'){ current.walls.N=false; n.cell.walls.S=false; }
      if(n.dir==='S'){ current.walls.S=false; n.cell.walls.N=false; }
      if(n.dir==='E'){ current.walls.E=false; n.cell.walls.W=false; }
      if(n.dir==='W'){ current.walls.W=false; n.cell.walls.E=false; }
      stack.push(current); current = n.cell; current.visited=true;
    } else if(stack.length>0){ current = stack.pop(); } else break;
  }
  // open some extra walls for loops
  for(let i=0;i<Math.floor(cols*rows*0.08);i++){
    const rx=Math.floor(Math.random()*cols), ry=Math.floor(Math.random()*rows);
    const c = grid[idx(rx,ry)]; const dirs=['N','E','S','W']; const d=dirs[Math.floor(Math.random()*dirs.length)];
    const nx = rx + (d==='E'?1:d==='W'?-1:0); const ny = ry + (d==='S'?1:d==='N'?-1:0);
    const oi = idx(nx,ny); if(oi<0) continue;
    if((rx===start.x&&ry===start.y)||(nx===start.x&&ny===start.y)) continue;
    if((rx===goal.x&&ry===goal.y)||(nx===goal.x&&ny===goal.y)) continue;
    c.walls[d]=false;
    if(d==='N') grid[oi].walls.S=false; if(d==='S') grid[oi].walls.N=false; if(d==='E') grid[oi].walls.W=false; if(d==='W') grid[oi].walls.E=false;
  }
}
genMaze();

// traps - visible varied types
const traps = new Map(); // key = idx, value = type
const trapCount = Math.floor(cols*rows*0.12);
const trapTypes = ['trap_spike','trap_rune','trap_skull'];
while(traps.size < trapCount){
  const x = Math.floor(Math.random()*cols), y = Math.floor(Math.random()*rows);
  if((x===start.x&&y===start.y)||(x===goal.x&&y===goal.y)) continue;
  traps.set(idx(x,y), trapTypes[Math.floor(Math.random()*trapTypes.length)]);
}

// player
const player = {x:start.x,y:start.y,hp:3,stealth:false,stealthUntil:0,stealthCooldownUntil:0};
let gameOver=false;

// timer 80s
let totalTime = 80; let timeLeft = totalTime;
const hpSpan = document.getElementById('hp');
const timerSpan = document.getElementById('timer');
const overlay = document.getElementById('overlay');
const msgBox = document.getElementById('msg');
function formatTime(s){ const m=Math.floor(s/60); const sec=s%60; return (m<10?'0'+m:m)+':'+(sec<10?'0'+sec:sec); }
timerSpan.textContent = formatTime(timeLeft);

// guards (patrols)
class Guard {
  constructor(path, loop, speed){
    this.path = path; this.loop = loop; this.speed = speed;
    this.pos = {x:path[0].x, y:path[0].y}; this.i=0; this.forward=true; this.timer=0;
  }
  step(dt){
    if(this.path.length<2) return;
    let next = this.forward? this.i+1 : this.i-1;
    if(next<0 || next>=this.path.length){
      if(this.loop){ this.i = 0; next = 1; this.forward = true; }
      else { this.forward = !this.forward; next = this.forward? this.i+1 : this.i-1; }
    }
    const a = this.path[this.i], b = this.path[next];
    const segLen = Math.hypot(b.x-a.x, b.y-a.y);
    if(segLen===0){ this.i = next; return; }
    const segDur = segLen / this.speed;
    this.timer += dt;
    let t = Math.min(1, this.timer / segDur);
    this.pos.x = a.x + (b.x-a.x)*t; this.pos.y = a.y + (b.y-a.y)*t;
    if(t>=1){ this.timer = 0; this.i = next; }
  }
  draw(ctx){
    const px = this.pos.x*cell + cell/2, py = this.pos.y*cell + cell/2;
    ctx.drawImage(SPR.guard, px - SPR.guard.width/2, py - SPR.guard.height/2);
  }
}

const guards = [];
function buildGuards(){
  const candidates = [];
  for(const c of grid){
    const open = Object.keys(c.walls).filter(d=>!c.walls[d]);
    if(open.length>=1) candidates.push(c);
  }
  for(let k=0;k<6;k++){
    const a = candidates[Math.floor(Math.random()*candidates.length)];
    const path = [{x:a.x,y:a.y}]; let cur = a; const len = 3 + Math.floor(Math.random()*5);
    for(let i=0;i<len;i++){
      const opens = [];
      for(const d of ['N','E','S','W']){
        if(!cur.walls[d]){
          const nx = cur.x + (d==='E'?1:d==='W'?-1:0);
          const ny = cur.y + (d==='S'?1:d==='N'?-1:0);
          const ni = idx(nx,ny);
          if(ni>=0) opens.push(grid[ni]);
        }
      }
      if(opens.length===0) break;
      const next = opens[Math.floor(Math.random()*opens.length)];
      path.push({x:next.x,y:next.y}); cur = next;
    }
    const loop = Math.random()<0.5;
    guards.push(new Guard(path, loop, 0.35 + Math.random()*0.35));
  }
}
buildGuards();

function canMove(px,py,dir){
  const i = idx(px,py); if(i<0) return false;
  const c = grid[i];
  if(dir==='up') return !c.walls.N;
  if(dir==='down') return !c.walls.S;
  if(dir==='left') return !c.walls.W;
  if(dir==='right') return !c.walls.E;
}

// input
window.addEventListener('keydown', e=>{

document.addEventListener('keydown', (e) => {
    if (e.key === 'm' || e.key === 'M') {
        showMiniMap = !showMiniMap;
    }
});

  if(gameOver) return;
  const now = Date.now();
  if(e.key==='ArrowUp' || e.key==='z') tryMove('up');
  if(e.key==='ArrowDown' || e.key==='s') tryMove('down');
  if(e.key==='ArrowLeft' || e.key==='q') tryMove('left');
  if(e.key==='ArrowRight' || e.key==='d') tryMove('right');
  if(e.code==='Space'){
    if(now > player.stealthCooldownUntil){
      player.stealth = true;
      player.stealthUntil = now + 3000; // 3s active
      player.stealthCooldownUntil = now + 10000; // 10s cooldown
      setTimeout(() => { player.stealth = false; }, 3000);
    }
  }
});

function tryMove(dir){
  let nx = player.x, ny = player.y;
  if(dir==='up'){ if(!canMove(player.x,player.y,'up')) return; ny--; }
  if(dir==='down'){ if(!canMove(player.x,player.y,'down')) return; ny++; }
  if(dir==='left'){ if(!canMove(player.x,player.y,'left')) return; nx--; }
  if(dir==='right'){ if(!canMove(player.x,player.y,'right')) return; nx++; }
  player.x = nx; player.y = ny; onStep(); updateUI();
}

function onStep(){
  const i = idx(player.x,player.y);
  if(traps.has(i)){
    if(!player.stealth){
      player.hp -= 1;
      // visual feedback
      statusFlash('Touché par un piège !');
      if(player.hp <= 0){ showMessage('Tu as été neutralisé — Respawn'); player.hp = 3; respawn(); }
    }
  }
  // guards collision
  for(const g of guards){
    const dx = Math.abs(g.pos.x - player.x), dy = Math.abs(g.pos.y - player.y);
    if(dx < 0.6 && dy < 0.6){
      if(!player.stealth){
        player.hp -= 1; statusFlash('Repéré !');
        if(player.hp <= 0){ showMessage('Tu as été repéré — Respawn'); player.hp=3; respawn(); }
      }
    }
  }
  if(player.x === goal.x && player.y === goal.y){
    gameOver = true;
    const score = Math.max(0, timeLeft) * player.hp;
    showMessage('Artefact récupéré ! Score: ' + score);
  }
}

function respawn(){ player.x = start.x; player.y = start.y; }

// draw
function draw(){
  // floor: tile repeat
  for(let y=0;y<rows;y++){
    for(let x=0;x<cols;x++){
      ctx.drawImage(SPR.floor, x*cell, y*cell, cell, cell);
    }
  }
  // walls: draw dark rectangles where walls exist
  ctx.fillStyle = '#111117';
  for(const c of grid){
    const x = c.x*cell, y = c.y*cell;
    const w = 4;
    if(c.walls.N) ctx.fillRect(x, y, cell, w);
    if(c.walls.S) ctx.fillRect(x, y+cell-w, cell, w);
    if(c.walls.W) ctx.fillRect(x, y, w, cell);
    if(c.walls.E) ctx.fillRect(x+cell-w, y, w, cell);
  }
  // traps
  for(const [key, t] of traps){
    const tx = (key % cols) * cell, ty = Math.floor(key/cols) * cell;
    ctx.drawImage(SPR[t], tx + (cell-SPR.trap_spike.width)/2, ty + (cell-SPR.trap_spike.height)/2, SPR.trap_spike.width, SPR.trap_spike.height);
  }
  // artifact
  ctx.drawImage(SPR.artifact, goal.x*cell + (cell-SPR.artifact.width)/2, goal.y*cell + (cell-SPR.artifact.height)/2, SPR.artifact.width, SPR.artifact.height);
  // guards
  for(const g of guards) g.draw(ctx);
  // player
  const px = player.x*cell + cell/2, py = player.y*cell + cell/2;
  ctx.drawImage(SPR.assassin, px - SPR.assassin.width/2, py - SPR.assassin.height/2);
  // stealth overlay
  if(player.stealth){
    ctx.fillStyle = 'rgba(120,200,255,0.12)'; ctx.beginPath(); ctx.ellipse(px,py,cell*0.9,cell*0.9,0,0,Math.PI*2); ctx.fill();
  }
}

function statusFlash(text){
  const old = document.getElementById('hud').innerHTML;
  document.getElementById('hud').style.boxShadow = '0 0 18px rgba(200,60,60,0.6)';
  setTimeout(()=>{ document.getElementById('hud').style.boxShadow='none'; }, 300);
  // show small status text briefly
  const s = document.createElement('div'); s.textContent = text; s.style.position='absolute'; s.style.left='50%'; s.style.top='8px'; s.style.transform='translateX(-50%)'; s.style.padding='6px 10px'; s.style.background='rgba(0,0,0,0.6)'; s.style.borderRadius='6px'; document.body.appendChild(s);
  setTimeout(()=>s.remove(),700);
}

// game loop
let last = performance.now();
function loop(ts){
  const now = performance.now(); const dt = (now - last)/1000; last = now;
  for(const g of guards) g.step(dt);
  draw(); requestAnimationFrame(loop);
}

function updateUI(){ document.getElementById('hp').textContent = player.hp; document.getElementById('timer').textContent = formatTime(timeLeft); }

let tickLast = Date.now();
function tick(){
  if(gameOver) return;
  const now = Date.now(); if(now - tickLast >= 1000){ timeLeft = Math.max(0, timeLeft - Math.floor((now-tickLast)/1000)); tickLast = now; if(timeLeft<=0){ showMessage('Temps écoulé — Tu as perdu'); gameOver=true; } updateUI(); }
  requestAnimationFrame(tick);
}

function showMessage(txt){ document.getElementById('msg').innerHTML = '<div style="text-align:center">'+txt+'<div class="small">(recharger pour rejouer)</div></div>'; overlay.classList.remove('hidden'); }

// kickstart
updateUI(); loop(); tick();

// Torch radial gradient overlay
const gradient = ctx.createRadialGradient(
    player.x - startX*tileSize, player.y - startY*tileSize, 50,
    player.x - startX*tileSize, player.y - startY*tileSize, 300
);
gradient.addColorStop(0, 'rgba(255,255,200,0.8)');
gradient.addColorStop(1, 'rgba(0,0,0,0.95)');
ctx.fillStyle = gradient;
ctx.fillRect(0, 0, 640, 640);
if (showMiniMap) drawMiniMap();