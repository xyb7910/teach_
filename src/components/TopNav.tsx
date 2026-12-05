import { CloudUpload, Database } from 'lucide-react';

export type ActivePage = 'completion' | 'oj' | 'exam';

interface TopNavProps {
  activePage: ActivePage;
  onChangePage: (page: ActivePage) => void;
  onOpenDataHub: () => void;
  onOpenVercelGuide: () => void;
}

export function TopNav({
  activePage,
  onChangePage,
  onOpenDataHub,
  onOpenVercelGuide,
}: TopNavProps) {
  return (
    <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Single-line brand title */}
      <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
        教学数据看板
      </span>

      {/* Zone 2: Clean text navigation links for three sub-pages */}
      <nav aria-label="子页面切换" className="flex items-center gap-7 h-full">
        <button
          type="button"
          onClick={() => onChangePage('completion')}
          className={`relative h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activePage === 'completion'
              ? 'text-blue-600'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          课程完课分析
          {activePage === 'completion' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onChangePage('oj')}
          className={`relative h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activePage === 'oj'
              ? 'text-blue-600'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          OJ 训练追踪
          {activePage === 'oj' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onChangePage('exam')}
          className={`relative h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activePage === 'exam'
              ? 'text-blue-600'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          比赛考级追踪
          {activePage === 'exam' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />
          )}
        </button>
      </nav>

      {/* Zone 3: Deployment guide + primary Data Hub button */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenVercelGuide}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <CloudUpload className="w-3.5 h-3.5 text-slate-600" />
          Vercel 部署流程
        </button>
        <button
          type="button"
          onClick={onOpenDataHub}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Database className="w-3.5 h-3.5" />
          数据管理与备份
        </button>
      </div>
    </header>
  );
}
