import {esc} from './circuit.mjs';
// Scope: classic official Arduino Starter Kit, plus LDR found in older kits.
export const CATALOG_SOURCE='https://store.arduino.cc/products/arduino-starter-kit-multi-language';
const item=(id,name,description,pins,shape,extra={})=>({id,name,description,pins,shape,...extra});
export const CATALOG=[
  ...[['red','빨강','#e65353'],['yellow','노랑','#edc934'],['green','초록','#40b66e'],['blue','파랑','#508bf0'],['white','흰색','#e7eaf2']].map(([id,label,color])=>item('led-'+id,label+' 단색 LED','두 다리 LED입니다. 전류가 흐르면 '+label+' 빛이 나며, LED마다 전류 제한 저항이 필요합니다.',['A','K'],'led',{color,role:'output'})),
  item('rgb-led','RGB LED','한 몸체 안에 빨강, 초록, 파랑이 있습니다. 네 다리의 공통 극성과 실제 단자 순서를 확인합니다.',['R','COM','G','B'],'rgb',{role:'output',confirm:'공통 애노드/캐소드와 단자 순서'}),
  item('rgb-led-module','RGB LED 모듈 (저항 내장)','기판에 각 색상의 전류 제한 저항이 내장된 RGB 모듈입니다. B, G, R, − 같은 실제 핀 순서와 극성을 확인해 연결합니다.',['R','COM','G','B'],'rgb-module',{role:'output',confirm:'채널별 저항 내장 여부, 공통 극성, 실제 핀 순서'}),
  item('pushbutton','택트 스위치','누르는 동안 두 접점이 연결되고 놓으면 끊어집니다. 네 다리는 가로 3개 홀 × 세로 6개 홀의 모서리에 꽂습니다. 긴 축을 따라 같은 열의 두 다리는 내부에서 연결됩니다.',['A1','B1','A2','B2'],'button',{role:'input',internal:[['A1','A2'],['B1','B2']],mount:'tact'}),
  item('potentiometer','가변저항','손잡이를 돌리면 신호 단자의 전압이 달라집니다. 밝기나 각도를 연속 조절할 때 사용합니다.',['VCC','WIPER','GND'],'pot',{role:'input'}),
  item('phototransistor','포토트랜지스터','빛의 세기에 따라 흐르는 전류가 달라집니다. 저항과 함께 밝기를 측정합니다.',['C','E'],'sensor',{role:'input',confirm:'실제 부품의 C/E 단자'}),
  item('ldr','조도센서 (LDR)','빛이 강해지면 저항이 작아집니다. 두 다리에 극성이 없으며, 구형 키트 등에 포함됩니다.',['1','2'],'ldr',{role:'input'}),
  item('tmp36','TMP36 온도센서','주변 온도를 아날로그 전압으로 내보냅니다. 평평한 면을 기준으로 전원, 출력, 접지를 구분합니다.',['VCC','OUT','GND'],'sensor',{role:'input'}),
  item('tilt-switch','기울기 스위치','기울어진 방향에 따라 내부 접점이 붙거나 떨어집니다. 기울기 각도를 연속 측정하는 센서는 아닙니다.',['1','2'],'tilt',{role:'input'}),
  item('piezo','피에조 부저','빠르게 변하는 전기 신호를 소리로 바꿉니다. 음높이가 다른 소리를 낼 수 있습니다. 두 다리는 부저 바로 아래에 있고, 브레드보드에서 다리 사이에 구멍 두 개가 빕니다.',['+','-'],'piezo',{role:'output'}),
  item('servo','서보모터','신호에 따라 축을 정해진 각도로 움직입니다. 전원, 접지, 신호의 세 연결선을 사용합니다.',['VCC','GND','SIGNAL'],'servo',{role:'output',mount:'external'}),
  item('dc-motor','DC 모터','전원을 공급하면 계속 회전합니다. 보드 신호 핀에 직접 연결하지 않고 드라이버를 사용합니다.',['+','-'],'motor',{role:'output',mount:'external'}),
  item('lcd1602','16×2 LCD (병렬)','두 줄의 문자 화면입니다. 키트 기본형은 16개 단자를 가진 병렬 연결 방식입니다.',['VSS','VDD','VO','RS','RW','E','D0','D1','D2','D3','D4','D5','D6','D7','A','K'],'lcd',{role:'output',mount:'external'}),
  // copy-lint-ignore: GND, VCC, SDA, SCL are printed on the I2C module itself
  item('lcd1602-i2c','16×2 LCD (I2C)','두 줄의 문자 화면입니다. 뒷면 I2C 모듈의 네 핀(GND, VCC, SDA, SCL)으로 연결합니다. 네 핀에는 이름이 인쇄되어 있습니다. SDA는 A4, SCL은 A5에 연결합니다.',['GND','VCC','SDA','SCL'],'lcd',{role:'output',mount:'external'}),
  item('l293d','L293D 모터 드라이버','DC 모터의 회전 방향과 구동을 제어하는 16핀 칩입니다. 모터 전원과 논리 전원을 구분합니다.',['EN1','IN1','OUT1','GND1','GND2','OUT2','IN2','VM','EN2','IN3','OUT3','GND3','GND4','OUT4','IN4','VCC'],'dip',{mount:'dip'}),
  item('irf520','IRF520 MOSFET','작은 제어 신호로 별도 전원 회로를 스위칭합니다. 게이트 구동 전압과 부하 전류를 확인해야 합니다.',['G','D','S'],'sensor'),
  item('4n35','4N35 옵토커플러','내부 LED와 빛 감지 소자로 두 회로 사이에 신호를 전달합니다.',['A','K','NC','E','C','B'],'dip',{mount:'dip'}),
  item('resistor','저항','전류를 제한하거나 센서 전압을 나눕니다. 연결 방향은 없으며 저항값을 확인합니다.',['1','2'],'resistor'),
  item('diode','1N4007 다이오드','전류를 주로 한 방향으로 흘립니다. 모터를 끌 때 생기는 역전압을 흡수하는 데 사용합니다.',['A','K'],'diode'),
  item('capacitor','100µF 전해 커패시터','전하를 저장해 전원 변동을 줄입니다. +와 − 극성 및 허용 전압을 확인합니다.',['+','-'],'capacitor'),
  item('battery','외부 배터리 전원','모터 등 부하에 별도 전원을 공급합니다. 배터리 전압을 명시하고 보드 5V와 직접 묶지 않습니다.',['+','-'],'battery',{mount:'external'}),
];
// Short text for choice cards: what the part looks like (legs, board, shape),
// so options in one question are compared on the same thing and the user can
// find the part in the kit. No colors or qualities (they differ by maker), no
// middle dots. The longer description stays for the AI prompt.
// Single-color LEDs have none: the name and the drawing already say the color,
// and a sentence repeated on every option tells nothing apart.
const BRIEF={
  'rgb-led':'다리가 네 개인 LED입니다','rgb-led-module':'기판에 LED와 핀이 붙어 있습니다',pushbutton:'다리가 네 개인 작은 버튼입니다',potentiometer:'돌리는 손잡이에 다리가 세 개입니다',
  phototransistor:'LED처럼 생긴 두 다리 센서입니다',ldr:'구불구불한 무늬가 있는 원판입니다',tmp36:'다리가 세 개인 반원 모양입니다','tilt-switch':'다리 두 개 달린 작은 원통입니다',piezo:'둥근 통에 다리가 두 개 있습니다',
  servo:'날개 달린 상자에 선이 세 개입니다','dc-motor':'둥근 몸통에 축이 하나 나와 있습니다','lcd1602-i2c':'뒷면에 핀 네 개 모듈이 있습니다',lcd1602:'글자 두 줄 화면에 핀이 16개입니다',l293d:'다리가 16개인 칩입니다',irf520:'금속 판이 붙은 다리 세 개짜리입니다',
  '4n35':'다리가 6개인 작은 칩입니다',resistor:'색 띠가 그려진 작은 부품입니다',diode:'한쪽 끝에 띠가 있는 작은 원통입니다',capacitor:'원통 옆면에 − 표시 띠가 있습니다',battery:'전지와 연결선으로 된 전원입니다'};
