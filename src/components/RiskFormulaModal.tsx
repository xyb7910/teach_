import { useEffect } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { DEFAULT_RISK_WEIGHTS, type RiskWeightConfig } from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';

interface Props {
  open: boolean;
  onClose: () => void;
  store: DashboardStore;
}

interface SliderRow {
  key: keyof RiskWeightConfig;
  label: string;
  desc: string;
  min: number;
  max: number;
  unit?: string;
}

const COURSE_SLIDERS: SliderRow[] = [
  { key: 'absentWeight', label: '课程未到课扣分比重', desc: '本周状态为「未到课」时的基础风险分', min: 0, max: 60 },
  { key: 'partialWeight', label: '到课未完课扣分比重', desc: '本周状态为「到课未完课」时的基础风险分', min: 0, max: 50 },
  { key: 'completionRateWeight', label: '历史完课率缺失比重', desc: '历史完课率为 0% 时最多累加的分值', min: 0, max: 50 },
];

const OJ_SLIDERS: SliderRow[] = [
  { key: 'ojUnmatchedWeight', label: '无 OJ 记录比重', desc: '未匹配到任何 OJ 刷题记录时的风险分', min: 0, max: 50 },
  { key: 'ojZeroAttemptWeight', label: 'OJ 零提交比重', desc: '已匹配账号但尚未提交任何题目时的风险分', min: 0, max: 50 },
  { key: 'ojAcRateWeight', label: 'OJ AC率缺失比重', desc: 'AC 率为 0% 时按缺失比例累加的最高分值', min: 0, max: 50 },
  { key: 'ojCheatWeight', label: 'AI 作弊单次惩罚', desc: '每处 AI 作弊标记累加分值（上限 1.5 倍）', min: 0, max: 30 },
  { key: 'ojMaxCap', label: 'OJ 维度总上限', desc: 'OJ 部分对总风险分的封顶贡献', min: 10, max: 70 },
];

const THRESHOLD_SLIDERS: SliderRow[] = [
  { key: 'highCriticalThreshold', label: '极高风险阈值', desc: '总分 ≥ 此值判定为「极高风险」', min: 50, max: 95 },
  { key: 'highThreshold', label: '高风险阈值', desc: '总分 ≥ 此值判定为「高风险」', min: 30, max: 80 },
  { key: 'mediumThreshold', label: '中风险阈值', desc: '总分 ≥ 此值判定为「中风险」', min: 10, max: 50 },
];

export function RiskFormulaModal({ open, onClose, store }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const w = store.riskWeights;
  const isDefault = (Object.keys(DEFAULT_RISK_WEIGHTS) as (keyof RiskWeightConfig)[]).every(
    (k) => w[k] === DEFAULT_RISK_WEIGHTS[k]
  );

  const renderGroup = (title: string, rows: SliderRow[]) => (
    <div className="space-y-3">
      <div className="text-xs font-extrabold text-slate-800 border-b border-slate-100 pb-1.5">{title}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {rows.map((row) => (
          <div key={row.key} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">{row.label}</span>
              <span className="font-mono text-xs font-extrabold text-blue-600 tabular-nums">
                {w[row.key]} 分
              </span>
            </div>
            <input
              type="range"
              min={row.min}
              max={row.max}
              value={w[row.key]}
              onChange={(e) => store.setRiskWeights({ [row.key]: Number(e.target.value) })}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="text-[11px] text-slate-500 flex items-center justify-between">
              <span>{row.desc}</span>
              <span className="text-slate-400 font-mono">默认 {DEFAULT_RISK_WEIGHTS[row.key]}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-pop-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="自定义风险等级计算公式比重"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-gradient-to-r from-[#eef2ff] to-[#f8fafc]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white grid place-items-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">自定义风险等级计算公式比重</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                调整即刻生效，自动重算完课页、OJ 页与智能预警中的全量学员风险等级
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <div className="px-3.5 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 leading-relaxed">
            <strong>当前公式：</strong>
            总风险分 = min(100, 课程状态分(未到课 {w.absentWeight} / 未完课 {w.partialWeight}) + (1 - 完课率) × {w.completionRateWeight} + min({w.ojMaxCap}, OJ 风险分))；无 OJ 时按课程维度占比折算为百分制。
          </div>

          {renderGroup('一、课程完课维度比重', COURSE_SLIDERS)}
          {renderGroup('二、OJ 刷题维度比重', OJ_SLIDERS)}
          {renderGroup('三、风险等级判定阈值', THRESHOLD_SLIDERS)}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={store.resetRiskWeights}
            disabled={isDefault}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-45 rounded-xl cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            恢复默认权重
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-white bg-blue-600 rounded-xl shadow-[0_4px_14px_rgba(63,91,246,0.28)] cursor-pointer"
          >
            完成并应用
          </button>
        </div>
      </div>
    </div>
  );
}
