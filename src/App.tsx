/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { useDashboardStore } from './hooks/useDashboardStore';
import { TopNav, type ActivePage } from './components/TopNav';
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

export default function App() {
  const store = useDashboardStore();
  const [activePage, setActivePage] = useState<ActivePage>('completion');
  const [dataHubOpen, setDataHubOpen] = useState(false);
  const [vercelGuideOpen, setVercelGuideOpen] = useState(false);
  const [liveSyncOpen, setLiveSyncOpen] = useState(false);
  const [examUploadState, setExamUploadState] = useState<{
    open: boolean;
    initialLevel?: string;
  }>({ open: false });
  const [drawerStudent, setDrawerStudent] = useState<{
    studentId: string;
    weekKey?: string;
    highlightProblemIdx?: number | null;
  } | null>(null);
  const [examDrawerStudentId, setExamDrawerStudentId] = useState<string | null>(null);
  const [drawerProblemIdx, setDrawerProblemIdx] = useState<number | null>(null);

  const openStudentDrawer = (studentId: string, weekKey?: string, highlightProblemIdx?: number) => {
    setDrawerProblemIdx(null);
    setExamDrawerStudentId(null);
    setDrawerStudent({ studentId, weekKey, highlightProblemIdx: highlightProblemIdx ?? null });
  };

  const openExamStudentDrawer = (studentId: string) => {
    setDrawerProblemIdx(null);
    setDrawerStudent(null);
    setExamDrawerStudentId(studentId);
  };

  const openProblemDrawer = (problemIdx: number) => {
    setDrawerStudent(null);
    setExamDrawerStudentId(null);
    setDrawerProblemIdx(problemIdx);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <TopNav
        activePage={activePage}
        onChangePage={setActivePage}
        onOpenDataHub={() => setDataHubOpen(true)}
        onOpenVercelGuide={() => setVercelGuideOpen(true)}
      />

      <main className="flex-1 pb-12">
        {activePage === 'completion' ? (
          <CompletionView
            store={store}
            onOpenStudentDrawer={openStudentDrawer}
            onOpenDataHub={() => setDataHubOpen(true)}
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
            onOpenExamUploadModal={(initialLevel) =>
              setExamUploadState({ open: true, initialLevel })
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
      />

      <ExamStudentDrawer
        studentId={examDrawerStudentId}
        store={store}
        onClose={() => setExamDrawerStudentId(null)}
        onJumpCourseDrawer={(sid) => openStudentDrawer(sid)}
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

      {store.toastMsg && (
        <div
          role="status"
          className="no-print fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-lg shadow-lg"
        >
          {store.toastMsg}
        </div>
      )}
    </div>
  );
}
