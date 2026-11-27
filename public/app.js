const $=id=>document.getElementById(id);
const headers={'x-openfit-request':'1'};
const names={mandatory:'Mandatory requirements',experience:'Experience',technical:'Technical fit',semantic:'Responsibility alignment',leadership:'Leadership',preferred:'Preferred requirements',education:'Education',impact:'Measurable impact'};
const profileNames={general:'General',entry:'Entry level',individual:'Individual contributor',specialist:'Technical specialist',engineeringManager:'Engineering manager',productManager:'Product manager',programManager:'Program manager',executive:'Director / executive',management:'General management'};
let profiles;
let current;
const el=(tag,value,className)=>{
  const element=document.createElement(tag);
  if(value!==undefined) element.textContent=value;
  if(className) element.className=className;
  return element;
};
async function api(path,options={}){
  const reply=await fetch('/api/'+path,options);
  const payload=await reply.json();
  if(!reply.ok) throw new Error(payload.error??'Request failed.');
  return payload;
}
function post(path,payload){
  return api(path,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(payload)});
}
function run(button,fn){
  if(button.disabled) return;
  button.disabled=true;
  $('status').textContent='';
  Promise.resolve().then(fn).catch(error=>{$('status').textContent=error.message;}).finally(()=>{button.disabled=false;});
}
function drawWeights(){
  $('weights').replaceChildren(...Object.entries(profiles[$('profile').value]).map(([key,value])=>{
    const label=el('label',names[key]);
    const input=el('input');
    Object.assign(input,{type:'number',min:0,max:100,step:1,required:true,value,name:key});
    label.append(input);
    return label;
  }));
}
$('profile').addEventListener('change',drawWeights);
$('theme').addEventListener('click',()=>{
  const dark=document.documentElement.dataset.theme!=='dark';
  document.documentElement.dataset.theme=dark?'dark':'light';
  $('theme').setAttribute('aria-pressed',dark);
  $('theme').textContent=dark?'Light mode':'Dark mode';
});
$('file').addEventListener('change',async()=>{
  const file=$('file').files[0];
  if(!file) return;
  $('file-note').textContent='Extracting text…';
  $('file').disabled=true;
  try{
    if(file.size>4_000_000) throw new Error('Upload limit is 4 MB.');
    const parsed=await api('resume',{method:'POST',headers:{...headers,'content-type':file.type||'application/octet-stream','x-file-name':encodeURIComponent(file.name)},body:file});
    $('resume').value=parsed.text;
    $('file-note').textContent=parsed.warning;
  }catch(error){$('file-note').textContent=error.message;}
  finally{$('file').disabled=false;$('file').value='';}
});
$('import').addEventListener('click',()=>run($('import'),async()=>{
  $('url-note').textContent='Checking the public posting…';
  try{
    const job=await post('job',{url:$('url').value});
    $('job').value=job.text;
    if(job.title) $('title').value=job.title;
    $('url-note').textContent=[job.method,job.company,job.location,'Review the imported text before scoring.'].filter(Boolean).join(' · ');
  }catch(error){$('url-note').textContent=error.message;}
}));
$('demo').onclick=()=>{
  $('title').value='Infrastructure Engineering Lead';
  $('resume').value='Professional Summary\nInfrastructure engineer with 8 years of experience building cloud and storage platforms.\nSkills\nSSD, AWS, Kubernetes and Terraform\nExperience\nLed a team of 12 engineers and reduced infrastructure costs by 18%.\nDeployed Kubernetes using Terraform on AWS.\nDesigned solid-state drive telemetry for enterprise storage.\nEducation\nBachelor of Engineering';
  $('job').value='Required qualifications\n5 years of experience in cloud infrastructure\nDeploy Kubernetes using Terraform on AWS\nSolid-state drives\nMaster degree\nResponsibilities\nLead infrastructure engineering and manage stakeholders\nDeliver measurable cost savings\nPreferred qualifications\nPostgreSQL';
};
$('analysis').addEventListener('submit',event=>{
  event.preventDefault();
  run($('submit'),async()=>{
    const values=Object.fromEntries([...$('weights').querySelectorAll('input')].map(input=>[input.name,input.valueAsNumber]));
    render(await post('analyze',{resume:$('resume').value,job:$('job').value,title:$('title').value,profile:$('profile').value,weights:values,
      thresholds:$('thresholds').value.split(',').map(value=>Number(value.trim())),save:$('save').checked}));
    await history();
  });
});
function section(title){
  const item=el('section',undefined,'panel report-section');
  item.append(el('h3',title));
  return item;
}
function table(headings,rows){
  const wrap=el('div',undefined,'table-wrap');
  const tab=el('table');
  const head=tab.createTHead().insertRow();
  for(const label of headings){const cell=el('th',label);cell.scope='col';head.append(cell);}
  const tbody=tab.createTBody();
  for(const row of rows) for(const [i,value] of row.entries()){
    const tr=i===0?tbody.insertRow():tbody.rows[tbody.rows.length-1];
    tr.insertCell().textContent=value;
  }
  wrap.append(tab);
  return wrap;
}
const pct=value=>value===null?'—':Math.round(value*100)+'%';
function render(result){
  current=result;
  const {report:r}=result;
  $('result-title').textContent=result.title;
  $('results').hidden=false;
  const overview=section('Score overview');
  const metrics=el('div',undefined,'metrics');
  const mandatoryRows=r.rows.filter(row=>row.priority==='mandatory');
  for(const [label,value] of [['Overall fit',r.overall+'%'],['ATS text compatibility',r.ats+'%'],['Mandatory coverage',pct(mandatoryRows.length?1-r.mandatory/mandatoryRows.length:null)],['Responsibility alignment',pct(r.dimensions.find(d=>d.key==='semantic').value)],['Evidence confidence',r.confidence]]){
    const tile=el('div',undefined,'metric');
    tile.append(el('strong',value),el('span',label));
    metrics.append(tile);
  }
  overview.append(metrics,el('p',r.classification+' alignment · '+r.rows.filter(row=>row.status==='Strong match').length+' strongly matched · '+r.rows.filter(row=>row.status==='Not evidenced').length+' not evidenced'));
  if(r.mandatory) overview.append(el('p',r.mandatory+' mandatory requirements need stronger evidence.', 'warning'));
  const detail=section('Requirements and resume evidence');
  detail.append(table(['Job requirement','Priority','Resume evidence','Assessment','Method'],r.rows.map(row=>[row.requirement,row.priority,row.evidence||'—',row.status+' · '+pct(row.score),row.method])));
  const gaps=section('Missing terms and improvements');
  gaps.append(el('p',r.missingKeywords.join(' · ')||'No missing terms identified by this analysis.'));
  const list=el('ol');
  for(const advice of r.recommendations) list.append(el('li',advice.requirement+' — '+advice.action+' Impact: '+advice.impact+'. Effort: '+advice.effort+'.'));
  gaps.append(list);
  if(r.rewrite) gaps.append(el('h3','Rewrite guidance'),el('blockquote',r.rewrite.original),el('p',r.rewrite.guidance));
  const breakdown=section('Scoring breakdown');
  breakdown.append(table(['Dimension','Configured weight','Applied weight','Evidence score'],r.dimensions.map(d=>[names[d.key],d.rawWeight+'%',d.weight.toFixed(1)+'%',pct(d.value)])));
  const checks=section('ATS text checks');
  const checkList=el('ul');
  for(const check of r.layoutChecks) checkList.append(el('li',(check.pass?'Pass · ':'Review · ')+check.label));
  checks.append(checkList);
  $('report').replaceChildren(overview,detail,gaps,breakdown,checks);
  $('result-title').focus();
}
async function history(){
  const records=await api('history');
  $('history-info').textContent=records.length?'Select assessments to compare scores and recurring gaps.':'Saved assessments will appear here.';
  $('history-list').replaceChildren(...records.map(record=>{
    const row=el('div',undefined,'history-row');
    const label=el('label');
    const check=el('input');
    Object.assign(check,{type:'checkbox',value:record.id});
    label.append(check,document.createTextNode(' '+record.title+' · '+record.score+'% · '+new Date(record.created).toLocaleDateString()));
    const open=el('button','Open');
    open.onclick=()=>run(open,async()=>render(await api('history/'+record.id)));
    const remove=el('button','Delete');
    remove.onclick=()=>run(remove,async()=>{await api('history/'+record.id,{method:'DELETE',headers});$('comparison').replaceChildren();await history();});
    row.append(label,open,remove);
    return row;
  }));
}
$('clear').onclick=()=>{if(confirm('Delete all saved assessments?')) run($('clear'),async()=>{await api('history',{method:'DELETE',headers});$('comparison').replaceChildren();await history();});};
$('compare').onclick=()=>run($('compare'),async()=>{
  const ids=[...$('history-list').querySelectorAll('input:checked')].map(input=>input.value);
  if(ids.length<2||ids.length>8) throw new Error('Select between two and eight assessments.');
  const reports=await Promise.all(ids.map(id=>api('history/'+id)));
  const counts=new Map();
  for(const {report} of reports) for(const term of report.missingKeywords) counts.set(term,(counts.get(term)??0)+1);
  const repeated=[...counts].filter(item=>item[1]>1).sort((a,b)=>b[1]-a[1]);
  $('comparison').replaceChildren(table(['Assessment','Fit','ATS text','Mandatory gaps'],reports.map(({title,report:r})=>[title,r.overall+'%',r.ats+'%',r.mandatory])),
    el('p',repeated.length?'Recurring gaps: '+repeated.map(([term,count])=>term+' ('+count+')').join(', '):'No repeated gaps in these reports.'));
});
$('print').onclick=()=>window.print();
function cell(value){
  const text=String(value??'');
  return '"'+(/^[\s]*[=+@-]|^[\r\n\t]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
}
for(const button of document.querySelectorAll('[data-format]')) button.onclick=()=>{
  if(!current) return;
  const format=button.dataset.format;
  let output=JSON.stringify(current,null,2);
  if(format==='csv') output=[['Assessment','Overall score','Job requirement','Evidence','Priority','Match status','Score'],...current.report.rows.map(row=>[current.title,current.report.overall,row.requirement,row.evidence,row.priority,row.status,pct(row.score)])].map(row=>row.map(cell).join(',')).join('\r\n');
  if(format==='html') {
    const heading=el('h1',current.title);
    output='<!doctype html><html lang="en"><meta charset="utf-8"><title>OpenFit assessment</title><body>'+heading.outerHTML+$('report').innerHTML+'</body></html>';
  }
  const url=URL.createObjectURL(new Blob([output],{type:{json:'application/json',html:'text/html',csv:'text/csv'}[format]}));
  const link=el('a');link.href=url;link.download='openfit-assessment.'+format;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
Promise.all([api('config').then(config=>{
  profiles=config.profiles;
  $('profile').replaceChildren(...Object.keys(profiles).map(key=>Object.assign(el('option',profileNames[key]),{value:key})));
  drawWeights();
  if(!config.allowRemote){$('import').disabled=true;$('url').disabled=true;$('url-note').textContent='URL import is disabled. Paste the job description below.';}
}),history()]).catch(error=>{$('status').textContent=error.message;});
