import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILTIN_REASON_TAGS,
  CUSTOM_TAG_PALETTE,
  DEFAULT_FEEDBACK_DIMENSIONS,
  DEFAULT_HTOJ_TID,
  DEFAULT_HTOJ_URL,
  DEFAULT_PROVINCE_POLICIES,
  DEFAULT_RISK_WEIGHTS,
  PRESET_EXAM_LEVELS,
  type AiFeedbackConfig,
  type CompletionSource,
  type CustomAssessmentRecord,
  type ExamFollowLogTag,
  type ExamLevelDef,
  type ExamSheetSource,
  type FeedbackDimensionDef,
  type FeedbackPeriodId,
  type FollowUpStatus,
  type LiveSyncConfig,
  type OjDeltaEvent,
  type OjTrainingSource,
  type PinnedStudentReason,
  type ReasonTagDef,
  type RiskWeightConfig,
  type StudentExamProfile,
  type StudentOjNote,
  type StudentPeriodFeedback,
  type StudentPersonalProfile,
  type UnifiedBackupPayload,
} from '../types/dashboard';
import {
  buildAnchoredRoster,
  computeOjAnalytics,
  computeOjDeltas,
  dedupeCompletionRecords,
} from '../utils/analytics';
import { computeExamAnalytics, DEFAULT_EMPTY_EXAM_PROFILE } from '../utils/examAnalytics';
import { buildSampleDataset } from '../utils/sampleData';

