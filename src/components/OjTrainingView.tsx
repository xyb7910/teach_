import { useEffect, useMemo, useRef, useState } from 'react';
import type * as echarts from 'echarts';
import {
  AlertOctagon,
  ArrowUpDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Grid3X3,
  ImageDown,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Star,
  Table2,
  Target,
  UserX,
} from 'lucide-react';
import {
  DEFAULT_HTOJ_URL,
  type QuadrantId,
  type RiskLevel,
} from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import { escapeHtml, QUADRANT_META, RISK_META } from '../utils/analytics';
import { exportAllDataXlsx, exportOjXlsx } from '../utils/parsers';
import { exportElementAsPng } from '../utils/exportImage';
import { EChartBox } from './EChartBox';

interface OjTrainingViewProps {
  store: DashboardStore;
  onOpenStudentDrawer: (studentId: string, weekKey?: string, highlightProblemIdx?: number) => void;
  onOpenProblemDrawer: (problemIdx: number) => void;
  onOpenLiveSync: () => void;
  onOpenDataHub: () => void;
}

type OjSubTab = 'students' | 'matrix' | 'problems' | 'cheat' | 'audit';
type SortKey = 'risk_score' | 'solved' | 'total' | 'completion_rate' | 'cheat_count' | 'student_id' | 'class_id';

const AC_BUCKETS = [
  { id: '0', label: '0 题', test: (n: number) => n === 0 },
  { id: '1-3', label: '1–3 题', test: (n: number) => n >= 1 && n <= 3 },
  { id: '4-6', label: '4–6 题', test: (n: number) => n >= 4 && n <= 6 },
  { id: '7-9', label: '7–9 题', test: (n: number) => n >= 7 && n <= 9 },
  { id: '10+', label: '10 题及以上', test: (n: number) => n >= 10 },
];

