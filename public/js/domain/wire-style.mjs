import {GROUND_ENDPOINT,SUPPLY_ENDPOINT} from './board-endpoints.mjs';
import {getDiagramColors} from './diagram-colors.mjs';
// Routing and rendering use the same electrical color classification.
export function wireKind(plan,wire){
 const endpoints=[wire.from,wire.to,...((plan.nets||[]).find(n=>n.id===wire.net)?.endpoints||[])];
 if(wire.net==='GND'||endpoints.some(e=>GROUND_ENDPOINT.test(e)))return 'ground';
 if(/^(5V|3V3|3\.3V|VIN|VCC)$/.test(wire.net)||endpoints.some(e=>SUPPLY_ENDPOINT.test(e)))return 'power';
 return 'data';
}
export const wireColor=(plan,wire)=>getDiagramColors()[wireKind(plan,wire)];