const STORAGE_KEY = 'teachingDashboardUnifiedV5';
const CRED_STORAGE_KEY = 'teachingDashboardHtojCredsV1';
const AI_KEY_STORAGE_KEY = 'teachingDashboardAiKeyV1';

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
  pinnedStudentReasons: Record<string, PinnedStudentReason>;
  customTags: ReasonTagDef[];
  hiddenBuiltinTags: string[];
  riskWeights: RiskWeightConfig;
  ojSources: OjTrainingSource[];
  activeOjSourceId: string;
  ojNotes: Record<string, StudentOjNote>;
  customExamLevels: ExamLevelDef[];
  examSheets: ExamSheetSource[];
  examProfiles: Record<string, StudentExamProfile>;
  studentProfiles: Record<string, StudentPersonalProfile>;
  studentFeedbacks: Record<string, StudentPeriodFeedback>;
  customAssessments: CustomAssessmentRecord[];
  feedbackDimensions: FeedbackDimensionDef[];
  provincePolicies: Record<string, string>;
  extensionsEnabled: boolean;
  aiConfigMeta: Omit<AiFeedbackConfig, 'apiKey'>;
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
        pinnedStudentReasons:
          parsed.pinnedStudentReasons && typeof parsed.pinnedStudentReasons === 'object'
            ? parsed.pinnedStudentReasons
            : {},
        customTags: Array.isArray(parsed.customTags) ? parsed.customTags : [],
        hiddenBuiltinTags: Array.isArray(parsed.hiddenBuiltinTags) ? parsed.hiddenBuiltinTags : [],
        riskWeights:
          parsed.riskWeights && typeof parsed.riskWeights === 'object'
            ? { ...DEFAULT_RISK_WEIGHTS, ...parsed.riskWeights }
            : { ...DEFAULT_RISK_WEIGHTS },
        ojSources: Array.isArray(parsed.ojSources) ? parsed.ojSources : [],
        activeOjSourceId: typeof parsed.activeOjSourceId === 'string' ? parsed.activeOjSourceId : '',
        ojNotes: parsed.ojNotes && typeof parsed.ojNotes === 'object' ? parsed.ojNotes : {},
        customExamLevels: Array.isArray(parsed.customExamLevels) ? parsed.customExamLevels : [],
        examSheets: Array.isArray(parsed.examSheets) ? parsed.examSheets : [],
        examProfiles: parsed.examProfiles && typeof parsed.examProfiles === 'object' ? parsed.examProfiles : {},
        studentProfiles:
          parsed.studentProfiles && typeof parsed.studentProfiles === 'object' ? parsed.studentProfiles : {},
        studentFeedbacks:
          parsed.studentFeedbacks && typeof parsed.studentFeedbacks === 'object' ? parsed.studentFeedbacks : {},
        customAssessments: Array.isArray(parsed.customAssessments) ? parsed.customAssessments : [],
        feedbackDimensions:
          Array.isArray(parsed.feedbackDimensions) && parsed.feedbackDimensions.length
            ? parsed.feedbackDimensions
            : DEFAULT_FEEDBACK_DIMENSIONS,
        provincePolicies:
          parsed.provincePolicies && typeof parsed.provincePolicies === 'object'
            ? { ...DEFAULT_PROVINCE_POLICIES, ...parsed.provincePolicies }
            : { ...DEFAULT_PROVINCE_POLICIES },
        extensionsEnabled: Boolean(parsed.extensionsEnabled),
        aiConfigMeta: {
          baseUrl: parsed.aiConfigMeta?.baseUrl || 'https://api.openai.com/v1',
          model: parsed.aiConfigMeta?.model || 'gpt-4o-mini',
          teacherName: parsed.aiConfigMeta?.teacherName || '',
          customPrompt: parsed.aiConfigMeta?.customPrompt || '',
          rememberKey: Boolean(parsed.aiConfigMeta?.rememberKey),
        },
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
    pinnedStudentReasons: {},
    customTags: [],
    hiddenBuiltinTags: [],
    riskWeights: { ...DEFAULT_RISK_WEIGHTS },
    ojSources: [],
    activeOjSourceId: '',
    ojNotes: {},
    customExamLevels: [],
    examSheets: [],
    examProfiles: {},
    studentProfiles: {},
    studentFeedbacks: {},
    customAssessments: [],
    feedbackDimensions: DEFAULT_FEEDBACK_DIMENSIONS,
    provincePolicies: { ...DEFAULT_PROVINCE_POLICIES },
    extensionsEnabled: false,
    aiConfigMeta: {
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      teacherName: '',
      customPrompt: '',
      rememberKey: true,
    },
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
  const [pinnedStudentReasons, setPinnedStudentReasons] = useState<Record<string, PinnedStudentReason>>(
    initial.pinnedStudentReasons
  );
  const [customTags, setCustomTags] = useState<ReasonTagDef[]>(initial.customTags);
  const [hiddenBuiltinTags, setHiddenBuiltinTags] = useState<string[]>(initial.hiddenBuiltinTags);
  const [riskWeights, setRiskWeightsState] = useState<RiskWeightConfig>(initial.riskWeights);

  const [ojSources, setOjSources] = useState<OjTrainingSource[]>(initial.ojSources);
  const [activeOjSourceId, setActiveOjSourceId] = useState<string>(initial.activeOjSourceId);
  const [ojNotes, setOjNotes] = useState<Record<string, StudentOjNote>>(initial.ojNotes);
  const [deltaEvents, setDeltaEvents] = useState<OjDeltaEvent[]>([]);

  const [customExamLevels, setCustomExamLevels] = useState<ExamLevelDef[]>(initial.customExamLevels);
  const [examSheets, setExamSheets] = useState<ExamSheetSource[]>(initial.examSheets);
  const [examProfiles, setExamProfiles] = useState<Record<string, StudentExamProfile>>(initial.examProfiles);
  const [studentProfiles, setStudentProfiles] = useState<Record<string, StudentPersonalProfile>>(
    initial.studentProfiles
  );
  const [studentFeedbacks, setStudentFeedbacks] = useState<Record<string, StudentPeriodFeedback>>(
    initial.studentFeedbacks
  );
  const [customAssessments, setCustomAssessments] = useState<CustomAssessmentRecord[]>(
    initial.customAssessments
  );
  const [feedbackDimensions, setFeedbackDimensions] = useState<FeedbackDimensionDef[]>(
    initial.feedbackDimensions
  );
  const [provincePolicies, setProvincePolicies] = useState<Record<string, string>>(
    initial.provincePolicies
  );
  const [extensionsEnabled, setExtensionsEnabledState] = useState<boolean>(initial.extensionsEnabled);
  const [aiConfig, setAiConfigState] = useState<AiFeedbackConfig>(() => {
    let savedKey = '';
    try {
      if (initial.aiConfigMeta.rememberKey) {
        savedKey = localStorage.getItem(AI_KEY_STORAGE_KEY) || '';
      }
    } catch {
      // ignore
    }
    return {
      ...initial.aiConfigMeta,
      apiKey: savedKey,
    };
  });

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
      pinnedStudentReasons,
      customTags,
      hiddenBuiltinTags,
      riskWeights,
      ojSources,
      activeOjSourceId,
      ojNotes,
      customExamLevels,
      examSheets,
      examProfiles,
      studentProfiles,
      studentFeedbacks,
      customAssessments,
      feedbackDimensions,
      provincePolicies,
      extensionsEnabled,
      aiConfigMeta: {
        baseUrl: aiConfig.baseUrl,
        model: aiConfig.model,
        teacherName: aiConfig.teacherName,
        customPrompt: aiConfig.customPrompt,
        rememberKey: aiConfig.rememberKey,
      },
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
    hiddenBuiltinTags,
    riskWeights,
    ojSources,
    activeOjSourceId,
    ojNotes,
    customExamLevels,
    examSheets,
    examProfiles,
    studentProfiles,
    studentFeedbacks,
    customAssessments,
    feedbackDimensions,
    provincePolicies,
    extensionsEnabled,
    aiConfig.baseUrl,
    aiConfig.model,
    aiConfig.teacherName,
    aiConfig.customPrompt,
    aiConfig.rememberKey,
    liveSyncConfig.trainingUrl,
    liveSyncConfig.tid,
    liveSyncConfig.customApiUrl,
    liveSyncConfig.rememberCredentials,
    liveSyncConfig.pollIntervalSec,
  ]);

  useEffect(() => {
    try {
      if (aiConfig.rememberKey && aiConfig.apiKey.trim()) {
        localStorage.setItem(AI_KEY_STORAGE_KEY, aiConfig.apiKey.trim());
      } else if (!aiConfig.rememberKey) {
        localStorage.removeItem(AI_KEY_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [aiConfig.rememberKey, aiConfig.apiKey]);

  const upsertStudentProfile = useCallback(
    (studentId: string, patch: Partial<Omit<StudentPersonalProfile, 'studentId' | 'updatedAt'>>) => {
      setStudentProfiles((prev) => ({
        ...prev,
        [studentId]: {
          ...(prev[studentId] || { studentId }),
          ...patch,
          studentId,
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    []
  );

  const importStudentProfilesBatch = useCallback(
    (items: StudentPersonalProfile[]) => {
      setStudentProfiles((prev) => {
        const next = { ...prev };
        items.forEach((item) => {
          next[item.studentId] = {
            ...(next[item.studentId] || { studentId: item.studentId }),
            ...item,
            updatedAt: new Date().toISOString(),
          };
        });
        return next;
      });
      showToast(`已导入/更新 ${items.length} 名学员的个人背景档案`);
    },
    [showToast]
  );

  const saveStudentFeedback = useCallback(
    (studentId: string, period: FeedbackPeriodId, content: string, generatedBy: 'ai' | 'local' | 'manual') => {
      const key = `${studentId}::${period}`;
      setStudentFeedbacks((prev) => ({
        ...prev,
        [key]: {
          studentId,
          period,
          content,
          generatedBy,
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    []
  );

  const setAiConfig = useCallback((patch: Partial<AiFeedbackConfig>) => {
    setAiConfigState((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleExtensionsEnabled = useCallback(() => {
    setExtensionsEnabledState((prev) => {
      const next = !prev;
      showToast(next ? '已开启扩展功能（学生档案与 AI 学习反馈）' : '已收起扩展功能，恢复日常视图');
      return next;
    });
  }, [showToast]);

  const importCustomAssessmentsBatch = useCallback(
    (items: CustomAssessmentRecord[], mode: 'append' | 'replace' = 'append') => {
      setCustomAssessments((prev) => (mode === 'replace' ? items : [...prev, ...items]));
      showToast(`已导入 ${items.length} 条自定义考核记录`);
    },
    [showToast]
  );

  const addCustomAssessment = useCallback(
    (item: Omit<CustomAssessmentRecord, 'id' | 'importedAt'>) => {
      const rec: CustomAssessmentRecord = {
        ...item,
        id: `ca_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        importedAt: new Date().toISOString(),
      };
      setCustomAssessments((prev) => [rec, ...prev]);
      showToast(`已添加考核记录「${rec.assessmentName}」`);
    },
    [showToast]
  );

  const removeCustomAssessment = useCallback((id: string) => {
    setCustomAssessments((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const addFeedbackDimension = useCallback(
    (name: string, guide: string) => {
      const trimmed = name.trim().slice(0, 18);
      if (!trimmed) return;
      if (feedbackDimensions.some((d) => d.name === trimmed)) {
        showToast('该反馈维度已存在');
        return;
      }
      setFeedbackDimensions((prev) => [
        ...prev,
        {
          id: `dim_${Date.now().toString(36)}`,
          name: trimmed,
          guide: guide.trim() || `针对「${trimmed}」维度给出具体诊断与可执行建议`,
          enabled: true,
          builtin: false,
        },
      ]);
      showToast(`已新增反馈维度「${trimmed}」`);
    },
    [feedbackDimensions, showToast]
  );

  const toggleFeedbackDimension = useCallback((id: string) => {
    setFeedbackDimensions((prev) =>
      prev.map((d) => (d.id === id ? { ...d, enabled: !d.enabled } : d))
    );
  }, []);

  const updateFeedbackDimension = useCallback(
    (id: string, patch: Partial<Pick<FeedbackDimensionDef, 'name' | 'guide' | 'enabled'>>) => {
      setFeedbackDimensions((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    },
    []
  );

  const removeFeedbackDimension = useCallback((id: string) => {
    setFeedbackDimensions((prev) => prev.filter((d) => d.id !== id || d.builtin));
  }, []);

  const resetFeedbackDimensions = useCallback(() => {
    setFeedbackDimensions(DEFAULT_FEEDBACK_DIMENSIONS);
    showToast('已恢复默认反馈维度');
  }, [showToast]);

  const setProvincePolicy = useCallback((province: string, content: string) => {
    const key = province.trim();
    if (!key) return;
    setProvincePolicies((prev) => {
      const next = { ...prev };
      if (content.trim()) next[key] = content.trim();
      else delete next[key];
      return next;
    });
  }, []);

  const resetProvincePolicies = useCallback(() => {
    setProvincePolicies({ ...DEFAULT_PROVINCE_POLICIES });
    showToast('已恢复默认省份政策参考库');
  }, [showToast]);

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

  const allReasonTags = useMemo(
    () => [
      ...BUILTIN_REASON_TAGS.filter((t) => !hiddenBuiltinTags.includes(t.name)),
      ...customTags,
    ],
    [customTags, hiddenBuiltinTags]
  );

  const allCompletionRecords = useMemo(
    () => dedupeCompletionRecords(completionSources.flatMap((s) => s.records)),
    [completionSources]
  );

  // Strictly anchored roster from completion table IDs
  const anchoredRoster = useMemo(
    () => buildAnchoredRoster(allCompletionRecords),
    [allCompletionRecords]
  );

  const activeOjSource = useMemo(() => {
    if (!ojSources.length) return null;
    return ojSources.find((s) => s.id === activeOjSourceId) || ojSources[0];
  }, [ojSources, activeOjSourceId]);

  const allExamLevels = useMemo(
    () => [...PRESET_EXAM_LEVELS, ...customExamLevels],
    [customExamLevels]
  );

  const ojAnalytics = useMemo(
    () => computeOjAnalytics(anchoredRoster, activeOjSource, ojNotes, 0.75, 0.5, riskWeights),
    [anchoredRoster, activeOjSource, ojNotes, riskWeights]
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

  const toggleStudentPinnedReason = useCallback(
    (studentId: string, enabled: boolean, fallbackTags: string[] = [], fallbackRemark = '') => {
      setPinnedStudentReasons((prev) => {
        const cur = prev[studentId];
        return {
          ...prev,
          [studentId]: {
            studentId,
            enabled,
            tags: enabled ? (cur?.tags?.length ? cur.tags : fallbackTags) : cur?.tags || [],
            remark: enabled ? (cur?.remark?.trim() ? cur.remark : fallbackRemark) : cur?.remark || '',
            updatedAt: new Date().toISOString(),
          },
        };
      });
      showToast(enabled ? '已开启该生「长期固定原因保留」，跨周将自动继承' : '已关闭该生长期固定原因保留');
    },
    [showToast]
  );

  const updateStudentPinnedReason = useCallback(
    (studentId: string, patch: Partial<Pick<PinnedStudentReason, 'tags' | 'remark' | 'enabled'>>) => {
      setPinnedStudentReasons((prev) => {
        const cur = prev[studentId] || {
          studentId,
          tags: [],
          remark: '',
          enabled: true,
          updatedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          [studentId]: {
            ...cur,
            ...patch,
            studentId,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    []
  );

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
    (name: string, paletteIndex?: number) => {
      const trimmed = name.trim().slice(0, 14);
      if (!trimmed) return;
      if (allReasonTags.some((t) => t.name === trimmed)) {
        showToast('该原因标签已存在');
        return;
      }
      const idx = typeof paletteIndex === 'number' ? paletteIndex : customTags.length;
      const palette = CUSTOM_TAG_PALETTE[idx % CUSTOM_TAG_PALETTE.length];
      setCustomTags((prev) => [...prev, { name: trimmed, color: palette.color, soft: palette.soft, builtin: false }]);
      showToast(`已添加原因标签「${trimmed}」`);
    },
    [allReasonTags, customTags.length, showToast]
  );

  const renameReasonTag = useCallback(
    (oldName: string, newName: string, paletteIndex?: number) => {
      const trimmed = newName.trim().slice(0, 14);
      if (!trimmed) return;
      if (trimmed !== oldName && allReasonTags.some((t) => t.name === trimmed)) {
        showToast('目标标签名称已存在');
        return;
      }
      const palette =
        typeof paletteIndex === 'number' ? CUSTOM_TAG_PALETTE[paletteIndex % CUSTOM_TAG_PALETTE.length] : null;
      setCustomTags((prev) =>
        prev.map((t) =>
          t.name === oldName
            ? { ...t, name: trimmed, color: palette ? palette.color : t.color, soft: palette ? palette.soft : t.soft }
            : t
        )
      );
      if (trimmed !== oldName) {
        setReasonTags((prev) => {
          const next: Record<string, string[]> = {};
          Object.entries(prev).forEach(([k, arr]) => {
            next[k] = arr.map((x) => (x === oldName ? trimmed : x));
          });
          return next;
        });
      }
      showToast(`已更新原因标签「${trimmed}」`);
    },
    [allReasonTags, showToast]
  );

  const toggleBuiltinTagVisible = useCallback((name: string) => {
    setHiddenBuiltinTags((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  }, []);

  const resetReasonTags = useCallback(() => {
    setHiddenBuiltinTags([]);
    showToast('已恢复全部默认原因标签');
  }, [showToast]);

  const setRiskWeights = useCallback(
    (patch: Partial<RiskWeightConfig>) => {
      setRiskWeightsState((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const resetRiskWeights = useCallback(() => {
    setRiskWeightsState({ ...DEFAULT_RISK_WEIGHTS });
    showToast('已恢复默认风险等级计算权重');
  }, [showToast]);

  const detectBrowserHtojConfig = useCallback((): {
    cookie: string;
    token: string;
    trainingUrl: string;
    tid: string;
    customApiUrl: string;
    sourcesFound: string[];
  } => {
    let cookie = liveSyncConfig.cookie || '';
    let token = liveSyncConfig.token || '';
    let trainingUrl = liveSyncConfig.trainingUrl || '';
    let tid = liveSyncConfig.tid || '';
    const customApiUrl = liveSyncConfig.customApiUrl || '';
    const sourcesFound: string[] = [];

    try {
      const savedCredRaw = localStorage.getItem(CRED_STORAGE_KEY);
      if (savedCredRaw) {
        const p = JSON.parse(savedCredRaw) as { cookie?: string; token?: string };
        if (p.cookie && !cookie) cookie = p.cookie;
        if (p.token && !token) token = p.token;
        if (p.cookie || p.token) sourcesFound.push('本地已记住的核桃OJ凭据');
      }

      if (document.cookie) {
        const parts = document.cookie
          .split(';')
          .map((s) => s.trim())
          .filter((s) => /htoj|hetao|session|token|auth/i.test(s));
        if (parts.length && !cookie) {
          cookie = parts.join('; ');
          sourcesFound.push('当前域 Cookie');
        }
      }

      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k === STORAGE_KEY || k === CRED_STORAGE_KEY) continue;
        const v = localStorage.getItem(k) || '';
        if (/htoj|hetao|training|tid=|22527066382336/i.test(k + v)) {
          const mTid = v.match(/tid[=:"'\s]+(\d{6,24})/i);
          if (mTid && (!tid || tid === DEFAULT_HTOJ_TID)) {
            tid = mTid[1];
            trainingUrl = `https://htoj.com.cn/cpp/admin/training/status?tid=${tid}`;
            sourcesFound.push(`浏览器存储(${k})`);
          }
          const mTok = v.match(/(?:Bearer\s+|token[=:"'\s]+)([A-Za-z0-9\-_.]{16,})/i);
          if (mTok && !token) {
            token = mTok[1];
            sourcesFound.push(`Token(${k})`);
          }
        }
      }
    } catch {
      // ignore storage access errors
    }

    if (activeOjSource?.tid && (!tid || tid === DEFAULT_HTOJ_TID)) {
      tid = activeOjSource.tid;
      trainingUrl = activeOjSource.sourceUrl || `https://htoj.com.cn/cpp/admin/training/status?tid=${tid}`;
      sourcesFound.push(`当前题单 #${tid}`);
    }

    return {
      cookie,
      token,
      trainingUrl: trainingUrl || DEFAULT_HTOJ_URL,
      tid: tid || DEFAULT_HTOJ_TID,
      customApiUrl,
      sourcesFound: Array.from(new Set(sourcesFound)),
    };
  }, [liveSyncConfig, activeOjSource]);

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

        const p = data.payload as {
          tid: string;
          title: string;
          sourceUrl: string;
          fetchedAt: string;
          problems: OjTrainingSource['problems'];
          records: OjTrainingSource['records'];
        };

        const src: OjTrainingSource = {
          id: `htoj_${p.tid}`,
          name: p.title || `核桃OJ 题单 #${p.tid}`,
          tid: p.tid,
          sourceUrl: p.sourceUrl,
          origin: 'live',
          updatedAt: p.fetchedAt,
          problems: p.problems,
          records: p.records,
        };

        upsertOjSource(src, true);
        setSyncStatus((prev) => ({
          ...prev,
          syncing: false,
          lastSyncedAt: p.fetchedAt,
          lastError: null,
          lastAttempts: [],
        }));
        showToast(`核桃OJ 实时同步成功（${p.problems.length} 题 · ${p.records.length} 条记录）`);
        return { ok: true, message: '同步成功' };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '网络请求异常';
        setSyncStatus((prev) => ({ ...prev, syncing: false, lastError: msg }));
        return { ok: false, message: msg };
      }
    },
    [liveSyncConfig, showToast, upsertOjSource]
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
        const p = data.payload as {
          tid: string;
          title: string;
          sourceUrl: string;
          fetchedAt: string;
          problems: OjTrainingSource['problems'];
          records: OjTrainingSource['records'];
        };
        const sheet: ExamSheetSource = {
          id: `exam_htoj_${levelName}_${p.tid}`,
          levelName,
          name: p.title || `${levelName} 核桃OJ题单 #${p.tid}`,
          mode: 'detailed',
          origin: 'live',
          tid: p.tid,
          sourceUrl: p.sourceUrl,
          targetRate,
          updatedAt: p.fetchedAt,
          problems: p.problems,
          detailedRecords: p.records,
          summaryRecords: [],
        };
        upsertExamSheet(sheet);
        showToast(`已同步「${levelName}」题单（${p.problems.length} 题 · ${p.records.length} 条记录）`);
        return { ok: true, message: '同步成功' };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : '网络请求异常' };
      }
    },
    [liveSyncConfig.cookie, liveSyncConfig.token, liveSyncConfig.customApiUrl, upsertExamSheet, showToast]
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

  const toggleStudentEnrolledLevel = useCallback(
    (studentId: string, levelName: string) => {
      setExamProfiles((prev) => {
        const cur = prev[studentId] || { ...DEFAULT_EMPTY_EXAM_PROFILE };
        const list = Array.isArray(cur.enrolledLevels) ? cur.enrolledLevels : [];
        const exists = list.includes(levelName);
        const nextList = exists ? list.filter((x) => x !== levelName) : [...list, levelName];
        return {
          ...prev,
          [studentId]: {
            ...cur,
            enrolledLevels: nextList,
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
      pinnedStudentReasons,
      customTags,
      hiddenBuiltinTags,
      riskWeights,
      ojSources,
      activeOjSourceId,
      ojNotes,
      customExamLevels,
      examSheets,
      examProfiles,
      studentProfiles,
      studentFeedbacks,
      customAssessments,
      feedbackDimensions,
      provincePolicies,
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
    hiddenBuiltinTags,
    riskWeights,
    ojSources,
    activeOjSourceId,
    ojNotes,
    customExamLevels,
    examSheets,
    examProfiles,
    studentProfiles,
    studentFeedbacks,
    customAssessments,
    feedbackDimensions,
    provincePolicies,
    extensionsEnabled,
    aiConfig.baseUrl,
    aiConfig.model,
    aiConfig.teacherName,
    aiConfig.customPrompt,
    aiConfig.rememberKey,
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
    pinnedStudentReasons,
    toggleStudentPinnedReason,
    updateStudentPinnedReason,
    customTags,
    hiddenBuiltinTags,
    allReasonTags,
    riskWeights,
    setRiskWeights,
    resetRiskWeights,
    renameReasonTag,
    toggleBuiltinTagVisible,
    resetReasonTags,
    detectBrowserHtojConfig,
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
    studentProfiles,
    studentFeedbacks,
    customAssessments,
    feedbackDimensions,
    provincePolicies,
    importCustomAssessmentsBatch,
    addCustomAssessment,
    removeCustomAssessment,
    addFeedbackDimension,
    toggleFeedbackDimension,
    updateFeedbackDimension,
    removeFeedbackDimension,
    resetFeedbackDimensions,
    setProvincePolicy,
    resetProvincePolicies,
    extensionsEnabled,
    toggleExtensionsEnabled,
    aiConfig,
    setAiConfig,
    upsertStudentProfile,
    importStudentProfilesBatch,
    saveStudentFeedback,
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
    removeCustomReasonTag,
    updateStudentOjNote,
    addCompletionSources,
    removeCompletionSource,
    upsertOjSource,
    removeOjSource,
    syncHtojNow,
    addCustomExamLevel,
    removeCustomExamLevel,
    upsertExamSheet,
    removeExamSheet,
    syncHtojExamSheet,
    updateStudentExamProfile,
    toggleStudentEnrolledLevel,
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
