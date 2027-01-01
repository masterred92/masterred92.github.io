const assert = require('node:assert/strict');
const fs = require('node:fs');
const data = require('./legacy/data.json');
const rules = require('./legacy/legacy.js');

assert.equal(data.build, '1.60.1.71619');
assert.equal(data.challenges.length, 65);
assert.equal(data.challengeCount, 65);
assert.equal(new Set(data.challenges.map(c => c.id)).size, 65);
assert.equal(new Set(data.challenges.map(c => c.title)).size, 65);
const counts = Object.fromEntries(data.categories.map(c => [c.id, 0]));
for (const challenge of data.challenges) {
  assert.equal(challenge.points, 1);
  counts[challenge.category] += 1;
  assert(challenge.title && challenge.requirement);
}
assert.deepEqual(counts, { Classes: 27, Tradeskills: 18, Adventure: 2, Dungeons: 3, Raids: 3, PvP: 12 });
assert(!data.challenges.some(c => /Hardcore/i.test(c.title + c.requirement)));

const perks = rules.perkNodes(data);
assert.equal(perks.length, 21);
assert.equal(data.perkCount, 21);
assert.equal(data.trees.length, 3);
assert.deepEqual(data.trees.map(t => t.name), ['Professions', 'Adventure', 'Resourcefulness']);
for (const tree of data.trees) {
  assert.equal(tree.nodes.filter(n => !n.placeholder).length, 7);
  assert.equal(tree.nodes.filter(n => n.placeholder).length, 2);
  for (const node of tree.nodes.filter(n => n.placeholder)) {
    assert.equal(node.text, 'To be added in a future update.');
  }
  for (const node of tree.nodes.filter(n => !n.placeholder)) {
    assert(node.icon, node.name + ' missing icon');
    const iconPath = node.icon.startsWith('../') ? node.icon.slice(3) : 'legacy/' + node.icon;
    assert(fs.existsSync(iconPath), node.name + ' icon file missing');
  }
}

const talented = perks.find(n => n.name === 'Talented');
assert(talented.choice);
assert.equal(talented.maxRanks, 1);
assert.equal(talented.choices.length, 5);
assert.deepEqual(talented.choices.map(c => c.startLevel), [9, 8, 7, 6, 5]);
assert.equal(perks.filter(n => n.name === 'Talented').length, 1);

const study = perks.find(n => n.name === 'Dedicated Study');
assert.match(study.ranks[0], /2 to 4/);

assert.equal(data.spendCap, 16);
assert.deepEqual(data.rewards.map(r => r.level), [15, 25, 40, 55]);
assert.match(data.notes.legacyRank, /not confirmed/);
assert.match(data.notes.hardcore, /4 February 2027/);

function earn(plan, n) {
  return rules.setChecked(data, plan, data.challenges.slice(0, n).map(c => c.id));
}

let plan = rules.emptyPlan(data);
assert.equal(plan.limitToEarned, false);
assert.equal(rules.spendLimit(data, plan), 16);
assert.equal(rules.canAddRank(data, plan, '110290'), true);
plan.limitToEarned = true;
assert.equal(rules.spendLimit(data, plan), 0);
assert.equal(rules.canAddRank(data, plan, '110290'), false);
plan = rules.emptyPlan(data);
plan = earn(plan, 1);
assert.equal(rules.canAddRank(data, plan, '110290'), true);
plan = rules.addRank(data, plan, '110290');
assert.equal(rules.spentPoints(plan), 1);

plan = earn(rules.emptyPlan(data), 4);
for (let i = 0; i < 4; i++) plan = rules.addRank(data, plan, '110290');
assert.equal(rules.treeSpent(data, plan, '1187'), 4);
assert.equal(rules.canAddRank(data, plan, '110289'), false);
plan = earn(plan, 6);
plan = rules.addRank(data, plan, '110290');
assert.equal(rules.treeSpent(data, plan, '1187'), 5);
assert.equal(rules.canAddRank(data, plan, '110289'), true);

plan = earn(rules.emptyPlan(data), 10);
for (let i = 0; i < 5; i++) plan = rules.addRank(data, plan, '110291');
assert.equal(rules.canAddRank(data, plan, '110292'), true);
plan = rules.addRank(data, plan, '110292');
assert.equal(rules.canRefundRank(data, plan, '110291'), false);
plan = rules.refundRank(data, plan, '110291');
assert.equal(plan.ranks['110291'], 5);
assert.equal(plan.ranks['110292'], 1);
plan = rules.refundRank(data, plan, '110292');
plan = rules.refundRank(data, plan, '110291');
assert.equal(plan.ranks['110291'], 4);
assert.equal(plan.ranks['110292'], 0);

plan = earn(rules.emptyPlan(data), 16);
for (let i = 0; i < 5; i++) plan = rules.addRank(data, plan, '110290');
for (let i = 0; i < 5; i++) plan = rules.addRank(data, plan, '110291');
for (let i = 0; i < 5; i++) plan = rules.addRank(data, plan, '110289');
assert.equal(rules.spentPoints(plan), 15);
plan = rules.addRank(data, plan, '110286');
assert.equal(rules.spentPoints(plan), 16);
assert.equal(rules.canAddRank(data, plan, '110286'), false);

