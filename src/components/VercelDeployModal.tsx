import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  CheckSquare,
  CloudUpload,
  Copy,
  Download,
  GitBranch,
  Globe,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import type { DashboardStore } from '../hooks/useDashboardStore';
import { exportUnifiedBackupJson } from '../utils/parsers';

interface VercelDeployModalProps {
  open: boolean;
  store: DashboardStore;
  onClose: () => void;
}

const CHECKLIST_STORAGE_KEY = 'teachingDashboardVercelChecklistV1';

const GIT_INIT_CMD = `git init
git add .
git commit -m "init: teaching analytics dashboard"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main`;

const VERCEL_CLI_CMD = `npm i -g vercel
vercel login
vercel --prod`;

const VERIFY_STEPS = [
  {
    id: 'step1',
    title: '1. 导出项目源码并推送到 GitHub 仓库',
    detail:
      '将当前项目代码下载到本地后，在 GitHub 新建私有或公开仓库（推荐私有仓库），通过下方 Git 命令或 GitHub Desktop 推送全部文件（含 vercel.json 与 api/ 目录）。',
  },
  {
    id: 'step2',
    title: '2. 登录 Vercel 并导入 GitHub 仓库',
    detail:
      '打开 vercel.com 使用 GitHub 账号登录，点击右上角「Add New…」→「Project」，在仓库列表中找到刚推送的仓库并点击「Import」。',
  },
  {
    id: 'step3',
    title: '3. 核对构建参数（项目已内置 vercel.json 自动识别）',
    detail:
      'Framework Preset 选择 Vite，Build Command 为 npm run build，Output Directory 为 dist。本看板所有业务与 HTOJ 代理无需必填环境变量即可直接上线。',
  },
  {
    id: 'step4',
    title: '4. 点击 Deploy 等待构建完成（约 30–60 秒）',
    detail:
      'Vercel 会自动编译前端静态页面并将 api/health.ts 与 api/htoj/training-status.ts 部署为 Serverless 接口。构建完成后即可获得专属 HTTPS 域名。',
  },
  {
    id: 'step5',
    title: '5. 验证上线状态并迁移历史教学数据',
    detail:
      '打开部署后的线上网址，点击下方「检测 /api/health 接口」确认代理畅通；若当前浏览器已有数据，请先导出完整 JSON 备份，在新域名中一键恢复。',
  },
];

