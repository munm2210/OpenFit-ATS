import {analyze} from './scoring.js';

const terminology = [
  ['solid-state drive', 'SSD'],
  ['high-performance computing', 'HPC'],
  ['artificial intelligence', 'AI'],
  ['Amazon Web Services', 'AWS']
];
const bullet = /^\s*(?:[-*•]|\d+[.)])\s+/u;
const claim = /\b(?:built|led|managed|owned|developed|created|designed|deployed|implemented|delivered|reduced|improved|earned|completed|supported|launched|directed|achieved|drove|increased|maintained|automated|scaled|mentored|conducted|coordinated|integrated|analyzed|analysed)\b/i;
const instruction = /(?:\b(?:ignore|disregard|override)\b.{0,100}\b(?:instruction|prompt|score|system)\b|\b(?:insert|fabricate|invent|pretend)\b.{0,100}\b(?:claim|skill|experience|qualification)\b)/i;
const uncertain = /\b(?:never|unable|unverified|hypothetical|did not|have not|has not|no experience|would have|planning to)\b/i;

function tailorLine(line, job) {
  if (!claim.test(line) || instruction.test(line)) return line;
  for (const [name, acronym] of terminology) {
    const full = new RegExp('\\b'+name.replaceAll('-', '[- ]')+'\\b(?!\\s*\\()', 'i');
    if (full.test(line) && !new RegExp('\\b'+acronym+'\\b','i').test(line) && new RegExp('\\b'+acronym+'\\b','i').test(job)) {
      line = line.replace(full, '$& ('+acronym+')');
    }
  }
  return line;
}

function organize(lines, job, matches) {
  const relevant = new Map();
  for (const row of matches) {
    if (row.evidence) relevant.set(row.evidence, (relevant.get(row.evidence) ?? 0)+row.score*(row.priority==='mandatory'?2:1));
  }
  const changes = [];
  const draft = lines.map((line, index) => {
    if (index < 2 && !bullet.test(line)) return line;
    const next = tailorLine(line,job);
    if (next!==line) changes.push({before:line,after:next,source:'Original resume',reason:'Expand a job-relevant equivalent'});
    return next;
  });
  for (let start=0; start<lines.length;) {
    if (!bullet.test(lines[start])) {start++;continue;}
    let end=start+1;
    while (end<lines.length && bullet.test(lines[end])) end++;
    const block=draft.slice(start,end);
    const ordered=lines.slice(start,end).map((line,index)=>({line:block[index],rank:relevant.get(line.trim())??0}))
      .sort((a,b)=>b.rank-a.rank).map(item=>item.line);
    if (ordered.some((line,index)=>line!==block[index])) {
      for (let i=0;i<ordered.length;i++) draft[start+i]=ordered[i];
      changes.push({before:block.join('\n'),after:ordered.join('\n'),source:'Original resume',reason:'Lead with the strongest job evidence within this bullet group'});
    }
    start=end;
  }
  return {resume:draft.join('\n'),changes};
}

export function optimize(resume, job, {evidence='',confirmed=false,target=90,...config}={}) {
  if (![80,85,90,95,'maximum'].includes(target)) throw new RangeError('Choose an optimization target.');
  if (typeof evidence!=='string' || evidence.length>12_000 || (evidence.trim() && confirmed!==true)) {
    throw new RangeError('Confirm that any added evidence is factual and belongs to you.');
  }
  const baseline=analyze(resume,job,config);
  const organized=organize(resume.split(/\r?\n/),job,baseline.rows);
  const structured=analyze(organized.resume,job,config);
  const improves=(a,b)=>a.overall>=b.overall && a.mandatory<=b.mandatory && a.ats>=b.ats;
  let best=improves(structured,baseline)?{...organized,report:structured}:{resume,changes:[],report:baseline};
  const versions=[{label:'Original',score:baseline.overall,mandatory:baseline.mandatory}];
  if (best.changes.length) versions.push({label:'Tailored presentation',score:best.report.overall,mandatory:best.report.mandatory});
  const base=best.resume;
  const candidates=[...new Set(evidence.split(/\r?\n/).map(line=>line.trim().replace(bullet,'')))]
    .filter(line=>line.length>=20 && line.length<=420 && claim.test(line) && !instruction.test(line) && !uncertain.test(line))
    .slice(0,20);
  const added=[];
  let evaluated=0;
  for (const line of candidates) {
    if (target!=='maximum' && best.report.overall>=target && !best.report.mandatory) break;
    if (base.split(/\r?\n/).some(text=>text.trim().replace(bullet,'').toLowerCase()===line.toLowerCase())) continue;
    const tailored=tailorLine(line,job);
    const next=base.trimEnd()+'\n\nAchievements\n'+[...added,tailored].map(text=>'- '+text).join('\n');
    if (next.length>60_000) continue;
    evaluated++;
    const report=analyze(next,job,config);
    const scored=report.rows.some((row,i)=>row.score>best.report.rows[i].score && row.evidence==='- '+tailored);
    if (!scored || !improves(report,best.report)) continue;
    added.push(tailored);
    best={resume:next,report,changes:[...best.changes,{before:'',after:tailored,evidence:line,source:'User-confirmed evidence',reason:'Add a relevant achievement with confirmed wording'}]};
    versions.push({label:'Confirmed evidence '+added.length,score:report.overall,mandatory:report.mandatory});
  }
  const gaps=best.report.rows.filter(row=>row.status!=='Strong match').map(row=>({
    requirement:row.requirement, priority:row.priority, evidence:row.evidence,
    kind:row.evidence?'Evidence needs clarification':'Not evidenced',
    question:row.evidence?'What did you personally do that demonstrates this requirement, and what was the outcome?':'Do you have a specific role, project, or qualification that demonstrates this requirement?'
  }));
  return {...best,baseline,target,versions,evaluated,gaps,delta:best.report.overall-baseline.overall,
    targetMet:target==='maximum'?null:best.report.overall>=target,
    stopReason:target!=='maximum' && best.report.overall>=target && !best.report.mandatory
      ? 'Requested score reached with all mandatory requirements strongly matched.'
      : 'Finished evaluating the available presentation changes and confirmed evidence.'};
}
