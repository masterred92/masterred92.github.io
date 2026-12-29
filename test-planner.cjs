const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const data=require('./professions/recipes.json');
const items=require('./professions/materials.json');
const source=fs.readFileSync('professions/planner.js','utf8');
const logic=source.slice(source.indexOf('function money'),source.indexOf('function choose'));
const {money,quote,estimate}=vm.runInNewContext(logic+';({money,quote,estimate})',{items});
const spells=new Set();
for(const r of Object.values(data).flat()){
  const [name,id,y,g,,mats]=r;
  assert(name && id>0 && !spells.has(id) && g>=y && y>0 && mats.length);
  spells.add(id);
  assert.equal(estimate(r,g-1,g+1),null);
  assert.equal(new Set(mats.map(m=>m[0])).size,mats.length);
  for(const [mat,n] of mats) {
    assert(items[mat][0] && n>0);
    const expected=Math.min(...items[mat].slice(1).filter(p=>p>0));
    assert.equal(quote(mat)[0],isFinite(expected)?expected:null);
  }
}
const gloves=data.Leatherworking.find(r=>r[1]===3764);
assert.deepEqual(gloves[5],[[2319,14],[2321,4]]);
assert.equal(estimate(gloves,140,150),11);
assert.equal(estimate(gloves,140,145),5);
assert.equal(estimate(gloves,169,170),25);
assert.equal(estimate(['test',1,100,130,80],70,90),null);
assert.equal(money(1640),'16s 40c');
assert.equal(money(0),'0c');
console.log(spells.size,'recipes verified');
