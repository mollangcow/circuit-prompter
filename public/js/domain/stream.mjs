// Read only the JSON message string while the structured response is incomplete.
export function partialMessage(raw){
  const start=/"message"\s*:\s*"/.exec(raw);if(!start)return '';
  let out='',i=start.index+start[0].length;
  for(;i<raw.length;i++){
    const c=raw[i];if(c==='"')break;
    if(c!=='\\'){out+=c;continue;}
    if(++i>=raw.length)break;
    const e=raw[i];if(e==='u'){const hex=raw.slice(i+1,i+5);if(!/^[\da-f]{4}$/i.test(hex))break;out+=String.fromCharCode(parseInt(hex,16));i+=4;}
    else out+=({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f','"':'"','\\':'\\','/':'/'})[e]??'';
  }
  // Avoid rendering half a surrogate pair at a network chunk boundary.
  return out.replace(/[\uD800-\uDBFF]$/,'');
}
export async function streamRequest(body,{signal,onText=()=>{},timeout=120000}={}){
  const controller=new AbortController(),abort=()=>controller.abort();
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  let timedOut=false;const timer=setTimeout(()=>{timedOut=true;abort();},timeout);let reader;
  try{
    const response=await fetch('/api/ai/stream',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});
    if(!response.ok){const error=await response.json();throw Error(error.error||'답변을 받지 못했습니다. 다시 보내 주세요.');}
    reader=response.body.getReader();const decoder=new TextDecoder();let buffer='',raw='',result,complete=false,last='';
    const consume=line=>{if(!line.trim())return;const event=JSON.parse(line);
      if(event.error)throw Error(event.error);
      if(typeof event.delta==='string'){raw+=event.delta;const text=body.responseMode==='text'?raw:partialMessage(raw);if(text!==last){last=text;onText(text);}}
      if(event.done){result=event.result;complete=true;}
    };
    while(true){const {value,done}=await reader.read();buffer+=decoder.decode(value,{stream:!done});let end;while((end=buffer.indexOf('\n'))>=0){consume(buffer.slice(0,end));buffer=buffer.slice(end+1);}if(done)break;}
    if(buffer.trim())consume(buffer);if(!complete)throw Error('답변 연결이 끊겼습니다. 다시 보내 주세요.');return result;
  }catch(error){
    if(timedOut&&!signal?.aborted)throw new Error('AI 응답 시간이 초과됐습니다. 잠시 후 다시 시도해 주세요.');
    throw error;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);await reader?.cancel().catch(()=>{});}
}
