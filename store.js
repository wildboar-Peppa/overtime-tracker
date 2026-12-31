const STORAGE_KEY = 'overtime_tracker_state_v1';

export const DEFAULT_SETTINGS = {
  compRatio: 1,
  mealRuleEnabled: true,
  mealThresholdHours: 2,
  mealDefaultAmount: 30,
};

export function createEmptyState() {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    overtimeRecords: [],
    compUses: [],
    mealUses: [],
  };
}

export function roundNum(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((num + Number.EPSILON) * factor) / factor;
}

export function formatHours(value) {
  const n = roundNum(value, 2);
  return Number.isInteger(n) ? `${n}` : `${n}`.replace(/\.?0+$/, '');
}

export function formatMoney(value) {
  const n = roundNum(value, 2);
  return Number.isInteger(n) ? `${n}` : n.toFixed(2).replace(/0$/, '');
}

export function toDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateStr(str) {
  const [y, m, d] = (str || '').split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateStr, delta) {
  const dt = parseDateStr(dateStr);
  dt.setDate(dt.getDate() + delta);
  return toDateStr(dt);
}

/**
 * Returns Monday of the week containing `dateStr` (YYYY-MM-DD).
 */
export function getWeekStart(dateStr) {
  const dt = parseDateStr(dateStr);
  const day = dt.getDay(); // 0=Sun, 1=Mon...
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return toDateStr(dt);
}

export function getWeekDates(weekStartStr) {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStartStr, i));
}

export function getWeekEnd(weekStartStr) {
  return addDays(weekStartStr, 6);
}

export function getWeekdayLabel(dateStr) {
  const labels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return labels[parseDateStr(dateStr).getDay()];
}

export function getShortDate(dateStr) {
  const [, m, d] = dateStr.split('-');
  return `${Number(m)}/${Number(d)}`;
}

export function getFullDateLabel(dateStr) {
  const [, m, d] = dateStr.split('-');
  return `${Number(m)}月${Number(d)}日 ${getWeekdayLabel(dateStr)}`;
}

export function getWeekRangeLabel(weekStartStr) {
  const end = getWeekEnd(weekStartStr);
  const [sy, sm, sd] = weekStartStr.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  if (sy === ey && sm === em) {
    return `${sy}年${sm}月${sd}日 – ${ed}日`;
  }
  if (sy === ey) {
    return `${sy}年${sm}月${sd}日 – ${em}月${ed}日`;
  }
  return `${sy}/${sm}/${sd} – ${ey}/${em}/${ed}`;
}

export function getWeekTitle(weekStartStr, todayStr = toDateStr()) {
  const currentStart = getWeekStart(todayStr);
  if (weekStartStr === currentStart) return '本周';
  if (weekStartStr === addDays(currentStart, -7)) return '上周';
  if (weekStartStr === addDays(currentStart, 7)) return '下周';
  const dt = parseDateStr(weekStartStr);
  const weekOfMonth = Math.ceil(dt.getDate() / 7);
  return `${dt.getMonth() + 1}月第${weekOfMonth}周`;
}

export function suggestCompHours(hours, settings) {
  const ratio = Number(settings?.compRatio ?? 1);
  return roundNum(Number(hours || 0) * (Number.isFinite(ratio) ? ratio : 1), 2);
}

export function suggestMealAmount(hours, settings) {
  if (!settings?.mealRuleEnabled) return 0;
  const threshold = Number(settings.mealThresholdHours ?? 2);
  const amount = Number(settings.mealDefaultAmount ?? 30);
  return Number(hours || 0) >= threshold ? roundNum(amount, 2) : 0;
}

