import {createServer} from "node:http";
import {readFile,stat} from "node:fs/promises";
import {resolve,relative,isAbsolute,extname} from "node:path";
const root=resolve(process.argv[2]??""),port=Number(process.argv[3]??5319);
if(!process.argv[2]||!Number.isInteger(port)||port<1024||port>65535)throw new Error("Provide a workspace root and valid local port");
const types={'.html':'text/html; charset=utf-8','.json':'application/json; charset=utf-8','.wav':'audio/wav','.png':'image/png'};
createServer(async(req,res)=>{
 try{
  if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405).end();return;}
  const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname),file=resolve(root,'.'+(path==='/'?'/quality.html':path)),rel=relative(root,file);
  if(isAbsolute(rel)||rel==='..'||rel.startsWith('..\\')||rel.startsWith('../')||!types[extname(file)]){res.writeHead(403).end();return;}
  const info=await stat(file);if(!info.isFile()){res.writeHead(404).end();return;}
  const header={'Content-Type':types[extname(file)],'Cache-Control':'no-store','Accept-Ranges':'bytes'};
  if(req.method==='HEAD'){res.writeHead(200,{...header,'Content-Length':info.size}).end();return;}
  const data=await readFile(file),range=req.headers.range;
  if(range){const match=/^bytes=(\d+)-(\d*)$/.exec(range);if(!match){res.writeHead(416).end();return;}
   const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),data.length-1):data.length-1;
   if(!Number.isSafeInteger(start)||start>end||start>=data.length){res.writeHead(416,{'Content-Range':`bytes */${data.length}`}).end();return;}
   res.writeHead(206,{...header,'Content-Range':`bytes ${start}-${end}/${data.length}`,'Content-Length':end-start+1});res.end(data.subarray(start,end+1));
  }else{res.writeHead(200,{...header,'Content-Length':data.length});res.end(data);}
 }catch(e){res.writeHead(e instanceof URIError?400:404).end();}
}).listen(port,'127.0.0.1',()=>console.log(`Local quality comparison: http://127.0.0.1:${port}/`));
