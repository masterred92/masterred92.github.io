'use strict';

function classById(data, classId) {
  return data.classes.find(entry => entry.id === classId) || data.classes[0];
}

function classTalents(cls) {
  return cls.trees.flatMap(tree => tree.talents);
}

function talentMap(cls) {
  const map = new Map();
  for (const tree of cls.trees) {
    for (const talent of tree.talents) map.set(String(talent.id), { tree, talent });
  }
  return map;
}

function emptyPlan(data, classId) {
  const cls = classById(data, classId || data.classes[0].id);
  const ranks = {};
  for (const talent of classTalents(cls)) ranks[talent.id] = 0;
  return { classId: cls.id, ranks };
}

function clonePlan(plan) {
  return { classId: plan.classId, ranks: { ...plan.ranks } };
}

function talentRank(plan, talentId) {
  return plan.ranks[talentId] || 0;
}

function spentPoints(plan) {
  return Object.values(plan.ranks).reduce((sum, n) => sum + (n || 0), 0);
}

function treeSpent(cls, plan, treeName) {
  const tree = cls.trees.find(entry => entry.name === treeName);
  if (!tree) return 0;
  return tree.talents.reduce((sum, talent) => sum + talentRank(plan, talent.id), 0);
}

function pointsLeft(data, plan) {
  return data.maxPoints - spentPoints(plan);
}

function requiredLevel(data, plan) {
  const spent = spentPoints(plan);
  if (!spent) return data.firstLevel;
  return data.firstLevel + spent - 1;
}

function tierRequirement(data, talent) {
  return (talent.row || 0) * data.pointsPerTier;
}

function meetsTier(data, cls, plan, talent) {
  const found = talentMap(cls).get(String(talent.id));
  if (!found) return false;
  return treeSpent(cls, plan, found.tree.name) >= tierRequirement(data, talent);
}

function meetsPrerequisite(cls, plan, talent) {
  if (!talent.requires) return true;
  const found = talentMap(cls).get(String(talent.requires));
  if (!found) return false;
  return talentRank(plan, found.talent.id) >= found.talent.maxRanks;
}

function planIsValid(data, plan) {
  const cls = classById(data, plan.classId);
  if (spentPoints(plan) > data.maxPoints) return false;
  for (const talent of classTalents(cls)) {
    const rank = talentRank(plan, talent.id);
    if (rank < 0 || rank > talent.maxRanks) return false;
    if (!rank) continue;
    if (!meetsTier(data, cls, plan, talent)) return false;
    if (!meetsPrerequisite(cls, plan, talent)) return false;
  }
  return true;
}

function canAddRank(data, plan, talentId) {
  const cls = classById(data, plan.classId);
  const found = talentMap(cls).get(String(talentId));
  if (!found) return false;
  const talent = found.talent;
  const current = talentRank(plan, talent.id);
  if (current >= talent.maxRanks) return false;
  if (spentPoints(plan) >= data.maxPoints) return false;
  if (current === 0) {
    if (!meetsTier(data, cls, plan, talent)) return false;
    if (!meetsPrerequisite(cls, plan, talent)) return false;
  }
  return true;
}

function addRank(data, plan, talentId) {
  if (!canAddRank(data, plan, talentId)) return clonePlan(plan);
  const next = clonePlan(plan);
  next.ranks[talentId] = talentRank(next, talentId) + 1;
  return next;
}

function canRemoveRank(data, plan, talentId) {
  const cls = classById(data, plan.classId);
  const found = talentMap(cls).get(String(talentId));
  if (!found) return false;
  if (talentRank(plan, talentId) <= 0) return false;
  const next = clonePlan(plan);
  next.ranks[talentId] = talentRank(next, talentId) - 1;
  return planIsValid(data, next);
}

function removeRank(data, plan, talentId) {
  if (!canRemoveRank(data, plan, talentId)) return clonePlan(plan);
  const next = clonePlan(plan);
  next.ranks[talentId] = talentRank(next, talentId) - 1;
  return next;
}

function resetTree(data, plan, treeName) {
  const cls = classById(data, plan.classId);
  const tree = cls.trees.find(entry => entry.name === treeName);
  const next = clonePlan(plan);
  if (!tree) return next;
  for (const talent of tree.talents) next.ranks[talent.id] = 0;
  return next;
}

function resetAll(data, plan) {
  return emptyPlan(data, plan.classId);
}

function talentState(data, plan, talent) {
  const cls = classById(data, plan.classId);
  const rank = talentRank(plan, talent.id);
  if (rank >= talent.maxRanks) return 'maxed';
  if (rank > 0) return 'available';
  if (!meetsTier(data, cls, plan, talent) || !meetsPrerequisite(cls, plan, talent)) return 'locked';
  if (spentPoints(plan) >= data.maxPoints) return 'locked';
  return 'available';
}

