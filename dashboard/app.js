// Token Launch Radar dashboard — plain JS, reads window.RADAR.
(function () {
  'use strict';

  var RADAR = window.RADAR;
  if (!RADAR) return;

  // ------------------------------------------------------------- fmt helpers

  function fmtUsd(v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    var abs = Math.abs(v);
    if (abs >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    if (abs >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + v.toFixed(0);
  }
  function fmtPct(v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    return v.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return '?';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return d + 'd';
  }
  function fmtMult(m) {
    return m.toFixed(2) + 'x';
  }
  function round4(x) {
    return Math.round(x * 10000) / 10000;
  }

  // -------------------------------------------------------------- state

  var state = { tab: 'pre', q: '', category: '', sortKey: 'rank', sortDir: 1 };
  function readHash() {
    var h = location.hash.replace(/^#/, '');
    var parts = h.split('&');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      if (kv[0] === 'q') state.q = decodeURIComponent(kv[1] || '');
      if (kv[0] === 'cat') state.category = decodeURIComponent(kv[1] || '');
      if (kv[0] === 'p') state.slug = decodeURIComponent(kv[1] || '');
    }
  }
  function writeHash() {
    var parts = [];
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    if (state.category) parts.push('cat=' + encodeURIComponent(state.category));
    if (state.slug) parts.push('p=' + encodeURIComponent(state.slug));
    location.hash = parts.join('&');
  }

  // ------------------------------------------------------------- filtering

  function rows() {
    return state.tab === 'live' ? RADAR.live : RADAR.rows;
  }
  function filtered() {
    var q = state.q.toLowerCase();
    return rows().filter(function (r) {
      if (state.category && r.category !== state.category) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }
  function maxImplied() {
    var m = 1;
    var rs = rows();
    for (var i = 0; i < rs.length; i++) if (rs[i].implied_value_usd > m) m = rs[i].implied_value_usd;
    return m;
  }

  // ------------------------------------------------------------- rendering

  var main = document.getElementById('board');

  function renderHeader() {
    var el = document.createElement('header');
    el.className = 'head';
    var brand = document.createElement('div');
    brand.className = 'brand';
    brand.textContent = 'Token Launch Radar';
    var date = document.createElement('div');
    date.className = 'snapshot-date';
    date.textContent = 'Snapshot ' + RADAR.as_of;
    var ver = document.createElement('div');
    ver.className = 'model-version';
    ver.textContent = 'Model ' + RADAR.model_version;
    el.appendChild(brand);
    el.appendChild(date);
    el.appendChild(ver);
    main.appendChild(el);
  }

  function renderLede() {
    var rowsN = RADAR.rows.length;
    var el = document.createElement('section');
    el.className = 'panel';
    var h = document.createElement('h1');
    h.textContent = 'Comparable-sales value board — ' + RADAR.watchlist_size + ' watchlist protocols, ranked';
    el.appendChild(h);
    var facts = document.createElement('div');
    facts.className = 'facts';
    var items = [
      ['Watchlist covered', RADAR.watchlist_size],
      ['Pre-token rows', rowsN],
      ['Market mcap/TVL median', fmtMult(RADAR.market_multiple)],
      ['Live tokens set aside', RADAR.live_size],
    ];
    for (var i = 0; i < items.length; i++) {
      var f = document.createElement('div');
      f.className = 'fact';
      var k = document.createElement('div');
      k.className = 'k';
      k.textContent = items[i][0];
      var v = document.createElement('div');
      v.className = 'v';
      v.textContent = String(items[i][1]);
      f.appendChild(k);
      f.appendChild(v);
      facts.appendChild(f);
    }
    el.appendChild(facts);
    main.appendChild(el);
  }

  var table;
  var tbody;

  function renderControls() {
    var el = document.createElement('section');
    el.className = 'controls';
    var input = document.createElement('input');
    input.type = 'search';
    input.placeholder = 'Search protocol or slug…';
    input.value = state.q;
    input.addEventListener('input', function () {
      state.q = input.value;
      writeHash();
      renderTable();
    });
    var select = document.createElement('select');
    var opt0 = document.createElement('option');
    opt0.value = '';
    opt0.textContent = 'All categories';
    select.appendChild(opt0);
    var cats = {};
    var rs = rows();
    for (var i = 0; i < rs.length; i++) if (rs[i].category) cats[rs[i].category] = true;
    Object.keys(cats).sort().forEach(function (c) {
      var o = document.createElement('option');
      o.value = c;
      o.textContent = c;
      select.appendChild(o);
    });
    select.value = state.category;
    select.addEventListener('change', function () {
      state.category = select.value;
      writeHash();
      renderTable();
    });
    var tabs = document.createElement('div');
    tabs.className = 'tabs';
    var bPre = document.createElement('button');
    bPre.textContent = 'Pre-token';
    var bLive = document.createElement('button');
    bLive.textContent = 'Live token';
    bPre.className = state.tab === 'pre' ? 'active' : '';
    bLive.className = state.tab === 'live' ? 'active' : '';
    bPre.addEventListener('click', function () { setTab('pre', bPre, bLive, select); });
    bLive.addEventListener('click', function () { setTab('live', bPre, bLive, select); });
    tabs.appendChild(bPre);
    tabs.appendChild(bLive);
    el.appendChild(input);
    el.appendChild(select);
    el.appendChild(tabs);
    main.appendChild(el);
    // remember for tab toggling
    el._select = select;
    el._bPre = bPre;
    el._bLive = bLive;
    controlsEl = el;
  }

  var controlsEl;
  function setTab(tab, bPre, bLive, select) {
    state.tab = tab;
    state.category = '';
    writeHash();
    bPre.className = tab === 'pre' ? 'active' : '';
    bLive.className = tab === 'live' ? 'active' : '';
    select.value = '';
    renderTable();
  }

  var COLS = [
    { key: 'rank', label: 'Rank', num: true },
    { key: 'name', label: 'Protocol', num: false },
    { key: 'tvl_usd', label: 'TVL', num: true },
    { key: 'change_7d', label: '7d', num: true },
    { key: 'age_days', label: 'Age', num: true },
    { key: 'multiple', label: 'Multiple', num: true },
    { key: 'implied_value_usd', label: 'Implied value', num: true },
    { key: 'token', label: 'Token', num: false },
  ];

  function renderTable() {
    if (table && table.parentNode) table.parentNode.removeChild(table);
    table = document.createElement('section');
    table.className = 'panel';
    var t = document.createElement('table');
    var thead = document.createElement('thead');
    var tr = document.createElement('tr');
    COLS.forEach(function (c) {
      var th = document.createElement('th');
      th.textContent = c.label;
      if (c.num) th.className = 'num';
      if (state.sortKey === c.key) th.className += state.sortDir === 1 ? ' sorted-asc' : ' sorted-desc';
      th.addEventListener('click', function () {
        if (state.sortKey === c.key) state.sortDir = -state.sortDir;
        else { state.sortKey = c.key; state.sortDir = 1; }
        renderTable();
      });
      tr.appendChild(th);
    });
    thead.appendChild(tr);
    t.appendChild(thead);
    tbody = document.createElement('tbody');
    var data = filtered().slice();
    data.sort(function (a, b) {
      var k = state.sortKey;
      var va = k === 'multiple' ? multOf(a) : k === 'token' ? tokenStatus(a) : a[k];
      var vb = k === 'multiple' ? multOf(b) : k === 'token' ? tokenStatus(b) : b[k];
      if (k === 'name' || k === 'token') {
        va = String(va || '').toLowerCase();
        vb = String(vb || '').toLowerCase();
        return state.sortDir * (va < vb ? -1 : va > vb ? 1 : 0);
      }
      va = va === null || va === undefined ? -Infinity : va;
      vb = vb === null || vb === undefined ? -Infinity : vb;
      return state.sortDir * (va - vb);
    });
    data.forEach(function (r) { tbody.appendChild(rowTr(r)); });
    t.appendChild(tbody);
    table.appendChild(t);
    main.appendChild(table);
  }

  function multOf(r) {
    if (r.multiple !== undefined) return r.multiple;
    if (r.fallback) return RADAR.market_multiple;
    return r.category_multiple;
  }
  function tokenStatus(r) {
    return r.multiple !== undefined ? 'live' : 'pre-token';
  }

  function rowTr(r) {
    var tr = document.createElement('tr');
    function td(text, num) {
      var d = document.createElement('td');
      d.textContent = text;
      if (num) d.className = 'num';
      return d;
    }
    tr.appendChild(td(r.rank, true));
    var nameTd = document.createElement('td');
    var nm = document.createElement('div');
    nm.className = 'proto';
    nm.textContent = r.name;
    var sl = document.createElement('div');
    sl.className = 'slug';
    sl.textContent = r.slug;
    nameTd.appendChild(nm);
    nameTd.appendChild(sl);
    tr.appendChild(nameTd);
    tr.appendChild(td(fmtUsd(r.tvl_usd), true));
    var ch = document.createElement('td');
    ch.className = 'num ' + ((r.change_7d || 0) >= 0 ? 'up' : 'down');
    ch.textContent = fmtPct(r.change_7d);
    tr.appendChild(ch);
    tr.appendChild(td(fmtAge(r.age_days), true));
    var mtd = document.createElement('td');
    mtd.className = 'num';
    var tag = document.createElement('span');
    tag.className = 'tag ' + (r.fallback ? 'market' : 'comp');
    tag.textContent = r.fallback
      ? fmtMult(RADAR.market_multiple) + ' market'
      : fmtMult(r.category_multiple) + ' ' + r.comps + ' comps';
    mtd.appendChild(tag);
    tr.appendChild(mtd);
    var itd = document.createElement('td');
    itd.className = 'num';
    itd.textContent = fmtUsd(r.implied_value_usd);
    var barWrap = document.createElement('div');
    barWrap.className = 'bar-wrap';
    var track = document.createElement('div');
    track.className = 'bar-track';
    var bar = document.createElement('div');
    bar.className = 'bar';
    bar.style.width = Math.max(2, Math.round(100 * r.implied_value_usd / maxImplied())) + '%';
    track.appendChild(bar);
    barWrap.appendChild(track);
    itd.appendChild(barWrap);
    tr.appendChild(itd);
    tr.appendChild(td(tokenStatus(r), false));
    tr.addEventListener('click', function () { openDetail(r); });
    return tr;
  }

  // ------------------------------------------------------------- detail dialog

  var dialog;

  function openDetail(r) {
    if (dialog && dialog.parentNode) dialog.parentNode.removeChild(dialog);
    dialog = document.createElement('dialog');
    var h = document.createElement('h2');
    h.textContent = '#' + r.rank + ' ' + r.name;
    dialog.appendChild(h);
    var sub = document.createElement('div');
    sub.className = 'sub';
    sub.textContent = (r.category || 'Uncategorized') + ' · ' + (r.chains || []).join(', ');
    dialog.appendChild(sub);

    var m = r; // RadarRow carries the model's figures at the top level (see radarRow in lib/model.ts)
    var age = r.age_days;
    var cells = [
      ['TVL', fmtUsd(r.tvl_usd)],
      ['Comparable multiple', fmtMult(m.category_multiple !== undefined ? m.category_multiple : r.category_multiple) +
        (r.fallback ? ' (market median)' : ' (' + r.comps + ' comps)')],
      ['7d growth', fmtPct(m.growth_pct !== undefined ? m.growth_pct : r.change_7d)],
      ['Growth multiplier', m.growth_multiplier !== undefined ? m.growth_multiplier.toFixed(4) : '—'],
      ['Age with no token', age === null || age === undefined ? 'unknown (' + (m.fresh_multiplier !== undefined ? '' : '') + fmtAge(age) + ')' : fmtAge(age)],
      ['Fresh multiplier', m.fresh_multiplier !== undefined ? m.fresh_multiplier.toFixed(4) : '—'],
      ['Implied value', fmtUsd(r.implied_value_usd)],
    ];
    var grid = document.createElement('div');
    grid.className = 'eq-grid';
    cells.forEach(function (c) {
      var d = document.createElement('div');
      d.className = 'cell';
      var k = document.createElement('div');
      k.className = 'k';
      k.textContent = c[0];
      var v = document.createElement('div');
      v.className = 'v';
      v.textContent = c[1];
      d.appendChild(k);
      d.appendChild(v);
      grid.appendChild(d);
    });
    dialog.appendChild(grid);

    // client-side recompute with the same rounding
    var mult = round4(Math.min(4, Math.max(0.004, (r.fallback ? RADAR.market_multiple : r.category_multiple))));
    var growth = Math.min(100, Math.max(-50, r.change_7d || 0));
    var gm = round4(1 + growth / 100 * 0.35);
    var ageUse = age === null || age === undefined ? 240 : Math.min(age, 730);
    var fm = round4(1 + ageUse / 730 * 0.45);
    var implied = Math.max(1, Math.round(r.tvl_usd * mult * gm * fm));
    var matches = implied === r.implied_value_usd;
    var note = document.createElement('p');
    note.className = 'eq-note' + (matches ? ' match-yes' : ' match-no');
    note.textContent = 'Recomputed here: TVL × ' + mult.toFixed(4) + ' × ' + gm.toFixed(4) + ' × ' + fm.toFixed(4) + ' = ' + fmtUsd(implied) +
      ' — ' + (matches ? 'matches board.json' : 'does NOT match board.json (' + fmtUsd(r.implied_value_usd) + ')');
    dialog.appendChild(note);

    var ol = document.createElement('ol');
    var steps = r.farm_steps || [];
    for (var i = 0; i < steps.length; i++) {
      var li = document.createElement('li');
      var txt = steps[i];
      var parts = txt.split('Cost:');
      li.textContent = parts[0] || txt;
      if (parts.length > 1) {
        li.textContent = (parts[0] || '').trim() + ' — Cost:' + parts.slice(1).join('Cost:');
      }
      ol.appendChild(li);
    }
    dialog.appendChild(ol);

    var mp = document.createElement('div');
    mp.className = 'model-note';
    mp.textContent = 'Model ' + RADAR.model_version + ' (comparable-sales): implied value = TVL × median mcap/TVL multiple of the tightest comparable pool ' +
      '(category family first, market fallback) × growth multiplier (7d change, weight 0.35, clamped −50..100) × fresh multiplier ' +
      '(age with no token, weight 0.45, capped at 730 days; unknown counts as 240). Multiple clamped to 0.004..4.';
    dialog.appendChild(mp);

    var close = document.createElement('button');
    close.textContent = 'Close';
    close.addEventListener('click', function () { dialog.close(); state.slug = null; writeHash(); });
    close.style.marginTop = '12px';
    dialog.appendChild(close);

    main.appendChild(dialog);
    dialog.showModal();
  }

  // -------------------------------------------------------------- init

  readHash();
  renderHeader();
  renderLede();
  renderControls();
  renderTable();
  if (state.slug) {
    var rs = rows();
    for (var i = 0; i < rs.length; i++) {
      if (rs[i].slug === state.slug) { openDetail(rs[i]); break; }
    }
  }
})();
