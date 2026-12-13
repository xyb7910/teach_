import { useEffect, useState } from 'react';
import { Link2 } from 'lucide-react';
import { extractTid, parseTrainingLinks, trainingStatusUrl, normalizeHtojJson, type NormalizedTrainingPayload } from '../../lib/htojProxy';

interface HtojBrowserSyncProps {
  value: string;
  onChange: (value: string) => void;
  currentTid?: string;
  project?: string;
  onSync: (payload: NormalizedTrainingPayload) => void;
}

const linkKey = (project?: string) => project ? 'teach:exam-tids:' + project : 'teach:htoj-saved-tids';

export function readLinks(project?: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(linkKey(project)) || '[]');
    return Array.isArray(saved) ? saved.filter(id => typeof id === 'string' && /^\d{4,24}$/.test(id)) : [];
  } catch {
    return [];
  }
}

export function HtojBrowserSync({ onSync, value, onChange, currentTid, project }: HtojBrowserSyncProps) {
  const [links, setLinks] = useState(() => readLinks(project));
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const tid = extractTid(value);
  const invalid = Boolean(value.trim() && !tid);

  function selectLink(input: string) {
    setRequestId('');
    setFeedback('');
    setNotice('');
    onChange(input);
  }

  function saveLinks(next: string[], message: string) {
    setLinks(next);
    try {
      localStorage.setItem(linkKey(project), JSON.stringify(next));
      setNotice(message);
    } catch {
      setNotice('当前浏览器无法保存链接，本次仍可使用。');
    }
  }

  async function upload(file: File) {
    if (file.size > 1024 * 1024) return setNotice('请选择不超过 1 MB 的文件。');
    setLoading(true);
    try {
      const { ids, invalid } = parseTrainingLinks(await file.text());
      if (!ids.length) return setNotice('没有找到有效题单，请每行填写一个核桃 OJ 链接或 TID。');
      selectLink(trainingStatusUrl(ids[0]));
      const next = [...new Set([...ids, ...links])];
      saveLinks(next, `新增 ${next.length - links.length} 个题单链接，跳过 ${invalid} 行无效内容。请选择题单后同步。`);
    } catch {
      setNotice('无法读取文件，请使用 UTF-8 文本文件。');
    } finally {
      setLoading(false);
    }
  }

  const [requestId, setRequestId] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!requestId) return;
    const timeout = window.setTimeout(() => {
      setRequestId('');
      setFeedback('等待浏览器扩展超时，请重新发起同步。');
    }, 90_000);

    function receive(event: MessageEvent) {
      const data = event.data;
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        data?.type !== 'teach:htoj-browser-result' ||
        data.requestId !== requestId ||
        typeof data.tid !== 'string' ||
        !/^\d{4,24}$/.test(data.tid)
      ) return;

      if (tid && data.tid !== tid) {
        setRequestId('');
        setFeedback(`扩展返回的是 #${data.tid}，与指定的 #${tid} 不符。未导入成绩，请重新选择题单。`);
        return;
      }
      const sourceUrl = trainingStatusUrl(data.tid);
      setRequestId('');
      try {
        const payload = normalizeHtojJson(data.raw, data.tid, sourceUrl);
        if (!payload?.problems.length || !payload.records.length) throw new Error('无法识别逐题成绩');
        onSync(payload);
        setFeedback(`已同步题单 #${payload.tid}（${payload.problems.length} 题 · ${payload.records.length} 条记录）`);
      } catch {
        setFeedback('已收到浏览器响应，但未识别到逐题成绩。请确认打开的是题单成绩页。');
      }
    }

    window.addEventListener('message', receive);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', receive);
    };
  }, [requestId, onSync, tid]);

  return (
    <div
      data-teach-htoj-request={requestId || undefined}
      className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3"
    >
      <div className="space-y-2 text-xs leading-5 text-slate-700">
        <fieldset disabled={Boolean(requestId) || loading} className="space-y-2 min-w-0">
          <label className="block font-semibold">
            {project ? `「${project}」题单链接或 TID` : '自定义题单链接或 TID'}
            <input type="text" value={value} onChange={e => selectLink(e.target.value)}
              aria-invalid={invalid} placeholder="粘贴核桃 OJ 题单链接或数字 TID，留空可在扩展中任选"
              className="block w-full mt-1 rounded-lg border border-slate-300 bg-white p-2 font-normal disabled:opacity-60" />
          </label>
          {invalid && <p role="alert" className="text-rose-700">请输入核桃 OJ 的 HTTPS 题单链接或 4–24 位数字 TID。</p>}
          <div className="flex flex-wrap items-center gap-3 text-blue-700">
            {currentTid && extractTid(currentTid) && (
              <button type="button" onClick={() => selectLink(trainingStatusUrl(currentTid))}>使用当前题单 #{currentTid}</button>
            )}
            {tid && !links.includes(tid) && (
              <button type="button" onClick={() => saveLinks([tid, ...links], '已保存到当前浏览器。')}>保存链接</button>
            )}
            <label className="cursor-pointer underline">
              {loading ? '读取中…' : '上传链接文件'}
              <input type="file" accept=".txt,.csv" className="sr-only" onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void upload(file);
              }} />
            </label>
            <span className="text-slate-600">TXT 或单列 CSV，每行一个链接或 TID</span>
          </div>
          {links.length > 0 && (
            <div className="flex gap-2">
              <select aria-label="已保存的题单链接" className="flex-1 min-w-0 rounded-md border bg-white p-1.5"
                value={tid && links.includes(tid) ? tid : ''}
                onChange={e => selectLink(e.target.value ? trainingStatusUrl(e.target.value) : '')}>
                <option value="">从已保存的链接中选择（{links.length}）</option>
                {links.map(id => <option key={id} value={id}>题单 #{id}</option>)}
              </select>
              {tid && links.includes(tid) && <button type="button" className="text-rose-700" onClick={() => {
                selectLink('');
                saveLinks(links.filter(id => id !== tid), '已移除链接，已同步的成绩仍保留。');
              }}>移除链接</button>}
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
        </fieldset>
        {tid && <a href={trainingStatusUrl(tid)} target="_blank" rel="noreferrer" className="inline-block text-blue-700 underline">
          打开题单 #{tid} 成绩页
        </a>}
        <p>在同一个 Chrome 或 Edge 浏览器里登录核桃 OJ，保持题单成绩页开启，再回到看板同步。</p>
        <details>
          <summary className="cursor-pointer font-semibold">首次使用？下载并安装扩展</summary>
          <ol className="list-decimal pl-5">
            <li><a className="text-blue-700 underline" href="/htoj-browser-extension.zip" download>下载核桃 OJ 同步扩展</a>，解压到本地文件夹。</li>
            <li>打开 Chrome 的扩展程序管理页或 Edge 的扩展管理页，开启开发者模式。</li>
            <li>点击「加载已解压的扩展程序」，选择包含 manifest.json 的文件夹。</li>
          </ol>
        </details>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={Boolean(requestId) || invalid || loading}
          onClick={() => {
            setFeedback('');
            setRequestId(Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'));
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
        >
          <Link2 className="size-3.5" />
          使用当前浏览器登录
        </button>
        {requestId && <button type="button" onClick={() => setRequestId('')} className="px-2 py-1 text-xs text-blue-800">取消等待</button>}
      </div>
      <p role="status" className="text-xs text-slate-700">
        {requestId
          ? '请点击浏览器工具栏上的「教学数据看板 · 核桃 OJ 同步」，选择题单并拉取。'
          : feedback || '在看板点击上方按钮，再打开工具栏的同步扩展，选择题单并点击「拉取并同步」。'}
      </p>
    </div>
  );
}
