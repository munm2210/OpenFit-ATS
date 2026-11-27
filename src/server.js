import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {analyze,profiles} from './scoring.js';
import {extractResume} from './documents.js';
import {extractJob} from './jobs.js';
import {openDatabase} from './database.js';
import {optimize} from './optimization.js';
import {resumeDocx} from './resume-export.js';

const assets=new Map(Object.entries({'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/tailor.js':['tailor.js','text/javascript'],'/style.css':['style.css','text/css']})
  .map(([path,[file,type]])=>[path,[readFileSync(new URL('../public/'+file,import.meta.url)),type]]));
function json(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
}
async function body(req,limit) {
  if(Number(req.headers['content-length'])>limit) throw Object.assign(new Error('Request exceeds size limit.'),{status:413});
  let size=0;
  const chunks=[];
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>limit) {req.resume(); throw Object.assign(new Error('Request exceeds size limit.'),{status:413});}
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function validText(value,min=20) {return typeof value==='string' && value.trim().length>=min && value.length<=60_000;}
export function createApp({database=':memory:',retention=7,allowRemote=false,allowedOrigin}={}) {
  const publicHost=allowedOrigin ? new URL(allowedOrigin).host : null;
  if(!Number.isInteger(retention)||retention<1||retention>365) throw new Error('RETENTION_DAYS must be 1 to 365.');
  const db=openDatabase(database,retention);
  const cleanup=setInterval(()=>db.cleanup(),3_600_000).unref();
  let active=0;
  let actions=0;
  let windowStart=Date.now();
  const server=createServer({requestTimeout:12000,headersTimeout:6000,maxHeaderSize:8192},async(req,res)=>{
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'");
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','no-store');
    const host=req.headers.host ?? '';
    const localHost=/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host);
    if(!localHost && host!==publicHost) return json(res,403,{error:'This host is not configured.'});
    const origin=req.headers.origin;
    const localOrigin=localHost && origin==='http://'+host;
    const path=req.url.split('?')[0];
    const method=req.method;
    const landingPage=method==='GET' && path==='/' && !origin &&
      req.headers['sec-fetch-mode']==='navigate' && req.headers['sec-fetch-dest']==='document';
    if((req.headers['sec-fetch-site']==='cross-site' && !landingPage) ||
       (origin && origin!==allowedOrigin && !localOrigin)) return json(res,403,{error:'This origin is not allowed.'});
    const asset=assets.get(path);
    if(asset && method==='GET') {res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8'}); return res.end(asset[0]);}
    if(method==='GET' && path==='/api/health') return json(res,200,{status:'ok'});
    if(method==='GET' && path==='/api/config') return json(res,200,{profiles,allowRemote});
    if(method==='GET' && path==='/api/history') return json(res,200,db.list());
    if(method==='GET' && /^\/api\/history\/[a-f0-9-]{36}$/.test(path)) {
      const result=db.get(path.split('/').at(-1));
      return json(res,result?200:404,result??{error:'Assessment not found.'});
    }
    if(!['POST','DELETE'].includes(method)) return json(res,404,{error:'Route not found.'});
    if(req.headers['x-openfit-request']!=='1') return json(res,403,{error:'Request header required.'});
    if(Date.now()-windowStart>60_000){actions=0;windowStart=Date.now();}
    if(++actions>50||active>=4) return json(res,429,{error:'Too many requests. Try again shortly.'});
    active++;
    try {
      if(method==='DELETE' && path==='/api/history') {db.clear();return json(res,200,{deleted:true});}
      if(method==='DELETE' && /^\/api\/history\/[a-f0-9-]{36}$/.test(path)) {
        const deleted=db.delete(path.split('/').at(-1));
        return json(res,deleted?200:404,{deleted});
      }
      if(method!=='POST') return json(res,404,{error:'Route not found.'});
      if(path==='/api/resume'){
        const name=decodeURIComponent(req.headers['x-file-name']??'');
        const mime=(req.headers['content-type']??'').split(';')[0];
        return json(res,200,await extractResume(await body(req,4_000_000),name,mime));
      }
      if(!['/api/job','/api/analyze','/api/optimize','/api/resume/docx'].includes(path)) return json(res,404,{error:'Route not found.'});
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')) return json(res,415,{error:'Use application/json.'});
      const data=JSON.parse(await body(req,800_000));
      if(!data || typeof data!=='object' || Array.isArray(data)) throw new RangeError('Provide a JSON object.');
      if(path==='/api/resume/docx'){
        if(!validText(data.resume)) throw new RangeError('Enter 20 to 60,000 characters of resume text.');
        const document=resumeDocx(data.resume);
        const parsed=await extractResume(document.bytes,'resume.docx',document.media);
        if(parsed.text!==data.resume.replace(/\r\n/g,'\n').trim()) throw new RangeError('DOCX text validation failed. Remove unsupported control characters and retry.');
        res.writeHead(200,{'Content-Type':document.media,'Content-Disposition':'attachment; filename="tailored-resume.docx"'});
        return res.end(document.bytes);
      }
      if(path==='/api/job'){
        if(!allowRemote) return json(res,403,{error:'URL import is disabled. Paste the job description.'});
        if(typeof data.url!=='string'||data.url.length>2048) throw new RangeError('Enter a valid job URL.');
        try{return json(res,200,await extractJob(data.url));}
        catch(error){return json(res,422,{error:error.message});}
      }
      if(!validText(data.resume)||!validText(data.job)) throw new RangeError('Enter 20 to 60,000 characters for both the resume and job description.');
      if(data.weights && (typeof data.weights!=='object' || Array.isArray(data.weights))) throw new RangeError('Provide a weight object.');
      if(path==='/api/optimize') return json(res,200,optimize(data.resume,data.job,data));
      const report=analyze(data.resume,data.job,{profile:data.profile,weights:data.weights,thresholds:data.thresholds});
      const title=typeof data.title==='string'&&data.title.trim()?data.title.trim().slice(0,120):'Untitled assessment';
      const id=data.save===true?db.save(title,report):null;
      return json(res,200,{id,title,report});
    } catch(error) {
      const expected=error instanceof RangeError||error instanceof SyntaxError||path==='/api/resume'||error.status;
      if(!expected) console.error('Assessment request failed',error.code??error.name);
      return json(res,error.status??(expected?400:500),{error:expected?(path==='/api/resume' && /^(?:Invalid|Select|Upload|No readable|Install|PDF|Unsupported|DOCX|Extracted)/.test(error.message)?error.message:error instanceof SyntaxError?'Invalid JSON body.':path==='/api/resume'?'The resume could not be read. Paste its text instead.':error.message):'The request could not be completed.'});
    } finally{active--;}
  });
  server.on('close',()=>{clearInterval(cleanup);db.close();});
  return server;
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const port=Number(process.env.PORT??3000);
  const host=process.env.LISTEN_HOST??'127.0.0.1';
  const {CODESPACES,CODESPACE_NAME,GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}=process.env;
  const codespaceOrigin=CODESPACES==='true' && CODESPACE_NAME && GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
    ? 'https://'+CODESPACE_NAME+'-'+port+'.'+GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
    : undefined;
  const server=createApp({database:process.env.DATABASE_PATH??'data/openfit.sqlite',retention:Number(process.env.RETENTION_DAYS??7),allowRemote:process.env.ENABLE_URL_IMPORT!=='0',allowedOrigin:process.env.PUBLIC_ORIGIN??codespaceOrigin});
  server.listen(port,host,()=>console.log('OpenFit ATS listening on port '+server.address().port));
}