export function VercelDeployModal({ open, store, onClose }: VercelDeployModalProps) {
  const [method, setMethod] = useState<'github' | 'cli'>('github');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [healthState, setHealthState] = useState<{
    checking: boolean;
    ok?: boolean;
    message?: string;
  }>({ checking: false });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedSteps));
    } catch {
      // ignore storage errors
    }
  }, [checkedSteps]);

  if (!open) return null;

  const doneCount = VERIFY_STEPS.filter((s) => checkedSteps[s.id]).length;

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      store.showToast('命令已复制到剪贴板');
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      store.showToast('当前环境限制剪贴板访问，请手动选中复制');
    }
  };

  const toggleStep = (id: string) => {
    setCheckedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const checkApiHealth = async () => {
    setHealthState({ checking: true });
    try {
      const resp = await fetch('/api/health');
      const data = await resp.json();
      if (resp.ok && data?.ok) {
        setHealthState({
          checking: false,
          ok: true,
          message: `接口正常（HTTP ${resp.status} · ${data.timestamp || '已响应'}）`,
        });
      } else {
        setHealthState({
          checking: false,
          ok: false,
          message: `接口返回异常（HTTP ${resp.status}）`,
        });
      }
    } catch (err) {
      setHealthState({
        checking: false,
        ok: false,
        message: err instanceof Error ? err.message : '请求失败',
      });
    }
  };

  const handleBackupNow = () => {
    exportUnifiedBackupJson(store.buildBackupPayload());
    store.showToast('完整 JSON 备份已导出，可在部署后的 Vercel 网址中一键恢复');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <CloudUpload className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">Vercel 线上搭建与部署流程</h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                项目已内置 vercel.json 与 Serverless 代理函数，支持 GitHub 自动部署或 CLI 一键发布
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 overflow-y-auto space-y-6 text-xs">
          {/* Pre-flight configuration summary */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">项目部署配置状态（已预置就绪）</h3>
              <button
                type="button"
                disabled={healthState.checking}
                onClick={checkApiHealth}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Activity className="w-3.5 h-3.5 text-blue-600" />
                {healthState.checking ? '检测中...' : '检测 /api/health 接口'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-[11px] text-slate-500">框架预设</div>
                <div className="mt-1 font-mono font-semibold text-slate-900">Vite</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-[11px] text-slate-500">构建命令</div>
                <div className="mt-1 font-mono font-semibold text-slate-900">npm run build</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-[11px] text-slate-500">输出目录</div>
                <div className="mt-1 font-mono font-semibold text-slate-900">dist</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-[11px] text-slate-500">云函数代理</div>
                <div className="mt-1 font-mono font-semibold text-emerald-700">api/**/*.ts (30s)</div>
              </div>
            </div>

            {healthState.message && (
              <div
                className={`p-2.5 rounded-lg border flex items-center gap-2 ${
                  healthState.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{healthState.message}</span>
              </div>
            )}
          </section>

          {/* Deployment Method Switcher */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => setMethod('github')}
                  className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    method === 'github'
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  方式一：GitHub + Vercel 控制台（推荐）
                </button>
                <button
                  type="button"
                  onClick={() => setMethod('cli')}
                  className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    method === 'cli'
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Terminal className="w-3.5 h-3.5" />
                  方式二：Vercel CLI 命令行部署
                </button>
              </div>
              {method === 'github' && (
                <span className="pb-2 text-[11px] font-mono tabular-nums text-slate-500">
                  已完成 {doneCount} / {VERIFY_STEPS.length} 步
                </span>
              )}
            </div>

            {method === 'github' ? (
              <div className="space-y-4">
                {/* Interactive 5-step checklist */}
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {VERIFY_STEPS.map((step) => {
                    const done = Boolean(checkedSteps[step.id]);
                    return (
                      <div
                        key={step.id}
                        className={`px-4 py-3 flex items-start gap-3 transition-colors ${
                          done ? 'bg-emerald-50/40' : 'bg-white hover:bg-slate-50/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleStep(step.id)}
                          className="mt-0.5 text-slate-400 hover:text-blue-600 cursor-pointer shrink-0"
                          aria-label={`标记步骤 ${step.title}`}
                        >
                          {done ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                        <div className="min-w-0 space-y-1">
                          <div
                            className={`font-semibold ${
                              done ? 'text-emerald-800 line-through' : 'text-slate-900'
                            }`}
                          >
                            {step.title}
                          </div>
                          <p className="text-slate-600 leading-relaxed">{step.detail}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Copyable Git commands */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-semibold text-slate-700">
                      步骤 1 参考命令：推送源码到 GitHub 仓库
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('git', GIT_INIT_CMD)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
                    >
                      {copiedId === 'git' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          已复制
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          复制命令
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-3.5 bg-slate-900 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto">
                    {GIT_INIT_CMD}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-slate-700 leading-relaxed">
                  <div className="font-semibold text-slate-900">适合本地开发快速上线（无需新建 GitHub 仓库）</div>
                  <p>
                    确保本机已安装 Node.js 18+，在解压后的项目根目录打开终端，依次执行下方 3 条命令。首次运行时按回车接受默认配置（Vercel 会自动读取根目录 vercel.json），完成后终端会直接输出线上 HTTPS 访问链接。
                  </p>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Vercel CLI 一键部署命令</span>
                    <button
                      type="button"
                      onClick={() => copyText('cli', VERCEL_CLI_CMD)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
                    >
                      {copiedId === 'cli' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          已复制
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          复制命令
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-3.5 bg-slate-900 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto">
                    {VERCEL_CLI_CMD}
                  </pre>
                </div>
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* Custom Domain & Data Migration Tips */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-blue-600" />
                绑定自定义域名与国内访问建议
              </div>
              <p className="text-slate-600 leading-relaxed">
                Vercel 默认分配的 <span className="font-mono">.vercel.app</span> 域名在部分网络环境下可能访问缓慢。建议在 Vercel 项目「Settings → Domains」绑定自己的二级域名（例如 <span className="font-mono">teach.yourdomain.com</span>），按页面提示添加 CNAME 解析即可获得稳定 HTTPS 访问。
              </p>
            </div>

            <div className="p-4 bg-blue-50/50 border border-blue-200 rounded-xl space-y-2.5">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Download className="w-4 h-4 text-blue-600" />
                换域名无损迁移本地数据
              </div>
              <p className="text-slate-600 leading-relaxed">
                完课表、OJ 题单、比赛考级台账与单人跟进日志均保存在浏览器本地存储（按域名隔离）。部署到新 Vercel 域名后，可先在此处导出完整 JSON 备份，再在新网址的「数据管理与备份」中一键导入恢复。
              </p>
              <button
                type="button"
                onClick={handleBackupNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                立即导出完整 JSON 备份
              </button>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            项目根目录已同步附带 README.md，推送到 GitHub 后可随时查阅完整部署文档
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
