import { useEffect, useState } from 'react';
import { Code2, ExternalLink, FileSpreadsheet, Radio, RefreshCw, ShieldCheck, Sparkles, Wand2, X } from 'lucide-react';
import { DEFAULT_HTOJ_TID, DEFAULT_HTOJ_URL } from '../types/dashboard';
import type { DashboardStore } from '../hooks/useDashboardStore';
import { parseOjExcelFile, parseOjPastedJson } from '../utils/parsers';

interface LiveSyncModalProps {
  open: boolean;
  store: DashboardStore;
  onClose: () => void;
}

export function LiveSyncModal({ open, store, onClose }: LiveSyncModalProps) {
  const [tab, setTab] = useState<'live' | 'json' | 'excel'>('live');
  const [trainingUrl, setTrainingUrl] = useState(store.liveSyncConfig.trainingUrl || DEFAULT_HTOJ_URL);
  const [customApiUrl, setCustomApiUrl] = useState(store.liveSyncConfig.customApiUrl || '');
  const [cookie, setCookie] = useState(store.liveSyncConfig.cookie || '');
  const [token, setToken] = useState(store.liveSyncConfig.token || '');
  const [rememberCreds, setRememberCreds] = useState(store.liveSyncConfig.rememberCredentials);
  const [pollInterval, setPollInterval] = useState<0 | 30 | 60 | 300>(store.liveSyncConfig.pollIntervalSec);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [jsonName, setJsonName] = useState(`核桃OJ 题单 #${DEFAULT_HTOJ_TID}`);
  const [jsonText, setJsonText] = useState('');
  const [smartPaste, setSmartPaste] = useState('');
  const [detectedSources, setDetectedSources] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    const detected = store.detectBrowserHtojConfig();
    setDetectedSources(detected.sourcesFound);
    if (detected.trainingUrl && !trainingUrl) setTrainingUrl(detected.trainingUrl);
    if (detected.cookie && !cookie) setCookie(detected.cookie);
    if (detected.token && !token) setToken(detected.token);
  }, [open]);

  if (!open) return null;

  const extractTid = (val: string) => {
    const m = val.match(/tid=(\d{4,24})/) || val.match(/^(\d{4,24})$/);
    return m ? m[1] : DEFAULT_HTOJ_TID;
  };

  const handleAutoDetectAndSync = async () => {
    setFeedback(null);
    const detected = store.detectBrowserHtojConfig();
    setDetectedSources(detected.sourcesFound);
    const nextUrl = detected.trainingUrl || trainingUrl.trim() || DEFAULT_HTOJ_URL;
    const tid = extractTid(nextUrl);
    const nextCookie = detected.cookie || cookie.trim();
    const nextToken = detected.token || token.trim();

    setTrainingUrl(nextUrl);
    setCookie(nextCookie);
    setToken(nextToken);
    setRememberCreds(true);

    const nextCfg = {
      trainingUrl: nextUrl,
      tid,
      customApiUrl: customApiUrl.trim(),
      cookie: nextCookie,
      token: nextToken,
      rememberCredentials: true,
      pollIntervalSec: pollInterval,
    };
    store.setLiveSyncConfig(nextCfg);
    const res = await store.syncHtojNow(nextCfg);
    setFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
    if (res.ok) {
      setTimeout(onClose, 700);
    }
  };

  const handleSmartPasteParse = (raw: string) => {
    setSmartPaste(raw);
    if (!raw.trim()) return;
    const mTid = raw.match(/tid[=:"'\s]+(\d{4,24})/i);
    const mUrl = raw.match(/https?:\/\/[^\s"'`]*htoj[^\s"'`]+/i);
    const mCookie =
      raw.match(/(?:-H\s+['"]cookie:\s*|['"]cookie['"]\s*:\s*['"]|cookie:\s*)([^'"\n\r]+)/i) ||
      raw.match(/((?:session|token|JSESSIONID|htoj_[^=;\s]+)=[^'"\n\r]+)/i);
    const mAuth = raw.match(/(?:authorization['":\s]+(?:Bearer\s+)?|Bearer\s+)([A-Za-z0-9\-_.]{12,})/i);

    let hits = 0;
    if (mUrl) {
      setTrainingUrl(mUrl[0]);
      hits++;
    } else if (mTid) {
      setTrainingUrl(`https://htoj.com.cn/cpp/admin/training/status?tid=${mTid[1]}`);
      hits++;
    }
    if (mCookie?.[1]) {
      setCookie(mCookie[1].trim());
      hits++;
    }
    if (mAuth?.[1]) {
      setToken(mAuth[1].trim());
      hits++;
    }
    if (hits > 0) {
      setRememberCreds(true);
      setFeedback({ type: 'ok', text: `已从粘贴内容智能识别 ${hits} 项 HTOJ 配置，可直接点击拉取` });
    }
  };

  const handleSaveAndSync = async () => {
    setFeedback(null);
    const tid = extractTid(trainingUrl);
    const nextCfg = {
      trainingUrl: trainingUrl.trim() || DEFAULT_HTOJ_URL,
      tid,
      customApiUrl: customApiUrl.trim(),
      cookie: cookie.trim(),
      token: token.trim(),
      rememberCredentials: rememberCreds,
      pollIntervalSec: pollInterval,
    };
    store.setLiveSyncConfig(nextCfg);
    const res = await store.syncHtojNow(nextCfg);
    setFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
    if (res.ok) {
      setTimeout(onClose, 700);
    }
  };

  const handleSaveConfigOnly = () => {
    const tid = extractTid(trainingUrl);
    store.setLiveSyncConfig({
      trainingUrl: trainingUrl.trim() || DEFAULT_HTOJ_URL,
      tid,
      customApiUrl: customApiUrl.trim(),
      cookie: cookie.trim(),
      token: token.trim(),
      rememberCredentials: rememberCreds,
      pollIntervalSec: pollInterval,
    });
    store.showToast('实时追踪配置已保存');
    onClose();
  };

  const handleImportJson = () => {
    try {
      const tid = extractTid(trainingUrl);
      const src = parseOjPastedJson(jsonText, jsonName, tid);
      store.upsertOjSource(src, true);
      store.showToast(`已解析题单「${src.name}」（${src.problems.length} 题 · ${src.records.length} 条记录）`);
      setJsonText('');
      onClose();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'JSON 解析失败' });
    }
  };

  const handleExcelUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setFeedback(null);
    try {
      for (const file of Array.from(files)) {
        const src = await parseOjExcelFile(file);
        store.upsertOjSource(src, true);
      }
      store.showToast(`成功导入 ${files.length} 份 OJ 成绩表`);
      onClose();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'OJ 表格解析失败' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">核桃OJ 实时追踪与题单接入</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              通过服务端安全代理定时拉取核桃OJ 题单，并支持 JSON 粘贴与 Excel 导入无缝兜底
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

        {/* Mode selector */}
        <div className="px-6 pt-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTab('live');
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'live' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              后端代理实时同步
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('excel');
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'excel' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              上传 OJ 成绩 Excel
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('json');
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'json' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              粘贴接口 JSON 快照
            </button>
          </div>
        </div>

        <div className="px-6 py-4 overflow-y-auto space-y-4 text-xs">
          {tab === 'live' && (
            <>
              {/* Auto-detect browser HTOJ config & direct pull */}
              <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 flex flex-wrap items-center justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    自动读取当前浏览器 HTOJ 配置并直接拉取
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {detectedSources.length > 0
                      ? `已检测到：${detectedSources.join('、')}`
                      : '将自动扫描浏览器本地存储、Cookie 与当前题单配置后直接发起拉取'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={store.syncStatus.syncing}
                  onClick={handleAutoDetectAndSync}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${store.syncStatus.syncing ? 'animate-spin' : ''}`} />
                  自动读取并直接拉取
                </button>
              </div>

              {/* Smart Paste cURL / fetch / headers */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-blue-600" />
                  智能识别粘贴（支持在核桃OJ 按 F12 复制 cURL / fetch / 请求头，自动提取 tid、Cookie 与 Token）
                </label>
                <input
                  type="text"
                  value={smartPaste}
                  onChange={(e) => handleSmartPasteParse(e.target.value)}
                  placeholder="直接粘贴 Copy as cURL / fetch 内容或包含 Cookie / Authorization 的文本…"
                  className="w-full h-8 px-2.5 font-mono text-[11px] bg-white border border-slate-200 rounded-lg focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">核桃OJ 题单链接或 tid</label>
                  <a
                    href={trainingUrl || DEFAULT_HTOJ_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                  >
                    在核桃OJ打开 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <input
                  type="text"
                  value={trainingUrl}
                  onChange={(e) => setTrainingUrl(e.target.value)}
                  placeholder={DEFAULT_HTOJ_URL}
                  className="w-full h-9 px-3 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    管理员 Cookie（从浏览器 F12 请求头复制）
                  </label>
                  <textarea
                    rows={3}
                    value={cookie}
                    onChange={(e) => setCookie(e.target.value)}
                    placeholder="可选：粘贴 htoj.com.cn 已登录请求中的 Cookie 字符串"
                    className="w-full p-2.5 font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 focus:outline-none resize-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bearer Token / X-Token（如使用 Token 鉴权）
                  </label>
                  <textarea
                    rows={3}
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="可选：粘贴 Authorization Token"
                    className="w-full p-2.5 font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 focus:outline-none resize-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  自定义 JSON 接口地址（可选，仅允许 htoj.com.cn / api.htoj.com.cn）
                </label>
                <input
                  type="text"
                  value={customApiUrl}
                  onChange={(e) => setCustomApiUrl(e.target.value)}
                  placeholder="留空将自动探测常用接口；若 F12 看到具体 XHR 接口可直接填在此处"
                  className="w-full h-9 px-3 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <label className="font-semibold text-slate-700">自动实时轮询频率：</label>
                  <select
                    value={pollInterval}
                    onChange={(e) => setPollInterval(Number(e.target.value) as 0 | 30 | 60 | 300)}
                    className="h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                  >
                    <option value={0}>关闭自动轮询（仅手动刷新）</option>
                    <option value={30}>每 30 秒自动追踪</option>
                    <option value={60}>每 60 秒自动追踪（推荐）</option>
                    <option value={300}>每 5 分钟自动追踪</option>
                  </select>
                </div>

                <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberCreds}
                    onChange={(e) => setRememberCreds(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  仅在当前浏览器记住登录凭据
                </label>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2 text-slate-600">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  安全说明：代理接口仅转发至核桃OJ 官方域名（htoj.com.cn / api.htoj.com.cn），服务端不会保存或打印您的 Cookie 与 Token。
                </span>
              </div>
            </>
          )}

          {tab === 'excel' && (
            <div className="space-y-3">
              <p className="text-slate-600">
                直接上传从核桃OJ 管理后台导出的「成绩表」Excel（支持 `.xlsx / .xlsm / .xls`），系统将自动识别「OJ ID / 用户ID」「*得分」与「ai作弊」列，并严格与完课表 ID 学员进行匹配。
              </p>
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl py-10 px-6 cursor-pointer transition-colors bg-slate-50 hover:bg-blue-50/40">
                <FileSpreadsheet className="w-8 h-8 text-blue-600 mb-2" />
                <span className="font-semibold text-slate-800">点击选择或拖入核桃OJ 成绩表（支持多选）</span>
                <span className="text-slate-500 mt-1">支持同时导入多个题单进行切换与实时对比</span>
                <input
                  type="file"
                  multiple
                  accept=".xlsx,.xlsm,.xls"
                  className="hidden"
                  onChange={(e) => handleExcelUpload(e.target.files)}
                />
              </label>
            </div>
          )}

          {tab === 'json' && (
            <div className="space-y-3">
              <p className="text-slate-600">
                如果在核桃OJ 管理后台页面打开 F12 Network 面板，可直接复制题单成绩接口返回的 JSON 响应粘贴于此，秒级解析并生成全部图表。
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">题单名称</label>
                <input
                  type="text"
                  value={jsonName}
                  onChange={(e) => setJsonName(e.target.value)}
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">接口 JSON 内容</label>
                <textarea
                  rows={7}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  placeholder='{"problems": [...], "records": [{"uid": "20251001", "scores": [100, 60, ...]}]}'
                  className="w-full p-2.5 font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={`p-3 rounded-lg border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="font-medium">{feedback.text}</div>
              {feedback.type === 'err' && store.syncStatus.lastAttempts.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px] opacity-90 list-disc pl-4">
                  {store.syncStatus.lastAttempts.map((a, idx) => (
                    <li key={idx} className="font-mono break-all">
                      [{a.status || 'ERR'}] {a.url} — {a.note}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            关闭
          </button>
          {tab === 'live' && (
            <>
              <button
                type="button"
                onClick={handleSaveConfigOnly}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                仅保存配置
              </button>
              <button
                type="button"
                onClick={handleSaveAndSync}
                disabled={store.syncStatus.syncing}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${store.syncStatus.syncing ? 'animate-spin' : ''}`} />
                {store.syncStatus.syncing ? '同步中…' : '保存并立即拉取'}
              </button>
            </>
          )}
          {tab === 'json' && (
            <button
              type="button"
              onClick={handleImportJson}
              disabled={!jsonText.trim()}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              解析并导入题单
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
