import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {BlockList,isIP} from 'node:net';
import {entities} from './documents.js';

const blocked=new BlockList();
for(const [host,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]]) blocked.addSubnet(host,bits,'ipv4');
const ipv6=new BlockList();
ipv6.addSubnet('2000::',3,'ipv6');
for(const [host,bits] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]]) blocked.addSubnet(host,bits,'ipv6');
export function publicAddress(address) {
  const version=isIP(address);
  return version===4 ? !blocked.check(address,'ipv4') : version===6 && ipv6.check(address,'ipv6') && !blocked.check(address,'ipv6');
}
export function validateUrl(input) {
  let url;
  try {url=new URL(input.trim().replace(/^https;\/\//i,'https://'));}
  catch {throw new Error('Enter a complete link beginning with https://.');}
  if(url.protocol!=='https:'||url.username||url.password||url.port||!url.hostname.includes('.')||url.hostname.endsWith('.')||isIP(url.hostname.replace(/[\[\]]/g,''))) throw new Error('Use a public HTTPS job posting hostname.');
  return url;
}
function get(url, address, signal) {
  return new Promise((resolve,reject)=>{
    const req=request(url,{signal,agent:false,autoSelectFamily:false,lookup:(_host,_options,cb)=>cb(null,address.address,address.family),'headers':{'User-Agent':'OpenFitATS/0.1','Accept-Encoding':'identity'}}, res=>{
      const chunks=[];
      let size=0;
      res.on('data', chunk=>{
        size+=chunk.length;
        if(size>1_500_000) req.destroy(new Error('Page exceeds the size limit.'));
        else chunks.push(chunk);
      });
      res.on('error',reject);
      res.on('end',()=>resolve({status:res.statusCode,type:res.headers['content-type']??'',location:res.headers.location,body:Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error',reject);
    req.end();
  });
}
function htmlText(html) {
  return entities(html.replace(/<(script|style|nav|footer|header|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<br\b[^>]*>|<\/(?:p|li|div|h[1-6]|section|tr)\s*>/gi,'\n').replace(/<[^>]*>/g,' '))
    .replace(/[^\S\n]+/g,' ').split('\n').map(line=>line.trim()).filter(Boolean).join('\n');
}
export function jobFromHtml(html) {
  for(const script of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    let data;
    try {data=JSON.parse(script[1]);} catch {continue;}
    const queue=[data];
    for(let i=0;i<queue.length && i<2000;i++){
      const item=queue[i];
      if(!item || typeof item!=='object') continue;
      if([item['@type']].flat().includes('JobPosting') && typeof item.description==='string'){
        const text=[htmlText(item.description),...['responsibilities','qualifications','experienceRequirements','educationRequirements'].flatMap(key=>typeof item[key]==='string' && !item.description.includes(item[key])?[key.replace(/([A-Z])/g,' $1')+': '+htmlText(item[key])]:[])].join('\n');
        if(text.length>=80) return {text:text.slice(0,60_000),title:String(item.title??'').slice(0,200),company:String(item.hiringOrganization?.name??'').slice(0,200),location:String(item.jobLocation?.address?.addressLocality??'').slice(0,200), method:'JobPosting structured data'};
      }
      for(const child of Object.values(item)) if(child && typeof child==='object' && queue.length<2000) queue.push(child);
    }
  }
  const main=html.match(/<(main|article)\b[^>]*>([\s\S]*?)<\/\1\s*>/i)?.[2] ??
    html.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1];
  const text=main && htmlText(main);
  if(text?.length>=180 && /responsibilit|qualifications|job description/iu.test(text)) return {text:text.slice(0,60_000),method:'Main page content'};
  throw new Error('A job description could not be extracted. Paste the posting text instead.');
}
function normalizePath(path) {
  return path.replace(/%[\da-f]{2}|[^\x00-\x7f]/giu,part=>{
    if (!part.startsWith('%')) return encodeURIComponent(part);
    const decoded=String.fromCharCode(parseInt(part.slice(1),16));
    return /^[a-z\d._~-]$/i.test(decoded)?decoded:part.toUpperCase();
  });
}
export function robotsAllow(text, url) {
  const groups=[];
  let group;
  for (const line of text.split(/\r?\n/)) {
    const rule=line.split('#',1)[0].match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);
    if (!rule) continue;
    const [,field,value]=rule;
    const key=field.toLowerCase();
    if (key==='user-agent') {
      if (!group || group.hasRules) {group={agents:[],rules:[],hasRules:false};groups.push(group);}
      group.agents.push(value.toLowerCase());
    } else if (group) {
      group.hasRules=true;
      if (value.startsWith('/')) group.rules.push({allow:key==='allow',value:normalizePath(value)});
    }
  }
  const exact=groups.filter(g=>g.agents.includes('openfitats'));
  const applicable=exact.length?exact:groups.filter(g=>g.agents.includes('*'));
  let best={length:-1,allow:true};
  const target=normalizePath(url.pathname+url.search);
  for (const {rules} of applicable) for (const {allow,value} of rules) {
    const anchored=value.endsWith('$');
    const pattern=anchored?value.slice(0,-1):value;
    const parts=pattern.split('*');
    const prefix=parts[0];
    if (!target.startsWith(prefix)) continue;
    const suffix=anchored && parts.length>1?parts.at(-1):'';
    if (suffix && !target.endsWith(suffix)) continue;
    let offset=prefix.length;
    for (const part of parts.slice(1,anchored?-1:undefined)) {
      const position=target.indexOf(part,offset);
      if (position<0) {offset=-1;break;}
      offset=position+part.length;
    }
    if (offset<0 || (anchored && (parts.length===1?target!==prefix:offset>target.length-suffix.length))) continue;
    if (value.length>best.length || (value.length===best.length && allow)) best={length:value.length,allow};
  }
  return best.allow;
}
async function resolvePublic(url) {
  let timer;
  const addresses=await Promise.race([
    lookup(url.hostname,{all:true,verbatim:true}).finally(()=>clearTimeout(timer)),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('DNS lookup timed out.')),2500);})
  ]);
  if(!addresses.length || addresses.some(a=>!publicAddress(a.address))) throw new Error('Job URL must resolve to public IP addresses.');
  return addresses.find(a=>a.family===4)??addresses[0];
}
export async function extractJob(input) {
  let url=validateUrl(input);
  const signal=AbortSignal.timeout(12000);
  for (let hop=0;hop<4;hop++) {
    let address,robots,page;
    try {
      address=await resolvePublic(url);
      robots=await get(new URL('/robots.txt',url),address,signal);
    } catch {
      throw new Error('The posting host could not be reached or verified. Paste the job description instead.');
    }
    if (![404,410].includes(robots.status) &&
        (robots.status!==200 || !/^text\/plain\b/i.test(robots.type) || !robotsAllow(robots.body,url))) {
      throw new Error('The site restricts automated access or its access rules could not be verified. Paste the job description instead.');
    }
    try {page=await get(url,address,signal);}
    catch {throw new Error('The posting did not respond in time or exceeded the size limit. Paste the job description instead.');}
    if ([301,302,303,307,308].includes(page.status) && page.location) {
      try {url=validateUrl(new URL(page.location,url).href);}
      catch {throw new Error('The posting redirects to an unsupported address. Paste the job description instead.');}
      continue;
    }
    if(page.status!==200 || !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(page.type) ||
      /noindex|nofollow|noai/i.test(page.body.match(/<meta\b[^>]*name\s*=\s*["']robots["'][^>]*>/i)?.[0]??'')) {
      throw new Error('The site did not return an accessible HTML posting. Paste the job description instead.');
    }
    return {...jobFromHtml(page.body),url:url.href};
  }
  throw new Error('The posting redirected too many times. Paste the job description instead.');
}
