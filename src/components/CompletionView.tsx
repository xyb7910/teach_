import { useEffect, useMemo, useRef, useState } from 'react';
import type * as echarts from 'echarts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  ImageDown,
  Kanban,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Table2,
  X,
} from 'lucide-react';
import {
  BUILTIN_REASON_TAGS,
  CUSTOM_TAG_PALETTE,
  FOLLOW_UP_DEFS,
  type CourseStatus,
  type FollowUpStatus,
  type RiskLevel,
} from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import {
  aggregateMultiWeekStudents,
  aggregateWeeklyStudents,
  dedupeCompletionRecords,
  escapeHtml,
  evaluateStudentRisk,
  getAllClasses,
  getAllWeeks,
  mondayKey,
  RISK_META,
  weekRange,
} from '../utils/analytics';
import { exportAllDataXlsx, exportCompletionXlsx } from '../utils/parsers';
import { exportElementAsPng } from '../utils/exportImage';
import { EChartBox } from './EChartBox';
import type { MakeupScheduleRequest } from './MakeupScheduleModal';

interface CompletionViewProps {
  store: DashboardStore;
  onOpenStudentDrawer: (studentId: string, weekKey?: string) => void;
  onOpenDataHub: () => void;
  onRequestMakeupSchedule: (req: MakeupScheduleRequest) => void;
  onOpenRiskFormula?: () => void;
}

const STATUS_COLORS: Record<
  CourseStatus,
  { text: string; bg: string; hex: string; dot: string; row: string; card: string }
> = {
  已完课: {
    text: 'text-emerald-700',
    bg: 'bg-emerald-50',
    hex: '#16A34A',
    dot: 'bg-emerald-500',
    row: 'bg-emerald-50/45 hover:bg-emerald-100/55',
    card: 'bg-emerald-50/55 border-emerald-200/80',
  },
  到课未完课: {
    text: 'text-amber-700',
    bg: 'bg-amber-50',
    hex: '#D97706',
    dot: 'bg-amber-500',
    row: 'bg-amber-50/70 hover:bg-amber-100/70',
    card: 'bg-amber-50/65 border-amber-200/80',
  },
  未到课: {
    text: 'text-rose-700',
    bg: 'bg-rose-50',
    hex: '#DC2626',
    dot: 'bg-rose-500',
    row: 'bg-rose-50/75 hover:bg-rose-100/75',
    card: 'bg-rose-50/65 border-rose-200/80',
  },
};

const FOLLOW_UP_SELECT_TONES: Record<FollowUpStatus, string> = {
  待跟进: 'bg-rose-50 border-rose-200 text-rose-700 font-medium',
  已联系: 'bg-blue-50 border-blue-200 text-blue-700 font-medium',
  原因已确认: 'bg-amber-50 border-amber-200 text-amber-700 font-medium',
  已安排补课: 'bg-violet-50 border-violet-200 text-violet-700 font-medium',
  已补课完成: 'bg-emerald-50 border-emerald-200 text-emerald-700 font-medium',
  暂停跟进: 'bg-slate-100 border-slate-300 text-slate-600 font-medium',
  无需跟进: 'bg-emerald-50/80 border-emerald-200 text-emerald-700 font-medium',
};

type TableColId =
  | 'focus'
  | 'risk'
  | 'class_id'
  | 'student_id'
  | 'student_name'
  | 'status'
  | 'overall_rate'
  | 'missing_parts'
  | 'watch_minutes'
  | 'live_recorded'
  | 'evidence'
  | 'follow_up'
  | 'reason_tags'
  | 'remark'
  | 'actions';

interface TableColDef {
  id: TableColId;
  label: string;
  defaultVisible: boolean;
  thClass?: string;
}

const TABLE_COLUMNS_DEF: TableColDef[] = [
  { id: 'focus', label: '关注', defaultVisible: true, thClass: 'w-10 text-center' },
  { id: 'risk', label: '综合风险', defaultVisible: true },
  { id: 'class_id', label: '班级', defaultVisible: true },
  { id: 'student_id', label: '学生 ID', defaultVisible: true },
  { id: 'student_name', label: '姓名', defaultVisible: true },
  { id: 'status', label: '完课状态', defaultVisible: true },
  { id: 'overall_rate', label: '总体完课率', defaultVisible: false, thClass: 'text-right' },
  { id: 'missing_parts', label: '缺失环节 / 课程', defaultVisible: false },
  { id: 'watch_minutes', label: '观看时长', defaultVisible: true, thClass: 'text-right' },
  { id: 'live_recorded', label: '直播 / 录播', defaultVisible: false, thClass: 'text-right' },
  { id: 'evidence', label: '到课判定证据', defaultVisible: false },
  { id: 'follow_up', label: '跟进状态', defaultVisible: true },
  { id: 'reason_tags', label: '大原因标签', defaultVisible: true },
  { id: 'remark', label: '完课备注（自动保存）', defaultVisible: true, thClass: 'min-w-[220px]' },
  { id: 'actions', label: '操作', defaultVisible: true, thClass: 'text-right' },
];

const TABLE_COLS_STORAGE_KEY = 'completion_table_cols_v1';

interface SavedTableCol {
  id: TableColId;
  visible: boolean;
}

