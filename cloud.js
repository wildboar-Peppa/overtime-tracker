import { DEFAULT_SETTINGS, roundNum, toDateStr } from './store.js';

export const SUPABASE_URL = 'https://dscnlsjhzzugbuurkbvd.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_hUU06pALn1LjrXMurW5aVQ_2jDy5JgC';

const SESSION_KEY = 'overtime_tracker_auth_v1';
const LAST_SYNC_KEY = 'overtime_tracker_last_sync_v1';

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

export function getStoredSession() {
  const s = readJson(SESSION_KEY);
  if (!s || !s.access_token || !s.user?.id) return null;
  return s;
}

export function getLastSyncTime() {
  const raw = readJson(LAST_SYNC_KEY);
  return typeof raw === 'number' ? raw : 0;
}

export function setLastSyncTime(ts = Date.now()) {
  writeJson(LAST_SYNC_KEY, ts);
}

function normalizeSession(raw) {
  if (!raw || !raw.access_token || !raw.user?.id) return null;
  const expiresAt =
    typeof raw.expires_at === 'number'
      ? raw.expires_at * (raw.expires_at < 1e12 ? 1000 : 1)
      : Date.now() + Number(raw.expires_in || 3600) * 1000;
  return {
    access_token: raw.access_token,
    refresh_token: raw.refresh_token || '',
    expires_at: expiresAt,
    user: {
      id: raw.user.id,
      email: raw.user.email || '',
    },
  };
}

function translateAuthError(message) {
  const m = String(message || '').toLowerCase();
  if (m.includes('invalid login credentials')) return '邮箱或密码错误';
  if (m.includes('email not confirmed')) return '邮箱尚未验证，请先前往邮箱点击确认链接';
  if (m.includes('user already registered') || m.includes('already been registered')) {
    return '该邮箱已注册，请直接切换为「登录」';
  }
  if (m.includes('password should be at least')) return '密码长度至少需要 6 位';
  if (m.includes('unable to validate email') || m.includes('invalid email')) return '请输入有效的邮箱地址';
  if (m.includes('rate limit') || m.includes('too many requests')) return '操作过于频繁，请稍后再试';
  if (m.includes('signup is disabled')) return '当前项目已关闭注册';
  if (m.includes('failed to fetch') || m.includes('network')) return '网络连接失败，请检查网络后重试';
  return message || '请求失败，请稍后重试';
}

