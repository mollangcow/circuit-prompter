import {findDraftLayout} from './draft-layout.mjs';
self.onmessage=({data})=>{
 try{const plan=findDraftLayout(data.circuit,{revision:data.revision,onAttempt:attempt=>self.postMessage({type:'progress',attempt})});self.postMessage({type:'result',plan});}
 catch(error){self.postMessage({type:'error',message:error.message,code:error.code||'DRAFT_INVALID'});}
};
