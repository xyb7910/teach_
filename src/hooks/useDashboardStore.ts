import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILTIN_REASON_TAGS,
  CUSTOM_TAG_PALETTE,
  DEFAULT_HTOJ_TID,
  DEFAULT_HTOJ_URL,
  PRESET_EXAM_LEVELS,
  type CompletionSource,
  type ExamFollowLogTag,
  type ExamLevelDef,
  type ExamSheetSource,
  type FollowUpStatus,
  type LiveSyncConfig,
  type OjDeltaEvent,
  type OjTrainingSource,
  type ReasonTagDef,
  type StudentExamProfile,
  type StudentOjNote,
  type UnifiedBackupPayload,
} from '../types/dashboard';
import {
  buildAnchoredRoster,
  computeOjAnalytics,
  computeOjDeltas,
  dedupeCompletionRecords,
  DEFAULT_COURSE_RISK_WEIGHT,
  normalizeCourseRiskWeight,
} from '../utils/analytics';
import { computeExamAnalytics, DEFAULT_EMPTY_EXAM_PROFILE } from '../utils/examAnalytics';
import { buildSampleDataset } from '../utils/sampleData';
import type { NormalizedTrainingPayload } from '../../lib/htojProxy';

const STORAGE_KEY = 'teachingDashboardUnifiedV5';
const CRED_STORAGE_KEY = 'teachingDashboardHtojCredsV1';

export interface SyncStatusState {
  syncing: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  lastAttempts: { url: string; status: number; contentType: string; note: string }[];
  isPollingActive: boolean;
}

interface PersistedState {
  completionSources: CompletionSource[];
  reasons: Record<string, string>;
  followUps: Record<string, FollowUpStatus>;
  followMeta: Record<string, string>;
  reasonTags: Record<string, string[]>;
  customTags: ReasonTagDef[];
  courseRiskWeight: number;
  ojSources: OjTrainingSource[];
  activeOjSourceId: string;
  ojNotes: Record<string, StudentOjNote>;
  customExamLevels: ExamLevelDef[];
  examSheets: ExamSheetSource[];
  examProfiles: Record<string, StudentExamProfile>;
  liveSyncMeta: {
    trainingUrl: string;
    tid: string;
    customApiUrl: string;
    rememberCredentials: boolean;
    pollIntervalSec: 0 | 30 | 60 | 300;
  };
}

const DEFAULT_LIVE_META: PersistedState['liveSyncMeta'] = {
  trainingUrl: DEFAULT_HTOJ_URL,
  tid: DEFAULT_HTOJ_TID,
  customApiUrl: '',
  rememberCredentials: false,
  pollIntervalSec: 0,
};

function loadPersisted(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        completionSources: Array.isArray(parsed.completionSources) ? parsed.completionSources : [],
        reasons: parsed.reasons && typeof parsed.reasons === 'object' ? parsed.reasons : {},
        followUps: parsed.followUps && typeof parsed.followUps === 'object' ? parsed.followUps : {},
        followMeta: parsed.followMeta && typeof parsed.followMeta === 'object' ? parsed.followMeta : {},
        reasonTags: parsed.reasonTags && typeof parsed.reasonTags === 'object' ? parsed.reasonTags : {},
        customTags: Array.isArray(parsed.customTags) ? parsed.customTags : [],
        courseRiskWeight: normalizeCourseRiskWeight(parsed.courseRiskWeight),
        ojSources: Array.isArray(parsed.ojSources) ? parsed.ojSources : [],
        activeOjSourceId: typeof parsed.activeOjSourceId === 'string' ? parsed.activeOjSourceId : '',
        ojNotes: parsed.ojNotes && typeof parsed.ojNotes === 'object' ? parsed.ojNotes : {},
        customExamLevels: Array.isArray(parsed.customExamLevels) ? parsed.customExamLevels : [],
        examSheets: Array.isArray(parsed.examSheets) ? parsed.examSheets : [],
        examProfiles: parsed.examProfiles && typeof parsed.examProfiles === 'object' ? parsed.examProfiles : {},
        liveSyncMeta: {
          ...DEFAULT_LIVE_META,
          ...(parsed.liveSyncMeta || {}),
        },
      };
    }
  } catch {
    // fallback to clean state
  }
  return {
    completionSources: [],
    reasons: {},
    followUps: {},
    followMeta: {},
    reasonTags: {},
    customTags: [],
    courseRiskWeight: DEFAULT_COURSE_RISK_WEIGHT,
    ojSources: [],
    activeOjSourceId: '',
    ojNotes: {},
    customExamLevels: [],
    examSheets: [],
    examProfiles: {},
    liveSyncMeta: DEFAULT_LIVE_META,
  };
}

