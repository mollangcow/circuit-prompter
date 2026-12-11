import test from 'node:test';import assert from 'node:assert/strict';
import {partialMessage,streamRequest} from '../../public/js/domain/stream.mjs';
test('partial JSON exposes only the user message, including split unicode and escapes',()=>{assert.equal(partialMessage('{"message":"안녕\\n다음 \\uC548'),'안녕\n다음 안');assert.equal(partialMessage('{"message":"안녕\\uC5'),'안녕');assert.equal(partialMessage('{"message":"끝","circuit":{"secret":"no"}}'),'끝');assert.equal(partialMessage('{"choices":[]'), '');});
test('network chunks paint before completion and survive split Korean UTF-8',async()=>{const original=globalThis.fetch;let controller;globalThis.fetch=async()=>new Response(new ReadableStream({start(c){controller=c;}}));const updates=[];try{const promise=streamRequest({}, {onText:t=>updates.push(t)});await new Promise(r=>setTimeout(r,0));const bytes=new TextEncoder().encode(JSON.stringify({delta:'{"message":"안녕'})+'\n');for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));await new Promise(r=>setTimeout(r,0));assert.deepEqual(updates,['안녕']);controller.enqueue(new TextEncoder().encode(JSON.stringify({delta:'하세요"}'})+'\n'+JSON.stringify({done:true,result:{message:'안녕하세요'}})+'\n'));controller.close();assert.deepEqual(await promise,{message:'안녕하세요'});assert.deepEqual(updates,['안녕','안녕하세요']);}finally{globalThis.fetch=original;}});
test('incomplete and failed streams report errors instead of saving approval',async()=>{const original=globalThis.fetch;try{for(const data of ['{"delta":"partial"}\n','{"error":"중단"}\n']){globalThis.fetch=async()=>new Response(data);await assert.rejects(streamRequest({}));}}finally{globalThis.fetch=original;}});
test('plain conversation paints the first token without waiting for a JSON message field',async()=>{const original=globalThis.fetch;let controller;globalThis.fetch=async()=>new Response(new ReadableStream({start(c){controller=c;}}));const updates=[];try{const promise=streamRequest({responseMode:'text'},{onText:t=>updates.push(t)});await new Promise(r=>setTimeout(r,0));controller.enqueue(new TextEncoder().encode(JSON.stringify({delta:'버튼으로 '})+'\n'));await new Promise(r=>setTimeout(r,0));assert.deepEqual(updates,['버튼으로 ']);controller.enqueue(new TextEncoder().encode(JSON.stringify({delta:'만들 수 있습니다.'})+'\n'+JSON.stringify({done:true,result:{message:'버튼으로 만들 수 있습니다.'}})+'\n'));controller.close();assert.equal((await promise).message,'버튼으로 만들 수 있습니다.');}finally{globalThis.fetch=original;}});
test('structured choice generation uses streaming and preserves the final choice payload',async()=>{
 const original=globalThis.fetch;
 const result={message:'',questions:['어떤 전원을 사용할까요?'],choices:[{question:'어떤 전원을 사용할까요?',options:[{id:'usb',label:'USB 전원',description:'보드 USB 연결'}]}],readyForApproval:false};
 try{
  globalThis.fetch=async(url,options)=>{
   assert.equal(url,'/api/ai/stream');const body=JSON.parse(options.body);
   assert.deepEqual(body.schema,{type:'object'});assert.equal(body.responseMode,undefined);
   return new Response(JSON.stringify({status:'connecting'})+'\n'+JSON.stringify({delta:JSON.stringify(result)})+'\n'+JSON.stringify({done:true,result})+'\n');
  };
  assert.deepEqual(await streamRequest({schema:{type:'object'},prompt:'선택지 생성'}),result);
 }finally{globalThis.fetch=original;}
});
test('timeout explains failure and explicit cancellation stays an abort',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async(url,{signal})=>new Promise((resolve,reject)=>{
   if(signal.aborted)reject(new DOMException('Cancelled','AbortError'));
   else signal.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true});
  });
  await assert.rejects(streamRequest({}, {timeout:10}),/응답 시간이 초과/);
  const controller=new AbortController();controller.abort();
  await assert.rejects(streamRequest({}, {signal:controller.signal}),{name:'AbortError'});
 }finally{globalThis.fetch=original;}
});
