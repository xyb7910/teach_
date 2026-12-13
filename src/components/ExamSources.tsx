import { useState } from 'react';
import { Database, RefreshCw, Plus } from 'lucide-react';
import type { DashboardStore } from '../hooks/useDashboardStore';
import { normalizeStudentId } from '../utils/parsers';
import { readLinks } from './HtojBrowserSync';

interface Props {
  store: DashboardStore;
  project: string;
  sourceId: string;
  onProject: (name: string) => void;
  onSource: (id: string) => void;
  onOpen: (project?: string, syncTid?: string) => void;
}

export function ExamSources({store, project, sourceId, onProject, onSource, onOpen}: Props) {
  const [progress, setProgress] = useState('');
  const [report, setReport] = useState('');
  const [choose, setChoose] = useState(false);
  const projects = [...new Set([...store.allExamLevels.map(l => l.name), ...store.examSheets.map(s => s.levelName)])];
  const sheets = store.examSheets.filter(s => !project || s.levelName === project);
  const selected = sheets.find(s => s.id === sourceId);
  const names = project ? [project] : projects;
  const targets = names.flatMap(name => {
    const live = sheets.filter(s => s.levelName === name && s.origin === 'live' && s.tid);
    const ids = selected ? (selected.origin === 'live' && selected.tid ? [selected.tid] : [])
      : [...new Set([...live.map(s => s.tid!), ...readLinks(name)])];
    return ids.map(tid => ({
      name, tid,
      target: live.find(s => s.tid === tid)?.targetRate ?? store.allExamLevels.find(l => l.name === name)?.targetRate ?? 0.8,
    }));
  });
  const canBatch = Boolean(store.liveSyncConfig.token.trim());
  const roster = new Set(store.anchoredRoster.map(r => r.student_id));
  const matched = new Set<string>();
  for (const sh of selected ? [selected] : sheets) {
    for (const row of sh.mode === 'detailed' ? sh.detailedRecords : sh.summaryRecords) {
      const uid = normalizeStudentId(row.uid);
      if (roster.has(uid)) matched.add(uid);
    }
  }

  async function refresh() {
    const failures: string[] = [];
    let success = 0;
    setReport('');
    try {
      for (const {name, tid, target} of targets) {
        setProgress(`${success + failures.length + 1}/${targets.length} · ${name} #${tid}`);
        const result = await store.syncHtojExamSheet(name, tid, target, {customApiUrl: ''});
        if (result.ok) success++;
        else {
          failures.push(`${name} #${tid}：${result.message}`);
          if (result.authRequired) break;
        }
      }
      const skipped = targets.length - success - failures.length;
      setReport(`已更新 ${success} 份，失败 ${failures.length} 份，跳过 ${skipped} 份。` + failures.join(' · '));
    } finally {
      setProgress('');
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Database className="size-4 text-blue-600" />比赛项目与数据源
        </h2>
        <span className="text-slate-500">已匹配 {matched.size} 名学员 · {selected ? 1 : sheets.length} 份成绩 · {targets.length} 个在线题单</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="比赛项目" value={project || 'all'} disabled={!!progress}
          onChange={e => { onSource(''); onProject(e.target.value); setReport(''); setChoose(false); }}
          className="h-9 min-w-36 rounded-lg border border-slate-200 bg-white px-2">
          <option value="all">全部比赛项目</option>
          {projects.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <select aria-label="比赛数据源" value={sourceId} disabled={!!progress}
          onChange={e => {
            const sh = sheets.find(s => s.id === e.target.value);
            if (sh) onProject(sh.levelName);
            onSource(e.target.value);
            setChoose(false);
            setReport('');
          }} className="h-9 min-w-44 max-w-full flex-1 rounded-lg border border-slate-200 bg-white px-2">
          <option value="">合并全部数据源</option>
          {sheets.map(s => <option key={s.id} value={s.id}>
            {s.levelName} · {s.origin === 'live' ? 'OJ' : s.origin === 'sample' ? '示例' : s.origin === 'snapshot' ? 'OJ 快照' : '表格'} · {s.name}
          </option>)}
        </select>
        <button type="button" disabled={!!progress} onClick={() => onOpen(project || undefined, '')}
          className="flex h-9 items-center gap-1 rounded-lg border border-blue-200 px-3 font-medium text-blue-700">
          <Plus className="size-4" />绑定 OJ 题单
        </button>
        <button type="button" disabled={!!progress || (!!selected && !targets.length)}
          onClick={() => {
            if (canBatch && targets.length) void refresh();
            else if (targets.length > 1) setChoose(!choose);
            else onOpen(project || (targets.length === 1 ? targets[0].name : undefined), targets.length === 1 ? targets[0].tid : '');
          }}
          className="flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 font-semibold text-white disabled:opacity-50">
          <RefreshCw className={`size-4 ${progress ? 'animate-spin' : ''}`} />
          {progress || (canBatch && targets.length ? `拉取 ${targets.length} 份进度` : '浏览器拉取')}
        </button>
      </div>
      <p className="text-slate-500">
        {selected ? `${selected.levelName} · 更新于 ${new Date(selected.updatedAt).toLocaleString('zh-CN')} · ` : ''}
        {selected && !targets.length ? '本地成绩请在「上传 / 管理等级题单」中更新。' :
          '按项目和学生 ID 匹配，未出现在数据源中的学生不计入该份题单。浏览器逐份同步，配置 OJ 代理授权后可批量拉取。'}
      </p>
      {targets.length > 1 && (
        <details open={choose} onToggle={e => setChoose(e.currentTarget.open)} className="text-slate-700">
          <summary className="cursor-pointer font-medium text-blue-700">选择在线题单逐份同步</summary>
          <div className="mt-2 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
            {targets.map(({name,tid}) => (
              <button type="button" key={JSON.stringify([name,tid])} disabled={!!progress}
                className="rounded-md border border-slate-200 px-2 py-1.5 hover:bg-blue-50"
                onClick={() => onOpen(name, tid)}>{name} · #{tid}</button>
            ))}
          </div>
        </details>
      )}
      {report && <p role="status" className="break-words text-slate-700">{report}</p>}
    </section>
  );
}
