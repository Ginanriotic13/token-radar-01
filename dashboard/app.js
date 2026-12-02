// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// a ranked board, a live-token table, a universe and model view, and a per-protocol detail drawer with the
// model's own inputs and the protocol's structured farm plan. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;

  var state = { tab: 'board', q: '', category: 'all', chain: 'all', min: 'all', sort: 'implied', dir: -1, selected: null };
  var lastSlug = null;

  // ---------------------------------------------------------------- small helpers
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }
  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(node, c); }); return; }
    if (typeof child === 'string' || typeof child === 'number') { node.appendChild(document.createTextNode(String(child))); return; }
    node.appendChild(child);
  }
  function fmtUsd(n, full) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (full) return '$' + Math.round(n).toLocaleString('en-US');
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unlisted';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMinutes(m) {
    if (m === null || m === undefined) return 'n/a';
    var h = Math.floor(m / 60);
    var rest = m % 60;
    return h > 0 ? h + 'h ' + rest + 'm' : rest + 'm';
  }
  function medianLabel(n) { return (n > 0 ? '+' : '') + n.toFixed(2) + 'x'; }

  // ---------------------------------------------------------------- data filters
  function categoriesOf(list) {
    var seen = {};
    list.forEach(function (r) { seen[r.category || 'Other'] = 1; });
    return Object.keys(seen).sort();
  }
  function chainsOf(list) {
    var seen = {};
    list.forEach(function (r) { (r.chains || []).forEach(function (c) { seen[c] = 1; }); });
    return Object.keys(seen).sort();
  }
  function filteredBoard() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.min !== 'all' && r.tvl_usd < Number(state.min)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function filteredLive() {
    var q = state.q.trim().toLowerCase();
    return DATA.live.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.min !== 'all' && r.tvl_usd < Number(state.min)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function effectiveSort(kind) {
    var boardKeys = ['rank', 'name', 'tvl', 'growth', 'age', 'implied'];
    var liveKeys = ['name', 'tvl', 'growth', 'mcap', 'ratio'];
    if (kind === 'live') return liveKeys.indexOf(state.sort) >= 0 ? state.sort : 'mcap';
    return boardKeys.indexOf(state.sort) >= 0 ? state.sort : 'implied';
  }
  function sortList(list, key, dir) {
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null || a.change_7d === undefined ? -1e9 : a.change_7d; bv = b.change_7d === null || b.change_7d === undefined ? -1e9 : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null || a.age_days === undefined ? -1 : a.age_days; bv = b.age_days === null || b.age_days === undefined ? -1 : b.age_days; }
      else if (key === 'mcap') { av = a.mcap_usd === null ? -1 : a.mcap_usd; bv = b.mcap_usd === null ? -1 : b.mcap_usd; }
      else if (key === 'ratio') { av = a.ratio === null ? -1 : a.ratio; bv = b.ratio === null ? -1 : b.ratio; }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // ---------------------------------------------------------------- hash state
  function readHash() {
    var raw = window.location.hash.replace(/^#/, '');
    if (!raw) return;
    var p = new URLSearchParams(raw);
    if (p.get('tab')) state.tab = p.get('tab');
    if (p.get('q')) state.q = p.get('q');
    if (p.get('category')) state.category = p.get('category');
    if (p.get('chain')) state.chain = p.get('chain');
    if (p.get('min')) state.min = p.get('min');
    if (p.get('sort')) state.sort = p.get('sort');
    if (p.get('dir')) state.dir = Number(p.get('dir')) === 1 ? 1 : -1;
    if (p.get('p')) state.selected = p.get('p');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.tab !== 'board') p.set('tab', state.tab);
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.min !== 'all') p.set('min', state.min);
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.dir !== -1) p.set('dir', String(state.dir));
    if (state.selected) p.set('p', state.selected);
    var next = p.toString();
    window.history.replaceState(null, '', window.location.pathname + window.location.search + (next ? '#' + next : ''));
  }

  // ---------------------------------------------------------------- top bar
  function topBar() {
    var tabs = [['board', 'Board'], ['live', 'Live token'], ['universe', 'Universe & model']];
    var nav = el('nav', { class: 'tabs', role: 'tablist', 'aria-label': 'Views' });
    tabs.forEach(function (t) {
      nav.appendChild(el('button', {
        type: 'button', role: 'tab', 'data-tab': t[0],
        'aria-selected': state.tab === t[0] ? 'true' : 'false',
        tabindex: state.tab === t[0] ? '0' : '-1',
        text: t[1],
        onclick: function () { state.tab = t[0]; state.selected = null; writeHash(); render(); }
      }));
    });
    nav.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var buttons = Array.prototype.slice.call(nav.querySelectorAll('button'));
      var i = buttons.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var next = buttons[(i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
      next.focus();
      next.click();
    });
    return el('header', { class: 'top' },
      el('a', { class: 'brand', href: '#', onclick: function (e) { e.preventDefault(); state.tab = 'board'; state.selected = null; writeHash(); render(); } },
        el('span', { class: 'mark' }),
        el('span', { class: 'brand-name', text: 'TOKEN RADAR' }),
        el('span', { class: 'brand-tag', text: 'pre-token intelligence' })
      ),
      nav,
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: DATA.model_version }),
        el('span', { class: 'pill', text: DATA.universe.ranked + ' ranked' })
      )
    );
  }

  // ---------------------------------------------------------------- hero
  function hero() {
    var u = DATA.universe;
    return el('section', { class: 'hero' },
      el('div', null,
        el('p', { class: 'eyebrow', text: 'Snapshot ' + DATA.as_of + '  /  ' + DATA.model_version }),
        el('h1', { text: 'What a token could be worth, before it exists.' }),
        el('p', { class: 'hero-lede', text: 'The board ranks ' + u.ranked + ' pre-token protocols by an implied value derived from TVL, seven-day growth and the time each has run without a token. The ' + u.watchlist + '-protocol watchlist is covered in full; ' + u.early_below_floor + ' clean protocols below the floor are added. Implied value is a model, not a price.' })
      ),
      el('div', { class: 'hero-facts' },
        fact('Ranked pre-token', String(u.ranked), 'of ' + u.pre_token + ' with no token'),
        fact('Watchlist covered', u.watchlist + ' / ' + u.watchlist, 'every slug'),
        fact('Live token', String(u.live), 'shown as market facts'),
        fact('Peer multiple', DATA.peer.multiple + 'x', 'median of ' + DATA.peer.sample_size + ' live ratios')
      )
    );
  }
  function fact(label, value, note) {
    return el('div', { class: 'fact' }, el('span', { text: label }), el('b', { text: value }), el('em', { text: note }));
  }

  // ---------------------------------------------------------------- controls
  function countText() {
    return state.tab === 'live'
      ? filteredLive().length + ' of ' + DATA.live.length + ' live-token protocols'
      : filteredBoard().length + ' of ' + DATA.rows.length + ' ranked protocols';
  }
  function controlBar() {
    var source = state.tab === 'live' ? DATA.live : DATA.rows;
    var cats = categoriesOf(source);
    var chains = chainsOf(source);
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Name, slug, category or chain', value: state.q, 'aria-label': 'Search' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); renderView(); });
    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      cats.map(function (c) { return el('option', { value: c, text: c, selected: state.category === c ? 'selected' : null }); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); renderView(); });
    var chain = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: state.chain === c ? 'selected' : null }); })
    );
    chain.addEventListener('change', function () { state.chain = chain.value; writeHash(); renderView(); });
    var mins = [['all', 'Any TVL'], ['10000000', '$10M+'], ['50000000', '$50M+'], ['100000000', '$100M+'], ['1000000000', '$1B+']];
    var min = el('select', { id: 'min', 'aria-label': 'Minimum TVL' },
      mins.map(function (o) { return el('option', { value: o[0], text: o[1], selected: state.min === o[0] ? 'selected' : null }); })
    );
    min.addEventListener('change', function () { state.min = min.value; writeHash(); renderView(); });
    return el('div', { class: 'controls', role: 'search' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('label', { for: 'min', text: 'Minimum TVL' }), min),
      el('button', { class: 'reset', type: 'button', text: 'Reset', onclick: resetFilters }),
      el('span', { class: 'count', id: 'count', 'aria-live': 'polite', text: countText() })
    );
  }
  function resetFilters() { state.q = ''; state.category = 'all'; state.chain = 'all'; state.min = 'all'; writeHash(); render(); }
  function filterChips() {
    var chips = [];
    if (state.q) chips.push(chip('Search', state.q, function () { state.q = ''; }));
    if (state.category !== 'all') chips.push(chip('Category', state.category, function () { state.category = 'all'; }));
    if (state.chain !== 'all') chips.push(chip('Chain', state.chain, function () { state.chain = 'all'; }));
    if (state.min !== 'all') chips.push(chip('TVL', minLabel(state.min), function () { state.min = 'all'; }));
    return chips.length ? el('div', { class: 'chips' }, chips) : null;
  }
  function minLabel(value) {
    var map = { '10000000': '$10M+', '50000000': '$50M+', '100000000': '$100M+', '1000000000': '$1B+' };
    return map[value] || value;
  }
  function chip(label, value, clear) {
    return el('span', { class: 'chip' }, el('span', { text: label }), el('b', { text: value }),
      el('button', { type: 'button', 'aria-label': 'Remove ' + label + ' filter', text: '×', onclick: function () { clear(); writeHash(); render(); } }));
  }

  // ---------------------------------------------------------------- board
  function th(key, label, cls) {
    var active = effectiveSort(state.tab) === key;
    var dir = active ? state.dir : -1;
    return el('th', { scope: 'col', 'aria-sort': active ? (dir === 1 ? 'ascending' : 'descending') : 'none', class: cls || null },
      el('button', { type: 'button', 'data-sort': key, onclick: function () { sortBy(key); } },
        label,
        el('span', { class: 'sort-mark', 'aria-hidden': 'true', text: active ? (dir === 1 ? '▲' : '▼') : '↕' })
      )
    );
  }
  function sortBy(key) {
    if (state.sort === key) state.dir = -state.dir;
    else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
    writeHash();
    renderView();
    var button = document.querySelector('th button[data-sort="' + key + '"]');
    if (button) button.focus();
  }
  function boardView() {
    var list = sortList(filteredBoard(), effectiveSort('board'), state.dir);
    return el('div', null,
      el('div', { class: 'section-head' },
        el('div', null,
          el('p', { class: 'kicker', text: 'Ranked board' }),
          el('h2', { text: 'Pre-token protocols, strongest first' }),
          el('p', { text: 'Every row records no token. Select a row for its equation, provenance and farm plan.' })
        )
      ),
      filterChips(),
      list.length ? boardTable(list) : emptyState()
    );
  }
  function boardTable(list) {
    var max = 1;
    list.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    var tbody = el('tbody');
    list.forEach(function (r) { tbody.appendChild(boardRow(r, max)); });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { class: 'sr-only', text: 'Pre-token protocols ranked by implied value' }),
        el('thead', null, el('tr', null,
          th('rank', 'Rank'),
          th('name', 'Protocol'),
          th('tvl', 'TVL', 'col-optional'),
          th('growth', '7d', 'col-optional'),
          th('age', 'Age', 'col-optional'),
          th('implied', 'Implied value'),
          el('th', { scope: 'col' }, el('span', { class: 'sr-only', text: 'Open detail' }))
        )),
        tbody
      )));
  }
  function boardRow(r, max) {
    var pct = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
    var pctClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    return el('tr', {
      tabindex: '0', 'data-slug': r.slug, 'data-selected': state.selected === r.slug ? 'true' : null,
      onclick: function () { openDetail(r.slug); },
      onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
    },
      el('td', null, el('div', { class: 'rank-cell' }, el('b', { text: String(r.rank) }), r.watchlist ? el('span', { class: 'tag', text: 'WL' }) : null)),
      el('td', null, el('div', { class: 'name' },
        el('b', { text: r.name }),
        el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + ((r.chains && r.chains.length) ? r.chains.slice(0, 2).join(', ') : 'unnamed chain') })
      )),
      el('td', { class: 'num col-optional', text: fmtUsd(r.tvl_usd) }),
      el('td', { class: 'num col-optional ' + pctClass, text: pct }),
      el('td', { class: 'num col-optional', text: fmtAge(r.age_days) }),
      el('td', null, el('div', { class: 'implied' },
        el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
        el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
      )),
      el('td', { class: 'chev', 'aria-hidden': 'true', text: '›' })
    );
  }
  function emptyState() {
    return el('div', { class: 'panel' }, el('div', { class: 'empty' },
      el('h3', { text: 'No protocol matches those filters' }),
      el('p', { text: 'Clear the search or widen the category, chain or TVL filter to see the board again.' }),
      el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: resetFilters })
    ));
  }

  // ---------------------------------------------------------------- live token
  function liveView() {
    var list = sortList(filteredLive(), effectiveSort('live'), state.dir);
    var tbody = el('tbody');
    list.forEach(function (r) { tbody.appendChild(liveRow(r)); });
    return el('div', null,
      el('div', { class: 'section-head' },
        el('div', null,
          el('p', { class: 'kicker', text: 'Market facts' }),
          el('h2', { text: 'Protocols whose token already trades' }),
          el('p', { text: DATA.live.length + ' protocols record a token. Their market caps are DefiLlama figures, shown for context and never fed into the pre-token model.' })
        )
      ),
      filterChips(),
      list.length ? el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sr-only', text: 'Live-token protocols with market caps' }),
          el('thead', null, el('tr', null,
            th('name', 'Protocol'),
            th('tvl', 'TVL', 'col-optional'),
            th('mcap', 'Market cap'),
            th('ratio', 'MC / TVL', 'col-optional'),
            th('growth', '7d', 'col-optional')
          )),
          tbody
        ))) : emptyState()
    );
  }
  function liveRow(r) {
    var pct = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
    var pctClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    return el('tr', null,
      el('td', null, el('div', { class: 'name' },
        el('b', { text: r.name }),
        el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + ((r.chains && r.chains.length) ? r.chains.slice(0, 2).join(', ') : 'unnamed chain') })
      )),
      el('td', { class: 'num col-optional', text: fmtUsd(r.tvl_usd) }),
      el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
      el('td', { class: 'num col-optional', text: r.ratio === null ? 'n/a' : r.ratio.toFixed(2) + 'x' }),
      el('td', { class: 'num col-optional ' + pctClass, text: pct })
    );
  }

  // ---------------------------------------------------------------- universe and model
  function universeView() {
    var u = DATA.universe, c = DATA.constants, p = DATA.peer;
    return el('div', { class: 'universe' },
      el('div', { class: 'section-head' },
        el('div', null,
          el('p', { class: 'kicker', text: 'Universe and model' }),
          el('h2', { text: 'Two populations, one equation' }),
          el('p', { text: 'The snapshot records ' + u.total + ' protocols. ' + u.live + ' record a token; ' + u.pre_token + ' record none. The board ranks ' + u.ranked + ' clean pre-token protocols and shows the rest as facts or exclusions.' })
        )
      ),
      el('div', { class: 'flow' },
        flowStep(String(u.total), 'protocols in the snapshot', 'Every protocol at or above $5M of TVL, sorted by slug.'),
        flowStep(String(u.live), 'record a token', 'Their market caps are facts, shown in the Live token table and never scored.'),
        flowStep(String(u.ranked), 'ranked pre-token', 'Every watchlist slug plus ' + u.early_below_floor + ' clean protocols below the floor.')
      ),
      el('div', { class: 'grid-2' },
        card('The clean-subject filter',
          el('p', { text: '342 protocols record none. The filter applies the watchlist\'s own rule to the ten snapshot fields, then the board takes every watchlist slug and every clean protocol below the $50M floor.' }),
          el('ul', { class: 'limits' },
            el('li', { text: u.pre_token + ' record no token (no market cap, no CoinGecko id, no symbol).' }),
            el('li', { text: u.clean_pre_token + ' pass the clean filter; ' + u.set_aside + ' are set aside as CEX, bridge, staking or restaking products, wrapped or staked names, versioned pools or exchange products.' }),
            el('li', { text: u.ranked + ' are ranked: ' + u.watchlist + ' watchlist slugs and ' + u.early_below_floor + ' clean protocols below the floor.' }),
            el('li', { text: u.above_floor_outside_watchlist + ' clean protocols above the floor but outside the watchlist are left to the watchlist\'s own rule.' })
          ),
          el('p', { class: 'footnote', text: 'The page says "records no token," never "has no token." DefiLlama\'s record is not proof that a token does not exist.' })
        ),
        card('The equation',
          el('div', { class: 'formula' },
            el('div', { text: 'implied = round( TVL x peer x growth x maturity )' }),
            el('div', { text: 'peer     = clamp( median( mcap / TVL ), 0.05, 1.00 )' }),
            el('div', { text: 'growth   = 1 + clamp( 7d, ' + c.growth_floor + ', ' + c.growth_cap + ' ) / 100 x ' + c.growth_weight }),
            el('div', { text: 'maturity = ' + c.maturity_floor + ' + min( age_days, ' + c.maturity_days + ' ) / ' + c.maturity_days + ' x ' + c.maturity_range })
          ),
          el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since DefiLlama began tracking the protocol; a missing age uses the cohort median of ' + DATA.cohort_age_days + ' days and is flagged. Every row carries the same function and its own provenance badges.' }),
          constantsTable(c)
        ),
        card('Peer sample',
          el('div', { class: 'grid-2' },
            statBlock(p.sample_size + '', 'live-token ratios'),
            statBlock(p.median + 'x', 'median'),
            statBlock(p.p25 + 'x', '25th percentile'),
            statBlock(p.p75 + 'x', '75th percentile')
          ),
          el('p', { class: 'sub', text: p.excluded + ' ratios were excluded as outliers outside ' + c.peer_min_ratio + 'x to ' + c.peer_max_ratio + 'x; CEX protocols are excluded because their market cap prices the exchange business, not the protocol TVL. The median is clamped to ' + c.peer_floor + 'x to ' + c.peer_ceiling + 'x. Fewer than 10 ratios falls back to ' + c.fallback_multiple + 'x.' }),
          categoryTable()
        ),
        card('What the model does not claim',
          el('ul', { class: 'limits' },
            el('li', { text: 'DefiLlama\'s record is not proof: a protocol may have a token its record does not carry.' }),
            el('li', { text: 'The snapshot is frozen at ' + DATA.as_of + '. The page reads no clock and no network.' }),
            el('li', { text: u.missing_change + ' pre-token protocols have no seven-day change; it is treated as 0% and flagged. ' + u.missing_age + ' have no listed date; the cohort median is used and flagged.' }),
            el('li', { text: 'Capital, gas and time are planning estimates from a stated schedule, not live gas data.' }),
            el('li', { text: 'Implied value is a model, not a price or a promise. The board ranks records, not teams or prospects.' })
          ),
          el('div', { class: 'note', text: 'Two runs of main.ts on the same snapshot write the same board.json, data.js and dossier.json bytes. The model reads no clock, no random source and no network; the sort is a total order ending in slug.' })
        )
      )
    );
  }
  function flowStep(value, label, note) {
    return el('div', { class: 'flow-step' }, el('b', { text: value }), el('strong', { text: label }), el('span', { text: note }));
  }
  function card(title) {
    var children = Array.prototype.slice.call(arguments, 1);
    return el('section', { class: 'card' }, el('h3', { text: title }), children);
  }
  function statBlock(value, label) {
    return el('div', { class: 'stat' }, el('b', { text: value }), el('span', { text: label }));
  }
  function constantsTable(c) {
    var rows = [
      ['Peer floor', c.peer_min_ratio + 'x', 'Ratios below this are excluded from the sample.'],
      ['Peer ceiling', c.peer_max_ratio + 'x', 'Ratios above this are excluded from the sample.'],
      ['Peer clamp', c.peer_floor + 'x to ' + c.peer_ceiling + 'x', 'The median is clamped to this band.'],
      ['Growth clamp', c.growth_floor + '% to +' + c.growth_cap + '%', 'One noisy week cannot dominate.'],
      ['Growth weight', String(c.growth_weight), 'Weight of the clamped growth in the multiplier.'],
      ['Maturity', c.maturity_floor + ' to ' + (c.maturity_floor + c.maturity_range), 'Reached over ' + c.maturity_days + ' days.'],
      ['Cohort age', c.cohort_age_floor + ' to ' + c.cohort_age_ceiling + ' days', 'Clamp for a missing listed date.'],
      ['Implied cap', '$100T', 'The gate\'s maximum implied value.']
    ];
    return el('table', { class: 'data-table' },
      el('caption', { class: 'sr-only', text: 'Model constants' }),
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Constant' }), el('th', { scope: 'col', text: 'Value' }), el('th', { scope: 'col', text: 'Why' }))),
      el('tbody', null, rows.map(function (r) {
        return el('tr', null, el('td', { text: r[0] }), el('td', { class: 'num', text: r[1] }), el('td', { class: 'sub', text: r[2] }));
      }))
    );
  }
  function categoryTable() {
    var rows = DATA.category_multiples.slice(0, 8);
    if (!rows.length) return null;
    return el('div', null,
      el('p', { class: 'sub', style: 'margin-top:16px', text: 'Category medians, shown as evidence only. The global median scores every row, so no small category sample can set the board.' }),
      el('table', { class: 'data-table' },
        el('caption', { class: 'sr-only', text: 'Category medians' }),
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Peers' }), el('th', { scope: 'col', text: 'Median' }))),
        el('tbody', null, rows.map(function (r) {
          return el('tr', null, el('td', { text: r.category }), el('td', { class: 'num', text: String(r.count) }), el('td', { class: 'num', text: medianLabel(r.median) }));
        }))
      )
    );
  }

  // ---------------------------------------------------------------- detail drawer
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () {
    state.selected = null;
    writeHash();
    var row = lastSlug ? document.querySelector('tr[data-slug="' + lastSlug + '"]') : null;
    if (row) row.focus();
  });
  dialog.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var nodes = dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (!nodes.length) return;
    var first = nodes[0], last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    lastSlug = slug;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    dialog.appendChild(detailBody(row));
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
    var close = dialog.querySelector('.close');
    if (close) close.focus();
    Array.prototype.forEach.call(document.querySelectorAll('tr[data-slug]'), function (tr) {
      tr.setAttribute('data-selected', tr.getAttribute('data-slug') === slug ? 'true' : 'false');
    });
  }
  function detailBody(row) {
    var m = row.model, plan = row.farm_plan;
    return el('div', { class: 'detail-inner' },
      el('div', { class: 'detail-head' },
        el('div', null,
          el('p', { class: 'detail-kicker', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + '  /  ' + (row.watchlist ? 'Watchlist' : 'Early below the floor') }),
          el('h2', { id: 'detail-title', text: row.name }),
          el('p', { class: 'sub', text: (row.category || 'Other') + ' · ' + ((row.chains && row.chains.length) ? row.chains.join(', ') : 'unnamed chain') }),
          el('div', { class: 'badges' },
            el('span', { class: 'badge', text: 'records no token' }),
            row.watchlist ? el('span', { class: 'badge', text: 'watchlist' }) : el('span', { class: 'badge', text: 'early below floor' }),
            m.growth_source === 'missing' ? el('span', { class: 'badge warn', text: '7d change missing' }) : null,
            m.age_source === 'cohort' ? el('span', { class: 'badge warn', text: 'cohort age' }) : null
          )
        ),
        el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
      ),
      el('div', { class: 'detail-value' }, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(row.implied_value_usd, true) })),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'The equation' }),
        el('div', { class: 'equation' },
          eq('TVL (snapshot)', fmtUsd(row.tvl_usd, true)),
          eq('Peer multiple', m.peer_multiple + 'x · ' + m.peer_scope + ' · n=' + m.peer_count),
          eq('Growth', (m.growth_source === 'reported' ? fmtPct(m.growth_pct) + ' reported' : 'missing -> 0%') + ' -> ' + m.growth_multiplier + 'x'),
          eq('Maturity', (m.age_source === 'listed' ? fmtAge(m.age_days) + ' listed' : 'cohort ' + DATA.cohort_age_days + 'd') + ' -> ' + m.maturity_multiplier + 'x'),
          eq('Implied value', fmtUsd(row.implied_value_usd, true))
        ),
        el('p', { class: 'footnote', style: 'margin-top:12px', text: 'Model ' + DATA.model_version + ' uses the same function for every row. The page recomputes the row from the snapshot figures: ' + (recompute(row) === row.implied_value_usd ? 'match.' : 'a mismatch, which means the data and the page are out of step.') })
      ),
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Farm plan' }),
        el('div', { class: 'plan-summary' },
          summary('Capital', fmtUsd(plan.capital_usd, true)),
          summary('Gas (est.)', fmtUsd(plan.gas_usd, true)),
          summary('Hold', plan.hold_days + ' days'),
          summary('Active time', fmtMinutes(plan.active_minutes))
        ),
        el('ol', { class: 'steps' }, plan.steps.map(function (s) {
          return el('li', null, el('b', { text: s.action }), el('span', { class: 'cost', text: 'Cost: ' + s.cost + ' · Time: ' + s.time }));
        })),
        el('h3', { text: 'Risks', style: 'margin-top:20px' }),
        el('ul', { class: 'risks' }, plan.risks.map(function (r) { return el('li', { text: r }); })),
        el('p', { class: 'footnote', style: 'margin-top:12px', text: plan.basis })
      ),
      el('p', { class: 'footnote', text: 'Model ' + DATA.model_version + ' · snapshot ' + DATA.as_of + ' · this is a model estimate, not a price or a promise.' })
    );
  }
  function eq(label, value) { return el('div', null, el('span', { text: label }), el('b', { text: value })); }
  function summary(label, value) { return el('div', null, el('span', { text: label }), el('b', { text: value })); }
  function recompute(row) {
    var c = DATA.constants;
    var growth = row.change_7d === null ? 0 : Math.min(c.growth_cap, Math.max(c.growth_floor, row.change_7d));
    var age = row.age_days === null ? DATA.cohort_age_days : row.age_days;
    var maturity = c.maturity_floor + (Math.min(Math.max(age, 0), c.maturity_days) / c.maturity_days) * c.maturity_range;
    return Math.max(1, Math.min(c.implied_cap, Math.round(row.tvl_usd * row.model.peer_multiple * (1 + (growth / 100) * c.growth_weight) * maturity)));
  }

  // ---------------------------------------------------------------- render
  function footer() {
    return el('footer', { class: 'footer' },
      el('span', { text: 'Built from the sealed snapshot of ' + DATA.as_of + '. The page reads window.RADAR only: no network, no clock, no live prices. Implied value is a model, not investment advice.' }),
      el('span', { text: DATA.model_version + ' · ' + DATA.universe.total + ' protocols · ' + DATA.universe.ranked + ' ranked' })
    );
  }
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(topBar());
    if (state.tab === 'universe') {
      shell.appendChild(universeView());
    } else {
      shell.appendChild(hero());
      shell.appendChild(controlBar());
      shell.appendChild(el('div', { id: 'view' }));
      shell.appendChild(footer());
    }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    renderView();
    if (!dialog.isConnected) document.body.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }
  function renderView() {
    var view = document.getElementById('view');
    if (!view) return;
    view.textContent = '';
    view.appendChild(state.tab === 'board' ? boardView() : liveView());
    var count = document.getElementById('count');
    if (count) count.textContent = countText();
  }

  readHash();
  if (['board', 'live', 'universe'].indexOf(state.tab) < 0) state.tab = 'board';
  render();
})();
