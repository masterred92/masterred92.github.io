'use strict';
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const inventory = new Map(), prices = new Map();
let recipes, items, selected, shopping;
function money(n) {
  return [Math.floor(n/10000)+'g', Math.floor(n/100)%100+'s', n%100+'c']
    .filter(x=>x[0]!=='0').join(' ') || '0c';
}
function quote(id) {
  const [,v,m] = items[id];
  if (v && (!m || v<=m)) return [v,'Vendor'];
  return m ? [m,'Snapshot'] : [null,'Unknown'];
}
function estimate(r, start, end) {
  const [,,yellow,grey,rank] = r;
  if (start<rank || end>grey) return null;
  let count=0;
  for (let i=start;i<end;i++) count+=i<yellow ? 1 : (grey-yellow)/(grey-i);
  return Math.ceil(count);
}
function choose() {
  selected=recipes[$('prof').value].find(r=>String(r[1])===$('recipe').value);
  render();
}
function list(preferred) {
  const q=$('search').value.trim().toLowerCase();
  const rows=recipes[$('prof').value].filter(r=>!q || [r[0],...r[5].map(([id])=>items[id][0])].some(n=>n.toLowerCase().includes(q)));
  $('recipe').replaceChildren(...rows.map(r=>new Option(r[0]+' · grey '+r[3],r[1])));
  if(rows.some(r=>r[1]===preferred)) $('recipe').value=preferred;
  choose();
}
function alternatives(start,end) {
  const panel=$('alternatives');
  const ranked=[];
  for(const r of recipes[$('prof').value]) {
    if(r===selected) continue;
    const qty=estimate(r,start,end);
    if(!qty) continue;
    let cost=0;
    for(const [id,n] of r[5]) cost+=(quote(id)[0]??Infinity)*n*qty;
    ranked.push({r,qty,cost});
  }
  if(!ranked.length) return;
  const h=document.createElement('h3');
  h.textContent='Other recipes to check';
  const info=document.createElement('small');
  info.textContent='Estimated buy-all costs at default prices. Verify training first.';
  panel.append(h,info);
  for(const {r,qty,cost} of ranked.sort((a,b)=>a.cost-b.cost||a.qty-b.qty).slice(0,3)) {
    const b=document.createElement('button'), price=document.createElement('span');
    b.textContent=r[0]+' × '+qty;
    price.textContent=Number.isFinite(cost)?money(cost):'Unpriced';
    b.append(price);
    b.onclick=()=>{ $('search').value='';list(r[1]);$('title').scrollIntoView({block:'center'}); };
    panel.append(b);
  }
}
function render() {
  const skill=$('mode').value==='skill';
  const start=+$('start').value, end=+$('end').value;
  $('levels').hidden=!skill;
  $('batch').hidden=skill;
  $('validPlan').hidden=true;
  $('copied').textContent=$('thresholds').textContent=$('error').textContent='';
  $('manual').hidden=true;
  $('alternatives').replaceChildren();
  const fail=msg=>{ $('title').textContent='Check your plan';$('error').textContent=msg; };
  if(!selected) return fail('No matches. Try another item or profession.');
  const [name,,yellow,grey,rank,mats]=selected;
  $('thresholds').textContent='Yellow '+yellow+' · Grey '+grey+' · '+(rank?'Pattern requires '+rank:'Check training in game');
  let qty=+$('qty').value;
  if(skill){
    if(!$('start').validity.valid||!$('end').validity.valid||end<=start) return fail('Choose increasing whole skill levels from 1 to 300.');
    alternatives(start,end);
    qty=estimate(selected,start,end);
    if(!qty) return fail(start<rank?'This pattern requires skill '+rank+'.':'This recipe stops granting points at '+grey+'. Try another recipe or a lower target.');
  } else if(!$('qty').validity.valid) return fail('Enter 1 to 999 whole crafts.');
  $('validPlan').hidden=false;
  $('title').textContent=name+' · '+(skill?'~':'')+qty+(qty===1?' craft':' crafts');
  $('rows').replaceChildren();
  function sum(){
    let total=0, missing=0, invalid=false;
    shopping=[];
    for(const [id,n] of mats){
      const a=$('have'+id), p=$('price'+id);
      const need=Math.max(0,n*qty-Number(a.value));
      $('buy'+id).textContent=need;
      if(!a.validity.valid||!p.validity.valid) invalid=true;
      if(need){
        shopping.push(need+' × '+items[id][0]);
        if(!p.value) missing++; else total+=need*Number(p.value);
      }
    }
    $('copy').disabled=invalid;
    $('total').textContent=invalid?'Use non-negative whole numbers.':!shopping.length?'All materials covered':missing===shopping.length?'Cost unknown':('Estimated cost · '+money(total)+(missing?' + '+missing+' unpriced':''));
    $('copied').textContent='';$('manual').hidden=true;
  }
  for(const [id,n] of mats) {
    const line=document.createElement('div'), label=document.createElement('div'), hint=document.createElement('small');
    const [price,source]=quote(id);
    label.textContent=items[id][0];label.append(hint);
    line.className='line';line.append(label);
    const describe=()=>hint.textContent=n*qty+' total · '+(prices.has(id)?(prices.get(id)?'Custom':'Unknown'):source);
    describe();
    for(const [key,map,value,text] of [['have',inventory,0,'Owned'],['price',prices,price,'Copper per unit']]){
      const input=document.createElement('input');
      input.type='number';input.min=0;input.max=key==='have'?99999999:999999999;
      input.id=key+id;input.value=map.get(id)??value??'';input.placeholder='?';
      input.setAttribute('aria-label',text+' '+items[id][0]);
      input.oninput=()=>{map.set(id,input.value);describe();sum();};
      line.append(input);
    }
    const need=document.createElement('b');need.id='buy'+id;line.append(need);$('rows').append(line);
  }
  sum();
}
async function copy(text){
  try{await navigator.clipboard.writeText(text);$('copied').textContent='Copied.';}
  catch{const t=$('manual');t.value=text;t.hidden=false;t.select();}
}
$('copy').onclick=()=>copy([$('title').textContent,...shopping,$('total').textContent].join('\n'));
$('share').onclick=()=>{
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set('spell',selected[1]);
  for(const key of $('mode').value==='skill'?['start','end']:['qty']) url.searchParams.set(key,$(key).value);
  copy(url.href);
};
$('reset').onclick=()=>location.assign(location.pathname);
$('search').oninput=()=>list();
$('prof').onchange=()=>{$('search').value='';list();};
$('recipe').onchange=choose;
for(const id of ['mode','qty','start','end']) $(id).oninput=render;
Promise.all(['recipes','materials'].map(name=>fetch(name+'.json').then(r=>r.json()))).then(data=>{
  [recipes,items]=data;
  const spell=Number(params.get('spell')||3764);
  const profs=Object.keys(recipes).sort();
  $('prof').replaceChildren(...profs.map(p=>new Option(p,p)));
  $('prof').value=profs.find(p=>recipes[p].some(r=>r[1]===spell))||'Leatherworking';
  for(const key of ['qty','start','end']) if(params.has(key)) $(key).value=params.get(key);
  if(params.has('start')) $('mode').value='skill';
  list(spell);$('layout').hidden=false;$('loading').hidden=true;
}).catch(()=>{$('loading').textContent='Recipes could not load. Refresh to try again.';});
