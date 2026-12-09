import { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  CloudUpload,
  Command,
  Database,
  MoreHorizontal,
  Search,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { ReminderStore } from '../hooks/useReminders';
import { fmtClock, relativeText, WEEKDAY_CN, pad2 } from '../utils/reminderParse';

export type ActivePage = 'completion' | 'oj' | 'exam';

export const PAGE_META: Record<ActivePage, { label: string; short: string; icon: typeof BookOpen; key: string }> = {
  completion: { label: '课程完课分析', short: '完课', icon: BookOpen, key: '1' },
  oj: { label: 'OJ 训练追踪', short: 'OJ', icon: BarChart3, key: '2' },
  exam: { label: '比赛考级追踪', short: '考级', icon: Trophy, key: '3' },
};

interface TopNavProps {
  activePage: ActivePage;
  onChangePage: (page: ActivePage) => void;
  onOpenDataHub: () => void;
  onOpenVercelGuide: () => void;
  onOpenReminders: () => void;
  onOpenPalette: () => void;
  onOpenAiFeedback: () => void;
  extensionsEnabled: boolean;
  onToggleExtensions: () => void;
  reminders: ReminderStore;
  badges?: Partial<Record<ActivePage, number>>;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000 * 15);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function TopNav({
  activePage,
  onChangePage,
  onOpenDataHub,
  onOpenVercelGuide,
  onOpenReminders,
  onOpenPalette,
  onOpenAiFeedback,
  extensionsEnabled,
  onToggleExtensions,
  reminders,
  badges = {},
}: TopNavProps) {
  const now = useClock();
  const [moreOpen, setMoreOpen] = useState(false);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const alerting = reminders.alerts.length > 0;
  const next = reminders.nextUp;
  const soon = next && next.when - reminders.now < 60 * 60_000;

  return (
    <header className="no-print sticky top-0 z-40 h-[58px] bg-white/90 backdrop-blur-xl border-b border-slate-200 shadow-[0_2px_10px_rgba(16,24,40,0.05)]">
      <div className="h-full max-w-[1840px] mx-auto px-4 lg:px-6 flex items-center gap-3 lg:gap-5">
        {/* 品牌 */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="w-8 h-8 rounded-[9px] grid place-items-center text-white text-[14px] font-extrabold bg-gradient-to-br from-[#3146c8] to-[#0f8f8a] shadow-[0_4px_12px_rgba(49,70,200,0.28)]">
            教
          </div>
          <div className="hidden sm:block leading-tight">
            <div className="text-[13.5px] font-extrabold text-slate-900 whitespace-nowrap">教学数据看板</div>
            <div className="text-[10px] text-slate-500 whitespace-nowrap">完课 · OJ · 考级 · 智能提醒</div>
          </div>
        </div>

        {/* 分段式页面切换 */}
        <nav
          aria-label="子页面切换"
          role="tablist"
          className="flex items-center gap-1 bg-[#e7edf7] rounded-[11px] p-[3px] shrink-0 overflow-x-auto"
        >
          {(Object.keys(PAGE_META) as ActivePage[]).map((page) => {
            const meta = PAGE_META[page];
            const Icon = meta.icon;
            const active = activePage === page;
            const badge = badges[page];
            return (
              <button
                key={page}
                type="button"
                role="tab"
                aria-selected={active}
                title={`${meta.label}（快捷键 ${meta.key}）`}
                onClick={() => onChangePage(page)}
                className={`relative inline-flex items-center gap-1.5 px-2.5 lg:px-3.5 py-[7px] rounded-[8px] text-[12px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-blue-600 shadow-[0_1px_4px_rgba(20,32,58,0.14)]'
                    : 'text-[#5b6a85] hover:text-slate-900'
                }`}
              >
                <Icon className="w-[15px] h-[15px] shrink-0" />
                <span className="hidden md:inline">{meta.label}</span>
                <span className="md:hidden">{meta.short}</span>
                {!!badge && badge > 0 && (
                  <span
                    className={`ml-0.5 min-w-[18px] px-1.5 py-[1px] rounded-full text-[10px] font-extrabold tabular-nums ${
                      active ? 'bg-blue-50 text-blue-600' : 'bg-[rgba(20,32,58,0.07)] text-[#5c6b86]'
                    }`}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* 智能搜索 */}
        <button
          type="button"
          onClick={onOpenPalette}
          className="hidden lg:flex flex-1 max-w-[340px] items-center gap-2 h-[34px] px-3 rounded-[10px] border border-slate-300 bg-slate-50 text-slate-400 text-[12px] hover:border-blue-400 hover:bg-white transition-colors cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="flex-1 text-left truncate">搜索学员、跳转页面，或输入“明天9点联系家长”</span>
          <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-500">
            {isMac ? <Command className="w-2.5 h-2.5" /> : 'Ctrl'}K
          </kbd>
        </button>

        <div className="ml-auto flex items-center gap-1.5 lg:gap-2 shrink-0">
          {/* 实时时钟 + 下一个提醒 */}
          <button
            type="button"
            onClick={onOpenReminders}
            title={next ? `下一个提醒：${next.r.title}` : '暂无待提醒事项，点击新建'}
            className={`hidden xl:flex items-center gap-2 h-[34px] pl-2.5 pr-3 rounded-[10px] border text-[11px] transition-colors cursor-pointer ${
              soon
                ? 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse-dot" />
            <span className="font-bold tabular-nums text-slate-900">
              {pad2(now.getHours())}:{pad2(now.getMinutes())}
            </span>
            <span className="text-slate-400">周{WEEKDAY_CN[now.getDay()]}</span>
            {next ? (
              <span className="max-w-[180px] truncate">
                · {fmtClock(next.when)} {next.r.title} <b className="font-bold">{relativeText(next.when, reminders.now)}</b>
              </span>
            ) : (
              <span className="text-slate-400">· 无待办提醒</span>
            )}
          </button>

          {/* 提醒铃铛 */}
          <button
            type="button"
            onClick={onOpenPalette}
            aria-label="打开智能搜索"
            className="lg:hidden w-[34px] h-[34px] grid place-items-center rounded-[10px] border border-slate-200 bg-white text-slate-600 hover:text-blue-600 cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenReminders}
            aria-label="提醒中心"
            title="到点提醒中心（快捷键 R）"
            className={`relative w-[34px] h-[34px] grid place-items-center rounded-[10px] border transition-colors cursor-pointer ${
              alerting
                ? 'border-amber-300 bg-amber-50 text-amber-600'
                : 'border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:border-blue-300'
            }`}
          >
            {alerting ? <BellRing className="w-4 h-4 animate-ring" /> : <Bell className="w-4 h-4" />}
            {(alerting || reminders.todayCount > 0) && (
              <span
                className={`absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full text-[9.5px] font-extrabold grid place-items-center text-white ring-2 ring-white ${
                  alerting ? 'bg-rose-500' : 'bg-blue-600'
                }`}
              >
                {alerting ? reminders.alerts.length : reminders.todayCount}
              </span>
            )}
          </button>

          {extensionsEnabled && (
            <button
              type="button"
              onClick={onOpenAiFeedback}
              title="AI 多时期学习反馈 & API Key 配置"
              className="inline-flex items-center gap-1.5 h-[34px] px-2.5 lg:px-3 text-[12px] font-bold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-[10px] whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AI 反馈</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenDataHub}
            className="inline-flex items-center gap-1.5 h-[34px] px-3 lg:px-3.5 text-[12px] font-bold text-white bg-blue-600 rounded-[10px] shadow-[0_4px_14px_rgba(63,91,246,0.28)] hover:-translate-y-px transition-transform whitespace-nowrap cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">数据管理</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-label="更多"
              className="w-[34px] h-[34px] grid place-items-center rounded-[10px] border border-slate-200 bg-white text-slate-600 hover:text-blue-600 cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)} />
                <div className="absolute right-0 top-[42px] z-50 w-56 p-1.5 bg-white border border-slate-200 rounded-xl shadow-[var(--shadow-pop)] animate-pop-in">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenVercelGuide();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-[12px] text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    <CloudUpload className="w-3.5 h-3.5 text-slate-500" />
                    Vercel 部署流程
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenReminders();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-[12px] text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5 text-slate-500" />
                    提醒中心与通知设置
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onToggleExtensions();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-[12px] text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                      扩展功能（档案/AI）
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                        extensionsEnabled ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {extensionsEnabled ? '已开' : '关闭'}
                    </span>
                  </button>
                  <div className="mt-1 pt-1.5 border-t border-slate-100 px-3 pb-1 text-[10.5px] leading-relaxed text-slate-400">
                    快捷键：<b className="text-slate-600">1/2/3</b> 切换页面 · <b className="text-slate-600">R</b> 提醒 ·{' '}
                    <b className="text-slate-600">{isMac ? '⌘' : 'Ctrl'}+K</b> 搜索
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