function loadSavedCredentials(remember: boolean): { cookie: string; token: string } {
  if (!remember) return { cookie: '', token: '' };
  try {
    const raw = localStorage.getItem(CRED_STORAGE_KEY);
    if (!raw) return { cookie: '', token: '' };
    const parsed = JSON.parse(raw) as { cookie?: string; token?: string };
    return { cookie: parsed.cookie || '', token: parsed.token || '' };
  } catch {
    return { cookie: '', token: '' };
  }
}

export function useDashboardStore() {
  const initial = useMemo(() => loadPersisted(), []);
  const initialCreds = useMemo(
    () => loadSavedCredentials(initial.liveSyncMeta.rememberCredentials),
    [initial.liveSyncMeta.rememberCredentials]
  );

  const [completionSources, setCompletionSources] = useState<CompletionSource[]>(initial.completionSources);
  const [reasons, setReasons] = useState<Record<string, string>>(initial.reasons);
  const [followUps, setFollowUps] = useState<Record<string, FollowUpStatus>>(initial.followUps);
  const [followMeta, setFollowMeta] = useState<Record<string, string>>(initial.followMeta);
  const [reasonTags, setReasonTags] = useState<Record<string, string[]>>(initial.reasonTags);
  const [customTags, setCustomTags] = useState<ReasonTagDef[]>(initial.customTags);
  const [courseRiskWeight, setCourseRiskWeight] = useState(initial.courseRiskWeight);

  const [ojSources, setOjSources] = useState<OjTrainingSource[]>(initial.ojSources);
  const [activeOjSourceId, setActiveOjSourceId] = useState<string>(initial.activeOjSourceId);
  const [ojNotes, setOjNotes] = useState<Record<string, StudentOjNote>>(initial.ojNotes);
  const [deltaEvents, setDeltaEvents] = useState<OjDeltaEvent[]>([]);

  const [customExamLevels, setCustomExamLevels] = useState<ExamLevelDef[]>(initial.customExamLevels);
  const [examSheets, setExamSheets] = useState<ExamSheetSource[]>(initial.examSheets);
  const [examProfiles, setExamProfiles] = useState<Record<string, StudentExamProfile>>(initial.examProfiles);

  const [liveSyncConfig, setLiveSyncConfig] = useState<LiveSyncConfig>({
    ...initial.liveSyncMeta,
    cookie: initialCreds.cookie,
    token: initialCreds.token,
  });

  const [syncStatus, setSyncStatus] = useState<SyncStatusState>({
    syncing: false,
    lastSyncedAt: null,
    lastError: null,
    lastAttempts: [],
    isPollingActive: false,
  });

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // Persist non-secret data to localStorage
  useEffect(() => {
    const payload: PersistedState = {
      completionSources,
      reasons,
      followUps,
      followMeta,
      reasonTags,
      customTags,
      courseRiskWeight,
      ojSources,
      activeOjSourceId,
      ojNotes,
      customExamLevels,
      examSheets,
      examProfiles,
      liveSyncMeta: {
        trainingUrl: liveSyncConfig.trainingUrl,
        tid: liveSyncConfig.tid,
        customApiUrl: liveSyncConfig.customApiUrl,
        rememberCredentials: liveSyncConfig.rememberCredentials,
        pollIntervalSec: liveSyncConfig.pollIntervalSec,
      },
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // storage quota exceeded silently ignored
    }
  }, [
    completionSources,
    reasons,
    followUps,
    followMeta,
    reasonTags,
    customTags,
    courseRiskWeight,
    ojSources,
    activeOjSourceId,
    ojNotes,
    customExamLevels,
    examSheets,
    examProfiles,
    liveSyncConfig.trainingUrl,
    liveSyncConfig.tid,
    liveSyncConfig.customApiUrl,
    liveSyncConfig.rememberCredentials,
    liveSyncConfig.pollIntervalSec,
  ]);

  // Persist or clear credentials strictly according to user opt-in
  useEffect(() => {
    try {
      if (liveSyncConfig.rememberCredentials) {
        localStorage.setItem(
          CRED_STORAGE_KEY,
          JSON.stringify({ cookie: liveSyncConfig.cookie, token: liveSyncConfig.token })
        );
      } else {
        localStorage.removeItem(CRED_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [liveSyncConfig.rememberCredentials, liveSyncConfig.cookie, liveSyncConfig.token]);

  const allReasonTags = useMemo(() => [...BUILTIN_REASON_TAGS, ...customTags], [customTags]);

  const allCompletionRecords = useMemo(
    () => dedupeCompletionRecords(completionSources.flatMap((s) => s.records)),
    [completionSources]
  );

  // Strictly anchored roster from completion table IDs
  const anchoredRoster = useMemo(
    () => buildAnchoredRoster(allCompletionRecords, followUps),
    [allCompletionRecords, followUps]
  );

  const activeOjSource = useMemo(() => {
    if (!ojSources.length) return null;
    return ojSources.find((s) => s.id === activeOjSourceId) || ojSources[0];
  }, [ojSources, activeOjSourceId]);

  const allExamLevels = useMemo(() => {
    const levels = new Map([...PRESET_EXAM_LEVELS, ...customExamLevels].map((level) => [level.name, level]));
    for (const sheet of examSheets) {
      if (!levels.has(sheet.levelName)) {
        levels.set(sheet.levelName, {
          name: sheet.levelName,
          category: '自定义',
          targetRate: sheet.targetRate,
          builtin: false,
        });
      }
    }
    return [...levels.values()];
  }, [customExamLevels, examSheets]);

  const ojAnalytics = useMemo(
    () => computeOjAnalytics(anchoredRoster, activeOjSource, ojNotes, undefined, undefined, courseRiskWeight),
    [anchoredRoster, activeOjSource, ojNotes, courseRiskWeight]
  );

  const examAnalytics = useMemo(
    () => computeExamAnalytics(anchoredRoster, examSheets, examProfiles, ojNotes, allExamLevels),
    [anchoredRoster, examSheets, examProfiles, ojNotes, allExamLevels]
  );

  // Ref for latest matched students so live polling can diff deltas cleanly
  const latestOjStudentsRef = useRef(ojAnalytics.students);
  latestOjStudentsRef.current = ojAnalytics.students;
  const anchoredRosterRef = useRef(anchoredRoster);
  anchoredRosterRef.current = anchoredRoster;
  const ojNotesRef = useRef(ojNotes);
  ojNotesRef.current = ojNotes;

  const setCourseFollowUp = useCallback((key: string, status: FollowUpStatus) => {
    setFollowUps((prev) => ({ ...prev, [key]: status }));
    setFollowMeta((prev) => ({ ...prev, [key]: new Date().toISOString() }));
  }, []);

  const setCourseRemark = useCallback((key: string, remark: string) => {
    setReasons((prev) => {
      const next = { ...prev };
      if (remark.trim()) next[key] = remark;
      else delete next[key];
      return next;
    });
    setFollowMeta((prev) => ({ ...prev, [key]: new Date().toISOString() }));
  }, []);

  const toggleCourseReasonTag = useCallback((key: string, tagName: string) => {
    setReasonTags((prev) => {
      const cur = prev[key] || [];
      const exists = cur.includes(tagName);
      const updated = exists ? cur.filter((t) => t !== tagName) : [...cur, tagName];
      const next = { ...prev };
      if (updated.length) next[key] = updated;
      else delete next[key];
      return next;
    });
    setFollowMeta((prev) => ({ ...prev, [key]: new Date().toISOString() }));
  }, []);

  const addCustomReasonTag = useCallback(
    (name: string) => {
      const trimmed = name.trim().slice(0, 14);
      if (!trimmed) {
        showToast('请输入原因标签名称');
        return false;
      }
      if (allReasonTags.some((t) => t.name === trimmed)) {
        showToast('该原因标签已存在');
        return false;
      }
      const palette = CUSTOM_TAG_PALETTE[customTags.length % CUSTOM_TAG_PALETTE.length];
      setCustomTags((prev) => [...prev, { name: trimmed, color: palette.color, soft: palette.soft, builtin: false }]);
      showToast(`已添加原因标签「${trimmed}」`);
      return true;
    },
    [allReasonTags, customTags.length, showToast]
  );

  const renameCustomReasonTag = useCallback((previous: string, name: string) => {
    const trimmed = name.trim().slice(0, 14);
    if (trimmed === previous) return true;
    if (!trimmed || allReasonTags.some((tag) => tag.name === trimmed)) {
      showToast(trimmed ? '该原因标签已存在' : '请输入原因标签名称');
      return false;
    }
    setCustomTags((prev) => prev.map((tag) => tag.name === previous ? { ...tag, name: trimmed } : tag));
    setReasonTags((prev) => Object.fromEntries(
      Object.entries(prev).map(([key, tags]) => [
        key,
        [...new Set(tags.map((tag) => tag === previous ? trimmed : tag))],
      ])
    ));
    return true;
  }, [allReasonTags, showToast]);

  const removeCustomReasonTag = useCallback((name: string) => {
    setCustomTags((prev) => prev.filter((t) => t.name !== name));
    setReasonTags((prev) => {
      const next: Record<string, string[]> = {};
      Object.entries(prev).forEach(([k, arr]) => {
        const filtered = arr.filter((x) => x !== name);
        if (filtered.length) next[k] = filtered;
      });
      return next;
    });
  }, []);

  const updateStudentOjNote = useCallback(
    (studentId: string, patch: Partial<{ remark: string; focused: boolean }>) => {
      setOjNotes((prev) => {
        const cur = prev[studentId] || { remark: '', focused: false, updatedAt: '' };
        return {
          ...prev,
          [studentId]: {
            remark: patch.remark !== undefined ? patch.remark : cur.remark,
            focused: patch.focused !== undefined ? patch.focused : cur.focused,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    []
  );

  const addCompletionSources = useCallback(
    (
      newSources: CompletionSource[],
      mode: 'append' | 'replace',
      backupMeta?: {
        reasons?: Record<string, string>;
        followUps?: Record<string, FollowUpStatus>;
        followMeta?: Record<string, string>;
        reasonTags?: Record<string, string[]>;
        customTags?: ReasonTagDef[];
        courseRiskWeight?: number;
        ojSources?: OjTrainingSource[];
        activeOjSourceId?: string;
        ojNotes?: Record<string, StudentOjNote>;
        customExamLevels?: ExamLevelDef[];
        examSheets?: ExamSheetSource[];
        examProfiles?: Record<string, StudentExamProfile>;
      }
    ) => {
      if (newSources.length) {
        const isIncomingSample = newSources.every((s) => s.id.startsWith('sample_'));
        setCompletionSources((prev) => {
          const isPrevOnlySample = prev.length > 0 && prev.every((s) => s.id.startsWith('sample_'));
          if (mode === 'replace' || (isPrevOnlySample && !isIncomingSample)) {
            return newSources;
          }
          return [...prev, ...newSources];
        });
        if (!isIncomingSample && !backupMeta?.ojSources?.length) {
          setOjSources((prev) => (prev.length > 0 && prev.every((s) => s.origin === 'sample') ? [] : prev));
        }
        if (!isIncomingSample && !backupMeta?.examSheets?.length) {
          setExamSheets((prev) => (prev.length > 0 && prev.every((s) => s.origin === 'sample') ? [] : prev));
        }
      }
      if (backupMeta) {
        if (backupMeta.courseRiskWeight !== undefined) {
          setCourseRiskWeight(normalizeCourseRiskWeight(backupMeta.courseRiskWeight));
        }
        if (backupMeta.reasons) setReasons((prev) => ({ ...prev, ...backupMeta.reasons }));
        if (backupMeta.followUps) setFollowUps((prev) => ({ ...prev, ...backupMeta.followUps }));
        if (backupMeta.followMeta) setFollowMeta((prev) => ({ ...prev, ...backupMeta.followMeta }));
        if (backupMeta.reasonTags) setReasonTags((prev) => ({ ...prev, ...backupMeta.reasonTags }));
        if (backupMeta.customTags?.length) {
          setCustomTags((prev) => {
            const seen = new Set(prev.map((x) => x.name));
            return [...prev, ...backupMeta.customTags!.filter((x) => !seen.has(x.name))];
          });
        }
        if (backupMeta.ojSources?.length) {
          setOjSources(backupMeta.ojSources);
          if (backupMeta.activeOjSourceId) setActiveOjSourceId(backupMeta.activeOjSourceId);
        }
        if (backupMeta.ojNotes) setOjNotes((prev) => ({ ...prev, ...backupMeta.ojNotes }));
        if (backupMeta.customExamLevels?.length) {
          setCustomExamLevels((prev) => {
            const seen = new Set(prev.map((x) => x.name));
            return [...prev, ...backupMeta.customExamLevels!.filter((x) => !seen.has(x.name))];
          });
        }
        if (backupMeta.examSheets?.length) {
          setExamSheets(backupMeta.examSheets);
        }
        if (backupMeta.examProfiles) {
          setExamProfiles((prev) => ({ ...prev, ...backupMeta.examProfiles }));
        }
      }
    },
    []
  );

  const removeCompletionSource = useCallback((id: string) => {
    setCompletionSources((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const upsertOjSource = useCallback((src: OjTrainingSource, computeDiff = false) => {
    if (computeDiff) {
      const nextAnalytics = computeOjAnalytics(anchoredRosterRef.current, src, ojNotesRef.current);
      const deltas = computeOjDeltas(latestOjStudentsRef.current, nextAnalytics.students, src.problems);
      if (deltas.length) {
        setDeltaEvents((prev) => [...deltas, ...prev].slice(0, 40));
      }
    }
    setOjSources((prev) => {
      const cleaned =
        src.origin !== 'sample' && prev.length > 0 && prev.every((s) => s.origin === 'sample')
          ? []
          : prev;
      const idx = cleaned.findIndex((s) => s.id === src.id);
      if (idx >= 0) {
        const copy = cleaned.slice();
        copy[idx] = src;
        return copy;
      }
      return [src, ...cleaned];
    });
    setActiveOjSourceId(src.id);
  }, []);

  const removeOjSource = useCallback((id: string) => {
    setOjSources((prev) => {
      const next = prev.filter((s) => s.id !== id);
      setActiveOjSourceId((cur) => (cur === id ? next[0]?.id || '' : cur));
      return next;
    });
  }, []);

  const applyHtojOjPayload = useCallback((payload: NormalizedTrainingPayload) => {
    const { tid, title, sourceUrl, fetchedAt, problems, records } = payload;
    upsertOjSource({
      id: `htoj_${tid}`,
      name: title || `核桃OJ 题单 #${tid}`,
      tid,
      sourceUrl,
      origin: 'live',
      updatedAt: fetchedAt,
      problems,
      records,
    }, true);
    setSyncStatus((prev) => ({
      ...prev,
      syncing: false,
      lastSyncedAt: fetchedAt,
      lastError: null,
      lastAttempts: [],
    }));
    showToast(`核桃OJ 实时同步成功（${problems.length} 题 · ${records.length} 条记录）`);
  }, [showToast, upsertOjSource]);

  const syncHtojNow = useCallback(
    async (overrideConfig?: Partial<LiveSyncConfig>): Promise<{ ok: boolean; message: string }> => {
      const cfg = { ...liveSyncConfig, ...overrideConfig };
      setSyncStatus((prev) => ({ ...prev, syncing: true, lastError: null }));
      try {
        const resp = await fetch('/api/htoj/training-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trainingUrlOrTid: cfg.trainingUrl || cfg.tid || DEFAULT_HTOJ_TID,
            cookie: cfg.cookie,
            token: cfg.token,
            customApiUrl: cfg.customApiUrl,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          const msg = data.message || `同步失败（HTTP ${resp.status}）`;
          setSyncStatus((prev) => ({
            ...prev,
            syncing: false,
            lastError: msg,
            lastAttempts: Array.isArray(data.attempts) ? data.attempts : [],
            isPollingActive: resp.status === 401 ? false : prev.isPollingActive,
          }));
          if (resp.status === 401) {
            setLiveSyncConfig((prev) => ({ ...prev, pollIntervalSec: 0 }));
          }
          return { ok: false, message: msg };
        }

        applyHtojOjPayload(data.payload as NormalizedTrainingPayload);
        return { ok: true, message: '同步成功' };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '网络请求异常';
        setSyncStatus((prev) => ({ ...prev, syncing: false, lastError: msg }));
        return { ok: false, message: msg };
      }
    },
    [liveSyncConfig, applyHtojOjPayload]
  );

  // Automatic polling timer when teacher enables interval
  useEffect(() => {
    const sec = liveSyncConfig.pollIntervalSec;
    if (!sec) {
      setSyncStatus((prev) => ({ ...prev, isPollingActive: false }));
      return;
    }
    setSyncStatus((prev) => ({ ...prev, isPollingActive: true }));
    const id = window.setInterval(() => {
      syncHtojNow();
    }, sec * 1000);
    return () => window.clearInterval(id);
  }, [liveSyncConfig.pollIntervalSec, syncHtojNow]);

  // --- Competition & Grading Exam actions ---
  const addCustomExamLevel = useCallback(
    (name: string, targetRate = 0.8) => {
      const trimmed = name.trim().slice(0, 18);
      if (!trimmed) return false;
      if (allExamLevels.some((l) => l.name === trimmed)) {
        showToast(`等级「${trimmed}」已存在`);
        return false;
      }
      setCustomExamLevels((prev) => [
        ...prev,
        {
          name: trimmed,
          category: '自定义',
          targetRate: Math.max(0.3, Math.min(1, targetRate)),
          builtin: false,
        },
      ]);
      showToast(`已新增考级/比赛等级「${trimmed}」`);
      return true;
    },
    [allExamLevels, showToast]
  );

  const removeCustomExamLevel = useCallback((name: string) => {
    setCustomExamLevels((prev) => prev.filter((l) => l.name !== name));
  }, []);

  const upsertExamSheet = useCallback((sheet: ExamSheetSource) => {
    setExamSheets((prev) => {
      const cleaned =
        sheet.origin !== 'sample' && prev.length > 0 && prev.every((s) => s.origin === 'sample')
          ? []
          : prev;
      const idx = cleaned.findIndex((s) => s.id === sheet.id);
      if (idx >= 0) {
        const copy = cleaned.slice();
        copy[idx] = sheet;
        return copy;
      }
      return [sheet, ...cleaned];
    });
  }, []);

  const removeExamSheet = useCallback((id: string) => {
    setExamSheets((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const applyHtojExamPayload = useCallback((payload: NormalizedTrainingPayload, levelName: string, targetRate: number) => {
    const { tid, title, sourceUrl, fetchedAt, problems, records } = payload;
    upsertExamSheet({
      id: `exam_htoj_${levelName}_${tid}`,
      levelName,
      name: title || `${levelName} 核桃OJ题单 #${tid}`,
      mode: 'detailed',
      origin: 'live',
      tid,
      sourceUrl,
      targetRate,
      updatedAt: fetchedAt,
      problems,
      detailedRecords: records,
      summaryRecords: [],
    });
    showToast(`已同步「${levelName}」题单（${problems.length} 题 · ${records.length} 条记录）`);
  }, [upsertExamSheet, showToast]);

  const syncHtojExamSheet = useCallback(
    async (
      levelName: string,
      trainingUrlOrTid: string,
      targetRate = 0.8,
      overrideCreds?: { cookie?: string; token?: string; customApiUrl?: string }
    ): Promise<{ ok: boolean; message: string }> => {
      try {
        const resp = await fetch('/api/htoj/training-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trainingUrlOrTid,
            cookie: overrideCreds?.cookie ?? liveSyncConfig.cookie,
            token: overrideCreds?.token ?? liveSyncConfig.token,
            customApiUrl: overrideCreds?.customApiUrl ?? liveSyncConfig.customApiUrl,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          return { ok: false, message: data.message || `同步失败（HTTP ${resp.status}）` };
        }
        applyHtojExamPayload(data.payload as NormalizedTrainingPayload, levelName, targetRate);
        return { ok: true, message: '同步成功' };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : '网络请求异常' };
      }
    },
    [liveSyncConfig.cookie, liveSyncConfig.token, liveSyncConfig.customApiUrl, applyHtojExamPayload]
  );

  const updateStudentExamProfile = useCallback(
    (
      studentId: string,
      patch: Partial<Omit<StudentExamProfile, 'sprintTasks' | 'followLogs' | 'updatedAt'>>
    ) => {
      setExamProfiles((prev) => {
        const cur = prev[studentId] || DEFAULT_EMPTY_EXAM_PROFILE;
        return {
          ...prev,
          [studentId]: {
            ...cur,
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    []
  );

  const addStudentSprintTask = useCallback(
    (studentId: string, text: string, problemRef?: string, levelRef?: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setExamProfiles((prev) => {
        const cur = prev[studentId] || DEFAULT_EMPTY_EXAM_PROFILE;
        const nextTask = {
          id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          text: trimmed,
          done: false,
          problemRef,
          levelRef,
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          [studentId]: {
            ...cur,
            sprintTasks: [nextTask, ...(cur.sprintTasks || [])],
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    []
  );

  const toggleStudentSprintTask = useCallback((studentId: string, taskId: string) => {
    setExamProfiles((prev) => {
      const cur = prev[studentId] || DEFAULT_EMPTY_EXAM_PROFILE;
      return {
        ...prev,
        [studentId]: {
          ...cur,
          sprintTasks: (cur.sprintTasks || []).map((t) =>
            t.id === taskId ? { ...t, done: !t.done } : t
          ),
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, []);

  const removeStudentSprintTask = useCallback((studentId: string, taskId: string) => {
    setExamProfiles((prev) => {
      const cur = prev[studentId] || DEFAULT_EMPTY_EXAM_PROFILE;
      return {
        ...prev,
        [studentId]: {
          ...cur,
          sprintTasks: (cur.sprintTasks || []).filter((t) => t.id !== taskId),
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, []);

  const addStudentExamLog = useCallback(
    (studentId: string, tag: ExamFollowLogTag, content: string, nextFollowUpDate?: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      setExamProfiles((prev) => {
        const cur = prev[studentId] || DEFAULT_EMPTY_EXAM_PROFILE;
        const nextLog = {
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          createdAt: new Date().toISOString(),
          tag,
          content: trimmed,
        };
        return {
          ...prev,
          [studentId]: {
            ...cur,
            nextFollowUpDate: nextFollowUpDate !== undefined ? nextFollowUpDate : cur.nextFollowUpDate,
            followLogs: [nextLog, ...(cur.followLogs || [])],
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    []
  );

  const removeStudentExamLog = useCallback((studentId: string, logId: string) => {
    setExamProfiles((prev) => {
      const cur = prev[studentId] || DEFAULT_EMPTY_EXAM_PROFILE;
      return {
        ...prev,
        [studentId]: {
          ...cur,
          followLogs: (cur.followLogs || []).filter((l) => l.id !== logId),
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, []);

  const loadSampleData = useCallback(() => {
    const sample = buildSampleDataset();
    setCompletionSources(sample.completionSources);
    setOjSources(sample.ojSources);
    setActiveOjSourceId(sample.ojSources[0].id);
    setFollowUps(sample.followUps);
    setReasons(sample.reasons);
    setReasonTags(sample.reasonTags);
    setFollowMeta(sample.followMeta);
    setOjNotes(sample.ojNotes);
    setExamSheets(sample.examSheets);
    setExamProfiles(sample.examProfiles);
    setDeltaEvents([]);
    showToast('已载入示例教研数据（3 个班级 · 36 名完课表学员 · 14 道 OJ 题 · 3 套考级题单）');
  }, [showToast]);

  const clearAllData = useCallback(() => {
    setCompletionSources([]);
    setReasons({});
    setFollowUps({});
    setFollowMeta({});
    setReasonTags({});
    setCustomTags([]);
    setCourseRiskWeight(DEFAULT_COURSE_RISK_WEIGHT);
    setOjSources([]);
    setActiveOjSourceId('');
    setOjNotes({});
    setCustomExamLevels([]);
    setExamSheets([]);
    setExamProfiles({});
    setDeltaEvents([]);
    setLiveSyncConfig((prev) => ({ ...prev, pollIntervalSec: 0 }));
    localStorage.removeItem(STORAGE_KEY);
    showToast('已清空全部本地教学数据与备注');
  }, [showToast]);

  const buildBackupPayload = useCallback((): UnifiedBackupPayload => {
    return {
      version: 6,
      exportedAt: new Date().toISOString(),
      completionSources,
      reasons,
      followUps,
      followMeta,
      reasonTags,
      customTags,
      courseRiskWeight,
      ojSources,
      activeOjSourceId,
      ojNotes,
      customExamLevels,
      examSheets,
      examProfiles,
      liveSyncConfig: {
        trainingUrl: liveSyncConfig.trainingUrl,
        tid: liveSyncConfig.tid,
        customApiUrl: liveSyncConfig.customApiUrl,
        pollIntervalSec: liveSyncConfig.pollIntervalSec,
      },
    };
  }, [
    completionSources,
    reasons,
    followUps,
    followMeta,
    reasonTags,
    customTags,
    courseRiskWeight,
    ojSources,
    activeOjSourceId,
    ojNotes,
    customExamLevels,
    examSheets,
    examProfiles,
    liveSyncConfig.trainingUrl,
    liveSyncConfig.tid,
    liveSyncConfig.customApiUrl,
    liveSyncConfig.pollIntervalSec,
  ]);

  return {
    completionSources,
    allCompletionRecords,
    anchoredRoster,
    reasons,
    followUps,
    followMeta,
    reasonTags,
    customTags,
    allReasonTags,
    courseRiskWeight,
    setCourseRiskWeight,
    ojSources,
    activeOjSource,
    activeOjSourceId,
    setActiveOjSourceId,
    ojNotes,
    ojAnalytics,
    customExamLevels,
    allExamLevels,
    examSheets,
    examProfiles,
    examAnalytics,
    deltaEvents,
    liveSyncConfig,
    setLiveSyncConfig,
    syncStatus,
    toastMsg,
    showToast,
    setCourseFollowUp,
    setCourseRemark,
    toggleCourseReasonTag,
    addCustomReasonTag,
    renameCustomReasonTag,
    removeCustomReasonTag,
    updateStudentOjNote,
    addCompletionSources,
    removeCompletionSource,
    upsertOjSource,
    removeOjSource,
    syncHtojNow,
    applyHtojOjPayload,
    addCustomExamLevel,
    removeCustomExamLevel,
    upsertExamSheet,
    removeExamSheet,
    syncHtojExamSheet,
    applyHtojExamPayload,
    updateStudentExamProfile,
    addStudentSprintTask,
    toggleStudentSprintTask,
    removeStudentSprintTask,
    addStudentExamLog,
    removeStudentExamLog,
    loadSampleData,
    clearAllData,
    buildBackupPayload,
  };
}

export type DashboardStore = ReturnType<typeof useDashboardStore>;
