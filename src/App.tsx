/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDashboardStore } from './hooks/useDashboardStore';
import { useReminders } from './hooks/useReminders';
import { TopNav, type ActivePage } from './components/TopNav';
import { SmartBriefBar } from './components/SmartBriefBar';
import { CompletionView } from './components/CompletionView';
import { OjTrainingView } from './components/OjTrainingView';
import { ExamTrainingView } from './components/ExamTrainingView';
import { StudentDrawer } from './components/StudentDrawer';
import { ExamStudentDrawer } from './components/ExamStudentDrawer';
import { ExamSheetUploadModal } from './components/ExamSheetUploadModal';
import { ProblemDrawer } from './components/ProblemDrawer';
import { LiveSyncModal } from './components/LiveSyncModal';
import { DataHubModal } from './components/DataHubModal';
import { VercelDeployModal } from './components/VercelDeployModal';
import { ReminderCenter, type ReminderDraft } from './components/ReminderCenter';
import { ReminderAlerts } from './components/ReminderAlerts';
import { CommandPalette } from './components/CommandPalette';
import { MakeupScheduleModal, type MakeupScheduleRequest } from './components/MakeupScheduleModal';
import { RiskFormulaModal } from './components/RiskFormulaModal';
import { AiFeedbackModal } from './components/AiFeedbackModal';
import { followKey, resolveFollowUpStatus } from './utils/analytics';
import { dayLabel, fmtClock } from './utils/reminderParse';

const PAGE_STORAGE_KEY = 'teachActivePageV1';

function readInitialPage(): ActivePage {
  try {
    const h = window.location.hash.replace('#', '');
    if (h === 'completion' || h === 'oj' || h === 'exam') return h;
    const saved = localStorage.getItem(PAGE_STORAGE_KEY);
    if (saved === 'completion' || saved === 'oj' || saved === 'exam') return saved;
  } catch {
    /* ignore */
  }
  return 'completion';
}

