import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {BOARD,hole,powerHoles} from '../../public/js/domain/board-profile.mjs';
import {renderBoard} from '../../public/js/domain/assembly-guide.mjs';
const original=readFileSync(new URL('./fixtures/measured-breadboard.svg',import.meta.url),'utf8');
const attrs=s=>Object.fromEntries([...s.matchAll(/([\w:-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
function expand(id,x=0,y=0){if(id==='terminal-hole')return[{x,y}];const body=original.match(new RegExp('<g id="'+id+'">([\\s\\S]*?)</g>'))[1];return [...body.matchAll(/<use\s+([^>]+)\/>/g)].flatMap(m=>{const a=attrs(m[1]);return expand(a['xlink:href'].slice(1),x+Number(a.x||0),y+Number(a.y||0));});}
const sort=ps=>ps.sort((a,b)=>a.y-b.y||a.x-b.x);
const reference=sort([...expand('terminal-strips'),...expand('power-rails')]);
test('all 400 hole centres match the user-verified original SVG rather than a second set of dimensions',()=>{
 const actual=sort([...Object.keys(BOARD.rows).flatMap(r=>Array.from({length:30},(_,i)=>hole(r+(i+1)))),...powerHoles()]);assert.equal(reference.length,400);assert.equal(actual.length,400);
 for(let i=0;i<400;i++){assert.ok(Math.abs(actual[i].x-reference[i].x)<.000001);assert.equal(actual[i].y,reference[i].y);}
 assert.equal(BOARD.channel.y,25.525);assert.equal(BOARD.channel.height,2.2);
});
test('screen and print use the same calibrated holes, with no row labels, column labels or scale bar',()=>{
 for(const options of [{connections:true},{paper:true},{editing:true}]){const svg=renderBoard({components:[],wires:[]},1,options),circles=[...svg.matchAll(/<circle class="cp2-(?:main|power)-hole"([^>]+)>/g)].map(m=>{const a=attrs(m[1]);return {x:+a.cx,y:+a.cy};});sort(circles);assert.equal(circles.length,400);for(let i=0;i<400;i++){assert.ok(Math.abs(circles[i].x-reference[i].x)<.000001);assert.equal(circles[i].y,reference[i].y);}assert.doesNotMatch(svg,/<text|20\s?mm/);assert.match(svg,/width="81.5mm" height="53.25mm" viewBox="0 0 81.5 53.25"/);}
});
test('rail spacing stays measured and rail holes match the main holes',()=>{
 assert.equal(BOARD.rows.A-BOARD.power.rows[1],7.25);assert.equal(BOARD.power.rows[2]-BOARD.rows.J,7.25);
 const svg=renderBoard({components:[],wires:[]},1);const rails=[...svg.matchAll(/<circle class="cp2-power-hole"([^>]+)>/g)].map(m=>attrs(m[1]));const main=attrs(svg.match(/<circle class="cp2-main-hole"([^>]+)>/)[1]);assert.equal(rails.length,100);for(const rail of rails)for(const key of ['r','fill','stroke','stroke-width','opacity'])assert.equal(rail[key],main[key]);
});
