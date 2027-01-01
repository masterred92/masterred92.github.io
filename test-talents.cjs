const assert = require('node:assert/strict');
const fs = require('node:fs');
const data = require('./talents/data.json');
const rules = require('./talents/talents.js');

assert.equal(data.build, '1.60.1.71619');
assert.equal(data.interface, 16001);
assert.equal(data.maxPoints, 51);
assert.equal(data.firstLevel, 10);
assert.equal(data.classes.length, 9);
assert.deepEqual(data.classes.map(c => c.name), [
  'Warrior', 'Paladin', 'Hunter', 'Rogue', 'Priest', 'Shaman', 'Mage', 'Warlock', 'Druid'
]);

const trees = data.classes.flatMap(c => c.trees);
assert.equal(trees.length, 27);
const talents = data.classes.flatMap(c => rules.classTalents(c));
assert.equal(talents.length, 467);
assert.equal(new Set(talents.map(t => t.id)).size, 467);

const perClass = Object.fromEntries(data.classes.map(c => [c.name, rules.classTalents(c).length]));
assert.deepEqual(perClass, {
  Warrior: 53, Paladin: 51, Hunter: 50, Rogue: 54, Priest: 52,
  Shaman: 50, Mage: 53, Warlock: 52, Druid: 52
});

let rankCount = 0;
const byId = new Map(talents.map(t => [t.id, t]));
for (const cls of data.classes) {
  assert.equal(cls.trees.length, 3);
  for (const tree of cls.trees) {
    assert(tree.background && fs.existsSync('talents/backgrounds/' + tree.background), tree.name + ' missing background');
    const cells = new Set();
    for (const talent of tree.talents) {
      assert(talent.name);
      assert(talent.icon && fs.existsSync('talents/icons/' + talent.icon), talent.name + ' missing icon');
      assert(talent.row >= 0 && talent.row <= 6);
      assert(talent.col >= 0 && talent.col <= 3);
      const cell = talent.row + ':' + talent.col;
      assert(!cells.has(cell), cls.name + ' ' + tree.name + ' overlapping cell ' + cell);
      cells.add(cell);
      assert.equal(talent.ranks.length, talent.maxRanks);
      for (const text of talent.ranks) {
        assert(text && text.trim());
        rankCount += 1;
      }
      if (talent.requires) {
        const req = byId.get(talent.requires);
        assert(req, talent.name + ' prerequisite missing');
        assert(tree.talents.some(other => other.id === talent.requires), talent.name + ' prerequisite not in tree');
      }
    }
  }
}
assert.equal(rankCount, 1292);

const maelstrom = talents.find(t => t.name === 'Maelstrom Weapon');
assert(maelstrom.ranks.every(text => /weapon speed/i.test(text)));
assert.match(maelstrom.note, /weapon speed/i);
const deathMark = talents.find(t => t.name === 'Death Mark');
assert.match(deathMark.note, /differ by 1/);
const mortal = talents.find(t => t.name === 'Mortal Strike');
const counter = talents.find(t => t.name === 'Counterattack');
assert.equal(mortal.unconfirmed, true);
assert.equal(counter.unconfirmed, true);
assert.match(mortal.ranks[0], /plus 85/);
assert.match(counter.ranks[0], /plus 26/);

function named(cls, name) {
  return rules.classTalents(cls).find(t => t.name === name);
}

function fill(data, plan, talent, ranks) {
  for (let i = 0; i < ranks; i++) plan = rules.addRank(data, plan, talent.id);
  return plan;
}

const warrior = data.classes.find(c => c.id === 'warrior');
let plan = rules.emptyPlan(data, 'warrior');
assert.equal(rules.pointsLeft(data, plan), 51);
assert.equal(rules.requiredLevel(data, plan), 10);
assert.equal(rules.canAddRank(data, plan, named(warrior, 'Mortal Strike').id), false);
assert.equal(rules.canAddRank(data, plan, named(warrior, 'Improved Charge').id), false);

const deflection = named(warrior, 'Deflection');
plan = fill(data, plan, deflection, 4);
assert.equal(rules.treeSpent(warrior, plan, 'Arms'), 4);
assert.equal(rules.canAddRank(data, plan, named(warrior, 'Improved Charge').id), false);
plan = rules.addRank(data, plan, deflection.id);
assert.equal(rules.treeSpent(warrior, plan, 'Arms'), 5);
assert.equal(rules.canAddRank(data, plan, named(warrior, 'Improved Charge').id), true);
plan = rules.addRank(data, plan, named(warrior, 'Improved Charge').id);
assert.equal(rules.treeSpent(warrior, plan, 'Arms'), 6);
assert.equal(rules.canRemoveRank(data, plan, deflection.id), true);
plan = rules.removeRank(data, plan, deflection.id);
assert.equal(rules.treeSpent(warrior, plan, 'Arms'), 5);
assert.equal(rules.canRemoveRank(data, plan, deflection.id), false);
assert.equal(rules.removeRank(data, plan, deflection.id).ranks[deflection.id], 4);

