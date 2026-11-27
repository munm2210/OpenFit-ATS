let tailoring;
let scoringInput;
const evidenceKey='openfit.confirmed-evidence.v1';
const draft=()=>$('tailor-draft').value;
function tailorStatus(message){$('tailor-status').textContent=message;}
function tailorAction(button,action){
  button.disabled=true;
  tailorStatus('');
  Promise.resolve().then(action).catch(error=>tailorStatus(error.message)).finally(()=>{button.disabled=false;});
}
try {$('career-evidence').value=localStorage.getItem(evidenceKey)??'';} catch {}
$('remember-evidence').onclick=()=>tailorAction($('remember-evidence'),()=>{
  if(!$('career-evidence').value.trim()||!$('confirm-evidence').checked) throw new Error('Enter evidence and confirm it before remembering it.');
  localStorage.setItem(evidenceKey,$('career-evidence').value);
  tailorStatus('Evidence saved in this browser.');
});
$('forget-evidence').onclick=()=>tailorAction($('forget-evidence'),()=>{
  localStorage.removeItem(evidenceKey);
  $('career-evidence').value='';
  $('confirm-evidence').checked=false;
  tailorStatus('Remembered evidence cleared.');
});
$('tailor-run').onclick=()=>tailorAction($('tailor-run'),async()=>{
  const input={job:$('job').value,profile:$('profile').value,
    weights:Object.fromEntries([...$('weights').querySelectorAll('input')].map(i=>[i.name,i.valueAsNumber])),
    thresholds:$('thresholds').value.split(',').map(value=>Number(value.trim()))};
  const selected=$('fit-target').value;
  const result=await post('optimize',{...input,resume:$('resume').value,evidence:$('career-evidence').value,
    confirmed:$('confirm-evidence').checked,target:selected==='maximum'?selected:Number(selected)});
  scoringInput=input;
  tailoring=result;
  $('tailor-draft').value=result.resume;
  $('tailor-output').hidden=false;
  showTailorScore(result.report,'Generated draft');
  const audit=section('Changes and supporting evidence');
  audit.append(result.changes.length
    ?table(['Change','Original or confirmed evidence','Revised text','Source'],result.changes.map(c=>[c.reason,c.before||c.evidence||'',c.after,c.source]))
    :el('p','The original text was the best version found with the evidence available.'));
  const gaps=section('Remaining gaps');
  gaps.append(result.gaps.length
    ?table(['Requirement','Priority','Evidence','Clarification'],result.gaps.map(g=>[g.requirement,g.priority,g.evidence||g.kind,g.question]))
    :el('p','All identified requirements have strong evidence in this draft.'));
  const rounds=section('Optimization rounds');
  rounds.append(table(['Version','Internal fit','Mandatory gaps'],result.versions.map(v=>[v.label,v.score+'%',v.mandatory])));
  $('tailor-details').replaceChildren(audit,gaps,rounds);
  tailorStatus(result.stopReason);
});
function showTailorScore(report,label){
  const delta=report.overall-tailoring.baseline.overall;
  const target=tailoring.target==='maximum'?'Best available':tailoring.target+'%';
  $('tailor-summary').replaceChildren(el('h3',label),
    el('p','Baseline '+tailoring.baseline.overall+'% · Draft '+report.overall+'% · Change '+(delta>=0?'+':'')+delta+' points · Target '+target),
    el('p','ATS text checks '+tailoring.baseline.ats+'% → '+report.ats+'% · Mandatory gaps '+tailoring.baseline.mandatory+' → '+report.mandatory),
    el('p','These are internal estimates. Employer screening outcomes may differ.','subtle'));
}
$('draft-score').onclick=()=>tailorAction($('draft-score'),async()=>{
  const result=await post('analyze',{...scoringInput,resume:draft()});
  showTailorScore(result.report,'Edited draft');
  tailorStatus('Edits were rescored. Review the factual accuracy of manually edited claims.');
});
$('restore-draft').onclick=()=>{
  $('tailor-draft').value=tailoring.resume;
  showTailorScore(tailoring.report,'Generated draft');
  tailorStatus('Generated draft restored.');
};
$('tailor-draft').addEventListener('input',()=>tailorStatus('Draft edited. Score it again to update the comparison.'));
function downloadResume(blob,format){
  const url=URL.createObjectURL(blob);
  const link=el('a');link.href=url;link.download='tailored-resume.'+format;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
for(const button of document.querySelectorAll('[data-resume-format]')) button.onclick=()=>tailorAction(button,async()=>{
  const format=button.dataset.resumeFormat;
  const text=draft();
  if(!text.trim()) throw new Error('Add resume text before exporting.');
  if(format==='docx'){
    const response=await fetch('/api/resume/docx',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({resume:text})});
    if(!response.ok) throw new Error((await response.json()).error);
    downloadResume(await response.blob(),format);
    tailorStatus('DOCX exported and text round-trip checked.');
    return;
  }
  let output=text;
  if(format==='html') output='<!doctype html><html lang="en"><meta charset="utf-8"><title>Resume</title><body>'+el('pre',text).outerHTML+'</body></html>';
  if(format==='json') output=JSON.stringify({resume:text},null,2);
  if(format==='md') output=text.split('\n').map(line=>line.replace(/[\\<>&*_\x60#\[\]|]/g,'\\$&')).join('  \n');
  downloadResume(new Blob([output],{type:{html:'text/html',json:'application/json',md:'text/markdown',txt:'text/plain'}[format]}),format);
});
$('draft-print').onclick=()=>{
  $('resume-print').querySelector('pre').textContent=draft();
  document.body.classList.add('printing-resume');
  window.addEventListener('afterprint',()=>document.body.classList.remove('printing-resume'),{once:true});
  window.print();
};
