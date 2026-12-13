import { useEffect, useState } from 'react';
import { Link2 } from 'lucide-react';
import { normalizeHtojJson, type NormalizedTrainingPayload } from '../../lib/htojProxy';

interface HtojBrowserSyncProps {
  tid?: string;
  onSync: (payload: NormalizedTrainingPayload) => void;
}

export function HtojBrowserSync({ onSync, tid }: HtojBrowserSyncProps) {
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

      const sourceUrl = `https://htoj.com.cn/cpp/admin/training/status?tid=${data.tid}`;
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
  }, [requestId, onSync]);

  return (
    <div
      data-teach-htoj-request={requestId || undefined}
      className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3"
    >
      <div className="space-y-2 text-xs leading-5 text-slate-700">
        <p>在同一个 Chrome 或 Edge 浏览器里登录核桃 OJ，打开题单成绩页并保持标签页开启。扩展只传回题目和成绩，无需填写 Cookie 或 Token。</p>
        {tid && /^\d{4,24}$/.test(tid) && (
          <a href={`https://htoj.com.cn/cpp/admin/training/status?tid=${tid}`} target="_blank" rel="noreferrer" className="text-blue-700 underline">
            打开题单 #{tid} 成绩页
          </a>
        )}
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
          disabled={Boolean(requestId)}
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
