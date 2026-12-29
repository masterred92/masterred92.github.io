const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const data=require('./professions/recipes.json');
const items=require('./professions/materials.json');
const book=require('./professions/prices/us-horde.json');
const source=fs.readFileSync('professions/planner.js','utf8');
const logic=source.slice(source.indexOf('const DAY'),source.indexOf('function choose'));
const context={items,book,market:'us-horde',Date};
const {money,quote,estimate,marketUsable,marketPrice}=vm.runInNewContext(logic+';({money,quote,estimate,marketUsable,marketPrice})',context);
const spells=new Set();
for(const r of Object.values(data).flat()){
  const [name,id,y,g,,mats]=r;
  assert(name && id>0 && !spells.has(id) && g>=y && y>0 && mats.length);
  spells.add(id);
  assert.equal(estimate(r,g-1,g+1),null);
  assert.equal(new Set(mats.map(m=>m[0])).size,mats.length);
  for(const [mat,n] of mats) {
    assert(items[mat][0] && n>0);
    assert.equal(items[mat].length,2);
    const vendor=items[mat][1];
    const market=marketPrice(mat);
    const expected=vendor && (!market || vendor<=market) ? vendor : market;
    assert.equal(quote(mat)[0], expected || null);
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
assert.equal(book.market,'us-horde');
assert.equal(book.ruleset,'normal');
assert(book.count>=450);
assert(marketUsable(book.observedAt*1000+2*86400000));
assert(!marketUsable(book.observedAt*1000+31*86400000));
for(const row of Object.values(items)) assert.equal(row.length,2);
const oldMarket=JSON.stringify(items).includes('27 Nov');
assert.equal(oldMarket,false);
// A slow response for one market must not replace a later selection.
const loader=source.slice(source.indexOf('async function loadMarket'),source.indexOf("$('copy').onclick"));
const waiting={}, state={
  MARKETS:{'us-horde':1,'us-alliance':1,'eu-horde':1}, books:{}, book:null, market:'us-horde', marketLoad:0, recipes:null,
  $:()=>({}), updateMarketNote(){}, fetch:url=>new Promise(done=>{waiting[url]=()=>done({ok:true,json:async()=>({url})});})
};
vm.runInNewContext(loader+';this.loadMarket=loadMarket;',state);
(async()=>{
  const slow=state.loadMarket('eu-horde'), fast=state.loadMarket('us-alliance');
  waiting['prices/us-alliance.json'](); await fast;
  waiting['prices/eu-horde.json'](); await slow;
  assert.equal(state.market,'us-alliance');
  assert.equal(state.book.url,'prices/us-alliance.json');
  assert.equal(state.books['eu-horde'].url,'prices/eu-horde.json');
  console.log(spells.size,'recipes verified');
})().catch(err=>{console.error(err);process.exit(1);});