plan = rules.emptyPlan(data, 'warrior');
const rend = named(warrior, 'Improved Rend');
const deep = named(warrior, 'Deep Wounds');
assert.equal(deep.requires, rend.id);
plan = fill(data, plan, rend, 3);
plan = fill(data, plan, named(warrior, 'Improved Heroic Strike'), 3);
plan = fill(data, plan, deflection, 4);
assert.equal(rules.treeSpent(warrior, plan, 'Arms'), 10);
assert.equal(rules.canAddRank(data, plan, deep.id), true);
plan = rules.addRank(data, plan, deep.id);
assert.equal(rules.canRemoveRank(data, plan, rend.id), false);
assert.equal(rules.removeRank(data, plan, rend.id).ranks[rend.id], 3);

plan = rules.emptyPlan(data, 'warrior');
while (rules.spentPoints(plan) < 51) {
  const next = rules.classTalents(warrior).find(t => rules.canAddRank(data, plan, t.id));
  assert(next, 'could not fill 51 points');
  plan = rules.addRank(data, plan, next.id);
}
assert.equal(rules.spentPoints(plan), 51);
assert.equal(rules.pointsLeft(data, plan), 0);
assert.equal(rules.requiredLevel(data, plan), 60);
assert.equal(rules.classTalents(warrior).some(t => rules.canAddRank(data, plan, t.id)), false);

plan = rules.resetTree(data, plan, 'Arms');
assert.equal(rules.treeSpent(warrior, plan, 'Arms'), 0);
plan = rules.resetAll(data, plan);
assert.equal(rules.spentPoints(plan), 0);

plan = rules.emptyPlan(data, 'mage');
const mage = data.classes.find(c => c.id === 'mage');
const iceLance = named(mage, 'Ice Lance');
const fingers = named(mage, 'Fingers of Frost');
assert.equal(fingers.requires, iceLance.id);
assert.equal(rules.canAddRank(data, plan, fingers.id), false);
plan = fill(data, plan, named(mage, 'Improved Frostbolt'), 5);
plan = fill(data, plan, named(mage, 'Ice Shards'), 5);
assert.equal(rules.treeSpent(mage, plan, 'Frost'), 10);
assert.equal(rules.canAddRank(data, plan, iceLance.id), true);
plan = rules.addRank(data, plan, iceLance.id);
assert.equal(rules.treeSpent(mage, plan, 'Frost'), 11);
assert.equal(rules.canAddRank(data, plan, fingers.id), false);
plan = fill(data, plan, named(mage, 'Frostbite'), 3);
plan = fill(data, plan, named(mage, 'Improved Frost Nova'), 2);
plan = fill(data, plan, named(mage, 'Permafrost'), 3);
plan = fill(data, plan, named(mage, 'Frost Channeling'), 3);
assert.equal(rules.treeSpent(mage, plan, 'Frost'), 22);
assert.equal(rules.canAddRank(data, plan, fingers.id), true);
plan = rules.addRank(data, plan, fingers.id);
assert.equal(rules.canRemoveRank(data, plan, iceLance.id), false);

const encoded = rules.encodeShare(data, plan);
const decoded = rules.decodeShare(data, encoded);
assert.equal(decoded.classId, 'mage');
assert.equal(decoded.ranks[iceLance.id], iceLance.maxRanks);
assert.equal(decoded.ranks[fingers.id], 1);
assert.equal(rules.encodeShare(data, decoded), encoded);
assert.equal(rules.encodeShare(data, rules.decodeShare(data, '?' + encoded)), encoded);

const hunter = data.classes.find(c => c.id === 'hunter');
const intimidation = named(hunter, 'Intimidation');
const bestialWrath = named(hunter, 'Bestial Wrath');
assert.equal(intimidation.requires, named(hunter, 'Bestial Swiftness').id);
assert.equal(bestialWrath.requires, intimidation.id);

const workflow = fs.readFileSync('.github/workflows/pages.yml', 'utf8');
const sitemap = fs.readFileSync('sitemap.xml', 'utf8');
const locs = [...sitemap.matchAll(/<loc>https:\/\/masterred92\.github\.io([^<]*)<\/loc>/g)].map(m => m[1] || '/');
assert(locs.includes('/talents/'));
for (const loc of locs) {
  if (loc === '/') assert(workflow.includes('index.html'));
  else if (loc.endsWith('/')) {
    const dir = loc.slice(1, -1);
    assert(workflow.includes(dir + '/index.html'), loc + ' missing from workflow');
  } else {
    assert(workflow.includes(loc.slice(1)), loc + ' missing from workflow');
  }
}
assert(workflow.includes('talents/data.json'));
assert(workflow.includes('talents/talents.js'));
assert(workflow.includes('talents/icons/'));
assert(workflow.includes('talents/backgrounds/'));
assert(fs.statSync('talents/data.json').size < 220000);
assert.equal(fs.readdirSync('talents/icons').filter(name => name.endsWith('.webp')).length, 366);
assert.equal(fs.readdirSync('talents/backgrounds').filter(name => name.endsWith('.webp')).length, 27);

console.log('talent data and rules verified');
console.log('data.json bytes', fs.statSync('talents/data.json').size);
