const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {decide, residual, oversight, economics} = require('./policy.js');
const cases=fs.readFileSync(path.join(__dirname,'cases.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x));
for (const {expected,reason,...x} of cases) assert.deepEqual(decide(x),[expected,reason]);
assert.deepEqual(residual(4,5,false,1),{inherent:20,residual:20});
assert.deepEqual(residual(4,5,true,2),{inherent:20,residual:10});
for(const [votes,groups,hold,result] of [
  [['Support','Support','Abstain'],['A','A','B'],false,'REVIEW'],
  [['Support','Support','Abstain'],['A','B','B'],false,'REFER FOR SIGN-OFF'],
  [['Support','Support','Object'],['A','B','C'],false,'ESCALATE'],
  [['Support','Support','Support'],['A','B','C'],true,'HOLD']
]) assert.equal(oversight(votes,groups,hold),result);
assert.deepEqual(economics(1000,5,60,50,12000,500),{hours:500,capacity:30000,cost:18000,net:12000,roi:2/3*100});
assert.equal(economics(0,0,0,0,0,0).roi,null);
console.log('Passed 16 authority cases and 8 risk, review and cost checks.');
