export const weights = { mandatory:25, experience:20, technical:15, semantic:15, leadership:10, preferred:5, education:5, impact:5 };
export const profiles = {
  general: weights,
  entry: {...weights, experience:10, education:15},
  individual: {...weights, technical:25, leadership:0},
  specialist: {...weights, technical:25, experience:25, leadership:0, semantic:10},
  engineeringManager: {...weights, leadership:20, technical:10, experience:15},
  productManager: {...weights, semantic:25, technical:5},
  programManager: {...weights, leadership:15, semantic:20, technical:5},
  executive: {...weights, leadership:25, impact:10, technical:5, experience:15, mandatory:20},
  management: {...weights, leadership:20, impact:10, technical:5, semantic:10}
};
const aliases = {
  'solid state drives': 'ssd', 'solid state drive': 'ssd', 'artificial intelligence': 'ai',
  'technical program management':'tpm', 'technical program manager':'tpm',
  'high performance computing':'hpc', 'profit and loss':'pnl', 'p&l':'pnl',
  'continuous integration':'ci', 'amazon web services':'aws', 'project management professional':'pmp',
  'k8s':'kubernetes', 'node.js':'nodejs', 'postgres':'postgresql', 'amazon web service':'aws'
};
const stop = new Set('a an and are as at be by can for from has have in is it of on or our that the their this to use using with you your must required preferred experience years year minimum plus strong knowledge ability skills will should including qualification qualifications equivalent demonstrate demonstrated proven at least degree relevant'.split(' '));
const identity = /^(?:name|email|address|phone|contact|date of birth|age|gender|sex|religion|race|ethnicity|disability|marital status|nationality|pronouns)\s*:/i;
const irrelevant = /\b(?:equal opportunity|all qualified applicants|without regard to|race|religion|disability|marital status|gender identity|sexual orientation|date of birth)\b/i;
const sections = /^(?:(?:professional |work |employment )?(?:summary|experience|history)|(?:technical )?skills|competencies|education|certifications?|projects|achievements|awards|leadership)\s*:?\s*$/i;
const hints = {
  experience: /\b\d{1,2}\s*\+?\s*(?:years?|yrs?)\b/i,
  education: /\b(?:bachelor|master|phd|degree|certification|pmp|certified|mba)\b/i,
  leadership: /\b(?:leadership|manage(?:r|rs|d|ment)?|directors?|executive|mentor|senior|stakeholders?)\b/i,
  impact: /\b(?:quantif\w*|measurable|revenue|profit|cost savings|p&l|profit and loss|kpis?)\b/i
};
const hasAction = /\b(?:led|built|managed|delivered|developed|created|improved|launched|owned|designed|implemented|reduced|increased|drove|achieved|deployed|scaled|integrated|analysed|analyzed|supported|mentored|directed)\b/i;
const hasNumber = /\d+(?:[.,]\d+)?\s*%|\p{Sc}\s*\d|\b\d+\s*(?:million|billion|engineers|employees|people|users|customers|projects|locations|teams)\b/iu;
function normalized(line) {
  let value = line.toLowerCase().normalize('NFKC').replace(/[–—-]/g,' ');
  for (const [phrase, canonical] of Object.entries(aliases)) {
    value = value.replace(new RegExp('(?<![\\p{L}\\p{N}])'+phrase.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}])','gu'), canonical);
  }
  return value;
}
function tokens(line) {
  return [...new Set((normalized(line).match(/[\p{L}][\p{L}\p{N}+#]*/gu) ?? []).filter(word => !stop.has(word)))];
}
function resumeLines(text) {
  let section = 'Other';
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    const value = line.trim();
    if (sections.test(value)) section = value.replace(/:$/,'');
    else if (value && !identity.test(value) && !irrelevant.test(value)) lines.push({value,section,terms:new Set(tokens(value))});
  }
  return lines.slice(0, 400);
}
export function requirements(text) {
  let priority = 'standard';
  const result = new Map();
  for (const raw of text.split(/[\r\n]+|(?<=[.!?])\s+(?=[A-Z])/)) {
    const line = raw.trim().replace(/^[\s•*–—-]+/,'');
    if (!line || irrelevant.test(line) || identity.test(line)) continue;
    const heading = line.match(/^(required(?: skills| qualifications)?|mandatory(?: skills| qualifications)?|minimum qualifications|qualifications|requirements|preferred(?: skills| qualifications)?|nice to have|desirable|responsibilities|what you.ll do|about (?:us|the role)|benefits|compensation)\s*(?::\s*(.*))?$/i);
    if (heading) {
      priority = /preferred|nice|desirable/i.test(heading[1]) ? 'preferred' :
        /required|mandatory|minimum|requirements|qualifications/i.test(heading[1]) ? 'mandatory' :
        /benefits|compensation|about/i.test(heading[1]) ? 'ignore' : 'standard';
    }
    const value = heading ? heading[2] : line;
    if (!value || priority === 'ignore') continue;
    const terms = tokens(value);
    if (!terms.length) continue;
    const level = /\b(?:preferred|nice to have|desirable)\b/i.test(value) ? 'preferred' :
      /\b(?:must|required|mandatory|minimum)\b/i.test(value) ? 'mandatory' : priority;
    const dimension = Object.keys(hints).find(key => hints[key].test(value)) ?? (priority === 'standard' && terms.length >= 5 ? 'semantic' : 'technical');
    const key = terms.slice().sort().join(' ');
    if (!result.has(key) || level === 'mandatory') result.set(key, {value,terms,priority:level,dimension});
  }
  return [...result.values()].slice(0, 100);
}

function match(requirement, lines) {
  const requestedYears = Number(requirement.value.match(/(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/i)?.[1]) || 0;
  let best = {score:0, evidence:'', method:'No supporting evidence', missing:requirement.terms};
  for (const line of lines) {
    const hits = requirement.terms.filter(term => line.terms.has(term));
    if (!hits.length) continue;
    const coverage = hits.length / requirement.terms.length;
    const context = hasAction.test(line.value) || ['education','experience','leadership'].includes(requirement.dimension);
    let score = coverage * (context ? 1 : 0.72);
    let method = context ? 'Terms in context, including known equivalents' : 'Terms listed with limited context';
    if (requestedYears) {
      const claimed = Number(line.value.match(/(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/i)?.[1]) || 0;
      score *= claimed ? Math.min(1, claimed / requestedYears) : 0.45;
      method = claimed ? 'Explicit duration and terminology' : 'Terminology found, duration unverified';
    }
    if (requirement.dimension === 'impact' && !hasNumber.test(line.value)) score *= 0.65;
    if (score > best.score) best = {score,evidence:line.value.slice(0,420),section:line.section,method,missing:requirement.terms.filter(term => !line.terms.has(term))};
  }
  return {...best,requirement:requirement.value,priority:requirement.priority,dimension:requirement.dimension,
    status:best.score >= 0.8 ? 'Strong match' : best.score >= 0.3 ? 'Partial evidence' : 'Not evidenced'};
}

export function analyze(resume, job, config = {}) {
  const lines = resumeLines(resume);
  const rows = requirements(job).map(req => match(req,lines));
  if (!rows.length) throw new RangeError('Add the job responsibilities or qualifications before scoring.');
  const chosen = config.weights ?? profiles[config.profile] ?? weights;
  if (Object.keys(weights).some(k => !Object.hasOwn(chosen,k) || !Number.isFinite(chosen[k]) || chosen[k] < 0 || chosen[k] > 100) || Object.values(chosen).reduce((a,b)=>a+b,0) !== 100) {
    throw new RangeError('Enter weights from 0 to 100 that total 100.');
  }
  const bands = config.thresholds ?? [90,80,70,60,40];
  if (!Array.isArray(bands) || bands.length !== 5 || bands.some((n,i) => !Number.isInteger(n) || n <= 0 || n > 100 || (i && n >= bands[i-1]))) throw new RangeError('Thresholds must be five descending integers between 1 and 100.');
  const dimensions = Object.keys(weights).map(key => {
    const relevant = rows.filter(row => row.priority === key || row.dimension === key);
    return {key, rawWeight:chosen[key], count:relevant.length, value:relevant.length ? relevant.reduce((n,r)=>n+r.score,0)/relevant.length : null};
  });
  const total = dimensions.reduce((n,d) => n+(d.count ? d.rawWeight : 0),0);
  if (!total) throw new RangeError('Give at least one applicable dimension a positive weight.');
  for (const d of dimensions) d.weight = d.count ? d.rawWeight/total*100 : 0;
  const overall = Math.round(dimensions.reduce((n,d)=>n+(d.value ?? 0)*d.weight,0));
  const missingMandatory = rows.filter(r=>r.priority==='mandatory' && r.status!=='Strong match');
  const headings = new Set(lines.map(l=>l.section.toLowerCase()).filter(s=>s!=='other'));
  const layoutChecks = [
    {label:'Nonempty text extraction',pass:resume.trim().length>=100},
    {label:'At least two recognizable resume sections',pass:headings.size>=2},
    {label:'No frequent irregular spacing or encoded replacement characters',pass:!/\uFFFD/.test(resume) && (resume.match(/\S {4,}\S/g) ?? []).length<4},
    {label:'Readable line lengths',pass:lines.filter(x=>x.value.length>250).length<=2}
  ];
  const ordered = [...rows].sort((a,b) => Number(b.priority==='mandatory')-Number(a.priority==='mandatory') || a.score-b.score);
  const recommendations = ordered.filter(r=>r.score<0.8).slice(0,8).map(r=>({
    requirement:r.requirement, impact:r.priority==='mandatory'?'High':'Medium', effort:r.evidence?'Low':'Medium',
    action:r.evidence?'Clarify the example and name the relevant scope or outcome if you can substantiate it.':'Add a concrete example only if you have relevant experience. Include your role, scope and outcome.'
  }));
  const strong = rows.find(r=>r.evidence && hasAction.test(r.evidence));
  return {version:1, overall, classification:['Exceptional','Strong','Good','Moderate','Significant gaps','Limited'][bands.findIndex(n=>overall>=n)<0?5:bands.findIndex(n=>overall>=n)],
    ats:Math.round(100*layoutChecks.filter(c=>c.pass).length/layoutChecks.length), layoutChecks, dimensions, rows,
    mandatory:missingMandatory.length, missingKeywords:[...new Set(ordered.filter(r=>r.score<0.8).flatMap(r=>r.missing))].slice(0,30),
    confidence:rows.length>=6 && headings.size>=2?'Moderate':'Low', recommendations,
    rewrite:strong ? {original:strong.evidence, guidance:'Lead with the action already present. Add [scope] and [measurable outcome] only when you can verify those details.'} : null};
}
