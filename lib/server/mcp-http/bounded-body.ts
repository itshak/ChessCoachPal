/** Enforce the actual streamed body limit even for chunked requests. */
export async function boundedBody(req:Request,maxBytes:number){
  const declared=req.headers.get("content-length");
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))return null;
  const reader=req.body?.getReader();
  if(!reader)return "";
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxBytes){await reader.cancel();return null;}
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  }catch{return null;}
  finally{reader.releaseLock();}
}
