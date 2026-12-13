import { useEffect, useMemo, useRef, useState } from 'react';
import type * as echarts from 'echarts';
import {
  AlertTriangle,
  CalendarClock,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FolderPlus,
  ImageDown,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Table2,
  Target,
  UserX,
  X,
} from 'lucide-react';
import {
  EXAM_PREP_DEFS,
  type ExamPrepStatus,
  type RiskLevel,
  type StudentExamSummary,
} from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import { escapeHtml, RISK_META } from '../utils/analytics';
import { computeExamScope, exportExamXlsx } from '../utils/examAnalytics';
import { downloadExamTemplateXlsx, exportAllDataXlsx } from '../utils/parsers';
import { exportElementAsPng } from '../utils/exportImage';
import { ExamSources } from './ExamSources';
import { EChartBox } from './EChartBox';

interface ExamTrainingViewProps {
  store: DashboardStore;
  onOpenExamStudentDrawer: (studentId: string, project?: string) => void;
  onOpenExamUploadModal: (initialLevel?: string, syncTid?: string) => void;
  onOpenDataHub: () => void;
}

type ExamSubTab = 'students' | 'bottlenecks' | 'audit';

function getExamRowTone(s: StudentExamSummary): string {
  if (s.prepStatus === '已过级/完赛' || (s.prepStatus === '模拟达标' && s.followUpUrgency !== 'overdue')) {
    return 'bg-emerald-50/45 hover:bg-emerald-100/55';
  }
  if (
    s.followUpUrgency === 'overdue' ||
    s.prepStatus === '待重点干预' ||
    s.examRiskLevel === '极高风险'
  ) {
    return 'bg-rose-50/75 hover:bg-rose-100/75';
  }
  if (
    s.followUpUrgency === 'today' ||
    s.examRiskLevel === '高风险' ||
    s.examRiskLevel === '中风险'
  ) {
    return 'bg-amber-50/65 hover:bg-amber-100/70';
  }
  return 'bg-white hover:bg-slate-50';
}