plan = earn(rules.emptyPlan(data), 20);
for (let i = 0; i < 5; i++) plan = rules.addRank(data, plan, '110301');
assert.equal(rules.canAddRank(data, plan, '110298', 3), true);
plan = rules.addRank(data, plan, '110298', 3);
assert.equal(plan.ranks['110298'], 1);
assert.equal(plan.choices['110298'], 3);
assert.equal(rules.spentPoints(plan), 6);
plan = rules.addRank(data, plan, '110298', 5);
assert.equal(plan.choices['110298'], 5);
assert.equal(rules.spentPoints(plan), 6);
assert.equal(rules.canRefundRank(data, plan, '110301'), false);
plan = rules.refundRank(data, plan, '110301');
assert.equal(plan.ranks['110301'], 5);
assert.equal(plan.ranks['110298'], 1);
plan = rules.refundRank(data, plan, '110298');
plan = rules.refundRank(data, plan, '110301');
assert.equal(plan.ranks['110301'], 4);
assert.equal(plan.ranks['110298'], 0);

plan = earn(rules.emptyPlan(data), 14);
for (let i = 0; i < 5; i++) plan = rules.addRank(data, plan, '110290');
for (let i = 0; i < 4; i++) plan = rules.addRank(data, plan, '110291');
assert.equal(rules.treeSpent(data, plan, '1187'), 9);
assert.equal(rules.canAddRank(data, plan, '110284'), false);
plan = rules.addRank(data, plan, '110291');
plan = rules.addRank(data, plan, '110286');
plan = rules.addRank(data, plan, '110286');
assert.equal(rules.treeSpent(data, plan, '1187'), 12);
assert.equal(plan.ranks['110286'], 2);
assert.equal(rules.canAddRank(data, plan, '110284'), true);

plan = earn(rules.emptyPlan(data), 8);
plan = rules.addRank(data, plan, '110290');
plan = rules.toggleChallenge(data, plan, data.challenges[0].id, false);
assert.equal(rules.earnedPoints(plan), 7);
assert.equal(rules.spentPoints(plan), 1);
plan.limitToEarned = true;
plan = rules.toggleChallenge(data, plan, data.challenges[1].id, false);
assert.equal(rules.earnedPoints(plan), 6);
assert(rules.spentPoints(plan) <= rules.earnedPoints(plan));

plan = earn(rules.emptyPlan(data), 6);
plan = rules.addRank(data, plan, '110290');
plan = rules.addRank(data, plan, '110290');
plan = rules.resetTree(data, plan, '1187');
assert.equal(rules.treeSpent(data, plan, '1187'), 0);
assert.equal(rules.earnedPoints(plan), 6);

plan = earn(rules.emptyPlan(data), 7);
plan = rules.addRank(data, plan, '110301');
plan = rules.addRank(data, plan, '110301');
plan = rules.addRank(data, plan, '110301');
plan = rules.addRank(data, plan, '110301');
plan = rules.addRank(data, plan, '110301');
plan = rules.addRank(data, plan, '110298', 2);
const encoded = rules.encodeShare(plan);
const decoded = rules.decodeShare(data, encoded);
assert.deepEqual(decoded.checked.slice().sort(), plan.checked.slice().sort());
assert.equal(decoded.ranks['110301'], 5);
assert.equal(decoded.ranks['110298'], 1);
assert.equal(decoded.choices['110298'], 2);
assert.equal(rules.encodeShare(decoded), encoded);

const roundTrip = rules.decodeShare(data, '?' + encoded);
assert.equal(rules.encodeShare(roundTrip), encoded);

const workflow = fs.readFileSync('.github/workflows/pages.yml', 'utf8');
const sitemap = fs.readFileSync('sitemap.xml', 'utf8');
const locs = [...sitemap.matchAll(/<loc>https:\/\/masterred92\.github\.io([^<]*)<\/loc>/g)].map(m => m[1] || '/');
assert(locs.includes('/'));
assert(locs.includes('/professions/'));
assert(locs.includes('/legacy/'));
for (const loc of locs) {
  if (loc === '/') assert(workflow.includes('index.html'));
  else if (loc.endsWith('/')) {
    const dir = loc.slice(1, -1);
    assert(workflow.includes(dir + '/index.html'), loc + ' missing from workflow');
  } else {
    assert(workflow.includes(loc.slice(1)), loc + ' missing from workflow');
  }
}
assert(workflow.includes('404.html'));
assert(workflow.includes('legacy/data.json'));
assert(workflow.includes('legacy/icons/'));
assert(workflow.includes('legacy/art/'));
for (const challenge of data.challenges) {
  assert(challenge.icon && fs.existsSync('legacy/' + challenge.icon), challenge.title + ' icon file missing');
}
assert(fs.existsSync('legacy/art/tree-bg.webp'));
assert(fs.existsSync('legacy/art/tree-professions.webp'));
assert(workflow.includes('refresh-prices.py'));

// Plan mode keeps a shared build that spends more points than the checked challenges award.
const planned = rules.decodeShare(data, '?p=110290.5_110291.5');
assert.equal(rules.spentPoints(planned), 10);
assert.equal(rules.earnedPoints(planned), 0);
assert.equal(planned.limitToEarned, false);

const pageHtml = fs.readFileSync('legacy/index.html', 'utf8');
assert(pageHtml.includes('id="limitEarned"'), 'earned-points limit toggle missing');
assert(pageHtml.includes('Plan mode'), 'plan mode explanation missing');
assert(fs.readFileSync('legacy/legacy.js', 'utf8').includes('collapsedCats'), 'category collapse missing');

console.log('legacy data and rules verified');
