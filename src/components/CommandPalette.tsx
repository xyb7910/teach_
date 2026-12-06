import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  CloudUpload,
  Database,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  UserRound,
  Wand2,
  X,
} from 'lucide-react';
import type { DashboardStore } from '../hooks/useDashboardStore';
import type { ReminderStore } from '../hooks/useReminders';
import type { ActivePage } from './TopNav';
import {
  CATEGORY_META,
  dayLabel,
  describeRepeat,
  fmtClock,
  parseReminderText,
} from '../utils/reminderParse';

interface Props {
  open: boolean;
  onClose: () => void;
  store: DashboardStore;
  reminders: ReminderStore;
  onChangePage: (page: ActivePage) => void;
  onOpenStudent: (studentId: string) => void;
  onOpenReminders: () => void;
  onOpenDataHub: () => void;
  onOpenLiveSync: () => void;
  onOpenVercelGuide: () => void;
}

interface PaletteAction {
  id: string;
  group: string;
  title: string;
  sub?: string;
  badge?: string;
  icon: typeof Search;
  accent?: string;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  store,
  reminders,
  onChangePage,
  onOpenStudent,
  onOpenReminders,
  onOpenDataHub,
  onOpenLiveSync,
  onOpenVercelGuide,
}: Props) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [open]);

  const parsedReminder = useMemo(
    () => parseReminderText(query, store.anchoredRoster, reminders.now),
    [query, store.anchoredRoster, reminders.now]
  );

  const ojMap = useMemo(
    () => new Map(store.ojAnalytics.students.map((s) => [s.student_id, s])),
    [store.ojAnalytics.students]
  );

  const items = useMemo<PaletteAction[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteAction[] = [];

    // 1. 自然语言直接创建到点提醒
    if (parsedReminder) {
      const cat = CATEGORY_META[parsedReminder.category];
      list.push({
        id: '__nlp_reminder__',
        group: '智能识别 · 一句话创建提醒',
        title: `创建提醒：「${parsedReminder.title}」`,
        sub: `${dayLabel(parsedReminder.at, reminders.now)} ${fmtClock(parsedReminder.at)}${
          parsedReminder.repeat !== 'none' ? ` · ${describeRepeat(parsedReminder)}` : ''
        }${parsedReminder.studentName ? ` · 学员 ${parsedReminder.studentName}` : ''}`,
        badge: cat.label,
        icon: Wand2,
        accent: '#3f5bf6',
        run: () => {
          reminders.addReminder({
            title: parsedReminder.title,
            at: parsedReminder.at,
            repeat: parsedReminder.repeat,
            days: parsedReminder.days,
            leadMin: parsedReminder.category === 'class' ? 10 : 0,
            category: parsedReminder.category,
            studentId: parsedReminder.studentId,
            studentName: parsedReminder.studentName,
          });
          store.showToast(
            `已创建提醒：${dayLabel(parsedReminder.at, reminders.now)} ${fmtClock(parsedReminder.at)} · ${parsedReminder.title}`
          );
          onClose();
        },
      });
    }

    // 2. 学员搜索
    const matchedStudents = store.anchoredRoster
      .filter((s) => {
        if (!q) return true;
        return (
          s.student_name.toLowerCase().includes(q) ||
          s.student_id.toLowerCase().includes(q) ||
          s.class_id.toLowerCase().includes(q)
        );
      })
      .slice(0, q ? 12 : 5);

    for (const s of matchedStudents) {
      const oj = ojMap.get(s.student_id);
      list.push({
        id: `stu_${s.student_id}`,
        group: q ? '匹配学员' : '近期学员速览',
        title: `${s.student_name} · ${s.class_id}`,
        sub: `ID ${s.student_id} · 完课率 ${(s.completion_rate * 100).toFixed(0)}%${
          oj && store.ojAnalytics.problems.length ? ` · OJ AC ${oj.solved}/${store.ojAnalytics.problems.length}` : ''
        }`,
        badge: s.latest_status,
        icon: UserRound,
        run: () => {
          onOpenStudent(s.student_id);
          onClose();
        },
      });
    }

    // 3. 快捷导航与动作
    const navActions: PaletteAction[] = [
      {
        id: 'nav_completion',
        group: '工作台导航与快捷操作',
        title: '切换到 · 课程完课分析',
        sub: '查看三态构成、风险画像与跟进台账（快捷键 1）',
        icon: BookOpen,
        run: () => {
          onChangePage('completion');
          onClose();
        },
      },
      {
        id: 'nav_oj',
        group: '工作台导航与快捷操作',
        title: '切换到 · OJ 训练追踪',
        sub: '查看刷题四象限、热力矩阵与核桃OJ同步（快捷键 2）',
        icon: BarChart3,
        run: () => {
          onChangePage('oj');
          onClose();
        },
      },
      {
        id: 'nav_exam',
        group: '工作台导航与快捷操作',
        title: '切换到 · 比赛考级追踪',
        sub: '查看等级题单进度、冲刺计划与考前日志（快捷键 3）',
        icon: Trophy,
        run: () => {
          onChangePage('exam');
          onClose();
        },
      },
      {
        id: 'act_reminders',
        group: '工作台导航与快捷操作',
        title: '打开到点提醒中心',
        sub: `当前 ${reminders.upcoming.length} 条待提醒 · 支持提示音与桌面通知（快捷键 R）`,
        icon: Bell,
        run: () => {
          onClose();
          onOpenReminders();
        },
      },
      {
        id: 'act_datahub',
        group: '工作台导航与快捷操作',
        title: '数据管理与导入备份',
        sub: '导入完课 Excel / OJ 成绩单 / JSON 全量备份',
        icon: Database,
        run: () => {
          onClose();
          onOpenDataHub();
        },
      },
      {
        id: 'act_livesync',
        group: '工作台导航与快捷操作',
        title: '配置核桃OJ 实时同步',
        sub: '自动拉取最新题单 AC 记录与查重标记',
        icon: RefreshCw,
        run: () => {
          onClose();
          onOpenLiveSync();
        },
      },
      {
        id: 'act_sample',
        group: '工作台导航与快捷操作',
        title: '载入示例教研数据',
        sub: '一键生成完整完课、OJ 与考级演示数据',
        icon: Sparkles,
        run: () => {
          store.loadSampleData();
          onClose();
        },
      },
      {
        id: 'act_vercel',
        group: '工作台导航与快捷操作',
        title: '查看 Vercel 部署流程指南',
        sub: '检查云函数连通性与上线步骤',
        icon: CloudUpload,
        run: () => {
          onClose();
          onOpenVercelGuide();
        },
      },
    ];

    for (const act of navActions) {
      if (!q || act.title.toLowerCase().includes(q) || (act.sub && act.sub.toLowerCase().includes(q))) {
        list.push(act);
      }
    }

    return list;
  }, [
    query,
    parsedReminder,
    store,
    reminders,
    ojMap,
    onChangePage,
    onOpenStudent,
    onOpenReminders,
    onOpenDataHub,
    onOpenLiveSync,
    onOpenVercelGuide,
    onClose,
  ]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const grouped: { group: string; rows: { item: PaletteAction; idx: number }[] }[] = [];
  items.forEach((item, idx) => {
    const last = grouped[grouped.length - 1];
    if (last && last.group === item.group) last.rows.push({ item, idx });
    else grouped.push({ group: item.group, rows: [{ item, idx }] });
  });

  return (
    <div
      className="no-print fixed inset-0 z-[65] flex items-start justify-center pt-[11vh] px-4 bg-slate-900/35 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[600px] bg-white border border-slate-200 rounded-2xl shadow-[0_24px_70px_rgba(16,24,40,0.24)] overflow-hidden animate-pop-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="智能搜索与快捷指令"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200">
          <Search className="w-4 h-4 text-blue-600 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
              } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                items[activeIdx]?.run();
              }
            }}
            placeholder="搜索学员姓名 / ID / 班级，或直接输入：明天上午9点联系张小明家长…"
            className="flex-1 min-w-0 text-[13.5px] text-slate-900 placeholder:text-slate-400 bg-transparent outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              aria-label="清空"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="px-1.5 py-0.5 text-[10px] font-bold text-slate-400 bg-slate-100 border border-slate-200 rounded">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-slate-400">
              未找到匹配结果，试试输入时间短语如「今晚8点半 课后跟进」直接创建提醒
            </div>
          ) : (
            grouped.map((g) => (
              <div key={g.group} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1 text-[10.5px] font-extrabold text-slate-400">{g.group}</div>
                {g.rows.map(({ item, idx }) => {
                  const Icon = item.icon;
                  const active = idx === activeIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={item.run}
                      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                        active ? 'bg-blue-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg grid place-items-center shrink-0 ${
                          active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[12.5px] font-bold truncate">{item.title}</span>
                        {item.sub && (
                          <span className="block text-[11px] text-slate-500 truncate">{item.sub}</span>
                        )}
                      </span>
                      {item.badge && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 shrink-0">
                          {item.badge}
                        </span>
                      )}
                      <ArrowRight
                        className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                          active ? 'opacity-100 text-blue-600' : 'opacity-0'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <AlarmClock className="w-3 h-3 text-blue-600" />
            支持自然语言时间：30分钟后 / 今晚8点半 / 每周一三五 19:00
          </span>
          <span>↑↓ 选择 · ↵ 执行</span>
        </div>
      </div>
    </div>
  );
}
