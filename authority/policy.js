/* A synthetic decision exercise. No requests are sent. */
(function(root) {
  'use strict';
  function decide(x) {
    if (!x.agent_active) return ['DENY','AGENT'];
    if (!x.tool_allowed) return ['DENY','TOOL'];
    if (x.amount_usd > x.limit_usd) return ['DENY','LIMIT'];
    if (x.approval === 'revoked') return ['DENY','REVOKED'];
    if (x.used) return ['DENY','REUSE'];
    if (!x.separate_reviewer) return ['DENY','CONFLICT'];
    if (x.approval !== 'current') return ['REVIEW', x.approval === 'expired' ? 'EXPIRED' : 'MISSING'];
    if (x.amount_usd !== x.approved_usd || x.payee !== x.approved_payee) return ['REVIEW','SCOPE'];
    if (!x.evidence_ready) return ['REVIEW','EVIDENCE'];
    return ['ALLOW','MATCH'];
  }
  function simulateFreshApproval(x) {
    return {...x, approval:'current', approved_usd:x.amount_usd, approved_payee:x.payee,
      separate_reviewer:true};
  }
  function residual(likelihood, severity, tested, revised) {
    return {inherent:likelihood*severity, residual:(tested ? revised : likelihood)*severity};
  }
  function oversight(votes, groups, hold) {
    if(hold) return 'HOLD';
    if(votes.some(v=>v==='Object')) return 'ESCALATE';
    return new Set(groups.filter((g,i)=>votes[i]==='Support')).size>=2 ? 'REFER FOR SIGN-OFF' : 'REVIEW';
  }
  function economics(monthly, saved, rate, uptake, upfront, run) {
    const hours = 12*monthly*saved/60*uptake/100;
    const capacity = hours*rate, cost = upfront+12*run;
    return {hours, capacity, cost, net:capacity-cost, roi:cost ? (capacity-cost)/cost*100 : null};
  }
  const methods={decide, simulateFreshApproval, residual, oversight, economics};
  if(typeof module!=='undefined') module.exports=methods;
  else root.lab=methods;
})(this);
