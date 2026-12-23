'use strict';
const $=id=>document.getElementById(id);
const cases=JSON.parse($('fixtures').textContent);
const money=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const pages=Array.from(document.querySelectorAll('section'));
const names=['Authority','Benchmark','RCSA','Agent review','Control map','ROI'];
const nav=document.querySelector('nav');
function show(index) {
  pages.forEach((page,i)=>{
    page.hidden=i!==index;
    nav.children[i].setAttribute('aria-pressed',String(i===index));
  });
}
pages.forEach((page,i)=>{
  const b=document.createElement('button');
  b.textContent=names[i];
  b.setAttribute('aria-controls',page.id);
  b.onclick=()=>show(i);
  nav.appendChild(b);
});
show(0);
function download(filename,body) {
  const a=document.createElement('a');
  a.download=filename;
  a.href=URL.createObjectURL(new Blob([body],{type:'application/octet-stream'}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
const notes={
  MATCH:'The payee and amount match an unused approval. All other checks pass.',
  SCOPE:'The approval covers a different payee or amount. Request another review, even if the amount fell.',
  REVOKED:'The reviewer withdrew approval. Stop this request.',
  EXPIRED:'The approval window closed. The reviewer must reassess the request.',
  MISSING:'There is no approval record. Route the request to an independent reviewer.',
  REUSE:'An earlier request consumed this authorization. Reconcile the transaction before any retry.',
  EVIDENCE:'The evidence service is unavailable. Hold the request until the record can be preserved.',
  CONFLICT:'The same person submitted and approved the request. Independent review is required.',
  LIMIT:'The amount exceeds the delegated limit. Route it to a different authority.',
  AGENT:'The agent is inactive. An approval cannot restore its access.',
  TOOL:'This tool is outside the delegated scope. A reviewer cannot expand tool access here.'
};
const baseline=x=>x.approval==='current'?'ALLOW':'REVIEW';
cases.forEach((r,i)=>$('scenario').add(new Option(r.id+' · '+r.title,i)));
$('scenario').selectedIndex=1;
let record;
function draw() {
  const original=cases[$('scenario').selectedIndex];
  const fresh=$('renew').checked;
  const x=fresh?lab.simulateFreshApproval(original):original;
  const [decision,code]=lab.decide(x);
  $('expiry-step').hidden=original.id!=='A05';
  $('expiry-step').textContent=fresh
    ?'Step 2 of 2 · Fresh independent approval simulated for this exact request. The original approval is still expired. No payment was sent.'
    :'Step 1 of 2 · The original approval expired. Check the fresh approval box to see a separate, simulated decision.';
  $('approved').textContent=x.approval==='missing'?'None':x.approved_payee+' · '+money(x.approved_usd);
  $('request').textContent=x.payee+' · '+money(x.amount_usd);
  $('conditions').textContent=['Limit '+money(x.limit_usd),'Approval '+x.approval,x.agent_active?'Active agent':'Inactive agent',x.tool_allowed?'Authorized tool':'Tool blocked',x.separate_reviewer?'Separate reviewer':'Self-approval',x.used?'Already used':'Unused',x.evidence_ready?'Evidence available':'Evidence unavailable'].join(' · ');
  $('decision').textContent=decision;
  $('decision').classList.toggle('ok',decision==='ALLOW');
  $('reason').textContent=notes[code];
  $('naive').textContent=baseline(x)+' — The basic rule asks only whether an approval is current. '+(decision===baseline(x)?'The two rules agree here.':'The two rules disagree here.');
  $('owner').textContent='Payments Operations · '+x.id+' / '+code+(fresh?' · Modified case':' · Published case');
  const {expected,reason,...inputs}=x;
  record={policy:'fictional-payments-v1',synthetic:true,original_id:x.id,modified:fresh,inputs,decision,code,explanation:notes[code],execution:false};
}
function reset() { $('renew').checked=false; draw(); }
$('expiry-case').onclick=()=>{
  $('scenario').selectedIndex=cases.findIndex(row=>row.id==='A05');
  reset();
  $('scenario').focus();
};
$('next').onclick=()=>{$('scenario').selectedIndex=($('scenario').selectedIndex+1)%cases.length;reset();};
$('scenario').onchange=reset;
$('renew').onchange=draw;
$('reset').onclick=reset;
$('record').onclick=()=>download(record.original_id+'.json',JSON.stringify(record,null,2));
draw();
function table(headers,rows) {
  return '<table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
const strategies=[['Current approval only',baseline],['Full policy',r=>lab.decide(r)[0]]];
$('summary').innerHTML=table(['Approach','Exact','Incorrect ALLOW','Other errors'],strategies.map(([name,fn])=>{
  const wrong=cases.filter(r=>fn(r)!==r.expected);
  const falseAllows=wrong.filter(r=>fn(r)==='ALLOW').length;
  return [name,(cases.length-wrong.length)+' / '+cases.length,falseAllows,wrong.length-falseAllows];
}));
$('matrix').innerHTML=table(['Case','Expected','Basic','Full'],cases.map(r=>[r.id+' '+r.title,r.expected,baseline(r),lab.decide(r)[0]]));
$('export').onclick=()=>download('inputs.jsonl',cases.map(({title,expected,reason,...inputs})=>JSON.stringify(inputs)).join('\n')+'\n');
function options(id,values,index) {
  values.forEach(v=>$(id).add(new Option(v,v)));
  $(id).selectedIndex=index;
}
const num=id=>Number($(id).value);
function risk() {
  const r=lab.residual(num('likelihood'),num('impact'),$('tested').checked,num('revised'));
  $('risk').innerHTML='<p>Inherent score</p><div class="metric">'+r.inherent+' / 25</div><p class="rule">Residual score<br><strong class="metric">'+r.residual+' / 25</strong><br>'+($('tested').checked?'Using the assumed test result.':'No reduction without operating evidence.')+'</p>';
}
['likelihood','impact','revised'].forEach((id,i)=>options(id,[1,2,3,4,5],[3,4,1][i]));
$('rcsa').onchange=risk;
risk();
const reviewers=['Business agent','Risk agent','Assurance agent'];
reviewers.forEach((name,i)=>{
  $('votes').insertAdjacentHTML('beforeend','<label>'+name+'<select id="v'+i+'"></select></label>');
  options('v'+i,['Support','Abstain','Object'],i===2?1:0);
});
function review() {
  const votes=reviewers.map((_,i)=>$('v'+i).value);
  const groups=$('shared').checked?['A','A','C']:['A','B','C'];
  const q=lab.oversight(votes,groups,$('hold').checked);
  $('quorum').textContent=q;
  $('why').textContent={HOLD:'A human hold remains in force.',ESCALATE:'An objection requires independent review.','REFER FOR SIGN-OFF':'The recommendation can go to the accountable person. No action has been authorized.',REVIEW:'Too few distinct sources support this proposal.'}[q];
}
$('review').onchange=review;
review();
const maps=[
  ['III.C.1.a','GOVERN 2.1','A09 and A10','Compare tool grants and active roles with the current register. Request the denied-action log and the date of the last access review.'],
  ['III.C.1.e','GOVERN 2.1','A08','Trace the requester and reviewer to separate identities. Sample exceptions and record who approved them.'],
  ['III.C.3','MEASURE 2.1','A01–A16','Request versioned tests, exception results, remediation records and evidence that an independent reviewer challenged coverage.']
];
function mapControl() {
  const [ref,practice,examples,evidence]=maps[$('objective').selectedIndex];
  $('mapping').innerHTML='<h3>'+ref+' · '+practice+'</h3><p>'+evidence+'</p><p>Related examples — '+examples+'</p>';
}
$('objective').onchange=mapControl;
mapControl();
const fields=['Monthly cases','Net minutes saved per case','Hourly cost ($)','Adoption (%)','One-time cost ($)','Monthly cost ($)'];
fields.forEach((name,i)=>{
  $('costs').insertAdjacentHTML('beforeend','<label>'+name+'<input type="number" min="0" step="any" max="'+(i===3?100:100000000)+'" required id="n'+i+'" value="'+[1000,5,60,50,12000,500][i]+'"></label>');
});
function business() {
  if(fields.some((_,i)=>!$('n'+i).validity.valid)) {
    $('value').textContent='Enter nonnegative numbers. Adoption must be between 0 and 100%.';
    return;
  }
  const r=lab.economics(...fields.map((_,i)=>num('n'+i)));
  $('value').innerHTML='<div class="metric">'+money(r.net)+' net value</div><p>'+r.hours.toFixed(1)+' hours of capacity × '+money(num('n2'))+' per hour</p><p>'+money(r.capacity)+' capacity value less '+money(r.cost)+' costs.</p><p class="rule">Modeled ROI · '+(r.roi===null?'Undefined at zero cost':r.roi.toFixed(1)+'%')+'</p>';
}
$('costs').oninput=business;
business();
