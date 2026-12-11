// Picked in OKLCH so every hue has the same weight: lightness about .65 and
// chroma .17 (yellow sits lighter, at .77, and teal can only reach .115 in
// sRGB; both are near their clearest). Written as HEX.
// GND is near-black slate, as on real boards; a part with its own colour (an
// LED) is drawn in that colour.
export const COLOR_FIELDS=[
 ['wires','data','데이터 점퍼선','#EDA421'],    // oklch(.77 .155 75)
 ['wires','ground','GND 점퍼선','#3A4456'],     // oklch(.39 .034 262)
 ['wires','power','전원 점퍼선','#E24947'],     // oklch(.62 .19 25)
 ['parts','red','빨강','#EC5B57'],       // oklch(.66 .18 25)
 ['parts','amber','노랑','#EDA421'],     // oklch(.77 .155 75)
 ['parts','green','초록','#10AE65'],     // oklch(.66 .16 155)
 ['parts','blue','파랑','#3589ED'],      // oklch(.63 .17 255)
 ['parts','violet','보라','#9074E9'],    // oklch(.64 .17 292)
 ['parts','teal','청록','#0EAEAA'],      // oklch(.68 .115 192)
 ['parts','orange','주황','#EF7926'],    // oklch(.70 .17 50)
 ['parts','pink','분홍','#E25A98'],      // oklch(.66 .18 355)
 ['parts','gray','회색','#858FA1'],      // oklch(.65 .03 262): white parts, without hue; lighter than GND
 ['board','surface','브레드보드 배경','#FFFFFF'],['board','holes','미사용 구멍','#EEF1F5'],['board','outline','브레드보드 테두리','#AAB3C2'],
];
export const DEFAULT_COLORS=Object.fromEntries(COLOR_FIELDS.map(([,key,,value])=>[key,value]));
// The colours the drawings use (fixed; there is no colour setting).
export const getDiagramColors=()=>DEFAULT_COLORS;
export function labelColor(background){
 const rgb=background.slice(1).match(/../g).map(h=>{const c=parseInt(h,16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?'#172033':'#FFFFFF';
}