function rankText(talent, rank) {
  if (!rank) return talent.ranks[0];
  return talent.ranks[Math.min(rank, talent.maxRanks) - 1];
}

function encodeShare(data, plan) {
  const cls = classById(data, plan.classId);
  const params = new URLSearchParams();
  params.set('class', cls.id);
  const digits = classTalents(cls).map(talent => String(talentRank(plan, talent.id))).join('');
  if (/[1-9]/.test(digits)) params.set('ranks', digits);
  return params.toString();
}

function decodeShare(data, search) {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const requested = (params.get('class') || '').toLowerCase();
  const cls = data.classes.find(entry => entry.id === requested) || data.classes[0];
  const plan = emptyPlan(data, cls.id);
  const packed = params.get('ranks') || '';
  const talents = classTalents(cls);
  if (packed && packed.length === talents.length && /^[0-9]+$/.test(packed)) {
    talents.forEach((talent, index) => {
      const rank = Number(packed[index]);
      plan.ranks[talent.id] = Math.min(Math.max(rank, 0), talent.maxRanks);
    });
  }
  if (!planIsValid(data, plan)) return emptyPlan(data, cls.id);
  return plan;
}

function lockReason(data, plan, talent) {
  const cls = classById(data, plan.classId);
  const found = talentMap(cls).get(String(talent.id));
  const reasons = [];
  const need = tierRequirement(data, talent);
  if (need && treeSpent(cls, plan, found.tree.name) < need) {
    reasons.push('Requires ' + need + ' points in ' + found.tree.name + ' Talents');
  }
  if (talent.requires) {
    const req = talentMap(cls).get(String(talent.requires));
    if (req && talentRank(plan, req.talent.id) < req.talent.maxRanks) {
      const points = req.talent.maxRanks;
      reasons.push('Requires ' + points + (points === 1 ? ' point in ' : ' points in ') + req.talent.name);
    }
  }
  if (spentPoints(plan) >= data.maxPoints && talentRank(plan, talent.id) < talent.maxRanks) {
    reasons.push('Requires a free talent point');
  }
  return reasons.join('. ') + (reasons.length ? '.' : '');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    classById, classTalents, emptyPlan, spentPoints, treeSpent, pointsLeft, requiredLevel,
    canAddRank, addRank, canRemoveRank, removeRank, resetTree, resetAll, talentState,
    rankText, encodeShare, decodeShare, planIsValid, meetsTier, meetsPrerequisite, lockReason
  };
}

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const status = text => { $('status').textContent = text; };

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function writeUrl(data, plan) {
    const query = encodeShare(data, plan);
    history.replaceState(null, '', location.pathname + (query ? '?' + query : ''));
  }

  function shareUrl(data, plan) {
    const query = encodeShare(data, plan);
    return location.origin + location.pathname + (query ? '?' + query : '');
  }

  function drawArrows(cls, plan) {
    for (const tree of cls.trees) {
      const board = document.querySelector('[data-tree-board="' + tree.name + '"]');
      const svg = board && board.querySelector('svg');
      if (!board || !svg) continue;
      const box = board.getBoundingClientRect();
      svg.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height);
      svg.setAttribute('width', String(box.width));
      svg.setAttribute('height', String(box.height));
      const parts = [];
      for (const talent of tree.talents) {
        if (!talent.requires) continue;
        const from = board.querySelector('[data-talent="' + talent.requires + '"] .talent-icon');
        const to = board.querySelector('[data-talent="' + talent.id + '"] .talent-icon');
        if (!from || !to) continue;
        const a = from.getBoundingClientRect();
        const b = to.getBoundingClientRect();
        const req = talentMap(cls).get(String(talent.requires));
        const lit = req && talentRank(plan, req.talent.id) >= req.talent.maxRanks;
        const stroke = lit ? '#f0d060' : '#6a6458';
        let d;
        if (Math.abs(a.top - b.top) < 8) {
          const sx = a.right - box.left;
          const ex = b.left - box.left;
          const y = a.top + a.height / 2 - box.top;
          d = 'M' + sx + ' ' + y + ' H' + ex;
        } else {
          const x1 = a.left + a.width / 2 - box.left;
          const y1 = a.bottom - box.top;
          const x2 = b.left + b.width / 2 - box.left;
          const y2 = b.top - box.top;
          const mid = (y1 + y2) / 2;
          d = 'M' + x1 + ' ' + y1 + ' V' + mid + ' H' + x2 + ' V' + y2;
        }
        parts.push('<path d="' + d + '" stroke="' + stroke + '" />');
      }
      svg.innerHTML = parts.join('');
    }
  }

  function placeTip(anchor) {
    const tip = $('talentTip');
    if (window.matchMedia('(max-width: 980px)').matches || !anchor) {
      tip.style.left = '';
      tip.style.top = '';
      tip.style.right = '';
      return;
    }
    const box = anchor.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 16);
    let left = box.right + 12;
    if (left + width > window.innerWidth - 8) left = Math.max(8, box.left - width - 12);
    let top = box.top;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
    tip.style.right = 'auto';
    const tipBox = tip.getBoundingClientRect();
    if (tipBox.bottom > window.innerHeight - 8) {
      tip.style.top = Math.max(8, window.innerHeight - tipBox.height - 8) + 'px';
    }
  }

  function showTalent(data, plan, talentId) {
    const cls = classById(data, plan.classId);
    const found = talentMap(cls).get(String(talentId));
    if (!found) return;
    const talent = found.talent;
    const rank = talentRank(plan, talent.id);
    const shown = rank || 1;
    $('tipName').textContent = talent.name;
    $('tipRank').textContent = 'Rank ' + shown + '/' + talent.maxRanks;
    $('tipText').textContent = rankText(talent, shown);
    const next = $('tipNext');
    if (rank > 0 && rank < talent.maxRanks) {
      next.hidden = false;
      next.innerHTML = '<strong>Next rank:</strong> ' + escapeHtml(talent.ranks[rank]);
    } else {
      next.hidden = true;
      next.textContent = '';
    }
    const notes = [];
    if (talent.unconfirmed) notes.push('Unconfirmed.');
    if (talent.note) notes.push(talent.note);
    $('tipNote').textContent = notes.join(' ');
    $('tipNote').hidden = !notes.length;
    const lock = lockReason(data, plan, talent);
    const req = $('tipReq');
    if (lock && (talentState(data, plan, talent) === 'locked' || !canAddRank(data, plan, talent.id))) {
      req.hidden = false;
      req.textContent = lock;
    } else {
      req.hidden = true;
      req.textContent = '';
    }
    $('tipRemove').disabled = !canRemoveRank(data, plan, talent.id);
    $('tipRemove').dataset.remove = talent.id;
    $('talentTip').classList.add('active');
    $('talentTip').scrollTop = 0;
    for (const previous of document.querySelectorAll('[data-add][aria-describedby]')) previous.removeAttribute('aria-describedby');
    const add = document.querySelector('[data-add="' + talent.id + '"]');
    add.setAttribute('aria-describedby', 'tipText tipNote tipReq');
    placeTip(add);
  }

  function render(data, plan, selectedId) {
    const cls = classById(data, plan.classId);
    const focused = document.activeElement;
    $('pointsLeft').textContent = String(pointsLeft(data, plan));
    $('pointsSpent').textContent = String(spentPoints(plan));
    $('requiredLevel').textContent = String(requiredLevel(data, plan));
    $('shareUrl').value = shareUrl(data, plan);
    $('className').textContent = cls.name;
    $('frameClass').textContent = cls.name;
    $('framePoints').textContent = String(pointsLeft(data, plan));
    for (const button of document.querySelectorAll('[data-class]')) {
      const on = button.dataset.class === cls.id;
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.classList.toggle('primary', on);
    }
    for (const tree of cls.trees) {
      const spent = treeSpent(cls, plan, tree.name);
      const label = document.querySelector('[data-tree-spent="' + tree.name + '"]');
      if (label) label.textContent = String(spent);
      for (const talent of tree.talents) {
        const tile = document.querySelector('[data-talent="' + talent.id + '"]');
        if (!tile) continue;
        const rank = talentRank(plan, talent.id);
        const state = talentState(data, plan, talent);
        tile.classList.toggle('locked', state === 'locked');
        tile.classList.toggle('available', state === 'available');
        tile.classList.toggle('maxed', state === 'maxed');
        tile.classList.toggle('partial', rank > 0 && rank < talent.maxRanks);
        const rankEl = tile.querySelector('[data-rank]');
        if (rankEl) rankEl.textContent = rank + '/' + talent.maxRanks;
        const add = tile.querySelector('[data-add]');
        if (add) {
          add.setAttribute('aria-label', talent.name + ', rank ' + rank + ' of ' + talent.maxRanks + ', ' + state +
            (talent.unconfirmed ? ', unconfirmed' : ''));
        }
        const remove = tile.querySelector('[data-remove]');
        if (remove) remove.disabled = !canRemoveRank(data, plan, talent.id);
      }
    }
    if (selectedId) showTalent(data, plan, selectedId);
    if (focused && focused.disabled && focused.dataset.remove) {
      document.querySelector('[data-add="' + focused.dataset.remove + '"]').focus({preventScroll: true});
    }
    requestAnimationFrame(() => drawArrows(cls, plan));
  }

  function revealTalent(selectedId) {
    if (!selectedId || !$('talentTip').classList.contains('active')) return;
    const tile = document.querySelector('[data-talent="' + selectedId + '"]');
    if (!tile) return;
    if (!window.matchMedia('(max-width: 980px)').matches) return;
    const overlap = tile.getBoundingClientRect().bottom - $('talentTip').getBoundingClientRect().top + 8;
    if (overlap > 8) window.scrollBy({top: overlap, behavior: 'instant'});
  }

  function treeMarkup(tree) {
    const tiles = tree.talents.map(talent => {
      const mark = talent.unconfirmed ? '<span class="talent-flag">Unconfirmed</span>' : '';
      return '<div class="talent locked" data-talent="' + talent.id + '" style="grid-column:' + (talent.col + 1) +
        ';grid-row:' + (talent.row + 1) + '"><button type="button" class="talent-add" data-add="' + talent.id +
        '"><img class="talent-icon" src="icons/' + escapeHtml(talent.icon) + '" alt="" width="40" height="40">' +
        '<span class="talent-rank" data-rank>0/' + talent.maxRanks + '</span>' + mark +
        '<span class="talent-name">' + escapeHtml(talent.name) + '</span></button>' +
        '<button type="button" class="talent-remove" data-remove="' + talent.id +
        '" aria-label="Remove rank from ' + escapeHtml(talent.name) + '">−</button></div>';
    }).join('');
    const slug = escapeHtml(tree.name).replace(/\s+/g, '-');
    return '<section class="talent-tree" aria-labelledby="tree-' + slug +
      '" style="background-image:url(backgrounds/' + escapeHtml(tree.background) + ')">' +
      '<div class="tree-head"><h2 id="tree-' + slug + '">' + escapeHtml(tree.name) +
      '</h2><span class="tree-points"><span data-tree-spent="' + escapeHtml(tree.name) + '">0</span> Points</span>' +
      '<button type="button" data-reset-tree="' + escapeHtml(tree.name) + '">Reset tree</button></div>' +
      '<div class="tree-board" data-tree-board="' + escapeHtml(tree.name) +
      '"><svg class="tree-arrows" aria-hidden="true"></svg><div class="tree-grid">' + tiles + '</div></div></section>';
  }

  async function start() {
    const data = await fetch('data.json').then(r => {
      if (!r.ok) throw new Error('Could not load talent data');
      return r.json();
    });
    $('build').textContent = data.product + ' ' + data.build;
    $('classPick').innerHTML = data.classes.map(cls =>
      '<button type="button" data-class="' + cls.id + '" aria-pressed="false">' + escapeHtml(cls.name) + '</button>'
    ).join('');

    let plan = decodeShare(data, location.search);
    let selectedId = '';

    function mountTrees() {
      const cls = classById(data, plan.classId);
      $('trees').innerHTML = cls.trees.map(treeMarkup).join('');
    }

    function commit(next, message) {
      const classChanged = next.classId !== plan.classId;
      plan = next;
      if (classChanged) {
        selectedId = '';
        mountTrees();
        $('tipName').textContent = 'Talent';
        $('tipRank').textContent = 'Select a talent to read its ranks.';
        $('tipText').textContent = '';
        $('tipNote').hidden = true;
        $('tipNext').hidden = true;
        $('tipReq').hidden = true;
        $('tipRemove').disabled = true;
        $('talentTip').classList.remove('active');
      }
      writeUrl(data, plan);
      render(data, plan, selectedId);
      if (message) status(message);
      revealTalent(selectedId);
    }

    mountTrees();

    $('classPick').addEventListener('click', event => {
      const button = event.target.closest('[data-class]');
      if (!button || button.dataset.class === plan.classId) return;
      commit(emptyPlan(data, button.dataset.class), button.textContent + ' talents loaded.');
    });

    $('trees').addEventListener('click', event => {
      const add = event.target.closest('[data-add]');
      const remove = event.target.closest('[data-remove]');
      const reset = event.target.closest('[data-reset-tree]');
      if (add) {
        selectedId = add.dataset.add;
        const talent = talentMap(classById(data, plan.classId)).get(selectedId).talent;
        const next = addRank(data, plan, selectedId);
        const added = spentPoints(next) > spentPoints(plan);
        commit(next, added ? talent.name + ' rank added.' : (lockReason(data, plan, talent) || talent.name + ' is already at maximum rank.'));
      } else if (remove) {
        selectedId = remove.dataset.remove;
        const talent = talentMap(classById(data, plan.classId)).get(selectedId).talent;
        const next = removeRank(data, plan, selectedId);
        commit(next, spentPoints(next) < spentPoints(plan) ? talent.name + ' rank removed.' : (talentRank(plan, talent.id) ? 'That rank cannot be removed without breaking a later talent.' : talent.name + ' has no rank to remove.'));
      } else if (reset) {
        commit(resetTree(data, plan, reset.dataset.resetTree), reset.dataset.resetTree + ' reset.');
      }
    });

    $('trees').addEventListener('contextmenu', event => {
      const tile = event.target.closest('[data-talent]');
      if (!tile) return;
      event.preventDefault();
      selectedId = tile.dataset.talent;
      const talent = talentMap(classById(data, plan.classId)).get(selectedId).talent;
      const next = removeRank(data, plan, selectedId);
      commit(next, spentPoints(next) < spentPoints(plan) ? talent.name + ' rank removed.' : (talentRank(plan, talent.id) ? 'That rank cannot be removed without breaking a later talent.' : talent.name + ' has no rank to remove.'));
    });

    $('trees').addEventListener('focusin', event => {
      const add = event.target.closest('[data-add]');
      if (!add) return;
      selectedId = add.dataset.add;
      showTalent(data, plan, selectedId);
      if (add.matches(':focus-visible')) revealTalent(selectedId);
    });

    $('trees').addEventListener('mouseover', event => {
      const tile = event.target.closest('[data-talent]');
      if (!tile) return;
      selectedId = tile.dataset.talent;
      showTalent(data, plan, selectedId);
    });

    $('trees').addEventListener('keydown', event => {
      const add = event.target.closest('[data-add]');
      if (!add) return;
      if (event.key === 'Delete' || event.key === 'Backspace' || event.key === '-') {
        event.preventDefault();
        selectedId = add.dataset.add;
        const talent = talentMap(classById(data, plan.classId)).get(selectedId).talent;
        const next = removeRank(data, plan, selectedId);
        commit(next, spentPoints(next) < spentPoints(plan) ? talent.name + ' rank removed.' : (talentRank(plan, talent.id) ? 'That rank cannot be removed without breaking a later talent.' : talent.name + ' has no rank to remove.'));
      }
    });

    $('tipRemove').onclick = () => {
      const id = $('tipRemove').dataset.remove;
      if (!id) return;
      selectedId = id;
      const talent = talentMap(classById(data, plan.classId)).get(id).talent;
      const next = removeRank(data, plan, id);
      commit(next, spentPoints(next) < spentPoints(plan) ? talent.name + ' rank removed.' : (talentRank(plan, talent.id) ? 'That rank cannot be removed without breaking a later talent.' : talent.name + ' has no rank to remove.'));
    };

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
    $('resetAll').onclick = () => commit(resetAll(data, plan), 'All talents reset.');

    let pressTimer = 0;
    let pressedId = '';
    let longPressed = false;
    $('trees').addEventListener('pointerdown', event => {
      const add = event.target.closest('[data-add]');
      if (!add || event.pointerType === 'mouse') return;
      pressedId = add.dataset.add;
      longPressed = false;
      pressTimer = window.setTimeout(() => {
        longPressed = true;
        selectedId = pressedId;
        const talent = talentMap(classById(data, plan.classId)).get(selectedId).talent;
        const next = removeRank(data, plan, selectedId);
        commit(next, spentPoints(next) < spentPoints(plan) ? talent.name + ' rank removed.' : (talentRank(plan, talent.id) ? 'That rank cannot be removed without breaking a later talent.' : talent.name + ' has no rank to remove.'));
      }, 550);
    });
    function clearPress() {
      if (pressTimer) window.clearTimeout(pressTimer);
      pressTimer = 0;
    }
    $('trees').addEventListener('pointerup', clearPress);
    $('trees').addEventListener('pointercancel', clearPress);
    $('trees').addEventListener('pointerleave', clearPress);
    $('trees').addEventListener('click', event => {
      if (!longPressed) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      longPressed = false;
    }, true);

    window.addEventListener('resize', () => drawArrows(classById(data, plan.classId), plan));

    render(data, plan, selectedId);
    writeUrl(data, plan);
    $('loading').hidden = true;
    $('app').hidden = false;
  }

  start().catch(err => {
    $('loading').textContent = err.message || 'Could not load talent data.';
  });
}