function loadSavedTableCols(): SavedTableCol[] {
  const defaults = TABLE_COLUMNS_DEF.map((c) => ({ id: c.id, visible: c.defaultVisible }));
  try {
    const raw = localStorage.getItem(TABLE_COLS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as SavedTableCol[];
    if (!Array.isArray(parsed)) return defaults;
    const validIds = new Set(TABLE_COLUMNS_DEF.map((c) => c.id));
    const seen = new Set<TableColId>();
    const merged: SavedTableCol[] = [];
    for (const item of parsed) {
      if (item && validIds.has(item.id) && !seen.has(item.id)) {
        seen.add(item.id);
        merged.push({ id: item.id, visible: Boolean(item.visible) });
      }
    }
    for (const def of defaults) {
      if (!seen.has(def.id)) merged.push(def);
    }
    return merged.some((c) => c.visible) ? merged : defaults;
  } catch {
    return defaults;
  }
}

export function CompletionView({
  store,
  onOpenStudentDrawer,
  onOpenDataHub,
  onRequestMakeupSchedule,
  onOpenRiskFormula,
}: CompletionViewProps) {
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [weekScopeMode, setWeekScopeMode] = useState<'all' | 'recent4' | 'custom' | 'single'>('all');
  const [customWeeks, setCustomWeeks] = useState<string[]>([]);
  const [selectedWeek, setSelectedWeek] = useState<string>('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CourseStatus>('all');
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all');
  const [followFilter, setFollowFilter] = useState<'all' | 'marked' | FollowUpStatus>('all');
  const [reasonFilter, setReasonFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyNeedFollow, setOnlyNeedFollow] = useState<boolean>(false);
  const [onlyFocused, setOnlyFocused] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'table' | 'kanban' | 'multiweek'>('table');
  const [denseTable, setDenseTable] = useState<boolean>(false);
  const [colConfigOpen, setColConfigOpen] = useState<boolean>(false);
  const [tableCols, setTableCols] = useState<SavedTableCol[]>(() => loadSavedTableCols());

  useEffect(() => {
    try {
      localStorage.setItem(TABLE_COLS_STORAGE_KEY, JSON.stringify(tableCols));
    } catch {
      // ignore storage quota errors
    }
  }, [tableCols]);

  const visibleTableCols = useMemo(() => {
    const defMap = new Map(TABLE_COLUMNS_DEF.map((d) => [d.id, d]));
    return tableCols
      .filter((c) => c.visible)
      .map((c) => defMap.get(c.id)!)
      .filter(Boolean);
  }, [tableCols]);

  const toggleTableCol = (id: TableColId) => {
    setTableCols((prev) => {
      const visibleCount = prev.filter((c) => c.visible).length;
      const target = prev.find((c) => c.id === id);
      if (target?.visible && visibleCount <= 1) return prev;
      return prev.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c));
    });
  };

  const moveTableCol = (id: TableColId, dir: -1 | 1) => {
    setTableCols((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const resetTableCols = () =>
    setTableCols(TABLE_COLUMNS_DEF.map((c) => ({ id: c.id, visible: c.defaultVisible })));

  const showAllTableCols = () =>
    setTableCols((prev) => prev.map((c) => ({ ...c, visible: true })));
  const [newTagName, setNewTagName] = useState<string>('');
  const [addingTag, setAddingTag] = useState<boolean>(false);
  const [manageTagsOpen, setManageTagsOpen] = useState<boolean>(false);
  const [editingTagName, setEditingTagName] = useState<string | null>(null);
  const [editingTagValue, setEditingTagValue] = useState<string>('');
  const [exportingImg, setExportingImg] = useState<boolean>(false);
  const captureRef = useRef<HTMLDivElement | null>(null);

  const scopedRecords = useMemo(() => {
    if (sourceFilter === 'all') return store.allCompletionRecords;
    const found = store.completionSources.find((s) => s.id === sourceFilter);
    return found ? dedupeCompletionRecords(found.records) : store.allCompletionRecords;
  }, [sourceFilter, store.allCompletionRecords, store.completionSources]);

  const weeks = useMemo(() => getAllWeeks(scopedRecords), [scopedRecords]);
  const classes = useMemo(() => getAllClasses(scopedRecords), [scopedRecords]);
  const prevSourceSigRef = useRef<string>('');

  useEffect(() => {
    if (sourceFilter !== 'all' && !store.completionSources.some((s) => s.id === sourceFilter)) {
      setSourceFilter('all');
    }
  }, [sourceFilter, store.completionSources]);

  useEffect(() => {
    if (classFilter !== 'all' && classes.length > 0 && !classes.includes(classFilter)) {
      setClassFilter('all');
    }
  }, [classFilter, classes]);

  useEffect(() => {
    if (!weeks.length) {
      setSelectedWeek('');
      return;
    }
    const sourceSig = store.completionSources.map((s) => s.id).join('|');
    const sourceChanged = prevSourceSigRef.current !== sourceSig;
    prevSourceSigRef.current = sourceSig;

    if (sourceChanged && store.completionSources.length > 0) {
      const newestSource = store.completionSources[store.completionSources.length - 1];
      const newestWeeks = getAllWeeks(newestSource.records);
      if (weeks.length > 1) {
        setWeekScopeMode('all');
      }
      if (newestWeeks.length) {
        setSelectedWeek(newestWeeks[newestWeeks.length - 1]);
        return;
      }
    }
    if (!selectedWeek || !weeks.includes(selectedWeek)) {
      setSelectedWeek(weeks[weeks.length - 1]);
    }
  }, [weeks, selectedWeek, store.completionSources]);

  const activeWeek = (selectedWeek && weeks.includes(selectedWeek) ? selectedWeek : weeks[weeks.length - 1]) || '';

  const targetWeeks = useMemo(() => {
    if (!weeks.length) return [];
    if (weeks.length === 1 || weekScopeMode === 'single') {
      return activeWeek ? [activeWeek] : [weeks[weeks.length - 1]];
    }
    if (weekScopeMode === 'recent4') return weeks.slice(-4);
    if (weekScopeMode === 'custom') {
      const valid = weeks.filter((w) => customWeeks.includes(w));
      return valid.length ? valid : weeks;
    }
    return weeks;
  }, [weeks, weekScopeMode, activeWeek, customWeeks]);

  const isMultiWeekMode = targetWeeks.length > 1;

  const allWeekStudents = useMemo(
    () =>
      targetWeeks.length
        ? aggregateMultiWeekStudents(
            scopedRecords,
            targetWeeks,
            store.followUps,
            store.reasons,
            store.reasonTags,
            store.followMeta,
            store.pinnedStudentReasons
          )
        : [],
    [
      scopedRecords,
      targetWeeks,
      store.followUps,
      store.reasons,
      store.reasonTags,
      store.followMeta,
      store.pinnedStudentReasons,
    ]
  );

  // Students scoped by class (for top visual charts & KPIs)
  const classScopedStudents = useMemo(() => {
    if (classFilter === 'all') return allWeekStudents;
    return allWeekStudents.filter((s) => s.class_id === classFilter);
  }, [allWeekStudents, classFilter]);

  const ojStudentMap = useMemo(
    () => new Map(store.ojAnalytics.students.map((s) => [s.student_id, s])),
    [store.ojAnalytics.students]
  );
  const hasOjData = store.ojAnalytics.problems.length > 0;

  const studentRiskMap = useMemo(() => {
    const map = new Map<
      string,
      { risk_level: RiskLevel; risk_score: number; risk_reasons: string[]; focused: boolean }
    >();
    classScopedStudents.forEach((s) => {
      const oj = ojStudentMap.get(s.student_id);
      const focused = Boolean(store.ojNotes[s.student_id]?.focused);
      const risk = evaluateStudentRisk(
        {
          courseStatus: s.weekly_status,
          completionRate: oj ? oj.completion_rate : s.overall_completion_rate,
          hasOjData,
          ojMatched: oj ? oj.match_type !== '无OJ记录' : false,
          ojAttempt: oj?.attempt ?? 0,
          ojAcRate: oj?.ac_rate ?? 0,
          ojCheatCount: oj?.cheat_count ?? 0,
        },
        store.riskWeights
      );
      map.set(s.key, { ...risk, focused });
    });
    return map;
  }, [classScopedStudents, ojStudentMap, hasOjData, store.ojNotes, store.riskWeights]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = classScopedStudents.filter((s) => {
      const meta = studentRiskMap.get(s.key);
      if (statusFilter !== 'all' && s.weekly_status !== statusFilter) return false;
      if (riskFilter !== 'all' && meta?.risk_level !== riskFilter) return false;
      if (onlyNeedFollow && (s.weekly_status === '已完课' || s.follow_up_status === '已补课完成')) return false;
      if (onlyFocused && !meta?.focused) return false;
      if (followFilter === 'marked' && s.follow_up_status === '待跟进') return false;
      if (followFilter !== 'all' && followFilter !== 'marked' && s.follow_up_status !== followFilter) return false;
      if (reasonFilter !== 'all' && !s.reason_tags.includes(reasonFilter)) return false;
      if (q) {
        const hay = `${s.student_id} ${s.student_name} ${s.class_id} ${s.missing_courses} ${s.course_remark} ${s.reason_tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Priority order: 未完课待处理置顶 -> 已完课/已补课完成沉底；组内按 🌟重点关注 -> 风险分降序 -> 班级&学号
    return list.slice().sort((a, b) => {
      const doneA = a.weekly_status === '已完课' || a.follow_up_status === '已补课完成' ? 1 : 0;
      const doneB = b.weekly_status === '已完课' || b.follow_up_status === '已补课完成' ? 1 : 0;
      if (doneA !== doneB) return doneA - doneB;
      const ra = studentRiskMap.get(a.key);
      const rb = studentRiskMap.get(b.key);
      const fa = ra?.focused ? 1 : 0;
      const fb = rb?.focused ? 1 : 0;
      if (fa !== fb) return fb - fa;
      const sa = ra?.risk_score ?? 0;
      const sb = rb?.risk_score ?? 0;
      if (sa !== sb) return sb - sa;
      return (
        a.class_id.localeCompare(b.class_id, 'zh-CN', { numeric: true }) ||
        a.student_id.localeCompare(b.student_id, 'zh-CN', { numeric: true })
      );
    });
  }, [
    classScopedStudents,
    studentRiskMap,
    statusFilter,
    riskFilter,
    onlyNeedFollow,
    onlyFocused,
    followFilter,
    reasonFilter,
    searchQuery,
  ]);

  // KPI metrics for current week + class filter（已补课完成计入有效完课）
  const kpi = useMemo(() => {
    const total = classScopedStudents.length;
    const rawDone = classScopedStudents.filter((s) => s.weekly_status === '已完课').length;
    const makeupDone = classScopedStudents.filter(
      (s) => s.weekly_status !== '已完课' && s.follow_up_status === '已补课完成'
    ).length;
    const done = rawDone + makeupDone;
    const partial = classScopedStudents.filter(
      (s) => s.weekly_status === '到课未完课' && s.follow_up_status !== '已补课完成'
    ).length;
    const absent = classScopedStudents.filter(
      (s) => s.weekly_status === '未到课' && s.follow_up_status !== '已补课完成'
    ).length;
    const needFollow = partial + absent;
    const markedFollow = classScopedStudents.filter(
      (s) =>
        s.weekly_status !== '已完课' &&
        s.follow_up_status !== '已补课完成' &&
        s.follow_up_status !== '待跟进'
    ).length;
    const rate = total > 0 ? (done / total) * 100 : 0;
    const followRate = needFollow > 0 ? (markedFollow / needFollow) * 100 : 100;
    return { total, rawDone, makeupDone, done, partial, absent, needFollow, markedFollow, rate, followRate };
  }, [classScopedStudents]);

  // Chart 1: Three-state completion donut
  const donutOption = useMemo<echarts.EChartsOption>(
    () => ({
      tooltip: {
        trigger: 'item',
        formatter: '{b}: {c} 人 ({d}%)',
      },
      legend: {
        bottom: 0,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: '#475569', fontSize: 12 },
      },
      series: [
        {
          name: '完课状态',
          type: 'pie',
          radius: ['54%', '78%'],
          center: ['50%', '44%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
          label: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          data: [
            { value: kpi.done, name: '已完课', itemStyle: { color: '#16A34A' } },
            { value: kpi.partial, name: '到课未完课', itemStyle: { color: '#D97706' } },
            { value: kpi.absent, name: '未到课', itemStyle: { color: '#DC2626' } },
          ],
        },
      ],
      graphic: [
        {
          type: 'text',
          left: 'center',
          top: '36%',
          style: {
            text: `${kpi.rate.toFixed(1)}%`,
            fill: '#0F172A',
            fontSize: 22,
            fontWeight: 700,
            fontFamily: 'JetBrains Mono, monospace',
          },
        },
        {
          type: 'text',
          left: 'center',
          top: '48%',
          style: {
            text: isMultiWeekMode ? `${targetWeeks.length}周综合完课率` : '本周完课率',
            fill: '#64748B',
            fontSize: 11,
          },
        },
      ],
    }),
    [kpi, isMultiWeekMode, targetWeeks.length]
  );

  // 全量周次统计（无论当前筛选单周还是多周，均统计表格中的全部周次）
  const allWeekStats = useMemo(() => {
    const classFiltered = scopedRecords.filter((r) => classFilter === 'all' || r.class_id === classFilter);
    return weeks.map((wk, idx) => {
      const list = aggregateWeeklyStudents(
        classFiltered,
        wk,
        store.followUps,
        store.reasons,
        store.reasonTags,
        store.followMeta,
        store.pinnedStudentReasons
      );
      const done = list.filter(
        (x) => x.weekly_status === '已完课' || x.follow_up_status === '已补课完成'
      ).length;
      const part = list.filter(
        (x) => x.weekly_status === '到课未完课' && x.follow_up_status !== '已补课完成'
      ).length;
      const abs = list.filter(
        (x) => x.weekly_status === '未到课' && x.follow_up_status !== '已补课完成'
      ).length;
      const rate = list.length ? +((done / list.length) * 100).toFixed(1) : 0;
      const lessons = Array.from(
        new Set(
          classFiltered
            .filter((r) => r.scheduled_date && mondayKey(r.scheduled_date) === wk)
            .map((r) => r.lesson || r.course_name)
            .filter(Boolean)
        )
      ).slice(0, 2);
      return {
        wk,
        indexLabel: `第${idx + 1}周`,
        shortLabel: weekRange(wk).short,
        fullLabel: weekRange(wk).full,
        lessonHint: lessons.join('、'),
        total: list.length,
        done,
        part,
        abs,
        rate,
      };
    });
  }, [
    weeks,
    scopedRecords,
    classFilter,
    store.followUps,
    store.reasons,
    store.reasonTags,
    store.followMeta,
    store.pinnedStudentReasons,
  ]);

  // Chart 2: Multi-week stacked status + completion rate curve (always shows ALL weeks)
  const trendOption = useMemo<echarts.EChartsOption>(() => {
    const targetSet = new Set(targetWeeks);
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
      },
      legend: {
        bottom: 0,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: '#475569', fontSize: 11 },
      },
      grid: { top: 28, left: 36, right: 42, bottom: allWeekStats.length > 5 ? 48 : 38 },
      xAxis: {
        type: 'category',
        triggerEvent: true,
        data: allWeekStats.map((x) => `${x.indexLabel}\n${x.shortLabel}`),
        axisLine: { lineStyle: { color: '#CBD5E1' } },
        axisLabel: {
          color: '#475569',
          fontSize: 10.5,
          interval: 0,
          lineHeight: 14,
          rotate: allWeekStats.length > 7 ? 20 : 0,
        },
      },
      dataZoom: allWeekStats.length > 8 ? [{ type: 'inside', xAxisIndex: 0 }] : undefined,
      yAxis: [
        {
          type: 'value',
          name: '人数',
          nameTextStyle: { color: '#64748B', fontSize: 11 },
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { color: '#64748B', fontSize: 11 },
        },
        {
          type: 'value',
          name: '完课率',
          min: 0,
          max: 100,
          nameTextStyle: { color: '#64748B', fontSize: 11 },
          splitLine: { show: false },
          axisLabel: { color: '#64748B', fontSize: 11, formatter: '{value}%' },
        },
      ],
      series: [
        {
          name: '已完课',
          type: 'bar',
          stack: 'status',
          barMaxWidth: 28,
          itemStyle: { color: '#16A34A' },
          data: allWeekStats.map((x) => ({
            value: x.done,
            weekKey: x.wk,
            itemStyle: { opacity: targetSet.has(x.wk) ? 1 : 0.35 },
          })),
        },
        {
          name: '到课未完课',
          type: 'bar',
          stack: 'status',
          barMaxWidth: 28,
          itemStyle: { color: '#D97706' },
          data: allWeekStats.map((x) => ({
            value: x.part,
            weekKey: x.wk,
            itemStyle: { opacity: targetSet.has(x.wk) ? 1 : 0.35 },
          })),
        },
        {
          name: '未到课',
          type: 'bar',
          stack: 'status',
          barMaxWidth: 28,
          itemStyle: { color: '#DC2626', borderRadius: [3, 3, 0, 0] },
          data: allWeekStats.map((x) => ({
            value: x.abs,
            weekKey: x.wk,
            itemStyle: { opacity: targetSet.has(x.wk) ? 1 : 0.35 },
          })),
        },
        {
          name: '完课率(%)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 7,
          lineStyle: { color: '#2563EB', width: 2.5 },
          itemStyle: { color: '#2563EB' },
          label: {
            show: allWeekStats.length <= 10,
            position: 'top',
            formatter: '{c}%',
            fontSize: 10.5,
            fontWeight: 700,
            color: '#1D4ED8',
          },
          data: allWeekStats.map((x) => ({ value: x.rate, weekKey: x.wk })),
        },
      ],
    };
  }, [allWeekStats, targetWeeks]);

  // Chart 3: Class comparison horizontal stacked percentage bar
  const classOption = useMemo<echarts.EChartsOption>(() => {
    const classStats = classes.map((cls) => {
      const list = allWeekStudents.filter((s) => s.class_id === cls);
      const n = list.length || 1;
      const done = list.filter(
        (s) => s.weekly_status === '已完课' || s.follow_up_status === '已补课完成'
      ).length;
      const part = list.filter(
        (s) => s.weekly_status === '到课未完课' && s.follow_up_status !== '已补课完成'
      ).length;
      const abs = list.filter(
        (s) => s.weekly_status === '未到课' && s.follow_up_status !== '已补课完成'
      ).length;
      return {
        cls,
        total: list.length,
        donePct: +((done / n) * 100).toFixed(1),
        partPct: +((part / n) * 100).toFixed(1),
        absPct: +((abs / n) * 100).toFixed(1),
      };
    });

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [];
          if (!arr.length) return '';
          const cls = escapeHtml(arr[0].name);
          const lines = arr.map((p: { marker: string; seriesName: string; value: number }) => `${p.marker}${escapeHtml(p.seriesName)}: ${escapeHtml(p.value)}%`);
          return `<div style="font-weight:600;margin-bottom:4px">班级 ${cls}</div>${lines.join('<br/>')}`;
        },
      },
      grid: { top: 12, left: 74, right: 20, bottom: 26 },
      xAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: '#64748B', fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      yAxis: {
        type: 'category',
        data: classStats.map((c) => c.cls),
        axisLine: { lineStyle: { color: '#CBD5E1' } },
        axisLabel: { color: '#0F172A', fontSize: 12, fontWeight: 500 },
      },
      series: [
        { name: '已完课', type: 'bar', stack: 'cls', barMaxWidth: 20, itemStyle: { color: '#16A34A' }, data: classStats.map((c) => c.donePct) },
        { name: '到课未完课', type: 'bar', stack: 'cls', barMaxWidth: 20, itemStyle: { color: '#D97706' }, data: classStats.map((c) => c.partPct) },
        { name: '未到课', type: 'bar', stack: 'cls', barMaxWidth: 20, itemStyle: { color: '#DC2626', borderRadius: [0, 3, 3, 0] }, data: classStats.map((c) => c.absPct) },
      ],
    };
  }, [classes, allWeekStudents]);

  // Reason tag counts for current week + class
  const reasonTagCounts = useMemo(() => {
    const map = new Map<string, number>();
    classScopedStudents.forEach((s) => {
      s.reason_tags.forEach((t) => map.set(t, (map.get(t) || 0) + 1));
    });
    return map;
  }, [classScopedStudents]);

  // Follow-up status distribution across all scoped students (completed auto-marked as '无需跟进')
  const followUpCounts = useMemo(() => {
    const map = new Map<FollowUpStatus, number>();
    FOLLOW_UP_DEFS.forEach((f) => map.set(f.name, 0));
    classScopedStudents.forEach((s) => {
      map.set(s.follow_up_status, (map.get(s.follow_up_status) || 0) + 1);
    });
    return map;
  }, [classScopedStudents]);

  const resetFilters = () => {
    setClassFilter('all');
    setStatusFilter('all');
    setRiskFilter('all');
    setFollowFilter('all');
    setReasonFilter('all');
    setSearchQuery('');
    setOnlyNeedFollow(false);
    setOnlyFocused(false);
  };

  // Empty State
  if (!store.allCompletionRecords.length) {
    return (
      <div className="max-w-5xl mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">尚未导入课程完课表格</h1>
          <p className="text-sm text-slate-600 max-w-xl mx-auto mb-6 leading-relaxed">
            上传原始完课 Excel、中间数据表或原版 JSON 备份后，系统会自动按「未到课 / 到课未完课 / 已完课」生成多维图表，并将完课表中的学生 ID 锁定为 OJ 训练页的唯一统计基准。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenDataHub}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              导入完课表格
            </button>
            <button
              type="button"
              onClick={store.loadSampleData}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-blue-600" />
              载入示例教研数据预览
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleExportImage = async () => {
    if (!captureRef.current || exportingImg) return;
    setExportingImg(true);
    try {
      await exportElementAsPng(captureRef.current, `课程完课看板_${activeWeek || '全量'}.png`);
      store.showToast('课程完课看板图片（高清 PNG）已导出');
    } catch {
      store.showToast('图片导出失败，请重试或缩小筛选范围后再导出');
    } finally {
      setExportingImg(false);
    }
  };

  const handleExportAllExcel = () => {
    exportAllDataXlsx({
      allCompletionRecords: store.allCompletionRecords,
      anchoredRoster: store.anchoredRoster,
      followUps: store.followUps,
      reasons: store.reasons,
      reasonTags: store.reasonTags,
      followMeta: store.followMeta,
      ojSources: store.ojSources,
      activeOjSource: store.activeOjSource,
      ojNotes: store.ojNotes,
      examAnalytics: store.examAnalytics,
    });
    store.showToast('全量教学数据 Excel（含完课、OJ 与比赛考级）已导出');
  };

  return (
    <div ref={captureRef} className="max-w-[1440px] mx-auto px-6 py-5 space-y-6">
      {/* Workspace context header */}
      <div className="page-hero flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="hero-eyebrow">COURSE COMPLETION ANALYTICS</span>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">课程完课分析</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              {isMultiWeekMode
                ? `当前展示多周汇总：共 ${targetWeeks.length} 周（${weekRange(targetWeeks[0]).short} ~ ${weekRange(targetWeeks[targetWeeks.length - 1]).short}）`
                : `当前周次 ${activeWeek ? weekRange(activeWeek).full : '—'}`}
            </span>
            <span aria-hidden="true">·</span>
            <span>完课表在班学员 {store.anchoredRoster.length} 人</span>
            <span aria-hidden="true">·</span>
            <span>周期内记录 {classScopedStudents.length} 人</span>
            <span aria-hidden="true">·</span>
            <span>已锁定为 OJ 训练唯一统计名单</span>
          </div>
        </div>

        <div data-export-ignore="true" className="no-print flex flex-wrap items-center gap-2">
          {onOpenRiskFormula && (
            <button
              type="button"
              onClick={onOpenRiskFormula}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              风险公式权重
            </button>
          )}
          <button
            type="button"
            onClick={handleExportImage}
            disabled={exportingImg}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImageDown className="w-3.5 h-3.5" />
            {exportingImg ? '生成图片中…' : '导出图片'}
          </button>
          <button
            type="button"
            onClick={() => exportCompletionXlsx(filteredStudents, activeWeek)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出当前筛选 Excel
          </button>
          <button
            type="button"
            onClick={handleExportAllExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            导出全部数据 Excel
          </button>
        </div>
      </div>

      {/* 6-column KPI strip */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4" aria-label="完课核心指标">
        <div className="bg-white border border-slate-200 border-l-[3px] border-l-blue-500 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            {isMultiWeekMode ? `多周综合完课率（${targetWeeks.length}周）` : '本周完课率'}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-blue-600">
            {kpi.rate.toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            共 {kpi.total} 名在班学员
          </div>
        </div>

        <button
          type="button"
          onClick={() => setStatusFilter((cur) => (cur === '已完课' ? 'all' : '已完课'))}
          className={`text-left bg-white border border-l-[3px] border-l-emerald-500 rounded-xl p-4 transition-colors cursor-pointer ${
            statusFilter === '已完课' ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>已完课学员</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-600">
            {kpi.done}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            占比 {kpi.total ? ((kpi.done / kpi.total) * 100).toFixed(1) : '0.0'}%
            {kpi.makeupDone > 0 && (
              <span className="ml-1 text-emerald-700 font-semibold">（含已补课 {kpi.makeupDone}）</span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((cur) => (cur === '到课未完课' ? 'all' : '到课未完课'))}
          className={`text-left bg-white border border-l-[3px] border-l-amber-500 rounded-xl p-4 transition-colors cursor-pointer ${
            statusFilter === '到课未完课' ? 'border-amber-500 ring-1 ring-amber-500' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>到课未完课</span>
            <Clock className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-600">
            {kpi.partial}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            需补齐缺失环节
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((cur) => (cur === '未到课' ? 'all' : '未到课'))}
          className={`text-left bg-white border border-l-[3px] border-l-rose-500 rounded-xl p-4 transition-colors cursor-pointer ${
            statusFilter === '未到课' ? 'border-rose-500 ring-1 ring-rose-500' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>未到课学员</span>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-600">
            {kpi.absent}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            优先联系确认原因
          </div>
        </button>

        <button
          type="button"
          onClick={() => setOnlyNeedFollow((v) => !v)}
          className={`text-left bg-white border border-l-[3px] border-l-violet-500 rounded-xl p-4 transition-colors cursor-pointer ${
            onlyNeedFollow ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">需跟进人数</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {kpi.needFollow}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {onlyNeedFollow ? '已开启仅看需跟进' : '点击一键筛出'}
          </div>
        </button>

        <div className="bg-white border border-slate-200 border-l-[3px] border-l-teal-500 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">跟进处理进度</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {kpi.followRate.toFixed(0)}%
          </div>
          <div className="mt-1.5 w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${Math.min(100, kpi.followRate)}%` }}
            />
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            已处理 {kpi.markedFollow} / {kpi.needFollow}
          </div>
        </div>
      </section>

      {/* Visualization Panel: 4-card insight row */}
      <section
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[0.95fr_1.45fr_1.05fr_1.05fr] gap-4"
        aria-label="完课多维可视化"
      >
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-slate-900">
              {isMultiWeekMode ? `多周三态构成（${targetWeeks.length}周）` : '本周三态构成'}
            </h2>
            <span className="text-xs text-slate-400">点击切片筛选</span>
          </div>
          <EChartBox
            option={donutOption}
            height={226}
            onChartClick={(p) => {
              const name = p.name as CourseStatus;
              if (name === '已完课' || name === '到课未完课' || name === '未到课') {
                setStatusFilter((cur) => (cur === name ? 'all' : name));
              }
            }}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 truncate">
                周次完课趋势与三态堆叠（{allWeekStats.length} 周）
              </h2>
              {allWeekStats.length > 0 && (
                <span className="text-[11px] font-mono font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                  周均 {(allWeekStats.reduce((s, w) => s + w.rate, 0) / allWeekStats.length).toFixed(1)}%
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {weekScopeMode === 'single' && weeks.length > 1 && (
                <button
                  type="button"
                  onClick={() => setWeekScopeMode('all')}
                  className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  看全部周次
                </button>
              )}
              <span className="text-[11px] text-slate-400 hidden sm:inline">点击柱体聚焦</span>
            </div>
          </div>
          <EChartBox
            option={trendOption}
            height={212}
            onChartClick={(p) => {
              const data = p.data as { weekKey?: string } | undefined;
              let clickedWeek = data?.weekKey;
              if (!clickedWeek && typeof p.dataIndex === 'number' && allWeekStats[p.dataIndex]) {
                clickedWeek = allWeekStats[p.dataIndex].wk;
              }
              if (!clickedWeek && p.componentType === 'xAxis' && typeof p.value === 'string') {
                const found = allWeekStats.find((w) => `${w.indexLabel}\n${w.shortLabel}` === p.value);
                clickedWeek = found?.wk;
              }
              if (clickedWeek) {
                if (weekScopeMode === 'single' && activeWeek === clickedWeek && weeks.length > 1) {
                  setWeekScopeMode('all');
                } else {
                  setSelectedWeek(clickedWeek);
                  setWeekScopeMode('single');
                }
              }
            }}
          />
          {allWeekStats.length > 1 && (
            <div className="mt-2 pt-2 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                onClick={() => setWeekScopeMode('all')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  weekScopeMode === 'all'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                全部 {allWeekStats.length} 周
              </button>
              {allWeekStats.map((w) => {
                const isSelected = weekScopeMode === 'single' && activeWeek === w.wk;
                return (
                  <button
                    key={w.wk}
                    type="button"
                    onClick={() => {
                      if (isSelected) {
                        setWeekScopeMode('all');
                      } else {
                        setSelectedWeek(w.wk);
                        setWeekScopeMode('single');
                      }
                    }}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                    }`}
                    title={`${w.fullLabel}${w.lessonHint ? ` · ${w.lessonHint}` : ''}（完课率 ${w.rate}%）`}
                  >
                    {w.indexLabel} <span className="font-mono opacity-80">{w.rate}%</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-slate-900">班级完课率横向对比</h2>
            <span className="text-xs text-slate-400">点击班级筛选</span>
          </div>
          <EChartBox
            option={classOption}
            height={226}
            onChartClick={(p) => {
              if (p.name) {
                setClassFilter((cur) => (cur === p.name ? 'all' : String(p.name)));
              }
            }}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-slate-900">跟进进展</h2>
              <span className="text-xs text-slate-400">点击状态筛选</span>
            </div>
            <div className="flex items-baseline justify-between">
              <div className="text-xs text-slate-600">
                <strong className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                  {kpi.markedFollow}
                </strong>{' '}
                / {kpi.needFollow} 已标记
              </div>
              <span className="text-xs font-mono font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded">
                {kpi.followRate.toFixed(0)}%
              </span>
            </div>
            <div className="mt-2 w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-teal-500 transition-all duration-300"
                style={{ width: `${Math.min(100, kpi.followRate)}%` }}
              />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5">
            {FOLLOW_UP_DEFS.map((f) => {
              const count = followUpCounts.get(f.name) || 0;
              const active = followFilter === f.name;
              return (
                <button
                  key={f.name}
                  type="button"
                  onClick={() => setFollowFilter((cur) => (cur === f.name ? 'all' : f.name))}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold'
                      : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span className="truncate">{f.name}</span>
                  <span className="font-mono font-semibold tabular-nums ml-1">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Multi-week intuitive comparison strip */}
      {allWeekStats.length > 1 && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5" aria-label="多周完课对比">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">多周上课情况一览（共 {allWeekStats.length} 周）</h2>
              <span className="text-xs text-slate-500">点击任意周次卡片聚焦该周，或点击右侧查看全部周次</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWeekScopeMode('all')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                  weekScopeMode === 'all'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                全部周次汇总
              </button>
              <button
                type="button"
                onClick={() => setViewMode((v) => (v === 'multiweek' ? 'table' : 'multiweek'))}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                  viewMode === 'multiweek'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {viewMode === 'multiweek' ? '返回明细表' : '展开多周矩阵'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {allWeekStats.map((w) => {
              const isSelected = weekScopeMode === 'single' && activeWeek === w.wk;
              const isInScope = targetWeeks.includes(w.wk);
              return (
                <button
                  key={w.wk}
                  type="button"
                  onClick={() => {
                    if (isSelected) {
                      setWeekScopeMode('all');
                    } else {
                      setSelectedWeek(w.wk);
                      setWeekScopeMode('single');
                    }
                  }}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50/70 border-blue-500 ring-1 ring-blue-500'
                      : isInScope
                        ? 'bg-slate-50/70 border-slate-200 hover:border-blue-300'
                        : 'bg-white border-slate-200 opacity-60 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="font-bold text-slate-900">{w.indexLabel}</span>
                    <span className="font-mono font-bold text-blue-600 tabular-nums">{w.rate}%</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 font-mono truncate">
                    {w.shortLabel}
                    {w.lessonHint ? ` · ${w.lessonHint}` : ''}
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden flex">
                    {w.total > 0 && (
                      <>
                        <div className="bg-emerald-500 h-full" style={{ width: `${(w.done / w.total) * 100}%` }} />
                        <div className="bg-amber-500 h-full" style={{ width: `${(w.part / w.total) * 100}%` }} />
                        <div className="bg-rose-500 h-full" style={{ width: `${(w.abs / w.total) * 100}%` }} />
                      </>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-slate-500 tabular-nums">
                    <span className="text-emerald-700 font-semibold">完 {w.done}</span>
                    <span className="text-amber-700">未完 {w.part}</span>
                    <span className="text-rose-700">缺 {w.abs}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Follow-up progress & Reason tags interactive bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 mr-1">跟进状态筛选</span>
            {FOLLOW_UP_DEFS.map((f) => {
              const cnt = followUpCounts.get(f.name) || 0;
              const active = followFilter === f.name;
              return (
                <button
                  key={f.name}
                  type="button"
                  onClick={() => setFollowFilter((cur) => (cur === f.name ? 'all' : f.name))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {f.name} <span className="font-mono tabular-nums ml-1 opacity-80">{cnt}</span>
                </button>
              );
            })}
          </div>
          <div className="text-xs text-slate-500">
            未到课 / 到课未完课学员可直接行内编辑备注与状态
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 mr-1">大原因标签</span>
          {store.allReasonTags.map((t) => {
            const cnt = reasonTagCounts.get(t.name) || 0;
            const active = reasonFilter === t.name;
            return (
              <div key={t.name} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setReasonFilter((cur) => (cur === t.name ? 'all' : t.name))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t.name}
                  {cnt > 0 && <span className="font-mono tabular-nums ml-1 opacity-75">{cnt}</span>}
                </button>
                {!t.builtin && (
                  <button
                    type="button"
                    onClick={() => store.removeCustomReasonTag(t.name)}
                    title="删除自定义标签"
                    className="ml-0.5 p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          {addingTag ? (
            <form
              className="inline-flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (newTagName.trim()) {
                  store.addCustomReasonTag(newTagName);
                  setNewTagName('');
                  setAddingTag(false);
                }
              }}
            >
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="输入新标签名"
                maxLength={14}
                autoFocus
                className="px-2 py-1 text-xs border border-blue-400 rounded-md focus:outline-none w-28"
              />
              <button
                type="submit"
                className="px-2 py-1 text-xs font-medium text-white bg-blue-600 rounded-md cursor-pointer"
              >
                添加
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingTag(false);
                  setNewTagName('');
                }}
                className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                取消
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingTag(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              自定义原因
            </button>
          )}

          <button
            type="button"
            onClick={() => setManageTagsOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
              manageTagsOpen
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Pencil className="w-3 h-3" />
            管理原因标签
          </button>
        </div>

        {manageTagsOpen && (
          <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                自定义未到课大原因标签（点击内置标签可隐藏/恢复，自定义标签可重命名与调色）
              </span>
              {store.hiddenBuiltinTags.length > 0 && (
                <button
                  type="button"
                  onClick={store.resetReasonTags}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  恢复全部默认标签
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {BUILTIN_REASON_TAGS.map((t) => {
                const hidden = store.hiddenBuiltinTags.includes(t.name);
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => store.toggleBuiltinTagVisible(t.name)}
                    className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                      hidden
                        ? 'bg-slate-100 text-slate-400 border-dashed border-slate-300 line-through'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                    title={hidden ? '点击恢复该默认标签' : '点击隐藏该默认标签'}
                  >
                    {t.name} {hidden ? '（已隐藏）' : ''}
                  </button>
                );
              })}

              {store.customTags.map((t) =>
                editingTagName === t.name ? (
                  <form
                    key={t.name}
                    className="inline-flex items-center gap-1 bg-white px-1.5 py-0.5 rounded-md border border-blue-400"
                    onSubmit={(e) => {
                      e.preventDefault();
                      store.renameReasonTag(t.name, editingTagValue);
                      setEditingTagName(null);
                    }}
                  >
                    <input
                      type="text"
                      value={editingTagValue}
                      onChange={(e) => setEditingTagValue(e.target.value)}
                      maxLength={14}
                      autoFocus
                      className="text-xs w-24 focus:outline-none"
                    />
                    <button type="submit" className="text-xs font-bold text-blue-600 cursor-pointer">
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTagName(null)}
                      className="text-xs text-slate-400 cursor-pointer"
                    >
                      取消
                    </button>
                  </form>
                ) : (
                  <div
                    key={t.name}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border"
                    style={{ background: t.soft, borderColor: t.color, color: t.color }}
                  >
                    <span>{t.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTagName(t.name);
                        setEditingTagValue(t.name);
                      }}
                      title="重命名"
                      className="opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextColorIdx =
                          (CUSTOM_TAG_PALETTE.findIndex((p) => p.color === t.color) + 1) %
                          CUSTOM_TAG_PALETTE.length;
                        store.renameReasonTag(t.name, t.name, nextColorIdx);
                      }}
                      title="切换颜色"
                      className="w-2.5 h-2.5 rounded-full border border-current cursor-pointer"
                      style={{ background: t.color }}
                    />
                    <button
                      type="button"
                      onClick={() => store.removeCustomReasonTag(t.name)}
                      title="删除标签"
                      className="opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )
              )}
            </div>
          </div>
        )}
      </section>

      {/* Filter Toolbar & View Switcher */}
      <section className="no-print bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2.5">
        {store.completionSources.length > 1 && (
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="选择数据源"
            className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
          >
            <option value="all">全部数据源（合并）</option>
            {store.completionSources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}

        {weeks.length > 1 && (
          <select
            value={weekScopeMode}
            onChange={(e) => {
              const mode = e.target.value as 'all' | 'recent4' | 'custom' | 'single';
              setWeekScopeMode(mode);
              if (mode === 'custom' && customWeeks.length === 0) {
                setCustomWeeks(weeks.slice(-4));
              }
            }}
            aria-label="周次范围模式"
            className="h-9 px-2.5 text-xs font-semibold bg-blue-50 border border-blue-200 rounded-lg text-blue-700 focus:outline-none focus:border-blue-500"
          >
            <option value="all">全部周次汇总（{weeks.length}周）</option>
            {weeks.length > 4 && <option value="recent4">近 4 周汇总</option>}
            <option value="custom">自定义多周勾选</option>
            <option value="single">单周聚焦</option>
          </select>
        )}

        {(weeks.length <= 1 || weekScopeMode === 'single') && (
          <select
            value={activeWeek}
            onChange={(e) => setSelectedWeek(e.target.value)}
            aria-label="选择周次"
            className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
          >
            {weeks.map((wk) => (
              <option key={wk} value={wk}>
                周次 {weekRange(wk).full}
              </option>
            ))}
          </select>
        )}

        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          aria-label="选择班级"
          className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="all">全部班级</option>
          {classes.map((c) => (
            <option key={c} value={c}>
              班级 {c}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | CourseStatus)}
          aria-label="筛选完课状态"
          className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="all">全部完课状态</option>
          <option value="未到课">未到课</option>
          <option value="到课未完课">到课未完课</option>
          <option value="已完课">已完课</option>
        </select>

        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value as 'all' | RiskLevel)}
          aria-label="筛选风险等级"
          className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="all">全部风险等级</option>
          <option value="极高风险">极高风险</option>
          <option value="高风险">高风险</option>
          <option value="中风险">中风险</option>
          <option value="低风险">低风险</option>
        </select>

        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索学生 ID / 姓名 / 缺失课程 / 备注"
            className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500"
          />
        </div>

        <button
          type="button"
          onClick={() => setOnlyFocused((v) => !v)}
          className={`inline-flex items-center gap-1 h-9 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
            onlyFocused
              ? 'bg-amber-50 text-amber-700 border-amber-300'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${onlyFocused ? 'fill-amber-500 text-amber-500' : ''}`} />
          只看重点关注
        </button>

        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-1 h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          重置
        </button>

        <div className="ml-auto flex items-center gap-2.5">
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
            显示 <strong className="text-slate-900 font-mono">{filteredStudents.length}</strong> / {allWeekStudents.length} 人
          </span>
          {viewMode === 'table' && (
            <>
              <button
                type="button"
                onClick={() => setColConfigOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  colConfigOpen
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
                title="自定义明细表显示字段与列顺序"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                字段自定义 ({visibleTableCols.length}/{TABLE_COLUMNS_DEF.length})
              </button>
              <button
                type="button"
                onClick={() => setDenseTable((v) => !v)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  denseTable
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
                title="切换表格行高密度"
              >
                {denseTable ? '紧凑视图' : '舒适视图'}
              </button>
            </>
          )}
          <div className="flex items-center p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              明细表
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'kanban' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              跟进看板
            </button>
            <button
              type="button"
              onClick={() => setViewMode('multiweek')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'multiweek' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              多周矩阵
            </button>
          </div>
        </div>
      </section>

      {weeks.length > 1 && weekScopeMode === 'custom' && (
        <section className="no-print bg-white border border-blue-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-bold text-slate-700 mr-1">勾选要展示的周次：</span>
          {weeks.map((wk) => {
            const on = customWeeks.includes(wk);
            return (
              <button
                key={wk}
                type="button"
                onClick={() =>
                  setCustomWeeks((prev) =>
                    prev.includes(wk) ? (prev.length > 1 ? prev.filter((x) => x !== wk) : prev) : [...prev, wk]
                  )
                }
                className={`px-2.5 py-1 rounded-md border font-medium cursor-pointer ${
                  on
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {weekRange(wk).short}
              </button>
            );
          })}
        </section>
      )}

      {/* Main Content: Table / Kanban / Multi-week Matrix */}
      {viewMode === 'multiweek' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">
              多周课程完课对比矩阵（共 {targetWeeks.length} 周 · 点击任意周次方块直达该周学员详情）
            </span>
            <div className="flex flex-wrap items-center gap-3 text-slate-600">
              <span className="inline-flex items-center gap-1">
                <i className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" /> 已完课
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="w-2.5 h-2.5 rounded-xs bg-violet-500 inline-block" /> 已补课完成
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" /> 到课未完课
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" /> 未到课
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-2.5 px-3 whitespace-nowrap sticky left-0 bg-slate-50 z-10">班级</th>
                  <th className="py-2.5 px-3 whitespace-nowrap sticky left-[70px] bg-slate-50 z-10">姓名</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">多周完课率</th>
                  {targetWeeks.map((wk) => (
                    <th key={wk} className="py-2.5 px-2 text-center whitespace-nowrap font-mono text-[11px]">
                      {weekRange(wk).short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={3 + targetWeeks.length} className="py-12 text-center text-slate-500">
                      暂无匹配学员
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => {
                    const weekMap = new Map(s.weekBreakdown.map((w) => [w.weekKey, w]));
                    return (
                      <tr key={s.key} className="hover:bg-slate-50/80">
                        <td className="py-2 px-3 whitespace-nowrap font-medium text-slate-600 sticky left-0 bg-white">
                          {s.class_id}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap font-bold text-slate-900 sticky left-[70px] bg-white">
                          <button
                            type="button"
                            onClick={() => onOpenStudentDrawer(s.student_id, s.week_key)}
                            className="hover:text-blue-600 cursor-pointer"
                          >
                            {s.student_name}
                          </button>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-bold text-slate-900">
                            {(s.weekly_completion_rate * 100).toFixed(0)}%
                          </span>
                          <span className="ml-1 text-[11px] text-slate-400">
                            ({s.completed_courses}/{s.expected_courses})
                          </span>
                        </td>
                        {targetWeeks.map((wk) => {
                          const item = weekMap.get(wk);
                          if (!item) {
                            return (
                              <td key={wk} className="py-2 px-2 text-center text-slate-300">
                                —
                              </td>
                            );
                          }
                          const isMakeupDone = item.status !== '已完课' && item.followUpStatus === '已补课完成';
                          const badgeCls =
                            item.status === '已完课'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : isMakeupDone
                                ? 'bg-violet-50 text-violet-700 border-violet-200'
                                : item.status === '到课未完课'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200';
                          const text =
                            item.status === '已完课'
                              ? '完课'
                              : isMakeupDone
                                ? '已补'
                                : item.status === '到课未完课'
                                  ? `${item.completed}/${item.expected}`
                                  : '缺勤';
                          return (
                            <td key={wk} className="py-1.5 px-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => onOpenStudentDrawer(s.student_id, wk)}
                                title={`${s.student_name} · ${item.shortLabel}：${item.status}（${item.completed}/${item.expected}节）${
                                  item.missingCourses ? ` · 缺：${item.missingCourses}` : ''
                                }`}
                                className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer whitespace-nowrap ${badgeCls}`}
                              >
                                {text}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : viewMode === 'table' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {colConfigOpen && (
            <div className="px-4 py-3 bg-blue-50/50 border-b border-blue-200/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800">明细表字段自定义</span>
                  <span className="text-slate-500">勾选控制显示/隐藏，点击 ← → 调整列顺序（自动保存）</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={showAllTableCols}
                    className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-md cursor-pointer"
                  >
                    全部显示
                  </button>
                  <button
                    type="button"
                    onClick={resetTableCols}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    恢复默认
                  </button>
                  <button
                    type="button"
                    onClick={() => setColConfigOpen(false)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    收起
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tableCols.map((item, idx) => {
                  const def = TABLE_COLUMNS_DEF.find((d) => d.id === item.id);
                  if (!def) return null;
                  return (
                    <div
                      key={item.id}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs ${
                        item.visible
                          ? 'bg-white border-blue-200 text-slate-800 shadow-2xs'
                          : 'bg-slate-100/80 border-slate-200 text-slate-400'
                      }`}
                    >
                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={item.visible}
                          onChange={() => toggleTableCol(item.id)}
                          className="accent-blue-600 cursor-pointer"
                        />
                        <span className="font-medium">{def.label}</span>
                      </label>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveTableCol(item.id, -1)}
                        title="左移一列"
                        className="ml-1 px-1 text-[11px] text-slate-400 hover:text-blue-600 disabled:opacity-30 cursor-pointer"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        disabled={idx === tableCols.length - 1}
                        onClick={() => moveTableCol(item.id, 1)}
                        title="右移一列"
                        className="px-1 text-[11px] text-slate-400 hover:text-blue-600 disabled:opacity-30 cursor-pointer"
                      >
                        →
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-600">
              默认按 ★ 重点关注 → 综合风险等级（完课 + OJ）由高到低优先展示
            </span>
            <div className="flex flex-wrap items-center gap-4 text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-rose-100 border border-rose-300 inline-block" />
                未到课
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-amber-100 border border-amber-300 inline-block" />
                到课未完课
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-emerald-100 border border-emerald-300 inline-block" />
                已完课（自动无需跟进）
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  {visibleTableCols.map((col) => (
                    <th key={col.id} className={`py-3 px-3 whitespace-nowrap ${col.thClass || ''}`}>
                      {col.id === 'status'
                        ? isMultiWeekMode
                          ? '周期状态 & 多周轨迹'
                          : '本周状态'
                        : col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className={`divide-y divide-slate-200/70 text-xs ${denseTable ? '[&_td]:!py-1.5' : ''}`}>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={visibleTableCols.length} className="py-12 text-center text-slate-500">
                      当前筛选条件下无匹配学员，可尝试点击“重置”查看全部记录。
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => {
                    const stStyle = STATUS_COLORS[s.weekly_status];
                    const hasOjNote = Boolean(store.ojNotes[s.student_id]?.remark);
                    const riskInfo = studentRiskMap.get(s.key);
                    const isFocused = Boolean(riskInfo?.focused);
                    const riskMeta = riskInfo ? RISK_META[riskInfo.risk_level] : RISK_META['低风险'];

                    const renderCell = (colId: TableColId) => {
                      switch (colId) {
                        case 'focus':
                          return (
                            <td key={colId} className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  store.updateStudentOjNote(s.student_id, { focused: !isFocused })
                                }
                                title={isFocused ? '取消重点关注（取消置顶）' : '标记重点关注（置顶最高优先级）'}
                                className="p-1 text-slate-400 hover:text-amber-500 cursor-pointer"
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    isFocused ? 'fill-amber-400 text-amber-500' : ''
                                  }`}
                                />
                              </button>
                            </td>
                          );
                        case 'risk':
                          return (
                            <td key={colId} className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border font-mono tabular-nums ${riskMeta.badge}`}
                                title={riskInfo?.risk_reasons.join(' · ') || ''}
                              >
                                <i className={`w-1.5 h-1.5 rounded-full ${riskMeta.dot}`} />
                                {riskMeta.label} {riskInfo?.risk_score ?? 0}
                              </span>
                            </td>
                          );
                        case 'class_id':
                          return (
                            <td key={colId} className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                              {s.class_id}
                            </td>
                          );
                        case 'student_id':
                          return (
                            <td key={colId} className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {s.student_id}
                            </td>
                          );
                        case 'student_name':
                          return (
                            <td key={colId} className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onOpenStudentDrawer(s.student_id, s.week_key)}
                                className="hover:text-blue-600 transition-colors cursor-pointer text-left"
                              >
                                {s.student_name}
                              </button>
                              {hasOjNote && (
                                <span className="ml-1.5 text-[11px] font-normal text-blue-600">· 有OJ备注</span>
                              )}
                            </td>
                          );
                        case 'status':
                          return (
                            <td key={colId} className="py-2.5 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span className={`inline-flex items-center gap-1.5 font-semibold ${stStyle.text}`}>
                                  <i className={`w-2 h-2 rounded-full ${stStyle.dot}`} />
                                  {s.weekly_status}
                                </span>
                                {isMultiWeekMode && (
                                  <span className="font-mono text-[11px] text-slate-500">
                                    ({s.completed_courses}/{s.expected_courses}节)
                                  </span>
                                )}
                              </div>
                              {isMultiWeekMode && s.weekBreakdown.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1 max-w-[260px]">
                                  {s.weekBreakdown.map((wb) => {
                                    const isMakeup = wb.status !== '已完课' && wb.followUpStatus === '已补课完成';
                                    const cls =
                                      wb.status === '已完课'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : isMakeup
                                          ? 'bg-violet-50 text-violet-700 border-violet-200'
                                          : wb.status === '到课未完课'
                                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                                            : 'bg-rose-50 text-rose-700 border-rose-200';
                                    const shortStatus =
                                      wb.status === '已完课'
                                        ? '完课'
                                        : isMakeup
                                          ? '已补'
                                          : wb.status === '到课未完课'
                                            ? `${wb.completed}/${wb.expected}`
                                            : '缺勤';
                                    return (
                                      <button
                                        key={wb.weekKey}
                                        type="button"
                                        onClick={() => onOpenStudentDrawer(s.student_id, wb.weekKey)}
                                        title={`${wb.shortLabel}：${wb.status}（${wb.completed}/${wb.expected}节）${wb.missingCourses ? ` · 缺：${wb.missingCourses}` : ''}`}
                                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${cls} hover:opacity-85 cursor-pointer`}
                                      >
                                        {wb.weekKey.slice(5).replace('-', '/')} {shortStatus}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              {s.missing_parts && s.weekly_status !== '已完课' && (
                                <div className="text-[11px] text-slate-500 truncate max-w-[170px]" title={s.missing_parts}>
                                  缺：{s.missing_parts}
                                </div>
                              )}
                            </td>
                          );
                        case 'overall_rate':
                          return (
                            <td key={colId} className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {s.overall_completion_rate ? `${s.overall_completion_rate.toFixed(1)}%` : '—'}
                            </td>
                          );
                        case 'missing_parts':
                          return (
                            <td key={colId} className="py-2.5 px-3 text-slate-600 max-w-[200px]">
                              <div className="truncate" title={s.missing_parts || s.missing_courses || ''}>
                                {s.missing_parts || s.missing_courses || '—'}
                              </div>
                            </td>
                          );
                        case 'watch_minutes':
                          return (
                            <td key={colId} className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {s.total_watch_minutes} min
                            </td>
                          );
                        case 'live_recorded':
                          return (
                            <td key={colId} className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              直播 {s.live_minutes}m / 录播 {s.recorded_minutes}m
                            </td>
                          );
                        case 'evidence':
                          return (
                            <td key={colId} className="py-2.5 px-3 text-slate-600 max-w-[220px]">
                              <div className="truncate" title={s.attendance_evidence || ''}>
                                {s.attendance_evidence || '—'}
                              </div>
                            </td>
                          );
                        case 'follow_up':
                          return (
                            <td key={colId} className="py-2.5 px-4 whitespace-nowrap">
                              <select
                                value={s.follow_up_status}
                                onChange={(e) => {
                                  const next = e.target.value as FollowUpStatus;
                                  if (next === '已安排补课' && s.follow_up_status !== '已安排补课') {
                                    onRequestMakeupSchedule({
                                      fKey: s.key,
                                      studentId: s.student_id,
                                      studentName: s.student_name,
                                      classId: s.class_id,
                                      weekKey: s.week_key,
                                      existingRemark: s.course_remark,
                                    });
                                    return;
                                  }
                                  store.setCourseFollowUp(s.key, next);
                                }}
                                aria-label={`${s.student_name} 跟进状态`}
                                className={`h-8 px-2 text-xs border rounded-md focus:outline-none focus:border-blue-500 ${
                                  FOLLOW_UP_SELECT_TONES[s.follow_up_status]
                                }`}
                              >
                                {FOLLOW_UP_DEFS.map((f) => (
                                  <option key={f.name} value={f.name}>
                                    {f.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                          );
                        case 'reason_tags':
                          return (
                            <td key={colId} className="py-2.5 px-4">
                              <div className="flex flex-wrap items-center gap-1 max-w-[220px]">
                                {store.pinnedStudentReasons[s.student_id]?.enabled && (
                                  <span
                                    title="已开启长期固定原因保留（跨周自动继承）"
                                    className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-bold rounded bg-blue-50 text-blue-700 border border-blue-200"
                                  >
                                    固定保留
                                  </span>
                                )}
                                {s.reason_tags.length > 0 ? (
                                  s.reason_tags.map((tag) => (
                                    <button
                                      key={tag}
                                      type="button"
                                      onClick={() => {
                                        const pin = store.pinnedStudentReasons[s.student_id];
                                        if (pin?.enabled && pin.tags.includes(tag)) {
                                          store.updateStudentPinnedReason(s.student_id, {
                                            tags: pin.tags.filter((x) => x !== tag),
                                          });
                                        }
                                        if ((store.reasonTags[s.key] || []).includes(tag)) {
                                          store.toggleCourseReasonTag(s.key, tag);
                                        }
                                      }}
                                      title="点击移除该原因标签"
                                      className="text-[11px] font-medium text-slate-700 hover:text-rose-600 bg-white/90 border border-slate-200/80 px-1.5 py-0.5 rounded cursor-pointer"
                                    >
                                      {tag} ×
                                    </button>
                                  ))
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                                <select
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value) store.toggleCourseReasonTag(s.key, e.target.value);
                                  }}
                                  aria-label="添加原因标签"
                                  className="h-6 px-1 text-[11px] text-blue-600 bg-white/70 border border-dashed border-slate-300 rounded hover:border-blue-400 cursor-pointer"
                                >
                                  <option value="">+ 标签</option>
                                  {store.allReasonTags
                                    .filter((t) => !s.reason_tags.includes(t.name))
                                    .map((t) => (
                                      <option key={t.name} value={t.name}>
                                        {t.name}
                                      </option>
                                    ))}
                                </select>
                              </div>
                            </td>
                          );
                        case 'remark':
                          return (
                            <td key={colId} className="py-2.5 px-4">
                              <input
                                type="text"
                                value={s.course_remark}
                                onChange={(e) => store.setCourseRemark(s.key, e.target.value)}
                                placeholder="记录补课约定、请假原因或家长沟通要点..."
                                className="w-full h-8 px-2.5 text-xs bg-white/85 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors"
                              />
                            </td>
                          );
                        case 'actions':
                          return (
                            <td key={colId} className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onOpenStudentDrawer(s.student_id, s.week_key)}
                                className="px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-white/80 rounded-md transition-colors cursor-pointer"
                              >
                                360°详情
                              </button>
                            </td>
                          );
                      }
                    };

                    return (
                      <tr key={s.key} className={`${stStyle.row} transition-colors`}>
                        {visibleTableCols.map((col) => renderCell(col.id))}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-label="跟进状态看板">
          {FOLLOW_UP_DEFS.map((col) => {
            const items = filteredStudents.filter((s) => s.follow_up_status === col.name);
            const isNoFollowCol = col.name === '无需跟进';
            return (
              <div
                key={col.name}
                className={`bg-white border border-slate-200 rounded-xl flex flex-col ${
                  isNoFollowCol ? 'md:col-span-2 xl:col-span-3' : ''
                }`}
              >
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <span className="text-sm font-semibold text-slate-900">{col.name}</span>
                    <span className="ml-2 text-xs text-slate-400">{col.desc}</span>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-600">
                    {items.length} 人
                  </span>
                </div>
                <div
                  className={`p-3 max-h-[520px] overflow-y-auto ${
                    isNoFollowCol
                      ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5'
                      : 'space-y-2.5'
                  }`}
                >
                  {items.length === 0 ? (
                    <div className={`py-8 text-center text-xs text-slate-400 ${isNoFollowCol ? 'col-span-full' : ''}`}>
                      暂无学员
                    </div>
                  ) : (
                    items.map((s) => {
                      const riskInfo = studentRiskMap.get(s.key);
                      const isFocused = Boolean(riskInfo?.focused);
                      const riskMeta = riskInfo ? RISK_META[riskInfo.risk_level] : RISK_META['低风险'];
                      return (
                      <div
                        key={s.key}
                        className={`p-3 border rounded-lg space-y-2 ${STATUS_COLORS[s.weekly_status].card}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={() =>
                                store.updateStudentOjNote(s.student_id, { focused: !isFocused })
                              }
                              title={isFocused ? '取消重点关注' : '标记重点关注（置顶）'}
                              className="text-slate-400 hover:text-amber-500 cursor-pointer shrink-0"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isFocused ? 'fill-amber-400 text-amber-500' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenStudentDrawer(s.student_id, s.week_key)}
                              className="text-xs font-semibold text-slate-900 hover:text-blue-600 cursor-pointer truncate"
                            >
                              {s.student_name}
                              <span className="ml-1.5 font-mono font-normal text-slate-500">
                                {s.student_id}
                              </span>
                            </button>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded border shrink-0 font-mono tabular-nums ${riskMeta.badge}`}
                            title={riskInfo?.risk_reasons.join(' · ') || ''}
                          >
                            {riskMeta.label} {riskInfo?.risk_score ?? 0}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
                          <span className="truncate">
                            {s.class_id}
                            {s.reason_tags.length > 0 && ` · ${s.reason_tags.join(' / ')}`}
                          </span>
                          <span className={`font-semibold shrink-0 ${STATUS_COLORS[s.weekly_status].text}`}>
                            {s.weekly_status}
                          </span>
                        </div>
                        {s.course_remark && (
                          <div className="text-xs text-slate-700 bg-white border border-slate-200/70 rounded px-2 py-1.5">
                            {s.course_remark}
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-1">
                          <select
                            value={s.follow_up_status}
                            onChange={(e) => {
                              const next = e.target.value as FollowUpStatus;
                              if (next === '已安排补课' && s.follow_up_status !== '已安排补课') {
                                onRequestMakeupSchedule({
                                  fKey: s.key,
                                  studentId: s.student_id,
                                  studentName: s.student_name,
                                  classId: s.class_id,
                                  weekKey: s.week_key,
                                  existingRemark: s.course_remark,
                                });
                                return;
                              }
                              store.setCourseFollowUp(s.key, next);
                            }}
                            className="h-7 px-2 text-[11px] bg-white border border-slate-200 rounded text-slate-700"
                          >
                            {FOLLOW_UP_DEFS.map((f) => (
                              <option key={f.name} value={f.name}>
                                移至：{f.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => onOpenStudentDrawer(s.student_id, s.week_key)}
                            className="text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
                          >
                            编辑备注
                          </button>
                        </div>
                      </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
