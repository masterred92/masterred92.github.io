'use strict';
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const inventory = new Map(), prices = new Map();
const MARKETS = {
  'us-horde': 'US Horde',
  'us-alliance': 'US Alliance',
  'eu-horde': 'EU Horde',
  'eu-alliance': 'EU Alliance'
};
let recipes, items, selected, shopping, market = 'us-horde', book = null, books = {}, marketLoad = 0;
const DAY = 86400000;
function money(n) {
  return [Math.floor(n/10000)+'g', Math.floor(n/100)%100+'s', n%100+'c']
    .filter(x=>x[0]!=='0').join(' ') || '0c';
}
function priceKey(id) { return market + ':' + id; }
function marketAge(now=Date.now()) {
  if (!book || !book.observedAt) return null;
  return now - book.observedAt * 1000;
}
function marketUsable(now=Date.now()) {
  const age = marketAge(now);
  return age !== null && age >= -300000 && age <= 30 * DAY;
}
function marketPrice(id) {
  if (!marketUsable() || !book || !book.prices) return null;
  const n = book.prices[id];
  return n > 0 ? n : null;
}
function quote(id) {
  const v = items[id][1];
  const m = marketPrice(id);
  if (v && (!m || v<=m)) return [v,'Vendor'];
  if (!m) return [null,'Unknown'];
  const flagged = book.check && book.check.indexOf(String(id)) !== -1;
  return [m, flagged ? 'check in game' : 'Market'];
}
function estimate(r, start, end) {
  const [,,yellow,grey,rank] = r;
  if (start<rank || end>grey) return null;
  let count=0;
  for (let i=start;i<end;i++) count+=i<yellow ? 1 : (grey-yellow)/(grey-i);
  return Math.ceil(count);
}
function observedText(ts) {
  return new Date(ts*1000).toISOString().replace('.000Z',' UTC').replace('T',' ');
}
function updateMarketNote() {
  const note = $('marketNote'), warn = $('priceWarn');
  const label = MARKETS[market];
  if (!book) {
    note.textContent = 'Showing ' + label + ' Normal realms. Market prices could not be loaded, so vendor prices or manual entry are used. PvP and RP realms are not covered.';
    warn.textContent = '';
    return;
  }
  const age = marketAge();
  note.textContent = 'Showing ' + label + ' Normal realms. Prices observed ' + observedText(book.observedAt) + '. PvP and RP realms are not covered. Check your realm before buying.';
  if (!marketUsable()) warn.textContent = 'These market prices are more than 30 days old and are not used. Vendor prices and manual entry still work.';
  else if (age > 3 * DAY) warn.textContent = 'These prices are more than 3 days old. Check your realm before buying.';
  else warn.textContent = '';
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
    const link=document.createElement('a');
    link.href='https://umbralmarket.com/forever/item/'+id;
    link.textContent=items[id][0];
    label.append(link, hint);
    line.className='line';line.append(label);
    const describe=()=>hint.textContent=n*qty+' total · '+(prices.has(priceKey(id))?(prices.get(priceKey(id))?'Custom':'Unknown'):source);
    describe();
    for(const [key,map,value,text] of [['have',inventory,0,'Owned'],['price',prices,price,'Copper per unit']]){
      const input=document.createElement('input');
      input.type='number';input.min=0;input.max=key==='have'?99999999:999999999;
      input.id=key+id;input.value=(key==='price'?map.get(priceKey(id)):map.get(id))??value??'';input.placeholder='?';
      input.setAttribute('aria-label',text+' '+items[id][0]);
      input.oninput=()=>{map.set(key==='price'?priceKey(id):id,input.value);describe();sum();};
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
async function loadMarket(next) {
  const key = MARKETS[next] ? next : 'us-horde', turn = ++marketLoad;
  $('market').value = key;
  let data = books[key] || null;
  if (!data) {
    try {
      const res = await fetch('prices/' + key + '.json', {cache:'no-cache'});
      if (!res.ok) throw new Error('missing');
      data = books[key] = await res.json();
    } catch {
      data = null;
    }
  }
  if (turn !== marketLoad) return;
  market = key;
  book = data;
  updateMarketNote();
  if (recipes) render();
}
$('copy').onclick=()=>copy([$('title').textContent,...shopping,$('total').textContent].join('\n'));
$('share').onclick=()=>{
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set('spell',selected[1]);
  url.searchParams.set('market',market);
  for(const key of $('mode').value==='skill'?['start','end']:['qty']) url.searchParams.set(key,$(key).value);
  copy(url.href);
};
$('reset').onclick=()=>location.assign(location.pathname);
$('search').oninput=()=>list();
$('prof').onchange=()=>{$('search').value='';list();};
$('recipe').onchange=choose;
$('market').onchange=()=>loadMarket($('market').value);
for(const id of ['mode','qty','start','end']) $(id).oninput=render;
Promise.all(['recipes','materials'].map(name=>fetch(name+'.json').then(r=>r.json()))).then(async data=>{
  [recipes,items]=data;
  const spell=Number(params.get('spell')||3764);
  const profs=Object.keys(recipes).sort();
  $('prof').replaceChildren(...profs.map(p=>new Option(p,p)));
  $('prof').value=profs.find(p=>recipes[p].some(r=>r[1]===spell))||'Leatherworking';
  for(const key of ['qty','start','end']) if(params.has(key)) $(key).value=params.get(key);
  if(params.has('start')) $('mode').value='skill';
  await loadMarket(params.get('market')||'us-horde');
  list(spell);$('layout').hidden=false;$('loading').hidden=true;
}).catch(()=>{$('loading').textContent='Recipes could not load. Refresh to try again.';});
