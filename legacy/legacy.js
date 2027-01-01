'use strict';

const STORE_KEY = 'masterred-legacy-checklist';

function challengeIds(data) {
  return data.challenges.map(c => String(c.id));
}

function perkNodes(data) {
  return data.trees.flatMap(tree => tree.nodes.filter(node => !node.placeholder));
}

function nodeMap(data) {
  const map = new Map();
  for (const tree of data.trees) {
    for (const node of tree.nodes) map.set(String(node.id), { tree, node });
  }
  return map;
}

function emptyPlan(data) {
  const ranks = {};
  const choices = {};
  for (const node of perkNodes(data)) {
    ranks[node.id] = 0;
    if (node.choice) choices[node.id] = 0;
  }
  return { checked: [], ranks, choices, limitToEarned: false };
}

function clonePlan(plan) {
  return {
    checked: plan.checked.slice(),
    ranks: { ...plan.ranks },
    choices: { ...plan.choices },
    limitToEarned: !!plan.limitToEarned
  };
}

function earnedPoints(plan) {
  return plan.checked.length;
}

function spentPoints(plan) {
  return Object.values(plan.ranks).reduce((sum, n) => sum + (n || 0), 0);
}

function treeSpent(data, plan, treeId) {
  const tree = data.trees.find(t => t.id === treeId);
  if (!tree) return 0;
  return tree.nodes.reduce((sum, node) => sum + (plan.ranks[node.id] || 0), 0);
}

function spendLimit(data, plan) {
  if (plan.limitToEarned) return Math.min(data.spendCap, earnedPoints(plan));
  return data.spendCap;
}

function nodeRank(plan, nodeId) {
  return plan.ranks[nodeId] || 0;
}

function meetsGate(data, plan, node) {
  const found = nodeMap(data).get(String(node.id));
  if (!found) return false;
  return treeSpent(data, plan, found.tree.id) >= (node.gate || 0);
}

function meetsPrerequisite(data, plan, node) {
  if (!node.requires) return true;
  const found = nodeMap(data).get(String(node.requires));
  if (!found) return false;
  return nodeRank(plan, found.node.id) >= found.node.maxRanks;
}

function canAddRank(data, plan, nodeId, choice) {
  const found = nodeMap(data).get(String(nodeId));
  if (!found || found.node.placeholder) return false;
  const node = found.node;
  const current = nodeRank(plan, node.id);
  if (node.choice) {
    if (!choice || choice < 1 || choice > node.choices.length) return false;
    if (current >= 1) return plan.choices[node.id] !== choice;
    if (spentPoints(plan) >= spendLimit(data, plan)) return false;
  } else {
    if (current >= node.maxRanks) return false;
    if (spentPoints(plan) >= spendLimit(data, plan)) return false;
  }
  if (current === 0) {
    if (!meetsGate(data, plan, node)) return false;
    if (!meetsPrerequisite(data, plan, node)) return false;
  }
  return true;
}

function addRank(data, plan, nodeId, choice) {
  if (!canAddRank(data, plan, nodeId, choice)) return clonePlan(plan);
  const next = clonePlan(plan);
  const node = nodeMap(data).get(String(nodeId)).node;
  if (node.choice) {
    next.ranks[node.id] = 1;
    next.choices[node.id] = choice;
  } else {
    next.ranks[node.id] = nodeRank(next, node.id) + 1;
  }
  return next;
}

function dependentsOf(data, nodeId) {
  return perkNodes(data).filter(node => String(node.requires) === String(nodeId));
}

function clearNode(plan, node) {
  plan.ranks[node.id] = 0;
  if (node.choice) plan.choices[node.id] = 0;
}

function enforceNode(data, plan, node) {
  if (nodeRank(plan, node.id) === 0) return;
  if (!meetsGate(data, plan, node) || !meetsPrerequisite(data, plan, node)) {
    clearNode(plan, node);
    for (const child of dependentsOf(data, node.id)) {
      clearNode(plan, child);
      enforceTree(data, plan, nodeMap(data).get(String(node.id)).tree.id);
    }
  }
}

function enforceTree(data, plan, treeId) {
  const tree = data.trees.find(t => t.id === treeId);
  if (!tree) return;
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of tree.nodes) {
      if (node.placeholder) continue;
      const before = nodeRank(plan, node.id);
      enforceNode(data, plan, node);
      if (nodeRank(plan, node.id) !== before) changed = true;
    }
  }
}

function planIsValid(data, plan) {
  if (spentPoints(plan) > spendLimit(data, plan)) return false;
  for (const tree of data.trees) {
    for (const node of tree.nodes) {
      if (node.placeholder) continue;
      const rank = nodeRank(plan, node.id);
      if (rank < 0 || rank > node.maxRanks) return false;
      if (!rank) continue;
      if (!meetsGate(data, plan, node) || !meetsPrerequisite(data, plan, node)) return false;
      if (node.choice) {
        const choice = plan.choices[node.id] || 0;
        if (choice < 1 || choice > node.choices.length) return false;
      }
    }
  }
  return true;
}

function reducedPlan(plan, node) {
  const next = clonePlan(plan);
  const current = nodeRank(next, node.id);
  if (node.choice || current === 1) clearNode(next, node);
  else next.ranks[node.id] = current - 1;
  return next;
}

function canRefundRank(data, plan, nodeId) {
  const found = nodeMap(data).get(String(nodeId));
  if (!found || found.node.placeholder) return false;
  if (nodeRank(plan, nodeId) <= 0) return false;
  const reduced = reducedPlan(plan, found.node);
  // Refunds remain possible when the plan is over the earned-points limit.
  reduced.limitToEarned = false;
  return planIsValid(data, reduced);
}

