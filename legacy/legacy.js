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
  return { checked: [], ranks, choices };
}

function clonePlan(plan) {
  return {
    checked: plan.checked.slice(),
    ranks: { ...plan.ranks },
    choices: { ...plan.choices }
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
  return Math.min(data.spendCap, earnedPoints(plan));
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

function refundRank(data, plan, nodeId) {
  const found = nodeMap(data).get(String(nodeId));
  if (!found || found.node.placeholder) return clonePlan(plan);
  const next = clonePlan(plan);
  const node = found.node;
  const current = nodeRank(next, node.id);
  if (current <= 0) return next;
  if (node.choice || current === 1) clearNode(next, node);
  else next.ranks[node.id] = current - 1;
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
  return clampSpent(data, next);
}

function toggleChallenge(data, plan, id, on) {
  const checked = new Set(plan.checked.map(String));
  if (on) checked.add(String(id));
  else checked.delete(String(id));
  return setChecked(data, plan, [...checked]);
}

function clampSpent(data, plan) {
  const next = clonePlan(plan);
  const order = perkNodes(data).slice().reverse();
  while (spentPoints(next) > spendLimit(data, next)) {
    const node = order.find(n => nodeRank(next, n.id) > 0);
    if (!node) break;
    const reduced = refundRank(data, next, node.id);
    next.ranks = reduced.ranks;
    next.choices = reduced.choices;
  }
  return next;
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
    spendLimit, canAddRank, addRank, refundRank, resetTree, setChecked, toggleChallenge,
    encodeShare, decodeShare, rankText, clampSpent
  };
}

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const status = text => { $('status').textContent = text; };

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
    const url = location.pathname + (query ? '?' + query : '');
    history.replaceState(null, '', url);
  }

  function render(data, plan) {
    $('earned').textContent = String(earnedPoints(plan));
    $('spent').textContent = String(spentPoints(plan));
    $('limit').textContent = String(spendLimit(data, plan));
    $('shareUrl').value = location.origin + location.pathname + (encodeShare(plan) ? '?' + encodeShare(plan) : '');

    for (const box of document.querySelectorAll('[data-challenge]')) {
      box.checked = plan.checked.includes(box.dataset.challenge);
    }
    for (const tree of data.trees) {
      const spent = treeSpent(data, plan, tree.id);
      const label = document.querySelector('[data-tree-spent="' + tree.id + '"]');
      if (label) label.textContent = spent + ' spent in this tree';
      for (const node of tree.nodes) {
        const card = document.querySelector('[data-node="' + node.id + '"]');
        if (!card) continue;
        const rank = nodeRank(plan, node.id);
        const rankEl = card.querySelector('[data-rank]');
        if (rankEl) rankEl.textContent = node.placeholder ? 'Unavailable' : (rank + ' / ' + node.maxRanks);
        const textEl = card.querySelector('[data-text]');
        if (textEl) textEl.textContent = rankText(node, plan);
        const add = card.querySelector('[data-add]');
        const refund = card.querySelector('[data-refund]');
        if (add) add.disabled = node.choice ? false : !canAddRank(data, plan, node.id);
        if (refund) refund.disabled = rank === 0;
        if (node.choice) {
          for (const input of card.querySelectorAll('[data-choice]')) {
            input.checked = Number(input.dataset.choice) === (plan.choices[node.id] || 0);
            input.disabled = rank === 0 && !canAddRank(data, plan, node.id, Number(input.dataset.choice));
          }
        }
        const locked = rank === 0 && !node.placeholder && (!meetsGateSafe(data, plan, node) || !meetsPrereqSafe(data, plan, node));
        card.classList.toggle('locked', locked);
        const lock = card.querySelector('[data-lock]');
        if (lock) {
          if (node.placeholder) lock.textContent = 'To be added in a future update.';
          else if (locked && node.gate && treeSpent(data, plan, tree.id) < node.gate) lock.textContent = 'Requires ' + node.gate + ' points spent in this tree.';
          else if (locked && node.requires) lock.textContent = 'Requires the previous perk at maximum rank.';
          else if (node.gate || node.requires) {
            const req = [];
            if (node.gate) req.push(node.gate + ' points spent in this tree');
            if (node.requires) req.push('the previous perk at maximum rank');
            lock.textContent = 'Requires ' + req.join(' and ') + '.';
          } else lock.textContent = '';
        }
      }
    }
  }

  function meetsGateSafe(data, plan, node) {
    const found = nodeMap(data).get(String(node.id));
    return treeSpent(data, plan, found.tree.id) >= (node.gate || 0);
  }
  function meetsPrereqSafe(data, plan, node) {
    if (!node.requires) return true;
    const found = nodeMap(data).get(String(node.requires));
    return nodeRank(plan, found.node.id) >= found.node.maxRanks;
  }

  function challengeMarkup(data) {
    return data.categories.map(cat => {
      const items = data.challenges.filter(c => c.category === cat.id);
      const groups = [];
      for (const item of items) {
        const key = item.group || '';
        let group = groups.find(g => g.key === key);
        if (!group) {
          group = { key, items: [] };
          groups.push(group);
        }
        group.items.push(item);
      }
      const body = groups.map(group => {
        const heading = group.key ? '<h3>' + group.key + '</h3>' : '';
        const list = group.items.map(item => (
          '<label class="challenge"><input type="checkbox" data-challenge="' + item.id + '"> <span><strong>' +
          item.title + '</strong><small>' + item.requirement + '</small></span></label>'
        )).join('');
        return heading + '<div class="challenge-list">' + list + '</div>';
      }).join('');
      return '<section class="box challenge-group" aria-labelledby="cat-' + cat.id + '"><div class="kicker">' +
        cat.count + ' challenges</div><h2 id="cat-' + cat.id + '">' + cat.name + '</h2>' + body + '</section>';
    }).join('');
  }

  function perkMarkup(data) {
    return data.trees.map(tree => {
      const nodes = tree.nodes.map(node => {
        if (node.placeholder) {
          return '<article class="perk placeholder" data-node="' + node.id + '"><h3>Future perk</h3><p data-text>' +
            node.text + '</p></article>';
        }
        const choice = node.choice ? '<fieldset class="choices"><legend>Choose one starting level</legend>' +
          node.choices.map((entry, i) => '<label><input type="radio" name="talented" data-choice="' + (i + 1) +
            '"> Level ' + entry.startLevel + '</label>').join('') + '</fieldset>' : '';
        const addButton = node.choice ? '' : '<button type="button" data-add="' + node.id + '">Add rank</button>';
        const icon = node.icon ? '<img class="perk-icon" src="' + node.icon + '" alt="" width="36" height="36">' : '';
        return '<article class="perk" data-node="' + node.id + '"><div class="perk-head">' + icon + '<h3>' + node.name +
          '</h3><span data-rank>0 / ' + node.maxRanks + '</span></div><p data-text>' + rankText(node, emptyPlan(data)) +
          '</p><p class="muted" data-lock></p>' + choice +
          '<div class="hero-actions">' + addButton +
          '<button type="button" data-refund="' + node.id + '">Refund rank</button></div></article>';
      }).join('');
      return '<section class="box tree" aria-labelledby="tree-' + tree.id + '"><div class="tree-head"><h2 id="tree-' +
        tree.id + '">' + tree.name + '</h2><button type="button" data-reset-tree="' + tree.id + '">Reset tree</button></div>' +
        '<p class="muted" data-tree-spent="' + tree.id + '">0 spent in this tree</p>' + nodes + '</section>';
    }).join('');
  }

  async function start() {
    const data = await fetch('data.json').then(r => {
      if (!r.ok) throw new Error('Could not load Legacy data');
      return r.json();
    });
    $('build').textContent = data.product + ' ' + data.build;
    $('challenges').innerHTML = challengeMarkup(data);
    $('trees').innerHTML = perkMarkup(data);
    $('rewards').innerHTML = data.rewards.map(row => '<li><strong>Level ' + row.level + '</strong> ' + row.name + '</li>').join('');

    let plan = emptyPlan(data);
    const shared = location.search.includes('c=') || location.search.includes('p=');
    if (shared) plan = decodeShare(data, location.search);
    else plan = setChecked(data, plan, loadChecklist());

    function commit(next, message) {
      plan = next;
      saveChecklist(plan);
      writeUrl(plan);
      render(data, plan);
      if (message) status(message);
    }

    $('challenges').addEventListener('change', event => {
      const box = event.target.closest('[data-challenge]');
      if (!box) return;
      const next = toggleChallenge(data, plan, box.dataset.challenge, box.checked);
      const dropped = spentPoints(plan) - spentPoints(next);
      commit(next, box.checked ? 'Challenge checked. ' + earnedPoints(next) + ' points earned.' :
        ('Challenge cleared. ' + earnedPoints(next) + ' points earned.' + (dropped ? ' Spent ranks were reduced to stay within earned points.' : '')));
    });

    $('trees').addEventListener('click', event => {
      const add = event.target.closest('[data-add]');
      const refund = event.target.closest('[data-refund]');
      const reset = event.target.closest('[data-reset-tree]');
      if (add) {
        const id = add.dataset.add;
        const node = nodeMap(data).get(id).node;
        if (node.choice) {
          status('Choose one Talented starting level.');
          return;
        }
        const next = addRank(data, plan, id);
        commit(next, spentPoints(next) === spentPoints(plan) ? 'That rank cannot be added yet.' : 'Rank added.');
      } else if (refund) {
        const before = spentPoints(plan);
        const next = refundRank(data, plan, refund.dataset.refund);
        const lost = before - spentPoints(next);
        commit(next, lost > 1 ? 'Rank refunded. Dependent perks that no longer meet their requirements were also refunded.' : 'Rank refunded.');
      } else if (reset) {
        commit(resetTree(data, plan, reset.dataset.resetTree), 'Tree reset.');
      }
    });

    $('trees').addEventListener('change', event => {
      const input = event.target.closest('[data-choice]');
      if (!input) return;
      const next = addRank(data, plan, '110298', Number(input.dataset.choice));
      commit(next, 'Talented choice selected.');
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
      commit(emptyPlan(data), 'Checklist and planner reset.');
    };
    $('clearSaved').onclick = () => {
      clearChecklistStore();
      const next = clonePlan(plan);
      next.checked = [];
      commit(clampSpent(data, next), 'Saved checklist cleared.');
    };

    render(data, plan);
    writeUrl(plan);
    $('loading').hidden = true;
    $('app').hidden = false;
  }

  start().catch(err => {
    $('loading').textContent = err.message || 'Could not load Legacy data.';
  });
}
