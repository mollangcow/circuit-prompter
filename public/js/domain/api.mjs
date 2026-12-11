// JSON requests to the local server. A failed request throws an Error with the
// server's message; `retry` and `code` are copied onto it when the server sends them.
export async function request(path,body,{signal,timeout=60000}={}) {
  const controller=new AbortController();const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)controller.abort();const timer=setTimeout(abort,timeout);
  try {const response=await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:controller.signal});
    const data=await response.json();if(!response.ok||data.ok===false)throw Object.assign(Error(data.error||data.stderr||`요청에 실패했습니다(${response.status})`),typeof data.retry==='boolean'?{retry:data.retry}:{},typeof data.code==='string'?{code:data.code}:{});return data;   // (retry: the AI server's word on asking again; code: the server's machine-readable failure, e.g. port_busy)
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