export function calcHoursBetweenTimes(startTime, endTime) {
  if (!startTime || !endTime) return null;
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => !Number.isFinite(n))) return null;
  let diffMin = eh * 60 + em - (sh * 60 + sm);
  if (diffMin <= 0) {
    // Support overnight overtime crossing midnight
    diffMin += 24 * 60;
  }
  if (diffMin > 24 * 60) return null;
  return roundNum(diffMin / 60, 2);
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeState(raw) {
  const base = createEmptyState();
  if (!raw || typeof raw !== 'object') return base;
  const settings = {
    compRatio: roundNum(raw.settings?.compRatio ?? DEFAULT_SETTINGS.compRatio, 2),
    mealRuleEnabled:
      typeof raw.settings?.mealRuleEnabled === 'boolean'
        ? raw.settings.mealRuleEnabled
        : DEFAULT_SETTINGS.mealRuleEnabled,
    mealThresholdHours: roundNum(
      raw.settings?.mealThresholdHours ?? DEFAULT_SETTINGS.mealThresholdHours,
      2
    ),
    mealDefaultAmount: roundNum(
      raw.settings?.mealDefaultAmount ?? DEFAULT_SETTINGS.mealDefaultAmount,
      2
    ),
  };
  if (settings.compRatio < 0) settings.compRatio = 1;
  if (settings.mealThresholdHours < 0) settings.mealThresholdHours = 2;
  if (settings.mealDefaultAmount < 0) settings.mealDefaultAmount = 30;

  const sanitizeDate = (d) =>
    typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : toDateStr();

  return {
    version: 1,
    settings,
    overtimeRecords: Array.isArray(raw.overtimeRecords)
      ? raw.overtimeRecords
          .filter((r) => r && typeof r === 'object')
          .map((r) => ({
            id: String(r.id || uid('ot')),
            date: sanitizeDate(r.date),
            startTime: typeof r.startTime === 'string' ? r.startTime : '',
            endTime: typeof r.endTime === 'string' ? r.endTime : '',
            hours: Math.max(0, roundNum(r.hours, 2)),
            compHours: Math.max(0, roundNum(r.compHours ?? r.hours, 2)),
            mealAmount: Math.max(0, roundNum(r.mealAmount ?? 0, 2)),
            note: typeof r.note === 'string' ? r.note.trim() : '',
            createdAt: Number(r.createdAt || Date.now()),
          }))
      : [],
    compUses: Array.isArray(raw.compUses)
      ? raw.compUses
          .filter((r) => r && typeof r === 'object')
          .map((r) => ({
            id: String(r.id || uid('cu')),
            date: sanitizeDate(r.date),
            hours: Math.max(0, roundNum(r.hours, 2)),
            note: typeof r.note === 'string' ? r.note.trim() : '',
            createdAt: Number(r.createdAt || Date.now()),
          }))
      : [],
    mealUses: Array.isArray(raw.mealUses)
      ? raw.mealUses
          .filter((r) => r && typeof r === 'object')
          .map((r) => ({
            id: String(r.id || uid('mu')),
            date: sanitizeDate(r.date),
            amount: Math.max(0, roundNum(r.amount, 2)),
            note: typeof r.note === 'string' ? r.note.trim() : '',
            createdAt: Number(r.createdAt || Date.now()),
          }))
      : [],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return createEmptyState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function computeSummary(state) {
  const totalOvertimeHours = roundNum(
    state.overtimeRecords.reduce((sum, r) => sum + Number(r.hours || 0), 0)
  );
  const totalCompEarned = roundNum(
    state.overtimeRecords.reduce((sum, r) => sum + Number(r.compHours || 0), 0)
  );
  const totalCompUsed = roundNum(
    state.compUses.reduce((sum, r) => sum + Number(r.hours || 0), 0)
  );
  const availableComp = roundNum(totalCompEarned - totalCompUsed);

  const totalMealEarned = roundNum(
    state.overtimeRecords.reduce((sum, r) => sum + Number(r.mealAmount || 0), 0)
  );
  const totalMealUsed = roundNum(
    state.mealUses.reduce((sum, r) => sum + Number(r.amount || 0), 0)
  );
  const availableMeal = roundNum(totalMealEarned - totalMealUsed);

  return {
    totalOvertimeHours,
    totalCompEarned,
    totalCompUsed,
    availableComp,
    totalMealEarned,
    totalMealUsed,
    availableMeal,
  };
}

export function computeWeekStats(state, weekStartStr) {
  const weekDates = getWeekDates(weekStartStr);
  const dateSet = new Set(weekDates);

  const otRecords = state.overtimeRecords.filter((r) => dateSet.has(r.date));
  const cuRecords = state.compUses.filter((r) => dateSet.has(r.date));
  const muRecords = state.mealUses.filter((r) => dateSet.has(r.date));

  const dailyHours = weekDates.map((d) =>
    roundNum(
      otRecords.filter((r) => r.date === d).reduce((s, r) => s + Number(r.hours || 0), 0)
    )
  );

  const overtimeHours = roundNum(otRecords.reduce((s, r) => s + Number(r.hours || 0), 0));
  const compEarned = roundNum(otRecords.reduce((s, r) => s + Number(r.compHours || 0), 0));
  const mealEarned = roundNum(otRecords.reduce((s, r) => s + Number(r.mealAmount || 0), 0));
  const compUsed = roundNum(cuRecords.reduce((s, r) => s + Number(r.hours || 0), 0));
  const mealUsed = roundNum(muRecords.reduce((s, r) => s + Number(r.amount || 0), 0));

  const entries = [
    ...otRecords.map((r) => ({ ...r, kind: 'overtime' })),
    ...cuRecords.map((r) => ({ ...r, kind: 'compUse' })),
    ...muRecords.map((r) => ({ ...r, kind: 'mealUse' })),
  ].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  return {
    weekDates,
    dailyHours,
    overtimeHours,
    compEarned,
    mealEarned,
    compUsed,
    mealUsed,
    entries,
  };
}

export function getRecentWeeksStats(state, count = 8, todayStr = toDateStr()) {
  const currentStart = getWeekStart(todayStr);
  const weeks = [];
  for (let i = count - 1; i >= 0; i--) {
    const start = addDays(currentStart, -7 * i);
    const stats = computeWeekStats(state, start);
    weeks.push({
      weekStart: start,
      shortLabel: getShortDate(start),
      rangeLabel: getWeekRangeLabel(start),
      isCurrent: i === 0,
      ...stats,
    });
  }
  return weeks;
}

export function getMonthlyStats(state) {
  const map = new Map();
  const ensure = (month) => {
    if (!map.has(month)) {
      map.set(month, {
        month,
        overtimeHours: 0,
        compEarned: 0,
        compUsed: 0,
        mealEarned: 0,
        mealUsed: 0,
        count: 0,
      });
    }
    return map.get(month);
  };

  for (const r of state.overtimeRecords) {
    const m = ensure(r.date.slice(0, 7));
    m.overtimeHours = roundNum(m.overtimeHours + Number(r.hours || 0));
    m.compEarned = roundNum(m.compEarned + Number(r.compHours || 0));
    m.mealEarned = roundNum(m.mealEarned + Number(r.mealAmount || 0));
    m.count += 1;
  }
  for (const r of state.compUses) {
    const m = ensure(r.date.slice(0, 7));
    m.compUsed = roundNum(m.compUsed + Number(r.hours || 0));
  }
  for (const r of state.mealUses) {
    const m = ensure(r.date.slice(0, 7));
    m.mealUsed = roundNum(m.mealUsed + Number(r.amount || 0));
  }

  return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
}

export function getAllEntries(state) {
  return [
    ...state.overtimeRecords.map((r) => ({ ...r, kind: 'overtime' })),
    ...state.compUses.map((r) => ({ ...r, kind: 'compUse' })),
    ...state.mealUses.map((r) => ({ ...r, kind: 'mealUse' })),
  ].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export function generateDemoState(todayStr = toDateStr()) {
  const ws = getWeekStart(todayStr);
  const now = Date.now();
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    overtimeRecords: [
      {
        id: uid('ot'),
        date: addDays(ws, -13),
        startTime: '18:30',
        endTime: '21:00',
        hours: 2.5,
        compHours: 2.5,
        mealAmount: 30,
        note: '需求评审与接口联调',
        createdAt: now - 13 * 86400000,
      },
      {
        id: uid('ot'),
        date: addDays(ws, -11),
        startTime: '18:30',
        endTime: '20:30',
        hours: 2,
        compHours: 2,
        mealAmount: 30,
        note: '上线前回归测试',
        createdAt: now - 11 * 86400000,
      },
      {
        id: uid('ot'),
        date: addDays(ws, -6),
        startTime: '18:30',
        endTime: '21:30',
        hours: 3,
        compHours: 3,
        mealAmount: 30,
        note: '版本发布值班',
        createdAt: now - 6 * 86400000,
      },
      {
        id: uid('ot'),
        date: addDays(ws, -4),
        startTime: '18:30',
        endTime: '20:00',
        hours: 1.5,
        compHours: 1.5,
        mealAmount: 0,
        note: '处理线上紧急 Bug',
        createdAt: now - 4 * 86400000,
      },
      {
        id: uid('ot'),
        date: addDays(ws, 0),
        startTime: '18:30',
        endTime: '20:30',
        hours: 2,
        compHours: 2,
        mealAmount: 30,
        note: '年度报表汇总',
        createdAt: now - 3 * 3600000,
      },
      {
        id: uid('ot'),
        date: addDays(ws, 2),
        startTime: '18:30',
        endTime: '21:30',
        hours: 3,
        compHours: 3,
        mealAmount: 30,
        note: '跨年系统巡检准备',
        createdAt: now - 2 * 3600000,
      },
    ],
    compUses: [
      {
        id: uid('cu'),
        date: addDays(ws, -3),
        hours: 4,
        note: '周五下午调休半天',
        createdAt: now - 3 * 86400000,
      },
    ],
    mealUses: [
      {
        id: uid('mu'),
        date: addDays(ws, -6),
        amount: 32,
        note: '加班晚餐外卖',
        createdAt: now - 6 * 86400000 + 3600000,
      },
      {
        id: uid('mu'),
        date: addDays(ws, 0),
        amount: 28,
        note: '轻食简餐',
        createdAt: now - 3600000,
      },
    ],
  };
}

export function exportToCsv(state) {
  const header = ['类型', '日期', '开始时间', '结束时间', '加班时长(h)', '折算/使用调休(h)', '获得/使用餐补(元)', '备注'];
  const rows = getAllEntries(state).map((e) => {
    if (e.kind === 'overtime') {
      return ['加班', e.date, e.startTime || '', e.endTime || '', e.hours, e.compHours, e.mealAmount, e.note || ''];
    }
    if (e.kind === 'compUse') {
      return ['已用调休', e.date, '', '', '', -e.hours, '', e.note || ''];
    }
    return ['已用餐补', e.date, '', '', '', '', -e.amount, e.note || ''];
  });

  const escapeCell = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [header, ...rows].map((row) => row.map(escapeCell).join(','));
  // BOM for Excel UTF-8 compatibility
  return '\uFEFF' + lines.join('\r\n');
}

export function parseImportJson(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('文件内容不是有效的 JSON 对象');
  }
  return normalizeState(parsed);
}
