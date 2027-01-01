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

{
  const vm = require('node:vm');
  const source = fs.readFileSync('legacy/legacy.js', 'utf8');
  for (const tree of data.trees) {
    for (const node of tree.nodes.filter(n => !n.placeholder)) {
      const query = '  ' + node.name.toUpperCase() + ' ';
      assert.equal(rules.searchTree(data, '1187', query), tree.id);
      assert(rules.searchPerks(data, query).some(m => m.nodes.some(n => n.id === node.id)));
    }
  }
  assert.equal(rules.searchTree(data, '1187', 'diplomat'), '1189');
  assert.equal(rules.searchTree(data, '1188', 'zzzz'), '1188');
  assert.equal(rules.searchTree(data, '1188', ''), '1188');
  assert.equal(rules.searchPerks(data, 'future').length, 0);
  assert(rules.searchPerks(data, 'a').length > 1);

  const elements = {};
  const element = id => elements[id] || (elements[id] = { value: '', checked: false, addEventListener() {} });
  const context = vm.createContext({
    ...rules, data,
    $: element,
    plan: rules.decodeShare(data, '?c=' + data.challenges.slice(0, 4).map(c => c.id).join('.') + '&p=110286.1_110290.5_110298.1c3_110301.5'),
    treeId: '1187', treeSearch: '',
    mounted: '', rendered: 0,
    hideTip() {},
    clearChecklistStore() {}
  });
  vm.runInContext(`
    function clonePlan(p) { return { checked: p.checked.slice(), ranks: { ...p.ranks }, choices: { ...p.choices }, limitToEarned: p.limitToEarned }; }
    function mountTree() { mounted = treeId; }
    function render() { rendered++; }
    function commit(next) { plan = next; }
  `, context);
  const section = (start, end) => {
    const a = source.indexOf(start), b = source.indexOf(end, a);
    assert(a >= 0 && b > a, 'missing ' + start);
    return source.slice(a, b);
  };
  vm.runInContext(section("    $('limitEarned').onchange", "    $('resetTree').onclick"), context);
  vm.runInContext(section('    function onTreeSearch', "    function setChallenge"), context);
  vm.runInContext(section('    function setChallenge', "    $('challengeDetail').addEventListener('change'"), context);
  vm.runInContext(section("    $('clearSaved').onclick", '    let pressTimer'), context);

  vm.runInContext("onTreeSearch({ target: { value: 'diplomat' } })", context);
  assert.equal(vm.runInContext('treeId', context), '1189');
  assert.equal(context.mounted, '1189');
  assert.equal(element('treeSearchMobile').value, 'diplomat');

  const original = vm.runInContext('JSON.stringify([plan.ranks, plan.choices])', context);
  assert.equal(vm.runInContext('spentPoints(plan)', context), 12);
  element('limitEarned').checked = true;
  element('limitEarned').onchange();
  let current = vm.runInContext('plan', context);
  assert.equal(current.limitToEarned, true);
  assert.equal(JSON.stringify([current.ranks, current.choices]), original);
  assert.equal(rules.overBudgetText(data, current), "Plan uses 12 points, you've earned 4");
  assert.equal(rules.canAddRank(data, current, '110313'), false);
  assert.equal(rules.canAddRank(data, current, '110298', 2), true);

  element('limitEarned').checked = false;
  element('limitEarned').onchange();
  current = vm.runInContext('plan', context);
  assert.equal(JSON.stringify([current.ranks, current.choices]), original);
  assert.equal(rules.overBudgetText(data, current), '');
  assert.equal(rules.canAddRank(data, current, '110313'), true);

  element('limitEarned').checked = true;
  element('limitEarned').onchange();
  element('clearSaved').onclick();
  current = vm.runInContext('plan', context);
  assert.equal(rules.earnedPoints(current), 0);
  assert.equal(JSON.stringify([current.ranks, current.choices]), original);
  assert.equal(rules.overBudgetText(data, current), "Plan uses 12 points, you've earned 0");

  assert.equal(rules.canRefundRank(data, current, '110301'), false);
  assert.equal(rules.canRefundRank(data, current, '110286'), true);
  current = rules.refundRank(data, current, '110286');
  assert.equal(rules.spentPoints(current), 11);
  vm.runInContext('setChallenge(String(data.challenges[0].id), true)', context);
  vm.runInContext('setChallenge(String(data.challenges[0].id), false)', context);
  assert.equal(vm.runInContext('spentPoints(plan)', context), 12);

  current = rules.setChecked(data, current, data.challenges.slice(0, 11).map(c => c.id));
  assert.equal(rules.overBudgetText(data, current), '');
  assert.equal(rules.canAddRank(data, current, '110313'), false);
  current = rules.setChecked(data, current, data.challenges.slice(0, 12).map(c => c.id));
  assert.equal(rules.canAddRank(data, current, '110313'), true);

  // Render the challenge cards to verify completed and incomplete states.
  const first = String(data.challenges[0].id);
  const second = String(data.challenges[1].id);
  context.visibleChallenges = () => data.challenges.slice(0, 2);
  context.escapeHtml = value => String(value);
  element('catList').querySelectorAll = () => [];
  element('catList').querySelector = () => null;
  context.categoryId = '';
  context.groupName = '';
  context.collapsedCats = new Set();
  vm.runInContext(section('    function renderChallenges', '    function compactTree'), context);
  for (const checked of [[first], [second], []]) {
    const sample = rules.setChecked(data, rules.emptyPlan(data), checked);
    vm.runInContext('plan.checked = ' + JSON.stringify(sample.checked) + '; renderChallenges();', context);
    const cards = element('challengeDetail').innerHTML.split('<article').slice(1);
    assert.equal(cards.length, 2);
    [first, second].forEach((id, i) => {
      const done = checked.includes(id);
      assert.equal(cards[i].includes('class="challenge-card done"'), done);
      assert.equal(cards[i].includes('Completed</span>'), done);
    });
  }
  assert(pageHtml.includes('.challenge-card.done .point-badge{filter:sepia'));
  assert(pageHtml.includes('.challenge-card:not(.done) .point-badge{filter:grayscale(1);opacity:.35}'));
  assert(pageHtml.includes('id="overBudget"'));
  assert(pageHtml.includes('id="treeSearchResults"'));
}

console.log('legacy data and rules verified');