async function parseResponseError(res) {
  try {
    const data = await res.json();
    return data.msg || data.error_description || data.message || data.error || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

export async function signUpWithEmail(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  if (!res.ok) {
    throw new Error(translateAuthError(await parseResponseError(res)));
  }

  const data = await res.json();
  // When email confirmation is enabled, Supabase returns user without access_token
  if (data.access_token && data.user?.id) {
    const session = normalizeSession(data);
    writeJson(SESSION_KEY, session);
    return { session, needsEmailConfirm: false, user: session.user };
  }
  return {
    session: null,
    needsEmailConfirm: true,
    user: data.user || { email: email.trim() },
  };
}

export async function signInWithEmail(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  if (!res.ok) {
    throw new Error(translateAuthError(await parseResponseError(res)));
  }

  const data = await res.json();
  const session = normalizeSession(data);
  if (!session) throw new Error('登录响应异常，请重试');
  writeJson(SESSION_KEY, session);
  return session;
}

export async function signOut() {
  const current = getStoredSession();
  writeJson(SESSION_KEY, null);
  writeJson(LAST_SYNC_KEY, null);
  if (!current?.access_token) return;
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${current.access_token}`,
      },
    });
  } catch {
    // Ignore network error on logout; local session is already cleared
  }
}

let refreshPromise = null;

export async function ensureFreshSession() {
  const current = getStoredSession();
  if (!current) return null;
  if (current.expires_at > Date.now() + 60_000) return current;
  if (!current.refresh_token) {
    writeJson(SESSION_KEY, null);
    return null;
  }
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_PUBLISHABLE_KEY,
            Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_token: current.refresh_token }),
        });
        if (!res.ok) {
          if (res.status === 400 || res.status === 401) {
            writeJson(SESSION_KEY, null);
            return null;
          }
          return current;
        }
        const next = normalizeSession(await res.json());
        if (next) {
          writeJson(SESSION_KEY, next);
          return next;
        }
        return current;
      } catch {
        return current;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function restRequest(path, { method = 'GET', body = undefined, prefer = '' } = {}) {
  const session = await ensureFreshSession();
  if (!session) throw new Error('AUTH_REQUIRED');

  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${session.access_token}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401) {
    writeJson(SESSION_KEY, null);
    throw new Error('AUTH_EXPIRED');
  }

  if (!res.ok) {
    const errText = await parseResponseError(res);
    throw new Error(errText);
  }

  if (res.status === 204 || prefer.includes('return=minimal')) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function toIso(ts) {
  const n = Number(ts);
  if (Number.isFinite(n) && n > 0) return new Date(n).toISOString();
  return new Date().toISOString();
}

function fromIso(iso) {
  if (!iso) return Date.now();
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Date.now();
}

function settingsToRow(userId, settings) {
  return {
    user_id: userId,
    comp_ratio: roundNum(settings?.compRatio ?? DEFAULT_SETTINGS.compRatio, 2),
    meal_rule_enabled:
      typeof settings?.mealRuleEnabled === 'boolean'
        ? settings.mealRuleEnabled
        : DEFAULT_SETTINGS.mealRuleEnabled,
    meal_threshold_hours: roundNum(
      settings?.mealThresholdHours ?? DEFAULT_SETTINGS.mealThresholdHours,
      2
    ),
    meal_default_amount: roundNum(
      settings?.mealDefaultAmount ?? DEFAULT_SETTINGS.mealDefaultAmount,
      2
    ),
    updated_at: new Date().toISOString(),
  };
}

function rowToSettings(row) {
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    compRatio: roundNum(row.comp_ratio ?? DEFAULT_SETTINGS.compRatio, 2),
    mealRuleEnabled:
      typeof row.meal_rule_enabled === 'boolean'
        ? row.meal_rule_enabled
        : DEFAULT_SETTINGS.mealRuleEnabled,
    mealThresholdHours: roundNum(
      row.meal_threshold_hours ?? DEFAULT_SETTINGS.mealThresholdHours,
      2
    ),
    mealDefaultAmount: roundNum(
      row.meal_default_amount ?? DEFAULT_SETTINGS.mealDefaultAmount,
      2
    ),
  };
}

function overtimeToRow(userId, r) {
  return {
    user_id: userId,
    id: r.id,
    record_date: r.date || toDateStr(),
    start_time: r.startTime || '',
    end_time: r.endTime || '',
    hours: roundNum(r.hours, 2),
    comp_hours: roundNum(r.compHours ?? r.hours, 2),
    meal_amount: roundNum(r.mealAmount ?? 0, 2),
    note: r.note || '',
    created_at: toIso(r.createdAt),
    updated_at: new Date().toISOString(),
  };
}

function rowToOvertime(row) {
  return {
    id: row.id,
    date: row.record_date,
    startTime: row.start_time || '',
    endTime: row.end_time || '',
    hours: roundNum(row.hours, 2),
    compHours: roundNum(row.comp_hours, 2),
    mealAmount: roundNum(row.meal_amount, 2),
    note: row.note || '',
    createdAt: fromIso(row.created_at),
  };
}

function compUseToRow(userId, r) {
  return {
    user_id: userId,
    id: r.id,
    record_date: r.date || toDateStr(),
    hours: roundNum(r.hours, 2),
    note: r.note || '',
    created_at: toIso(r.createdAt),
    updated_at: new Date().toISOString(),
  };
}

function rowToCompUse(row) {
  return {
    id: row.id,
    date: row.record_date,
    hours: roundNum(row.hours, 2),
    note: row.note || '',
    createdAt: fromIso(row.created_at),
  };
}

function mealUseToRow(userId, r) {
  return {
    user_id: userId,
    id: r.id,
    record_date: r.date || toDateStr(),
    amount: roundNum(r.amount, 2),
    note: r.note || '',
    created_at: toIso(r.createdAt),
    updated_at: new Date().toISOString(),
  };
}

function rowToMealUse(row) {
  return {
    id: row.id,
    date: row.record_date,
    amount: roundNum(row.amount, 2),
    note: row.note || '',
    createdAt: fromIso(row.created_at),
  };
}

export async function pullCloudState() {
  const [settingsRows, otRows, cuRows, muRows] = await Promise.all([
    restRequest('user_settings?select=*'),
    restRequest('overtime_records?select=*&order=record_date.desc'),
    restRequest('comp_uses?select=*&order=record_date.desc'),
    restRequest('meal_uses?select=*&order=record_date.desc'),
  ]);

  return {
    hasSettings: Array.isArray(settingsRows) && settingsRows.length > 0,
    settings: rowToSettings(settingsRows?.[0]),
    overtimeRecords: Array.isArray(otRows) ? otRows.map(rowToOvertime) : [],
    compUses: Array.isArray(cuRows) ? cuRows.map(rowToCompUse) : [],
    mealUses: Array.isArray(muRows) ? muRows.map(rowToMealUse) : [],
  };
}

export async function upsertSettings(settings) {
  const session = await ensureFreshSession();
  if (!session) return;
  await restRequest('user_settings?on_conflict=user_id', {
    method: 'POST',
    body: settingsToRow(session.user.id, settings),
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  setLastSyncTime();
}

export async function upsertOvertime(record) {
  const session = await ensureFreshSession();
  if (!session) return;
  await restRequest('overtime_records?on_conflict=user_id,id', {
    method: 'POST',
    body: overtimeToRow(session.user.id, record),
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  setLastSyncTime();
}

export async function deleteOvertime(id) {
  const session = await ensureFreshSession();
  if (!session) return;
  await restRequest(
    `overtime_records?user_id=eq.${encodeURIComponent(session.user.id)}&id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE', prefer: 'return=minimal' }
  );
  setLastSyncTime();
}

export async function upsertCompUse(record) {
  const session = await ensureFreshSession();
  if (!session) return;
  await restRequest('comp_uses?on_conflict=user_id,id', {
    method: 'POST',
    body: compUseToRow(session.user.id, record),
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  setLastSyncTime();
}

export async function deleteCompUse(id) {
  const session = await ensureFreshSession();
  if (!session) return;
  await restRequest(
    `comp_uses?user_id=eq.${encodeURIComponent(session.user.id)}&id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE', prefer: 'return=minimal' }
  );
  setLastSyncTime();
}

export async function upsertMealUse(record) {
  const session = await ensureFreshSession();
  if (!session) return;
  await restRequest('meal_uses?on_conflict=user_id,id', {
    method: 'POST',
    body: mealUseToRow(session.user.id, record),
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  setLastSyncTime();
}

export async function deleteMealUse(id) {
  const session = await ensureFreshSession();
  if (!session) return;
  await restRequest(
    `meal_uses?user_id=eq.${encodeURIComponent(session.user.id)}&id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE', prefer: 'return=minimal' }
  );
  setLastSyncTime();
}

export async function replaceAllCloudData(state) {
  const session = await ensureFreshSession();
  if (!session) return;
  const uid = encodeURIComponent(session.user.id);
  await Promise.all([
    restRequest(`overtime_records?user_id=eq.${uid}`, { method: 'DELETE', prefer: 'return=minimal' }),
    restRequest(`comp_uses?user_id=eq.${uid}`, { method: 'DELETE', prefer: 'return=minimal' }),
    restRequest(`meal_uses?user_id=eq.${uid}`, { method: 'DELETE', prefer: 'return=minimal' }),
  ]);
  await pushAllRecords(state);
}

export async function pushAllRecords(state) {
  const session = await ensureFreshSession();
  if (!session) return;
  const userId = session.user.id;
  const tasks = [
    restRequest('user_settings?on_conflict=user_id', {
      method: 'POST',
      body: settingsToRow(userId, state.settings),
      prefer: 'resolution=merge-duplicates,return=minimal',
    }),
  ];

  if (state.overtimeRecords.length) {
    tasks.push(
      restRequest('overtime_records?on_conflict=user_id,id', {
        method: 'POST',
        body: state.overtimeRecords.map((r) => overtimeToRow(userId, r)),
        prefer: 'resolution=merge-duplicates,return=minimal',
      })
    );
  }
  if (state.compUses.length) {
    tasks.push(
      restRequest('comp_uses?on_conflict=user_id,id', {
        method: 'POST',
        body: state.compUses.map((r) => compUseToRow(userId, r)),
        prefer: 'resolution=merge-duplicates,return=minimal',
      })
    );
  }
  if (state.mealUses.length) {
    tasks.push(
      restRequest('meal_uses?on_conflict=user_id,id', {
        method: 'POST',
        body: state.mealUses.map((r) => mealUseToRow(userId, r)),
        prefer: 'resolution=merge-duplicates,return=minimal',
      })
    );
  }
  await Promise.all(tasks);
  setLastSyncTime();
}

/**
 * Merges local state with cloud state by ID, uploads local-only records,
 * and returns the merged state.
 */
export async function syncAndMergeState(localState, { pushLocalOnly = true } = {}) {
  const session = await ensureFreshSession();
  if (!session) throw new Error('AUTH_REQUIRED');

  const remote = await pullCloudState();
  const userId = session.user.id;

  const mergeList = (localArr, remoteArr) => {
    const map = new Map();
    for (const item of remoteArr) map.set(item.id, item);
    const toPush = [];
    for (const item of localArr) {
      if (!map.has(item.id)) {
        map.set(item.id, item);
        toPush.push(item);
      }
    }
    return { merged: Array.from(map.values()), toPush };
  };

  const ot = mergeList(localState.overtimeRecords, remote.overtimeRecords);
  const cu = mergeList(localState.compUses, remote.compUses);
  const mu = mergeList(localState.mealUses, remote.mealUses);

  const pushTasks = [];
  if (pushLocalOnly) {
    if (!remote.hasSettings) {
      pushTasks.push(
        restRequest('user_settings?on_conflict=user_id', {
          method: 'POST',
          body: settingsToRow(userId, localState.settings),
          prefer: 'resolution=merge-duplicates,return=minimal',
        })
      );
    }
    if (ot.toPush.length) {
      pushTasks.push(
        restRequest('overtime_records?on_conflict=user_id,id', {
          method: 'POST',
          body: ot.toPush.map((r) => overtimeToRow(userId, r)),
          prefer: 'resolution=merge-duplicates,return=minimal',
        })
      );
    }
    if (cu.toPush.length) {
      pushTasks.push(
        restRequest('comp_uses?on_conflict=user_id,id', {
          method: 'POST',
          body: cu.toPush.map((r) => compUseToRow(userId, r)),
          prefer: 'resolution=merge-duplicates,return=minimal',
        })
      );
    }
    if (mu.toPush.length) {
      pushTasks.push(
        restRequest('meal_uses?on_conflict=user_id,id', {
          method: 'POST',
          body: mu.toPush.map((r) => mealUseToRow(userId, r)),
          prefer: 'resolution=merge-duplicates,return=minimal',
        })
      );
    }
    if (pushTasks.length) await Promise.all(pushTasks);
  }

  setLastSyncTime();
  return {
    version: 1,
    settings: remote.hasSettings ? remote.settings : { ...localState.settings },
    overtimeRecords: ot.merged,
    compUses: cu.merged,
    mealUses: mu.merged,
    pushedCount: ot.toPush.length + cu.toPush.length + mu.toPush.length,
    remoteCount: remote.overtimeRecords.length + remote.compUses.length + remote.mealUses.length,
  };
}
