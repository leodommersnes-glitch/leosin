// app.js — hovedlogikk, state, persistens

const STATE_KEY = 'pengeflyt_state';

const state = {
  transactions: [],
  selectedYear: new Date().getUTCFullYear(),
  selectedMonth: 'all',
  filters: { type: 'all', category: 'all', utlegg: 'all' },
  config: (() => { try { return Parser.loadConfig(); } catch (e) { console.error('loadConfig failed:', e); return Parser.defaultConfig(); } })(),
  periodization: (() => { try { return Parser.loadPeriodization(); } catch (e) { console.error('loadPeriodization failed:', e); return {}; } })(),
  customMonths: []
};

const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const fileList = document.getElementById('file-list');
const analyzeBtn = document.getElementById('analyze-btn');
const resetBtn = document.getElementById('reset-btn');
const learnBtn = document.getElementById('learn-btn');
const settingsBtn = document.getElementById('settings-btn');
const exportBtn = document.getElementById('export-btn');
const clearDataBtn = document.getElementById('clear-data-btn');
const dashboard = document.getElementById('dashboard');
const uploadSection = document.getElementById('upload-section');
const previewSection = document.getElementById('preview-section');
const previewConfirmBtn = document.getElementById('preview-confirm');
const previewCancelBtn = document.getElementById('preview-cancel');
const toast = document.getElementById('toast');

let pendingFiles = [];
let pendingAnalysis = null;

// ─── Persistence ───

function saveState() {
  try {
    const data = {
      transactions: state.transactions.map(t => ({ ...t, date: t.date.toISOString() }))
    };
    localStorage.setItem(STATE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Kunne ikke lagre state:', err);
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!data.transactions) return [];
    return data.transactions.map(t => ({
      ...t,
      date: new Date(t.date),
      utlegg: t.utlegg || 'NORMAL',
      utleggWeight: typeof t.utleggWeight === 'number' ? t.utleggWeight : 100
    }));
  } catch {
    return [];
  }
}

function clearAllData() {
  try { localStorage.removeItem(STATE_KEY); } catch {}
  state.transactions = [];
}

// ─── UI helpers ───

function showToast(msg, kind = 'info') {
  toast.textContent = msg;
  toast.className = `toast toast-${kind} show`;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove('show'), 2800);
}

function setPendingFiles(files) {
  pendingFiles = Array.from(files);
  renderFileList();
  analyzeBtn.disabled = pendingFiles.length === 0;
}

function renderFileList() {
  fileList.innerHTML = '';
  pendingFiles.forEach((f, i) => {
    const el = document.createElement('div');
    el.className = 'file-chip';
    el.innerHTML = `
      <span class="file-chip-name">${escapeHtml(f.name)}</span>
      <span class="file-chip-size">${formatSize(f.size)}</span>
      <button class="file-chip-remove" data-i="${i}" aria-label="Fjern">×</button>
    `;
    fileList.appendChild(el);
  });
  fileList.querySelectorAll('.file-chip-remove').forEach(btn => {
    btn.addEventListener('click', e => {
      const i = +e.currentTarget.dataset.i;
      pendingFiles.splice(i, 1);
      renderFileList();
      analyzeBtn.disabled = pendingFiles.length === 0;
    });
  });
}

