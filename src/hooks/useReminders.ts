import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nextOccurrence, uid, type Reminder } from '../utils/reminderParse';

const STORAGE_KEY = 'teachRemindersV1';
const SETTINGS_KEY = 'teachReminderSettingsV1';
const MIN = 60_000;
/** 页面关闭期间错过超过该时长的提醒不再弹窗，只记为“已错过” */
const LATE_LIMIT = 6 * 60 * MIN;
const TICK_MS = 5_000;

export type AlertKind = 'due' | 'pre' | 'late' | 'snooze';

export interface ActiveAlert {
  key: string;
  reminderId: string;
  kind: AlertKind;
  /** 本次提醒对应的到点时间 */
  dueAt: number;
  firedAt: number;
  title: string;
  note?: string;
  category: Reminder['category'];
  studentId?: string;
  studentName?: string;
  leadMin: number;
}

export interface ReminderSettings {
  sound: boolean;
  desktop: boolean;
  /** 提醒弹窗是否需要手动关闭 */
  sticky: boolean;
}

const DEFAULT_SETTINGS: ReminderSettings = { sound: true, desktop: true, sticky: true };

function loadReminders(): Reminder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((r) => r && typeof r.at === 'number') : [];
  } catch {
    return [];
  }
}

function loadSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/* ---------------- 提示音（WebAudio 合成，无需音频文件） ---------------- */
let audioCtx: AudioContext | null = null;
function playChime(kind: AlertKind) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    const ctx = audioCtx;
    if (ctx.state === 'suspended') void ctx.resume();
    const notes = kind === 'pre' ? [660, 880] : [784, 988, 1319];
    notes.forEach((freq, i) => {
      const t0 = ctx.currentTime + i * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.55);
    });
  } catch {
    /* 浏览器禁止自动播放时静默失败 */
  }
}

/** 用户首次交互时解锁音频，避免浏览器自动播放策略拦截提示音 */
function unlockAudioOnce() {
  const handler = () => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        audioCtx = audioCtx || new Ctx();
        if (audioCtx.state === 'suspended') void audioCtx.resume();
      }
    } catch {
      /* ignore */
    }
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
  };
  window.addEventListener('pointerdown', handler);
  window.addEventListener('keydown', handler);
}