export default function App() {
  const store = useDashboardStore();
  const [activePage, setActivePageState] = useState<ActivePage>(() => readInitialPage());
  const [dataHubOpen, setDataHubOpen] = useState(false);
  const [vercelGuideOpen, setVercelGuideOpen] = useState(false);
  const [liveSyncOpen, setLiveSyncOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [reminderDraft, setReminderDraft] = useState<ReminderDraft | null>(null);
  const [makeupRequest, setMakeupRequest] = useState<MakeupScheduleRequest | null>(null);
  const [riskFormulaOpen, setRiskFormulaOpen] = useState(false);
  const [aiFeedbackOpen, setAiFeedbackOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [examUploadState, setExamUploadState] = useState<{
    open: boolean;
    initialLevel?: string;
    syncTid?: string;
  }>({ open: false });
  const [drawerStudent, setDrawerStudent] = useState<{
    studentId: string;
    weekKey?: string;
    highlightProblemIdx?: number | null;
  } | null>(null);
  const [examDrawerStudentId, setExamDrawerStudentId] = useState<string | null>(null);
  const [drawerProblemIdx, setDrawerProblemIdx] = useState<number | null>(null);

  const setActivePage = useCallback((page: ActivePage) => {
    setActivePageState(page);
    try {
      localStorage.setItem(PAGE_STORAGE_KEY, page);
      window.history.replaceState(null, '', `#${page}`);
    } catch {
      /* ignore */
    }
  }, []);

  const openStudentDrawer = useCallback(
    (studentId: string, weekKey?: string, highlightProblemIdx?: number) => {
      setDrawerProblemIdx(null);
      setExamDrawerStudentId(null);
      setDrawerStudent({ studentId, weekKey, highlightProblemIdx: highlightProblemIdx ?? null });
    },
    []
  );

  const [drawerProject, setDrawerProject] = useState('');
  const openExamStudentDrawer = useCallback((studentId: string, project = '') => {
    setDrawerProject(project);
    setDrawerProblemIdx(null);
    setDrawerStudent(null);
    setExamDrawerStudentId(studentId);
  }, []);

  const openProblemDrawer = useCallback((problemIdx: number) => {
    setDrawerStudent(null);
    setExamDrawerStudentId(null);
    setDrawerProblemIdx(problemIdx);
  }, []);

  const openReminders = useCallback((draft?: ReminderDraft) => {
    setReminderDraft(draft ?? null);
    setReminderOpen(true);
  }, []);

  const reminders = useReminders({
    onOpenStudent: (sid) => openStudentDrawer(sid),
  });

  // 同步 hash 与全局快捷键
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace('#', '');
      if (h === 'completion' || h === 'oj' || h === 'exam') setActivePageState(h);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (e.target as HTMLElement | null)?.isContentEditable ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (e.key === '1') setActivePage('completion');
      else if (e.key === '2') setActivePage('oj');
      else if (e.key === '3') setActivePage('exam');
      else if (e.key.toLowerCase() === 'r') setReminderOpen((v) => !v);
      else if (e.key === '/') {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [setActivePage]);

  // 顶部导航计数徽标
  const navBadges = useMemo(() => {
    const needFollow = store.anchoredRoster.filter((s) => {
      const fk = followKey(s.class_id, s.student_id, s.latest_week);
      return resolveFollowUpStatus(s.latest_status, store.followUps[fk]) === '待跟进';
    }).length;
    const ojZero = store.ojAnalytics.problems.length
      ? store.ojAnalytics.students.filter((s) => s.match_type === '无OJ记录' || s.solved === 0).length
      : 0;
    const examAttention = store.examSheets.length
      ? store.examAnalytics.students.filter(
          (s) => s.prepStatus === '待重点干预' || s.prepStatus === '冲刺刷题中'
        ).length
      : 0;
    return {
      completion: needFollow || undefined,
      oj: ojZero || undefined,
      exam: examAttention || undefined,
    };
  }, [
    store.anchoredRoster,
    store.followUps,
    store.ojAnalytics.problems.length,
    store.ojAnalytics.students,
    store.examSheets.length,
    store.examAnalytics.students,
  ]);

  return (
    <div className="min-h-screen text-slate-900 flex flex-col">
      <TopNav
        activePage={activePage}
        onChangePage={setActivePage}
        onOpenDataHub={() => setDataHubOpen(true)}
        onOpenVercelGuide={() => setVercelGuideOpen(true)}
        onOpenReminders={() => openReminders()}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenAiFeedback={() => setAiFeedbackOpen(true)}
        extensionsEnabled={store.extensionsEnabled}
        onToggleExtensions={store.toggleExtensionsEnabled}
        reminders={reminders}
        badges={navBadges}
      />

      <SmartBriefBar
        store={store}
        reminders={reminders}
        activePage={activePage}
        onChangePage={setActivePage}
        onOpenReminders={openReminders}
        onOpenStudent={(sid) => openStudentDrawer(sid)}
        onOpenLiveSync={() => setLiveSyncOpen(true)}
      />

      <main className="flex-1 pb-12">
        {activePage === 'completion' ? (
          <CompletionView
            store={store}
            onOpenStudentDrawer={openStudentDrawer}
            onOpenDataHub={() => setDataHubOpen(true)}
            onRequestMakeupSchedule={setMakeupRequest}
            onOpenRiskFormula={() => setRiskFormulaOpen(true)}
          />
        ) : activePage === 'oj' ? (
          <OjTrainingView
            store={store}
            onOpenStudentDrawer={openStudentDrawer}
            onOpenProblemDrawer={openProblemDrawer}
            onOpenLiveSync={() => setLiveSyncOpen(true)}
            onOpenDataHub={() => setDataHubOpen(true)}
          />
        ) : (
          <ExamTrainingView
            store={store}
            onOpenExamStudentDrawer={openExamStudentDrawer}
            onOpenExamUploadModal={(initialLevel, syncTid) =>
              setExamUploadState({ open: true, initialLevel, syncTid })
            }
            onOpenDataHub={() => setDataHubOpen(true)}
          />
        )}
      </main>

      <StudentDrawer
        studentId={drawerStudent?.studentId || null}
        focusWeek={drawerStudent?.weekKey}
        highlightProblemIdx={drawerStudent?.highlightProblemIdx}
        store={store}
        onClose={() => setDrawerStudent(null)}
        onJumpProblem={(idx) => openProblemDrawer(idx)}
        onScheduleReminder={(draft) => {
          setDrawerStudent(null);
          openReminders(draft);
        }}
        onRequestMakeupSchedule={setMakeupRequest}
        onOpenAiModal={() => {
          setDrawerStudent(null);
          setAiFeedbackOpen(true);
        }}
      />

      <ExamStudentDrawer
        studentId={examDrawerStudentId}
        initialProject={drawerProject}
        store={store}
        onClose={() => setExamDrawerStudentId(null)}
        onJumpCourseDrawer={(sid) => openStudentDrawer(sid)}
        onScheduleReminder={(draft) => {
          setExamDrawerStudentId(null);
          openReminders(draft);
        }}
      />

      <ProblemDrawer
        problemIdx={drawerProblemIdx}
        store={store}
        onClose={() => setDrawerProblemIdx(null)}
        onJumpStudent={(sid) => openStudentDrawer(sid)}
      />

      <LiveSyncModal
        open={liveSyncOpen}
        store={store}
        onClose={() => setLiveSyncOpen(false)}
      />

      <ExamSheetUploadModal
        open={examUploadState.open}
        initialLevel={examUploadState.initialLevel}
        syncTid={examUploadState.syncTid}
        store={store}
        onClose={() => setExamUploadState({ open: false })}
      />

      <DataHubModal
        open={dataHubOpen}
        store={store}
        onClose={() => setDataHubOpen(false)}
        onOpenExamUpload={() => {
          setDataHubOpen(false);
          setExamUploadState({ open: true });
        }}
      />

      <VercelDeployModal
        open={vercelGuideOpen}
        store={store}
        onClose={() => setVercelGuideOpen(false)}
      />

      <ReminderCenter
        open={reminderOpen}
        onClose={() => {
          setReminderOpen(false);
          setReminderDraft(null);
        }}
        reminders={reminders}
        roster={store.anchoredRoster}
        draft={reminderDraft}
        onOpenStudent={(sid) => {
          setReminderOpen(false);
          openStudentDrawer(sid);
        }}
        showToast={store.showToast}
      />

      <ReminderAlerts
        reminders={reminders}
        onOpenStudent={(sid) => openStudentDrawer(sid)}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        store={store}
        reminders={reminders}
        onChangePage={setActivePage}
        onOpenStudent={(sid) => openStudentDrawer(sid)}
        onOpenReminders={() => openReminders()}
        onOpenDataHub={() => setDataHubOpen(true)}
        onOpenLiveSync={() => setLiveSyncOpen(true)}
        onOpenVercelGuide={() => setVercelGuideOpen(true)}
      />

      <AiFeedbackModal
        open={aiFeedbackOpen}
        onClose={() => setAiFeedbackOpen(false)}
        store={store}
      />

      <RiskFormulaModal
        open={riskFormulaOpen}
        onClose={() => setRiskFormulaOpen(false)}
        store={store}
      />

      <MakeupScheduleModal
        request={makeupRequest}
        onClose={() => setMakeupRequest(null)}
        onConfirm={({ at, leadMin, note }) => {
          if (!makeupRequest) return;
          store.setCourseFollowUp(makeupRequest.fKey, '已安排补课');
          const timeTag = `[补课时间 ${dayLabel(at)} ${fmtClock(at)}]`;
          const mergedNote = [makeupRequest.existingRemark, timeTag, note].filter(Boolean).join(' · ');
          store.setCourseRemark(makeupRequest.fKey, mergedNote);
          reminders.addReminder({
            title: `补课提醒：${makeupRequest.studentName}（${makeupRequest.classId}）`,
            at,
            repeat: 'none',
            leadMin,
            category: 'class',
            studentId: makeupRequest.studentId,
            studentName: makeupRequest.studentName,
            note: note || undefined,
          });
          store.showToast(
            `已为 ${makeupRequest.studentName} 安排补课（${dayLabel(at)} ${fmtClock(at)}）并启动到点提醒`
          );
          setMakeupRequest(null);
        }}
      />

      {store.toastMsg && (
        <div
          role="status"
          className="no-print fixed bottom-5 right-5 z-[80] px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-[0_12px_32px_rgba(20,32,58,0.28)] animate-fade-up"
        >
          {store.toastMsg}
        </div>
      )}
    </div>
  );
}
