import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateRawSync} from 'node:zlib';
import {analyze,profiles,requirements} from '../src/scoring.js';
import {extractResume} from '../src/documents.js';
import {publicAddress,validateUrl,jobFromHtml,extractJob,robotsAllow} from '../src/jobs.js';
import {openDatabase} from '../src/database.js';
import {createApp} from '../src/server.js';

const resume='Skills\nKubernetes, solid-state drives and AWS\nExperience\nDeployed Kubernetes on AWS.\nDesigned SSD telemetry for enterprise storage.\nEducation\nBachelor degree.';
const job='Required qualifications\nKubernetes on AWS\nSSD telemetry\nPMP certification\nPreferred qualifications\nPostgreSQL';
const score=()=>analyze(resume,job);

test('applied weights normalize and missing mandatory requirements are flagged',()=>{
  const report=score();
  assert.equal(report.mandatory,1);
  assert.equal(report.rows.find(r=>r.requirement==='SSD telemetry').score,1);
  assert.equal(report.rows.find(r=>r.requirement==='PMP certification').status,'Not evidenced');
  assert.ok(report.missingKeywords.includes('pmp'));
  assert.ok(Math.abs(report.dimensions.reduce((sum,d)=>sum+d.weight,0)-100)<1e-9);
  assert.ok(analyze('Created pastry recipes and baked cakes.',job).overall<report.overall);
  assert.deepEqual(score(),score());
});
test('counterfactual identity fields and duplicated keywords leave fit unchanged',()=>{
  const modified='Name: Sample Person\nReligion: Sample\nGender: Sample\nAge: 60\n'+resume+'\n'+('Kubernetes '.repeat(25));
  assert.equal(analyze(modified,job).overall,score().overall);
});
test('profiles and custom thresholds are validated',()=>{
  for(const profile of Object.keys(profiles)) assert.doesNotThrow(()=>analyze(resume,job,{profile}));
  assert.throws(()=>analyze(resume,job,{weights:{mandatory:100}}),RangeError);
  assert.throws(()=>analyze(resume,job,{thresholds:[90,80,80,60,40]}),RangeError);
  assert.deepEqual(requirements('Benefits\nFree lunch'),[]);
});
test('explicit years of relevant experience outrank missing duration',()=>{
  const description='Required qualifications\n5 years of Kubernetes experience';
  const less=analyze('Experience\n2 years of Kubernetes experience',description);
  const enough=analyze('Experience\n7 years of Kubernetes experience',description);
  assert.equal(enough.overall,100);
  assert.ok(less.overall<enough.overall);
});
test('TXT validates content type and UTF-8',async()=>{
  const doc=await extractResume(Buffer.from(resume),'resume.txt','text/plain');
  assert.equal(doc.text,resume);
  await assert.rejects(extractResume(Buffer.from([255]),'resume.txt','text/plain'));
  await assert.rejects(extractResume(Buffer.from(resume),'resume.pdf','text/plain'));
  await assert.rejects(extractResume(Buffer.alloc(4_000_001),'resume.txt','text/plain'));
});
function docx(xml){
  const filename=Buffer.from('word/document.xml');
  const data=deflateRawSync(xml);
  const entry=Buffer.alloc(30);
  entry.writeUInt32LE(0x04034b50);
  entry.writeUInt16LE(filename.length,26);
  const directory=Buffer.alloc(46);
  directory.writeUInt32LE(0x02014b50);
  directory.writeUInt16LE(8,10);
  directory.writeUInt32LE(data.length,20);
  directory.writeUInt32LE(Buffer.byteLength(xml),24);
  directory.writeUInt16LE(filename.length,28);
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1,10);
  end.writeUInt32LE(entry.length+filename.length+data.length,16);
  return Buffer.concat([entry,filename,data,directory,filename,end]);
}
test('DOCX extracts paragraphs and entities without executing XML',async()=>{
  const xml='<w:document><w:p><w:r><w:t>Cloud &amp; storage</w:t></w:r></w:p><w:p><w:t>Built telemetry</w:t></w:p></w:document>';
  assert.equal((await extractResume(docx(xml),'resume.docx','application/zip')).text,'Cloud & storage\nBuilt telemetry');
  await assert.rejects(extractResume(Buffer.from('bad archive'),'resume.docx','application/zip'));
});
test('URL policy rejects non-public schemes, hosts and addresses',async()=>{
  for(const url of ['http://example.com','https://127.0.0.1','https://[::1]','https://u:p@example.com','https://example.com:8443']) assert.throws(()=>validateUrl(url));
  for(const ip of ['127.0.0.1','10.1.1.1','169.254.169.254','100.64.0.1','::ffff:127.0.0.1','fd00::1','2001:db8::1']) assert.equal(publicAddress(ip),false);
  assert.equal(publicAddress('8.8.8.8'),true);
  assert.equal(publicAddress('2606:4700:4700::1111'),true);
  await assert.rejects(extractJob('https://127.0.0.1'));
});
test('posting URL typo and path-specific robots rules',()=>{
  const url=validateUrl(' https;//example.com/jobs/engineering ');
  assert.equal(url.href,'https://example.com/jobs/engineering');
  assert.equal(robotsAllow('User-agent: OtherBot\nDisallow: /\nUser-agent: *\nDisallow: /admin',url),true);
  assert.equal(robotsAllow('User-agent: *\nDisallow: /jobs',url),false);
  assert.equal(robotsAllow('User-agent: *\nDisallow: /jobs\nAllow: /jobs/engineering$',url),true);
  assert.equal(robotsAllow('User-agent: *\nDisallow: /j%6Fbs/*engineering$',url),false);
});
test('structured descriptions are normalized and unrelated pages rejected',()=>{
  const html='<script type="application/ld+json">'+JSON.stringify({'@graph':[{'@type':'JobPosting',title:'Lead',description:'<p>Required qualifications</p><p>Deploy Kubernetes clusters and maintain enterprise storage telemetry.</p>',hiringOrganization:{name:'Example'}}]})+'</script>';
  const job=jobFromHtml(html);
  assert.equal(job.company,'Example');
  assert.match(job.text,/qualifications\nDeploy Kubernetes/);
  assert.throws(()=>jobFromHtml('<main>Just a website</main>'));
});
test('database persists and uses bound parameters for saved assessments',()=>{
  const dir=mkdtempSync(join(tmpdir(),'openfit-'));
  const path=join(dir,'test.sqlite');
  try {
    const db=openDatabase(path,7);
    const id=db.save("Test'); DROP TABLE assessments;--",score());
    db.close();
    const restored=openDatabase(path,7);
    assert.match(restored.get(id).title,/DROP TABLE/);
    assert.equal(restored.list().length,1);
    assert.equal(restored.delete(id),true);
    assert.equal(restored.get(id),undefined);
    restored.close();
  } finally{rmSync(dir,{recursive:true,force:true});}
});
test('HTTP handlers serve dashboard, process text, persist explicitly and delete',async t=>{
  const server=createApp();
  t.after(()=>server.emit('close'));
  function fetch(path,{method='GET',headers={},body}={}){
    return new Promise(resolve=>{
      const req=Object.assign(Readable.from(body===undefined?[]:[Buffer.from(body)]),{method,url:path,headers:{host:'127.0.0.1',...headers}});
      const responseHeaders=new Headers();
      let status;
      server.emit('request',req,{
        setHeader(key,value){responseHeaders.set(key,value);},
        writeHead(code,values){status=code;for(const [key,value] of Object.entries(values)) responseHeaders.set(key,value);},
        end(data){resolve(new Response(data,{status,headers:responseHeaders}));}
      });
    });
  }
  const base='';
  const headers={'content-type':'application/json','x-openfit-request':'1'};
  const post=(path,data,extra={})=>fetch(base+'/api/'+path,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)});
  const page=await fetch('/');
  assert.match(await page.text(),/See how your resume fits/);
  assert.match(page.headers.get('content-security-policy'),/object-src 'none'/);
  const navigation={'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document'};
  assert.equal((await fetch('/',{headers:navigation})).status,200);
  assert.equal((await fetch('/api/history',{headers:navigation})).status,403);
  assert.equal((await post('analyze',{resume,job},navigation)).status,403);
  assert.equal((await post('analyze',{resume,job},{origin:'https://example.com'})).status,403);
  assert.equal((await post('job',{url:'https://example.com'})).status,403);
  assert.equal((await post('analyze',null)).status,400);
  const upload=await fetch(base+'/api/resume',{method:'POST',headers:{...headers,'content-type':'text/plain','x-file-name':'test.txt'},body:resume});
  assert.equal((await upload.json()).text,resume);
  assert.equal((await (await post('analyze',{resume,job})).json()).id,null);
  const saved=await (await post('analyze',{resume,job,save:true,title:'Sample'})).json();
  const draft=await (await post('optimize',{resume,job,target:90})).json();
  assert.equal(draft.baseline.overall,saved.report.overall);
  assert.ok(draft.report.overall>=draft.baseline.overall);
  assert.equal((await post('optimize',{resume,job,evidence:'Deployed a test service.'})).status,400);
  const word=await post('resume/docx',{resume:draft.resume});
  assert.equal(word.status,200);
  assert.equal(word.headers.get('content-disposition'),'attachment; filename="tailored-resume.docx"');
  assert.equal(Buffer.from(await word.arrayBuffer()).readUInt32LE(0),0x04034b50);
  assert.equal(saved.report.mandatory,1);
  assert.equal((await (await fetch(base+'/api/history')).json()).length,1);
  assert.equal((await fetch(base+'/api/history/'+saved.id,{method:'DELETE',headers})).status,200);
  assert.equal((await fetch(base+'/api/history/'+saved.id)).status,404);
});
