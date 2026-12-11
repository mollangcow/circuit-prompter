import test from 'node:test';
import assert from 'node:assert/strict';
import {blinkLevel,judgeBlink} from '../../public/js/domain/led-blink.mjs';

// A 36×36 picture: a board of brightness `board`, an LED spot in the middle.
function picture(board,led){const n=36,px=new Uint8ClampedArray(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=(y*n+x)*4,d=Math.hypot(x-17.5,y-17.5),v=d<3?led:board;px[i]=v;px[i+1]=v*.4;px[i+2]=v*.4;px[i+3]=255;}
  return px;}
// The drive as the sketch reports it and the picture `lag` ms late, every 100 ms.
function run({steps,stepMs=1500,lag=400,works=true,noise=0,drift=0,every=100}){
  let s=5;const rnd=()=>((s=(s*1664525+1013904223)>>>0)/4294967296-.5)*2*noise,out=[];
  const at=t=>steps[Math.floor(Math.max(0,t)/stepMs)%steps.length];
  for(let t=0;t<steps.length*stepMs*2;t+=every){const seen=at(t-lag),board=120+drift*t/1000;
    const level=blinkLevel(picture(board,works&&seen===1?255:works&&seen===null?170:140),36);
    out.push({at:t,drive:at(t),a:level.a+rnd(),b:level.b+rnd()});}
  return out;}

test('the level is the middle against the ring around it',()=>{
  const off=blinkLevel(picture(120,140),36),on=blinkLevel(picture(120,255),36),brighter=blinkLevel(picture(160,180),36);
  assert.ok(on.a>off.a+5&&on.b>off.b+50,JSON.stringify({on,off}));
  assert.ok(Math.abs(brighter.b-off.b)<1,'a brighter picture changes nothing');
});

test('an LED that blinks with the drive passes, whatever the camera\'s delay',()=>{
  for(const lag of [0,300,900]){const r=judgeBlink(run({steps:[0,1],lag,noise:1}));assert.ok(r.pass,`lag ${lag}: ${JSON.stringify(r)}`);assert.ok(Math.abs(r.lag-lag)<=400,`found ${r.lag} for ${lag}`);}
  // a PWM LED: off, two dim steps, full
  assert.ok(judgeBlink(run({steps:[0,null,null,1],noise:1})).pass);
});

test('it passes within one off, on, off',()=>{
  const all=run({steps:[0,1],lag:300,noise:1});
  assert.equal(judgeBlink(all.filter(s=>s.at<2500)).pass,false,'one change is not enough');
  assert.ok(judgeBlink(all.filter(s=>s.at<4800)).pass);
});

test('the quick blinks (700 ms on and off) pass within about two and a half seconds',()=>{
  for(const lag of [100,500,1000]){const all=run({steps:[1,0],stepMs:700,lag,noise:1,every:55});
    assert.ok(judgeBlink(all.filter(s=>s.at<2100+lag+300)).pass,'lag '+lag);}
  // a phone's picture ten times a second, the same picture read twice
  const slow=run({steps:[1,0],stepMs:700,lag:600,noise:1,every:110});assert.ok(judgeBlink(slow.filter(s=>s.at<3000)).pass);
  assert.equal(judgeBlink(run({steps:[1,0],stepMs:700,works:false,noise:2,every:55})).pass,false);
});

test('an LED that stays dark, noise and a slow change of light do not pass',()=>{
  assert.equal(judgeBlink(run({steps:[0,1],works:false,noise:1})).pass,false);
  assert.equal(judgeBlink(run({steps:[0,1],works:false,noise:6})).pass,false);
  assert.equal(judgeBlink(run({steps:[0,1],works:false,noise:1,drift:4})).pass,false);
  assert.equal(judgeBlink([]).pass,false);
});
