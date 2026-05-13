// ui.js — visning

const NOK = new Intl.NumberFormat('nb-NO', {
  style: 'currency',
  currency: 'NOK',
  maximumFractionDigits: 0
});

const MONTH_LABELS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTH_LABELS_LONG = ['Januar', 'Februar', 'Mars', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Desember'];

const PASTEL_COLORS = [
  '#A8E6CF', // soft mint
  '#FFD3B6', // peach
  '#D4A5FF', // lavender
  '#C7E5F0', // light azure
  '#FFAAA5', // dusty rose
  '#FFF3B0', // pastel yellow
  '#B5EAD7', // mint variant
  '#FFDAC1', // peach variant
  '#E2C2FF', // lilac
  '#C7CEEA', // periwinkle
  '#F8C8DC', // rose
  '#BEE9E8'  // pale teal
];

function fmtMoney(n) {
  if (n === null || n === undefined || isNaN(n)) return '';
  return NOK.format(Math.round(n));
}

function fmtMoneySigned(n) {
  if (n === null || n === undefined || isNaN(n)) return '';
  const sign = n > 0 ? '+' : '';
  return sign + NOK.format(Math.round(n));
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function typeLabel(t) { return Parser.TYPE_LABELS[t] || t; }
function categoryLabel(c) { return Parser.categoryLabelDynamic(c, App.getConfig()); }
function utleggLabel(u) { return Parser.utleggDynamicLabel(u, App.getConfig()); }

// ─── Year + month tabs ───

function renderYearTabs(state) {
  const container = document.getElementById('year-tabs');
  const effective = App.getEffectiveTransactions();
  const years = new Set(effective.map(t => t.date.getUTCFullYear()));
  for (const y of (state.customMonths || [])) years.add(y);
  const arr = [...years].sort();
  if (arr.length <= 1 && !(state.customMonths && state.customMonths.length)) {
    container.innerHTML = '';
    container.hidden = true;
    return;
  }
  container.hidden = false;
  container.innerHTML = arr.map(y => {
    const active = y === state.selectedYear ? 'active' : '';
    return `<button class="year-tab ${active}" data-year="${y}">${y}</button>`;
  }).join('') + `<button class="year-tab year-tab-add" title="Legg til år">+</button>`;
  container.querySelectorAll('.year-tab').forEach(btn => {
    if (btn.classList.contains('year-tab-add')) {
      btn.addEventListener('click', () => {
        const v = prompt('Legg til år (f.eks. 2025)', String(state.selectedYear));
        if (v && /^\d{4}$/.test(v.trim())) App.addCustomMonth(v.trim());
      });
    } else {
      btn.addEventListener('click', () => App.setYear(btn.dataset.year));
    }
  });
}

function renderMonthTabs(state) {
  const container = document.getElementById('month-tabs');
  const monthsWithData = new Set();
  const effective = App.getEffectiveTransactions();
  for (const t of effective) {
    if (t.date.getUTCFullYear() === state.selectedYear) {
      monthsWithData.add(t.date.getUTCMonth() + 1);
    }
  }
  let html = '';
  for (let m = 1; m <= 12; m++) {
    const mKey = String(m).padStart(2, '0');
    const active = state.selectedMonth === mKey ? 'active' : '';
    const filled = monthsWithData.has(m) ? 'filled' : '';
    html += `<button class="month-tab ${active}" data-month="${mKey}" title="${escapeHtml(MONTH_LABELS_LONG[m - 1])}">
      <span class="month-status ${filled}"></span>
      ${MONTH_LABELS_SHORT[m - 1]}
    </button>`;
  }
  const allActive = state.selectedMonth === 'all' ? 'active' : '';
  html += `<button class="month-tab month-tab-all ${allActive}" data-month="all">Hele året</button>`;
  container.innerHTML = html;
  container.hidden = false;
  container.querySelectorAll('.month-tab').forEach(btn => {
    btn.addEventListener('click', () => App.setMonth(btn.dataset.month));
  });
}

// ─── Summary helpers ───

function isPersonalCashIn(t) {
  // INCOME eller REFUND, men ikke utleggs-refusjon (den håndteres via Utestående).
  if (t.type !== 'INCOME' && t.type !== 'REFUND') return false;
  const p = Parser.parseUtlegg(t.utlegg);
  return p.kind !== 'REFUSJON';
}

// Behold isPersonalIncome som alias for bakoverkompatibilitet (brukes ingen steder lenger).
const isPersonalIncome = isPersonalCashIn;

function getPersonalExpenseAbs(t) {
  return Math.abs(Parser.personalExpenseSigned(t));
}

function computeSummary(rows) {
  let income = 0, savings = 0, expenses = 0;
  for (const t of rows) {
    if (isPersonalCashIn(t)) income += t.amount;
    else if (t.type === 'SAVINGS') savings += t.amount;
    else if (t.type === 'EXPENSE') expenses += Parser.personalExpenseSigned(t);
  }
  const netto = income + savings + expenses;
  return { income, savings, expenses, netto };
}

function computeOutstanding(rows, config) {
  const out = {};
  for (const p of config.parties) out[p.id] = { utlegg: 0, refunded: 0, net: 0 };
  for (const t of rows) {
    const parsed = Parser.parseUtlegg(t.utlegg);
    if (parsed.kind === 'NORMAL') continue;
    if (!out[parsed.partyId]) out[parsed.partyId] = { utlegg: 0, refunded: 0, net: 0 };
    const a = Math.abs(t.amount);
    if (parsed.kind === 'UTLEGG') {
      const w = (typeof t.utleggWeight === 'number' ? t.utleggWeight : 100) / 100;
      out[parsed.partyId].utlegg += a * w;
    } else if (parsed.kind === 'REFUSJON') {
      out[parsed.partyId].refunded += a;
    }
  }
  for (const pid of Object.keys(out)) {
    out[pid].net = out[pid].utlegg - out[pid].refunded;
  }
  return out;
}

function renderSummary(rows) {
  const s = computeSummary(rows);
  const nettoClass = s.netto >= 0 ? 'positive' : 'negative';
  document.getElementById('summary-cards').innerHTML = `
    <div class="summary-card income">
      <div class="card-label">Inntekt</div>
      <div class="card-value">${fmtMoney(s.income)}</div>
    </div>
    <div class="summary-card savings">
      <div class="card-label">Sparing</div>
      <div class="card-value">${fmtMoney(Math.abs(s.savings))}</div>
    </div>
    <div class="summary-card expense">
      <div class="card-label">Personlig forbruk</div>
      <div class="card-value">${fmtMoney(Math.abs(s.expenses))}</div>
      <div class="card-sub">Vektet, eks. utlegg</div>
    </div>
    <div class="summary-card buffer ${nettoClass}">
      <div class="card-label">Netto cashflow</div>
      <div class="card-value">${fmtMoneySigned(s.netto)}</div>
      <div class="card-sub">Inntekt − forbruk − sparing</div>
    </div>
  `;
}

function renderOutstanding(rows, config) {
  const out = computeOutstanding(rows, config);
  const container = document.getElementById('outstanding-card');
  const partyIds = Object.keys(out).filter(pid => out[pid].utlegg !== 0 || out[pid].refunded !== 0);
  if (!partyIds.length) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  const cards = partyIds.map(pid => {
    const party = (config.parties.find(p => p.id === pid)) || { id: pid, label: pid };
    const o = out[pid];
    const cls = o.net > 0 ? 'positive' : (o.net < 0 ? 'negative' : '');
    return `
      <div class="outstanding-item ${cls}">
        <div class="out-label">${escapeHtml(party.label)}</div>
        <div class="out-value">${fmtMoneySigned(o.net)}</div>
        <div class="out-sub">
          ${o.net > 0 ? 'Til gode' : (o.net < 0 ? 'Skylder' : 'Oppgjort')}
          · Utlegg ${fmtMoney(o.utlegg)} − Refundert ${fmtMoney(o.refunded)}
        </div>
      </div>
    `;
  }).join('');
  container.innerHTML = `
    <h3>Utestående refusjoner</h3>
    <div class="outstanding-grid">${cards}</div>
  `;
}

function renderTopCategories(rows) {
  const totals = {};
  let total = 0;
  for (const t of rows) {
    if (t.type !== 'EXPENSE') continue;
    const amt = getPersonalExpenseAbs(t);
    if (amt === 0) continue;
    const cat = t.category || 'Other';
    totals[cat] = (totals[cat] || 0) + amt;
    total += amt;
  }
  const top = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const container = document.getElementById('top-categories');
  if (!top.length) {
    container.innerHTML = '<h3>Topp kategorier</h3><p class="empty">Ingen utgifter ennå.</p>';
    return;
  }
  container.innerHTML = `
    <h3>Topp kategorier</h3>
    <ol class="top-categories-list">
      ${top.map(([cat, amt], i) => {
        const pct = total ? (amt / total) * 100 : 0;
        return `
          <li>
            <span class="rank">${i + 1}</span>
            <span class="cat-name">${escapeHtml(categoryLabel(cat))}</span>
            <span class="cat-amount">${fmtMoney(amt)}</span>
            <span class="cat-pct">${pct.toFixed(1)}%</span>
          </li>
        `;
      }).join('')}
    </ol>
  `;
}

// ─── Pie chart ───

function renderPieChart(rows) {
  const container = document.getElementById('category-chart');
  const totals = {};
  let total = 0;
  for (const t of rows) {
    if (t.type !== 'EXPENSE') continue;
    const amt = getPersonalExpenseAbs(t);
    if (amt === 0) continue;
    const cat = t.category || 'Other';
    totals[cat] = (totals[cat] || 0) + amt;
    total += amt;
  }
  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  if (!entries.length || total === 0) {
    container.innerHTML = '<p class="empty">Ingen utgifter å vise.</p>';
    return;
  }

  const cx = 110, cy = 110, r = 100, rInner = 56;
  let startAngle = -Math.PI / 2;
  const slices = entries.map(([cat, amt], i) => {
    const fraction = amt / total;
    const angle = fraction * Math.PI * 2;
    const endAngle = startAngle + angle;
    const color = PASTEL_COLORS[i % PASTEL_COLORS.length];
    let path;
    if (entries.length === 1) {
      // Full circle as donut — two semicircles
      path = `M ${cx + r},${cy} A ${r},${r} 0 1 1 ${cx - r},${cy} A ${r},${r} 0 1 1 ${cx + r},${cy} Z`;
    } else {
      const largeArc = angle > Math.PI ? 1 : 0;
      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      path = `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
    }
    const slice = { cat, amt, fraction, color, path, startAngle, endAngle };
    startAngle = endAngle;
    return slice;
  });

  const svg = `
    <svg viewBox="0 0 220 220" class="pie-svg" role="img" aria-label="Forbruk per kategori">
      <g class="pie-slices">
        ${slices.map((s, i) => `
          <path d="${s.path}"
                fill="${s.color}"
                class="pie-slice"
                data-cat="${escapeHtml(s.cat)}"
                data-amt="${s.amt}"
                data-pct="${(s.fraction * 100).toFixed(1)}"
                data-idx="${i}">
            <title>${escapeHtml(categoryLabel(s.cat))}: ${fmtMoney(s.amt)} (${(s.fraction * 100).toFixed(1)}%)</title>
          </path>`).join('')}
      </g>
      <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="#ffffff" class="pie-hole" />
      <text x="${cx}" y="${cy - 6}" text-anchor="middle" class="pie-center-amount">${escapeHtml(fmtMoney(total))}</text>
      <text x="${cx}" y="${cy + 14}" text-anchor="middle" class="pie-center-label">Totalt forbruk</text>
    </svg>
  `;
  const legend = `
    <ul class="pie-legend">
      ${slices.map((s, i) => `
        <li data-idx="${i}">
          <span class="legend-swatch" style="background:${s.color}"></span>
          <span class="legend-label">${escapeHtml(categoryLabel(s.cat))}</span>
          <span class="legend-amount">${escapeHtml(fmtMoney(s.amt))}</span>
          <span class="legend-pct">${(s.fraction * 100).toFixed(1)}%</span>
        </li>`).join('')}
    </ul>
  `;
  container.innerHTML = `<div class="pie-wrap">${svg}<div class="pie-legend-wrap">${legend}</div></div>`;

  // Interactive hover sync
  const slicesEls = container.querySelectorAll('.pie-slice');
  const legendItems = container.querySelectorAll('.pie-legend li');
  function highlight(idx) {
    slicesEls.forEach(el => el.classList.toggle('dim', el.dataset.idx !== String(idx)));
    legendItems.forEach(el => el.classList.toggle('active', el.dataset.idx === String(idx)));
  }
  function clear() {
    slicesEls.forEach(el => el.classList.remove('dim'));
    legendItems.forEach(el => el.classList.remove('active'));
  }
  slicesEls.forEach(el => {
    el.addEventListener('mouseenter', () => highlight(el.dataset.idx));
    el.addEventListener('mouseleave', clear);
    el.addEventListener('click', () => highlight(el.dataset.idx));
  });
  legendItems.forEach(el => {
    el.addEventListener('mouseenter', () => highlight(el.dataset.idx));
    el.addEventListener('mouseleave', clear);
  });
}

// ─── Year overview trend chart ───

function renderYearTrend(state) {
  const container = document.getElementById('year-trend');
  if (!container) return;
  if (state.selectedMonth !== 'all') {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  const yearTxs = App.getYearTransactions();
  const monthly = Array.from({ length: 12 }, () => ({ income: 0, expense: 0 }));
  for (const t of yearTxs) {
    const m = t.date.getUTCMonth();
    if (isPersonalIncome(t)) monthly[m].income += t.amount;
    else if (t.type === 'EXPENSE') monthly[m].expense += getPersonalExpenseAbs(t);
  }
  const max = Math.max(1, ...monthly.flatMap(m => [m.income, m.expense]));
  container.innerHTML = `
    <h3>Trend ${state.selectedYear}</h3>
    <div class="trend-legend">
      <span class="legend-dot legend-income"></span> Inntekt
      <span class="legend-dot legend-expense"></span> Forbruk
    </div>
    <div class="trend-chart">
      ${monthly.map((m, i) => {
        const incH = (m.income / max) * 100;
        const expH = (m.expense / max) * 100;
        const empty = m.income === 0 && m.expense === 0 ? 'empty' : '';
        return `
          <div class="trend-col ${empty}">
            <div class="trend-bars">
              <div class="trend-bar trend-income" style="height:${incH}%" title="Inntekt: ${fmtMoney(m.income)}"></div>
              <div class="trend-bar trend-expense" style="height:${expH}%" title="Forbruk: ${fmtMoney(m.expense)}"></div>
            </div>
            <div class="trend-label">${MONTH_LABELS_SHORT[i]}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// ─── Filters & table ───

function renderFilters(state) {
  const typeSel = document.getElementById('filter-type');
  const catSel = document.getElementById('filter-category');
  const utleggSel = document.getElementById('filter-utlegg');

  typeSel.innerHTML = [['all', 'Alle typer'], ...Parser.TRANSACTION_TYPES.map(t => [t, typeLabel(t)])]
    .map(([v, l]) => `<option value="${v}" ${v === state.filters.type ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('');

  const catOpts = [['all', 'Alle kategorier'], ...state.config.categories.map(c => [c.id, c.label])];
  catSel.innerHTML = catOpts
    .map(([v, l]) => `<option value="${v}" ${v === state.filters.category ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('');

  // Utlegg filter uses dynamic options (all parties + their refusjon variants)
  const utleggValues = ['all', 'NORMAL'];
  for (const p of state.config.parties) utleggValues.push('UTLEGG_' + p.id);
  for (const p of state.config.parties) utleggValues.push('REFUSJON_' + p.id);
  utleggSel.innerHTML = utleggValues.map(v => {
    const label = v === 'all' ? 'Alle utlegg' : Parser.utleggDynamicLabel(v, state.config);
    return `<option value="${v}" ${v === state.filters.utlegg ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  }).join('');

  typeSel.onchange = e => App.setFilter('type', e.target.value);
  catSel.onchange = e => App.setFilter('category', e.target.value);
  utleggSel.onchange = e => App.setFilter('utlegg', e.target.value);
}

function rowClass(type) {
  if (type === 'TRANSFER') return 'row-transfer';
  if (type === 'INCOME' || type === 'REFUND') return 'row-income';
  if (type === 'SAVINGS') return 'row-savings';
  return 'row-expense';
}

function renderTable(rows, config) {
  const tbody = document.querySelector('#tx-table tbody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty">Ingen transaksjoner matcher filteret.</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(t => {
    const utleggOpts = Parser.utleggOptionsForType(t.type, config);
    let utleggValue = utleggOpts.includes(t.utlegg) ? t.utlegg : 'NORMAL';
    // Keep "ghost" option if tx has utlegg from deleted party
    if (!utleggOpts.includes(t.utlegg) && t.utlegg !== 'NORMAL') {
      utleggOpts.push(t.utlegg);
      utleggValue = t.utlegg;
    }
    const parsed = Parser.parseUtlegg(utleggValue);
    const showWeight = parsed.kind === 'UTLEGG';
    const weight = typeof t.utleggWeight === 'number' ? t.utleggWeight : 100;
    const rowExtra = utleggValue !== 'NORMAL' ? `utlegg-${parsed.kind.toLowerCase()}` : '';

    const catOpts = config.categories.slice();
    if (t.category && !catOpts.some(c => c.id === t.category)) {
      catOpts.push({ id: t.category, label: t.category });
    }

    const periodTag = t._periodized === 'move'
      ? `<span class="period-tag" title="Flyttet fra ${monthLabelFromKey(t._originalMonthKey)}" data-period-real="${escapeHtml(t._originalId || t.id)}">↻</span>`
      : (t._periodized === 'split'
          ? `<span class="period-tag" title="Fordelt over ${t._splitTotal} måneder (del ${t._splitIndex + 1}/${t._splitTotal} — original ${monthLabelFromKey(t._originalMonthKey)})" data-period-real="${escapeHtml(t._originalId)}">⋮</span>`
          : '');
    const realId = t._originalId || t.id;

    return `
      <tr class="${rowClass(t.type)} ${rowExtra} ${t._periodized ? 'is-periodized' : ''}" data-id="${escapeHtml(t.id)}" data-real-id="${escapeHtml(realId)}">
        <td class="td-date">
          <button class="date-btn" title="Periodisering" data-real-id="${escapeHtml(realId)}">${escapeHtml(t.dateStr)}</button>
          ${periodTag}
        </td>
        <td class="td-desc" title="${escapeHtml(t.description)}">${escapeHtml(t.description)}${t.matchedRule ? '<span class="rule-tag" title="Lagret regel">●</span>' : ''}</td>
        <td class="td-amount">${fmtMoneySigned(t.amount)}</td>
        <td class="td-type">
          <select class="cell-type">
            ${Parser.TRANSACTION_TYPES.map(opt => `<option value="${opt}" ${opt === t.type ? 'selected' : ''}>${escapeHtml(typeLabel(opt))}</option>`).join('')}
          </select>
        </td>
        <td class="td-category">
          <select class="cell-category" ${t.type !== 'EXPENSE' ? 'disabled' : ''}>
            <option value="" ${!t.category ? 'selected' : ''}>—</option>
            ${catOpts.map(c => `<option value="${escapeHtml(c.id)}" ${c.id === t.category ? 'selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}
          </select>
        </td>
        <td class="td-utlegg">
          <div class="utlegg-cell">
            <select class="cell-utlegg" ${utleggOpts.length === 1 ? 'disabled' : ''}>
              ${utleggOpts.map(u => `<option value="${u}" ${u === utleggValue ? 'selected' : ''}>${escapeHtml(Parser.utleggDynamicLabel(u, config))}</option>`).join('')}
            </select>
            <input class="cell-weight" type="number" min="0" max="100" step="5"
                   value="${weight}"
                   title="Andel som dekkes av motpart (0-100%)"
                   ${showWeight ? '' : 'hidden'} />
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('tr').forEach(tr => {
    const id = tr.dataset.id;
    const realId = tr.dataset.realId || id;
    const typeSel = tr.querySelector('.cell-type');
    const catSel = tr.querySelector('.cell-category');
    const utleggSel = tr.querySelector('.cell-utlegg');
    const weightInp = tr.querySelector('.cell-weight');
    const dateBtn = tr.querySelector('.date-btn');
    if (typeSel) typeSel.addEventListener('change', e => App.updateTransaction(id, { type: e.target.value, utlegg: 'NORMAL' }));
    if (catSel) catSel.addEventListener('change', e => App.updateTransaction(id, { category: e.target.value }));
    if (utleggSel) utleggSel.addEventListener('change', e => App.updateTransaction(id, { utlegg: e.target.value }));
    if (weightInp) weightInp.addEventListener('change', e => App.updateTransaction(id, { utleggWeight: e.target.value }));
    if (dateBtn) dateBtn.addEventListener('click', () => openPeriodization(realId));
  });
}

function monthLabelFromKey(key) {
  if (!key) return '';
  const [y, m] = String(key).split('-').map(Number);
  if (!y || !m) return key;
  return `${MONTH_LABELS_LONG[m - 1]} ${y}`;
}

// ─── Preview ───

function renderPreview(rows, state) {
  const meta = document.getElementById('preview-meta');
  const tbody = document.querySelector('#preview-table tbody');
  const filesMeta = rows.filesMeta || [];
  const totalCount = rows.length;
  const fileSummary = filesMeta.map(f =>
    `<span class="preview-file"><strong>${escapeHtml(f.name)}</strong>: ${f.count} ${f.count === 1 ? 'transaksjon' : 'transaksjoner'}${f.error ? ' <em>(' + escapeHtml(f.error) + ')</em>' : ''}</span>`
  ).join('');

  const existingIds = new Set((state && state.transactions ? state.transactions : []).map(t => t.id));
  let newCount = 0, dupes = 0;
  for (const t of rows) {
    if (existingIds.has(t.id)) dupes++;
    else newCount++;
  }

  meta.innerHTML = `
    <div class="preview-stat">
      <span class="preview-stat-label">Funnet</span>
      <span class="preview-stat-value">${totalCount} ${totalCount === 1 ? 'transaksjon' : 'transaksjoner'}</span>
    </div>
    <div class="preview-stat">
      <span class="preview-stat-label">Nye</span>
      <span class="preview-stat-value">${newCount}</span>
    </div>
    ${dupes > 0 ? `
      <div class="preview-stat">
        <span class="preview-stat-label">Duplikater</span>
        <span class="preview-stat-value muted">${dupes}</span>
      </div>` : ''}
    <div class="preview-files">${fileSummary}</div>
  `;
  const sample = rows.slice(0, 5);
  tbody.innerHTML = sample.map(t => `
    <tr class="${rowClass(t.type)}">
      <td class="td-date">${escapeHtml(t.dateStr)}</td>
      <td class="td-desc">${escapeHtml(t.description)}</td>
      <td class="td-amount">${fmtMoneySigned(t.amount)}</td>
    </tr>
  `).join('');
}

// ─── Settings modal ───

let settingsDraft = null;

function openSettings(currentConfig) {
  settingsDraft = JSON.parse(JSON.stringify(currentConfig));
  document.getElementById('settings-overlay').hidden = false;
  document.getElementById('settings-overlay').classList.add('show');
  renderSettings();
}

function closeSettings() {
  document.getElementById('settings-overlay').classList.remove('show');
  document.getElementById('settings-overlay').hidden = true;
  settingsDraft = null;
}

function renderSettings() {
  if (!settingsDraft) return;
  const body = document.getElementById('settings-body');
  const activeTab = body.dataset.tab || 'categories';
  body.innerHTML = `
    <div class="settings-tabs">
      <button class="settings-tab ${activeTab === 'categories' ? 'active' : ''}" data-stab="categories">Kategorier</button>
      <button class="settings-tab ${activeTab === 'parties' ? 'active' : ''}" data-stab="parties">Utleggstyper</button>
    </div>
    <div class="settings-list">
      ${activeTab === 'categories' ? renderCategoriesEditor() : renderPartiesEditor()}
    </div>
    <div class="settings-foot">
      <button class="btn btn-link settings-reset">Tilbakestill til standard</button>
      <div class="settings-foot-actions">
        <button class="btn btn-ghost settings-cancel">Avbryt</button>
        <button class="btn btn-primary settings-save">Lagre</button>
      </div>
    </div>
  `;
  body.querySelectorAll('.settings-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      body.dataset.tab = btn.dataset.stab;
      renderSettings();
    });
  });
  bindSettingsListEvents();
  body.querySelector('.settings-cancel').addEventListener('click', closeSettings);
  body.querySelector('.settings-save').addEventListener('click', () => {
    App.updateConfig(settingsDraft);
    closeSettings();
    App.showToast('Innstillinger lagret', 'success');
  });
  body.querySelector('.settings-reset').addEventListener('click', () => {
    if (!confirm('Tilbakestille til standardinnstillinger? Dine egendefinerte kategorier og utleggstyper forsvinner.')) return;
    settingsDraft = Parser.defaultConfig();
    renderSettings();
  });
}

function renderCategoriesEditor() {
  return `
    <ul class="settings-rows">
      ${settingsDraft.categories.map((c, i) => `
        <li class="settings-row" data-i="${i}">
          <input type="text" class="setting-input cat-label" value="${escapeHtml(c.label)}" placeholder="Navn" />
          <button class="btn btn-link cat-delete" title="Slett">✕</button>
        </li>`).join('')}
    </ul>
    <button class="btn btn-ghost btn-add cat-add">+ Legg til kategori</button>
  `;
}

function renderPartiesEditor() {
  return `
    <ul class="settings-rows">
      ${settingsDraft.parties.map((p, i) => `
        <li class="settings-row party-row" data-i="${i}">
          <input type="text" class="setting-input party-id" value="${escapeHtml(p.id)}" placeholder="ID" maxlength="20" />
          <input type="text" class="setting-input party-label" value="${escapeHtml(p.label)}" placeholder="Etikett" />
          <label class="weight-label">
            <span>Standard %</span>
            <input type="number" class="setting-input party-weight" min="0" max="100" step="5" value="${p.defaultWeight}" />
          </label>
          <button class="btn btn-link party-delete" title="Slett">✕</button>
        </li>`).join('')}
    </ul>
    <button class="btn btn-ghost btn-add party-add">+ Legg til utleggstype</button>
  `;
}

function bindSettingsListEvents() {
  const body = document.getElementById('settings-body');
  const tab = body.dataset.tab || 'categories';

  if (tab === 'categories') {
    body.querySelectorAll('.cat-label').forEach(inp => {
      inp.addEventListener('input', e => {
        const i = +e.target.closest('.settings-row').dataset.i;
        settingsDraft.categories[i].label = e.target.value;
      });
    });
    body.querySelectorAll('.cat-delete').forEach(btn => {
      btn.addEventListener('click', e => {
        const i = +e.target.closest('.settings-row').dataset.i;
        settingsDraft.categories.splice(i, 1);
        renderSettings();
      });
    });
    body.querySelector('.cat-add').addEventListener('click', () => {
      const idx = settingsDraft.categories.length + 1;
      let id = `Custom${idx}`;
      while (settingsDraft.categories.some(c => c.id === id)) id += '_';
      settingsDraft.categories.push({ id, label: 'Ny kategori' });
      renderSettings();
    });
  } else {
    body.querySelectorAll('.party-id').forEach(inp => {
      inp.addEventListener('input', e => {
        const i = +e.target.closest('.settings-row').dataset.i;
        const cleaned = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
        e.target.value = cleaned;
        settingsDraft.parties[i].id = cleaned || 'X';
      });
    });
    body.querySelectorAll('.party-label').forEach(inp => {
      inp.addEventListener('input', e => {
        const i = +e.target.closest('.settings-row').dataset.i;
        settingsDraft.parties[i].label = e.target.value;
      });
    });
    body.querySelectorAll('.party-weight').forEach(inp => {
      inp.addEventListener('change', e => {
        const i = +e.target.closest('.settings-row').dataset.i;
        const v = Math.max(0, Math.min(100, Number(e.target.value)));
        e.target.value = v;
        settingsDraft.parties[i].defaultWeight = v;
      });
    });
    body.querySelectorAll('.party-delete').forEach(btn => {
      btn.addEventListener('click', e => {
        const i = +e.target.closest('.settings-row').dataset.i;
        settingsDraft.parties.splice(i, 1);
        renderSettings();
      });
    });
    body.querySelector('.party-add').addEventListener('click', () => {
      let id = 'NY';
      let n = 1;
      while (settingsDraft.parties.some(p => p.id === id)) id = `NY${++n}`;
      settingsDraft.parties.push({ id, label: 'Ny utleggstype', defaultWeight: 50 });
      renderSettings();
    });
  }
}

// ─── Main render ───

function safeRun(name, fn) {
  try { fn(); }
  catch (err) { console.error(`UI render error in ${name}:`, err); }
}

function render(state) {
  let filtered = [];
  let monthOnly = [];
  try {
    filtered = App.getFilteredTransactions();
    const effective = App.getEffectiveTransactions();
    monthOnly = effective.filter(t => {
      if (t.date.getUTCFullYear() !== state.selectedYear) return false;
      if (state.selectedMonth !== 'all') {
        const m = String(t.date.getUTCMonth() + 1).padStart(2, '0');
        if (m !== state.selectedMonth) return false;
      }
      return true;
    });
  } catch (err) {
    console.error('Filter error:', err);
  }

  safeRun('renderYearTabs', () => renderYearTabs(state));
  safeRun('renderMonthTabs', () => renderMonthTabs(state));
  safeRun('renderSummary', () => renderSummary(monthOnly));
  safeRun('renderOutstanding', () => renderOutstanding(monthOnly, state.config));
  safeRun('renderTopCategories', () => renderTopCategories(monthOnly));
  safeRun('renderYearTrend', () => renderYearTrend(state));
  safeRun('renderPieChart', () => renderPieChart(monthOnly));
  safeRun('renderFilters', () => renderFilters(state));
  safeRun('renderTable', () => renderTable(filtered, state.config));

  const countEl = document.getElementById('tx-count');
  if (countEl) countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'transaksjon' : 'transaksjoner'}`;

  const periodEl = document.getElementById('period-label');
  if (periodEl) {
    if (state.selectedMonth === 'all') {
      periodEl.textContent = `Hele ${state.selectedYear}`;
    } else {
      const idx = parseInt(state.selectedMonth, 10) - 1;
      periodEl.textContent = `${MONTH_LABELS_LONG[idx]} ${state.selectedYear}`;
    }
  }
}

// ─── Periodization modal ───

let periodDraft = null;
let periodRealId = null;

function openPeriodization(realId) {
  const tx = App.findRealTransaction(realId);
  if (!tx) return;
  periodRealId = realId;
  const existing = App.state.periodization[realId];
  const origMonthKey = `${tx.date.getUTCFullYear()}-${String(tx.date.getUTCMonth() + 1).padStart(2, '0')}`;

  if (existing && existing.type === 'move') {
    periodDraft = { mode: 'move', targetMonth: existing.targetMonth || origMonthKey };
  } else if (existing && existing.type === 'split') {
    periodDraft = { mode: 'split', parts: existing.parts.map(p => ({ ...p })) };
  } else {
    periodDraft = { mode: 'original', targetMonth: origMonthKey };
  }
  periodDraft._origMonthKey = origMonthKey;
  periodDraft._tx = tx;

  const overlay = document.getElementById('period-overlay');
  overlay.hidden = false;
  overlay.classList.add('show');
  renderPeriodization();
}

function closePeriodization() {
  const overlay = document.getElementById('period-overlay');
  overlay.classList.remove('show');
  overlay.hidden = true;
  periodDraft = null;
  periodRealId = null;
}

function renderPeriodization() {
  if (!periodDraft) return;
  const body = document.getElementById('period-body');
  const tx = periodDraft._tx;
  const incomeMode = tx.type === 'INCOME';
  const intro = incomeMode
    ? 'Marker hvilken måned denne inntekten ble opptjent, eller fordel den over flere måneder.'
    : 'Flytt utgiften til måneden den faktisk tilhører, eller fordel den over flere måneder.';

  body.innerHTML = `
    <div class="period-intro">${intro}</div>
    <div class="period-meta">
      <div><span class="period-meta-label">Dato</span><strong>${escapeHtml(formatDate(tx.date))}</strong></div>
      <div><span class="period-meta-label">Beskrivelse</span><strong>${escapeHtml(tx.description)}</strong></div>
      <div><span class="period-meta-label">Beløp</span><strong>${escapeHtml(fmtMoneySigned(tx.amount))}</strong></div>
    </div>
    <div class="period-mode-tabs">
      <button class="period-mode ${periodDraft.mode === 'original' ? 'active' : ''}" data-mode="original">Behold original</button>
      <button class="period-mode ${periodDraft.mode === 'move' ? 'active' : ''}" data-mode="move">${incomeMode ? 'Opptjent måned' : 'Flytt til måned'}</button>
      <button class="period-mode ${periodDraft.mode === 'split' ? 'active' : ''}" data-mode="split">Fordel over måneder</button>
    </div>
    <div class="period-pane">
      ${renderPeriodizationPane()}
    </div>
    <div class="period-foot">
      <button class="btn btn-link period-reset">Slett periodisering</button>
      <div class="period-foot-actions">
        <button class="btn btn-ghost period-cancel">Avbryt</button>
        <button class="btn btn-primary period-save">Lagre</button>
      </div>
    </div>
  `;

  body.querySelectorAll('.period-mode').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      if (mode === periodDraft.mode) return;
      if (mode === 'move') {
        periodDraft.mode = 'move';
        periodDraft.targetMonth = periodDraft.targetMonth || periodDraft._origMonthKey;
      } else if (mode === 'split') {
        periodDraft.mode = 'split';
        if (!Array.isArray(periodDraft.parts) || !periodDraft.parts.length) {
          periodDraft.parts = [
            { month: periodDraft._origMonthKey, weight: 1 },
            { month: nextMonth(periodDraft._origMonthKey), weight: 1 },
            { month: nextMonth(periodDraft._origMonthKey, 2), weight: 1 }
          ];
        }
      } else {
        periodDraft.mode = 'original';
      }
      renderPeriodization();
    });
  });

  bindPeriodizationPaneEvents();

  body.querySelector('.period-cancel').addEventListener('click', closePeriodization);
  body.querySelector('.period-reset').addEventListener('click', () => {
    App.setPeriodization(periodRealId, null);
    closePeriodization();
    App.showToast('Periodisering fjernet', 'info');
  });
  body.querySelector('.period-save').addEventListener('click', savePeriodizationDraft);
}

function renderPeriodizationPane() {
  if (periodDraft.mode === 'original') {
    return `<p class="period-hint">Transaksjonen forblir i sin opprinnelige måned (${escapeHtml(monthLabelFromKey(periodDraft._origMonthKey))}).</p>`;
  }
  if (periodDraft.mode === 'move') {
    return `
      <label class="period-field">
        <span class="period-field-label">Tilhører måned</span>
        <input type="month" class="period-month-input setting-input" value="${escapeHtml(periodDraft.targetMonth || periodDraft._origMonthKey)}" />
      </label>
    `;
  }
  // split
  const total = periodDraft.parts.reduce((s, p) => s + Number(p.weight || 0), 0) || 1;
  return `
    <ul class="period-split-list">
      ${periodDraft.parts.map((p, i) => {
        const pct = (Number(p.weight || 0) / total) * 100;
        const amt = periodDraft._tx.amount * (Number(p.weight || 0) / total);
        return `
          <li class="period-split-row" data-i="${i}">
            <input type="month" class="period-split-month setting-input" value="${escapeHtml(p.month || periodDraft._origMonthKey)}" />
            <input type="number" class="period-split-weight setting-input" min="0" step="0.5" value="${Number(p.weight) || 0}" title="Vekt" />
            <span class="period-split-info">${pct.toFixed(1)}% → ${escapeHtml(fmtMoneySigned(amt))}</span>
            <button class="btn btn-link period-split-remove" title="Fjern">✕</button>
          </li>`;
      }).join('')}
    </ul>
    <div class="period-split-actions">
      <button class="btn btn-ghost period-split-add">+ Legg til måned</button>
      <button class="btn btn-link period-split-equalize">Lik fordeling</button>
    </div>
    <p class="period-hint">Beskrivelser blir automatisk merket med <code>(1/${periodDraft.parts.length})</code>, <code>(2/${periodDraft.parts.length})</code> osv. i listene.</p>
  `;
}

function bindPeriodizationPaneEvents() {
  const body = document.getElementById('period-body');
  if (periodDraft.mode === 'move') {
    const inp = body.querySelector('.period-month-input');
    if (inp) inp.addEventListener('change', e => { periodDraft.targetMonth = e.target.value; });
  }
  if (periodDraft.mode === 'split') {
    body.querySelectorAll('.period-split-month').forEach(inp => {
      inp.addEventListener('change', e => {
        const i = +e.target.closest('.period-split-row').dataset.i;
        periodDraft.parts[i].month = e.target.value;
        renderPeriodization();
      });
    });
    body.querySelectorAll('.period-split-weight').forEach(inp => {
      inp.addEventListener('change', e => {
        const i = +e.target.closest('.period-split-row').dataset.i;
        periodDraft.parts[i].weight = Math.max(0, Number(e.target.value) || 0);
        renderPeriodization();
      });
    });
    body.querySelectorAll('.period-split-remove').forEach(btn => {
      btn.addEventListener('click', e => {
        const i = +e.target.closest('.period-split-row').dataset.i;
        periodDraft.parts.splice(i, 1);
        if (!periodDraft.parts.length) periodDraft.parts = [{ month: periodDraft._origMonthKey, weight: 1 }];
        renderPeriodization();
      });
    });
    body.querySelector('.period-split-add').addEventListener('click', () => {
      const last = periodDraft.parts[periodDraft.parts.length - 1];
      const next = last ? nextMonth(last.month) : periodDraft._origMonthKey;
      periodDraft.parts.push({ month: next, weight: 1 });
      renderPeriodization();
    });
    body.querySelector('.period-split-equalize').addEventListener('click', () => {
      periodDraft.parts = periodDraft.parts.map(p => ({ ...p, weight: 1 }));
      renderPeriodization();
    });
  }
}

function savePeriodizationDraft() {
  if (!periodRealId || !periodDraft) return;
  if (periodDraft.mode === 'original') {
    App.setPeriodization(periodRealId, null);
  } else if (periodDraft.mode === 'move') {
    if (!periodDraft.targetMonth || periodDraft.targetMonth === periodDraft._origMonthKey) {
      App.setPeriodization(periodRealId, null);
    } else {
      App.setPeriodization(periodRealId, { type: 'move', targetMonth: periodDraft.targetMonth });
    }
  } else if (periodDraft.mode === 'split') {
    const valid = (periodDraft.parts || []).filter(p => p.month && Number(p.weight) > 0);
    if (valid.length < 2) {
      alert('Velg minst to måneder med vekt > 0.');
      return;
    }
    App.setPeriodization(periodRealId, {
      type: 'split',
      parts: valid.map(p => ({ month: p.month, weight: Number(p.weight) }))
    });
  }
  closePeriodization();
  App.showToast('Periodisering lagret', 'success');
}

function nextMonth(monthKey, offset = 1) {
  const [y, m] = String(monthKey || '').split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatDate(d) {
  if (!d) return '';
  return Parser.formatDate(d);
}

window.UI = { render, renderPreview, openSettings, closeSettings, openPeriodization, closePeriodization };

document.addEventListener('click', e => {
  if (e.target.id === 'period-overlay') closePeriodization();
});

// Click outside to close settings
document.addEventListener('click', e => {
  if (e.target.id === 'settings-overlay') closeSettings();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeSettings();
});
