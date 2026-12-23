// Exercises the actual click handlers using a minimal DOM stand-in, not a browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = filename => fs.readFileSync(path.join(__dirname, filename), 'utf8');
const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) nodes.set(id, {
    children: [], value: '1', selectedIndex: 0, checked: false, validity: {valid:true},
    classList: {toggle() {}}, appendChild(child) { this.children.push(child); },
    add() {}, setAttribute() {}, focus() {}, click() {}, insertAdjacentHTML() {}
  });
  return nodes.get(id);
}
node('fixtures').textContent = read('index.html').split('id="fixtures">')[1].split('</script>')[0];
const document = {
  getElementById: node, querySelector: node,
  querySelectorAll: () => ['authority', 'benchmark', 'rcsa', 'review', 'controls', 'roi'].map(node),
  createElement: () => node(Symbol())
};
const context = vm.createContext({document, Option: function () {}});
vm.runInContext(read('policy.js'), context);
vm.runInContext(read('app.js'), context);
node('expiry-case').onclick();
assert.equal(node('decision').textContent, 'REVIEW');
assert.match(node('reason').textContent, /window closed/);
assert.match(node('expiry-step').textContent, /Step 1/);
node('renew').checked = true;
node('renew').onchange();
assert.equal(node('decision').textContent, 'ALLOW');
assert.match(node('expiry-step').textContent, /Step 2.*No payment was sent/);
assert.equal(vm.runInContext('record.execution', context), false);
node('reset').onclick();
assert.equal(node('decision').textContent, 'REVIEW');
assert.equal(node('renew').checked, false);
node('scenario').selectedIndex = 8;
node('scenario').onchange();
node('renew').checked = true;
node('renew').onchange();
assert.equal(node('decision').textContent, 'DENY');
assert.equal(node('expiry-step').hidden, true);
console.log('PASS: expiry, fresh approval, synthetic record, reset and blocked-tool click handlers.');
