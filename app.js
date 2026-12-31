import {
  DEFAULT_SETTINGS,
  addDays,
  calcHoursBetweenTimes,
  computeSummary,
  computeWeekStats,
  createEmptyState,
  exportToCsv,
  formatHours,
  formatMoney,
  generateDemoState,
  getAllEntries,
  getFullDateLabel,
  getMonthlyStats,
  getRecentWeeksStats,
  getWeekRangeLabel,
  getWeekStart,
  getWeekTitle,
  getWeekdayLabel,
  loadState,
  parseImportJson,
  roundNum,
  saveState,
  suggestCompHours,
  suggestMealAmount,
  toDateStr,
  uid,
} from './store.js';
import {
  deleteCompUse,
  deleteMealUse,
  deleteOvertime,
  getLastSyncTime,
  getStoredSession,
  pushAllRecords,
  replaceAllCloudData,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  syncAndMergeState,
  upsertCompUse,
  upsertMealUse,
  upsertOvertime,
  upsertSettings,
} from './cloud.js';

const ICONS = {
  chevronLeft: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`,
  chevronRight: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  coffee: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><path d="M6 1v3M10 1v3M14 1v3"/></svg>`,
  utensils: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3v7a4 4 0 0 0 4 4v7"/><path d="M8 3v7"/><path d="M16 3v18"/><path d="M20 3c0 4-1.5 7-4 7"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/></svg>`,
  inbox: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>`,
};

const appState = {
  data: loadState(),
  session: getStoredSession(),
  syncStatus: getStoredSession() ? 'synced' : 'local', // 'local' | 'syncing' | 'synced' | 'error'
  lastSyncError: '',
  lastAutoPullAt: 0,
  tab: 'overview',
  selectedWeekStart: getWeekStart(toDateStr()),
  recordsFilter: 'all',
  recordsSearch: '',
  statsMode: 'weekly',
  modal: null, // { type: 'overtime'|'compUse'|'mealUse'|'auth', id?: string, defaultDate?: string }
  toastTimer: null,
};

const contentEl = document.getElementById('app-content');
const modalRoot = document.getElementById('modal-root');
const modalSheet = document.getElementById('modal-sheet');
const toastEl = document.getElementById('toast');
const importInput = document.getElementById('import-file-input');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function persist() {
  saveState(appState.data);
}

function formatSyncTime(ts) {
  if (!ts) return '尚未同步';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

function renderCloudPill() {
  if (!appState.session) {
    return `<button type="button" class="cloud-pill" data-action="open-auth"><span class="sync-dot"></span><span>云同步</span></button>`;
  }
  if (appState.syncStatus === 'syncing') {
    return `<button type="button" class="cloud-pill syncing" data-action="sync-now"><span class="sync-dot"></span><span>同步中</span></button>`;
  }
  if (appState.syncStatus === 'error') {
    return `<button type="button" class="cloud-pill error" data-action="sync-now" title="${escapeHtml(appState.lastSyncError)}"><span class="sync-dot"></span><span>重试同步</span></button>`;
  }
  return `<button type="button" class="cloud-pill synced" data-action="sync-now"><span class="sync-dot"></span><span>已同步</span></button>`;
}

function updateCloudIndicators() {
  const pill = document.querySelector('.cloud-pill');
  if (pill) {
    const tmp = document.createElement('div');
    tmp.innerHTML = renderCloudPill();
    pill.replaceWith(tmp.firstElementChild);
  }
  if (appState.tab === 'settings' && !appState.modal) {
    render();
  }
}

async function runCloudWrite(fn) {
  if (!appState.session) return;
  appState.syncStatus = 'syncing';
  updateCloudIndicators();
  try {
    await fn();
    appState.session = getStoredSession();
    appState.syncStatus = appState.session ? 'synced' : 'local';
    appState.lastSyncError = '';
  } catch (err) {
    if (err.message === 'AUTH_EXPIRED' || err.message === 'AUTH_REQUIRED') {
      appState.session = null;
      appState.syncStatus = 'local';
      showToast('登录已过期，请重新登录以恢复云同步');
    } else {
      appState.syncStatus = 'error';
      appState.lastSyncError = err.message || '同步失败';
    }
  }
  updateCloudIndicators();
}

async function performSync({ silent = false, showMergeToast = false } = {}) {
  const stored = getStoredSession();
  if (!stored) return;
  appState.session = stored;
  appState.syncStatus = 'syncing';
  updateCloudIndicators();
  try {
    const merged = await syncAndMergeState(appState.data, { pushLocalOnly: true });
    appState.data = {
      version: 1,
      settings: merged.settings,
      overtimeRecords: merged.overtimeRecords,
      compUses: merged.compUses,
      mealUses: merged.mealUses,
    };
    appState.lastAutoPullAt = Date.now();
    appState.syncStatus = 'synced';
    appState.lastSyncError = '';
    persist();
    if (!appState.modal) render();
    if (!silent) {
      if (showMergeToast && merged.pushedCount > 0) {
        showToast(`同步完成，已上传 ${merged.pushedCount} 条本地记录`);
      } else {
        showToast('云端数据已同步');
      }
    }
  } catch (err) {
    if (err.message === 'AUTH_EXPIRED' || err.message === 'AUTH_REQUIRED') {
      appState.session = null;
      appState.syncStatus = 'local';
      if (!silent) showToast('登录已过期，请重新登录');
    } else {
      appState.syncStatus = 'error';
      appState.lastSyncError = err.message || '同步失败';
      if (!silent) showToast(`同步失败：${appState.lastSyncError}`);
    }
    updateCloudIndicators();
  }
}

function showToast(msg) {
  if (appState.toastTimer) clearTimeout(appState.toastTimer);
  toastEl.textContent = msg;
  toastEl.hidden = false;
  appState.toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

function isEmptyData() {
  const d = appState.data;
  return d.overtimeRecords.length === 0 && d.compUses.length === 0 && d.mealUses.length === 0;
}

function setTab(tab) {
  appState.tab = tab;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function renderEntryItem(entry) {
  if (entry.kind === 'overtime') {
    const timePart = entry.startTime && entry.endTime ? `${entry.startTime}–${entry.endTime}` : '手动时长';
    const note = entry.note || '加班记录';
    const tags = [
      `<span class="tag comp">调休 +${formatHours(entry.compHours)}h</span>`,
      entry.mealAmount > 0 ? `<span class="tag meal">餐补 +¥${formatMoney(entry.mealAmount)}</span>` : '',
    ].join('');
    return `
      <button type="button" class="entry-item" data-action="edit-entry" data-kind="overtime" data-id="${escapeHtml(entry.id)}">
        <div class="entry-icon overtime">${ICONS.clock}</div>
        <div class="entry-main">
          <div class="entry-title-row">
            <span class="entry-title">${escapeHtml(note)}</span>
          </div>
          <div class="entry-sub">
            <span>${getFullDateLabel(entry.date)}</span>
            <span>·</span>
            <span>${escapeHtml(timePart)}</span>
          </div>
          <div class="entry-sub" style="margin-top:4px; gap:5px;">${tags}</div>
        </div>
        <div class="entry-amount overtime">
          <strong>+${formatHours(entry.hours)}h</strong>
          <span>加班</span>
        </div>
      </button>
    `;
  }

  if (entry.kind === 'compUse') {
    const note = entry.note || '使用调休';
    return `
      <button type="button" class="entry-item" data-action="edit-entry" data-kind="compUse" data-id="${escapeHtml(entry.id)}">
        <div class="entry-icon compUse">${ICONS.coffee}</div>
        <div class="entry-main">
          <div class="entry-title-row">
            <span class="entry-title">${escapeHtml(note)}</span>
          </div>
          <div class="entry-sub">
            <span>${getFullDateLabel(entry.date)}</span>
            <span>·</span>
            <span>扣减可用调休</span>
          </div>
        </div>
        <div class="entry-amount compUse">
          <strong>-${formatHours(entry.hours)}h</strong>
          <span>已用调休</span>
        </div>
      </button>
    `;
  }

  const note = entry.note || '加班餐补消费';
  return `
    <button type="button" class="entry-item" data-action="edit-entry" data-kind="mealUse" data-id="${escapeHtml(entry.id)}">
      <div class="entry-icon mealUse">${ICONS.utensils}</div>
      <div class="entry-main">
        <div class="entry-title-row">
          <span class="entry-title">${escapeHtml(note)}</span>
        </div>
        <div class="entry-sub">
          <span>${getFullDateLabel(entry.date)}</span>
          <span>·</span>
          <span>核销/消费餐补</span>
        </div>
      </div>
      <div class="entry-amount mealUse">
        <strong>-¥${formatMoney(entry.amount)}</strong>
        <span>已用餐补</span>
      </div>
    </button>
  `;
}

function renderOverview() {
  const today = toDateStr();
  const currentWeekStart = getWeekStart(today);
  const ws = appState.selectedWeekStart;
  const isCurrentWeek = ws === currentWeekStart;
  const weekStats = computeWeekStats(appState.data, ws);
  const summary = computeSummary(appState.data);
  const maxDay = Math.max(4, ...weekStats.dailyHours);
  const dayNames = ['一', '二', '三', '四', '五', '六', '日'];

  const barsHtml = weekStats.weekDates
    .map((date, idx) => {
      const hours = weekStats.dailyHours[idx];
      const pct = hours > 0 ? Math.max(12, Math.round((hours / maxDay) * 100)) : 0;
      const isToday = date === today;
      return `
        <button type="button" class="day-col ${hours > 0 ? 'has-data' : ''} ${isToday ? 'is-today' : ''}" data-action="open-add-overtime-date" data-date="${date}" title="${getFullDateLabel(date)}：${hours}小时，点击记录加班">
          <span class="day-val">${hours > 0 ? `${formatHours(hours)}h` : ''}</span>
          <span class="day-bar-track">
            <span class="day-bar-fill" style="height:${pct}%"></span>
          </span>
          <span class="day-name">${dayNames[idx]}</span>
        </button>
      `;
    })
    .join('');

  const listHtml = weekStats.entries.length
    ? `<div class="card"><div class="entry-list">${weekStats.entries.map(renderEntryItem).join('')}</div></div>`
    : `
      <div class="card">
        <div class="empty-state">
          <div class="empty-icon">${ICONS.inbox}</div>
          <p class="empty-title">${isCurrentWeek ? '本周还没有记录' : '这一周没有记录'}</p>
          <p class="empty-desc">点击上方「记加班」或柱状图上的某一天，<br/>即可快速记录加班、调休和餐补。</p>
          ${
            isEmptyData()
              ? `<div class="empty-actions">
                  <button type="button" class="btn btn-primary btn-sm" data-action="open-modal" data-type="overtime">开始记一笔</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="load-demo">体验示例数据</button>
                </div>`
              : ''
          }
        </div>
      </div>
    `;

  return `
    <header class="page-header">
      <div>
        <h1 class="page-title">加班调休记</h1>
        <p class="page-subtitle">记录每周加班、调休与餐补余额</p>
      </div>
      <div class="header-actions">
        ${renderCloudPill()}
        ${!isCurrentWeek ? `<button type="button" class="ghost-pill" data-action="go-this-week">回本周</button>` : ''}
      </div>
    </header>

    <section class="week-bar" aria-label="周切换">
      <button type="button" class="icon-btn" data-action="prev-week" aria-label="上一周">${ICONS.chevronLeft}</button>
      <div class="week-center">
        <div class="week-label">${getWeekTitle(ws, today)}</div>
        <div class="week-range">${getWeekRangeLabel(ws)}</div>
      </div>
      <button type="button" class="icon-btn" data-action="next-week" aria-label="下一周">${ICONS.chevronRight}</button>
    </section>

    <section class="hero-card">
      <div class="hero-top">
        <div>
          <div class="hero-eyebrow">${getWeekTitle(ws, today)}加班时长</div>
          <div class="hero-value">
            <strong>${formatHours(weekStats.overtimeHours)}</strong>
            <span>小时</span>
          </div>
        </div>
        <div class="hero-badges">
          <div class="hero-badge">本周调休 +${formatHours(weekStats.compEarned)}h</div>
          <div class="hero-badge">本周餐补 +¥${formatMoney(weekStats.mealEarned)}</div>
        </div>
      </div>
      <div class="week-chart" aria-label="每日加班分布">${barsHtml}</div>
    </section>

    <section class="kpi-grid" aria-label="核心余额">
      <div class="kpi-card">
        <div class="kpi-head">
          <span>可用调休</span>
          <span class="kpi-dot teal"></span>
        </div>
        <div class="kpi-value ${summary.availableComp < 0 ? 'negative' : ''}">${formatHours(summary.availableComp)}<small>小时</small></div>
        <div class="kpi-sub">累计折算 ${formatHours(summary.totalCompEarned)}h</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-head">
          <span>已用调休</span>
          <span class="kpi-dot blue"></span>
        </div>
        <div class="kpi-value">${formatHours(summary.totalCompUsed)}<small>小时</small></div>
        <div class="kpi-sub">本周已用 ${formatHours(weekStats.compUsed)}h</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-head">
          <span>可用餐补</span>
          <span class="kpi-dot amber"></span>
        </div>
        <div class="kpi-value ${summary.availableMeal < 0 ? 'negative' : ''}">¥${formatMoney(summary.availableMeal)}</div>
        <div class="kpi-sub">累计获得 ¥${formatMoney(summary.totalMealEarned)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-head">
          <span>已用餐补</span>
          <span class="kpi-dot rose"></span>
        </div>
        <div class="kpi-value">¥${formatMoney(summary.totalMealUsed)}</div>
        <div class="kpi-sub">本周已用 ¥${formatMoney(weekStats.mealUsed)}</div>
      </div>
    </section>

    <section class="quick-actions" aria-label="快捷操作">
      <button type="button" class="action-btn primary" data-action="open-modal" data-type="overtime">
        ${ICONS.plus}<span>记加班</span>
      </button>
      <button type="button" class="action-btn blue" data-action="open-modal" data-type="compUse">
        ${ICONS.coffee}<span>用调休</span>
      </button>
      <button type="button" class="action-btn amber" data-action="open-modal" data-type="mealUse">
        ${ICONS.utensils}<span>用餐补</span>
      </button>
    </section>

    <div class="section-header">
      <h2 class="section-title">${getWeekTitle(ws, today)}明细</h2>
      <span class="section-meta">${weekStats.entries.length} 条记录</span>
    </div>
    ${listHtml}
  `;
}

function buildRecordsListContent() {
  const all = getAllEntries(appState.data);
  const keyword = appState.recordsSearch.trim().toLowerCase();
  const filtered = all.filter((item) => {
    if (appState.recordsFilter !== 'all' && item.kind !== appState.recordsFilter) return false;
    if (!keyword) return true;
    const text = `${item.note || ''} ${item.date} ${getWeekdayLabel(item.date)}`.toLowerCase();
    return text.includes(keyword);
  });

  // Group by YYYY-MM
  const groups = new Map();
  for (const item of filtered) {
    const key = item.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  let stripText = '';
  if (appState.recordsFilter === 'overtime') {
    const hrs = roundNum(filtered.reduce((s, e) => s + Number(e.hours || 0), 0));
    const meals = roundNum(filtered.reduce((s, e) => s + Number(e.mealAmount || 0), 0));
    stripText = `共 <strong>${filtered.length}</strong> 条 · 加班 <strong>${formatHours(hrs)}h</strong> · 餐补 <strong>¥${formatMoney(meals)}</strong>`;
  } else if (appState.recordsFilter === 'compUse') {
    const hrs = roundNum(filtered.reduce((s, e) => s + Number(e.hours || 0), 0));
    stripText = `共 <strong>${filtered.length}</strong> 条 · 已用调休 <strong>${formatHours(hrs)}h</strong>`;
  } else if (appState.recordsFilter === 'mealUse') {
    const amt = roundNum(filtered.reduce((s, e) => s + Number(e.amount || 0), 0));
    stripText = `共 <strong>${filtered.length}</strong> 条 · 已用餐补 <strong>¥${formatMoney(amt)}</strong>`;
  } else {
    const otHrs = roundNum(filtered.filter((e) => e.kind === 'overtime').reduce((s, e) => s + Number(e.hours || 0), 0));
    stripText = `共 <strong>${filtered.length}</strong> 条记录 · 累计加班 <strong>${formatHours(otHrs)}h</strong>`;
  }

  const groupsHtml = groups.size
    ? Array.from(groups.entries())
        .map(([month, items]) => {
          const [y, m] = month.split('-');
          const mHours = roundNum(
            items.filter((i) => i.kind === 'overtime').reduce((s, i) => s + Number(i.hours || 0), 0)
          );
          return `
            <div>
              <div class="month-group-label">
                <span>${y}年${Number(m)}月</span>
                <span>${mHours > 0 ? `加班 ${formatHours(mHours)}h` : `${items.length} 条`}</span>
              </div>
              <div class="card">
                <div class="entry-list">${items.map(renderEntryItem).join('')}</div>
              </div>
            </div>
          `;
        })
        .join('')
    : `
      <div class="card">
        <div class="empty-state">
          <div class="empty-icon">${ICONS.inbox}</div>
          <p class="empty-title">没有匹配的记录</p>
          <p class="empty-desc">切换筛选条件或点击右上角添加新记录。</p>
        </div>
      </div>
    `;

  return `
    <div class="records-summary-strip">
      <span>${stripText}</span>
    </div>
    ${groupsHtml}
  `;
}

function renderRecords() {
  const filterDefs = [
    ['all', '全部'],
    ['overtime', '加班'],
    ['compUse', '已用调休'],
    ['mealUse', '已用餐补'],
  ];

  return `
    <header class="page-header">
      <div>
        <h1 class="page-title">全部明细</h1>
        <p class="page-subtitle">点击任意条目即可编辑或删除</p>
      </div>
      <button type="button" class="ghost-pill" data-action="open-modal" data-type="overtime">+ 记加班</button>
    </header>

    <div class="filter-pills" role="tablist" aria-label="记录类型筛选">
      ${filterDefs
        .map(
          ([key, label]) =>
            `<button type="button" class="pill-btn ${appState.recordsFilter === key ? 'active' : ''}" data-action="set-filter" data-filter="${key}">${label}</button>`
        )
        .join('')}
    </div>

    <div class="search-box">
      ${ICONS.search}
      <input type="search" id="records-search-input" class="search-input" placeholder="搜索备注或日期（如 2026-12）" value="${escapeHtml(appState.recordsSearch)}" />
    </div>

    <div id="records-results" style="display:flex; flex-direction:column; gap:14px;">
      ${buildRecordsListContent()}
    </div>
  `;
}

function renderStats() {
  const summary = computeSummary(appState.data);
  const weeks = getRecentWeeksStats(appState.data, 8);
  const maxWeekHours = Math.max(4, ...weeks.map((w) => w.overtimeHours));
  const avgWeekHours = roundNum(
    weeks.reduce((s, w) => s + w.overtimeHours, 0) / weeks.length,
    1
  );
  const months = getMonthlyStats(appState.data);

  const mainSection =
    appState.statsMode === 'weekly'
      ? `
        <div class="card chart-card">
          <div class="chart-head">
            <h2 class="chart-title">近 8 周加班趋势</h2>
            <span class="chart-meta">周均 ${formatHours(avgWeekHours)}h</span>
          </div>
          <div class="trend-bars">
            ${weeks
              .map((w) => {
                const pct = w.overtimeHours > 0 ? Math.max(10, Math.round((w.overtimeHours / maxWeekHours) * 100)) : 0;
                return `
                  <button type="button" class="trend-col ${w.isCurrent ? 'is-current' : ''}" data-action="jump-week" data-week="${w.weekStart}" title="${w.rangeLabel}：${w.overtimeHours}小时">
                    <span class="trend-val">${w.overtimeHours > 0 ? formatHours(w.overtimeHours) : ''}</span>
                    <span class="trend-track"><span class="trend-fill" style="height:${pct}%"></span></span>
                    <span class="trend-label">${w.isCurrent ? '本周' : w.shortLabel}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
        <div class="card">
          ${weeks
            .slice()
            .reverse()
            .map(
              (w) => `
              <button type="button" class="entry-item" data-action="jump-week" data-week="${w.weekStart}">
                <div class="entry-main">
                  <div class="entry-title">${w.isCurrent ? '本周 · ' : ''}${w.rangeLabel}</div>
                  <div class="entry-sub">调休 +${formatHours(w.compEarned)}h / -${formatHours(w.compUsed)}h · 餐补 +¥${formatMoney(w.mealEarned)} / -¥${formatMoney(w.mealUsed)}</div>
                </div>
                <div class="entry-amount overtime">
                  <strong>${formatHours(w.overtimeHours)}h</strong>
                  <span>点击查看</span>
                </div>
              </button>
            `
            )
            .join('')}
        </div>
      `
      : months.length
        ? `
          <div class="card">
            ${months
              .map(
                (m) => `
                <div class="month-row">
                  <div class="month-row-top">
                    <span class="month-row-name">${m.month.replace('-', '年')}月</span>
                    <span class="month-row-hours">${formatHours(m.overtimeHours)} 小时</span>
                  </div>
                  <div class="month-row-grid">
                    <div>折算调休<b>+${formatHours(m.compEarned)}h</b></div>
                    <div>已用调休<b>-${formatHours(m.compUsed)}h</b></div>
                    <div>获得餐补<b>+¥${formatMoney(m.mealEarned)}</b></div>
                    <div>已用餐补<b>-¥${formatMoney(m.mealUsed)}</b></div>
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        `
        : `
          <div class="card">
            <div class="empty-state">
              <div class="empty-icon">${ICONS.inbox}</div>
              <p class="empty-title">暂无月度统计数据</p>
              <p class="empty-desc">添加加班记录后这里会自动生成汇总。</p>
            </div>
          </div>
        `;

  return `
    <header class="page-header">
      <div>
        <h1 class="page-title">统计汇总</h1>
        <p class="page-subtitle">累计资产与周/月趋势</p>
      </div>
      <button type="button" class="ghost-pill" data-action="export-csv">导出 CSV</button>
    </header>

    <div class="card">
      <div class="stat-table-row"><span>累计加班时长</span><strong>${formatHours(summary.totalOvertimeHours)} 小时</strong></div>
      <div class="stat-table-row"><span>累计折算调休</span><strong>${formatHours(summary.totalCompEarned)} 小时</strong></div>
      <div class="stat-table-row"><span>已用调休时长</span><strong style="color:var(--blue)">${formatHours(summary.totalCompUsed)} 小时</strong></div>
      <div class="stat-table-row"><span>当前可用调休</span><strong style="color:${summary.availableComp < 0 ? 'var(--danger)' : 'var(--primary)'}">${formatHours(summary.availableComp)} 小时</strong></div>
      <div class="stat-table-row"><span>累计加班餐补</span><strong>¥${formatMoney(summary.totalMealEarned)}</strong></div>
      <div class="stat-table-row"><span>已用餐补金额</span><strong style="color:var(--amber)">¥${formatMoney(summary.totalMealUsed)}</strong></div>
      <div class="stat-table-row"><span>当前可用餐补</span><strong style="color:${summary.availableMeal < 0 ? 'var(--danger)' : 'var(--amber)'}">¥${formatMoney(summary.availableMeal)}</strong></div>
    </div>

    <div class="segmented" role="tablist" aria-label="统计周期">
      <button type="button" class="seg-btn ${appState.statsMode === 'weekly' ? 'active' : ''}" data-action="set-stats-mode" data-mode="weekly">按周趋势</button>
      <button type="button" class="seg-btn ${appState.statsMode === 'monthly' ? 'active' : ''}" data-action="set-stats-mode" data-mode="monthly">按月汇总</button>
    </div>

    ${mainSection}
  `;
}

function renderSettings() {
  const s = appState.data.settings;
  const counts = appState.data;
  const session = appState.session;
  const lastSync = getLastSyncTime();
  const statusDesc =
    appState.syncStatus === 'syncing'
      ? '正在同步云端…'
      : appState.syncStatus === 'error'
        ? `同步异常：${appState.lastSyncError || '请点击重试'}`
        : `上次同步：${formatSyncTime(lastSync)}`;

  const accountCard = session
    ? `
      <div class="card account-card">
        <div class="account-top">
          <div class="account-avatar">${ICONS.cloud}</div>
          <div class="account-info">
            <strong>${escapeHtml(session.user.email || '已登录账号')}</strong>
            <span>${escapeHtml(statusDesc)}</span>
          </div>
          ${renderCloudPill()}
        </div>
        <div class="account-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="sync-now">立即同步云端</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="sign-out">退出登录</button>
        </div>
      </div>
    `
    : `
      <div class="card account-card">
        <div class="account-top">
          <div class="account-avatar">${ICONS.cloud}</div>
          <div class="account-info">
            <strong>开启云端自动同步</strong>
            <span>登录邮箱后，手机与电脑自动同步加班、调休和餐补</span>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" style="width:100%;" data-action="open-auth">邮箱登录 / 注册</button>
      </div>
    `;

  return `
    <header class="page-header">
      <div>
        <h1 class="page-title">规则与设置</h1>
        <p class="page-subtitle">云端账号、换算规则与数据备份</p>
      </div>
    </header>

    <div class="section-header">
      <h2 class="section-title">云端同步</h2>
    </div>
    ${accountCard}

    <div class="section-header">
      <h2 class="section-title">默认计算规则</h2>
    </div>
    <div class="card">
      <div class="setting-row">
        <div class="setting-label">
          <strong>调休折算比例</strong>
          <span>加班 1 小时自动建议折算多少小时调休</span>
        </div>
        <input type="number" step="any" min="0" max="5" inputmode="decimal" class="setting-input" id="setting-compRatio" value="${s.compRatio}" />
      </div>
      <div class="setting-row">
        <div class="setting-label">
          <strong>自动建议餐补</strong>
          <span>记加班时达到阈值自动填入默认餐补金额</span>
        </div>
        <label class="switch">
          <input type="checkbox" id="setting-mealRuleEnabled" ${s.mealRuleEnabled ? 'checked' : ''} />
          <span class="switch-slider"></span>
        </label>
      </div>
      <div class="setting-row">
        <div class="setting-label">
          <strong>餐补触发时长（小时）</strong>
          <span>单次加班满多少小时触发默认餐补</span>
        </div>
        <input type="number" step="any" min="0" max="24" inputmode="decimal" class="setting-input" id="setting-mealThresholdHours" value="${s.mealThresholdHours}" />
      </div>
      <div class="setting-row">
        <div class="setting-label">
          <strong>默认餐补金额（元）</strong>
          <span>触发规则时自动填入的金额，仍可单条修改</span>
        </div>
        <input type="number" step="any" min="0" max="1000" inputmode="decimal" class="setting-input" id="setting-mealDefaultAmount" value="${s.mealDefaultAmount}" />
      </div>
    </div>

    <div class="section-header">
      <h2 class="section-title">数据管理</h2>
      <span class="section-meta">${counts.overtimeRecords.length} 加班 · ${counts.compUses.length} 调休 · ${counts.mealUses.length} 餐补</span>
    </div>
    <div class="card">
      <button type="button" class="setting-btn-row" data-action="export-csv">
        <span>导出 CSV 表格</span>
        <span class="hint">Excel / Numbers 可打开</span>
      </button>
      <button type="button" class="setting-btn-row" data-action="export-json">
        <span>导出 JSON 备份</span>
        <span class="hint">完整恢复用</span>
      </button>
      <button type="button" class="setting-btn-row" data-action="import-json">
        <span>导入 JSON 备份</span>
        <span class="hint">从文件恢复</span>
      </button>
      <button type="button" class="setting-btn-row" data-action="load-demo">
        <span>加载示例数据</span>
        <span class="hint">快速体验效果</span>
      </button>
      <button type="button" class="setting-btn-row danger" data-action="clear-all">
        <span>清空全部数据</span>
        <span class="hint">操作不可撤销</span>
      </button>
    </div>

    <div class="tip-card">
      <strong>添加到手机主屏（类小程序体验）</strong>
      iOS Safari：点击底部「分享」→「添加到主屏幕」。<br/>
      Android Chrome / Edge：点击菜单「⋮」→「安装应用」或「添加到主屏幕」。<br/>
      ${session ? '当前已开启 Supabase 云端同步，记录同时缓存在本地支持离线打开。' : '未登录时数据仅保存在本机浏览器，登录云端账号后即可多端自动同步。'}
    </div>
  `;
}

function render() {
  if (appState.tab === 'overview') {
    contentEl.innerHTML = renderOverview();
  } else if (appState.tab === 'records') {
    contentEl.innerHTML = renderRecords();
    const searchInput = document.getElementById('records-search-input');
    const resultsEl = document.getElementById('records-results');
    if (searchInput && resultsEl) {
      let composing = false;
      const updateResults = () => {
        appState.recordsSearch = searchInput.value;
        resultsEl.innerHTML = buildRecordsListContent();
      };
      searchInput.addEventListener('compositionstart', () => {
        composing = true;
      });
      searchInput.addEventListener('compositionend', () => {
        composing = false;
        updateResults();
      });
      searchInput.addEventListener('input', () => {
        if (!composing) updateResults();
      });
    }
  } else if (appState.tab === 'stats') {
    contentEl.innerHTML = renderStats();
  } else {
    contentEl.innerHTML = renderSettings();
    bindSettingsInputs();
  }
}

function bindSettingsInputs() {
  const ratioEl = document.getElementById('setting-compRatio');
  const toggleEl = document.getElementById('setting-mealRuleEnabled');
  const thresholdEl = document.getElementById('setting-mealThresholdHours');
  const amountEl = document.getElementById('setting-mealDefaultAmount');

  const saveRule = (key, value) => {
    appState.data.settings[key] = value;
    persist();
    showToast('已保存规则设置');
    runCloudWrite(() => upsertSettings(appState.data.settings));
  };

  ratioEl?.addEventListener('change', () => {
    const val = roundNum(ratioEl.value, 2);
    if (val < 0 || val > 5) {
      ratioEl.value = appState.data.settings.compRatio;
      showToast('请输入 0 ~ 5 之间的比例');
      return;
    }
    saveRule('compRatio', val);
  });

  toggleEl?.addEventListener('change', () => {
    saveRule('mealRuleEnabled', toggleEl.checked);
  });

  thresholdEl?.addEventListener('change', () => {
    const val = roundNum(thresholdEl.value, 2);
    if (val < 0 || val > 24) {
      thresholdEl.value = appState.data.settings.mealThresholdHours;
      showToast('请输入 0 ~ 24 之间的小时数');
      return;
    }
    saveRule('mealThresholdHours', val);
  });

  amountEl?.addEventListener('change', () => {
    const val = roundNum(amountEl.value, 2);
    if (val < 0 || val > 1000) {
      amountEl.value = appState.data.settings.mealDefaultAmount;
      showToast('请输入 0 ~ 1000 之间的金额');
      return;
    }
    saveRule('mealDefaultAmount', val);
  });
}

function openModal(type, { id = null, defaultDate = null } = {}) {
  appState.modal = { type, id, defaultDate };
  const settings = appState.data.settings;
  const summary = computeSummary(appState.data);
  const fallbackDate = defaultDate || toDateStr();

  if (type === 'overtime') {
    const existing = id ? appState.data.overtimeRecords.find((r) => r.id === id) : null;
    const date = existing ? existing.date : fallbackDate;
    const startTime = existing ? existing.startTime : '';
    const endTime = existing ? existing.endTime : '';
    const hours = existing ? existing.hours : 2;
    const compHours = existing ? existing.compHours : suggestCompHours(hours, settings);
    const mealAmount = existing ? existing.mealAmount : suggestMealAmount(hours, settings);
    const note = existing ? existing.note : '';

    modalSheet.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <h2 class="sheet-title">${existing ? '编辑加班记录' : '记一笔加班'}</h2>
        <button type="button" class="close-btn" data-action="close-modal" aria-label="关闭">×</button>
      </div>
      <form id="modal-form">
        <div class="form-group">
          <label class="form-label" for="f-date">加班日期</label>
          <input type="date" id="f-date" class="form-input" value="${date}" required />
        </div>
        <div class="form-group">
          <label class="form-label">起止时间 <small>可选，填入后自动计算时长</small></label>
          <div class="form-row-2">
            <input type="time" id="f-start" class="form-input" value="${escapeHtml(startTime)}" aria-label="开始时间" />
            <input type="time" id="f-end" class="form-input" value="${escapeHtml(endTime)}" aria-label="结束时间" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="f-hours">加班时长（小时）</label>
          <input type="number" step="any" min="0.01" max="24" inputmode="decimal" id="f-hours" class="form-input" value="${hours}" required />
          <div class="chip-row">
            ${[0.5, 1, 1.5, 2, 2.5, 3, 4]
              .map(
                (v) =>
                  `<button type="button" class="chip-btn ${hours === v ? 'active' : ''}" data-quick-hours="${v}">${v}h</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label" for="f-comp">折算调休（h）<small>默认 1:${settings.compRatio}</small></label>
            <input type="number" step="any" min="0" max="72" inputmode="decimal" id="f-comp" class="form-input" value="${compHours}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="f-meal">加班餐补（元）<small>${settings.mealRuleEnabled ? `满${settings.mealThresholdHours}h补${settings.mealDefaultAmount}` : '手动'}</small></label>
            <input type="number" step="any" min="0" max="2000" inputmode="decimal" id="f-meal" class="form-input" value="${mealAmount}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="f-note">备注 <small>可选</small></label>
          <input type="text" id="f-note" class="form-input" maxlength="60" placeholder="例如：发版值班、客户联调" value="${escapeHtml(note)}" />
        </div>
        <div class="sheet-actions">
          ${existing ? `<button type="button" class="btn btn-danger" data-action="delete-entry">删除</button>` : ''}
          <button type="submit" class="btn btn-primary">${existing ? '保存修改' : '确认记录'}</button>
        </div>
      </form>
    `;

    bindOvertimeForm(existing);
  } else if (type === 'compUse') {
    const existing = id ? appState.data.compUses.find((r) => r.id === id) : null;
    const maxAvail = roundNum(summary.availableComp + (existing ? existing.hours : 0));
    const date = existing ? existing.date : fallbackDate;
    const hours = existing ? existing.hours : Math.min(4, Math.max(1, maxAvail > 0 ? maxAvail : 1));
    const note = existing ? existing.note : '';

    modalSheet.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <h2 class="sheet-title">${existing ? '编辑调休记录' : '记录已用调休'}</h2>
        <button type="button" class="close-btn" data-action="close-modal" aria-label="关闭">×</button>
      </div>
      <div class="balance-banner blue">
        <span>当前可用调休余额</span>
        <strong>${formatHours(maxAvail)} 小时</strong>
      </div>
      <form id="modal-form">
        <div class="form-group">
          <label class="form-label" for="f-date">调休日期</label>
          <input type="date" id="f-date" class="form-input" value="${date}" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="f-hours">使用时长（小时）</label>
          <input type="number" step="any" min="0.01" max="240" inputmode="decimal" id="f-hours" class="form-input" value="${hours}" required />
          <div class="chip-row">
            ${[
              [1, '1h'],
              [2, '2h'],
              [4, '4h 半天'],
              [8, '8h 一天'],
            ]
              .map(
                ([v, label]) =>
                  `<button type="button" class="chip-btn blue ${hours === v ? 'active' : ''}" data-quick-comp="${v}">${label}</button>`
              )
              .join('')}
          </div>
          <div id="balance-warn" class="form-warn" hidden></div>
        </div>
        <div class="form-group">
          <label class="form-label" for="f-note">备注 <small>可选</small></label>
          <input type="text" id="f-note" class="form-input" maxlength="60" placeholder="例如：周五下午调休半天" value="${escapeHtml(note)}" />
        </div>
        <div class="sheet-actions">
          ${existing ? `<button type="button" class="btn btn-danger" data-action="delete-entry">删除</button>` : ''}
          <button type="submit" class="btn btn-blue">${existing ? '保存修改' : '确认扣减'}</button>
        </div>
      </form>
    `;

    bindCompUseForm(existing, maxAvail);
  } else if (type === 'mealUse') {
    const existing = id ? appState.data.mealUses.find((r) => r.id === id) : null;
    const maxAvail = roundNum(summary.availableMeal + (existing ? existing.amount : 0));
    const date = existing ? existing.date : fallbackDate;
    const amount = existing ? existing.amount : maxAvail > 0 ? Math.min(30, maxAvail) : 30;
    const note = existing ? existing.note : '';

    modalSheet.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <h2 class="sheet-title">${existing ? '编辑餐补消费' : '记录已用餐补'}</h2>
        <button type="button" class="close-btn" data-action="close-modal" aria-label="关闭">×</button>
      </div>
      <div class="balance-banner amber">
        <span>当前可用餐补余额</span>
        <strong>¥${formatMoney(maxAvail)}</strong>
      </div>
      <form id="modal-form">
        <div class="form-group">
          <label class="form-label" for="f-date">使用日期</label>
          <input type="date" id="f-date" class="form-input" value="${date}" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="f-amount">使用金额（元）</label>
          <input type="number" step="any" min="0.01" max="10000" inputmode="decimal" id="f-amount" class="form-input" value="${amount}" required />
          <div class="chip-row">
            ${[15, 20, 30, 50]
              .map(
                (v) =>
                  `<button type="button" class="chip-btn amber ${amount === v ? 'active' : ''}" data-quick-meal="${v}">¥${v}</button>`
              )
              .join('')}
            ${
              maxAvail > 0
                ? `<button type="button" class="chip-btn amber" data-quick-meal="${maxAvail}">全部 ¥${formatMoney(maxAvail)}</button>`
                : ''
            }
          </div>
          <div id="balance-warn" class="form-warn" hidden></div>
        </div>
        <div class="form-group">
          <label class="form-label" for="f-note">备注 <small>可选</small></label>
          <input type="text" id="f-note" class="form-input" maxlength="60" placeholder="例如：加班晚餐外卖、便利店" value="${escapeHtml(note)}" />
        </div>
        <div class="sheet-actions">
          ${existing ? `<button type="button" class="btn btn-danger" data-action="delete-entry">删除</button>` : ''}
          <button type="submit" class="btn btn-amber">${existing ? '保存修改' : '确认核销'}</button>
        </div>
      </form>
    `;

    bindMealUseForm(existing, maxAvail);
  } else if (type === 'auth') {
    let mode = 'login';
    const renderAuthSheet = (msg = '', msgKind = 'error') => {
      modalSheet.innerHTML = `
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 class="sheet-title">${mode === 'login' ? '登录云端账号' : '注册云端账号'}</h2>
          <button type="button" class="close-btn" data-action="close-modal" aria-label="关闭">×</button>
        </div>
        <div class="segmented" style="margin-bottom:14px;">
          <button type="button" class="seg-btn ${mode === 'login' ? 'active' : ''}" data-auth-mode="login">登录</button>
          <button type="button" class="seg-btn ${mode === 'signup' ? 'active' : ''}" data-auth-mode="signup">注册</button>
        </div>
        ${msg ? `<div class="auth-msg ${msgKind}">${escapeHtml(msg)}</div>` : ''}
        <form id="auth-form">
          <div class="form-group">
            <label class="form-label" for="auth-email">邮箱地址</label>
            <input type="email" id="auth-email" class="form-input" autocomplete="email" placeholder="you@example.com" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="auth-password">密码 <small>${mode === 'signup' ? '至少 6 位' : ''}</small></label>
            <input type="password" id="auth-password" class="form-input" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" minlength="6" placeholder="请输入密码" required />
          </div>
          <p class="empty-desc" style="margin:-4px 0 6px; text-align:left;">
            登录后将自动把本机现有记录合并上传到你的私有云端空间，并在多设备间自动同步。
          </p>
          <div class="sheet-actions">
            <button type="submit" id="auth-submit-btn" class="btn btn-primary">${mode === 'login' ? '登录并同步' : '注册账号'}</button>
          </div>
        </form>
      `;

      modalSheet.querySelectorAll('[data-auth-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          mode = btn.dataset.authMode;
          renderAuthSheet();
        });
      });

      const form = document.getElementById('auth-form');
      const submitBtn = document.getElementById('auth-submit-btn');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('auth-email').value.trim();
        const password = document.getElementById('auth-password').value;
        if (!email || password.length < 6) {
          renderAuthSheet('请输入有效邮箱以及至少 6 位密码', 'error');
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = mode === 'login' ? '登录中…' : '注册中…';
        try {
          if (mode === 'login') {
            const session = await signInWithEmail(email, password);
            appState.session = session;
            closeModal();
            showToast('登录成功，正在同步数据…');
            await performSync({ silent: false, showMergeToast: true });
          } else {
            const result = await signUpWithEmail(email, password);
            if (result.needsEmailConfirm) {
              mode = 'login';
              renderAuthSheet(`注册成功！我们已向 ${email} 发送验证邮件，请点击邮件中的链接完成验证后再回来登录。`, 'success');
            } else {
              appState.session = result.session;
              closeModal();
              showToast('注册并登录成功，正在同步…');
              await performSync({ silent: false, showMergeToast: true });
            }
          }
        } catch (err) {
          renderAuthSheet(err.message || '操作失败，请重试', 'error');
        }
      });
    };

    renderAuthSheet();
  }

  modalRoot.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  appState.modal = null;
  modalRoot.hidden = true;
  document.body.style.overflow = '';
}

function bindOvertimeForm(existing) {
  const form = document.getElementById('modal-form');
  const startEl = document.getElementById('f-start');
  const endEl = document.getElementById('f-end');
  const hoursEl = document.getElementById('f-hours');
  const compEl = document.getElementById('f-comp');
  const mealEl = document.getElementById('f-meal');
  const dateEl = document.getElementById('f-date');
  const noteEl = document.getElementById('f-note');

  let compTouched = Boolean(existing);
  let mealTouched = Boolean(existing);

  const syncSuggestions = (hrs) => {
    if (!compTouched) compEl.value = suggestCompHours(hrs, appState.data.settings);
    if (!mealTouched) mealEl.value = suggestMealAmount(hrs, appState.data.settings);
    modalSheet.querySelectorAll('[data-quick-hours]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.quickHours) === Number(hrs));
    });
  };

  compEl.addEventListener('input', () => {
    compTouched = true;
  });
  mealEl.addEventListener('input', () => {
    mealTouched = true;
  });

  const handleTimeChange = () => {
    const calculated = calcHoursBetweenTimes(startEl.value, endEl.value);
    if (calculated !== null && calculated > 0) {
      hoursEl.value = calculated;
      syncSuggestions(calculated);
    }
  };

  startEl.addEventListener('change', handleTimeChange);
  endEl.addEventListener('change', handleTimeChange);

  hoursEl.addEventListener('input', () => {
    const hrs = Number(hoursEl.value);
    if (Number.isFinite(hrs) && hrs >= 0) syncSuggestions(hrs);
  });

  modalSheet.querySelectorAll('[data-quick-hours]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = Number(btn.dataset.quickHours);
      hoursEl.value = val;
      startEl.value = '';
      endEl.value = '';
      syncSuggestions(val);
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const hours = roundNum(hoursEl.value, 2);
    const compHours = roundNum(compEl.value, 2);
    const mealAmount = roundNum(mealEl.value, 2);
    const date = dateEl.value || toDateStr();

    if (!(hours > 0)) {
      showToast('请输入大于 0 的加班时长');
      return;
    }

    const record = {
      id: existing ? existing.id : uid('ot'),
      date,
      startTime: startEl.value || '',
      endTime: endEl.value || '',
      hours,
      compHours: Math.max(0, compHours),
      mealAmount: Math.max(0, mealAmount),
      note: noteEl.value.trim(),
      createdAt: existing ? existing.createdAt : Date.now(),
    };

    if (existing) {
      const idx = appState.data.overtimeRecords.findIndex((r) => r.id === existing.id);
      if (idx !== -1) appState.data.overtimeRecords[idx] = record;
    } else {
      appState.data.overtimeRecords.push(record);
      appState.selectedWeekStart = getWeekStart(date);
    }

    persist();
    closeModal();
    render();
    showToast(existing ? '已更新加班记录' : `已记录加班 ${formatHours(hours)} 小时`);
    runCloudWrite(() => upsertOvertime(record));
  });
}

function bindCompUseForm(existing, maxAvail) {
  const form = document.getElementById('modal-form');
  const dateEl = document.getElementById('f-date');
  const hoursEl = document.getElementById('f-hours');
  const noteEl = document.getElementById('f-note');
  const warnEl = document.getElementById('balance-warn');

  const checkWarn = () => {
    const val = roundNum(hoursEl.value, 2);
    if (val > maxAvail) {
      warnEl.textContent = `超出当前可用调休 ${formatHours(roundNum(val - maxAvail))} 小时，保存后余额将显示为负数（预支调休）。`;
      warnEl.hidden = false;
    } else {
      warnEl.hidden = true;
    }
    modalSheet.querySelectorAll('[data-quick-comp]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.quickComp) === val);
    });
  };

  checkWarn();
  hoursEl.addEventListener('input', checkWarn);

  modalSheet.querySelectorAll('[data-quick-comp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      hoursEl.value = btn.dataset.quickComp;
      checkWarn();
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const hours = roundNum(hoursEl.value, 2);
    const date = dateEl.value || toDateStr();
    if (!(hours > 0)) {
      showToast('请输入大于 0 的调休时长');
      return;
    }

    const record = {
      id: existing ? existing.id : uid('cu'),
      date,
      hours,
      note: noteEl.value.trim(),
      createdAt: existing ? existing.createdAt : Date.now(),
    };

    if (existing) {
      const idx = appState.data.compUses.findIndex((r) => r.id === existing.id);
      if (idx !== -1) appState.data.compUses[idx] = record;
    } else {
      appState.data.compUses.push(record);
      appState.selectedWeekStart = getWeekStart(date);
    }

    persist();
    closeModal();
    render();
    showToast(existing ? '已更新调休记录' : `已记录使用调休 ${formatHours(hours)} 小时`);
    runCloudWrite(() => upsertCompUse(record));
  });
}

function bindMealUseForm(existing, maxAvail) {
  const form = document.getElementById('modal-form');
  const dateEl = document.getElementById('f-date');
  const amountEl = document.getElementById('f-amount');
  const noteEl = document.getElementById('f-note');
  const warnEl = document.getElementById('balance-warn');

  const checkWarn = () => {
    const val = roundNum(amountEl.value, 2);
    if (val > maxAvail) {
      warnEl.textContent = `超出当前可用餐补 ¥${formatMoney(roundNum(val - maxAvail))}，保存后余额将显示为负数。`;
      warnEl.hidden = false;
    } else {
      warnEl.hidden = true;
    }
    modalSheet.querySelectorAll('[data-quick-meal]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.quickMeal) === val);
    });
  };

  checkWarn();
  amountEl.addEventListener('input', checkWarn);

  modalSheet.querySelectorAll('[data-quick-meal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      amountEl.value = btn.dataset.quickMeal;
      checkWarn();
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const amount = roundNum(amountEl.value, 2);
    const date = dateEl.value || toDateStr();
    if (!(amount > 0)) {
      showToast('请输入大于 0 的金额');
      return;
    }

    const record = {
      id: existing ? existing.id : uid('mu'),
      date,
      amount,
      note: noteEl.value.trim(),
      createdAt: existing ? existing.createdAt : Date.now(),
    };

    if (existing) {
      const idx = appState.data.mealUses.findIndex((r) => r.id === existing.id);
      if (idx !== -1) appState.data.mealUses[idx] = record;
    } else {
      appState.data.mealUses.push(record);
      appState.selectedWeekStart = getWeekStart(date);
    }

    persist();
    closeModal();
    render();
    showToast(existing ? '已更新餐补记录' : `已记录使用餐补 ¥${formatMoney(amount)}`);
    runCloudWrite(() => upsertMealUse(record));
  });
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Event delegation
document.querySelector('.tab-bar').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (btn && btn.dataset.tab) setTab(btn.dataset.tab);
});

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  if (action === 'close-modal') {
    closeModal();
  } else if (action === 'prev-week') {
    appState.selectedWeekStart = addDays(appState.selectedWeekStart, -7);
    render();
  } else if (action === 'next-week') {
    appState.selectedWeekStart = addDays(appState.selectedWeekStart, 7);
    render();
  } else if (action === 'go-this-week') {
    appState.selectedWeekStart = getWeekStart(toDateStr());
    render();
  } else if (action === 'open-modal') {
    const defaultDate =
      appState.selectedWeekStart === getWeekStart(toDateStr())
        ? toDateStr()
        : appState.selectedWeekStart;
    openModal(target.dataset.type, { defaultDate });
  } else if (action === 'open-add-overtime-date') {
    openModal('overtime', { defaultDate: target.dataset.date });
  } else if (action === 'edit-entry') {
    openModal(target.dataset.kind, { id: target.dataset.id });
  } else if (action === 'open-auth') {
    openModal('auth');
  } else if (action === 'sync-now') {
    performSync({ silent: false, showMergeToast: true });
  } else if (action === 'sign-out') {
    if (!window.confirm('退出登录后将停止云端自动同步（本机已保存的记录仍会保留），确定退出吗？')) return;
    signOut().then(() => {
      appState.session = null;
      appState.syncStatus = 'local';
      appState.lastSyncError = '';
      render();
      showToast('已退出登录');
    });
  } else if (action === 'delete-entry') {
    if (!appState.modal?.id) return;
    if (!window.confirm('确定要删除这条记录吗？')) return;
    const { type, id } = appState.modal;
    if (type === 'overtime') {
      appState.data.overtimeRecords = appState.data.overtimeRecords.filter((r) => r.id !== id);
    } else if (type === 'compUse') {
      appState.data.compUses = appState.data.compUses.filter((r) => r.id !== id);
    } else if (type === 'mealUse') {
      appState.data.mealUses = appState.data.mealUses.filter((r) => r.id !== id);
    }
    persist();
    closeModal();
    render();
    showToast('已删除记录');
    runCloudWrite(() => {
      if (type === 'overtime') return deleteOvertime(id);
      if (type === 'compUse') return deleteCompUse(id);
      return deleteMealUse(id);
    });
  } else if (action === 'set-filter') {
    appState.recordsFilter = target.dataset.filter;
    render();
  } else if (action === 'set-stats-mode') {
    appState.statsMode = target.dataset.mode;
    render();
  } else if (action === 'jump-week') {
    appState.selectedWeekStart = target.dataset.week;
    setTab('overview');
  } else if (action === 'export-csv') {
    const csv = exportToCsv(appState.data);
    downloadFile(`加班调休记录_${toDateStr()}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('已导出 CSV 文件');
  } else if (action === 'export-json') {
    const json = JSON.stringify(appState.data, null, 2);
    downloadFile(`加班调休备份_${toDateStr()}.json`, json, 'application/json');
    showToast('已导出 JSON 备份');
  } else if (action === 'import-json') {
    importInput.value = '';
    importInput.click();
  } else if (action === 'load-demo') {
    if (!isEmptyData() && !window.confirm('加载示例数据将覆盖当前全部记录，确定继续吗？')) return;
    appState.data = generateDemoState(toDateStr());
    appState.selectedWeekStart = getWeekStart(toDateStr());
    persist();
    setTab('overview');
    showToast('已加载示例数据');
    runCloudWrite(() => replaceAllCloudData(appState.data));
  } else if (action === 'clear-all') {
    if (!window.confirm('确定清空所有加班、调休和餐补记录吗？此操作不可撤销。')) return;
    appState.data = createEmptyState();
    appState.data.settings = { ...DEFAULT_SETTINGS };
    persist();
    render();
    showToast('已清空全部数据');
    runCloudWrite(() => replaceAllCloudData(appState.data));
  }
});

importInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = parseImportJson(text);
    if (!window.confirm(`检测到 ${parsed.overtimeRecords.length} 条加班、${parsed.compUses.length} 条调休、${parsed.mealUses.length} 条餐补记录。确定导入并覆盖当前数据吗？`)) {
      return;
    }
    appState.data = parsed;
    persist();
    setTab('overview');
    showToast('备份已恢复');
    runCloudWrite(() => replaceAllCloudData(appState.data));
  } catch (err) {
    showToast(`导入失败：${err.message || '文件格式错误'}`);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && appState.modal) closeModal();
});

// Register Service Worker for offline PWA support
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Initial render
render();

// Auto-sync on startup and when returning to the app
if (appState.session) {
  performSync({ silent: true });
}
window.addEventListener('focus', () => {
  if (appState.session && Date.now() - appState.lastAutoPullAt > 30_000) {
    performSync({ silent: true });
  }
});
window.addEventListener('online', () => {
  if (appState.session) performSync({ silent: true });
});