export function OjTrainingView({
  store,
  onOpenStudentDrawer,
  onOpenProblemDrawer,
  onOpenLiveSync,
  onOpenDataHub,
}: OjTrainingViewProps) {
  const [activeTab, setActiveTab] = useState<OjSubTab>('students');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [matchFilter, setMatchFilter] = useState<'all' | 'matched' | 'unmatched'>('all');
  const [quadrantFilter, setQuadrantFilter] = useState<'all' | QuadrantId>('all');
  const [showQuadrantLabels, setShowQuadrantLabels] = useState<boolean>(false);
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all');
  const [acBucketFilter, setAcBucketFilter] = useState<string>('all');
  const [onlyFocused, setOnlyFocused] = useState<boolean>(false);
  const [onlyCheat, setOnlyCheat] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('risk_score');
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [problemChartMode, setProblemChartMode] = useState<'bottleneck' | 'funnel'>('bottleneck');
  const [classChartMode, setClassChartMode] = useState<'bar' | 'radar'>('bar');
  const [problemSort, setProblemSort] = useState<'index' | 'ac_asc' | 'bottleneck' | 'cheat'>('index');
  const [exportingImg, setExportingImg] = useState<boolean>(false);
  const captureRef = useRef<HTMLDivElement | null>(null);

  const { students, problems, classes, outOfRosterAccounts, meta } = store.ojAnalytics;
  const activeSource = store.activeOjSource;

  useEffect(() => {
    if (classFilter !== 'all' && classes.length > 0 && !classes.some((c) => c.class_id === classFilter)) {
      setClassFilter('all');
    }
  }, [classFilter, classes]);

  const classScopedStudents = useMemo(() => {
    if (classFilter === 'all') return students;
    return students.filter((s) => s.class_id === classFilter);
  }, [students, classFilter]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const bucket = AC_BUCKETS.find((b) => b.id === acBucketFilter);
    const list = classScopedStudents.filter((s) => {
      if (matchFilter === 'matched' && s.match_type === '无OJ记录') return false;
      if (matchFilter === 'unmatched' && s.match_type !== '无OJ记录') return false;
      if (quadrantFilter !== 'all' && s.quadrant !== quadrantFilter) return false;
      if (riskFilter !== 'all' && s.risk_level !== riskFilter) return false;
      if (bucket && !bucket.test(s.solved)) return false;
      if (onlyFocused && !s.focused) return false;
      if (onlyCheat && s.cheat_count === 0) return false;
      if (q) {
        const hay = `${s.student_id} ${s.student_name} ${s.class_id} ${s.primary_username} ${s.oj_remark}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Priority rule: 🌟 starred students ALWAYS come first, then active sortKey (default risk_score desc), then risk_score desc tie-breaker
    return list.slice().sort((a, b) => {
      if (a.focused !== b.focused) return a.focused ? -1 : 1;
      let cmp = 0;
      if (sortKey === 'student_id') cmp = sortDir * a.student_id.localeCompare(b.student_id, 'zh-CN', { numeric: true });
      else if (sortKey === 'class_id') cmp = sortDir * a.class_id.localeCompare(b.class_id, 'zh-CN', { numeric: true });
      else cmp = sortDir * (a[sortKey] - b[sortKey]);
      if (cmp !== 0) return cmp;
      if (a.risk_score !== b.risk_score) return b.risk_score - a.risk_score;
      return a.student_id.localeCompare(b.student_id, 'zh-CN', { numeric: true });
    });
  }, [
    classScopedStudents,
    matchFilter,
    quadrantFilter,
    riskFilter,
    acBucketFilter,
    onlyFocused,
    onlyCheat,
    searchQuery,
    sortKey,
    sortDir,
  ]);

  const sortedProblems = useMemo(() => {
    const list = problems.slice();
    if (problemSort === 'ac_asc') return list.sort((a, b) => a.ac_rate - b.ac_rate);
    if (problemSort === 'bottleneck') return list.sort((a, b) => b.bottleneck_score - a.bottleneck_score);
    if (problemSort === 'cheat') return list.sort((a, b) => b.cheat - a.cheat || a.index - b.index);
    return list.sort((a, b) => a.index - b.index);
  }, [problems, problemSort]);

  const cheatItems = useMemo(() => {
    const items: {
      student_id: string;
      student_name: string;
      class_id: string;
      problem_idx: number;
      problem_id: string;
      problem_title: string;
      score: number | null;
      oj_remark: string;
    }[] = [];
    classScopedStudents.forEach((s) => {
      s.cheats.forEach((ch, idx) => {
        if (!ch) return;
        items.push({
          student_id: s.student_id,
          student_name: s.student_name,
          class_id: s.class_id,
          problem_idx: idx,
          problem_id: problems[idx]?.id || `T${idx + 1}`,
          problem_title: problems[idx]?.title || `T${idx + 1}`,
          score: s.scores[idx],
          oj_remark: s.oj_remark,
        });
      });
    });
    return items;
  }, [classScopedStudents, problems]);

  const quadrantCounts = useMemo(() => {
    const counts: Record<QuadrantId, number> = { Q1: 0, Q2: 0, Q3: 0, Q4: 0 };
    classScopedStudents.forEach((s) => {
      counts[s.quadrant] += 1;
    });
    return counts;
  }, [classScopedStudents]);

  // Chart 1: Completion Rate × OJ AC Rate 4-Quadrant Scatter Plot
  const quadrantOption = useMemo<echarts.EChartsOption>(() => {
    const byQ: Record<
      QuadrantId,
      {
        name: string;
        value: [number, number, string, string, number, number, string, number, number];
        itemStyle?: { borderColor: string; borderWidth: number };
      }[]
    > = {
      Q1: [],
      Q2: [],
      Q3: [],
      Q4: [],
    };
    classScopedStudents.forEach((s) => {
      // Slight deterministic jitter so overlapping points stay clickable
      const hash = s.student_id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      const jx = ((hash % 7) - 3) * 0.55;
      const jy = (((hash * 3) % 7) - 3) * 0.55;
      const x = Math.max(0, Math.min(100, +(s.completion_rate * 100 + jx).toFixed(1)));
      const y = Math.max(0, Math.min(100, +(s.ac_rate * 100 + jy).toFixed(1)));
      byQ[s.quadrant].push({
        name: s.student_name,
        value: [x, y, s.student_id, s.class_id, s.solved, meta.problemCount, s.latest_course_status, s.risk_score, s.focused ? 1 : 0],
        ...(s.focused ? { itemStyle: { borderColor: '#F59E0B', borderWidth: 2.5 } } : {}),
      });
    });

    const totalVisible =
      quadrantFilter === 'all' ? classScopedStudents.length : byQ[quadrantFilter].length;
    const shouldShowLabel = showQuadrantLabels || totalVisible <= 18;

    return {
      tooltip: {
        trigger: 'item',
        formatter: (params: unknown) => {
          const p = params as {
            name: string;
            seriesName: string;
            value: [number, number, string, string, number, number, string, number, number];
          };
          if (!p?.value) return '';
          const [x, y, sid, cls, solved, totalP, status, riskScore] = p.value;
          return `
            <div style="font-weight:700;margin-bottom:4px">${escapeHtml(p.name)}（${escapeHtml(cls)} · ${escapeHtml(sid)}）</div>
            <div>归属象限：<b>${escapeHtml(p.seriesName)}</b></div>
            <div>个人完课率：<b>${escapeHtml(x)}%</b>（最近：${escapeHtml(status)}）</div>
            <div>OJ AC 进度：<b>${escapeHtml(solved)} / ${escapeHtml(totalP)} 题</b>（${escapeHtml(y)}%）</div>
            <div>综合风险分：<b>${escapeHtml(riskScore)} 分</b></div>
            <div style="color:#64748B;font-size:11px;margin-top:3px">点击圆点打开学员 360° 详情</div>
          `;
        },
      },
      legend: {
        bottom: 0,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: '#475569', fontSize: 11 },
      },
      grid: { top: 28, left: 48, right: 20, bottom: 44 },
      xAxis: {
        type: 'value',
        name: '完课率(%)',
        nameLocation: 'middle',
        nameGap: 24,
        min: -4,
        max: 104,
        interval: 25,
        nameTextStyle: { color: '#64748B', fontSize: 11 },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: {
          color: '#64748B',
          fontSize: 11,
          formatter: (val: number) => (val >= 0 && val <= 100 ? `${val}%` : ''),
        },
      },
      yAxis: {
        type: 'value',
        name: 'OJ AC率(%)',
        min: -4,
        max: 104,
        interval: 25,
        nameTextStyle: { color: '#64748B', fontSize: 11 },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: {
          color: '#64748B',
          fontSize: 11,
          formatter: (val: number) => (val >= 0 && val <= 100 ? `${val}%` : ''),
        },
      },
      series: (['Q1', 'Q2', 'Q3', 'Q4'] as QuadrantId[]).map((qid, idx) => ({
        name: QUADRANT_META[qid].label,
        type: 'scatter',
        symbolSize: (val: number[]) => {
          const focused = Boolean(val?.[8]);
          const risk = val?.[7] ?? 0;
          return focused ? 15 : risk >= 45 ? 13 : 10;
        },
        label: {
          show: shouldShowLabel && (quadrantFilter === 'all' || quadrantFilter === qid),
          position: 'top',
          distance: 4,
          formatter: '{b}',
          fontSize: 10,
          color: '#334155',
        },
        labelLayout: { hideOverlap: true },
        itemStyle: {
          color: QUADRANT_META[qid].color,
          opacity: quadrantFilter === 'all' || quadrantFilter === qid ? 0.9 : 0.16,
          borderColor: '#FFFFFF',
          borderWidth: 1.5,
        },
        data: byQ[qid],
        ...(idx === 0
          ? {
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { type: 'dashed', color: '#94A3B8', width: 1.4 },
                data: [
                  { xAxis: 75, label: { formatter: '完课基准 75%', position: 'insideEndTop', color: '#475569', fontSize: 10, fontWeight: 600 } },
                  { yAxis: 50, label: { formatter: 'AC 基准 50%', position: 'insideEndTop', color: '#475569', fontSize: 10, fontWeight: 600 } },
                ],
              },
              markArea: {
                silent: true,
                data: [
                  [
                    {
                      name: '双高领跑',
                      xAxis: 75,
                      yAxis: 50,
                      itemStyle: { color: 'rgba(15, 157, 106, 0.05)' },
                      label: { position: 'insideTopRight', color: '#0f9d6a', fontSize: 10.5, fontWeight: 700, opacity: 0.75 },
                    },
                    { xAxis: 104, yAxis: 104 },
                  ],
                  [
                    {
                      name: '高完课低刷题',
                      xAxis: 75,
                      yAxis: -4,
                      itemStyle: { color: 'rgba(217, 119, 6, 0.05)' },
                      label: { position: 'insideBottomRight', color: '#d97706', fontSize: 10.5, fontWeight: 700, opacity: 0.75 },
                    },
                    { xAxis: 104, yAxis: 50 },
                  ],
                  [
                    {
                      name: '双低预警',
                      xAxis: -4,
                      yAxis: -4,
                      itemStyle: { color: 'rgba(220, 38, 38, 0.05)' },
                      label: { position: 'insideBottomLeft', color: '#dc2626', fontSize: 10.5, fontWeight: 700, opacity: 0.75 },
                    },
                    { xAxis: 75, yAxis: 50 },
                  ],
                  [
                    {
                      name: '高刷题低完课',
                      xAxis: -4,
                      yAxis: 50,
                      itemStyle: { color: 'rgba(63, 91, 246, 0.05)' },
                      label: { position: 'insideTopLeft', color: '#3f5bf6', fontSize: 10.5, fontWeight: 700, opacity: 0.75 },
                    },
                    { xAxis: 75, yAxis: 104 },
                  ],
                ],
              },
            }
          : {}),
      })),
    };
  }, [classScopedStudents, meta.problemCount, quadrantFilter, showQuadrantLabels]);

  // Chart 2: Problem Bottleneck Bar OR Difficulty Funnel
  const problemVisualOption = useMemo<echarts.EChartsOption>(() => {
    if (problemChartMode === 'funnel') {
      const n = classScopedStudents.length || 1;
      const pCount = meta.problemCount || 1;
      const stages = [
        { name: '完课表基准学员', value: classScopedStudents.length, color: '#334155' },
        { name: 'OJ 已匹配账号', value: classScopedStudents.filter((s) => s.match_type !== '无OJ记录').length, color: '#2563EB' },
        { name: '已参与提交（≥1题）', value: classScopedStudents.filter((s) => s.attempt > 0).length, color: '#0284C7' },
        { name: 'AC 达 25% 以上', value: classScopedStudents.filter((s) => s.solved / pCount >= 0.25).length, color: '#0D9488' },
        { name: 'AC 达 50% 以上', value: classScopedStudents.filter((s) => s.solved / pCount >= 0.5).length, color: '#16A34A' },
        { name: 'AC 达 80% 以上', value: classScopedStudents.filter((s) => s.solved / pCount >= 0.8).length, color: '#15803D' },
      ];
      return {
        tooltip: {
          trigger: 'item',
          formatter: (p: unknown) => {
            const item = p as { name: string; value: number };
            return `${item.name}：<b>${item.value} 人</b>（占基准 ${((item.value / n) * 100).toFixed(1)}%）`;
          },
        },
        series: [
          {
            name: '刷题进阶漏斗',
            type: 'funnel',
            left: '8%',
            right: '8%',
            top: 12,
            bottom: 12,
            minSize: '18%',
            maxSize: '96%',
            sort: 'none',
            gap: 3,
            label: {
              show: true,
              position: 'inside',
              color: '#FFFFFF',
              fontSize: 11,
              formatter: (p: unknown) => {
                const item = p as { name: string; value: number };
                return `${item.name} · ${item.value}人 (${((item.value / n) * 100).toFixed(0)}%)`;
              },
            },
            data: stages.map((s) => ({
              name: s.name,
              value: s.value,
              itemStyle: { color: s.color, borderWidth: 0 },
            })),
          },
        ],
      };
    }

    // Bottleneck & AC Rate per problem
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [];
          if (!arr.length) return '';
          const idx = arr[0].dataIndex as number;
          const pr = problems[idx];
          if (!pr) return '';
          return `
            <div style="font-weight:600;margin-bottom:4px">${escapeHtml(pr.id)} ${pr.title !== pr.id ? `· ${escapeHtml(pr.title)}` : ''}</div>
            <div>AC 通过：<b>${pr.ac} 人</b>（${(pr.ac_rate * 100).toFixed(1)}%）</div>
            <div>尝试未过（卡点）：<b>${pr.partial + pr.zero} 人</b>（部分分 ${pr.partial} / 0分 ${pr.zero}）</div>
            <div>尚未提交：${pr.none} 人</div>
            <div>卡点指数：<b>${pr.bottleneck_score}</b>${pr.cheat > 0 ? ` · <span style="color:#DC2626">AI作弊 ${pr.cheat}</span>` : ''}</div>
            <div style="color:#64748B;font-size:11px;margin-top:3px">点击柱体查看本题详情名单</div>
          `;
        },
      },
      legend: {
        bottom: 0,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: '#475569', fontSize: 11 },
      },
      grid: { top: 20, left: 40, right: 16, bottom: 42 },
      xAxis: {
        type: 'category',
        data: problems.map((p) => p.id),
        axisLine: { lineStyle: { color: '#CBD5E1' } },
        axisLabel: { color: '#475569', fontSize: 10, rotate: problems.length > 10 ? 30 : 0 },
      },
      yAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: '#64748B', fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      series: [
        {
          name: 'AC 通过率',
          type: 'bar',
          stack: 'prob',
          barMaxWidth: 24,
          itemStyle: { color: '#16A34A' },
          data: problems.map((p) => +(p.ac_rate * 100).toFixed(1)),
        },
        {
          name: '部分分/未通过（卡点）',
          type: 'bar',
          stack: 'prob',
          barMaxWidth: 24,
          itemStyle: { color: '#F59E0B', borderRadius: [3, 3, 0, 0] },
          data: problems.map((p) =>
            meta.rosterCount > 0 ? +(((p.partial + p.zero) / meta.rosterCount) * 100).toFixed(1) : 0
          ),
        },
      ],
    };
  }, [problemChartMode, classScopedStudents, meta.problemCount, meta.rosterCount, problems]);

  // Chart 3: Class Multi-Dimensional Comparison (Bar or Radar)
  const classOption = useMemo<echarts.EChartsOption>(() => {
    const palette = ['#2563EB', '#0D9488', '#7C3AED', '#EA580C', '#0284C7'];
    if (classChartMode === 'radar') {
      return {
        tooltip: { trigger: 'item' },
        legend: {
          bottom: 0,
          itemWidth: 10,
          itemHeight: 10,
          textStyle: { color: '#475569', fontSize: 11 },
        },
        radar: {
          radius: '62%',
          center: ['50%', '45%'],
          indicator: [
            { name: '课程完课率', max: 100 },
            { name: 'OJ 匹配率', max: 100 },
            { name: '刷题参与率', max: 100 },
            { name: '平均 AC 率', max: 100 },
          ],
          axisName: { color: '#475569', fontSize: 11 },
          splitArea: { areaStyle: { color: ['#FFFFFF', '#F8FAFC'] } },
        },
        series: [
          {
            type: 'radar',
            data: classes.map((c, i) => ({
              name: c.class_id,
              value: [
                +(c.avg_completion_rate * 100).toFixed(1),
                +(c.match_rate * 100).toFixed(1),
                +(c.attempt_rate * 100).toFixed(1),
                +(c.avg_ac_rate * 100).toFixed(1),
              ],
              lineStyle: { color: palette[i % palette.length], width: 2 },
              itemStyle: { color: palette[i % palette.length] },
              areaStyle: { color: palette[i % palette.length], opacity: 0.1 },
            })),
          },
        ],
      };
    }

    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: {
        bottom: 0,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: '#475569', fontSize: 11 },
      },
      grid: { top: 20, left: 40, right: 16, bottom: 38 },
      xAxis: {
        type: 'category',
        data: classes.map((c) => c.class_id),
        axisLine: { lineStyle: { color: '#CBD5E1' } },
        axisLabel: { color: '#0F172A', fontSize: 12, fontWeight: 500 },
      },
      yAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: '#64748B', fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      series: [
        {
          name: '完课率',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: '#2563EB', borderRadius: [3, 3, 0, 0] },
          data: classes.map((c) => +(c.avg_completion_rate * 100).toFixed(1)),
        },
        {
          name: 'OJ参与率',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: '#0D9488', borderRadius: [3, 3, 0, 0] },
          data: classes.map((c) => +(c.attempt_rate * 100).toFixed(1)),
        },
        {
          name: '平均AC率',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: '#16A34A', borderRadius: [3, 3, 0, 0] },
          data: classes.map((c) => +(c.avg_ac_rate * 100).toFixed(1)),
        },
      ],
    };
  }, [classes, classChartMode]);

  // Chart 4: AC distribution histogram
  const acDistOption = useMemo<echarts.EChartsOption>(() => {
    const counts = AC_BUCKETS.map((b) => ({
      id: b.id,
      label: b.label,
      count: classScopedStudents.filter((s) => b.test(s.solved)).length,
    }));
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: '{b}：<b>{c} 人</b>（点击筛选）',
      },
      grid: { top: 20, left: 38, right: 16, bottom: 32 },
      xAxis: {
        type: 'category',
        data: counts.map((c) => c.label),
        axisLine: { lineStyle: { color: '#CBD5E1' } },
        axisLabel: { color: '#475569', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: '#64748B', fontSize: 11 },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      series: [
        {
          name: '学员人数',
          type: 'bar',
          barMaxWidth: 34,
          data: counts.map((c) => ({
            value: c.count,
            bucketId: c.id,
            itemStyle: {
              color:
                acBucketFilter === c.id
                  ? '#1D4ED8'
                  : c.id === '0'
                    ? '#DC2626'
                    : c.id === '10+'
                      ? '#16A34A'
                      : '#3B82F6',
              borderRadius: [4, 4, 0, 0],
              opacity: acBucketFilter === 'all' || acBucketFilter === c.id ? 1 : 0.4,
            },
          })),
          label: { show: true, position: 'top', color: '#334155', fontSize: 11, fontFamily: 'JetBrains Mono' },
        },
      ],
    };
  }, [classScopedStudents, acBucketFilter]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(k);
      setSortDir(k === 'student_id' || k === 'class_id' ? 1 : -1);
    }
  };

  const resetFilters = () => {
    setClassFilter('all');
    setMatchFilter('all');
    setQuadrantFilter('all');
    setRiskFilter('all');
    setAcBucketFilter('all');
    setOnlyFocused(false);
    setOnlyCheat(false);
    setSearchQuery('');
  };

  // Empty Gate: Completion table is mandatory anchor
  if (!store.anchoredRoster.length) {
    return (
      <div className="max-w-5xl mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
            <Target className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">请先导入课程完课表格以确立学员 ID 名单</h1>
          <p className="text-sm text-slate-600 max-w-xl mx-auto mb-4 leading-relaxed">
            为确保统计口径严格一致，OJ 训练追踪页<strong>只统计完课表格中存在的 ID 学员</strong>。请先导入完课表格（或载入示例教研数据），再实时同步或查看核桃OJ 题单。
          </p>
          {store.ojSources.length > 0 && (
            <div className="max-w-xl mx-auto mb-5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              当前已成功导入 <strong>{store.ojSources.length}</strong> 份 OJ 成绩表（共{' '}
              <strong>{store.activeOjSource?.records.length ?? 0}</strong> 条账号记录），导入课程完课表后将自动按学生 ID 匹配展示。
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenDataHub}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              前往导入完课表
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
      const label = activeSource?.name?.slice(0, 18) || store.liveSyncConfig.tid;
      await exportElementAsPng(captureRef.current, `OJ训练看板_${label}.png`);
      store.showToast('OJ 训练看板图片（高清 PNG）已导出');
    } catch {
      store.showToast('图片导出失败，请重试');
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
      {/* Header & Live HTOJ Sync Bar */}
      <div className="page-hero flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="hero-eyebrow">ONLINE JUDGE LIVE TRACKER</span>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">OJ 实时训练追踪与多维分析</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">
              统计口径：严格只统计完课表中的 {meta.rosterCount} 名 ID 学员
            </span>
            {meta.outOfRosterCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>已自动剔除 {meta.outOfRosterCount} 个表外 OJ 账号</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <a
              href={activeSource?.sourceUrl || store.liveSyncConfig.trainingUrl || DEFAULT_HTOJ_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 hover:underline"
            >
              核桃OJ 题单 #{activeSource?.tid || store.liveSyncConfig.tid}
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div data-export-ignore="true" className="no-print flex flex-wrap items-center gap-2">
          {store.ojSources.length > 0 && (
            <select
              value={activeSource?.id || ''}
              onChange={(e) => store.setActiveOjSourceId(e.target.value)}
              aria-label="切换 OJ 题单"
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 max-w-[200px]"
            >
              {store.ojSources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}（{s.problems.length} 题）
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => {
              const { token, customApiUrl } = store.liveSyncConfig;
              if (!token.trim() && !customApiUrl.trim()) return onOpenLiveSync();
              store.syncHtojNow(activeSource?.tid && !customApiUrl
                ? { trainingUrl: activeSource.tid, tid: activeSource.tid }
                : undefined).then((result) => { if (result.authRequired) onOpenLiveSync(); });
            }}
            disabled={store.syncStatus.syncing}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${store.syncStatus.syncing ? 'animate-spin' : ''}`} />
            {store.syncStatus.syncing ? '同步中…' : '立即拉取实时进度'}
          </button>

          <button
            type="button"
            onClick={onOpenLiveSync}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            实时追踪配置
          </button>

          <button
            type="button"
            onClick={handleExportImage}
            disabled={exportingImg}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <ImageDown className="w-3.5 h-3.5" />
            {exportingImg ? '生成图片中…' : '导出图片'}
          </button>

          <button
            type="button"
            onClick={() => activeSource && exportOjXlsx(filteredStudents, activeSource.problems, activeSource.name)}
            disabled={!activeSource}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出当前 Excel
          </button>

          <button
            type="button"
            onClick={handleExportAllExcel}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            导出全部数据 Excel
          </button>
        </div>
      </div>

      {/* Diagnostic Banner when OJ table imported but 0 IDs matched completion roster */}
      {activeSource && activeSource.records.length > 0 && meta.matchedCount === 0 && meta.outOfRosterCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <div className="space-y-1">
            <div className="font-bold text-amber-950">
              已导入 OJ 题单（共 {activeSource.records.length} 条记录），但与完课表的学生 ID 匹配数为 0
            </div>
            <div className="text-amber-800">
              完课表学生 ID 示例：<span className="font-mono font-semibold">{students.slice(0, 3).map((s) => s.student_id).join('、')}</span>
              {' · '}
              当前 OJ 表 ID 示例：<span className="font-mono font-semibold">{outOfRosterAccounts.slice(0, 3).map((a) => a.uid).join('、')}</span>
              。请确认两张表使用的是同一套学生 ID（学号 / OJ ID）。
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

      {/* Real-time Sync Status & Live AC Increment Feed */}
      {(store.syncStatus.isPollingActive || store.syncStatus.lastError || store.deltaEvents.length > 0 || !activeSource) && (
        <section className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {store.syncStatus.isPollingActive && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                实时轮询已开启（每 {store.liveSyncConfig.pollIntervalSec} 秒）
              </span>
            )}
            {store.syncStatus.lastSyncedAt && (
              <span className="text-slate-500 font-mono tabular-nums">
                最近同步：{new Date(store.syncStatus.lastSyncedAt).toLocaleTimeString('zh-CN', { hour12: false })}
              </span>
            )}
            {store.syncStatus.lastError && (
              <span className="text-rose-600 font-medium">
                实时拉取提示：{store.syncStatus.lastError}
              </span>
            )}
            {!activeSource && !store.syncStatus.lastError && (
              <span className="text-slate-600">
                尚未加载 OJ 题单数据，可点击上方「实时追踪配置」连接核桃OJ，或前往数据管理导入 OJ 成绩 Excel。
              </span>
            )}
          </div>
          {store.deltaEvents.length > 0 && (
            <div className="flex items-center gap-2 text-emerald-700 font-medium">
              <Radio className="w-3.5 h-3.5" />
              <span>
                最近新增变动：{store.deltaEvents[0].student_name} 在 {store.deltaEvents[0].problem_id}{' '}
                {store.deltaEvents[0].became_ac ? '成功 AC' : `提分至 ${store.deltaEvents[0].next_score}`}
                {store.deltaEvents.length > 1 && ` 等 ${store.deltaEvents.length} 条`}
              </span>
            </div>
          )}
        </section>
      )}

      {/* 6-column KPI Strip */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4" aria-label="OJ 训练核心指标">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">完课表基准学员</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {meta.rosterCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            共 {classes.length} 个班级 · 唯一统计分母
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMatchFilter((cur) => (cur === 'matched' ? 'all' : 'matched'))}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            matchFilter === 'matched' ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">OJ 已匹配学员</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-blue-600">
            {meta.matchedCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            匹配率 {meta.rosterCount ? ((meta.matchedCount / meta.rosterCount) * 100).toFixed(1) : '0.0'}% · 未匹配 {meta.unmatchedCount}
          </div>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">刷题参与率</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-teal-600">
            {meta.rosterCount ? ((meta.attemptedStudents / meta.rosterCount) * 100).toFixed(1) : '0.0'}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {meta.attemptedStudents} 人已提交 · {meta.zeroAttemptStudents} 人零提交
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">全班基准人均 AC</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-600">
            {meta.avgSolvedAll.toFixed(1)}
            <span className="text-sm font-normal text-slate-400"> / {meta.problemCount}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            已匹配人均 {meta.avgSolvedMatched.toFixed(1)} 题
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">基准平均总分</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {Math.round(meta.avgTotalAll)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            满分 {meta.problemCount * 100} 分
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab('cheat');
          }}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            meta.cheatCount > 0 ? 'border-rose-200 hover:border-rose-400' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>AI 作弊核查</span>
            <ShieldAlert className={`w-3.5 h-3.5 ${meta.cheatCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`} />
          </div>
          <div
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              meta.cheatCount > 0 ? 'text-rose-600' : 'text-emerald-600'
            }`}
          >
            {meta.cheatCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            共检查 {meta.totalChecks.toLocaleString('zh-CN')} 条记录
          </div>
        </button>
      </section>

      {/* Multi-Dimensional Visualization Panel (2x2 Grid of Strong ECharts Visuals) */}
      {activeSource && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5" aria-label="OJ 多维数据可视化面板">
          {/* 1. 4-Quadrant Correlation Scatter Plot */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">完课率 × OJ 刷题量四象限关联分析</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  点击象限诊断卡快速筛出目标学员，或点击散点查看个人 360° 画像（★重点关注呈金色描边）
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQuadrantLabels((v) => !v)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  showQuadrantLabels
                    ? 'bg-blue-50 border-blue-200 text-blue-600'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {showQuadrantLabels ? '隐藏姓名标签' : '显示姓名标签'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-2">
              {(['Q1', 'Q2', 'Q3', 'Q4'] as QuadrantId[]).map((qid) => {
                const info = QUADRANT_META[qid];
                const active = quadrantFilter === qid;
                const cnt = quadrantCounts[qid];
                const pct = classScopedStudents.length
                  ? ((cnt / classScopedStudents.length) * 100).toFixed(0)
                  : '0';
                return (
                  <button
                    key={qid}
                    type="button"
                    title={info.desc}
                    onClick={() => setQuadrantFilter((cur) => (cur === qid ? 'all' : qid))}
                    className={`text-left px-2.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: active ? '#fff' : info.color }}
                      />
                      <span className="truncate">{info.label}</span>
                    </div>
                    <div className={`mt-0.5 font-mono tabular-nums text-[11px] ${active ? 'text-slate-200' : 'text-slate-500'}`}>
                      {cnt} 人 · {pct}%
                    </div>
                  </button>
                );
              })}
            </div>

            <EChartBox
              option={quadrantOption}
              height={315}
              onChartClick={(p) => {
                const val = p.value as [number, number, string] | undefined;
                if (val?.[2]) onOpenStudentDrawer(val[2]);
              }}
            />
          </div>

          {/* 2. Problem Bottleneck & Difficulty Funnel */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {problemChartMode === 'bottleneck' ? '题目通过率分布与卡点题诊断' : '班级刷题深度阶梯漏斗'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {problemChartMode === 'bottleneck'
                    ? '绿色为 AC 率、琥珀色为已尝试未通过比例，点击任意题柱查看逐人名单'
                    : '按完课表基准人数观测从匹配、开题到高通过率的逐层转化'}
                </p>
              </div>

              <div className="flex items-center p-0.5 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setProblemChartMode('bottleneck')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    problemChartMode === 'bottleneck' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  卡点分布
                </button>
                <button
                  type="button"
                  onClick={() => setProblemChartMode('funnel')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    problemChartMode === 'funnel' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  难度漏斗
                </button>
              </div>
            </div>

            <EChartBox
              option={problemVisualOption}
              height={292}
              onChartClick={(p) => {
                if (problemChartMode === 'bottleneck' && typeof p.dataIndex === 'number') {
                  onOpenProblemDrawer(p.dataIndex);
                }
              }}
            />
          </div>

          {/* 3. Class Multi-Dimensional Comparison */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">班级多维度横向对比</h2>
                <p className="text-xs text-slate-500 mt-0.5">同屏对比各班完课率、OJ 参与率与平均 AC 率</p>
              </div>
              <div className="flex items-center p-0.5 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setClassChartMode('bar')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    classChartMode === 'bar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  分组对比
                </button>
                <button
                  type="button"
                  onClick={() => setClassChartMode('radar')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    classChartMode === 'radar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  能力雷达
                </button>
              </div>
            </div>
            <EChartBox
              option={classOption}
              height={240}
              onChartClick={(p) => {
                if (classChartMode === 'bar' && p.name) {
                  setClassFilter((cur) => (cur === p.name ? 'all' : String(p.name)));
                }
              }}
            />
          </div>

          {/* 4. AC Count Distribution Histogram */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">学员 AC 题数分层分布</h2>
                <p className="text-xs text-slate-500 mt-0.5">点击任意区间柱体即可联动筛选对应分层学员</p>
              </div>
              {acBucketFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setAcBucketFilter('all')}
                  className="text-xs text-blue-600 hover:underline cursor-pointer"
                >
                  清除分层筛选
                </button>
              )}
            </div>
            <EChartBox
              option={acDistOption}
              height={240}
              onChartClick={(p) => {
                const data = p.data as { bucketId?: string } | undefined;
                if (data?.bucketId) {
                  setAcBucketFilter((cur) => (cur === data.bucketId ? 'all' : data.bucketId!));
                }
              }}
            />
          </div>
        </section>
      )}

      {/* Filter Bar & Multi-View Tabs */}
      <section className="no-print bg-white border border-slate-200 rounded-xl p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="按班级筛选"
            className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">全部班级（{meta.rosterCount}）</option>
            {classes.map((c) => (
              <option key={c.class_id} value={c.class_id}>
                班级 {c.class_id}（{c.roster_count}人）
              </option>
            ))}
          </select>

          <select
            value={matchFilter}
            onChange={(e) => setMatchFilter(e.target.value as 'all' | 'matched' | 'unmatched')}
            aria-label="按OJ匹配状态筛选"
            className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">全部 OJ 匹配状态</option>
            <option value="matched">已匹配 OJ 账号</option>
            <option value="unmatched">无 OJ 记录</option>
          </select>

          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value as 'all' | RiskLevel)}
            aria-label="按风险等级筛选"
            className="h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">全部风险等级</option>
            <option value="极高风险">极高风险</option>
            <option value="高风险">高风险</option>
            <option value="中风险">中风险</option>
            <option value="低风险">低风险</option>
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索姓名 / 学生 ID / OJ 用户名 / OJ 训练备注"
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
            onClick={() => setOnlyCheat((v) => !v)}
            className={`inline-flex items-center gap-1 h-9 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              onlyCheat
                ? 'bg-rose-50 text-rose-700 border-rose-300'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            只看 AI 作弊
          </button>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            重置
          </button>
        </div>

        {/* Sub-view navigation tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'students', label: '学员训练总览', icon: Table2, count: filteredStudents.length },
                { id: 'matrix', label: '学生×题目热力矩阵', icon: Grid3X3, count: `${filteredStudents.length}×${problems.length}` },
                { id: 'problems', label: '题目卡点明细', icon: AlertOctagon, count: problems.length },
                { id: 'cheat', label: 'AI 作弊审查', icon: ShieldAlert, count: cheatItems.length },
                { id: 'audit', label: '名单核对审计', icon: UserX, count: meta.unmatchedCount + meta.outOfRosterCount },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                  <span className="font-mono tabular-nums text-[11px] opacity-70">{tab.count}</span>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-slate-500 tabular-nums">
            当前筛选命中 <strong className="text-slate-900 font-mono">{filteredStudents.length}</strong> / {meta.rosterCount} 名完课表学员
          </div>
        </div>
      </section>

      {/* TAB 1: Student Overview Table */}
      {activeTab === 'students' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-600">
              默认按 ★ 重点关注 → 综合风险等级（完课 + OJ）由高到低优先展示
            </span>
            <div className="flex flex-wrap items-center gap-3.5 text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-emerald-100 border border-emerald-300 inline-block" />
                双优领跑
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-amber-100 border border-amber-300 inline-block" />
                听课扎实·刷题滞后
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-blue-100 border border-blue-300 inline-block" />
                缺课但自主刷题
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-rose-100 border border-rose-300 inline-block" />
                双重预警 / 无OJ记录
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-rose-200 border border-rose-400 inline-block" />
                AI作弊标记
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-3 w-10 text-center">关注</th>
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('risk_score')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                      综合风险 <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('class_id')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                      班级 <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button type="button" onClick={() => toggleSort('student_id')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                      学生 ID <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">姓名 / OJ账号</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button type="button" onClick={() => toggleSort('completion_rate')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                      完课率 <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">四象限诊断</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button type="button" onClick={() => toggleSort('solved')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                      AC 进度 <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button type="button" onClick={() => toggleSort('total')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                      总分 <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-center">
                    <button type="button" onClick={() => toggleSort('cheat_count')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                      作弊 <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap min-w-[220px]">OJ 训练备注（自动保存）</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 text-xs">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-slate-500">
                      没有符合条件的完课表学员。
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => {
                    const qInfo = QUADRANT_META[s.quadrant];
                    const riskMeta = RISK_META[s.risk_level];
                    const rowTone =
                      s.cheat_count > 0
                        ? 'bg-rose-100/75 hover:bg-rose-100'
                        : s.match_type === '无OJ记录' || s.quadrant === 'Q4'
                          ? 'bg-rose-50/65 hover:bg-rose-100/60'
                          : s.quadrant === 'Q2'
                            ? 'bg-amber-50/65 hover:bg-amber-100/60'
                            : s.quadrant === 'Q3'
                              ? 'bg-blue-50/60 hover:bg-blue-100/60'
                              : 'bg-emerald-50/45 hover:bg-emerald-100/55';
                    const courseStatusText =
                      s.latest_course_status === '已完课'
                        ? 'text-emerald-700'
                        : s.latest_course_status === '到课未完课'
                          ? 'text-amber-700'
                          : 'text-rose-700';
                    return (
                      <tr
                        key={s.student_id}
                        className={`${rowTone} transition-colors`}
                      >
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => store.updateStudentOjNote(s.student_id, { focused: !s.focused })}
                            title={s.focused ? '取消重点关注（取消置顶）' : '标记重点关注（置顶最高优先级）'}
                            className="p-1 text-slate-400 hover:text-amber-500 cursor-pointer"
                          >
                            <Star className={`w-4 h-4 ${s.focused ? 'fill-amber-400 text-amber-500' : ''}`} />
                          </button>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border font-mono tabular-nums ${riskMeta.badge}`}
                            title={s.risk_reasons.join(' · ')}
                          >
                            <i className={`w-1.5 h-1.5 rounded-full ${riskMeta.dot}`} />
                            {s.risk_level} {s.risk_score}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">{s.class_id}</td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {s.student_id}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenStudentDrawer(s.student_id)}
                            className="font-semibold text-slate-900 hover:text-blue-600 cursor-pointer"
                          >
                            {s.student_name}
                          </button>
                          <div className="text-[11px] text-slate-500">
                            {s.match_type === '无OJ记录' ? (
                              <span className="text-rose-600 font-medium">无 OJ 记录</span>
                            ) : (
                              <span>{s.primary_username || s.primary_uid}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="font-mono tabular-nums font-semibold text-slate-800">
                            {(s.completion_rate * 100).toFixed(0)}%
                          </div>
                          <div className={`text-[11px] font-medium ${courseStatusText}`}>{s.latest_course_status}</div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: qInfo.color }}>
                            <i className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: qInfo.color }} />
                            {qInfo.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="font-mono tabular-nums font-semibold text-slate-900">
                            {s.solved} / {meta.problemCount}
                          </div>
                          <div className="mt-1 w-20 ml-auto h-1.5 bg-white/80 rounded-full overflow-hidden border border-slate-200/70">
                            <div
                              className="h-full bg-emerald-600"
                              style={{ width: `${Math.min(100, s.ac_rate * 100)}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                          {s.match_type === '无OJ记录' ? '—' : s.total}
                          {s.partial > 0 && (
                            <div className="text-[11px] font-normal text-amber-700">部分分 {s.partial}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                          {s.cheat_count > 0 ? (
                            <span className="font-bold text-rose-700">{s.cheat_count}</span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            value={s.oj_remark}
                            onChange={(e) => store.updateStudentOjNote(s.student_id, { remark: e.target.value })}
                            placeholder="记录卡点题、刷题跟进或代码核查备注..."
                            className="w-full h-8 px-2.5 text-xs bg-white/85 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenStudentDrawer(s.student_id)}
                            className="px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-white/80 rounded-md transition-colors cursor-pointer"
                          >
                            360°详情
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: Interactive Student × Problem Heatmap Matrix */}
      {activeTab === 'matrix' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-medium text-slate-700">
              学生 × 题目交互热力矩阵（点击题号看题目详情，点击色块直达该生该题核查）
            </div>
            <div className="flex flex-wrap items-center gap-4 text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" /> AC（100分）
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-amber-400 inline-block" /> 部分分（1–99）
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-rose-400 inline-block" /> 0分尝试
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-slate-100 border border-slate-200 inline-block" /> 未提交
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-xs bg-emerald-600 ring-2 ring-rose-600 inline-block" /> AI 作弊标记
              </span>
            </div>
          </div>

          <div className="overflow-auto max-h-[620px]">
            <table className="border-collapse text-xs w-max min-w-full">
              <thead className="sticky top-0 z-20 bg-slate-50">
                <tr className="border-b border-slate-200">
                  <th className="sticky left-0 z-30 bg-slate-50 py-2.5 px-3 text-left font-semibold text-slate-600 min-w-[76px] border-r border-slate-200">
                    班级
                  </th>
                  <th className="sticky left-[76px] z-30 bg-slate-50 py-2.5 px-3 text-left font-semibold text-slate-600 min-w-[92px] border-r border-slate-200">
                    姓名
                  </th>
                  <th className="sticky left-[168px] z-30 bg-slate-50 py-2.5 px-3 text-right font-semibold text-slate-600 min-w-[66px] border-r border-slate-200">
                    AC
                  </th>
                  {problems.map((p, idx) => (
                    <th
                      key={p.id}
                      className="py-2 px-1 text-center font-mono font-medium text-slate-600 min-w-[44px] border-r border-slate-100"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProblemDrawer(idx)}
                        title={`${p.id} ${p.title} · AC ${(p.ac_rate * 100).toFixed(0)}%`}
                        className="hover:text-blue-600 cursor-pointer block w-full"
                      >
                        <div className="truncate max-w-[44px]">{p.id}</div>
                        <div className="text-[10px] text-slate-400 font-normal">
                          {(p.ac_rate * 100).toFixed(0)}%
                        </div>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {filteredStudents.map((s) => {
                  const stickyBg =
                    s.cheat_count > 0
                      ? 'bg-[#FFE4E6]'
                      : s.match_type === '无OJ记录' || s.quadrant === 'Q4'
                        ? 'bg-[#FEF2F2]'
                        : s.quadrant === 'Q2'
                          ? 'bg-[#FFFBEB]'
                          : s.quadrant === 'Q3'
                            ? 'bg-[#EFF6FF]'
                            : 'bg-[#F0FDF4]';
                  return (
                  <tr key={s.student_id} className="hover:brightness-[0.98]">
                    <td className={`sticky left-0 z-10 ${stickyBg} py-1.5 px-3 font-medium text-slate-700 border-r border-slate-200 whitespace-nowrap`}>
                      {s.class_id}
                    </td>
                    <td className={`sticky left-[76px] z-10 ${stickyBg} py-1.5 px-3 font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap`}>
                      <div className="inline-flex items-center gap-1">
                        {s.focused && <Star className="w-3 h-3 fill-amber-400 text-amber-500 shrink-0" />}
                        <button
                          type="button"
                          onClick={() => onOpenStudentDrawer(s.student_id)}
                          title={`${s.risk_level} (${s.risk_score}分)：${s.risk_reasons.join('、')}`}
                          className="hover:text-blue-600 cursor-pointer"
                        >
                          {s.student_name}
                        </button>
                      </div>
                    </td>
                    <td className={`sticky left-[168px] z-10 ${stickyBg} py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 border-r border-slate-200 whitespace-nowrap`}>
                      {s.solved}/{meta.problemCount}
                    </td>
                    {problems.map((p, idx) => {
                      const sc = s.scores[idx];
                      const isCheat = s.cheats[idx];
                      let bg = 'bg-slate-100 text-slate-400';
                      if (sc !== null) {
                        if (sc >= 100) bg = 'bg-emerald-600 text-white';
                        else if (sc > 0) bg = 'bg-amber-400 text-slate-900';
                        else bg = 'bg-rose-400 text-white';
                      }
                      return (
                        <td key={p.id} className="p-1 text-center border-r border-slate-100">
                          <button
                            type="button"
                            onClick={() => onOpenStudentDrawer(s.student_id, undefined, idx)}
                            title={`${s.student_name} · ${p.id} · ${sc === null ? '未提交' : `${sc}分`}${isCheat ? ' · AI作弊标记' : ''}`}
                            className={`w-9 h-7 rounded-xs text-[10px] font-mono tabular-nums font-semibold transition-transform hover:scale-105 cursor-pointer ${bg} ${
                              isCheat ? 'ring-2 ring-rose-600 ring-offset-1' : ''
                            }`}
                          >
                            {sc === null ? '·' : sc >= 100 ? 'AC' : sc}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: Problem Bottleneck Details */}
      {activeTab === 'problems' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              共 {problems.length} 道题目 · 统计分母严格锁定完课表 {meta.rosterCount} 人
            </span>
            <select
              value={problemSort}
              onChange={(e) => setProblemSort(e.target.value as typeof problemSort)}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="index">按题单原序</option>
              <option value="bottleneck">按卡点指数降序（优先讲评）</option>
              <option value="ac_asc">按 AC 率升序（最难优先）</option>
              <option value="cheat">按 AI 作弊数降序</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">题号 / 标题</th>
                  <th className="py-3 px-4 text-right">AC 人数</th>
                  <th className="py-3 px-4 text-right">AC 率</th>
                  <th className="py-3 px-4 text-right">部分分</th>
                  <th className="py-3 px-4 text-right">0分尝试</th>
                  <th className="py-3 px-4 text-right">未提交</th>
                  <th className="py-3 px-4 text-right">卡点指数</th>
                  <th className="py-3 px-4 text-center">AI作弊</th>
                  <th className="py-3 px-4 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {sortedProblems.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400">{p.index}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono font-semibold text-slate-900">{p.id}</span>
                      {p.title !== p.id && <span className="ml-2 text-slate-600">{p.title}</span>}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {p.ac}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {(p.ac_rate * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-600">{p.partial}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-rose-600">{p.zero}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">{p.none}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      <span
                        className={`font-semibold ${
                          p.bottleneck_score >= 45
                            ? 'text-rose-600'
                            : p.bottleneck_score >= 28
                              ? 'text-amber-600'
                              : 'text-slate-600'
                        }`}
                      >
                        {p.bottleneck_score}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono tabular-nums">
                      {p.cheat > 0 ? <span className="font-bold text-rose-600">{p.cheat}</span> : <span className="text-slate-400">0</span>}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenProblemDrawer(p.index - 1)}
                        className="px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-md cursor-pointer"
                      >
                        查看名单
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: AI Cheat专项审查 */}
      {activeTab === 'cheat' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {cheatItems.length > 0
                  ? `检测到 ${cheatItems.length} 条 AI 作弊标记（完课表学员范围内）`
                  : '当前完课表学员范围内未检测到 AI 作弊标记'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                已覆盖 {meta.matchedCount} 名匹配学员 × {meta.problemCount} 道题，共 {meta.totalChecks.toLocaleString('zh-CN')} 条检查记录
              </p>
            </div>
          </div>

          {cheatItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              本轮题单无 AI 作弊告警记录。
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">班级</th>
                    <th className="py-3 px-4">学生 ID</th>
                    <th className="py-3 px-4">姓名</th>
                    <th className="py-3 px-4">触发题目</th>
                    <th className="py-3 px-4 text-right">得分</th>
                    <th className="py-3 px-4 min-w-[260px]">核查处理备注（自动保存）</th>
                    <th className="py-3 px-4 text-right">详情</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {cheatItems.map((item) => (
                    <tr key={`${item.student_id}_${item.problem_idx}`} className="hover:bg-rose-50/30">
                      <td className="py-2.5 px-4 font-medium text-slate-700">{item.class_id}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{item.student_id}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{item.student_name}</td>
                      <td className="py-2.5 px-4">
                        <span className="font-mono font-semibold text-rose-700">{item.problem_id}</span>
                        {item.problem_title !== item.problem_id && (
                          <span className="ml-1.5 text-slate-600">{item.problem_title}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-800">
                        {item.score ?? '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          value={store.ojNotes[item.student_id]?.remark || ''}
                          onChange={(e) => store.updateStudentOjNote(item.student_id, { remark: e.target.value })}
                          placeholder="填写核查结论（如：已约谈思路 / 误报解除）..."
                          className="w-full h-8 px-2.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-md focus:outline-none"
                        />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenStudentDrawer(item.student_id, undefined, item.problem_idx)}
                          className="px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-md cursor-pointer"
                        >
                          查看学员
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 5: Roster Match Audit & Excluded Out-of-Roster Accounts */}
      {activeTab === 'audit' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                完课表学员但无 OJ 记录（{meta.unmatchedCount} 人）
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                已计入班级统计分母（记为 0 AC），请核对是否未注册核桃OJ 或学号不一致
              </p>
            </div>
            <div className="max-h-[400px] overflow-y-auto divide-y divide-slate-100 text-xs">
              {students.filter((s) => s.match_type === '无OJ记录').length === 0 ? (
                <div className="py-10 text-center text-slate-400">全员已匹配 OJ 账号</div>
              ) : (
                students
                  .filter((s) => s.match_type === '无OJ记录')
                  .map((s) => (
                    <div key={s.student_id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900">{s.student_name}</span>
                        <span className="ml-2 font-mono text-slate-500">{s.student_id}</span>
                        <span className="ml-2 text-slate-400">· {s.class_id}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenStudentDrawer(s.student_id)}
                        className="text-blue-600 hover:underline cursor-pointer"
                      >
                        备注跟进
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                OJ 题单中非完课表 ID 账号（{outOfRosterAccounts.length} 个）
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                遵循“只统计完课表格中的 ID 学员”规则，以下账号已完全剔除，不参与任何图表与统计
              </p>
            </div>
            <div className="max-h-[400px] overflow-y-auto divide-y divide-slate-100 text-xs">
              {outOfRosterAccounts.length === 0 ? (
                <div className="py-10 text-center text-slate-400">无表外 OJ 账号</div>
              ) : (
                outOfRosterAccounts.map((a, i) => (
                  <div key={`${a.uid}_${i}`} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-medium text-slate-700">{a.uid}</span>
                      <span className="ml-2 text-slate-600">{a.name || a.nickname || a.username || '未命名'}</span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-400">
                      AC {a.solved} · 总分 {a.total} · 已排除
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