function refundRank(data, plan, nodeId) {
  if (!canRefundRank(data, plan, nodeId)) return clonePlan(plan);
  return reducedPlan(plan, nodeMap(data).get(String(nodeId)).node);
}

function forceRefundRank(data, plan, nodeId) {
  const found = nodeMap(data).get(String(nodeId));
  if (!found || found.node.placeholder) return clonePlan(plan);
  const next = clonePlan(plan);
  const node = found.node;
  if (nodeRank(next, node.id) <= 0) return next;
  if (node.choice || nodeRank(next, node.id) === 1) clearNode(next, node);
  else next.ranks[node.id] = nodeRank(next, node.id) - 1;
  enforceTree(data, next, found.tree.id);
  return next;
}

function resetTree(data, plan, treeId) {
  const next = clonePlan(plan);
  const tree = data.trees.find(t => t.id === treeId);
  if (!tree) return next;
  for (const node of tree.nodes) {
    if (!node.placeholder) clearNode(next, node);
  }
  return next;
}

function setChecked(data, plan, ids) {
  const allowed = new Set(challengeIds(data));
  const next = clonePlan(plan);
  next.checked = [...new Set(ids.map(String).filter(id => allowed.has(id)))];
  return next;
}

function toggleChallenge(data, plan, id, on) {
  const checked = new Set(plan.checked.map(String));
  if (on) checked.add(String(id));
  else checked.delete(String(id));
  return setChecked(data, plan, [...checked]);
}

function clampSpent(data, plan) {
  const next = clonePlan(plan);
  let guard = 0;
  while (spentPoints(next) > spendLimit(data, next) && guard++ < 64) {
    const spent = perkNodes(data).filter(node => nodeRank(next, node.id) > 0);
    const leaf = spent.slice().reverse().find(node => canRefundRank(data, next, node.id));
    const node = leaf || spent.slice().reverse()[0];
    if (!node) break;
    const reduced = leaf ? refundRank(data, next, node.id) : forceRefundRank(data, next, node.id);
    next.ranks = reduced.ranks;
    next.choices = reduced.choices;
  }
  return next;
}

function overBudgetText(data, plan) {
  if (!plan.limitToEarned || spentPoints(plan) <= spendLimit(data, plan)) return '';
  const spent = spentPoints(plan);
  return 'Plan uses ' + spent + (spent === 1 ? ' point' : ' points') + ", you've earned " + earnedPoints(plan);
}

function searchPerks(data, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return data.trees.map(tree => ({
    tree,
    nodes: tree.nodes.filter(node => !node.placeholder && node.name.toLowerCase().includes(q))
  })).filter(match => match.nodes.length);
}

function searchTree(data, currentId, query) {
  const matches = searchPerks(data, query);
  if (!matches.length) return currentId;
  const q = query.trim().toLowerCase();
  const exact = matches.filter(match => match.nodes.some(node => node.name.toLowerCase() === q));
  const preferred = exact.length ? exact : matches;
  const found = preferred.find(match => match.tree.id === currentId) || preferred[0];
  return found.tree.id;
}

function encodeShare(plan) {
  const params = new URLSearchParams();
  if (plan.checked.length) params.set('c', plan.checked.map(String).sort((a, b) => Number(a) - Number(b)).join('.'));
  const ranks = [];
  for (const [id, rank] of Object.entries(plan.ranks)) {
    if (!rank) continue;
    if (plan.choices[id]) ranks.push(id + '.' + rank + 'c' + plan.choices[id]);
    else ranks.push(id + '.' + rank);
  }
  if (ranks.length) params.set('p', ranks.sort().join('_'));
  return params.toString();
}

function decodeShare(data, search) {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const plan = emptyPlan(data);
  const raw = params.get('c');
  if (raw) plan.checked = raw.split('.').filter(Boolean);
  const packed = params.get('p');
  if (packed) {
    for (const part of packed.split('_')) {
      const match = /^(\d+)\.(\d+)(?:c(\d+))?$/.exec(part);
      if (!match) continue;
      const id = match[1];
      const rank = Number(match[2]);
      const choice = match[3] ? Number(match[3]) : 0;
      const found = nodeMap(data).get(id);
      if (!found || found.node.placeholder) continue;
      if (found.node.choice) {
        if (rank >= 1 && choice >= 1 && choice <= found.node.choices.length) {
          plan.ranks[id] = 1;
          plan.choices[id] = choice;
        }
      } else if (rank > 0) {
        plan.ranks[id] = Math.min(rank, found.node.maxRanks);
      }
    }
  }
  const cleaned = emptyPlan(data);
  cleaned.checked = [...new Set(plan.checked.map(String).filter(id => challengeIds(data).includes(id)))];
  for (const tree of data.trees) {
    for (const node of tree.nodes) {
      if (node.placeholder) continue;
      cleaned.ranks[node.id] = plan.ranks[node.id] || 0;
      if (node.choice) cleaned.choices[node.id] = plan.choices[node.id] || 0;
    }
    enforceTree(data, cleaned, tree.id);
  }
  return clampSpent(data, cleaned);
}

