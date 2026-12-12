import { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CompletionSource } from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import {
  downloadStudentProfileTemplateXlsx,
  exportAllDataXlsx,
  exportUnifiedBackupJson,
  parseCompletionFile,
  parseOjExcelFile,
  parseStudentProfilesExcel,
} from '../utils/parsers';

interface DataHubModalProps {
  open: boolean;
  store: DashboardStore;
  onClose: () => void;
  onOpenExamUpload?: () => void;
}

export function DataHubModal({ open, store, onClose, onOpenExamUpload }: DataHubModalProps) {
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  if (!open) return null;

  const handleCompletionUpload = async (fileList: File[]) => {
    if (!fileList.length) return;
    setStatusMsg(null);
    let totalRecords = 0;
    const uniqueStudents = new Set<string>();
    const allSources: CompletionSource[] = [];
    const errors: string[] = [];
    let mergedBackupMeta: Parameters<typeof store.addCompletionSources>[2] = undefined;

    for (let i = 0; i < fileList.length; i++) {
      try {
        const res = await parseCompletionFile(fileList[i]);
        if (res.sources.length) {
          allSources.push(...res.sources);
          res.sources.forEach((src) => {
            totalRecords += src.records.length;
            src.records.forEach((r) => uniqueStudents.add(r.student_id));
          });
        }
        if (res.backupMeta) {
          mergedBackupMeta = { ...(mergedBackupMeta || {}), ...res.backupMeta };
        }
      } catch (err) {
        errors.push(`${fileList[i].name}：${err instanceof Error ? err.message : '解析失败'}`);
      }
    }

    if (allSources.length > 0 || mergedBackupMeta) {
      store.addCompletionSources(allSources, importMode, mergedBackupMeta);
      const detail =
        totalRecords > 0 ? `（共 ${uniqueStudents.size} 名学员 · ${totalRecords} 条课程记录）` : '';
      const msg = `成功导入 ${allSources.length || 1} 个完课/备份数据源${detail}${errors.length ? `，另有 ${errors.length} 个文件失败：${errors.join('；')}` : ''}`;
      setStatusMsg({ type: 'ok', text: msg });
      store.showToast(msg);
    } else if (errors.length) {
      setStatusMsg({ type: 'err', text: errors.join('；') });
    }
  };

  const handleOjUpload = async (fileList: File[]) => {
    if (!fileList.length) return;
    setStatusMsg(null);
    let okCount = 0;
    let totalRows = 0;
    const errors: string[] = [];
    for (const file of fileList) {
      try {
        const src = await parseOjExcelFile(file);
        store.upsertOjSource(src, true);
        totalRows += src.records.length;
        okCount++;
      } catch (err) {
        errors.push(`${file.name}：${err instanceof Error ? err.message : '解析失败'}`);
      }
    }
    if (okCount > 0) {
      const needCompHint =
        store.completionSources.length === 0
          ? '。请同时在上方「1. 课程完课表格」导入完课表，以确立学员 ID 名册并在看板中展示。'
          : '';
      const msg = `成功导入 ${okCount} 份 OJ 成绩表（共 ${totalRows} 条账号记录）${needCompHint}`;
      setStatusMsg({ type: 'ok', text: msg });
      store.showToast(`成功导入 ${okCount} 份 OJ 成绩表`);
    } else if (errors.length) {
      setStatusMsg({ type: 'err', text: errors.join('；') });
    }
  };

  const handleBackupExport = () => {
    exportUnifiedBackupJson(store.buildBackupPayload());
    store.showToast('完整 JSON 备份已导出（含完课表、OJ 题单、比赛考级题单及跟进备注）');
  };

  const handleExportAllExcel = () => {
    if (!store.allCompletionRecords.length && !store.ojSources.length && !store.examSheets.length) {
      setStatusMsg({ type: 'err', text: '当前暂无可导出的数据，请先导入表格或载入示例数据。' });
      return;
    }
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

  const handleStudentProfilesUpload = async (fileList: File[]) => {
    if (!fileList.length) return;
    setStatusMsg(null);
    try {
      let total = 0;
      for (const file of fileList) {
        const items = await parseStudentProfilesExcel(file);
        store.importStudentProfilesBatch(items);
        total += items.length;
      }
      setStatusMsg({
        type: 'ok',
        text: `成功导入/更新 ${total} 名学员的个人档案（学校年级、省份、成绩、考级与信奥赛获奖）`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '学生个人信息导入失败',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">数据管理与本地备份中心</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              所有完课数据、OJ 题单及学员备注自动保存在当前浏览器本地，兼容原版 Excel 与 JSON 备份格式
            </p>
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

        <div className="px-6 py-5 overflow-y-auto space-y-6 text-xs">
          {/* 1. Completion Sources */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">1. 课程完课表格（确立唯一学员 ID 基准）</h3>
                <p className="text-slate-500 mt-0.5">
                  支持原始多表头完课 Excel、中间数据 Excel/CSV，以及原版 v4 / 新版 v5 完整 JSON 备份恢复
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1 text-slate-600 cursor-pointer">
                  <input
                    type="radio"
                    name="compImportMode"
                    checked={importMode === 'append'}
                    onChange={() => setImportMode('append')}
                  />
                  追加合并
                </label>
                <label className="inline-flex items-center gap-1 text-slate-600 cursor-pointer">
                  <input
                    type="radio"
                    name="compImportMode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  覆盖现有
                </label>
              </div>
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const list = Array.from(e.dataTransfer.files || []);
                if (list.length) void handleCompletionUpload(list);
              }}
              className="flex items-center justify-center gap-3 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl py-5 px-4 cursor-pointer bg-slate-50 hover:bg-blue-50/40 transition-colors"
            >
              <Upload className="w-5 h-5 text-blue-600" />
              <div>
                <div className="font-semibold text-slate-800">点击或拖拽上传多份完课表 / JSON 备份（支持同时多选）</div>
                <div className="text-slate-500 mt-0.5">支持 .xlsx / .xls / .csv / .json</div>
              </div>
              <input
                type="file"
                multiple
                accept=".xlsx,.xls,.csv,.json"
                className="hidden"
                onChange={(e) => {
                  const list = Array.from(e.target.files || []);
                  e.target.value = '';
                  void handleCompletionUpload(list);
                }}
              />
            </label>

            {store.completionSources.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {store.completionSources.map((s) => (
                  <div key={s.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{s.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {s.records.length} 条记录 · 导入于 {s.importedAt}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => store.removeCompletionSource(s.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                      title="删除此数据源"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* 2. OJ Sources */}
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">2. OJ 题单成绩表（支持多题单切换）</h3>
              <p className="text-slate-500 mt-0.5">
                上传核桃OJ 导出的 Excel 成绩表（实时在线同步请在「OJ 训练追踪」页点击「实时追踪配置」）
              </p>
            </div>

            <label className="flex items-center justify-center gap-3 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl py-5 px-4 cursor-pointer bg-slate-50 hover:bg-blue-50/40 transition-colors">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              <div>
                <div className="font-semibold text-slate-800">点击上传核桃OJ 成绩表（支持多选）</div>
                <div className="text-slate-500 mt-0.5">支持 .xlsx / .xlsm / .xls / .csv（含 *得分 / 题号与 ai作弊 列）</div>
              </div>
              <input
                type="file"
                multiple
                accept=".xlsx,.xlsm,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const list = Array.from(e.target.files || []);
                  e.target.value = '';
                  void handleOjUpload(list);
                }}
              />
            </label>

            {store.ojSources.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {store.ojSources.map((s) => (
                  <div key={s.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">
                        {s.name}
                        {s.id === store.activeOjSource?.id && (
                          <span className="ml-2 text-[11px] font-semibold text-blue-600">当前查看</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {s.problems.length} 题 · {s.records.length} 条原始账号记录 · 更新于{' '}
                        {new Date(s.updatedAt).toLocaleString('zh-CN', { hour12: false })}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => store.removeOjSource(s.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                      title="删除此题单"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* 3. Competition & Grading Exam Sheets */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  3. 比赛考级多等级题单（共 {store.examSheets.length} 份）
                </h3>
                <p className="text-slate-500 mt-0.5">
                  支持按 GESP 1–8 级、CSP-J/S、蓝桥杯或自定义等级上传多张表格及绑定 HTOJ 链接
                </p>
              </div>
              {onOpenExamUpload && (
                <button
                  type="button"
                  onClick={onOpenExamUpload}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  管理 / 批量上传考级表格
                </button>
              )}
            </div>

            {store.examSheets.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-44 overflow-y-auto">
                {store.examSheets.map((sh) => (
                  <div key={sh.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">
                        <span className="text-blue-700 font-semibold mr-1.5">[{sh.levelName}]</span>
                        {sh.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {sh.mode === 'detailed'
                          ? `逐题明细 · ${sh.problems.length} 题 · ${sh.detailedRecords.length} 条记录`
                          : `通用汇总 · ${sh.summaryRecords.length} 条记录`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => store.removeExamSheet(sh.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                      title="删除此考级题单"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {store.extensionsEnabled && (
            <>
              <hr className="border-slate-200" />

              {/* 4. Student Personal Profiles */}
              <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  4. 学生个人信息档案（已录入 {Object.keys(store.studentProfiles).length} 人）
                </h3>
                <p className="text-slate-500 mt-0.5">
                  包含学校年级、省份、在校成绩、之前考级情况与信奥赛获奖情况（AI 学习反馈将自动引用）
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  downloadStudentProfileTemplateXlsx(store.anchoredRoster);
                  store.showToast('已下载学生个人信息导入模板');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                下载信息模板
              </button>
            </div>

            <label className="flex items-center justify-center gap-3 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl py-4 px-4 cursor-pointer bg-slate-50 hover:bg-blue-50/40 transition-colors">
              <Upload className="w-5 h-5 text-blue-600" />
              <div>
                <div className="font-semibold text-slate-800">点击上传学生个人信息 Excel / CSV</div>
                <div className="text-slate-500 mt-0.5">按「学生ID」自动匹配并合并到学员 360° 档案</div>
              </div>
              <input
                type="file"
                multiple
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const list = Array.from(e.target.files || []);
                  e.target.value = '';
                  void handleStudentProfilesUpload(list);
                }}
              />
            </label>
          </section>
            </>
          )}

          {statusMsg && (
            <div
              className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span>{statusMsg.text}</span>
              {statusMsg.type === 'ok' && store.completionSources.length > 0 && (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md cursor-pointer whitespace-nowrap"
                >
                  立即查看看板
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                store.loadSampleData();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              载入示例数据
            </button>

            <button
              type="button"
              onClick={handleExportAllExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              导出全部数据 Excel
            </button>

            <button
              type="button"
              onClick={handleBackupExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              导出完整 JSON 备份
            </button>
          </div>

          <div className="flex items-center gap-2">
            {confirmClear ? (
              <div className="inline-flex items-center gap-2">
                <span className="text-xs text-rose-700 font-medium">确认清空全部本地数据与备注？</span>
                <button
                  type="button"
                  onClick={() => {
                    store.clearAllData();
                    setConfirmClear(false);
                    onClose();
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                >
                  确认清空
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                清空全部数据
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              完成
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