export function ExamTrainingView({
  store,
  onOpenExamStudentDrawer,
  onOpenExamUploadModal,
  onOpenDataHub,
}: ExamTrainingViewProps) {
  const [activeTab, setActiveTab] = useState<ExamSubTab>('students');
  const [levelFilter, setLevelFilter] = useState<string>('all'); // 'all' | '__unassigned__' | levelName
  const [classFilter, setClassFilter] = useState<string>('all');
  const [prepFilter, setPrepFilter] = useState<'all' | ExamPrepStatus>('all');
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all');
  const [onlyDueFollow, setOnlyDueFollow] = useState<boolean>(false);
  const [onlyFocused, setOnlyFocused] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [bottleneckLevelOverride, setBottleneckLevelOverride] = useState<string>('');
  const [addingLevel, setAddingLevel] = useState<boolean>(false);
  const [newLevelName, setNewLevelName] = useState<string>('');
  const [exportingImg, setExportingImg] = useState<boolean>(false);
  const captureRef = useRef<HTMLDivElement | null>(null);

  const { levelStats } = store.examAnalytics;
  const project = levelFilter === 'all' || levelFilter === '__unassigned__' ? '' : levelFilter;
  const [selectedSource, setSelectedSource] = useState('');
  const sourceId = store.examSheets.find(sh => sh.id === selectedSource && sh.levelName === project)?.id || '';
  useEffect(() => { if (selectedSource && !sourceId) setSelectedSource(''); }, [selectedSource, sourceId]);
  const scope = useMemo(() => project
    ? computeExamScope(store.anchoredRoster, store.examSheets, store.examProfiles, store.ojNotes, store.allExamLevels, project, sourceId)
    : store.examAnalytics,
    [project, sourceId, store.examAnalytics, store.anchoredRoster, store.examSheets, store.examProfiles, store.ojNotes, store.allExamLevels]);
  const { students, outOfRosterAccounts, meta } = scope;
  const overview = useMemo(() => new Map(store.examAnalytics.students.map(s => [s.student_id, s])), [store.examAnalytics]);


  const classes = useMemo(() => {
    const set = new Set(students.map((s) => s.class_id));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
  }, [students]);

  useEffect(() => {
    if (classFilter !== 'all' && classes.length > 0 && !classes.includes(classFilter)) {
      setClassFilter('all');
    }
  }, [classFilter, classes]);

  useEffect(() => {
    if (
      levelFilter !== 'all' &&
      levelFilter !== '__unassigned__' &&
      !store.allExamLevels.some(l => l.name === levelFilter) && !levelStats.some((lv) => lv.levelName === levelFilter)
    ) {
      setLevelFilter('all');
    }
  }, [levelFilter, levelStats, store.allExamLevels]);

  const unassignedCount = useMemo(
    () => store.examAnalytics.students.filter((s) => !s.primaryLevel).length,
    [store.examAnalytics]
  );

  // Scope students by class + level filter for charts and table
  const scopedStudents = useMemo(() => {
    return students.filter((s) => {
      if (classFilter !== 'all' && s.class_id !== classFilter) return false;
      if (levelFilter === '__unassigned__') return !s.primaryLevel;
      if (levelFilter !== 'all') {
        return s.primaryLevel === levelFilter || s.allMatchedLevels.includes(levelFilter);
      }
      return true;
    });
  }, [students, classFilter, levelFilter]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedStudents.filter((s) => {
      if (prepFilter !== 'all' && s.prepStatus !== prepFilter) return false;
      if (riskFilter !== 'all' && s.examRiskLevel !== riskFilter) return false;
      if (onlyDueFollow && s.followUpUrgency !== 'overdue' && s.followUpUrgency !== 'today') {
        return false;
      }
      if (onlyFocused && !s.focused) return false;
      if (q) {
        const hay = `${s.student_id} ${s.student_name} ${s.class_id} ${s.primaryLevel} ${s.allMatchedLevels.join(' ')} ${s.latestLog?.content || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedStudents, prepFilter, riskFilter, onlyDueFollow, onlyFocused, searchQuery]);

  // Chart 1: Level comparison (enrolled count + attainment rate %)
  const levelCompareOption = useMemo<echarts.EChartsOption>(() => {
    const names = levelStats.map((lv) => lv.levelName);
    const counts = levelStats.map((lv) => lv.assignedCount);
    const rates = levelStats.map((lv) => +(lv.attainmentRate * 100).toFixed(1));
    const avgRates = levelStats.map((lv) => +(lv.avgAcRate * 100).toFixed(1));

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [params];
          const first = list[0] as { dataIndex?: number; name?: string } | undefined;
          const idx = first?.dataIndex ?? 0;
          const lv = levelStats[idx];
          if (!lv) return '';
          return `
            <div style="font-weight:600;margin-bottom:4px">${escapeHtml(lv.levelName)}</div>
            <div>覆盖学员：<b>${lv.assignedCount} 人</b>（主备考 ${lv.primaryCount} 人）</div>
            <div>已达标人数：<b>${lv.attainedCount} 人</b>（达标率 ${(lv.attainmentRate * 100).toFixed(1)}%）</div>
            <div>平均刷题率：<b>${(lv.avgAcRate * 100).toFixed(1)}%</b>（目标线 ${(lv.targetRate * 100).toFixed(0)}%）</div>
            <div>高风险 / 待跟进：<b>${lv.urgentRiskCount} / ${lv.overdueFollowCount} 人</b></div>
            <div style="color:#64748B;font-size:11px;margin-top:3px">点击柱体切换筛选该等级</div>
          `;
        },
      },
      legend: {
        bottom: 0,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: '#475569', fontSize: 11 },
      },
      grid: { top: 24, left: 40, right: 42, bottom: 38 },
      xAxis: {
        type: 'category',
        data: names,
        axisLabel: { color: '#475569', fontSize: 11 },
        axisLine: { lineStyle: { color: '#CBD5E1' } },
      },
      yAxis: [
        {
          type: 'value',
          name: '人数',
          minInterval: 1,
          nameTextStyle: { color: '#64748B', fontSize: 11 },
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { color: '#64748B', fontSize: 11 },
        },
        {
          type: 'value',
          name: '比率(%)',
          min: 0,
          max: 100,
          nameTextStyle: { color: '#64748B', fontSize: 11 },
          splitLine: { show: false },
          axisLabel: { color: '#64748B', fontSize: 11, formatter: '{value}%' },
        },
      ],
      series: [
        {
          name: '备考人数',
          type: 'bar',
          barMaxWidth: 28,
          data: counts.map((val, i) => ({
            value: val,
            itemStyle: {
              color:
                levelFilter === 'all' || levelFilter === names[i] ? '#2563EB' : '#CBD5E1',
              borderRadius: [4, 4, 0, 0],
            },
          })),
        },
        {
          name: '达标率(%)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 7,
          itemStyle: { color: '#16A34A' },
          lineStyle: { width: 2.5, color: '#16A34A' },
          data: rates,
        },
        {
          name: '平均刷题率(%)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 6,
          itemStyle: { color: '#D97706' },
          lineStyle: { width: 2, type: 'dashed', color: '#D97706' },
          data: avgRates,
        },
      ],
    };
  }, [levelStats, levelFilter]);

  // Chart 2: Prep Status Composition Donut
  const prepDonutOption = useMemo<echarts.EChartsOption>(() => {
    const counts = EXAM_PREP_DEFS.map((def) => ({
      name: def.name,
      value: scopedStudents.filter((s) => s.prepStatus === def.name).length,
      itemStyle: { color: def.color },
    })).filter((item) => item.value > 0);

    const attainedInScope = scopedStudents.filter((s) => s.isAttained).length;
    const rate = scopedStudents.length > 0 ? (attainedInScope / scopedStudents.length) * 100 : 0;

    return {
      tooltip: {
        trigger: 'item',
        formatter: '{b}: {c} 人 ({d}%)',
      },
      legend: {
        bottom: 0,
        itemWidth: 9,
        itemHeight: 9,
        textStyle: { color: '#475569', fontSize: 11 },
      },
      series: [
        {
          name: '备考状态',
          type: 'pie',
          radius: ['52%', '74%'],
          center: ['50%', '42%'],
          itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
          label: { show: false },
          data: counts.length
            ? counts
            : [{ name: '暂无数据', value: 1, itemStyle: { color: '#E2E8F0' } }],
        },
      ],
      graphic: [
        {
          type: 'text',
          left: 'center',
          top: '35%',
          style: {
            text: `${rate.toFixed(0)}%`,
            fill: '#0F172A',
            fontSize: 20,
            fontWeight: 700,
            fontFamily: 'JetBrains Mono, monospace',
          },
        },
        {
          type: 'text',
          left: 'center',
          top: '47%',
          style: {
            text: '范围达标率',
            fill: '#64748B',
            fontSize: 11,
          },
        },
      ],
    };
  }, [scopedStudents]);

  // Determine which level's bottleneck problems to display in Chart 3
  const detailedLevels = useMemo(
    () => scope.levelStats.filter((lv) => lv.problemBottlenecks.length > 0),
    [scope]
  );

  const activeBottleneckLevel = useMemo(() => {
    if (levelFilter !== 'all' && levelFilter !== '__unassigned__') {
      const match = detailedLevels.find((lv) => lv.levelName === levelFilter);
      if (match) return match;
    }
    if (bottleneckLevelOverride) {
      const match = detailedLevels.find((lv) => lv.levelName === bottleneckLevelOverride);
      if (match) return match;
    }
    return detailedLevels[0] || null;
  }, [levelFilter, bottleneckLevelOverride, detailedLevels]);

  const bottleneckOption = useMemo<echarts.EChartsOption>(() => {
    if (!activeBottleneckLevel) {
      return {
        title: {
          text: '导入逐题明细表后自动生成卡点题排行',
          left: 'center',
          top: 'middle',
          textStyle: { color: '#94A3B8', fontSize: 12, fontWeight: 400 },
        },
      };
    }

    const topProblems = activeBottleneckLevel.problemBottlenecks.slice(0, 8).reverse();
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [params];
          const first = list[0] as { dataIndex?: number } | undefined;
          const p = topProblems[first?.dataIndex ?? 0];
          if (!p) return '';
          return `
            <div style="font-weight:600;margin-bottom:4px">${escapeHtml(p.problemId)} · ${escapeHtml(p.problemTitle)}</div>
            <div>所属题单：${escapeHtml(p.sheetName)}</div>
            <div>AC：<b>${p.ac}/${p.rosterCount}</b>（${(p.acRate * 100).toFixed(1)}%）</div>
            <div>卡点失分：部分分 <b>${p.partial}</b> 人 · 0分尝试 <b>${p.zero}</b> 人 · 未交 ${p.none} 人</div>
          `;
        },
      },
      grid: { top: 14, left: 68, right: 36, bottom: 26 },
      xAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: '#64748B', fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      yAxis: {
        type: 'category',
        data: topProblems.map((p) => p.problemId),
        axisLabel: { color: '#334155', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
        axisLine: { lineStyle: { color: '#CBD5E1' } },
      },
      series: [
        {
          name: 'AC率(%)',
          type: 'bar',
          barMaxWidth: 16,
          data: topProblems.map((p) => ({
            value: +(p.acRate * 100).toFixed(1),
            itemStyle: {
              color:
                p.acRate < 0.45 ? '#DC2626' : p.acRate < 0.7 ? '#D97706' : '#2563EB',
              borderRadius: [0, 4, 4, 0],
            },
          })),
          label: {
            show: true,
            position: 'right',
            formatter: '{c}%',
            color: '#475569',
            fontSize: 10,
          },
        },
      ],
    };
  }, [activeBottleneckLevel]);

  const allBottlenecksFlat = useMemo(() => {
    const rows: {
      levelName: string;
      sheetName: string;
      problemId: string;
      problemTitle: string;
      ac: number;
      partial: number;
      zero: number;
      none: number;
      rosterCount: number;
      acRate: number;
      stuckCount: number;
    }[] = [];
    scope.levelStats.forEach((lv) => {
      if (levelFilter !== 'all' && levelFilter !== '__unassigned__' && lv.levelName !== levelFilter) {
        return;
      }
      lv.problemBottlenecks.forEach((p) => {
        rows.push({ levelName: lv.levelName, ...p });
      });
    });
    return rows.sort((a, b) => a.acRate - b.acRate || b.stuckCount - a.stuckCount);
  }, [scope, levelFilter]);

  const hasFilters =
    levelFilter !== 'all' ||
    classFilter !== 'all' ||
    prepFilter !== 'all' ||
    riskFilter !== 'all' ||
    onlyDueFollow ||
    onlyFocused ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setLevelFilter('all');
    setClassFilter('all');
    setPrepFilter('all');
    setRiskFilter('all');
    setOnlyDueFollow(false);
    setOnlyFocused(false);
    setSearchQuery('');
  };

  const handleExportPng = async () => {
    if (!captureRef.current || exportingImg) return;
    setExportingImg(true);
    try {
      const tag = levelFilter === 'all' ? '全等级' : levelFilter;
      await exportElementAsPng(captureRef.current, `比赛考级训练看板_${tag}`);
      store.showToast('比赛考级看板高清长图已导出');
    } catch (err) {
      store.showToast(err instanceof Error ? err.message : '导出图片失败');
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

  // Empty State when no completion roster exists yet
  if (!store.anchoredRoster.length) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-20 text-center">
        <div className="bg-white border border-slate-200 rounded-xl p-10 space-y-5">
          <div className="w-12 h-12 mx-auto rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Target className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">比赛考级题单追踪与单人跟进</h1>
            <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
              为确保统计口径严格一致，系统以「课程完课表」中的学生 ID 作为唯一学员名册基准。
              请先导入完课表格，或一键载入含多等级考级题单的示例数据进行体验。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onOpenDataHub}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              上传课程完课表
            </button>
            <button
              type="button"
              onClick={store.loadSampleData}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-blue-600" />
              载入完整示例数据
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={captureRef} className="max-w-[1440px] mx-auto px-6 py-5 space-y-5">
      {/* Page Header */}
      <div className="page-hero flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="hero-eyebrow">CONTEST & GRADING SPRINT</span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">比赛考级题单追踪</h1>
          <p className="text-xs text-slate-500 mt-1">
            完课表基准 {store.anchoredRoster.length} 人 · 已导入 {store.examSheets.length} 份等级题单 · 覆盖{' '}
            {levelStats.length} 个考级/比赛等级
            {meta.outOfRosterCount > 0 && ` · 表外账号已隔离 ${meta.outOfRosterCount} 条`}
          </p>
        </div>

        <div data-export-ignore="true" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenExamUploadModal(
                levelFilter !== 'all' && levelFilter !== '__unassigned__' ? levelFilter : undefined
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            上传 / 管理等级题单
          </button>

          <button
            type="button"
            onClick={() => {
              downloadExamTemplateXlsx('summary', store.anchoredRoster);
              store.showToast('已下载比赛考级汇总导入模板（含多比赛示例）');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            汇总模板
          </button>

          <button
            type="button"
            onClick={() => {
              downloadExamTemplateXlsx('detailed', store.anchoredRoster);
              store.showToast('已下载比赛考级逐题明细模板');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            逐题模板
          </button>

          <button
            type="button"
            disabled={exportingImg}
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImageDown className="w-3.5 h-3.5" />
            {exportingImg ? '导出中...' : '导出图片'}
          </button>

          <button
            type="button"
            onClick={() => {
              exportExamXlsx(scope, project);
              store.showToast('比赛考级单人备考台账 Excel 已导出');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出考级 Excel
          </button>

          <button
            type="button"
            onClick={handleExportAllExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            导出全部数据 Excel
          </button>
        </div>
      </div>

      <ExamSources store={store} project={project} sourceId={sourceId}
        onProject={setLevelFilter} onSource={setSelectedSource} onOpen={onOpenExamUploadModal} />

      {meta.sheetCount === 0 && (
        <div className="bg-white border border-blue-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-900">
              尚未导入比赛考级题单表格（当前完课表名册共 {store.anchoredRoster.length} 名学员）
            </h2>
            <p className="text-xs text-slate-600">
              您可以批量上传不同等级的核桃 OJ 逐题表或通用进度表，也可以绑定核桃 OJ 链接同步，或先在下方台账为每位学员单独设定主备考等级与跟进计划。
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenExamUploadModal(project || undefined)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              批量上传考级表格
            </button>
          </div>
        </div>
      )}

      {/* Diagnostic Banner when exam sheets imported but 0 students matched by ID */}
      {meta.sheetCount > 0 && meta.enrolledCount === 0 && meta.outOfRosterCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <div className="space-y-1">
            <div className="font-bold text-amber-950">
              已导入 {meta.sheetCount} 份考级题单，但与完课表的学生 ID 匹配数为 0
            </div>
            <div className="text-amber-800">
              完课表学生 ID 示例：<span className="font-mono font-semibold">{students.slice(0, 3).map((s) => s.student_id).join('、')}</span>
              {' · '}
              考级表 ID 示例：<span className="font-mono font-semibold">{outOfRosterAccounts.slice(0, 3).map((a) => a.uid).join('、')}</span>
              。请确认考级表与完课表使用同一套学生 ID。
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg cursor-pointer whitespace-nowrap"
          >
            查看表外账号审计 ({meta.outOfRosterCount})
          </button>
        </div>
      )}

      {/* 6-Column KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">{project ? '当前范围学员' : '已分配备考学员'}</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {meta.enrolledCount}
            <span className="text-sm font-normal text-slate-400"> / {store.anchoredRoster.length}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {project ? project : `未分配等级 ${unassignedCount} 人`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">{project ? '当前项目达标率' : '主等级刷题达标率'}</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {(meta.attainmentRate * 100).toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            已达标 {meta.attainedCount} / {meta.enrolledCount} 人
          </div>
        </div>

        <button
          type="button"
          onClick={() => setRiskFilter((cur) => (cur === '极高风险' ? 'all' : '极高风险'))}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            riskFilter === '极高风险' || riskFilter === '高风险'
              ? 'border-rose-400 bg-rose-50/40'
              : 'border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>备考高风险预警</span>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-rose-600">
            {meta.highRiskCount}
            <span className="text-sm font-normal text-slate-400"> 人</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">极高 + 高风险学员</div>
        </button>

        <button
          type="button"
          onClick={() => setOnlyDueFollow((v) => !v)}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            onlyDueFollow
              ? 'border-amber-400 bg-amber-50/40'
              : 'border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>逾期 / 今日跟进</span>
            <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {meta.overdueOrTodayFollowCount}
            <span className="text-sm font-normal text-slate-400"> 人</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {onlyDueFollow ? '已筛选待跟进名单' : '点击一键筛选到期提醒'}
          </div>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>冲刺清单完成度</span>
            <ClipboardCheck className="w-3.5 h-3.5 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-blue-700">
            {(meta.sprintCompletionRate * 100).toFixed(0)}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            已完成 {meta.doneSprintTasks} / {meta.totalSprintTasks} 项
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">覆盖等级与题单</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {meta.activeLevelCount}
            <span className="text-sm font-normal text-slate-400"> 个等级</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">已导入 {meta.sheetCount} 份题单</div>
        </div>
      </div>

      {/* Level Switcher Strip */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500 mr-1 whitespace-nowrap">
          比赛项目：
        </span>

        <button
          type="button"
          onClick={() => setLevelFilter('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
            levelFilter === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          全部项目 ({store.anchoredRoster.length})
        </button>

        {levelStats.map((lv) => {
          const active = levelFilter === lv.levelName;
          return (
            <button
              key={lv.levelName}
              type="button"
              onClick={() => setLevelFilter(active ? 'all' : lv.levelName)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                active
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{lv.levelName}</span>
              <span className={`font-mono tabular-nums text-[11px] ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                {lv.assignedCount}人 · {(lv.attainmentRate * 100).toFixed(0)}%
              </span>
            </button>
          );
        })}

        {unassignedCount > 0 && (
          <button
            type="button"
            onClick={() =>
              setLevelFilter((cur) => (cur === '__unassigned__' ? 'all' : '__unassigned__'))
            }
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              levelFilter === '__unassigned__'
                ? 'bg-slate-700 text-white border-slate-700'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            未分配等级 ({unassignedCount})
          </button>
        )}

        <div data-export-ignore="true" className="ml-auto flex items-center gap-1.5">
          {addingLevel ? (
            <div className="inline-flex items-center gap-1.5">
              <input
                type="text"
                value={newLevelName}
                onChange={(e) => setNewLevelName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newLevelName.trim()) {
                    if (store.addCustomExamLevel(newLevelName.trim(), 0.8)) {
                      setNewLevelName('');
                      setAddingLevel(false);
                    }
                  }
                }}
                placeholder="如：NOC 复赛"
                className="h-7 px-2 text-xs bg-slate-50 border border-slate-300 rounded-md w-32 focus:bg-white focus:border-blue-500 focus:outline-none"
                autoFocus
              />
              <button
                type="button"
                onClick={() => {
                  if (newLevelName.trim() && store.addCustomExamLevel(newLevelName.trim(), 0.8)) {
                    setNewLevelName('');
                    setAddingLevel(false);
                  }
                }}
                className="px-2.5 h-7 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
              >
                添加
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingLevel(false);
                  setNewLevelName('');
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAddingLevel(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              新增自定义等级
            </button>
          )}
        </div>
      </div>

      {/* 3-Chart Visualization Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">各等级备考人数与达标率对比</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                点击柱体快速聚焦对应等级学员
              </p>
            </div>
          </div>
          <div className="flex-1 min-h-[240px]">
            {levelStats.length > 0 ? (
              <EChartBox
                option={levelCompareOption}
                height={240}
                onChartClick={(params) => {
                  const name = typeof params?.name === 'string' ? params.name : '';
                  if (name && levelStats.some((l) => l.levelName === name)) {
                    setLevelFilter((cur) => (cur === name ? 'all' : name));
                  }
                }}
              />
            ) : (
              <div className="h-[240px] flex items-center justify-center text-xs text-slate-400">
                导入等级题单后展示各等级达标对比
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-slate-900">备考状态构成</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">点击扇区筛选对应状态学员</p>
          </div>
          <div className="flex-1 min-h-[240px]">
            <EChartBox
              option={prepDonutOption}
              height={240}
              onChartClick={(params) => {
                const name = typeof params?.name === 'string' ? params.name : '';
                if (EXAM_PREP_DEFS.some((d) => d.name === name)) {
                  setPrepFilter((cur) =>
                    cur === (name as ExamPrepStatus) ? 'all' : (name as ExamPrepStatus)
                  );
                }
              }}
            />
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">卡点题 Top 8（最低 AC 率）</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {activeBottleneckLevel
                  ? `${activeBottleneckLevel.levelName} · 共 ${activeBottleneckLevel.problemBottlenecks.length} 题`
                  : '支持核桃 OJ 逐题明细表'}
              </p>
            </div>
            {detailedLevels.length > 1 &&
              (levelFilter === 'all' || levelFilter === '__unassigned__') && (
                <select
                  aria-label="切换卡点题等级"
                  value={activeBottleneckLevel?.levelName || ''}
                  onChange={(e) => setBottleneckLevelOverride(e.target.value)}
                  className="h-7 px-2 text-[11px] bg-slate-50 border border-slate-200 rounded-md text-slate-700 focus:border-blue-500 focus:outline-none"
                >
                  {detailedLevels.map((lv) => (
                    <option key={lv.levelName} value={lv.levelName}>
                      {lv.levelName}
                    </option>
                  ))}
                </select>
              )}
          </div>
          <div className="flex-1 min-h-[240px]">
            <EChartBox option={bottleneckOption} height={240} />
          </div>
        </div>
      </div>

      {/* Main Data Workspace Card */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Sub-tab & Filter Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setActiveTab('students')}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold pb-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'students'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                单人备考台账 ({filteredStudents.length})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('bottlenecks')}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold pb-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'bottlenecks'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                卡点题汇总 ({allBottlenecksFlat.length})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold pb-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'audit'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <UserX className="w-3.5 h-3.5" />
                表外账号审计 ({outOfRosterAccounts.length})
              </button>
            </div>

            {activeTab === 'students' && (
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                <span className="font-medium text-slate-600">
                  优先序：★ 重点关注 → 逾期/高风险降序
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-sm bg-rose-200 border border-rose-300" />
                  重点干预/逾期
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-sm bg-amber-200 border border-amber-300" />
                  中高风险/今日
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-sm bg-emerald-200 border border-emerald-300" />
                  达标/已过级
                </span>
              </div>
            )}
          </div>

          {activeTab === 'students' && (
            <div data-export-ignore="true" className="flex flex-wrap items-center gap-2.5 text-xs">
              <select
                aria-label="筛选班级"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">全部班级</option>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="筛选备考状态"
                value={prepFilter}
                onChange={(e) => setPrepFilter(e.target.value as 'all' | ExamPrepStatus)}
                className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">全部备考状态</option>
                {EXAM_PREP_DEFS.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="筛选风险等级"
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value as 'all' | RiskLevel)}
                className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">全部风险等级</option>
                <option value="极高风险">极高风险</option>
                <option value="高风险">高风险</option>
                <option value="中风险">中风险</option>
                <option value="低风险">低风险</option>
              </select>

              <label className="inline-flex items-center gap-1.5 px-2.5 h-8 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={onlyDueFollow}
                  onChange={(e) => setOnlyDueFollow(e.target.checked)}
                />
                仅看逾期/今日跟进
              </label>

              <label className="inline-flex items-center gap-1.5 px-2.5 h-8 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={onlyFocused}
                  onChange={(e) => setOnlyFocused(e.target.checked)}
                />
                只看 ★ 重点关注
              </label>

              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索姓名、ID、等级或跟进记录..."
                  className="w-full h-8 pl-8 pr-3 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-800 focus:outline-none"
                />
              </div>

              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 px-2.5 h-8 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  重置
                </button>
              )}
            </div>
          )}
        </div>

        {/* Tab 1: Individual Student Exam Ledger */}
        {activeTab === 'students' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 pl-4 pr-2 w-10 text-center">关注</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">备考风险</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">班级</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">学生 ID</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">姓名 / 关联等级</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">主备考等级</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap min-w-[150px]">{project ? '当前项目达标率' : '主等级刷题达标率'}</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">备考状态</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">目标考期 / 倒计时</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">下次跟进提醒</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap min-w-[180px]">冲刺清单 / 最新日志</th>
                  <th className="py-2.5 pl-2.5 pr-4 text-right whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-slate-400">
                      当前筛选条件下没有匹配的学员记录
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => {
                    const riskMeta = RISK_META[s.examRiskLevel];
                    const prepDef = EXAM_PREP_DEFS.find((d) => d.name === s.prepStatus);
                    const enrollment = overview.get(s.student_id) || s;
                    const extraLevels = enrollment.allMatchedLevels.filter((lv) => lv !== enrollment.primaryLevel);
                    return (
                      <tr key={s.student_id} className={`transition-colors ${getExamRowTone(s)}`}>
                        <td className="py-2.5 pl-4 pr-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              store.updateStudentOjNote(s.student_id, { focused: !s.focused })
                            }
                            title={s.focused ? '取消 ★ 重点关注' : '标记 ★ 重点关注（置顶优先展示）'}
                            className="p-1 text-slate-300 hover:text-amber-500 cursor-pointer"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                s.focused ? 'fill-amber-400 text-amber-500' : ''
                              }`}
                            />
                          </button>
                        </td>

                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border ${riskMeta.badge}`}
                            title={s.examRiskReasons.join(' · ')}
                          >
                            <i className={`w-1.5 h-1.5 rounded-full ${riskMeta.dot}`} />
                            {s.examRiskLevel}
                            <span className="font-mono tabular-nums opacity-80">
                              {s.examRiskScore}
                            </span>
                          </span>
                        </td>

                        <td className="py-2.5 px-2.5 text-slate-600 whitespace-nowrap">
                          {s.class_id}
                        </td>

                        <td className="py-2.5 px-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {s.student_id}
                        </td>

                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenExamStudentDrawer(s.student_id, project)}
                            className="font-semibold text-slate-900 hover:text-blue-600 cursor-pointer text-left"
                          >
                            {s.student_name}
                          </button>
                          {extraLevels.length > 0 && (
                            <div className="text-[11px] text-blue-700 mt-0.5">
                              兼报：{extraLevels.join('、')}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <select
                            aria-label={`${s.student_name}主备考等级`}
                            value={enrollment.isPrimaryManual ? enrollment.primaryLevel : ''}
                            onChange={(e) =>
                              store.updateStudentExamProfile(s.student_id, {
                                primaryLevel: e.target.value,
                              })
                            }
                            className="h-7 px-2 text-xs bg-white/90 border border-slate-200 rounded-md text-slate-800 font-medium focus:border-blue-500 focus:outline-none max-w-[132px]"
                          >
                            <option value="">
                              {enrollment.primaryLevel ? `${enrollment.primaryLevel}(自动)` : '未分配'}
                            </option>
                            {store.allExamLevels.map((lv) => (
                              <option key={lv.name} value={lv.name}>
                                {lv.name}
                              </option>
                            ))}
                          </select>
                          {enrollment.levelProgresses.length > 1 && (
                            <div className="mt-1 flex flex-wrap gap-1 max-w-[170px]">
                              {enrollment.levelProgresses.map((lp) => (
                                <button
                                  key={lp.levelName}
                                  type="button"
                                  onClick={() => onOpenExamStudentDrawer(s.student_id, lp.levelName)}
                                  className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                                    lp.isAttained
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-blue-50 border-blue-200 text-blue-700'
                                  }`}
                                  title={`${lp.levelName}：AC ${lp.solved}/${lp.totalProblems}`}
                                >
                                  {lp.levelName} {(lp.acRate * 100).toFixed(0)}%
                                </button>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-2.5">
                          {s.primaryProgress ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[11px]">
                                <span
                                  className={`font-semibold ${
                                    s.isAttained ? 'text-emerald-700' : 'text-slate-800'
                                  }`}
                                >
                                  {(s.acRate * 100).toFixed(0)}%
                                </span>
                                <span className="text-slate-500">
                                  {s.solved}/{s.totalProblems} 题
                                </span>
                              </div>
                              <div className="relative h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    s.isAttained
                                      ? 'bg-emerald-500'
                                      : s.acRate >= s.targetRate * 0.6
                                        ? 'bg-amber-500'
                                        : 'bg-rose-500'
                                  }`}
                                  style={{ width: `${Math.min(100, s.acRate * 100)}%` }}
                                />
                                <div
                                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900/75"
                                  style={{ left: `${Math.min(99, s.targetRate * 100)}%` }}
                                  title={`目标达标线 ${Math.round(s.targetRate * 100)}%`}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">暂无该等级题单</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <select
                            aria-label={`${s.student_name}备考状态`}
                            value={s.prepStatus}
                            onChange={(e) =>
                              store.updateStudentExamProfile(s.student_id, {
                                prepStatus: e.target.value as ExamPrepStatus,
                              })
                            }
                            className={`h-7 px-2 text-xs rounded-md border focus:outline-none focus:border-blue-500 ${
                              prepDef?.selectTone || 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            {EXAM_PREP_DEFS.map((d) => (
                              <option key={d.name} value={d.name}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                          {s.levelProgresses.length > 1 && (
                            <div className="mt-1 flex flex-wrap gap-1 max-w-[170px]">
                              {s.levelProgresses.map((lp) => (
                                <button
                                  key={lp.levelName}
                                  type="button"
                                  onClick={() => onOpenExamStudentDrawer(s.student_id, lp.levelName)}
                                  className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                                    lp.isAttained
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-blue-50 border-blue-200 text-blue-700'
                                  }`}
                                  title={`${lp.levelName}：AC ${lp.solved}/${lp.totalProblems}`}
                                >
                                  {lp.levelName} {(lp.acRate * 100).toFixed(0)}%
                                </button>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          {s.targetExamDate ? (
                            <div>
                              <div className="font-mono tabular-nums text-slate-700">
                                {s.targetExamDate}
                              </div>
                              {s.daysUntilExam !== null && (
                                <div
                                  className={`text-[11px] font-medium ${
                                    s.daysUntilExam <= 14 && !s.isAttained
                                      ? 'text-rose-700 font-semibold'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {s.daysUntilExam >= 0
                                    ? `剩 ${s.daysUntilExam} 天`
                                    : `已过 ${Math.abs(s.daysUntilExam)} 天`}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">未设考期</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <div className="space-y-0.5">
                            <input
                              type="date"
                              aria-label={`${s.student_name}下次跟进提醒日`}
                              value={s.nextFollowUpDate}
                              onChange={(e) =>
                                store.updateStudentExamProfile(s.student_id, {
                                  nextFollowUpDate: e.target.value,
                                })
                              }
                              className={`h-7 px-1.5 font-mono text-[11px] rounded-md border focus:outline-none focus:border-blue-500 ${
                                s.followUpUrgency === 'overdue'
                                  ? 'bg-rose-50 border-rose-300 text-rose-800 font-semibold'
                                  : s.followUpUrgency === 'today'
                                    ? 'bg-amber-50 border-amber-300 text-amber-800 font-semibold'
                                    : 'bg-white/90 border-slate-200 text-slate-700'
                              }`}
                            />
                            {s.followUpUrgency === 'overdue' && (
                              <div className="text-[10px] font-semibold text-rose-600">
                                已逾期需立即跟进
                              </div>
                            )}
                            {s.followUpUrgency === 'today' && (
                              <div className="text-[10px] font-semibold text-amber-700">
                                今日到期提醒
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-2.5 max-w-[240px]">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="font-mono tabular-nums font-semibold text-slate-700">
                              清单 {s.sprintDoneCount}/{s.sprintTotalCount}
                            </span>
                            {s.stuckProblems.filter((p) => p.status !== '未提交').length > 0 && (
                              <span className="text-amber-700">
                                卡点 {s.stuckProblems.filter((p) => p.status !== '未提交').length} 题
                              </span>
                            )}
                          </div>
                          {s.latestLog ? (
                            <div
                              className="text-[11px] text-slate-600 truncate mt-0.5"
                              title={`[${s.latestLog.tag}] ${s.latestLog.content}`}
                            >
                              <span className="font-medium text-blue-700">[{s.latestLog.tag}]</span>{' '}
                              {s.latestLog.content}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400 mt-0.5">暂无跟进日志</div>
                          )}
                        </td>

                        <td className="py-2.5 pl-2.5 pr-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenExamStudentDrawer(s.student_id, project)}
                            className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-md cursor-pointer"
                          >
                            单独跟进
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Level Bottleneck Problems Summary */}
        {activeTab === 'bottlenecks' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 pl-5 pr-3">所属等级</th>
                  <th className="py-2.5 px-3">题单名称</th>
                  <th className="py-2.5 px-3">题号 / 题目标题</th>
                  <th className="py-2.5 px-3 text-right">覆盖人数</th>
                  <th className="py-2.5 px-3 text-right">AC 人数</th>
                  <th className="py-2.5 px-3 text-right">部分分</th>
                  <th className="py-2.5 px-3 text-right">0分尝试</th>
                  <th className="py-2.5 px-3 text-right">未提交</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">AC 率</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allBottlenecksFlat.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      暂无逐题卡点统计（上传核桃 OJ 逐题明细表或同步 HTOJ 题单后自动生成）
                    </td>
                  </tr>
                ) : (
                  allBottlenecksFlat.map((row, idx) => (
                    <tr
                      key={`${row.levelName}_${row.sheetName}_${row.problemId}_${idx}`}
                      className="hover:bg-slate-50"
                    >
                      <td className="py-2.5 pl-5 pr-3 font-semibold text-slate-800 whitespace-nowrap">
                        {row.levelName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-[220px] truncate">
                        {row.sheetName}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-mono font-semibold text-slate-900">
                          {row.problemId}
                        </span>
                        {row.problemTitle !== row.problemId && (
                          <span className="ml-2 text-slate-600">{row.problemTitle}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {row.rosterCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                        {row.ac}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                        {row.partial}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">
                        {row.zero}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                        {row.none}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right font-mono tabular-nums font-semibold">
                        <span
                          className={
                            row.acRate < 0.45
                              ? 'text-rose-700'
                              : row.acRate < 0.7
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }
                        >
                          {(row.acRate * 100).toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Out-of-Roster Accounts Audit */}
        {activeTab === 'audit' && (
          <div>
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              以下账号出现在已上传的比赛考级表格中，但学生 ID 未出现在当前「课程完课表」名册中，因此已严格排除在所有达标率与人数统计之外。
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pl-5 pr-3">归属等级</th>
                    <th className="py-2.5 px-3">来源题单</th>
                    <th className="py-2.5 px-3">表外学生 ID</th>
                    <th className="py-2.5 px-3">表格姓名 / 昵称</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">AC / 总题数</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {outOfRosterAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400">
                        所有考级题单账号均已完美匹配完课表学员名册，无表外账号
                      </td>
                    </tr>
                  ) : (
                    outOfRosterAccounts.map((acc, idx) => (
                      <tr key={`${acc.uid}_${acc.sheetName}_${idx}`} className="hover:bg-slate-50">
                        <td className="py-2.5 pl-5 pr-3 font-medium text-slate-800">
                          {acc.levelName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{acc.sheetName}</td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                          {acc.uid}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{acc.name || '—'}</td>
                        <td className="py-2.5 pl-3 pr-5 text-right font-mono tabular-nums text-slate-600">
                          {acc.solved} / {acc.totalProblems}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