function formatSize(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// ─── Drag & drop ───

['dragenter', 'dragover'].forEach(evt => {
  dropZone.addEventListener(evt, e => {
    e.preventDefault(); e.stopPropagation();
    dropZone.classList.add('dragging');
  });
});
['dragleave', 'drop'].forEach(evt => {
  dropZone.addEventListener(evt, e => {
    e.preventDefault(); e.stopPropagation();
    dropZone.classList.remove('dragging');
  });
});
dropZone.addEventListener('drop', e => {
  const files = e.dataTransfer.files;
  if (files && files.length) setPendingFiles([...pendingFiles, ...files]);
});
dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener('change', e => {
  if (e.target.files && e.target.files.length) {
    setPendingFiles([...pendingFiles, ...e.target.files]);
  }
  fileInput.value = '';
});

// ─── Upload flow ───

analyzeBtn.addEventListener('click', async () => {
  if (!pendingFiles.length) return;
  analyzeBtn.disabled = true;
  analyzeBtn.textContent = 'Analyserer…';
  try {
    const rows = await Parser.parseFiles(pendingFiles);
    if (!rows.length) {
      alert('Fant ingen transaksjoner i filene. Kontroller at filen inneholder dato-, beløp- og beskrivelseskolonner.');
      analyzeBtn.disabled = false;
      analyzeBtn.textContent = 'Analyser';
      return;
    }
    pendingAnalysis = rows;
    showPreview(rows);
  } catch (err) {
    console.error(err);
    alert('Kunne ikke lese filen: ' + err.message);
  } finally {
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = 'Analyser';
  }
});

previewConfirmBtn.addEventListener('click', () => {
  if (!pendingAnalysis) return;
  const existingIds = new Set(state.transactions.map(t => t.id));
  // Behold eksisterende type/kategori/utlegg på dupes (brukerens redigeringer vinner)
  const existingMap = new Map(state.transactions.map(t => [t.id, t]));
  let added = 0, dupes = 0;
  for (const t of pendingAnalysis) {
    if (existingIds.has(t.id)) { dupes++; continue; }
    state.transactions.push(t);
    existingMap.set(t.id, t);
    added++;
  }
  // Velg månedsfanen som matcher første nye transaksjon
  if (added && pendingAnalysis.length) {
    const sample = pendingAnalysis[0];
    state.selectedYear = sample.date.getUTCFullYear();
    state.selectedMonth = String(sample.date.getUTCMonth() + 1).padStart(2, '0');
  }
  pendingFiles = [];
  renderFileList();
  pendingAnalysis = null;
  saveState();
  showDashboard();

  if (dupes > 0) {
    showToast(`La til ${added} nye transaksjoner — hoppet over ${dupes} duplikater`, 'success');
  } else {
    showToast(`La til ${added} ${added === 1 ? 'transaksjon' : 'transaksjoner'}`, 'success');
  }
  const ruleCount = Object.keys(Parser.loadRules()).length;
  if (ruleCount > 0 && added > 0) {
    const matched = state.transactions.filter(r => r.matchedRule).length;
    if (matched > 0) {
      setTimeout(() => showToast(`${matched} transaksjoner matchet lagrede regler`, 'info'), 600);
    }
  }
});

previewCancelBtn.addEventListener('click', () => {
  pendingAnalysis = null;
  previewSection.hidden = true;
  if (state.transactions.length) showDashboard();
  else uploadSection.hidden = false;
});

resetBtn.addEventListener('click', () => {
  pendingFiles = [];
  pendingAnalysis = null;
  renderFileList();
  analyzeBtn.disabled = true;
  uploadSection.hidden = false;
  previewSection.hidden = true;
  dashboard.hidden = true;
});

learnBtn.addEventListener('click', () => {
  if (!state.transactions.length) return;
  const res = Parser.learnFromTransactions(state.transactions);
  if (res.saved === 0) {
    showToast(`Ingen nye endringer å lagre (${res.total} regler totalt)`, 'info');
  } else {
    showToast(`Lagret ${res.saved} ${res.saved === 1 ? 'regel' : 'regler'} — ${res.total} totalt`, 'success');
  }
});

if (clearDataBtn) {
  clearDataBtn.addEventListener('click', () => {
    if (!state.transactions.length) return;
    if (!confirm(`Slette alle ${state.transactions.length} transaksjoner? Lagrede regler beholdes, men periodiseringer fjernes.`)) return;
    clearAllData();
    state.periodization = {};
    Parser.clearPeriodization();
    saveState();
    pendingFiles = [];
    renderFileList();
    analyzeBtn.disabled = true;
    dashboard.hidden = true;
    previewSection.hidden = true;
    uploadSection.hidden = false;
    showToast('Alle transaksjoner slettet', 'info');
  });
}

// ─── Views ───

function showDashboard() {
  uploadSection.hidden = true;
  previewSection.hidden = true;
  dashboard.hidden = false;
  UI.render(state);
}

function showPreview(rows) {
  uploadSection.hidden = true;
  dashboard.hidden = true;
  previewSection.hidden = false;
  UI.renderPreview(rows, state);
}

// ─── Filters / state mutations ───

function getEffectiveTransactions() {
  return Parser.expandTransactions(state.transactions, state.periodization);
}

function getFilteredTransactions() {
  return getEffectiveTransactions().filter(t => {
    const y = t.date.getUTCFullYear();
    if (y !== state.selectedYear) return false;
    if (state.selectedMonth !== 'all') {
      const m = String(t.date.getUTCMonth() + 1).padStart(2, '0');
      if (m !== state.selectedMonth) return false;
    }
    if (state.filters.type !== 'all' && t.type !== state.filters.type) return false;
    if (state.filters.category !== 'all' && t.category !== state.filters.category) return false;
    if (state.filters.utlegg !== 'all' && t.utlegg !== state.filters.utlegg) return false;
    return true;
  });
}

function getYearTransactions() {
  return getEffectiveTransactions().filter(t => t.date.getUTCFullYear() === state.selectedYear);
}

function findRealTransaction(id) {
  const realId = Parser.getRealId(id);
  return state.transactions.find(t => t.id === realId);
}

function setPeriodization(realId, rule) {
  if (!rule) {
    delete state.periodization[realId];
  } else {
    state.periodization[realId] = rule;
  }
  Parser.savePeriodization(state.periodization);
  UI.render(state);
}

function addCustomMonth(year) {
  // Add a year to the year tabs even if there's no data yet.
  const y = Number(year);
  if (!y) return;
  if (!state.customMonths.includes(y)) state.customMonths.push(y);
  state.selectedYear = y;
  UI.render(state);
}

function updateTransaction(id, patch) {
  const realId = Parser.getRealId(id);
  const idx = state.transactions.findIndex(t => t.id === realId);
  if (idx === -1) return;
  state.transactions[idx] = { ...state.transactions[idx], ...patch };
  const tx = state.transactions[idx];
  if (patch.type && patch.type !== 'EXPENSE') {
    tx.category = '';
  } else if (patch.type === 'EXPENSE' && !tx.category) {
    tx.category = Parser.classifyCategory(tx.description, 'EXPENSE');
  }
  // When utlegg changes, default weight to that party's default
  if ('utlegg' in patch) {
    const parsed = Parser.parseUtlegg(tx.utlegg);
    if (parsed.kind === 'UTLEGG' && parsed.partyId) {
      tx.utleggWeight = Parser.partyDefaultWeight(parsed.partyId, state.config);
    } else if (parsed.kind === 'NORMAL') {
      tx.utleggWeight = 100;
    }
  }
  if ('utleggWeight' in patch) {
    tx.utleggWeight = Math.max(0, Math.min(100, Number(patch.utleggWeight)));
  }
  saveState();
  UI.render(state);
}

function updateConfig(newConfig) {
  state.config = newConfig;
  Parser.saveConfig(newConfig);
  UI.render(state);
}

function getConfig() { return state.config; }

function setYear(year) {
  state.selectedYear = +year;
  state.selectedMonth = 'all';
  UI.render(state);
}

function setMonth(month) {
  state.selectedMonth = month;
  UI.render(state);
}

function setFilter(key, value) {
  state.filters[key] = value;
  UI.render(state);
}

window.App = {
  state,
  getFilteredTransactions,
  getYearTransactions,
  getEffectiveTransactions,
  findRealTransaction,
  updateTransaction,
  updateConfig,
  getConfig,
  setPeriodization,
  addCustomMonth,
  setYear,
  setMonth,
  setFilter,
  showToast
};

if (settingsBtn) {
  settingsBtn.addEventListener('click', () => UI.openSettings(state.config));
}

// ─── Excel export ───

const MONTH_NAMES_NB = ['Januar', 'Februar', 'Mars', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Desember'];

function buildExportAoa() {
  const rows = getEffectiveTransactions().filter(t => {
    if (t.date.getUTCFullYear() !== state.selectedYear) return false;
    if (state.selectedMonth !== 'all') {
      const m = String(t.date.getUTCMonth() + 1).padStart(2, '0');
      if (m !== state.selectedMonth) return false;
    }
    return true;
  }).sort((a, b) => a.date - b.date);

  const headers = ['Dato', 'Beskrivelse', 'Kategori', 'Totalbeløp', 'Vekting', 'Min andel', 'Refusjonskrav'];

  const dataRows = rows.map(t => {
    const total = t.amount;
    const parsed = Parser.parseUtlegg(t.utlegg);
    let vekting = '100% Meg';
    let refusjon = 0;
    let minAndel = total;

    if (parsed.kind === 'UTLEGG') {
      const party = (state.config.parties || []).find(p => p.id === parsed.partyId);
      const label = party ? party.label : parsed.partyId;
      const w = typeof t.utleggWeight === 'number' ? t.utleggWeight : 100;
      vekting = `${w}% ${label}`;
      refusjon = Math.abs(total) * (w / 100);
      minAndel = total * (1 - w / 100);
    } else if (parsed.kind === 'REFUSJON') {
      const party = (state.config.parties || []).find(p => p.id === parsed.partyId);
      const label = party ? party.label : parsed.partyId;
      vekting = `Refusjon fra ${label}`;
      refusjon = -Math.abs(total);
      minAndel = 0;
    }

    const kategori = t.type === 'EXPENSE'
      ? (Parser.categoryLabelDynamic(t.category, state.config) || '—')
      : (Parser.TYPE_LABELS[t.type] || t.type);

    return [t.dateStr, t.description, kategori, total, vekting, minAndel, refusjon];
  });

  // Summary
  let totalExpense = 0;
  let totalIncome = 0;
  const outstanding = {};
  for (const p of (state.config.parties || [])) outstanding[p.id] = 0;
  for (const t of rows) {
    const parsed = Parser.parseUtlegg(t.utlegg);
    if (t.type === 'EXPENSE') {
      totalExpense += Parser.personalExpenseSigned(t);
    } else if ((t.type === 'INCOME' || t.type === 'REFUND') && parsed.kind !== 'REFUSJON') {
      totalIncome += t.amount;
    }
    if (parsed.kind === 'UTLEGG' && parsed.partyId) {
      const w = (typeof t.utleggWeight === 'number' ? t.utleggWeight : 100) / 100;
      outstanding[parsed.partyId] = (outstanding[parsed.partyId] || 0) + Math.abs(t.amount) * w;
    } else if (parsed.kind === 'REFUSJON' && parsed.partyId) {
      outstanding[parsed.partyId] = (outstanding[parsed.partyId] || 0) - Math.abs(t.amount);
    }
  }

  const summary = [
    [], // blank row
    ['Sammendrag for perioden', '', '', '', '', '', ''],
    ['Totalt forbruk (min andel)', '', '', '', '', Math.abs(totalExpense), ''],
    ['Total inntekt', '', '', '', '', totalIncome, '']
  ];
  for (const pid of Object.keys(outstanding)) {
    if (outstanding[pid] === 0) continue;
    const party = (state.config.parties || []).find(p => p.id === pid);
    const label = party ? party.label : pid;
    summary.push([`Utestående krav (${label})`, '', '', '', '', outstanding[pid], '']);
  }

  return {
    headers,
    dataRows,
    summary,
    rowCount: rows.length,
    dataEndRow: dataRows.length, // 0-indexed last data row when header is row 0
    summaryStartRow: 1 + dataRows.length + 1 // header (1) + data (N) + blank
  };
}

function exportToExcel() {
  if (typeof XLSX === 'undefined') {
    alert('Excel-biblioteket er ikke lastet. Last siden på nytt.');
    return;
  }
  const { headers, dataRows, summary, rowCount, dataEndRow, summaryStartRow } = buildExportAoa();
  if (rowCount === 0) {
    showToast('Ingen transaksjoner i valgt periode', 'info');
    return;
  }

  const monthLabel = state.selectedMonth === 'all'
    ? 'Hele_aret'
    : MONTH_NAMES_NB[parseInt(state.selectedMonth, 10) - 1];
  const filename = `Pengeflyt_Oversikt_${monthLabel}_${state.selectedYear}.xlsx`;

  const aoa = [headers, ...dataRows, ...summary];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  ws['!cols'] = [
    { wch: 12 }, { wch: 42 }, { wch: 18 },
    { wch: 14 }, { wch: 22 }, { wch: 14 }, { wch: 16 }
  ];

  const range = XLSX.utils.decode_range(ws['!ref']);
  const currencyFmt = '[$kr-414] #,##0.00';
  const headerStyle = {
    font: { bold: true, color: { rgb: '1F4E79' }, sz: 11 },
    fill: { patternType: 'solid', fgColor: { rgb: 'BDD7EE' } },
    alignment: { horizontal: 'left', vertical: 'center' },
    border: { bottom: { style: 'medium', color: { rgb: '1F4E79' } } }
  };
  const summaryHeaderStyle = {
    font: { bold: true, color: { rgb: '1F4E79' }, sz: 11 },
    fill: { patternType: 'solid', fgColor: { rgb: 'EFF4FB' } }
  };
  const summaryLabelStyle = {
    font: { bold: true, color: { rgb: '14253B' } },
    fill: { patternType: 'solid', fgColor: { rgb: 'EFF4FB' } }
  };

  // Header row style
  for (let C = 0; C < headers.length; C++) {
    const ref = XLSX.utils.encode_cell({ r: 0, c: C });
    if (ws[ref]) ws[ref].s = headerStyle;
  }

  // Currency format on data rows for cols D (3), F (5), G (6)
  for (let R = 1; R <= dataEndRow; R++) {
    for (const C of [3, 5, 6]) {
      const ref = XLSX.utils.encode_cell({ r: R, c: C });
      if (ws[ref] && typeof ws[ref].v === 'number') {
        ws[ref].z = currencyFmt;
      }
    }
  }

  // Summary section styling
  for (let R = summaryStartRow; R <= range.e.r; R++) {
    const titleRef = XLSX.utils.encode_cell({ r: R, c: 0 });
    if (!ws[titleRef]) continue;
    const isTitle = R === summaryStartRow;
    ws[titleRef].s = isTitle ? summaryHeaderStyle : summaryLabelStyle;
    const amtRef = XLSX.utils.encode_cell({ r: R, c: 5 });
    if (ws[amtRef] && typeof ws[amtRef].v === 'number') {
      ws[amtRef].z = currencyFmt;
      ws[amtRef].s = { font: { bold: true, color: { rgb: '1F4E79' } } };
    }
  }

  // Auto-filter over header + data only
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: dataEndRow, c: headers.length - 1 }
  }) };

  // Freeze top row
  ws['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft', state: 'frozen' };
  ws['!views'] = [{ state: 'frozen', ySplit: 1 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Oversikt');
  XLSX.writeFile(wb, filename);

  showToast(`Eksportert ${rowCount} ${rowCount === 1 ? 'transaksjon' : 'transaksjoner'} til ${filename}`, 'success');
}

if (exportBtn) exportBtn.addEventListener('click', exportToExcel);

// ─── Init ───

(function init() {
  try {
    const loaded = loadState();
    if (loaded.length) {
      state.transactions = loaded;
      try { Parser.applyRules(state.transactions); } catch (e) { console.error('applyRules failed:', e); }
      const years = [...new Set(state.transactions.map(t => t.date.getUTCFullYear()))].sort();
      if (years.length) state.selectedYear = years[years.length - 1];
      showDashboard();
    }
  } catch (err) {
    console.error('Init failed:', err);
    showToast('Kunne ikke laste lagrede data. Sjekk konsollen.', 'info');
  }
})();
