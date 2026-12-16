import { SkeletalCharacter, CoverCharacter, EndingCharacter, ENDING_RIGS } from './rig.js';
import { CONFIG } from './game.js';

// Ending that reuses the in-game seven-bone rig (huihui-side.png with the gift
// in her mouth). Same pose()/draw() shape as EndingCharacter.
class SideSpriteEnding {
  constructor(image, blinkImage, placement) {
    this.character = new SkeletalCharacter(image);
    this.open = image;
    this.closed = blinkImage || image;
    this.placement = placement;
  }

  pose(time, reduced = false) {
    const blink = !reduced && time % 3.8 > 3.6;
    this.character.image = blink ? this.closed : this.open;
    // Idle breathing, head bob, wagging tail and a dangling gift.
    this.character.pose(time, 'intro', 0, .35, reduced);
  }

  draw(ctx) {
    const { x, y, width } = this.placement;
    ctx.save();
    ctx.translate(x, y - 3); ctx.scale(1, .18);
    const shadow = ctx.createRadialGradient(0, 0, 5, 0, 0, width * .45);
    shadow.addColorStop(0, '#51371b66'); shadow.addColorStop(1, '#51371b00');
    ctx.fillStyle = shadow; ctx.beginPath(); ctx.arc(0, 0, width * .45, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    this.character.draw(ctx, x, y, width);
  }
}

export class Renderer {
  constructor(canvas, image, blinkImage, bgCanvas, caughtImage, caughtBlinkImage, coverImage, coverBlinkImage, endingImages = {}) {
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d');
    this.bgCanvas=bgCanvas || null;
    this.bgCtx=bgCanvas ? bgCanvas.getContext('2d') : null;
    this.character=new SkeletalCharacter(image);
    this.coverCharacter=coverImage ? new CoverCharacter(coverImage) : null;
    this.endings={};
    for(const [key,img] of Object.entries(endingImages)) this.addEnding(key,img);
    this.endingClock=0;
    this.openEyes=image;
    this.closedEyes=blinkImage || image;
    this.caughtOpen=caughtImage || image;
    this.caughtClosed=caughtBlinkImage || blinkImage || image;
    this.coverOpen=coverImage || null;
    this.coverClosed=coverBlinkImage || coverImage || null;
    this.giftSprites={};
    this.particles=[];
    this.impulse=0;
    this.time=0;
    this.hideCharacter=false;
    this.coverGaze=0;
    this.motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced=this.motionQuery.matches;
    this.motionQuery.addEventListener('change',event=>{this.reduced=event.matches;});
    this.snow=Array.from({length:18},(_,i)=>({x:(i*137)%450,y:(i*91)%650,r:1+(i%3)*.4,s:9+(i%4)*4}));
    this.embers=Array.from({length:12},(_,i)=>({x:300+(i*29)%145,y:420+(i*47)%260,r:1.4+(i%3)*.7,s:14+(i%4)*7,p:i*1.7}));
    this.resize();
  }

  addSideEnding(key,image,blinkImage,backdrop,placement) {
    const ending=new SideSpriteEnding(image,blinkImage,placement);
    ending.backdrop=backdrop;
    this.endings[key]=ending;
  }

  addEnding(key,image,backdrop=null) {
    if(!image || !ENDING_RIGS[key]) return;
    const ending=new EndingCharacter(image,ENDING_RIGS[key]);
    ending.backdrop=backdrop;
    this.endings[key]=ending;
  }

  resize() {
    const dpr=Math.min(devicePixelRatio||1,2);
    this.canvas.width=Math.round(450*dpr);
    this.canvas.height=Math.round(800*dpr);
    this.ctx.setTransform(dpr,0,0,dpr,0,0);
    if(this.bgCanvas) {
      this.bgCanvas.width=Math.round(450*dpr);
      this.bgCanvas.height=Math.round(800*dpr);
      this.bgCtx.setTransform(dpr,0,0,dpr,0,0);
    }
  }