function rankText(node, plan) {
  const rank = nodeRank(plan, node.id);
  if (node.placeholder) return node.text;
  if (node.choice) {
    const choice = plan.choices[node.id] || 0;
    if (!choice) return node.text;
    return node.choices[choice - 1].text;
  }
  if (!rank) return node.ranks[0];
  return node.ranks[rank - 1];
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    STORE_KEY, challengeIds, perkNodes, emptyPlan, earnedPoints, spentPoints, treeSpent,
    spendLimit, canAddRank, addRank, canRefundRank, refundRank, resetTree, setChecked, toggleChallenge,
    encodeShare, decodeShare, rankText, clampSpent, planIsValid, overBudgetText, searchPerks, searchTree
  };
}

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const status = text => { $('status').textContent = text; };
  const TREE_ART = {
    '1187': 'art/tree-professions.webp',
    '1188': 'art/tree-adventure.webp',
    '1189': 'art/tree-resourcefulness.webp'
  };
  const PANE_TITLE = { rewards: 'Progress Track', challenges: 'Legacy Challenges', tree: 'Legacy Tree' };

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function saveChecklist(plan) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(plan.checked)); } catch (err) {}
  }

  function loadChecklist() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      return [];
    }
  }

  function clearChecklistStore() {
    try { localStorage.removeItem(STORE_KEY); } catch (err) {}
  }

  function writeUrl(plan) {
    const query = encodeShare(plan);
    history.replaceState(null, '', location.pathname + (query ? '?' + query : ''));
  }

  function shareUrl(plan) {
    const query = encodeShare(plan);
    return location.origin + location.pathname + (query ? '?' + query : '');
  }

  function displayRank(node, plan) {
    if (node.placeholder) return '0/1';
    if (node.choice) return (plan.choices[node.id] ? 5 : 0) + '/5';
    return nodeRank(plan, node.id) + '/' + node.maxRanks;
  }

  function perkState(data, plan, node) {
    if (node.placeholder) return 'locked';
    const rank = nodeRank(plan, node.id);
    if (node.choice) {
      if (rank) return 'maxed';
    } else if (rank >= node.maxRanks) return 'maxed';
    else if (rank > 0) return 'partial';
    if (node.choice) {
      return node.choices.some((_, i) => canAddRank(data, plan, node.id, i + 1)) ? 'available' : 'locked';
    }
    return canAddRank(data, plan, node.id) ? 'available' : 'locked';
  }

  function lockReason(data, plan, node) {
    if (node.placeholder) return node.text;
    const found = nodeMap(data).get(String(node.id));
    const reasons = [];
    const spent = treeSpent(data, plan, found.tree.id);
    if (node.gate && spent < node.gate) {
      const need = node.gate - spent;
      reasons.push('Spend ' + need + ' more point' + (need === 1 ? '' : 's') + ' in the ' + found.tree.name + ' Legacy Tree');
    }
    if (node.requires) {
      const req = nodeMap(data).get(String(node.requires));
      if (req && nodeRank(plan, req.node.id) < req.node.maxRanks) reasons.push('Requires all preceding talents');
    }
    if (spentPoints(plan) >= spendLimit(data, plan) && nodeRank(plan, node.id) < (node.choice ? 1 : node.maxRanks)) {
      reasons.push(plan.limitToEarned ? 'Requires an available Legacy Point. Tick challenges, or turn off the earned-points limit' : 'Requires an available Legacy Point');
    }
    return reasons.join('. ') + (reasons.length ? '.' : '');
  }

  function categoryTree(data) {
    const order = ['Classes', 'Tradeskills', 'PvP', 'Adventure', 'Dungeons', 'Raids'];
    return order.map(id => data.categories.find(cat => cat.id === id)).filter(Boolean).map(cat => {
      const items = data.challenges.filter(c => c.category === cat.id);
      const groups = [];
      for (const item of items) {
        if (!item.group) continue;
        if (!groups.includes(item.group)) groups.push(item.group);
      }
      if (cat.id === 'Classes') groups.sort((a, b) => a.localeCompare(b));
      return { id: cat.id, name: cat.id === 'PvP' ? 'Player vs. Player' : cat.name, groups, items };
    });
  }

  async function start() {
    const data = await fetch('data.json').then(r => {
      if (!r.ok) throw new Error('Could not load Legacy data');
      return r.json();
    });
    $('build').textContent = data.product + ' ' + data.build;

    let plan = emptyPlan(data);
    let applied = null;
    const shared = location.search.includes('c=') || location.search.includes('p=');
    if (shared) plan = decodeShare(data, location.search);
    else plan = setChecked(data, plan, loadChecklist());

    let pane = 'tree';
    let treeId = data.trees[0].id;
    let selectedId = '';
    let choicesOpen = false;
    let tipPinned = false;
    let tipHideTimer = 0;
    let keyboardFocus = false;
    let categoryId = data.categories[0].id;
    let groupName = '';
    let searchText = '';
    let challengeFilter = 'all';
    let treeSearch = '';
    const collapsedCats = new Set();

    function currentTree() {
      return data.trees.find(tree => tree.id === treeId) || data.trees[0];
    }

    function mountChrome() {
      $('treePick').innerHTML = data.trees.map(tree =>
        '<button type="button" data-tree="' + tree.id + '" aria-pressed="false" aria-label="' + escapeHtml(tree.name) +
        '"><img src="' + TREE_ART[tree.id] + '" alt="" width="68" height="68"><span class="tree-pick-name">' + escapeHtml(tree.name) + '</span></button>'
      ).join('');
      $('rewards').innerHTML = data.rewards.map(row =>
        '<article class="reward-card" data-reward="' + row.level + '"><img src="art/reward-diamond.webp" alt="" width="28" height="28">' +
        '<strong>' + escapeHtml(row.name) + '</strong><span>Level ' + row.level + '</span></article>'
      ).join('');
      const cats = categoryTree(data);
      $('catList').innerHTML = cats.map(cat => {
        const kids = cat.groups.map(group =>
          '<button type="button" class="child" role="treeitem" data-cat="' + escapeHtml(cat.id) + '" data-group="' +
          escapeHtml(group) + '">' + escapeHtml(group) + '</button>'
        ).join('');
        return '<button type="button" role="treeitem" data-cat="' + escapeHtml(cat.id) + '">' + escapeHtml(cat.name) +
          (kids ? '<span class="cat-mark" aria-hidden="true"></span>' : '') + '</button>' + kids;
      }).join('');
    }

    function visibleChallenges() {
      const q = searchText.trim().toLowerCase();
      return data.challenges.filter(item => {
        const done = plan.checked.includes(String(item.id));
        if (challengeFilter === 'complete' && !done) return false;
        if (challengeFilter === 'incomplete' && done) return false;
        if (q) return (item.title + ' ' + item.requirement + ' ' + (item.group || '')).toLowerCase().includes(q);
        if (item.category !== categoryId) return false;
        if (groupName && item.group !== groupName) return false;
        return true;
      });
    }

    function renderChallenges() {
      const items = visibleChallenges();
      $('challengeDetail').innerHTML = items.map(item => {
        const on = plan.checked.includes(String(item.id));
        return '<article class="challenge-card' + (on ? ' done' : '') + '"><img class="challenge-icon" src="' + escapeHtml(item.icon) +
          '" alt="" width="36" height="36"><div><strong>' + escapeHtml(item.title) + (on ? '<span class="challenge-complete"><span aria-hidden="true">&#10003;</span> Completed</span>' : '') + '</strong><small>' +
          escapeHtml(item.requirement) + '</small></div><label><input type="checkbox" data-challenge="' + item.id + '"' +
          (on ? ' checked' : '') + ' aria-label="' + escapeHtml(item.title) + '"><img class="point-badge" src="art/points-shield.webp" alt="" width="22" height="32"></label></article>';
      }).join('') || '<p class="muted">No challenges match that search.</p>';
      for (const button of $('catList').querySelectorAll('[data-cat]')) {
        const on = button.dataset.cat === categoryId && (button.dataset.group || '') === groupName;
        button.setAttribute('aria-current', on ? 'true' : 'false');
      }
      for (const button of $('catList').querySelectorAll('[data-cat]:not([data-group])')) {
        const closed = collapsedCats.has(button.dataset.cat);
        button.classList.toggle('collapsed', closed);
        if (button.querySelector('.cat-mark')) button.setAttribute('aria-expanded', closed ? 'false' : 'true');
        let child = button.nextElementSibling;
        while (child && child.classList.contains('child')) {
          child.hidden = closed;
          child = child.nextElementSibling;
        }
      }
      const current = $('catList').querySelector('[aria-current="true"]');
      $('catToggle').textContent = current ? current.textContent : 'Categories';
    }

    function compactTree() {
      return window.matchMedia('(max-width: 768px)').matches;
    }

    function nodeBox(node, board) {
      const cols = { 2400: 0, 3300: 1, 4200: 2, 5100: 3 };
      const rows = { 850: 0, 1750: 1, 2650: 2, 3550: 3 };
      const compact = compactTree();
      const phone = window.matchMedia('(max-width: 430px)').matches;
      const nodeSize = compact ? 48 : 58;
      const emblem = phone ? 68 : (compact ? 88 : 128);
      const width = Math.max(board.clientWidth, 280);
      const step = phone
        ? nodeSize + Math.max(6, Math.min(14, (width - emblem - 8 - nodeSize * 4) / 3))
        : Math.max(nodeSize + 16, (width - emblem - nodeSize - 12) / 3);
      return {
        x: emblem + (cols[node.col] || 0) * step,
        y: (compact ? 12 : 28) + (rows[node.row] || 0) * (compact ? 78 : 78)
      };
    }

    function mountTree() {
      const tree = currentTree();
      $('treeName').textContent = tree.name;
      $('treeNodes').innerHTML = tree.nodes.map(node => {
        const icon = node.placeholder ? 'icons/inv_misc_questionmark.webp' : node.icon;
        return '<div class="perk-node' + (node.placeholder ? ' placeholder' : '') + '" data-node="' + node.id +
          '"><button type="button" class="perk-add" data-add="' + node.id + '"' +
          (node.placeholder ? ' disabled' : '') + '><img class="perk-icon" src="' + escapeHtml(icon) +
          '" alt="" width="40" height="40"><span class="perk-frame"></span><span class="perk-rank" data-rank></span>' +
          '<span class="perk-name">' + escapeHtml(node.placeholder ? 'Unknown' : node.name) + '</span></button></div>';
      }).join('');
      placeNodes();
    }

    function placeNodes() {
      const tree = currentTree();
      const board = $('treeBoard');
      for (const node of tree.nodes) {
        const el = board.querySelector('[data-node="' + node.id + '"]');
        if (!el) continue;
        const pos = nodeBox(node, board);
        el.style.left = pos.x + 'px';
        el.style.top = pos.y + 'px';
      }
    }

    function drawArrows() {
      const tree = currentTree();
      const board = $('treeBoard');
      const svg = board.querySelector('svg');
      const box = board.getBoundingClientRect();
      svg.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height);
      svg.setAttribute('width', String(box.width));
      svg.setAttribute('height', String(box.height));
      const parts = [];
      for (const node of tree.nodes) {
        if (!node.requires) continue;
        const from = board.querySelector('[data-node="' + node.requires + '"] .perk-icon');
        const to = board.querySelector('[data-node="' + node.id + '"] .perk-icon');
        if (!from || !to) continue;
        const a = from.getBoundingClientRect();
        const b = to.getBoundingClientRect();
        const req = nodeMap(data).get(String(node.requires));
        const lit = req && nodeRank(plan, req.node.id) >= req.node.maxRanks;
        const stroke = lit ? '#c8a165' : '#77736b';
        const sx = a.right - box.left;
        const ex = b.left - box.left;
        const y1 = a.top + a.height / 2 - box.top;
        const y2 = b.top + b.height / 2 - box.top;
        let d, points;
        if (Math.abs(y1 - y2) < 8) {
          d = 'M' + sx + ' ' + y1 + ' H' + (ex - 8);
          points = ex + ',' + y2 + ' ' + (ex - 9) + ',' + (y2 - 6) + ' ' + (ex - 9) + ',' + (y2 + 6);
        } else {
          const mid = (sx + ex) / 2;
          d = 'M' + sx + ' ' + y1 + ' H' + mid + ' V' + y2 + ' H' + (ex - 8);
          points = ex + ',' + y2 + ' ' + (ex - 9) + ',' + (y2 - 6) + ' ' + (ex - 9) + ',' + (y2 + 6);
        }
        parts.push('<path d="' + d + '" stroke="' + stroke + '" /><polygon points="' + points + '" fill="' + stroke + '" />');
      }
      svg.innerHTML = parts.join('');
    }

    function placeTip(anchor) {
      const tip = $('legacyTip');
      if (compactTree() || !anchor) {
        tip.style.left = '';
        tip.style.top = '';
        tip.style.right = '';
        return;
      }
      const box = anchor.getBoundingClientRect();
      const width = Math.min(340, window.innerWidth - 16);
      let left = box.right + 12;
      if (left + width > window.innerWidth - 8) left = Math.max(8, box.left - width - 12);
      tip.style.left = left + 'px';
      tip.style.top = box.top + 'px';
      tip.style.right = 'auto';
      const tipBox = tip.getBoundingClientRect();
      if (tipBox.bottom > window.innerHeight - 8) {
        tip.style.top = Math.max(8, window.innerHeight - tipBox.height - 8) + 'px';
      }
    }

    function showPerk(nodeId) {
      const found = nodeMap(data).get(String(nodeId));
      if (!found) return;
      const node = found.node;
      const rank = nodeRank(plan, node.id);
      const shownMax = node.choice ? 5 : (node.maxRanks || 1);
      const shownRank = node.choice ? (plan.choices[node.id] ? 5 : 0) : rank;
      $('tipName').textContent = node.placeholder ? 'Unknown' : node.name;
      $('tipRank').textContent = 'Rank ' + shownRank + '/' + shownMax;
      $('tipPassive').hidden = false;
      if (node.placeholder) $('tipText').textContent = node.text;
      else if (node.choice) {
        const choice = plan.choices[node.id] || 0;
        $('tipText').textContent = choice ? node.choices[choice - 1].text : node.choices[0].text;
      } else $('tipText').textContent = rank ? node.ranks[rank - 1] : node.ranks[0];
      const next = $('tipNext');
      if (!node.placeholder && !node.choice && rank > 0 && rank < node.maxRanks) {
        next.hidden = false;
        next.innerHTML = '<strong>Next rank:</strong> ' + escapeHtml(node.ranks[rank]);
      } else {
        next.hidden = true;
        next.textContent = '';
      }
      const lock = lockReason(data, plan, node);
      $('tipReq').hidden = !lock;
      $('tipReq').textContent = lock;
      const canLearn = node.choice
        ? node.choices.some((_, i) => canAddRank(data, plan, node.id, i + 1))
        : canAddRank(data, plan, node.id);
      $('tipHint').hidden = !canLearn;
      $('tipHint').textContent = canLearn ? (compactTree() ? 'Tap Learn' : 'Click to learn') : '';
      $('tipLearn').disabled = !canLearn;
      $('tipLearn').dataset.learn = node.id;
      $('tipRemove').disabled = !canRefundRank(data, plan, node.id);
      $('tipRemove').dataset.remove = node.id;
      $('legacyTip').classList.add('active');
      const add = document.querySelector('[data-add="' + node.id + '"]');
      if (add) {
        for (const previous of document.querySelectorAll('[data-add][aria-describedby]')) previous.removeAttribute('aria-describedby');
        add.setAttribute('aria-describedby', 'tipText tipReq tipHint');
        placeTip(add);
      }
      if (choicesOpen && node.choice) {
        if ($('choicePop').hidden && $('tipChoices').hidden) showChoices(node, false);
        else {
          for (const button of document.querySelectorAll('[data-choice]')) {
            button.setAttribute('aria-pressed', (plan.choices[node.id] || 0) === Number(button.dataset.choice) ? 'true' : 'false');
          }
        }
      } else if (!node.choice) hideChoices();
    }

    function choiceButtons(node) {
      return node.choices.map((choice, i) =>
        '<button type="button" data-choice="' + (i + 1) + '" aria-pressed="' +
        ((plan.choices[node.id] || 0) === i + 1 ? 'true' : 'false') + '">Level ' + choice.startLevel + '</button>'
      ).join('');
    }

    function canChoose(node) {
      return node.choice && node.choices.some((_, i) => canAddRank(data, plan, node.id, i + 1));
    }

    function hideChoices() {
      choicesOpen = false;
      $('choicePop').hidden = true;
      $('choicePop').innerHTML = '';
      $('tipChoices').hidden = true;
      $('tipChoices').innerHTML = '';
    }

    function showChoices(node, focus) {
      if (!canChoose(node) && !(plan.choices[node.id] > 0)) {
        hideChoices();
        return;
      }
      choicesOpen = true;
      const sheet = $('tipChoices');
      $('choicePop').hidden = true;
      $('choicePop').innerHTML = '';
      sheet.innerHTML = choiceButtons(node);
      sheet.hidden = false;
      if (focus) {
        const first = sheet.querySelector('button');
        if (first) first.focus();
      }
    }

    function hideTip() {
      window.clearTimeout(tipHideTimer);
      tipHideTimer = 0;
      tipPinned = false;
      selectedId = '';
      hideChoices();
      $('legacyTip').classList.remove('active');
    }

    function tipHoldsFocus() {
      const active = document.activeElement;
      return !!(active && (active.closest('#legacyTip') || active.closest('#choicePop') || active.closest('[data-add]')));
    }

    function scheduleHideTip() {
      if (compactTree() || tipPinned) return;
      window.clearTimeout(tipHideTimer);
      tipHideTimer = window.setTimeout(() => {
        if ($('legacyTip').matches(':hover') || $('choicePop').matches(':hover') || $('treeBoard').matches(':hover')) return;
        if (tipHoldsFocus()) return;
        hideTip();
      }, 120);
    }

    function revealSelectedNode() {
      if (!compactTree() || !selectedId) return;
      const add = document.querySelector('[data-add="' + selectedId + '"]');
      if (!add || !$('legacyTip').classList.contains('active')) return;
      const tip = $('legacyTip').getBoundingClientRect();
      const box = add.getBoundingClientRect();
      if (box.bottom > tip.top - 8) window.scrollBy(0, box.bottom - tip.top + 16);
    }

    function render() {
      const earned = earnedPoints(plan);
      const spent = spentPoints(plan);
      const available = Math.max(0, spendLimit(data, plan) - spent);
      $('earned').textContent = String(earned);
      $('spent').textContent = String(spent);
      $('limit').textContent = String(spendLimit(data, plan));
      $('limitEarned').checked = !!plan.limitToEarned;
      $('shareUrl').value = shareUrl(plan);
      $('availablePoints').textContent = 'Available points: ' + available;
      const over = overBudgetText(data, plan);
      $('overBudget').hidden = !over;
      $('overBudget').textContent = over ? over + '. Remove ranks, tick more challenges, or turn off the limit.' : '';
      $('challengeLevel').textContent = String(earned);
      $('challengePoints').textContent = 'Legacy Points ' + earned + ' / ' + data.challengeCount;
      $('challengeFill').style.width = Math.min(100, (earned / data.challengeCount) * 100) + '%';
      $('treeEmblem').src = TREE_ART[treeId];
      $('treeEmblem').alt = currentTree().name;
      $('rewardPoints').textContent = String(earned);
      $('rewardFill').style.width = Math.min(100, (earned / 65) * 100) + '%';
      $('treeSpent').textContent = String(treeSpent(data, plan, treeId));
      $('treeSpentSticky').textContent = String(treeSpent(data, plan, treeId));
      $('windowTitle').textContent = PANE_TITLE[pane];
      $('legacyWindow').dataset.pane = pane;
      for (const tab of document.querySelectorAll('[data-pane]')) {
        if (!tab.getAttribute('role')) continue;
        const on = tab.dataset.pane === pane;
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
      }
      $('pane-rewards').hidden = pane !== 'rewards';
      $('pane-challenges').hidden = pane !== 'challenges';
      $('pane-tree').hidden = pane !== 'tree';
      for (const button of $('treePick').querySelectorAll('[data-tree]')) {
        button.setAttribute('aria-pressed', button.dataset.tree === treeId ? 'true' : 'false');
      }
      for (const card of $('rewards').querySelectorAll('[data-reward]')) {
        card.classList.toggle('earned', earned >= Number(card.dataset.reward));
      }
      const tree = currentTree();
      for (const node of tree.nodes) {
        const tile = document.querySelector('[data-node="' + node.id + '"]');
        if (!tile) continue;
        const state = perkState(data, plan, node);
        tile.classList.toggle('locked', state === 'locked');
        tile.classList.toggle('available', state === 'available');
        tile.classList.toggle('partial', state === 'partial');
        tile.classList.toggle('maxed', state === 'maxed');
        const rankEl = tile.querySelector('[data-rank]');
        if (node.choice) {
          const shown = plan.choices[node.id] ? 5 : 0;
          rankEl.innerHTML = (state === 'partial' || state === 'available' && shown ? '<b>' + shown + '</b>' : shown) + '/5';
        } else if (!node.placeholder) {
          const rank = nodeRank(plan, node.id);
          rankEl.innerHTML = (rank > 0 && rank < node.maxRanks ? '<b>' + rank + '</b>' : String(rank)) + '/' + node.maxRanks;
        } else rankEl.textContent = '0/1';
        const add = tile.querySelector('[data-add]');
        const label = node.placeholder ? 'Unknown' : node.name;
        if (add) add.setAttribute('aria-label', label + ', rank ' + displayRank(node, plan) + ', ' + state);
        const q = treeSearch.trim().toLowerCase();
        tile.classList.toggle('match', !!q && !node.placeholder && label.toLowerCase().includes(q));
      }
      const matches = searchPerks(data, treeSearch);
      const others = matches.filter(match => match.tree.id !== treeId);
      const results = $('treeSearchResults');
      const resultHtml = !treeSearch.trim() ? '' : !matches.length ? 'No perks match that search.' :
        others.length ? '<span>Found in</span>' + others.map(match =>
          '<button type="button" data-search-tree="' + match.tree.id + '">' + escapeHtml(match.tree.name + ': ' + match.nodes.map(node => node.name).join(', ')) + '</button>'
        ).join('') : '';
      if (results.innerHTML !== resultHtml) results.innerHTML = resultHtml;
      results.hidden = !resultHtml;
      if (!applied) applied = clonePlan(plan);
      $('applyChanges').disabled = perkKey(plan) === perkKey(applied);
      renderChallenges();
      if (selectedId && pane === 'tree') showPerk(selectedId);
      else if ($('legacyTip').classList.contains('active') || choicesOpen) hideTip();
      requestAnimationFrame(() => { placeNodes(); drawArrows(); });
    }

    function perkKey(value) {
      return JSON.stringify([value.ranks, value.choices]);
    }

    function commit(next, message) {
      plan = next;
      saveChecklist(plan);
      writeUrl(plan);
      render();
      if (message) status(message);
    }

    $('applyChanges').onclick = () => {
      applied = clonePlan(plan);
      writeUrl(plan);
      render();
      status('Changes applied.');
    };

    function learnNode(id) {
      const node = nodeMap(data).get(String(id)).node;
      selectedId = String(id);
      if (node.placeholder) {
        showPerk(id);
        status(node.text);
        return;
      }
      if (node.choice) {
        tipPinned = true;
        if (canChoose(node)) {
          showChoices(node, true);
          showPerk(id);
          status('Select one Talented starting level.');
        } else {
          hideChoices();
          showPerk(id);
          status(lockReason(data, plan, node) || 'Talented cannot be learned yet.');
        }
        return;
      }
      hideChoices();
      const next = addRank(data, plan, id);
      commit(next, spentPoints(next) > spentPoints(plan) ? node.name + ' rank learned.' : (lockReason(data, plan, node) || node.name + ' is already at maximum rank.'));
    }

    function unlearnNode(id) {
      const node = nodeMap(data).get(String(id)).node;
      selectedId = String(id);
      hideChoices();
      const next = refundRank(data, plan, id);
      const removed = spentPoints(next) < spentPoints(plan);
      commit(next, removed ? node.name + ' rank unlearned.' : (nodeRank(plan, node.id) ? 'That rank cannot be removed without breaking a later perk.' : node.name + ' has no rank to remove.'));
    }

    mountChrome();
    mountTree();

    document.querySelector('.legacy-tabs').addEventListener('click', event => {
      const tab = event.target.closest('[data-pane]');
      if (!tab) return;
      pane = tab.dataset.pane;
      hideTip();
      render();
    });

    $('treePick').addEventListener('click', event => {
      const button = event.target.closest('[data-tree]');
      if (!button || button.dataset.tree === treeId) return;
      treeId = button.dataset.tree;
      hideTip();
      mountTree();
      render();
      status(currentTree().name + ' tree.');
    });

    $('treeNodes').addEventListener('click', event => {
      const add = event.target.closest('[data-add]');
      if (!add) return;
      if (compactTree()) {
        selectedId = add.dataset.add;
        tipPinned = true;
        const node = nodeMap(data).get(String(selectedId)).node;
        if (canChoose(node)) showChoices(node, false);
        else hideChoices();
        showPerk(selectedId);
        requestAnimationFrame(revealSelectedNode);
        return;
      }
      learnNode(add.dataset.add);
    });

    $('treeBoard').addEventListener('contextmenu', event => {
      const tile = event.target.closest('[data-node]');
      if (!tile) return;
      event.preventDefault();
      unlearnNode(tile.dataset.node);
    });

    $('treeNodes').addEventListener('focusin', event => {
      const add = event.target.closest('[data-add]');
      if (!add) return;
      if (compactTree() && !keyboardFocus) return;
      selectedId = add.dataset.add;
      tipPinned = false;
      showPerk(selectedId);
    });

    $('treeNodes').addEventListener('focusout', event => {
      const next = event.relatedTarget;
      if (next && (next.closest('#legacyTip') || next.closest('#choicePop') || next.closest('[data-add]'))) return;
      scheduleHideTip();
    });

    $('treeNodes').addEventListener('mouseover', event => {
      if (!window.matchMedia('(hover: hover)').matches || compactTree()) return;
      const tile = event.target.closest('[data-node]');
      if (!tile) return;
      window.clearTimeout(tipHideTimer);
      selectedId = tile.dataset.node;
      tipPinned = false;
      showPerk(selectedId);
    });

    $('treeBoard').addEventListener('mouseleave', scheduleHideTip);
    $('legacyTip').addEventListener('mouseenter', () => window.clearTimeout(tipHideTimer));
    $('legacyTip').addEventListener('mouseleave', scheduleHideTip);
    $('choicePop').addEventListener('mouseenter', () => window.clearTimeout(tipHideTimer));
    $('choicePop').addEventListener('mouseleave', scheduleHideTip);

    document.addEventListener('keydown', event => {
      if (event.key === 'Tab') keyboardFocus = true;
      if (event.key === 'Escape' && ($('legacyTip').classList.contains('active') || choicesOpen)) {
        const back = selectedId;
        hideTip();
        const add = back && document.querySelector('[data-add="' + back + '"]');
        if (add) add.focus();
      }
    });
    document.addEventListener('pointerdown', () => { keyboardFocus = false; });

    $('treeNodes').addEventListener('keydown', event => {
      const add = event.target.closest('[data-add]');
      if (!add) return;
      if ((event.key === 'Enter' && event.shiftKey) || event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        unlearnNode(add.dataset.add);
      }
    });

    function pickChoice(event) {
      const button = event.target.closest('[data-choice]');
      if (!button) return;
      const next = addRank(data, plan, '110298', Number(button.dataset.choice));
      hideChoices();
      tipPinned = compactTree();
      selectedId = '110298';
      commit(next, spentPoints(next) >= spentPoints(plan) && next.choices['110298'] ? 'Talented choice selected.' : 'That Talented choice cannot be learned yet.');
      if (!compactTree()) {
        const add = document.querySelector('[data-add="110298"]');
        if (add) add.focus();
      }
    }
    $('choicePop').addEventListener('click', pickChoice);
    $('tipChoices').addEventListener('click', pickChoice);

    $('tipLearn').onclick = () => {
      const id = $('tipLearn').dataset.learn;
      if (id) learnNode(id);
    };
    $('tipRemove').onclick = () => {
      const id = $('tipRemove').dataset.remove;
      if (id) unlearnNode(id);
    };
    $('tipClose').onclick = () => {
      hideTip();
    };

    $('limitEarned').onchange = () => {
      const next = clonePlan(plan);
      next.limitToEarned = $('limitEarned').checked;
      commit(next, next.limitToEarned
        ? 'Spending is limited to the ' + spendLimit(data, next) + ' points earned from checked challenges.'
        : 'Plan mode: you can spend up to ' + data.spendCap + ' points without ticking challenges.');
    };

    $('resetTree').onclick = () => {
      hideChoices();
      commit(resetTree(data, plan, treeId), currentTree().name + ' tree reset.');
    };

    $('catList').addEventListener('click', event => {
      const button = event.target.closest('[data-cat]');
      if (!button) return;
      if (!button.dataset.group && button.dataset.cat === categoryId && !groupName && button.querySelector('.cat-mark')) {
        if (collapsedCats.has(categoryId)) collapsedCats.delete(categoryId);
        else collapsedCats.add(categoryId);
      } else if (!button.dataset.group) collapsedCats.delete(button.dataset.cat);
      categoryId = button.dataset.cat;
      groupName = button.dataset.group || '';
      searchText = '';
      $('challengeSearch').value = '';
      $('challengeSide').classList.remove('open');
      $('catToggle').setAttribute('aria-expanded', 'false');
      renderChallenges();
    });
    $('catToggle').onclick = () => {
      const open = !$('challengeSide').classList.contains('open');
      $('challengeSide').classList.toggle('open', open);
      $('catToggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    $('challengeSearch').addEventListener('input', event => {
      searchText = event.target.value;
      renderChallenges();
    });
    $('challengeFilter').addEventListener('change', event => {
      challengeFilter = event.target.value;
      renderChallenges();
    });
    function onTreeSearch(event) {
      treeSearch = event.target.value;
      if ($('treeSearch').value !== treeSearch) $('treeSearch').value = treeSearch;
      if ($('treeSearchMobile').value !== treeSearch) $('treeSearchMobile').value = treeSearch;
      selectSearchTree(searchTree(data, treeId, treeSearch));
    }
    function selectSearchTree(id) {
      if (id !== treeId) {
        treeId = id;
        hideTip();
        mountTree();
      }
      render();
    }
    $('treeSearchResults').addEventListener('click', event => {
      const button = event.target.closest('[data-search-tree]');
      if (!button) return;
      selectSearchTree(button.dataset.searchTree);
      document.querySelector('.perk-node.match .perk-add').focus();
    });
    $('treeSearch').addEventListener('input', onTreeSearch);
    $('treeSearchMobile').addEventListener('input', onTreeSearch);

    function setChallenge(id, checked) {
      const next = toggleChallenge(data, plan, id, checked);
      commit(next, checked ? 'Challenge checked. ' + earnedPoints(next) + ' points earned.' :
        ('Challenge cleared. ' + earnedPoints(next) + ' points earned.'));
    }

    $('challengeDetail').addEventListener('change', event => {
      const box = event.target.closest('[data-challenge]');
      if (!box) return;
      setChallenge(box.dataset.challenge, box.checked);
    });
    $('challengeDetail').addEventListener('click', event => {
      if (event.target.closest('input, label')) return;
      const card = event.target.closest('.challenge-card');
      if (!card) return;
      const box = card.querySelector('[data-challenge]');
      if (box) setChallenge(box.dataset.challenge, !box.checked);
    });

    $('copyShare').onclick = async () => {
      const url = $('shareUrl').value;
      try {
        await navigator.clipboard.writeText(url);
        status('Share link copied.');
      } catch (err) {
        $('shareUrl').hidden = false;
        $('shareUrl').select();
        status('Copy the selected share link.');
      }
    };
    $('resetAll').onclick = () => {
      clearChecklistStore();
      hideChoices();
      applied = null;
      commit(emptyPlan(data), 'Checklist and planner reset.');
    };
    $('clearSaved').onclick = () => {
      clearChecklistStore();
      const next = clonePlan(plan);
      next.checked = [];
      commit(next, 'Saved checklist cleared.');
    };

    let pressTimer = 0;
    let pressedId = '';
    let longPressed = false;
    $('treeNodes').addEventListener('pointerdown', event => {
      const add = event.target.closest('[data-add]');
      if (!add || event.pointerType === 'mouse' || compactTree()) return;
      pressedId = add.dataset.add;
      longPressed = false;
      pressTimer = window.setTimeout(() => {
        longPressed = true;
        unlearnNode(pressedId);
      }, 550);
    });
    function clearPress() {
      if (pressTimer) window.clearTimeout(pressTimer);
      pressTimer = 0;
    }
    $('treeNodes').addEventListener('pointerup', clearPress);
    $('treeNodes').addEventListener('pointercancel', clearPress);
    $('treeNodes').addEventListener('click', event => {
      if (!longPressed) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      longPressed = false;
    }, true);

    window.addEventListener('resize', () => { placeNodes(); drawArrows(); });

    $('treeSearchMobile').hidden = !compactTree();
    render();
    writeUrl(plan);
    $('loading').hidden = true;
    $('app').hidden = false;
  }

  start().catch(err => {
    $('loading').textContent = err.message || 'Could not load Legacy data.';
  });
}