for(const p of CATALOG)p.brief=BRIEF[p.id]||'';
export const catalogById=Object.fromEntries(CATALOG.map(x=>[x.id,x]));
// ---- Part symbols: filled drawings close to the real part in
// proportion, colour and detail, so parts that differ in the hand differ on
// screen (TO-92 sensor vs TO-220 MOSFET, 16- vs 6-pin DIP). One 120×88 frame;
// about 4.4 units per mm, with legs drawn thicker than life (3.6) so they stay
// visible at card size. Colours are OKLCH.
const K={
  metal:'oklch(.8 .008 250)',metalDark:'oklch(.64 .01 250)',shine:'oklch(.97 .004 250)',
  black:'oklch(.27 .008 260)',blackHi:'oklch(.38 .01 260)',ink:'oklch(.2 .01 260)',white:'oklch(.97 .004 260)',
  gold:'oklch(.8 .12 85)',text:'oklch(.95 .005 260)',
};
const LED_COLORS={red:['oklch(.66 .21 27)','oklch(.5 .18 27)'],yellow:['oklch(.88 .16 95)','oklch(.7 .15 85)'],green:['oklch(.72 .19 148)','oklch(.55 .15 150)'],blue:['oklch(.62 .18 258)','oklch(.47 .16 262)'],white:['oklch(.97 .006 250)','oklch(.8 .012 250)']};
// Illustration palette for part drawings. It is
// kept apart from the UI color scales (--blue-*, --gry-*), which are for the interface.
export const ILLUSTRATION_PALETTE={materials:K,led:LED_COLORS};
const leg=(x,y1,y2,fill=K.metal,w=3.6)=>`<rect x="${x-w/2}" y="${y1}" width="${w}" height="${y2-y1}" rx="${w/2}" fill="${fill}"/>`;
const hleg=(y,x1,x2,fill=K.metal,h=3.6)=>`<rect x="${x1}" y="${y-h/2}" width="${x2-x1}" height="${h}" rx="${h/2}" fill="${fill}"/>`;
const label=(x,y,t,size=6.5,fill=K.text)=>`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="ui-sans-serif,system-ui,sans-serif" font-weight="700" font-size="${size}" fill="${fill}">${t}</text>`;
// 5 mm dome (LED, phototransistor): long leg left, flat flange on the right.
function dome(body,edge,inner=''){
  return leg(54.5,40,84)+leg(65.5,40,78)
    +`<path d="M46 40h26.5v5H46z" fill="${edge}"/><path d="M48.5 41V18a11.5 11.5 0 0 1 23 0v23z" fill="${body}" stroke="${edge}" stroke-width="1"/>`
    +inner+`<rect x="51.5" y="13" width="3.6" height="22" rx="1.8" fill="${K.shine}" opacity=".55"/>`;
}
// Resistor with four colour bands (also used by the hover card with its own bands).
export function resistorSvg(bands=['oklch(.52 .19 27)','oklch(.52 .19 27)','oklch(.45 .08 50)','oklch(.76 .12 85)'],attrs=''){
  const xs=[44,52,60,75];
  return `<svg viewBox="0 0 120 88"${attrs}>${hleg(44,6,114)}<rect x="33" y="33" width="54" height="22" rx="10" fill="oklch(.86 .07 75)"/>`
    +bands.map((c,i)=>`<rect data-band x="${xs[i]-2.3}" y="33" width="4.6" height="22" fill="${c}"/>`).join('')
    +`<rect x="36" y="48" width="48" height="4" rx="2" fill="${K.ink}" opacity=".08"/></svg>`;
}
const BODIES={
  led:p=>{const [body,edge]=LED_COLORS[p.id.slice(4)]||LED_COLORS.white;return dome(body,edge,`<path d="M52.5 41v-9h4v9zM61 41V29l6 3v9z" fill="${edge}" opacity=".45"/>`);},
  // Phototransistor: water-clear dome with the dark chip on its post.
  photo:()=>dome('oklch(.94 .03 225)','oklch(.74 .05 230)',`<rect x="56" y="22" width="8" height="7" rx="1" fill="${K.ink}"/><path d="M58.5 29h3v12h-3z" fill="oklch(.74 .05 230)"/>`),
  // RGB LED: milky dome, three dies, four legs with the common one longest.
  // variant: 'cathode' marks the common leg − (black), 'anode' + (red).
  rgb:(p,{variant}={})=>{const common=variant==='anode'?'oklch(.6 .2 27)':variant==='cathode'?K.ink:K.metal;
    return leg(50,40,76)+leg(56.7,40,84,common)+leg(63.3,40,79)+leg(70,40,76)
      +`<path d="M46 40h28v5H46z" fill="oklch(.82 .02 285)"/><path d="M47.5 41V18a12.5 12.5 0 0 1 25 0v23z" fill="oklch(.95 .012 285)" stroke="oklch(.8 .02 285)" stroke-width="1"/>`
      // Three dies on an equilateral triangle (side 12) around the dome's centre.
      +[[60,18.07,'oklch(.72 .19 148)'],[54,28.46,'oklch(.64 .21 27)'],[66,28.46,'oklch(.62 .18 258)']].map(([x,y,c])=>`<circle cx="${x}" cy="${y}" r="4.5" fill="${c}"/>`).join('')
      +(variant?`<circle cx="44" cy="70" r="6" fill="${common}"/>${label(44,70,variant==='anode'?'+':'−',9)}`:'');},
  // KY-016 style module: dark PCB, LED, three SMD resistors, 4-pin header R G B and
  // the common pin. variant: 'cathode' marks it − on a black pin, 'anode' + on a red one.
  // resistors:false: a module without onboard resistors, drawn without the three chip resistors.
  'rgb-module':(p,{variant,resistors=true}={})=>{const common=variant==='anode'?'oklch(.6 .2 27)':variant==='cathode'?K.ink:K.gold;
    return [43,53,63].map(x=>leg(x,60,84,K.gold)).join('')+leg(73,60,84,common)
    +`<rect x="30" y="6" width="60" height="54" rx="3" fill="oklch(.36 .03 250)"/><circle cx="60" cy="25" r="12" fill="oklch(.95 .012 285)"/>`
    +[[60,19.8,'oklch(.72 .19 148)'],[55.5,27.6,'oklch(.64 .21 27)'],[64.5,27.6,'oklch(.62 .18 258)']].map(([x,y,c])=>`<circle cx="${x}" cy="${y}" r="3.4" fill="${c}"/>`).join('')
    +(resistors?[40,55,70].map(x=>`<rect x="${x}" y="42" width="10" height="5" rx="1" fill="${K.black}"/><rect x="${x}" y="42" width="2.2" height="5" fill="${K.metal}"/><rect x="${x+7.8}" y="42" width="2.2" height="5" fill="${K.metal}"/>`).join(''):'')
    +['R','G','B',variant==='anode'?'+':'−'].map((t,i)=>label(43+i*10,53.5,t,5.5)).join('')
    +(variant?`<circle cx="84" cy="72" r="6" fill="${common}"/>${label(84,72,variant==='anode'?'+':'−',9)}`:'');},
  // 6×6 mm tact switch from above: metal plate on a black base, round cap, legs out the sides.
  button:()=>hleg(29,24,40)+hleg(59,24,40)+hleg(29,80,96)+hleg(59,80,96)
    +`<rect x="37" y="21" width="46" height="46" rx="4" fill="${K.black}"/><rect x="40" y="24" width="40" height="40" rx="2.5" fill="${K.metal}"/>`
    +[[43,27],[77,27],[43,61],[77,61]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2" fill="${K.metalDark}"/>`).join('')
    +`<circle cx="60" cy="44" r="13" fill="${K.black}"/><circle cx="60" cy="44" r="10" fill="${K.blackHi}"/>`,
  resistor:()=>'',
  // Rotary potentiometer: one blue body whose top is a full half circle (a
  // capsule end, radius half its width) and whose leg side is square, with
  // the knob symbol (a ring, a white cap and its slot) in the round end,
  // three legs in a row.
  pot:()=>leg(44,56,84)+leg(60,56,84)+leg(76,56,84)
    +`<path d="M32 57V36a28 28 0 0 1 56 0v21q0 3-3 3H35q-3 0-3-3z" fill="oklch(.5 .13 255)"/><circle cx="60" cy="36" r="18" fill="oklch(.57 .13 255)"/><circle cx="60" cy="36" r="12.5" fill="${K.white}"/><rect x="58.2" y="25.5" width="3.6" height="21" rx="1.8" fill="oklch(.75 .01 250)" transform="rotate(35 60 36)"/>`,
  // LDR (GL55xx): round ceramic face under clear epoxy; the orange-brown CdS
  // track snakes across it in U-turns that stay inside the disc.
  ldr:()=>{const cx=60,cy=31,r=19,turn=2.5,ys=[-15,-10,-5,0,5,10,15].map(d=>cy+d),half=y=>Math.sqrt(r*r-(y-cy)**2)-turn;
    let d=`M${(cx-half(ys[0])).toFixed(2)} ${ys[0]}`;
    for(let i=0;i<ys.length-1;i++){const right=i%2===0,x=right?cx+Math.min(half(ys[i]),half(ys[i+1])):cx-Math.min(half(ys[i]),half(ys[i+1]));d+=`H${x.toFixed(2)}A${turn} ${turn} 0 0 ${right?1:0} ${x.toFixed(2)} ${ys[i+1]}`;}
    d+=`H${(ys.length%2?cx+half(ys.at(-1)):cx-half(ys.at(-1))).toFixed(2)}`;
    return leg(53,50,84)+leg(67,50,84)
      +`<circle cx="${cx}" cy="${cy}" r="24" fill="oklch(.84 .04 75)"/><circle cx="${cx}" cy="${cy}" r="21.5" fill="oklch(.95 .02 85)"/>`
      +`<path d="${d}" fill="none" stroke="oklch(.58 .15 42)" stroke-width="2.6" stroke-linecap="round"/>`
      +`<path d="M44 21a19 19 0 0 1 9-9" fill="none" stroke="${K.shine}" stroke-width="2" stroke-linecap="round" opacity=".8"/>`;},
  // TO-92 (TMP36): black flat-faced body, three legs.
  to92:p=>leg(50,46,84)+leg(60,46,84)+leg(70,46,84)
    +`<path d="M43 48V24q0-10 10-10h14q10 0 10 10v24z" fill="${K.black}"/>${label(60,32,(p.id||'').toUpperCase(),6.5)}`,
  // TO-220 (IRF520): metal tab with the mounting hole above a black body, three thick legs.
  to220:p=>leg(48,56,84,K.metal,4.4)+leg(60,56,84,K.metal,4.4)+leg(72,56,84,K.metal,4.4)
    +`<path fill-rule="evenodd" d="M39 4h42v30H39zM60 10a6 6 0 1 0 .01 0z" fill="${K.metal}"/><rect x="39" y="26" width="42" height="32" rx="2" fill="${K.black}"/>${label(60,40,(p.id||'').toUpperCase(),6.5)}`,
  // Tilt switch: small metal can with two leads.
  tilt:()=>leg(55,50,84)+leg(65,50,84)
    +`<rect x="47" y="8" width="26" height="42" rx="7" fill="${K.metal}"/><rect x="47" y="44" width="26" height="8" rx="2" fill="${K.black}"/><rect x="51" y="12" width="4" height="28" rx="2" fill="${K.shine}" opacity=".6"/>`,
  // Piezo buzzer: black disc with a sound hole, two legs.
  piezo:()=>leg(53,58,84)+leg(67,58,84)
    +`<circle cx="60" cy="35" r="27" fill="${K.black}"/><circle cx="60" cy="35" r="19" fill="${K.blackHi}"/><circle cx="60" cy="35" r="4.5" fill="${K.ink}"/>${label(47,19,'+',8,'oklch(.75 .01 260)')}`,
  // SG90 servo: blue case with mounting ears, white horn, brown-red-orange lead.
  servo:()=>leg(70,62,86,'oklch(.45 .07 50)')+leg(75,62,86,'oklch(.6 .2 27)')+leg(80,62,86,'oklch(.75 .16 60)')
    +`<rect x="16" y="36" width="88" height="8" rx="2" fill="oklch(.5 .14 255)"/><rect x="28" y="28" width="64" height="36" rx="3" fill="oklch(.6 .14 255)"/><rect x="30" y="20" width="34" height="10" rx="3" fill="oklch(.6 .14 255)"/>`
    +`<rect x="30" y="13" width="44" height="9" rx="4.5" fill="${K.white}"/><circle cx="45" cy="17.5" r="5.5" fill="${K.white}" stroke="oklch(.8 .01 250)" stroke-width="1"/>${[54,60,66].map(x=>`<circle cx="${x}" cy="17.5" r="1.2" fill="oklch(.75 .01 250)"/>`).join('')}`,
  // 130 DC motor: metal can, plastic end bell with two tabs, shaft.
  motor:()=>hleg(34,6,20,K.gold)+hleg(54,6,20,K.gold)
    +`<rect x="16" y="26" width="12" height="36" rx="3" fill="oklch(.9 .03 80)"/><rect x="24" y="20" width="62" height="48" rx="9" fill="${K.metal}"/><rect x="28" y="25" width="54" height="5" rx="2.5" fill="${K.shine}" opacity=".6"/>`
    +`<rect x="86" y="37" width="7" height="14" rx="2" fill="${K.metalDark}"/>${hleg(44,92,112,K.metalDark,3.4)}`,
  // 16×2 LCD: green PCB, 16-pin header, black bezel, yellow-green screen with character cells.
  lcd:()=>{let cells='';for(let r=0;r<2;r++)for(let c=0;c<16;c++)cells+=`<rect x="${19.5+c*5.15}" y="${34+r*10.5}" width="4.2" height="8" rx=".6" fill="oklch(.76 .13 125)"/>`;
    return `<rect x="6" y="12" width="108" height="62" rx="3" fill="oklch(.5 .1 155)"/>`+[[11,17],[109,17],[11,69],[109,69]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2.4" fill="oklch(.85 .06 85)"/>`).join('')
      +Array.from({length:16},(_,i)=>`<circle cx="${18+i*3.6}" cy="17" r="1.3" fill="${K.gold}"/>`).join('')
      +`<rect x="13" y="25" width="94" height="42" rx="2" fill="${K.black}"/><rect x="17" y="30" width="86" height="32" rx="1" fill="oklch(.85 .14 125)"/>${cells}`;},
  // DIP chips at 2.54 mm pitch: L293D (16 pins) is long, 4N35 (6 pins) short.
  dip:p=>{const n=p.id==='4n35'?3:8,pitch=11.2,w=n*pitch+4,x0=60-w/2;let pins='';
    for(let i=0;i<n;i++){const x=x0+2+pitch*(i+.5);pins+=`<rect x="${x-2.2}" y="20" width="4.4" height="12" rx="1" fill="${K.metal}"/><rect x="${x-2.2}" y="56" width="4.4" height="12" rx="1" fill="${K.metal}"/>`;}
    return pins+`<rect x="${x0}" y="28" width="${w}" height="32" rx="2.5" fill="${K.black}"/><circle cx="${x0}" cy="44" r="4" fill="${K.blackHi}"/><circle cx="${x0+6}" cy="53" r="1.8" fill="${K.blackHi}"/>${label(60,44,(p.id||'').toUpperCase(),7)}`;},
  // 1N4007: black body, silver cathode band.
  diode:()=>hleg(44,6,114)+`<rect x="40" y="36" width="40" height="16" rx="3" fill="${K.black}"/><rect x="70" y="36" width="5.5" height="16" fill="${K.metal}"/>`,
  // 100 µF electrolytic: dark-blue sleeve, light stripe with − marks on the short leg's side, metal top.
  capacitor:()=>leg(53,56,84)+leg(67,56,78)
    +`<rect x="45" y="6" width="30" height="52" rx="4" fill="oklch(.42 .1 262)"/><rect x="64" y="6" width="9" height="52" fill="oklch(.84 .03 262)"/>${[16,28,40].map(y=>`<rect x="66.5" y="${y}" width="4" height="2.4" rx="1" fill="oklch(.42 .1 262)"/>`).join('')}<rect x="45" y="6" width="30" height="5" rx="2" fill="${K.metal}"/><rect x="45" y="53" width="30" height="5" rx="1.5" fill="${K.black}"/>`,
  // 9 V battery: snap terminals on top, black body with an orange label.
  battery:()=>`<rect x="48" y="4" width="9" height="9" rx="1" fill="${K.metal}"/><circle cx="68.5" cy="8.5" r="4.8" fill="${K.metal}"/><rect x="40" y="12" width="40" height="72" rx="4" fill="${K.black}"/><rect x="40" y="30" width="40" height="34" fill="oklch(.72 .15 60)"/>${label(60,47,'9V',13,K.ink)}${label(52.5,21,'−',8)}${label(68.5,21,'+',8)}`,
};
const SHAPE_BY_ID={phototransistor:'photo',tmp36:'to92',irf520:'to220'};
// options.variant: 'cathode' | 'anode' for the RGB LED's common leg.
export function diagram(part,options={}){
  const p=typeof part==='string'?catalogById[part]:part;if(!p)return '';
  const aria=` role="img" aria-label="${esc(p.name)} 부품 다이어그램"`;
  if(p.shape==='resistor')return resistorSvg(undefined,aria);
  const draw=BODIES[SHAPE_BY_ID[p.id]||p.shape];
  return `<svg viewBox="0 0 120 88"${aria}>${draw?draw(p,options):''}</svg>`;
}
// Arduino boards for the board question, same 120×88 frame as the parts and
// the same orientation as Arduino's own board illustrations (docs.arduino.cc):
// USB on the left, digital header along the top. Positions are read off those
// illustrations and scaled to the 68.6×53.3 mm board (1.52 units per mm), so
// each board shows its own landmarks where they really are: R3 the square
// USB-B, the long 28-pin ATmega328P, the 16 MHz crystal, two big capacitors;
// R4 WiFi the USB-C, the ESP32-S3 module, the square RA4M1 and the 12×8 LED
// matrix. No text.
const BOARD={teal:'oklch(.52 .07 215)',pin:'oklch(.52 .04 70)',smd:'oklch(.3 .01 260)'};
// The board outline: a rectangle with the stepped tab on the right edge.
const BOARD_OUTLINE='M11 4H106.4a2 2 0 0 1 2 2V22.5l3.6 3.6V74.9l-3.6 3.6V82a2 2 0 0 1-2 2H11a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z';
// A header strip: black body with one pin square per position (2.54 mm pitch).
function headerRow(x,y,count){let out=`<rect x="${x}" y="${y}" width="${(count*3.86).toFixed(2)}" height="3.8" rx=".6" fill="${K.black}"/>`;
  for(let i=0;i<count;i++)out+=`<rect x="${(x+.95+i*3.86).toFixed(2)}" y="${y+.95}" width="1.9" height="1.9" fill="${BOARD.pin}"/>`;return out;}
function pinBlock(x,y,cols,rows){let out=`<rect x="${x}" y="${y}" width="${cols*3.86}" height="${rows*3.86}" rx="1" fill="${K.black}"/>`;
  for(let c=0;c<cols;c++)for(let r=0;r<rows;r++)out+=`<circle cx="${(x+1.93+c*3.86).toFixed(2)}" cy="${(y+1.93+r*3.86).toFixed(2)}" r=".8" fill="${K.metal}"/>`;return out;}
const HOLES=[[30.4,8.1],[28.9,80.3],[108.4,30.7],[108.4,72.6]];
// A square QFP chip with pins on all four sides.
function qfp(x,y,size,pins){let out=`<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${K.black}"/>`;const step=size/(pins+1);
  for(let i=1;i<=pins;i++){const t=(i*step).toFixed(2);out+=`<rect x="${(x+ +t-.3).toFixed(2)}" y="${y-1.2}" width=".6" height="1.2" fill="${K.metal}"/><rect x="${(x+ +t-.3).toFixed(2)}" y="${y+size}" width=".6" height="1.2" fill="${K.metal}"/><rect x="${x-1.2}" y="${(y+ +t-.3).toFixed(2)}" width="1.2" height=".6" fill="${K.metal}"/><rect x="${x+size}" y="${(y+ +t-.3).toFixed(2)}" width="1.2" height=".6" fill="${K.metal}"/>`;}
  return out;}
// mark: a dashed box where the board's name is printed, for a beginner
// choosing their board: on the UNO R3 the UNO logo above the ATmega328P, on
// the UNO R4 WiFi the R4 label just above the LED matrix.
// Inside each box, the letters to look for, as printed there.
const NAME_MARK={r3:[57,25,40,22,'UNO',11],wifi:[44,16.5,32,21,'R4',14]};
export function boardDiagram(name,{mark=false}={}){
  const t=String(name||''),kind=/R4\s*WiFi/i.test(t)?'wifi':/Uno\s*R3|\bR3\b/i.test(t)?'r3':'';
  if(!kind)return '';
  let out=`<path d="${BOARD_OUTLINE}" fill="${BOARD.teal}"/>`+HOLES.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2.4" fill="${K.white}"/>`).join('')
    // Reset button, top left; DC barrel jack, bottom left, sticking out past the edge.
    +`<rect x="10.4" y="5.4" width="13.6" height="9" rx="1" fill="${K.metal}"/><circle cx="17.2" cy="9.9" r="2.6" fill="${K.white}"/>`
    +`<rect x="4.4" y="65" width="21" height="14.4" rx="1" fill="${K.black}"/><rect x="2.6" y="65" width="2" height="14.4" fill="oklch(.55 .03 60)"/>`;
  if(kind==='r3'){
    // Headers: digital 10 + 8 on top, power 8 + analog 6 at the bottom.
    out+=headerRow(34.6,6,10)+headerRow(74.6,6,8)+headerRow(48.6,78.4,8)+headerRow(81.4,78.4,6)
      // USB-B: a big square metal housing overhanging the left edge.
      +`<rect x="0" y="18" width="21.4" height="17.1" rx=".8" fill="${K.metal}"/>`+Array.from({length:6},(_,i)=>`<rect x="${(1.5+i*3.3).toFixed(1)}" y="18" width=".9" height="17.1" fill="${K.metalDark}" opacity=".5"/>`).join('')
      // ATmega328P, DIP-28, along the bottom right, notch toward the right.
      +Array.from({length:14},(_,i)=>`<rect x="${(52.5+i*3.86).toFixed(2)}" y="52.6" width="1.6" height="1.6" fill="${K.metal}"/><rect x="${(52.5+i*3.86).toFixed(2)}" y="65.1" width="1.6" height="1.6" fill="${K.metal}"/>`).join('')
      +`<rect x="50.8" y="54" width="54.7" height="11.2" fill="${K.black}"/><circle cx="105.5" cy="59.6" r="1.4" fill="${BOARD.teal}"/>`
      // 16 MHz crystal (silver oval), ATmega16U2 (small QFP), two electrolytic capacitors, regulator.
      +`<rect x="29.5" y="41.4" width="17.1" height="6.3" rx="3.15" fill="${K.metal}"/>`+qfp(34.3,28.4,7.4,7)
      +`<circle cx="35.8" cy="70.3" r="4.6" fill="${K.metal}"/><circle cx="46.6" cy="70.3" r="4.6" fill="${K.metal}"/><circle cx="35.8" cy="70.3" r="1" fill="${K.metalDark}"/><circle cx="46.6" cy="70.3" r="1" fill="${K.metalDark}"/>`
      +`<rect x="16.4" y="53.2" width="6.9" height="9.8" rx=".6" fill="${K.black}"/>`
      // ICSP headers (2×3) for the 16U2 and the 328P; status LEDs.
      +pinBlock(30.2,11.6,3,2)+pinBlock(103.4,36.6,2,3)
      +[[50.4,32.9],[50.4,28.7],[50.4,19.3],[96.7,29.2]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.5" fill="oklch(.8 .14 75)"/>`).join('');
  }else{
    // R4: digital 10 + 8 on top, power 8 + analog 6 at the bottom; USB-C; RA4M1 (QFP-64).
    out+=headerRow(34.9,6,10)+headerRow(74.6,6,8)+headerRow(48.5,78.4,8)+headerRow(81.4,78.4,6)
      +`<rect x="5.6" y="20.3" width="10.9" height="13.2" rx="1.6" fill="${K.metal}"/>`+Array.from({length:4},(_,i)=>`<rect x="${(6.8+i*2.4).toFixed(1)}" y="20.3" width=".8" height="13.2" fill="${K.metalDark}" opacity=".5"/>`).join('')
      +qfp(80.6,22.8,15,10)+`<rect x="42.7" y="66" width="10.3" height="5.4" rx=".6" fill="${K.black}"/>`;
    if(kind==='wifi'){
      // ESP32-S3-MINI-1: dark frame with the metal can; the ESP header (2×3) next to reset.
      out+=`<rect x="8" y="40.3" width="31.4" height="23.1" fill="${BOARD.smd}"/><rect x="18.3" y="41.6" width="20.4" height="20.8" rx=".6" fill="oklch(.68 .01 250)"/>`+pinBlock(30.7,17.4,3,2);
      // 12×8 LED matrix.
      for(let r=0;r<8;r++)for(let c=0;c<12;c++)out+=`<circle cx="${(60+c*3.2).toFixed(1)}" cy="${(44.6+r*3.2).toFixed(1)}" r="1.25" fill="oklch(.8 .14 75)"/>`;
      // ICSP (2×3) and the Qwiic connector on the right edge.
      out+=pinBlock(103.4,36.6,2,3)+`<rect x="105" y="57.7" width="6.6" height="9.8" rx=".6" fill="${K.metal}"/>`;
    }else out+=pinBlock(103.4,36.6,2,3);
  }
  if(mark&&NAME_MARK[kind]){const [x,y,w,h,text,size]=NAME_MARK[kind];out+=`<rect class="board-name-mark" x="${x}" y="${y}" width="${w}" height="${h}" rx="2.4" fill="rgba(255,255,255,.18)" stroke="#fff" stroke-width="1.6" stroke-dasharray="3.2 2.2"/><text x="${x+w/2}" y="${y+h/2}" text-anchor="middle" dominant-baseline="central" font-family="-apple-system,'Segoe UI',sans-serif" font-size="${size}" font-weight="800" fill="#fff">${text}</text>`;}
  return `<svg viewBox="0 0 120 88" role="img" aria-label="${esc(t)} 보드 다이어그램">${out}</svg>`;
}
// LED layout options, kept simple: the breadboard outline with only the area
// the LEDs may take filled in. One row uses the upper half, two rows use both
// halves, and auto shows an AI sparkle (the app picks the spots).
const LAYOUT_AREAS={'layout-row':[true,false],'layout-two-rows':[true,true],'layout-auto':[false,false]};
// Which layout picture an option's words describe, for layout questions the AI
// writes itself ("가로 한 줄 배치", "위아래 두 줄 배치", "상하 두 줄 배치") instead of the app's own.
export function layoutKind(text){
  const t=String(text||'');
  return /두\s*줄|위아래|상하|two[- ]?rows?/i.test(t)?'layout-two-rows':/한\s*줄|가로|\brow\b/i.test(t)?'layout-row':/자동|auto/i.test(t)?'layout-auto':'';
}
// LEDs an option names by color and count ("빨강과 초록", "빨강 2개",
// "빨강, 노랑, 초록"), in the order written. Only for questions about which parts
// to use; a behavior option that lists colors ("빨강 → 노랑 → 초록") is not one.
const LED_WORDS=[['led-red','빨강|빨간|red'],['led-yellow','노랑|노란|yellow'],['led-green','초록|녹색|green'],['led-blue','파랑|파란|blue'],['led-white','흰색|하양|흰|white']];
const COUNT_WORDS={한:1,하나:1,두:2,둘:2,세:3,셋:3,네:4,넷:4};
export function ledsInText(text){
  const re=new RegExp(`(${LED_WORDS.map(([,w])=>w).join('|')})(?:\\s*(?:LED|색)?\\s*(\\d+|한|하나|두|둘|세|셋|네|넷)\\s*개)?`,'gi');
  const out=[];for(const m of String(text||'').matchAll(re)){const id=LED_WORDS.find(([,w])=>new RegExp(`^(${w})$`,'i').test(m[1]))?.[0];const n=Math.min(4,Number(m[2])||COUNT_WORDS[m[2]]||1);for(let i=0;i<n;i++)out.push(id);}
  return out.slice(0,4);
}
export function isPartQuestion(text){return /색상|색|부품|갖고 있는|사용할|종류|개수|LED/i.test(String(text||''))&&!/동작|방식|순서|패턴|모양|배치|켜지|깜빡/.test(String(text||''));}
// Several part drawings side by side in one picture (two to four LEDs).
export function partsDiagram(ids){
  if(!ids?.length)return '';if(ids.length===1)return diagram(ids[0]);
  const n=ids.length,step=n===2?36:n===3?30:24,scale=n<=3?1:.86;
  const inner=ids.map((id,i)=>{const svg=diagram(id).replace(/^<svg[^>]*>/,'').replace(/<\/svg>\s*$/,'');const cx=60+(i-(n-1)/2)*step;
    return `<svg x="${(cx-60*scale).toFixed(1)}" y="${((88-88*scale)/2).toFixed(1)}" width="${(120*scale).toFixed(1)}" height="${(88*scale).toFixed(1)}" viewBox="0 0 120 88">${svg}</svg>`;}).join('');
  return `<svg viewBox="0 0 120 88" role="img" aria-label="${ids.map(id=>catalogById[id]?.name||id).join(', ')} 다이어그램">${inner}</svg>`;
}
export function layoutDiagram(id){
  const areas=LAYOUT_AREAS[id];if(!areas)return '';
  // One slate family, like the rest of the UI: used area mid slate, free area pale.
  const used='oklch(.8 .025 255)',free='oklch(.94 .006 255)',mark='oklch(.62 .03 260)';
  let out=`<rect x="10" y="10" width="100" height="68" rx="6" fill="${K.white}" stroke="oklch(.82 .01 250)" stroke-width="1.2"/>`
    +`<rect x="16" y="16" width="88" height="25" rx="3.5" fill="${areas[0]?used:free}"/><rect x="16" y="47" width="88" height="25" rx="3.5" fill="${areas[1]?used:free}"/>`;
  if(id==='layout-auto')out+=`<path d="M60 26q2 15 15 18q-13 3-15 18q-2-15-15-18q13-3 15-18z" fill="${mark}"/><path d="M84 18q1 6 6 7.5q-5 1.5-6 7.5q-1-6-6-7.5q5-1.5 6-7.5z" fill="${mark}" opacity=".6"/>`;
  return `<svg viewBox="0 0 120 88" role="img" aria-label="LED 배치 그림">${out}</svg>`;
}
// A plain breadboard for lists (review): outline and its two halves, no detail.
export function breadboardIcon(){
  return `<svg viewBox="0 0 120 88" role="img" aria-label="브레드보드 다이어그램"><rect x="10" y="10" width="100" height="68" rx="6" fill="${K.white}" stroke="oklch(.82 .01 250)" stroke-width="1.2"/><rect x="16" y="16" width="88" height="25" rx="3.5" fill="oklch(.9 .008 255)"/><rect x="16" y="47" width="88" height="25" rx="3.5" fill="oklch(.9 .008 255)"/></svg>`;
}
// A jumper wire with its two ends: 수 (male) shows a metal pin past the
// housing, 암 (female) an open housing. kind is '수-수', '암-수' or '암-암'.
export function jumperIcon(kind='수-수'){
  const [a,b]=String(kind).split('-'),housing='oklch(.32 .02 260)',pin='oklch(.8 .012 250)';
  const end=(x,y,dir,male)=>{const hx=dir<0?x:x-16;return `<rect x="${hx}" y="${y-5.5}" width="16" height="11" rx="2" fill="${housing}"/>`+(male?`<rect x="${dir<0?x-11:x}" y="${y-1.6}" width="11" height="3.2" rx="1" fill="${pin}"/>`:`<rect x="${dir<0?x+1.5:x-4.5}" y="${y-2.5}" width="3" height="5" rx=".8" fill="oklch(.16 .01 260)"/>`);};
  return `<svg viewBox="0 0 120 88" role="img" aria-label="점퍼선 (${esc(kind)}) 다이어그램"><path d="M30 58 C 58 58, 62 30, 90 30" fill="none" stroke="oklch(.56 .035 255)" stroke-width="5" stroke-linecap="round"/>${end(16,58,-1,a==='수')}${end(104,30,1,b==='수')}</svg>`;
}
export function normalizeChoices(choices){
  return (Array.isArray(choices)?choices:[]).slice(0,4).map((c,i)=>({id:'choice-'+i,question:String(c.question||'부품 선택'),options:[...new Set(c.options||[])].filter(x=>catalogById[x]).slice(0,6)})).filter(c=>c.options.length>=2);
}

// Whether a choice option names a module without onboard resistors (저항 미내장, 저항 없음), so its picture leaves them out.
export const noOnboardResistors=o=>/미\s*내장|저항\s*(?:이\s*)?없|없는\s*저항|비\s*내장|without\s+resistor/i.test(`${o?.label||''} ${o?.description||''}`);
