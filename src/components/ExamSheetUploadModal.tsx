import { HtojBrowserSync } from './HtojBrowserSync';
import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ExamSheetSource } from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import { guessExamLevelFromName, parseExamSources } from '../utils/examAnalytics';
import { normalizeStudentId } from '../utils/parsers';

interface ExamSheetUploadModalProps {
  open: boolean;
  store: DashboardStore;
  initialLevel?: string;
  syncTid?: string;
  onClose: () => void;
}

interface StagedSheetItem {
  tempId: string;
  fileName: string;
  sheet: ExamSheetSource;
  matchedRosterCount: number;
  rawRecordCount: number;
}

export function ExamSheetUploadModal({
  open,
  store,
  initialLevel,
  syncTid,
  onClose,
}: ExamSheetUploadModalProps) {
  const [activeTab, setActiveTab] = useState<'upload' | 'htoj'>('upload');
  const [staged, setStaged] = useState<StagedSheetItem[]>([]);
  const [parsing, setParsing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Inline custom level creator
  const [newLevelName, setNewLevelName] = useState('');
  const [newLevelTarget, setNewLevelTarget] = useState(80);

  // HTOJ live exam sheet sync
  const [htojLevel, setHtojLevel] = useState<string>(
    initialLevel && initialLevel !== 'all' ? initialLevel : store.allExamLevels[2]?.name || 'GESP 3级'
  );
  const [htojTargetPct, setHtojTargetPct] = useState<number>(80);
  const [htojUrl, setHtojUrl] = useState<string>('');
  const [ojId, setOjId] = useState('');
  const [showCreds, setShowCreds] = useState<boolean>(false);
  const [htojCookie, setHtojCookie] = useState<string>(store.liveSyncConfig.cookie || '');
  const [htojToken, setHtojToken] = useState<string>(store.liveSyncConfig.token || '');
  const [syncingHtoj, setSyncingHtoj] = useState<boolean>(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const rosterIdSet = useMemo(
    () => new Set(store.anchoredRoster.map((r) => r.student_id)),
    [store.anchoredRoster]
  );

  const sheetsGroupedByLevel = useMemo(() => {
    const map = new Map<string, ExamSheetSource[]>();
    store.examSheets.forEach((sh) => {
      if (!map.has(sh.levelName)) map.set(sh.levelName, []);
      map.get(sh.levelName)!.push(sh);
    });
    return Array.from(map.entries());
  }, [store.examSheets]);

  useEffect(() => {
    if (!open) return;
    setStatusMsg(null);
    setHtojUrl(syncTid || '');
    setActiveTab(syncTid === undefined ? 'upload' : 'htoj');
    setOjId('');
    if (!initialLevel) setHtojLevel('');
    if (initialLevel) {
      setHtojLevel(initialLevel);
      setHtojTargetPct(Math.round(100 * (store.allExamLevels.find(l => l.name === initialLevel)?.targetRate ?? 0.8)));
    }
  }, [open, initialLevel, syncTid]);

  if (!open) return null;

  const countMatchedInRoster = (sheet: ExamSheetSource): { matched: number; raw: number } => {
    const matchedIds = new Set<string>();
    if (sheet.mode === 'detailed') {
      sheet.detailedRecords.forEach((r) => {
        const uid = normalizeStudentId(r.uid);
        if (uid && rosterIdSet.has(uid)) matchedIds.add(uid);
      });
      return { matched: matchedIds.size, raw: sheet.detailedRecords.length };
    }
    sheet.summaryRecords.forEach((r) => {
      const uid = normalizeStudentId(r.uid);
      if (uid && rosterIdSet.has(uid)) matchedIds.add(uid);
    });
    return { matched: matchedIds.size, raw: sheet.summaryRecords.length };
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files?.length) return;
    setParsing(true);
    setStatusMsg(null);
    const nextItems: StagedSheetItem[] = [];
    const errors: string[] = [];

    for (const file of Array.from(files)) {
      try {
        const guessedLevel =
          initialLevel && initialLevel !== 'all'
            ? initialLevel
            : guessExamLevelFromName(file.name, store.allExamLevels);
        for (const parsed of await parseExamSources(file, guessedLevel, store.allExamLevels)) {
          const counts = countMatchedInRoster(parsed);
          nextItems.push({
            tempId: parsed.id,
            fileName: file.name,
            sheet: parsed,
            matchedRosterCount: counts.matched,
            rawRecordCount: counts.raw,
          });
        }
      } catch (err) {
        errors.push(`${file.name}：${err instanceof Error ? err.message : '解析失败'}`);
      }
    }

    setParsing(false);
    if (nextItems.length) {
      setStaged((prev) => [...prev, ...nextItems]);
    }
    if (errors.length) {
      setStatusMsg({ type: 'err', text: errors.join('；') });
    } else if (nextItems.length) {
      setStatusMsg({
        type: 'ok',
        text: `已解析 ${nextItems.length} 份考级表格，请核对归属等级与达标线后点击「确认导入」。`,
      });
    }
  };

  const updateStagedLevel = (tempId: string, levelName: string) => {
    const lvDef = store.allExamLevels.find((l) => l.name === levelName);
    setStaged((prev) =>
      prev.map((item) =>
        item.tempId === tempId
          ? {
              ...item,
              sheet: {
                ...item.sheet,
                levelName,
                targetRate: lvDef?.targetRate ?? item.sheet.targetRate,
              },
            }
          : item
      )
    );
  };

  const updateStagedTargetPct = (tempId: string, pct: number) => {
    const safe = Math.max(30, Math.min(100, Number.isFinite(pct) ? pct : 80));
    setStaged((prev) =>
      prev.map((item) =>
        item.tempId === tempId
          ? { ...item, sheet: { ...item.sheet, targetRate: safe / 100 } }
          : item
      )
    );
  };

  const handleConfirmImport = () => {
    if (!staged.length) return;
    const known = new Set(store.allExamLevels.map(l => l.name));
    const sourceKey = (sh: ExamSheetSource) => JSON.stringify([sh.levelName, sh.name, sh.mode]);
    const existing = new Map(store.examSheets.filter(sh => sh.origin === 'excel').map(sh => [sourceKey(sh), sh.id]));
    const keys = staged.map(item => sourceKey(item.sheet));
    if (new Set(keys).size !== keys.length) {
      setStatusMsg({type: 'err', text: '同一项目有同名的待导入文件，请移除重复项或重命名后导入。'});
      return;
    }
    const replacements = keys.filter(key => existing.has(key)).length;
    if (replacements && !window.confirm(`将更新 ${replacements} 份项目、名称和格式相同的表格，是否继续？`)) return;
    for (const {sheet} of staged) {
      if (!known.has(sheet.levelName)) {
        store.addCustomExamLevel(sheet.levelName, sheet.targetRate);
        known.add(sheet.levelName);
      }
      store.upsertExamSheet({...sheet, id: existing.get(sourceKey(sheet)) || sheet.id});
    }
    const count = staged.length;
    setStaged([]);
    setStatusMsg({ type: 'ok', text: `成功导入 ${count} 份比赛考级题单，看板数据已实时更新。` });
    store.showToast(`已导入 ${count} 份比赛考级题单`);
  };

  const handleAddCustomLevel = () => {
    const name = newLevelName.trim();
    if (!name) return;
    const ok = store.addCustomExamLevel(name, Math.max(0.3, Math.min(1, newLevelTarget / 100)));
    if (ok) {
      setHtojLevel(name);
      setHtojUrl('');
      setOjId('');
      setNewLevelName('');
    }
  };

  const handleHtojSync = async () => {
    const url = htojUrl.trim();
    if (!url) {
      setStatusMsg({ type: 'err', text: '请输入核桃 OJ 题单链接或 TID。' });
      return;
    }
    if (!htojToken.trim() && !store.liveSyncConfig.token.trim()) {
      setStatusMsg({ type: 'err', text: '代理没有授权，请点击「使用当前浏览器登录」，再从扩展选择题单。' });
      return;
    }
    setSyncingHtoj(true);
    setStatusMsg(null);
    const res = await store.syncHtojExamSheet(
      htojLevel,
      url,
      Math.max(0.3, Math.min(1, htojTargetPct / 100)),
      {
        customApiUrl: '',
        cookie: htojCookie || store.liveSyncConfig.cookie,
        token: htojToken || store.liveSyncConfig.token,
      }
    );
    setSyncingHtoj(false);
    if (res.ok) {
      setHtojUrl('');
      setStatusMsg({ type: 'ok', text: `已成功同步「${htojLevel}」核桃 OJ 题单。` });
    } else {
      setStatusMsg({ type: 'err', text: res.message });
    }
  };

  const handleRefreshLiveSheet = async (sheet: ExamSheetSource) => {
    const ref = sheet.sourceUrl || sheet.tid;
    if (!ref) return;
    if (!store.liveSyncConfig.token.trim()) {
      setActiveTab('htoj');
      setHtojLevel(sheet.levelName);
      setHtojTargetPct(Math.round(sheet.targetRate * 100));
      setHtojUrl(ref);
      setStatusMsg({ type: 'ok', text: '请使用浏览器扩展选择原题单并拉取。' });
      return;
    }
    setRefreshingId(sheet.id);
    const res = await store.syncHtojExamSheet(sheet.levelName, ref, sheet.targetRate, {customApiUrl: ''});
    setRefreshingId(null);
    if (!res.ok) {
      setStatusMsg({ type: 'err', text: `${sheet.name} 刷新失败：${res.message}` });
    }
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
          <div>
            <h2 className="text-base font-bold text-slate-900">管理比赛考级题单与等级体系</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              支持按「比赛/考级名称」列拆分同一表格。没有项目列时，可在导入前指定归属。每个项目可保存多条 OJ 链接。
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

        {/* Mode Switch Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 flex items-center gap-6 bg-slate-50/70">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'upload'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            批量上传考级表格（Excel / CSV）
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('htoj')}
            className={`pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'htoj'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            绑定核桃 OJ 链接同步
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 overflow-y-auto space-y-6 text-xs">
          {activeTab === 'upload' ? (
            <section className="space-y-4">
              <label className="flex flex-col sm:flex-row items-center justify-center gap-3 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl py-6 px-4 cursor-pointer bg-slate-50 hover:bg-blue-50/40 transition-colors text-center sm:text-left">
                <FileSpreadsheet className="w-6 h-6 text-blue-600 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-800 text-sm">
                    {parsing ? '正在解析表格，请稍候...' : '点击选择多份考级/比赛题单表格（支持一次多选）'}
                  </div>
                  <div className="text-slate-500 mt-1">
                    自动识别：① 核桃 OJ 逐题导出表（含 *得分 / ai作弊 列） · ② 通用考级汇总表（含 学生ID / AC题数 / 总题数 / 通过率 / 模拟考成绩 / 薄弱点）
                  </div>
                </div>
                <input
                  type="file"
                  multiple
                  accept=".xlsx,.xlsm,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>

              {staged.length > 0 && (
                <div className="border border-blue-200 bg-blue-50/30 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-blue-50/80 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-blue-900">
                      待导入队列（{staged.length} 份）— 请确认每份表格对应的考级等级与目标达标线
                    </span>
                    <button
                      type="button"
                      onClick={() => setStaged([])}
                      className="text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      清空队列
                    </button>
                  </div>

                  <div className="divide-y divide-slate-200 bg-white">
                    {staged.map((item) => (
                      <div
                        key={item.tempId}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 truncate">{item.fileName}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="font-medium text-blue-700">
                              {item.sheet.mode === 'detailed'
                                ? `逐题明细模式 · ${item.sheet.problems.length} 题`
                                : '通用汇总进度模式'}
                            </span>
                            <span>·</span>
                            <span>原始 {item.rawRecordCount} 条</span>
                            <span>·</span>
                            <span
                              className={
                                item.matchedRosterCount > 0
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-amber-700 font-semibold'
                              }
                            >
                              匹配完课表 {item.matchedRosterCount} 人
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            aria-label="选择归属等级"
                            value={item.sheet.levelName}
                            onChange={(e) => updateStagedLevel(item.tempId, e.target.value)}
                            className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 font-medium focus:border-blue-500 focus:outline-none"
                          >
                            {!store.allExamLevels.some(l => l.name === item.sheet.levelName) && (
                              <option value={item.sheet.levelName}>{item.sheet.levelName}（新项目）</option>
                            )}
                            {store.allExamLevels.map((lv) => (
                              <option key={lv.name} value={lv.name}>
                                {lv.name}
                              </option>
                            ))}
                          </select>

                          <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 h-8">
                            <span className="text-[11px] text-slate-500">达标线</span>
                            <input
                              type="number"
                              min={30}
                              max={100}
                              value={Math.round(item.sheet.targetRate * 100)}
                              onChange={(e) =>
                                updateStagedTargetPct(item.tempId, Number(e.target.value))
                              }
                              className="w-11 text-right font-mono tabular-nums text-xs bg-transparent text-slate-900 focus:outline-none"
                            />
                            <span className="text-[11px] text-slate-500">%</span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setStaged((prev) => prev.filter((x) => x.tempId !== item.tempId))
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            title="移除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmImport}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      确认导入全部 {staged.length} 份题单
                    </button>
                  </div>
                </div>
              )}
            </section>
          ) : (
            <section className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">归属考级/比赛等级</label>
                  <select
                    value={htojLevel}
                    onChange={(e) => {
                      setOjId('');
                      setHtojLevel(e.target.value);
                      setHtojUrl('');
                      setStatusMsg(null);
                      const def = store.allExamLevels.find((l) => l.name === e.target.value);
                      if (def) setHtojTargetPct(Math.round(def.targetRate * 100));
                    }}
                    className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="" disabled>请选择比赛项目</option>
                    {store.allExamLevels.map((lv) => (
                      <option key={lv.name} value={lv.name}>
                        {lv.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">目标达标率（%）</label>
                  <input
                    type="number"
                    min={30}
                    max={100}
                    value={htojTargetPct}
                    onChange={(e) => setHtojTargetPct(Number(e.target.value))}
                    className="w-full h-9 px-3 font-mono tabular-nums text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => setShowCreds((v) => !v)}
                    className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg w-full cursor-pointer"
                  >
                    {showCreds ? '收起 Cookie / Token 配置' : '单独设置 Cookie / Token（默认复用 OJ 凭证）'}
                  </button>
                </div>
              </div>

              {!htojLevel ? (
                <p className="rounded-lg bg-blue-50 p-3 text-blue-800">先选择归属项目，再添加一份或多份题单。</p>
              ) : <>
              {store.ojSources.some(s => s.origin !== 'sample') && (
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="从 OJ 训练选择已有成绩" value={ojId} onChange={e => setOjId(e.target.value)}
                    className="h-9 min-w-44 flex-1 rounded-lg border border-slate-200 px-2">
                    <option value="">从 OJ 训练选择已有成绩</option>
                    {store.ojSources.filter(s => s.origin !== 'sample').map(s =>
                      <option key={s.id} value={s.id}>{s.name} · {s.records.length} 条</option>)}
                  </select>
                  <button type="button" disabled={!ojId} className="rounded-lg border px-3 py-2 text-blue-700 disabled:opacity-50"
                    onClick={() => {
                      const source = store.ojSources.find(s => s.id === ojId);
                      if (!source) return;
                      const live = source.origin === 'live' && source.tid;
                      const sheet: ExamSheetSource = {
                        id: live ? `exam_htoj_${htojLevel}_${source.tid}` : `exam_snapshot_${htojLevel}_${source.id}`,
                        levelName: htojLevel, mode: 'detailed', name: source.name,
                        origin: live ? 'live' : 'snapshot', updatedAt: source.updatedAt,
                        tid: source.tid, sourceUrl: source.sourceUrl,
                        targetRate: Math.max(0.3, Math.min(1, htojTargetPct / 100)),
                        problems: source.problems, detailedRecords: source.records, summaryRecords: [],
                      };
                      const previous = store.examSheets.find(sh => sh.id === sheet.id);
                      if (previous && Date.parse(previous.updatedAt) > Date.parse(sheet.updatedAt)) {
                        setStatusMsg({type:'err', text:'比赛项目中已有更新的成绩，已保留原数据。'});
                        return;
                      }
                      store.upsertExamSheet(sheet);
                      setStatusMsg({type:'ok', text:`已导入「${htojLevel}」的 ${sheet.name}，匹配 ${countMatchedInRoster(sheet).matched} 人。`});
                    }}>导入当前成绩</button>
                </div>
              )}
              <HtojBrowserSync key={htojLevel} project={htojLevel} value={htojUrl} onChange={setHtojUrl} onSync={(payload) => {
                store.applyHtojExamPayload(payload, htojLevel, Math.max(0.3, Math.min(1, htojTargetPct / 100)));
                setHtojUrl(payload.sourceUrl);
                setStatusMsg(null);
              }} />

              <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={syncingHtoj}
                    onClick={handleHtojSync}
                    className="inline-flex items-center gap-1.5 px-4 h-9 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingHtoj ? 'animate-spin' : ''}`} />
                    {syncingHtoj ? '拉取中...' : '通过代理同步'}
                  </button>
              </div>

              </>}
              {showCreds && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Cookie（留空则自动复用 OJ 实时追踪已配置凭证）
                    </label>
                    <input
                      type="password"
                      value={htojCookie}
                      onChange={(e) => setHtojCookie(e.target.value)}
                      placeholder="粘贴核桃 OJ Cookie..."
                      className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Authorization / Token（可选）
                    </label>
                    <input
                      type="password"
                      value={htojToken}
                      onChange={(e) => setHtojToken(e.target.value)}
                      placeholder="粘贴 Token..."
                      className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </section>
          )}

          {statusMsg && (
            <div
              className={`p-3 rounded-lg border ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          <hr className="border-slate-200" />

          {/* Custom Exam Level Management */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">自定义考级 / 比赛等级管理</h3>
                <p className="text-slate-500 mt-0.5">
                  已预设 GESP 1–8 级、CSP-J / CSP-S、蓝桥杯青少组，可随时新增校内选拔、NOC、信奥模拟赛等自定义等级
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newLevelName}
                  onChange={(e) => setNewLevelName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddCustomLevel();
                  }}
                  placeholder="新等级名称，如 NOC 复赛"
                  className="h-8 px-2.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-slate-800 focus:outline-none w-44"
                />
                <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 h-8">
                  <span className="text-[11px] text-slate-500">达标</span>
                  <input
                    type="number"
                    min={30}
                    max={100}
                    value={newLevelTarget}
                    onChange={(e) => setNewLevelTarget(Number(e.target.value))}
                    className="w-10 text-right font-mono tabular-nums text-xs bg-transparent focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-500">%</span>
                </div>
                <button
                  type="button"
                  onClick={handleAddCustomLevel}
                  className="inline-flex items-center gap-1 px-3 h-8 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增等级
                </button>
              </div>
            </div>

            {store.customExamLevels.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {store.customExamLevels.map((lv) => (
                  <span
                    key={lv.name}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-md text-slate-700 font-medium"
                  >
                    {lv.name}（目标 {Math.round(lv.targetRate * 100)}%）
                    <button
                      type="button"
                      onClick={() => store.removeCustomExamLevel(lv.name)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="删除自定义等级"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* Currently imported exam sheets grouped by level */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                已导入考级题单列表（共 {store.examSheets.length} 份）
              </h3>
              <span className="text-slate-500">
                同一等级可导入多张题单，系统自动合并统计该等级进度
              </span>
            </div>

            {sheetsGroupedByLevel.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 text-center">
                尚未导入任何比赛考级题单表格
              </div>
            ) : (
              <div className="space-y-3">
                {sheetsGroupedByLevel.map(([levelName, sheets]) => (
                  <div key={levelName} className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="font-semibold text-slate-800">{levelName}</span>
                      <span className="text-[11px] text-slate-500">{sheets.length} 份题单</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {sheets.map((sh) => (
                        <div
                          key={sh.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">{sh.name}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              匹配 {countMatchedInRoster(sh).matched} 人 · {sh.mode === 'detailed'
                                ? `逐题明细 · ${sh.problems.length} 题 · ${sh.detailedRecords.length} 条记录`
                                : `通用汇总 · ${sh.summaryRecords.length} 条记录`}
                              {' · '}达标线 {Math.round(sh.targetRate * 100)}%
                              {' · '}更新于 {new Date(sh.updatedAt).toLocaleString('zh-CN', { hour12: false })}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {sh.origin === 'live' && (
                              <button
                                type="button"
                                disabled={refreshingId === sh.id}
                                onClick={() => handleRefreshLiveSheet(sh)}
                                className="p-1.5 text-slate-400 hover:text-blue-600 rounded cursor-pointer"
                                title="重新拉取最新数据"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${refreshingId === sh.id ? 'animate-spin' : ''}`}
                                />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => store.removeExamSheet(sh.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                              title="删除此题单"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          {staged.length > 0 ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                暂不导入直接关闭
              </button>
              <button
                type="button"
                onClick={() => {
                  handleConfirmImport();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                确认导入全部 {staged.length} 份题单并关闭
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              完成
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
