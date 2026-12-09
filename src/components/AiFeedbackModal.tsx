import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardList,
  Copy,
  Download,
  FileText,
  KeyRound,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { FEEDBACK_PERIODS, type FeedbackPeriodId } from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import {
  AI_PROVIDER_PRESETS,
  feedbackKey,
  generateStudentFeedback,
} from '../utils/aiFeedback';
import {
  downloadCustomAssessmentTemplateXlsx,
  exportStudentFeedbacksMarkdown,
  exportStudentFeedbacksXlsx,
  parseCustomAssessmentsExcel,
} from '../utils/parsers';
import { followKey } from '../utils/analytics';

interface Props {
  open: boolean;
  onClose: () => void;
  store: DashboardStore;
}

type ModalTab = 'generate' | 'assessments' | 'dimensions' | 'apikey';

export function AiFeedbackModal({ open, onClose, store }: Props) {
  const [modalTab, setModalTab] = useState<ModalTab>('generate');
  const [period, setPeriod] = useState<FeedbackPeriodId>('regular');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const [refineText, setRefineText] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showKey, setShowKey] = useState(false);

  // New custom dimension form
  const [newDimName, setNewDimName] = useState('');
  const [newDimGuide, setNewDimGuide] = useState('');

  // Province policy editor
  const [policyProvince, setPolicyProvince] = useState('北京');
  const [policyContent, setPolicyContent] = useState('');

  useEffect(() => {
    if (!open) return;
    if (!selectedStudentId && store.anchoredRoster.length > 0) {
      setSelectedStudentId(store.anchoredRoster[0].student_id);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, selectedStudentId, store.anchoredRoster]);

  useEffect(() => {
    setPolicyContent(store.provincePolicies[policyProvince] || '');
  }, [policyProvince, store.provincePolicies]);

  const classes = useMemo(
    () => Array.from(new Set(store.anchoredRoster.map((s) => s.class_id))).sort(),
    [store.anchoredRoster]
  );

  const scopedRoster = useMemo(
    () =>
      classFilter === 'all'
        ? store.anchoredRoster
        : store.anchoredRoster.filter((s) => s.class_id === classFilter),
    [store.anchoredRoster, classFilter]
  );

  const rosterNameMap = useMemo(
    () => new Map(store.anchoredRoster.map((s) => [s.student_id, s.student_name])),
    [store.anchoredRoster]
  );

  if (!open) return null;

  const activeStudent =
    scopedRoster.find((s) => s.student_id === selectedStudentId) || scopedRoster[0] || null;

  const activeFb = activeStudent
    ? store.studentFeedbacks[feedbackKey(activeStudent.student_id, period)]
    : undefined;

  const handleUploadApiKeyFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setStatusMsg(null);
    try {
      const text = await file.text();
      let apiKey = '';
      let baseUrl = '';
      let model = '';

      if (file.name.endsWith('.json')) {
        const obj = JSON.parse(text) as Record<string, unknown>;
        apiKey = String(obj.apiKey || obj.api_key || obj.OPENAI_API_KEY || obj.key || '').trim();
        baseUrl = String(obj.baseUrl || obj.base_url || obj.OPENAI_BASE_URL || '').trim();
        model = String(obj.model || obj.OPENAI_MODEL || '').trim();
      } else {
        const mEnv = text.match(/(?:OPENAI_API_KEY|API_KEY|DEEPSEEK_API_KEY)\s*[=:]\s*['"]?([^\s'"\r\n]+)/i);
        const mSk = text.match(/(sk-[A-Za-z0-9\-_]{16,})/);
        apiKey = (mEnv?.[1] || mSk?.[1] || text.trim()).trim();
        const mBase = text.match(/(?:BASE_URL|OPENAI_BASE_URL)\s*[=:]\s*['"]?([^\s'"\r\n]+)/i);
        if (mBase?.[1]) baseUrl = mBase[1].trim();
        const mModel = text.match(/(?:MODEL|OPENAI_MODEL)\s*[=:]\s*['"]?([^\s'"\r\n]+)/i);
        if (mModel?.[1]) model = mModel[1].trim();
      }

      if (!apiKey) {
        setStatusMsg({ type: 'err', text: '未能在文件中识别到有效的 API Key' });
        return;
      }

      store.setAiConfig({
        apiKey,
        ...(baseUrl ? { baseUrl } : {}),
        ...(model ? { model } : {}),
        rememberKey: true,
      });
      setStatusMsg({ type: 'ok', text: `已从 ${file.name} 导入 API Key 并保存至本机` });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '读取 API Key 文件失败',
      });
    }
  };

  const handleUploadAssessments = async (files: FileList | null) => {
    if (!files?.length) return;
    setStatusMsg(null);
    try {
      let total = 0;
      for (const file of Array.from(files)) {
        const items = await parseCustomAssessmentsExcel(file);
        store.importCustomAssessmentsBatch(items, 'append');
        total += items.length;
      }
      setStatusMsg({
        type: 'ok',
        text: `成功导入 ${total} 条自定义考核记录，生成学习反馈时将自动引用`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '考核表格解析失败',
      });
    }
  };

  const buildStudentArgs = (studentId: string) => {
    const stu = store.anchoredRoster.find((s) => s.student_id === studentId)!;
    const oj = store.ojAnalytics.students.find((x) => x.student_id === studentId) || null;
    const exam = store.examAnalytics.students.find((x) => x.student_id === studentId) || null;
    const prof = store.studentProfiles[studentId] || null;
    const assessments = store.customAssessments.filter((a) => a.studentId === studentId);
    const fKey = followKey(stu.class_id, stu.student_id, stu.latest_week);
    return {
      student: stu,
      ojStudent: oj,
      examStudent: exam,
      personalProfile: prof,
      assessments,
      dimensions: store.feedbackDimensions,
      provincePolicies: store.provincePolicies,
      courseRemark: store.reasons[fKey] || '',
      reasonTags: store.reasonTags[fKey] || [],
      period,
      config: store.aiConfig,
    };
  };

  const handleGenerateOne = async (studentId: string, refineInstruction?: string) => {
    const stu = store.anchoredRoster.find((s) => s.student_id === studentId);
    if (!stu) return;
    setGeneratingId(studentId);
    setStatusMsg(null);
    try {
      const curFb = store.studentFeedbacks[feedbackKey(studentId, period)];
      const res = await generateStudentFeedback({
        ...buildStudentArgs(studentId),
        existingContent: refineInstruction ? curFb?.content : undefined,
        refineInstruction,
      });
      store.saveStudentFeedback(studentId, period, res.content, res.generatedBy);
      setStatusMsg({
        type: 'ok',
        text: `已为 ${stu.student_name} ${refineInstruction ? '优化' : '生成'}「${
          FEEDBACK_PERIODS.find((p) => p.id === period)?.label
        }」学习反馈（${res.generatedBy === 'ai' ? 'AI 模型' : '内嵌智能逻辑'}）`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '生成失败，请检查 API Key 或网络',
      });
    } finally {
      setGeneratingId(null);
    }
  };

  const handleBatchGenerate = async () => {
    if (!scopedRoster.length || batchRunning) return;
    setBatchRunning(true);
    setBatchProgress({ done: 0, total: scopedRoster.length });
    setStatusMsg(null);
    let okCount = 0;
    let errText = '';

    for (let i = 0; i < scopedRoster.length; i++) {
      const stu = scopedRoster[i];
      try {
        const res = await generateStudentFeedback(buildStudentArgs(stu.student_id));
        store.saveStudentFeedback(stu.student_id, period, res.content, res.generatedBy);
        okCount++;
      } catch (err) {
        errText = err instanceof Error ? err.message : '部分生成异常';
        if (i === 0 && store.aiConfig.apiKey.trim()) break;
      }
      setBatchProgress({ done: i + 1, total: scopedRoster.length });
    }

    setBatchRunning(false);
    setStatusMsg(
      errText && okCount === 0
        ? { type: 'err', text: errText }
        : {
            type: 'ok',
            text: `批量生成完成：成功 ${okCount} / ${scopedRoster.length} 名学员${errText ? `（部分异常：${errText}）` : ''}`,
          }
    );
  };

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-pop-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="AI 学习反馈中心"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-gradient-to-r from-[#eef2ff] to-[#f8fafc]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white grid place-items-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">AI 多时期学习反馈中心（扩展功能）</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                支持自定义上传考核、自定义反馈维度（难度/重点强调/后续考级建议/当地政策）与 API Key 配置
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

        {/* Sub-navigation tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-200 bg-slate-50/70 flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'generate' as const, label: '1. 生成反馈与导出', icon: Wand2 },
            {
              id: 'assessments' as const,
              label: `2. 自定义上传考核 (${store.customAssessments.length})`,
              icon: ClipboardList,
            },
            {
              id: 'dimensions' as const,
              label: `3. 反馈维度与当地政策 (${store.feedbackDimensions.filter((d) => d.enabled).length}/${store.feedbackDimensions.length})`,
              icon: SlidersHorizontal,
            },
            {
              id: 'apikey' as const,
              label: `4. API Key 配置${store.aiConfig.apiKey ? '（已配置）' : ''}`,
              icon: KeyRound,
            },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setModalTab(t.id);
                  setStatusMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                  modalTab === t.id
                    ? 'bg-white text-blue-600 border-blue-200 shadow-xs'
                    : 'bg-transparent text-slate-600 border-transparent hover:bg-white/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {statusMsg && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border font-medium ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {/* TAB 1: Generate & Export */}
          {modalTab === 'generate' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {FEEDBACK_PERIODS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPeriod(p.id)}
                      title={p.desc}
                      className={`px-3 py-1.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                        period === p.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  <div className="inline-flex items-center gap-1.5 ml-1 pl-2 border-l border-slate-200">
                    <span className="text-[11px] font-semibold text-slate-500">老师称呼:</span>
                    <input
                      type="text"
                      value={store.aiConfig.teacherName || ''}
                      onChange={(e) => store.setAiConfig({ teacherName: e.target.value })}
                      placeholder="如：陈老师"
                      maxLength={12}
                      className="w-24 h-8 px-2 text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    className="h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="all">全部班级（{store.anchoredRoster.length} 人）</option>
                    {classes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={batchRunning || !scopedRoster.length}
                    onClick={handleBatchGenerate}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {batchRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        批量生成中 ({batchProgress.done}/{batchProgress.total})
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-3.5 h-3.5" />
                        批量生成本期反馈
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      exportStudentFeedbacksXlsx(scopedRoster, store.studentProfiles, store.studentFeedbacks);
                      store.showToast('已导出全班学习反馈 Excel 报告');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    导出 Excel
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      exportStudentFeedbacksMarkdown(scopedRoster, store.studentProfiles, store.studentFeedbacks);
                      store.showToast('已导出学习反馈 Markdown 文档');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    导出 Markdown
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 min-h-[320px]">
                <div className="md:col-span-4 border border-slate-200 rounded-xl overflow-hidden flex flex-col max-h-[400px]">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                    学员列表（{scopedRoster.length}）
                  </div>
                  <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
                    {scopedRoster.map((s) => {
                      const hasFb = Boolean(store.studentFeedbacks[feedbackKey(s.student_id, period)]);
                      const active = activeStudent?.student_id === s.student_id;
                      return (
                        <button
                          key={s.student_id}
                          type="button"
                          onClick={() => setSelectedStudentId(s.student_id)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                            active ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{s.student_name}</div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {s.class_id} · 完课 {(s.completion_rate * 100).toFixed(0)}%
                              {store.studentProfiles[s.student_id]?.province
                                ? ` · ${store.studentProfiles[s.student_id].province}`
                                : ''}
                            </div>
                          </div>
                          {hasFb && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 shrink-0">
                              <Check className="w-2.5 h-2.5" />
                              已生成
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {scopedRoster.length === 0 && (
                      <div className="p-6 text-center text-slate-400">暂无在班学员，请先导入完课表</div>
                    )}
                  </div>
                </div>

                <div className="md:col-span-8 border border-slate-200 rounded-xl p-4 flex flex-col gap-3 bg-white">
                  {activeStudent ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-extrabold text-slate-900">{activeStudent.student_name}</span>
                          <span className="ml-2 font-mono text-slate-400">{activeStudent.student_id}</span>
                          {store.studentProfiles[activeStudent.student_id]?.province && (
                            <span className="ml-2 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold">
                              {store.studentProfiles[activeStudent.student_id].province}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={generatingId === activeStudent.student_id}
                            onClick={() => handleGenerateOne(activeStudent.student_id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
                          >
                            {generatingId === activeStudent.student_id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            {activeFb ? '重新生成' : '立即生成'}
                          </button>
                          {activeFb?.content && (
                            <button
                              type="button"
                              onClick={async () => {
                                await navigator.clipboard.writeText(activeFb.content);
                                store.showToast('已复制到剪贴板');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              复制
                            </button>
                          )}
                        </div>
                      </div>

                      <textarea
                        rows={10}
                        value={activeFb?.content || ''}
                        onChange={(e) =>
                          store.saveStudentFeedback(activeStudent.student_id, period, e.target.value, 'manual')
                        }
                        placeholder="点击右上角「立即生成」，将自动按已启用维度（完课表现、最近学习难度、学习内容重点强调、后续考级比赛建议、当地政策等）生成学习反馈，也可直接手动编辑..."
                        className="w-full p-3 text-xs leading-relaxed bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-slate-800 focus:outline-none resize-y"
                      />

                      {activeFb?.content && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500">一键优化：</span>
                          {[
                            '更温和鼓励，适合微信发给家长',
                            '更严谨具体，列出薄弱题型和每天训练计划',
                            '精简成250字以内重点摘要',
                          ].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={generatingId === activeStudent.student_id}
                              onClick={() => handleGenerateOne(activeStudent.student_id, preset)}
                              className="px-2 py-1 text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 rounded-md cursor-pointer"
                            >
                              {preset}
                            </button>
                          ))}
                          <div className="flex items-center gap-1 flex-1 min-w-[200px]">
                            <input
                              type="text"
                              value={refineText}
                              onChange={(e) => setRefineText(e.target.value)}
                              placeholder="输入自定义优化要求..."
                              className="flex-1 h-7 px-2 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
                            />
                            <button
                              type="button"
                              disabled={!refineText.trim() || generatingId === activeStudent.student_id}
                              onClick={() => {
                                handleGenerateOne(activeStudent.student_id, refineText.trim());
                                setRefineText('');
                              }}
                              className="px-2.5 h-7 font-bold text-white bg-slate-800 hover:bg-slate-900 disabled:opacity-40 rounded-md cursor-pointer"
                            >
                              优化
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: Custom Assessments */}
          {modalTab === 'assessments' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">自定义上传考核成绩与评语</h3>
                  <p className="text-slate-500 mt-0.5">
                    上传阶段测试、模拟考或知识点考核记录（含考核名称、得分、学习难度、重点知识点、评语），生成反馈时将自动结合引用
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    downloadCustomAssessmentTemplateXlsx(store.anchoredRoster);
                    store.showToast('已下载自定义考核导入模板');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  下载考核模板
                </button>
              </div>

              <label className="flex items-center justify-center gap-3 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl py-5 px-4 cursor-pointer bg-slate-50 hover:bg-blue-50/40 transition-colors">
                <Upload className="w-5 h-5 text-blue-600" />
                <div>
                  <div className="font-semibold text-slate-800">点击上传考核成绩 Excel / CSV（支持多选）</div>
                  <div className="text-slate-500 mt-0.5">支持 .xlsx / .xls / .csv，按「学生ID」自动关联学员</div>
                </div>
                <input
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadAssessments(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                  已导入考核记录（{store.customAssessments.length} 条）
                </div>
                <div className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
                  {store.customAssessments.length === 0 ? (
                    <div className="p-8 text-center text-slate-400">暂无自定义考核记录，请先下载模板填写并上传</div>
                  ) : (
                    store.customAssessments.map((a) => (
                      <div key={a.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {rosterNameMap.get(a.studentId) || a.studentId}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">{a.studentId}</span>
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-[11px]">
                              {a.assessmentName}
                            </span>
                            {a.score && (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[11px]">
                                {a.score}
                              </span>
                            )}
                            {a.difficulty && (
                              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[11px]">
                                难度：{a.difficulty}
                              </span>
                            )}
                            {a.date && <span className="text-[11px] text-slate-400">{a.date}</span>}
                          </div>
                          {(a.keyTopics || a.comment) && (
                            <div className="text-[11px] text-slate-600">
                              {a.keyTopics && <span>重点：{a.keyTopics}</span>}
                              {a.keyTopics && a.comment && <span className="mx-1.5">·</span>}
                              {a.comment && <span>评语：{a.comment}</span>}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => store.removeCustomAssessment(a.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Feedback Dimensions & Province Policies */}
          {modalTab === 'dimensions' && (
            <div className="space-y-5">
              {/* Custom Dimensions */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">自定义学习反馈维度</h3>
                    <p className="text-slate-500 mt-0.5">
                      内嵌默认包含「最近学习难度」「学习内容重点强调」「后续考级比赛建议」「当地的政策与升学参考」，可自由增删或调整指导说明
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={store.resetFeedbackDimensions}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    恢复默认维度
                  </button>
                </div>

                <div className="space-y-2">
                  {store.feedbackDimensions.map((dim) => (
                    <div
                      key={dim.id}
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2.5 ${
                        dim.enabled ? 'bg-white border-slate-200' : 'bg-slate-50 border-dashed border-slate-200 opacity-65'
                      }`}
                    >
                      <label className="inline-flex items-center gap-2 min-w-[190px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={dim.enabled}
                          onChange={() => store.toggleFeedbackDimension(dim.id)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span className="font-bold text-slate-900">{dim.name}</span>
                        {dim.builtin && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px]">内置</span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={dim.guide}
                        onChange={(e) => store.updateFeedbackDimension(dim.id, { guide: e.target.value })}
                        className="flex-1 h-8 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
                      />
                      {!dim.builtin && (
                        <button
                          type="button"
                          onClick={() => store.removeFeedbackDimension(dim.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer self-end sm:self-center"
                          title="删除自定义维度"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <form
                  className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newDimName.trim()) {
                      store.addFeedbackDimension(newDimName, newDimGuide);
                      setNewDimName('');
                      setNewDimGuide('');
                    }
                  }}
                >
                  <input
                    type="text"
                    value={newDimName}
                    onChange={(e) => setNewDimName(e.target.value)}
                    placeholder="新维度名称（如：代码规范与习惯）"
                    maxLength={18}
                    className="w-48 h-8 px-2.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                  <input
                    type="text"
                    value={newDimGuide}
                    onChange={(e) => setNewDimGuide(e.target.value)}
                    placeholder="该维度的生成要求/关注点..."
                    className="flex-1 min-w-[200px] h-8 px-2.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={!newDimName.trim()}
                    className="inline-flex items-center gap-1 px-3 h-8 font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-45 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    添加维度
                  </button>
                </form>
              </section>

              <hr className="border-slate-200" />

              {/* Province Policy Config */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-blue-600" />
                      当地政策参考库（按学员省份自动匹配）
                    </h3>
                    <p className="text-slate-500 mt-0.5">
                      可查看或自定义任意省份的科技特长生、CSP-J/S 与白名单赛事升学政策提示
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={store.resetProvincePolicies}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    恢复默认政策库
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(store.provincePolicies).map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => setPolicyProvince(prov)}
                      className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
                        policyProvince === prov
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {prov}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">省份名称</label>
                    <input
                      type="text"
                      value={policyProvince}
                      onChange={(e) => setPolicyProvince(e.target.value)}
                      placeholder="输入省份，如 湖北"
                      className="w-full h-9 px-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="sm:col-span-9">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      该省当地政策与升学建议（自动保存）
                    </label>
                    <textarea
                      rows={3}
                      value={policyContent}
                      onChange={(e) => {
                        setPolicyContent(e.target.value);
                        store.setProvincePolicy(policyProvince, e.target.value);
                      }}
                      placeholder="输入该省份的科技特长生、CSP-J/S、GESP 及白名单赛事政策说明..."
                      className="w-full p-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 resize-y"
                    />
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: API Key */}
          {modalTab === 'apikey' && (
            <section className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                  <KeyRound className="w-4 h-4 text-blue-600" />
                  模型接口与 API Key 配置（仅保存在本机浏览器）
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {AI_PROVIDER_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => store.setAiConfig({ baseUrl: p.baseUrl, model: p.model })}
                      className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                        store.aiConfig.baseUrl === p.baseUrl
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md cursor-pointer">
                    <Upload className="w-3 h-3" />
                    上传 Key 文件 (.txt/.json/.env)
                    <input
                      type="file"
                      accept=".txt,.json,.env,.key"
                      className="hidden"
                      onChange={(e) => {
                        handleUploadApiKeyFile(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-5">
                  <label className="block font-semibold text-slate-600 mb-1">
                    API Key（留空则使用内嵌智能规则引擎生成）
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={store.aiConfig.apiKey}
                      onChange={(e) => store.setAiConfig({ apiKey: e.target.value })}
                      placeholder="sk-... 或上传配置文件"
                      className="flex-1 h-9 px-3 font-mono bg-white border border-slate-200 rounded-lg focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="px-2.5 h-9 bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      {showKey ? '隐藏' : '显示'}
                    </button>
                  </div>
                </div>
                <div className="md:col-span-4">
                  <label className="block font-semibold text-slate-600 mb-1">Base URL</label>
                  <input
                    type="text"
                    value={store.aiConfig.baseUrl}
                    onChange={(e) => store.setAiConfig({ baseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className="w-full h-9 px-3 font-mono bg-white border border-slate-200 rounded-lg focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block font-semibold text-slate-600 mb-1">模型名称</label>
                  <input
                    type="text"
                    value={store.aiConfig.model}
                    onChange={(e) => store.setAiConfig({ model: e.target.value })}
                    placeholder="gpt-4o-mini / deepseek-chat"
                    className="w-full h-9 px-3 font-mono bg-white border border-slate-200 rounded-lg focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={store.aiConfig.rememberKey}
                    onChange={(e) => store.setAiConfig({ rememberKey: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>在本机浏览器记住 API Key（不随 JSON 备份文件导出）</span>
                </label>
                <input
                  type="text"
                  value={store.aiConfig.customPrompt || ''}
                  onChange={(e) => store.setAiConfig({ customPrompt: e.target.value })}
                  placeholder="可选：全局生成风格要求（如：语气亲切鼓励，突出竞赛规划）"
                  className="flex-1 min-w-[240px] max-w-md h-8 px-2.5 bg-white border border-slate-200 rounded-lg focus:border-blue-500 focus:outline-none"
                />
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