  burst(x,y,color='#eac879',count=18) {
    for(let i=0;i<count;i++) {
      const a=Math.random()*Math.PI*2,s=35+Math.random()*100;
      this.particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-40,life:.6+Math.random()*.7,max:1.3,color,size:2+Math.random()*4});
    }
  }

  render(game,dt) {
    if(!game.paused) this.time+=dt;
    const ctx=this.ctx,t=this.time;
    const backCtx=(this.hideCharacter && this.bgCtx) ? this.bgCtx : ctx;
    ctx.clearRect(0,0,450,800);
    if(this.bgCtx) this.bgCtx.clearRect(0,0,450,800);
    const endingKey=game.endingKey || game.state;
    const ending=this.endings[endingKey] || this.endings[game.state];
    if(ending && !this.hideCharacter) {
      this.endingClock+=dt;
      this.renderEnding(ctx,ending,game,dt);
      return;
    }
    this.endingClock=0;
    const intro=game.state==='intro';
    if(intro && this.coverCharacter && !this.hideCharacter) {
      if(!game.paused) {
        const target=Math.max(-1,Math.min(1,(game.aim.x-225)/225));
        this.coverGaze+=(target-this.coverGaze)*(1-Math.exp(-dt*6));
      }
      this.renderCover(ctx,game,t);
      return;
    }
    const x=intro?238:game.x;
    const y=intro?573:game.y;
    const width=intro?255:262;
    const visible=intro || game.actorVisible;
    const facing=intro?1:game.facing;
    const carry={x:x+82*facing,y:y-103};
    const lifting=game.state!=='intro' && game.behavior==='pickup' && game.targetGiftId!==null;
    const lift= lifting?Math.max(0,Math.min(1,(game.behaviorClock/game.pickupDuration-.65)/.35)):0;
    for(const gift of game.giftObjects) {
      if(gift.status!=='ground' || gift.y>=560)continue;
      const selected=game.active && gift.id===game.targetGiftId && ['approach','pickup'].includes(game.behavior);
      if(lifting && gift.id===game.targetGiftId && lift>0)continue;
      this.drawGift(backCtx,gift,gift.x,gift.y,selected,t);
    }
    // Soft moving shadow stays anchored to the rug.
    if(visible) {
    const caught=['tug','secure','won'].includes(game.state);
    const shake=game.state==='tug'?Math.sin(t*30)*this.impulse*4:0;
    const knotX=x+shake-28*facing;
    const knotY=y-144;
    backCtx.save();backCtx.translate(x,y-3);backCtx.scale(1,.18);
    const shadow=backCtx.createRadialGradient(0,0,5,0,0,116);shadow.addColorStop(0,'#51371b55');shadow.addColorStop(1,'#51371b00');
    backCtx.fillStyle=shadow;backCtx.beginPath();backCtx.arc(0,0,116,0,Math.PI*2);backCtx.fill();backCtx.restore();
    this.impulse=Math.max(0,this.impulse-dt*4);
    if(caught) {
      const pullX=facing>0?0:450;
      const pullY=(game.state==='tug'?345+Math.sin(t*22)*this.impulse*5:385);
      this.drawTugRope(ctx,pullX,pullY,knotX,knotY,game.state==='tug'?.03:.16,game.state==='tug'?this.impulse:0,t);
    }
    if(!this.hideCharacter) {
      const blink = t % (game.state === 'tug' ? 2.5 : 4.6) < .14 || (game.state === 'secure' && game.phaseClock < .7);
      const wince = caught && (blink || (game.state === 'tug' && this.impulse > .45) || game.state === 'secure');
      this.character.image = caught ? (wince ? this.caughtClosed : this.caughtOpen) : (blink ? this.closedEyes : this.openEyes);
      const pose=game.state==='roam'||game.state==='throw'?(['pickup','feint'].includes(game.behavior)?'intro':'roam'):game.state;
      this.character.pose(t,pose,this.impulse,(game.aim.x-225)/225,this.reduced);
      ctx.save();ctx.translate(x,0);ctx.scale(facing,1);ctx.translate(-x,0);
      this.character.draw(ctx,x+shake,y,width);
      ctx.restore();
    }
    if(caught) {
      this.drawCaughtLoop(ctx,knotX,knotY,facing,game.state==='tug'?this.impulse:0);
    }
    if(game.state==='tug' && !this.reduced) {
      this.drawStruggleFX(ctx,x+shake,y,facing,t,this.impulse);
    }
    if(game.carriedGift) {
      const bob=game.state==='tug'?Math.sin(t*17)*3:Math.sin(t*12)*4;
      ctx.save();ctx.strokeStyle='#a67843';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(x+64*facing,y-150);ctx.lineTo(carry.x,carry.y-35+bob);ctx.stroke();ctx.restore();
      this.drawGift(ctx,game.carriedGift,carry.x,carry.y+bob,false,t,1.1);
    } else if(lift>0) {
      const gift=game.giftObjects.find(item=>item.id===game.targetGiftId);
      const eased=lift*lift*(3-2*lift);
      this.drawGift(ctx,gift,gift.x+(carry.x-gift.x)*eased,gift.y+(carry.y-gift.y)*eased-Math.sin(lift*Math.PI)*22,false,t);
    }
    }
    for(const gift of game.giftObjects) {
      if(gift.status!=='ground' || gift.y<560)continue;
      if(lifting && gift.id===game.targetGiftId && lift>0)continue;
      const selected=game.active && gift.id===game.targetGiftId && ['approach','pickup'].includes(game.behavior);
      this.drawGift(ctx,gift,gift.x,gift.y,selected,t);
    }
    if(game.canThrow) {
      if(game.drag) this.drawThrowPreview(ctx,game,t);
      else this.drawReticle(ctx,game.aim.x,game.aim.y,t,.55);
    }
    if(game.state==='throw' && game.shot) {
      const p=Math.min(1,game.phaseClock/CONFIG.throwDuration);
      const ease=1-(1-p)*(1-p);
      const sx=game.shot.from.x,sy=game.shot.from.y;
      const tx=game.shot.to.x,ty=game.shot.to.y;
      const arc=Math.sin(p*Math.PI)*96;
      const lx=sx+(tx-sx)*ease,ly=sy+(ty-sy)*ease-arc;
      const open=Math.sin(Math.min(1,p*1.15)*Math.PI*.72);
      const rx=24+30*open,ry=11+14*open;
      const rot=Math.atan2(ty-sy,tx-sx)*.15+Math.sin(p*Math.PI*2)*.22;
      this.drawWhipRope(ctx,sx,sy,lx,ly,p,t);
      this.drawLassoLoop(ctx,lx,ly,rx,ry,rot,t*16+p*9,1);
    }
    if(!this.reduced) {
      ctx.save();
      for(const flake of this.snow) {
        const fy=(flake.y+t*flake.s)%620;
        if(fy<215)continue;
        ctx.globalAlpha=.45;ctx.fillStyle='#fff7d8';ctx.beginPath();ctx.arc(flake.x+Math.sin(t+flake.x)*8,fy,flake.r,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    }
    for(const p of this.particles) {
      if(!game.paused){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=120*dt;}
      ctx.save();ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.translate(p.x,p.y);ctx.rotate(p.life*4);ctx.fillRect(-p.size/2,-p.size/2,p.size,p.size*1.5);ctx.restore();
    }
    this.particles=this.particles.filter(p=>p.life>0);
  }

  renderEnding(ctx,ending,game,dt) {
    const t=this.endingClock;
    ending.pose(t,this.reduced);
    ctx.save();
    // Gentle push-in and fade from the play scene into the ending painting.
    const intro=this.reduced?1:Math.min(1,t/.7);
    const ease=1-(1-intro)**3;
    ctx.globalAlpha=ease;
    const zoom=1.04-.04*ease;
    ctx.translate(225,400);ctx.scale(zoom,zoom);ctx.translate(-225,-400);
    if(ending.backdrop) {
      const bg=ending.backdrop, k=Math.max(450/bg.width,800/bg.height);
      ctx.drawImage(bg,(450-bg.width*k)/2,(800-bg.height*k)/2,bg.width*k,bg.height*k);
    }
    ending.draw(ctx,450,800);
    ctx.restore();
    // Soft bottom shade so the result card reads cleanly without hiding the art.
    const shade=ctx.createLinearGradient(0,520,0,800);
    shade.addColorStop(0,'rgba(20,14,12,0)');shade.addColorStop(1,`rgba(20,14,12,${(.3*ease).toFixed(3)})`);
    ctx.fillStyle=shade;ctx.fillRect(0,520,450,280);
    if(!this.reduced) {
      ctx.save();
      for(const flake of this.snow) {
        const fy=(flake.y+t*flake.s*1.4)%800;
        ctx.globalAlpha=.5*ease;ctx.fillStyle='#fff7e0';
        ctx.beginPath();ctx.arc(flake.x+Math.sin(t+flake.x)*8,fy,flake.r*1.2,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    }
    for(const p of this.particles) {
      if(!game.paused){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=120*dt;}
      ctx.save();ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.translate(p.x,p.y);ctx.rotate(p.life*4);ctx.fillRect(-p.size/2,-p.size/2,p.size,p.size*1.5);ctx.restore();
    }
    this.particles=this.particles.filter(p=>p.life>0);
  }

  renderCover(ctx,game,t) {
    // Warm fireplace flicker glow on the right edge behind the character.
    const flicker=this.reduced?.14:.14+Math.sin(t*7)*.03+Math.sin(t*13)*.02;
    const glow=ctx.createRadialGradient(415,525,20,415,525,250);
    glow.addColorStop(0,`rgba(255,176,72,${flicker.toFixed(3)})`);
    glow.addColorStop(1,'rgba(255,140,40,0)');
    ctx.fillStyle=glow;ctx.fillRect(0,0,450,800);

    // Leave room above the antlers for the title, including the full sway range.
    const blink=!this.reduced && t%4.4>3.65 && t%4.4<3.80;
    this.coverCharacter.image=blink?this.coverClosed:this.coverOpen;
    this.coverCharacter.pose(t,this.coverGaze,this.reduced);
    this.coverCharacter.draw(ctx,225,824,410);

    // Arrange all 12 interactive gifts along the lower cover floor behind the bottom panel.
    for(const gift of game.giftObjects) {
      if(gift.status!=='ground')continue;
      this.drawGift(ctx,gift,gift.x,Math.max(580,gift.y+28),false,t,.86);
    }

    if(!this.reduced) {
      ctx.save();
      // Rising warm fireplace embers & golden Christmas bokeh.
      for(const e of this.embers) {
        const ey=660-((e.y+t*e.s)%300);
        const ex=e.x+Math.sin(t*2.1+e.p)*10;
        const alpha=Math.sin(((660-ey)/300)*Math.PI)*.65;
        ctx.globalAlpha=Math.max(0,alpha);
        ctx.fillStyle='#ffd98a';
        ctx.beginPath();ctx.arc(ex,ey,e.r,0,Math.PI*2);ctx.fill();
      }
      // Soft snowfall across the upper night scene.
      for(const flake of this.snow) {
        const fy=(flake.y+t*flake.s)%560;
        ctx.globalAlpha=.4;ctx.fillStyle='#fff7e0';
        ctx.beginPath();ctx.arc(flake.x+Math.sin(t+flake.x)*7,fy,flake.r,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    }
  }

  addGiftSprite(kind, image) {
    if (image) this.giftSprites[kind] = image;
  }

  drawGift(ctx,gift,x,y,highlight,time,scale=1) {
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    const sprite=gift.kind && this.giftSprites[gift.kind];
    const shadowRx=gift.kind==='rtx5090'?33:gift.kind==='matext'?22:27;
    ctx.fillStyle='#60472c28';ctx.beginPath();ctx.ellipse(0,1,shadowRx,6,0,0,Math.PI*2);ctx.fill();
    if(highlight) {
      ctx.strokeStyle='#efcc72';ctx.lineWidth=2;ctx.setLineDash([3,4]);
      ctx.beginPath();ctx.ellipse(0,2,shadowRx+5+Math.sin(time*6)*2,9,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
    }
    if(sprite) {
      const targetW=gift.kind==='rtx5090'?72:gift.kind==='matext'?38:52;
      const targetH=targetW*(sprite.height/sprite.width);
      ctx.save();
      ctx.shadowColor='#3a241444';ctx.shadowBlur=4;ctx.shadowOffsetY=2;
      ctx.drawImage(sprite,-targetW/2,-targetH,targetW,targetH);
      ctx.restore();
      if(highlight) {ctx.fillStyle='#fff2bc';ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillText('▼',0,-targetH-8-Math.sin(time*6)*2);}
      ctx.restore();
      return;
    }
    ctx.fillStyle=gift.color;ctx.strokeStyle='#765035';ctx.lineWidth=1.2;
    ctx.beginPath();ctx.roundRect(-21,-34,42,34,3);ctx.fill();ctx.stroke();
    ctx.fillStyle='#ffffff17';ctx.fillRect(-19,-31,18,28);
    ctx.fillStyle='#eccb85';ctx.fillRect(-4,-34,8,34);ctx.fillRect(-21,-20,42,6);
    ctx.fillStyle=gift.color;ctx.beginPath();ctx.roundRect(-24,-39,48,9,2);ctx.fill();ctx.stroke();
    ctx.fillStyle='#eccb85';ctx.fillRect(-4,-39,8,9);
    ctx.beginPath();ctx.moveTo(0,-38);ctx.bezierCurveTo(-25,-39,-18,-60,0,-40);ctx.bezierCurveTo(18,-60,25,-39,0,-38);ctx.fill();ctx.stroke();
    ctx.fillStyle='#fff4c3';ctx.beginPath();ctx.arc(0,-38,3,0,Math.PI*2);ctx.fill();
    if(highlight) {ctx.fillStyle='#fff2bc';ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillText('▼',0,-55-Math.sin(time*6)*2);}
    ctx.restore();
  }

  strokeBraidedRope(ctx,buildPath,width=7.5,glow=0) {
    ctx.save();
    ctx.lineCap='round';ctx.lineJoin='round';
    // Soft drop shadow for depth over the room.
    ctx.save();
    ctx.translate(0,3);
    ctx.strokeStyle='rgba(48,28,12,0.34)';ctx.lineWidth=width+3.4;
    buildPath();ctx.stroke();
    ctx.restore();
    // Optional golden tension aura during tug-of-war bursts.
    if(glow>0.05) {
      ctx.strokeStyle=`rgba(255,224,138,${(glow*.45).toFixed(3)})`;
      ctx.lineWidth=width+6.5;
      buildPath();ctx.stroke();
    }
    // Outer dark hemp outline.
    ctx.strokeStyle='#5a361a';ctx.lineWidth=width+2.6;
    buildPath();ctx.stroke();
    // Warm twisted hemp core.
    ctx.strokeStyle='#d7aa60';ctx.lineWidth=width;
    buildPath();ctx.stroke();
    // Bright upper strand sheen.
    ctx.strokeStyle='#f4db9c';ctx.lineWidth=width*.44;
    buildPath();ctx.stroke();
    // Alternating dark & light diagonal braid ticks.
    ctx.strokeStyle='#7f5126';ctx.lineWidth=width*.62;ctx.setLineDash([2.4,6.2]);
    buildPath();ctx.stroke();
    ctx.strokeStyle='#fff2ca';ctx.lineWidth=width*.32;ctx.lineDashOffset=3.1;ctx.setLineDash([2.2,6.4]);
    buildPath();ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawHondaKnot(ctx,x,y,angle=0,scale=1) {
    ctx.save();
    ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);
    // Christmas crimson ribbon wrap at the knot collar.
    ctx.fillStyle='#c42e36';ctx.strokeStyle='#5c181d';ctx.lineWidth=1.4;
    ctx.beginPath();ctx.roundRect(-7,-5,14,10,4);ctx.fill();ctx.stroke();
    // Gold knot wrap & center highlight.
    ctx.fillStyle='#eac372';ctx.strokeStyle='#5a361a';ctx.lineWidth=1.4;
    ctx.beginPath();ctx.ellipse(0,0,5.2,6.2,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle='#fff3cc';ctx.beginPath();ctx.arc(-1.2,-1.5,1.8,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }

  drawLassoLoop(ctx,x,y,rx,ry,rot,spinPhase,alpha=1) {
    ctx.save();
    ctx.globalAlpha=alpha;
    ctx.translate(x,y);ctx.rotate(rot);
    // Spinning motion-blur wind arcs around the thrown loop.
    if(!this.reduced) {
      ctx.save();
      ctx.strokeStyle='rgba(255,244,206,0.45)';ctx.lineWidth=2;ctx.lineCap='round';
      for(let i=0;i<2;i++) {
        const a=spinPhase+i*Math.PI;
        ctx.beginPath();ctx.ellipse(0,0,rx+6,ry+4,0,a,a+1.05);ctx.stroke();
      }
      ctx.restore();
    }
    this.strokeBraidedRope(ctx,()=>{ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);},6.4);
    // Honda knot sits where the main rope joins the loop.
    this.drawHondaKnot(ctx,0,ry,0,.95);
    ctx.restore();
  }

  drawWhipRope(ctx,x1,y1,x2,y2,p,time) {
    const steps=26;
    const dx=x2-x1,dy=y2-y1;
    const len=Math.hypot(dx,dy)||1;
    const nx=-dy/len,ny=dx/len;
    const sag=(1-p)*48;
    const waveAmp=(1-p*.55)*16;
    const buildPath=()=>{
      ctx.beginPath();
      for(let i=0;i<=steps;i++) {
        const u=i/steps;
        const env=Math.sin(u*Math.PI);
        const whip=this.reduced?0:Math.sin(u*11-time*22)*waveAmp*env;
        const px=x1+dx*u+nx*whip;
        const py=y1+dy*u+ny*whip+sag*env;
        if(i===0) ctx.moveTo(px,py);
        else ctx.lineTo(px,py);
      }
    };
    this.strokeBraidedRope(ctx,buildPath,7.2,0);
  }

  drawTugRope(ctx,x1,y1,x2,y2,slack,impulse,time) {
    const steps=22;
    const dx=x2-x1,dy=y2-y1;
    const len=Math.hypot(dx,dy)||1;
    const nx=-dy/len,ny=dx/len;
    const vib=this.reduced?0:Math.sin(time*48)*impulse*7;
    const buildPath=()=>{
      ctx.beginPath();
      for(let i=0;i<=steps;i++) {
        const u=i/steps;
        const env=Math.sin(u*Math.PI);
        const px=x1+dx*u+nx*vib*env;
        const py=y1+dy*u+ny*vib*env+68*slack*env;
        if(i===0) ctx.moveTo(px,py);
        else ctx.lineTo(px,py);
      }
    };
    this.strokeBraidedRope(ctx,buildPath,7.6,impulse);
  }

  drawCaughtLoop(ctx,knotX,knotY,facing,impulse) {
    ctx.save();
    ctx.translate(knotX+18*facing,knotY+10);
    ctx.rotate(-.32*facing);
    this.strokeBraidedRope(ctx,()=>{
      ctx.beginPath();ctx.ellipse(0,0,26,12,0,-.15,Math.PI*1.15);
    },5.8,impulse*.7);
    ctx.restore();
    this.drawHondaKnot(ctx,knotX,knotY,-.25*facing,.92);
  }

  drawThrowPreview(ctx,game,time) {
    const drag=game.drag;
    const sx=Math.max(70,Math.min(380,drag.startX));
    const sy=Math.max(620,Math.min(710,drag.startY));
    const tx=game.aim.x,ty=game.aim.y;
    // Spinning cowboy wind-up lasso near the swipe origin.
    this.drawLassoLoop(ctx,sx,sy-16,24,10,Math.sin(time*8)*.15,time*18,drag.ready?.95:.65);
    // Dashed parabolic arc preview toward the predicted landing spot.
    ctx.save();
    const dots=12;
    for(let i=1;i<dots;i++) {
      const u=i/dots;
      const ease=1-(1-u)*(1-u);
      const px=sx+(tx-sx)*ease;
      const py=sy-16+(ty-(sy-16))*ease-Math.sin(u*Math.PI)*96;
      ctx.fillStyle=drag.ready?'rgba(255,232,158,0.88)':'rgba(255,244,218,0.45)';
      ctx.beginPath();ctx.arc(px,py,drag.ready?3.1:2.2,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
    this.drawReticle(ctx,tx,ty,time,drag.ready?1:.45,drag.ready);
  }

  drawStruggleFX(ctx,x,y,facing,time,impulse) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(facing,1);
    const pulse=Math.sin(time*14)*2.5+impulse*3;
    // Two flying comic sweat drops near the hood/face matching reference art.
    ctx.fillStyle='#eef7ff';ctx.strokeStyle='#4e6275';ctx.lineWidth=1.4;
    for(const [dx,dy,rot,sc] of [[86,-198,-.45,1],[94,-184,-.15,.85]]) {
      ctx.save();ctx.translate(dx+pulse*.7,dy-pulse*.4);ctx.rotate(rot);ctx.scale(sc,sc);
      ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(8,-4,10,0);ctx.quadraticCurveTo(8,4,0,0);ctx.fill();ctx.stroke();
      ctx.restore();
    }
    // Short anime tremble lines around rump, back and front leg.
    ctx.strokeStyle='#5a4435bb';ctx.lineWidth=1.5;ctx.lineCap='round';
    const j=Math.sin(time*26)*1.5;
    for(const [x1,y1,cx,cy,x2,y2] of [
      [-95,-118,-101,-102,-96,-85],
      [-103,-114,-108,-102,-104,-90],
      [-55,-166,-44,-175,-33,-183],
      [62,-62,67,-54,63,-46],
    ]) {
      ctx.beginPath();ctx.moveTo(x1+j,y1);ctx.quadraticCurveTo(cx+j,cy,x2+j,y2);ctx.stroke();
    }
    ctx.restore();
  }

  drawReticle(ctx,x,y,time,alpha=1,ready=false) {
    ctx.save();
    ctx.globalAlpha=alpha;
    ctx.translate(x,y);
    ctx.strokeStyle=ready?'#ffe48f':'#fff8dc';
    ctx.shadowColor='#3a3825';ctx.shadowBlur=ready?6:3;
    ctx.lineWidth=ready?2.6:2;
    const r=(ready?26:22)+Math.sin(time*(ready?9:3))*2;
    for(let i=0;i<4;i++){ctx.beginPath();ctx.arc(0,0,r,i*Math.PI/2+.2,i*Math.PI/2+1.1);ctx.stroke();}
    ctx.beginPath();ctx.moveTo(-6,0);ctx.lineTo(6,0);ctx.moveTo(0,-6);ctx.lineTo(0,6);ctx.stroke();
    ctx.restore();
  }
}