export function notificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function useReminders(opts: { onOpenStudent?: (studentId: string) => void } = {}) {
  const [reminders, setReminders] = useState<Reminder[]>(() => loadReminders());
  const [settings, setSettings] = useState<ReminderSettings>(() => loadSettings());
  const [alerts, setAlerts] = useState<ActiveAlert[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    notificationSupported() ? Notification.permission : 'unsupported'
  );

  const remindersRef = useRef(reminders);
  remindersRef.current = reminders;
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onOpenStudentRef = useRef(opts.onOpenStudent);
  onOpenStudentRef.current = opts.onOpenStudent;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reminders));
    } catch {
      /* ignore quota */
    }
  }, [reminders]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* ignore */
    }
  }, [settings]);

  useEffect(() => {
    unlockAudioOnce();
  }, []);

  // 多标签页同步
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setReminders(loadReminders());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const pushAlert = useCallback((r: Reminder, kind: AlertKind, dueAt: number) => {
    const alert: ActiveAlert = {
      key: `${r.id}:${kind}:${dueAt}:${Date.now()}`,
      reminderId: r.id,
      kind,
      dueAt,
      firedAt: Date.now(),
      title: r.title,
      note: r.note,
      category: r.category,
      studentId: r.studentId,
      studentName: r.studentName,
      leadMin: r.leadMin,
    };
    setAlerts((cur) => [alert, ...cur.filter((a) => a.reminderId !== r.id)].slice(0, 6));
    const s = settingsRef.current;
    if (s.sound) playChime(kind);
    if (s.desktop && notificationSupported() && Notification.permission === 'granted') {
      try {
        const prefix =
          kind === 'pre' ? `⏰ ${r.leadMin} 分钟后` : kind === 'late' ? '⚠️ 已过时提醒' : kind === 'snooze' ? '🔁 稍后提醒' : '🔔 到点提醒';
        const n = new Notification(`${prefix} · ${r.title}`, {
          body: [r.studentName ? `学员：${r.studentName}` : '', r.note || '', '点击回到教学数据看板'].filter(Boolean).join('\n'),
          tag: r.id,
          requireInteraction: s.sticky,
        });
        n.onclick = () => {
          window.focus();
          if (r.studentId && onOpenStudentRef.current) onOpenStudentRef.current(r.studentId);
          n.close();
        };
      } catch {
        /* ignore */
      }
    }
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate?.([120, 60, 120]);
      } catch {
        /* ignore */
      }
    }
  }, []);

  /** 核心调度：检查所有提醒是否到点 */
  const tick = useCallback(() => {
    const t = Date.now();
    setNow(t);
    const list = remindersRef.current;
    let changed = false;
    const fired: { r: Reminder; kind: AlertKind; dueAt: number }[] = [];

    const next = list.map((r) => {
      if (!r.enabled || r.doneAt) return r;
      let item = r;

      // 稍后提醒
      if (item.snoozeUntil && t >= item.snoozeUntil) {
        fired.push({ r: item, kind: 'snooze', dueAt: item.snoozeUntil });
        item = { ...item, snoozeUntil: undefined, lastFiredAt: t };
        changed = true;
        return item;
      }

      // 提前提醒
      if (item.leadMin > 0 && item.preFiredFor !== item.at) {
        const leadAt = item.at - item.leadMin * MIN;
        if (t >= leadAt && t < item.at) {
          fired.push({ r: item, kind: 'pre', dueAt: item.at });
          item = { ...item, preFiredFor: item.at };
          changed = true;
        }
      }

      // 到点
      if (t >= item.at) {
        const late = t - item.at;
        if (late <= LATE_LIMIT) {
          fired.push({ r: item, kind: late > 2 * MIN ? 'late' : 'due', dueAt: item.at });
        } else {
          item = { ...item, missedCount: (item.missedCount || 0) + 1 };
        }
        const nxt = nextOccurrence(item, t);
        item = nxt
          ? { ...item, at: nxt, lastFiredAt: t, preFiredFor: undefined }
          : { ...item, lastFiredAt: t, doneAt: t };
        changed = true;
      }
      return item;
    });

    if (changed) {
      remindersRef.current = next;
      setReminders(next);
    }
    fired.forEach((f) => pushAlert(f.r, f.kind, f.dueAt));
  }, [pushAlert]);

  useEffect(() => {
    tick();
    const id = window.setInterval(tick, TICK_MS);
    const onVis = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', tick);
    };
  }, [tick]);

  // 标签页标题闪烁，提醒在后台时也能被注意到
  useEffect(() => {
    if (!alerts.length) return;
    const original = document.title;
    let on = false;
    const id = window.setInterval(() => {
      on = !on;
      document.title = on ? `🔔 ${alerts[0].title}` : original;
    }, 1000);
    return () => {
      window.clearInterval(id);
      document.title = original;
    };
  }, [alerts]);

  /* ---------------- CRUD ---------------- */
  const addReminder = useCallback((input: Omit<Reminder, 'id' | 'createdAt' | 'enabled'> & { enabled?: boolean }) => {
    const r: Reminder = { enabled: true, ...input, id: uid(), createdAt: Date.now() };
    setReminders((cur) => [...cur, r]);
    return r;
  }, []);

  const updateReminder = useCallback((id: string, patch: Partial<Reminder>) => {
    setReminders((cur) =>
      cur.map((r) => {
        if (r.id !== id) return r;
        const merged = { ...r, ...patch };
        // 修改时间后重置触发状态
        if (patch.at !== undefined && patch.at !== r.at) {
          merged.preFiredFor = undefined;
          merged.doneAt = undefined;
        }
        return merged;
      })
    );
  }, []);

  const removeReminder = useCallback((id: string) => {
    setReminders((cur) => cur.filter((r) => r.id !== id));
    setAlerts((cur) => cur.filter((a) => a.reminderId !== id));
  }, []);

  const clearDone = useCallback(() => {
    setReminders((cur) => cur.filter((r) => !r.doneAt));
  }, []);

  const dismissAlert = useCallback((key: string) => {
    setAlerts((cur) => cur.filter((a) => a.key !== key));
  }, []);

  const dismissAll = useCallback(() => setAlerts([]), []);

  const snoozeAlert = useCallback((key: string, minutes: number) => {
    const a = alertsRef.current.find((x) => x.key === key);
    if (a) {
      setReminders((list) =>
        list.map((r) =>
          r.id === a.reminderId ? { ...r, snoozeUntil: Date.now() + minutes * MIN, doneAt: undefined, enabled: true } : r
        )
      );
    }
    setAlerts((cur) => cur.filter((x) => x.key !== key));
  }, []);

  const completeAlert = useCallback((key: string) => {
    const a = alertsRef.current.find((x) => x.key === key);
    // 提前提醒阶段的“知道了”只关闭弹窗，到点时仍会再次提醒
    if (a && a.kind !== 'pre') {
      setReminders((list) =>
        list.map((r) => {
          if (r.id !== a.reminderId) return r;
          if (r.repeat === 'none') return { ...r, doneAt: r.doneAt || Date.now(), snoozeUntil: undefined };
          return { ...r, snoozeUntil: undefined };
        })
      );
    }
    setAlerts((cur) => cur.filter((x) => x.key !== key));
  }, []);

  const requestPermission = useCallback(async () => {
    if (!notificationSupported()) return 'unsupported' as const;
    try {
      const p = await Notification.requestPermission();
      setPermission(p);
      if (p === 'granted') setSettings((s) => ({ ...s, desktop: true }));
      return p;
    } catch {
      return Notification.permission;
    }
  }, []);

  const testAlert = useCallback(() => {
    const fake: Reminder = {
      id: '__test__',
      title: '这是一条测试提醒，到点时会这样通知你',
      note: '支持提示音、桌面通知、标签页闪烁与稍后提醒',
      at: Date.now(),
      repeat: 'none',
      leadMin: 0,
      enabled: true,
      category: 'other',
      createdAt: Date.now(),
    };
    pushAlert(fake, 'due', Date.now());
  }, [pushAlert]);

  /* ---------------- 派生数据 ---------------- */
  const upcoming = useMemo(
    () =>
      reminders
        .filter((r) => r.enabled && !r.doneAt)
        .map((r) => ({ r, when: r.snoozeUntil && r.snoozeUntil < r.at ? r.snoozeUntil : r.at }))
        .sort((a, b) => a.when - b.when),
    [reminders]
  );

  const nextUp = upcoming[0] || null;

  const todayCount = useMemo(() => {
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return upcoming.filter((u) => u.when <= end.getTime()).length;
  }, [upcoming, now]);

  return {
    reminders,
    upcoming,
    nextUp,
    todayCount,
    alerts,
    now,
    settings,
    setSettings,
    permission,
    requestPermission,
    addReminder,
    updateReminder,
    removeReminder,
    clearDone,
    dismissAlert,
    dismissAll,
    snoozeAlert,
    completeAlert,
    testAlert,
  };
}

export type ReminderStore = ReturnType<typeof useReminders>;
