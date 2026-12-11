import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runsAlong} from '../../public/js/domain/route-check.mjs';
import {findDraftLayout} from '../../public/js/domain/draft-layout.mjs';
import {wireOverlaps} from '../../public/js/domain/connection-placement.mjs';

// Two jumper wires may cross, but never run along each other: on the drawing
// one hides the other and the two read as a single wire.
test('runsAlong: close parallel stretches count, crossings and spaced wires do not',()=>{
  const p=(...xy)=>xy.map(([x,y])=>({x,y}));
  assert.equal(runsAlong(p([0,0],[0,10]),p([.3,2],[.3,8])),1,'side by side');
  assert.equal(runsAlong(p([0,0],[0,10]),p([0,4],[0,14])),1,'on top of each other');
  assert.equal(runsAlong(p([0,0],[0,10]),p([-5,5],[5,5])),0,'crossing');
  assert.equal(runsAlong(p([0,0],[0,10]),p([1.25,0],[1.25,10])),0,'a lane apart');
  assert.equal(runsAlong(p([0,0],[0,10]),p([0,10.2],[0,14])),0,'one after the other');
  assert.equal(runsAlong(p([0,0],[10,10]),p([1,1.3],[6,6.3])),1,'diagonal side by side');
});

const fixture=(name,dir='.')=>JSON.parse(readFileSync(new URL(`${dir}/${name}.fixture.json`,import.meta.url)));
for(const [name,dir,profiles] of [['traffic','.',['measured-400-v1','measured-830-v1']],['four-led','.',['measured-400-v1','measured-830-v1']],['rgb-module','.',['measured-400-v1','measured-830-v1']],['ldr','.',['measured-400-v1','measured-830-v1']]])
  for(const profile of profiles)test(`${name} (${profile.slice(9,12)}): no two wires run along each other`,()=>{
    const plan=findDraftLayout({...fixture(name,dir),breadboardProfile:profile});
    assert.equal(wireOverlaps(plan),0);
  });
