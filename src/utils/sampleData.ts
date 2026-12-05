import {
  DEFAULT_HTOJ_TID,
  DEFAULT_HTOJ_URL,
  type CompletionRecord,
  type CompletionSource,
  type ExamSheetSource,
  type FollowUpStatus,
  type OjProblemDef,
  type OjRawAccountRecord,
  type OjTrainingSource,
  type StudentExamProfile,
  type StudentOjNote,
} from '../types/dashboard';

const SAMPLE_STUDENTS = [
  { id: '20251001', name: '陈思远', cls: 'C++2501', profile: 'top' },
  { id: '20251002', name: '林知夏', cls: 'C++2501', profile: 'top' },
  { id: '20251003', name: '周浩宇', cls: 'C++2501', profile: 'good' },
  { id: '20251004', name: '吴雨桐', cls: 'C++2501', profile: 'slow_oj' },
  { id: '20251005', name: '徐明泽', cls: 'C++2501', profile: 'slow_oj' },
  { id: '20251006', name: '黄奕辰', cls: 'C++2501', profile: 'good' },
  { id: '20251007', name: '赵若溪', cls: 'C++2501', profile: 'self_oj' },
  { id: '20251008', name: '孙子轩', cls: 'C++2501', profile: 'risk' },
  { id: '20251009', name: '朱嘉豪', cls: 'C++2501', profile: 'top' },
  { id: '20251010', name: '胡诗涵', cls: 'C++2501', profile: 'slow_oj' },
  { id: '20251011', name: '郭宇航', cls: 'C++2501', profile: 'good' },
  { id: '20251012', name: '何婉清', cls: 'C++2501', profile: 'no_oj' },
  { id: '20251013', name: '高俊杰', cls: 'C++2501', profile: 'risk' },
  { id: '20251014', name: '罗梓墨', cls: 'C++2501', profile: 'good' },

  { id: '20252001', name: '郑启航', cls: 'C++2502', profile: 'top' },
  { id: '20252002', name: '谢欣怡', cls: 'C++2502', profile: 'good' },
  { id: '20252003', name: '唐文博', cls: 'C++2502', profile: 'slow_oj' },
  { id: '20252004', name: '冯一诺', cls: 'C++2502', profile: 'top' },
  { id: '20252005', name: '曹景行', cls: 'C++2502', profile: 'self_oj' },
  { id: '20252006', name: '彭书瑶', cls: 'C++2502', profile: 'good' },
  { id: '20252007', name: '董浩然', cls: 'C++2502', profile: 'risk' },
  { id: '20252008', name: '萧语晨', cls: 'C++2502', profile: 'slow_oj' },
  { id: '20252009', name: '程彦霖', cls: 'C++2502', profile: 'good' },
  { id: '20252010', name: '袁清扬', cls: 'C++2502', profile: 'no_oj' },
  { id: '20252011', name: '邓博文', cls: 'C++2502', profile: 'top' },
  { id: '20252012', name: '许诺言', cls: 'C++2502', profile: 'risk' },

  { id: '20253001', name: '傅天佑', cls: 'C++2503', profile: 'top' },
  { id: '20253002', name: '沈佳宁', cls: 'C++2503', profile: 'good' },
  { id: '20253003', name: '曾子墨', cls: 'C++2503', profile: 'slow_oj' },
  { id: '20253004', name: '吕泽宇', cls: 'C++2503', profile: 'good' },
  { id: '20253005', name: '苏沐阳', cls: 'C++2503', profile: 'self_oj' },
  { id: '20253006', name: '卢思琪', cls: 'C++2503', profile: 'risk' },
  { id: '20253007', name: '蒋明远', cls: 'C++2503', profile: 'top' },
  { id: '20253008', name: '蔡知行', cls: 'C++2503', profile: 'slow_oj' },
  { id: '20253009', name: '贾辰熙', cls: 'C++2503', profile: 'no_oj' },
  { id: '20253010', name: '丁悦心', cls: 'C++2503', profile: 'good' },
];

const WEEKS = [
  { date: '2026-11-07', module: '动态规划专题', lesson: '第1讲 背包模型进阶' },
  { date: '2026-11-14', module: '动态规划专题', lesson: '第2讲 区间DP与状态转移' },
  { date: '2026-11-21', module: '图论专题', lesson: '第3讲 最短路与Dijkstra' },
  { date: '2026-11-28', module: '图论专题', lesson: '第4讲 拓扑排序与最小生成树' },
  { date: '2026-12-03', module: '数据结构专题', lesson: '第5讲 线段树与树状数组' },
];

const PROBLEMS: OjProblemDef[] = [
  { id: 'P1001', title: '01背包标准模板' },
  { id: 'P1002', title: '完全背包方案数' },
  { id: 'P1003', title: '多重背包二进制优化' },
  { id: 'P1004', title: '石子合并（区间DP）' },
  { id: 'P1005', title: '环形能量项链' },
  { id: 'P1006', title: '单源最短路标准版' },
  { id: 'P1007', title: '分层图最短路' },
  { id: 'P1008', title: '拓扑排序与字典序' },
  { id: 'P1009', title: 'Kruskal 最小生成树' },
  { id: 'P1010', title: '树状数组单点修改' },
  { id: 'P1011', title: '线段树区间加与求和' },
  { id: 'P1012', title: '线段树维护区间最值' },
  { id: 'P1013', title: '树形DP·上司的舞会' },
  { id: 'P1014', title: '状压DP·互不侵犯' },
];

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildSampleDataset(): {
  completionSources: CompletionSource[];
  ojSources: OjTrainingSource[];
  followUps: Record<string, FollowUpStatus>;
  reasons: Record<string, string>;
  reasonTags: Record<string, string[]>;
  followMeta: Record<string, string>;
  ojNotes: Record<string, StudentOjNote>;
  examSheets: ExamSheetSource[];
  examProfiles: Record<string, StudentExamProfile>;
} {
  const rand = seededRand(22527);
  const completionRecords: CompletionRecord[] = [];
  const followUps: Record<string, FollowUpStatus> = {};
  const reasons: Record<string, string> = {};
  const reasonTags: Record<string, string[]> = {};
  const followMeta: Record<string, string> = {};

  for (const st of SAMPLE_STUDENTS) {
    const statuses: ('已完课' | '到课未完课' | '未到课')[] = WEEKS.map((_, wi) => {
      const r = rand();
      if (st.profile === 'top') return r < 0.94 ? '已完课' : '到课未完课';
      if (st.profile === 'good' || st.profile === 'slow_oj') return r < 0.84 ? '已完课' : r < 0.94 ? '到课未完课' : '未到课';
      if (st.profile === 'self_oj') return r < 0.48 ? '已完课' : r < 0.72 ? '到课未完课' : '未到课';
      if (st.profile === 'no_oj') return wi === 4 ? '到课未完课' : r < 0.7 ? '已完课' : '到课未完课';
      return r < 0.35 ? '已完课' : r < 0.65 ? '到课未完课' : '未到课';
    });

    const overallRate = statuses.filter((x) => x === '已完课').length / WEEKS.length;

    WEEKS.forEach((w, wi) => {
      const status = statuses[wi];
      const completed = status === '已完课';
      const attended = status !== '未到课';
      const live = completed ? 78 + Math.floor(rand() * 14) : attended ? 32 + Math.floor(rand() * 25) : 0;
      const rec = completed ? Math.floor(rand() * 12) : attended ? Math.floor(rand() * 15) : 0;

      completionRecords.push({
        class_id: st.cls,
        student_id: st.id,
        student_name: st.name,
        course_name: `${w.module}-${w.lesson}`,
        module: w.module,
        lesson: w.lesson,
        scheduled_date: w.date,
        course_status: status,
        completed,
        attended,
        missing_parts: completed ? '' : attended ? '课后随堂测、编程实操' : '直播课、随堂测、编程实操',
        attendance_evidence: completed
          ? `有直播进入时间；直播${live}分钟`
          : attended
            ? `有直播进入时间；直播${live}分钟（中途退出）`
            : '无直播进入时间且观看时长为0',
        overall_completion_rate: overallRate,
        live_entry: attended ? `${w.date} 19:0${Math.floor(rand() * 6)}:12` : '',
        live_minutes: live,
        recorded_minutes: rec,
        total_watch_minutes: live + rec,
        incomplete_reason: completed ? '' : attended ? '课后实操环节未提交' : '未进入直播且未看录播',
        _source_file: '信奥C++提高班_秋季完课数据.xlsx',
      });

      if (wi === 4 && status !== '已完课') {
        const key = `${st.cls}|${st.id}|2026-11-30`;
        if (st.profile === 'risk') {
          followUps[key] = '已联系';
          reasonTags[key] = ['未进入直播', '家长原因'];
          reasons[key] = '家长反馈本周月考复习，已约定周日晚补看线段树录播并补交作业';
          followMeta[key] = '2026-12-04T11:20:00.000Z';
        } else if (st.profile === 'self_oj') {
          followUps[key] = '原因已确认';
          reasonTags[key] = ['请假/调课'];
          reasons[key] = '学校信息学社团冲突请假，已自学讲义并在 OJ 提前刷题';
          followMeta[key] = '2026-12-04T09:45:00.000Z';
        } else {
          followUps[key] = status === '到课未完课' ? '已安排补课' : '待跟进';
          reasonTags[key] = status === '到课未完课' ? ['环节未完成'] : ['学员遗忘'];
          reasons[key] = status === '到课未完课' ? '直播已听完，提醒周末前补交随堂测' : '';
          followMeta[key] = '2026-12-04T14:10:00.000Z';
        }
      }
    });
  }

  // Generate OJ scores with realistic difficulty gradient & bottlenecks on P1005, P1007, P1012, P1014
  const problemDifficulty = [0.92, 0.88, 0.74, 0.72, 0.45, 0.82, 0.36, 0.76, 0.78, 0.8, 0.56, 0.32, 0.42, 0.18];
  const ojRecords: OjRawAccountRecord[] = [];
  const ojNotes: Record<string, StudentOjNote> = {};

  for (const st of SAMPLE_STUDENTS) {
    if (st.profile === 'no_oj') {
      ojNotes[st.id] = {
        remark: '尚未绑定核桃OJ 账号，需确认学生ID是否填错',
        focused: true,
        updatedAt: '2026-12-04T15:00:00.000Z',
      };
      continue;
    }

    const mult =
      st.profile === 'top'
        ? 1.25
        : st.profile === 'self_oj'
          ? 1.15
          : st.profile === 'good'
            ? 0.92
            : st.profile === 'slow_oj'
              ? 0.42
              : 0.28;

    const scores: (number | null)[] = PROBLEMS.map((_, pi) => {
      const p = Math.min(0.98, problemDifficulty[pi] * mult);
      const r = rand();
      if (r < p) return 100;
      if (r < p + 0.18) return [20, 40, 60, 70, 80][Math.floor(rand() * 5)];
      if (r < p + 0.28) return 0;
      return null;
    });

    const cheats: boolean[] = new Array(PROBLEMS.length).fill(false);
    // Realistic 2 AI cheat flags for review demo
    if (st.id === '20251008') {
      scores[6] = 100;
      cheats[6] = true;
      ojNotes[st.id] = {
        remark: 'P1007 分层图最短路触发 AI 作弊标记，需下节课抽查思路讲解',
        focused: true,
        updatedAt: '2026-12-04T16:12:00.000Z',
      };
    }
    if (st.id === '20252007') {
      scores[10] = 100;
      cheats[10] = true;
      ojNotes[st.id] = {
        remark: '线段树代码风格异常，待助教一对一核验',
        focused: true,
        updatedAt: '2026-12-04T16:25:00.000Z',
      };
    }
    if (st.id === '20251004') {
      ojNotes[st.id] = {
        remark: '课上听讲认真但 OJ 刷题偏慢，区间DP与分层图卡点明显，建议先巩固 P1003~P1006',
        focused: true,
        updatedAt: '2026-12-04T13:40:00.000Z',
      };
    }

    ojRecords.push({
      uid: st.id,
      username: `ht_${st.id.slice(-4)}`,
      nickname: st.name,
      name: st.name,
      rawTotal: scores.reduce<number>((a, v) => a + (v ?? 0), 0),
      scores,
      cheats,
    });
  }

  // Add 2 out-of-roster OJ accounts to demonstrate strict filtering ("只统计完课表格中的id学员")
  ojRecords.push(
    {
      uid: '20249988',
      username: 'guest_auditor_01',
      nickname: '旁听生-王测试',
      name: '王测试',
      rawTotal: 900,
      scores: PROBLEMS.map((_, i) => (i < 9 ? 100 : null)),
      cheats: new Array(PROBLEMS.length).fill(false),
    },
    {
      uid: '20249999',
      username: 'ta_helper',
      nickname: '助教测试号',
      name: '助教验题',
      rawTotal: 1400,
      scores: PROBLEMS.map(() => 100),
      cheats: new Array(PROBLEMS.length).fill(false),
    }
  );

  // Build multi-level Competition & Grading Exam sheets (GESP 3级, GESP 4级, CSP-J)
  const gesp3Problems: OjProblemDef[] = [
    { id: 'G3-01', title: '进制转换与位运算基础' },
    { id: 'G3-02', title: '一维数组统计与差分' },
    { id: 'G3-03', title: '字符串反转与回文判断' },
    { id: 'G3-04', title: '模拟：小核桃的日程表' },
    { id: 'G3-05', title: '枚举：质数回文统计' },
    { id: 'G3-06', title: '贪心入门：排队接水' },
    { id: 'G3-07', title: '真题模拟：加密字符串' },
    { id: 'G3-08', title: '真题模拟：完全平方数对' },
  ];
  const gesp4Problems: OjProblemDef[] = [
    { id: 'G4-01', title: '结构体排序与多关键字' },
    { id: 'G4-02', title: '二维数组与矩阵旋转' },
    { id: 'G4-03', title: '递推与斐波那契变形' },
    { id: 'G4-04', title: '高精度加法与减法' },
    { id: 'G4-05', title: '前缀和与二维区间查询' },
    { id: 'G4-06', title: '指针与函数递归调试' },
    { id: 'G4-07', title: '真题压轴：黑白方块计数' },
    { id: 'G4-08', title: '真题压轴：相似字符串判定' },
    { id: 'G4-09', title: '真题压轴：田忌赛马贪心' },
    { id: 'G4-10', title: '真题压轴：最优区间划分' },
  ];
  const cspjProblems: OjProblemDef[] = [
    { id: 'J-01', title: 'CSP-J T1 扑克牌去重' },
    { id: 'J-02', title: 'CSP-J T2 地图探险模拟' },
    { id: 'J-03', title: 'CSP-J T3 小木棍构造贪心' },
    { id: 'J-04', title: 'CSP-J T4 接龙动态规划' },
    { id: 'J-05', title: '二分答案：砍树与跳石头' },
    { id: 'J-06', title: 'BFS 迷宫最短路径' },
    { id: 'J-07', title: 'DFS 连通块与剪枝' },
    { id: 'J-08', title: '单调栈与队列模板' },
  ];

  const buildExamRec = (
    st: (typeof SAMPLE_STUDENTS)[number],
    probs: OjProblemDef[],
    diff: number[]
  ): OjRawAccountRecord => {
    const mult =
      st.profile === 'top'
        ? 1.22
        : st.profile === 'self_oj'
          ? 1.12
          : st.profile === 'good'
            ? 0.9
            : st.profile === 'slow_oj'
              ? 0.52
              : 0.34;
    const scores: (number | null)[] = probs.map((_, pi) => {
      const p = Math.min(0.97, diff[pi] * mult);
      const r = rand();
      if (r < p) return 100;
      if (r < p + 0.16) return [30, 50, 60, 80][Math.floor(rand() * 4)];
      if (r < p + 0.25) return 0;
      return null;
    });
    return {
      uid: st.id,
      username: `ht_${st.id.slice(-4)}`,
      nickname: st.name,
      name: st.name,
      rawTotal: scores.reduce<number>((a, v) => a + (v ?? 0), 0),
      scores,
      cheats: new Array(probs.length).fill(false),
    };
  };

  const gesp3Recs: OjRawAccountRecord[] = [];
  const gesp4Recs: OjRawAccountRecord[] = [];
  const cspjRecs: OjRawAccountRecord[] = [];
  const examProfiles: Record<string, StudentExamProfile> = {};

  const nowIso = new Date().toISOString();
  const offsetDate = (deltaDays: number) => {
    const d = new Date();
    d.setDate(d.getDate() + deltaDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  SAMPLE_STUDENTS.forEach((st, idx) => {
    // Distribute students across different exam levels; some top students participate in TWO levels (GESP 4级 + CSP-J)
    if (st.profile === 'top' || st.profile === 'self_oj') {
      cspjRecs.push(buildExamRec(st, cspjProblems, [0.95, 0.88, 0.58, 0.32, 0.82, 0.78, 0.65, 0.72]));
      if (idx % 2 === 0) {
        gesp4Recs.push(buildExamRec(st, gesp4Problems, [0.96, 0.94, 0.9, 0.85, 0.88, 0.82, 0.72, 0.75, 0.68, 0.62]));
      }
      examProfiles[st.id] = {
        primaryLevel: 'CSP-J',
        prepStatus: st.profile === 'top' ? '模拟达标' : '冲刺刷题中',
        targetExamDate: offsetDate(22),
        nextFollowUpDate: offsetDate(st.profile === 'self_oj' ? 0 : 4),
        sprintTasks: [
          { id: `t_${st.id}_1`, text: '复盘 CSP-J T3 小木棍构造思路并手写边界用例', done: st.profile === 'top', problemRef: 'J-03', levelRef: 'CSP-J', createdAt: nowIso },
          { id: `t_${st.id}_2`, text: '完成 1 套 CSP-J 限时 3.5 小时真题模拟', done: false, levelRef: 'CSP-J', createdAt: nowIso },
        ],
        followLogs: [
          {
            id: `l_${st.id}_1`,
            createdAt: nowIso,
            tag: '模拟复盘',
            content: st.profile === 'top' ? '最近一次模考稳居一等奖线，重点巩固 T4 动态规划状态压缩。' : '基础题速度很快，需提醒减少低级数组越界失误。',
          },
        ],
        updatedAt: nowIso,
      };
    } else if (st.cls === 'C++2501' || st.cls === 'C++2502') {
      if (st.profile !== 'no_oj') {
        gesp4Recs.push(buildExamRec(st, gesp4Problems, [0.88, 0.84, 0.76, 0.64, 0.72, 0.58, 0.42, 0.48, 0.38, 0.28]));
      }
      const isRisk = st.profile === 'risk' || st.profile === 'no_oj';
      examProfiles[st.id] = {
        primaryLevel: 'GESP 4级',
        prepStatus: isRisk ? '待重点干预' : st.profile === 'slow_oj' ? '冲刺刷题中' : '基础巩固中',
        targetExamDate: offsetDate(11),
        nextFollowUpDate: offsetDate(isRisk ? -2 : st.profile === 'slow_oj' ? 0 : 3),
        sprintTasks: [
          { id: `t_${st.id}_1`, text: '补刷 GESP 4级 G4-07 黑白方块计数（注意时间复杂度）', done: false, problemRef: 'G4-07', levelRef: 'GESP 4级', createdAt: nowIso },
          { id: `t_${st.id}_2`, text: '整理二维前缀和与结构体排序易错笔记', done: !isRisk, levelRef: 'GESP 4级', createdAt: nowIso },
        ],
        followLogs: isRisk
          ? [
              {
                id: `l_${st.id}_1`,
                createdAt: nowIso,
                tag: '家长沟通',
                content: '距离 GESP 4级 考试不足两周，已电话沟通家长每晚安排 30 分钟刷题并提交打卡。',
              },
            ]
          : [
              {
                id: `l_${st.id}_1`,
                createdAt: nowIso,
                tag: '卡点辅导',
                content: '递推与排序已掌握，重点攻克后两道真题压轴题。',
              },
            ],
        updatedAt: nowIso,
      };
    } else {
      if (st.profile !== 'no_oj') {
        gesp3Recs.push(buildExamRec(st, gesp3Problems, [0.9, 0.82, 0.84, 0.74, 0.66, 0.7, 0.52, 0.46]));
      }
      const isRisk = st.profile === 'risk' || st.profile === 'no_oj';
      examProfiles[st.id] = {
        primaryLevel: 'GESP 3级',
        prepStatus: isRisk ? '待重点干预' : st.profile === 'good' ? '模拟达标' : '基础巩固中',
        targetExamDate: offsetDate(15),
        nextFollowUpDate: offsetDate(isRisk ? -1 : 5),
        sprintTasks: [
          { id: `t_${st.id}_1`, text: '完成 GESP 3级 进制转换与位运算专项错题重做', done: st.profile === 'good', problemRef: 'G3-01', levelRef: 'GESP 3级', createdAt: nowIso },
          { id: `t_${st.id}_2`, text: '考前刷完 G3-07 与 G3-08 两道真题模拟', done: false, problemRef: 'G3-07', levelRef: 'GESP 3级', createdAt: nowIso },
        ],
        followLogs: [
          {
            id: `l_${st.id}_1`,
            createdAt: nowIso,
            tag: isRisk ? '考前提醒' : '学员面谈',
            content: isRisk ? '进制转换和字符串边界处理频繁失分，已约周六课前 20 分钟单独答疑。' : '整体节奏稳定，考前保持每日 2 题手感即可。',
          },
        ],
        updatedAt: nowIso,
      };
    }
  });

  // Add 1 out-of-roster exam account to verify strict completion-ID filtering
  gesp4Recs.push({
    uid: '20249977',
    username: 'external_exam_01',
    nickname: '外班借考-李测试',
    name: '李测试',
    rawTotal: 700,
    scores: gesp4Problems.map((_, i) => (i < 7 ? 100 : null)),
    cheats: new Array(gesp4Problems.length).fill(false),
  });

  const examSheets: ExamSheetSource[] = [
    {
      id: 'sample_exam_gesp3',
      levelName: 'GESP 3级',
      name: 'GESP 3级考前真题冲刺题单（示例）',
      mode: 'detailed',
      origin: 'sample',
      targetRate: 0.8,
      updatedAt: nowIso,
      problems: gesp3Problems,
      detailedRecords: gesp3Recs,
      summaryRecords: [],
    },
    {
      id: 'sample_exam_gesp4',
      levelName: 'GESP 4级',
      name: 'GESP 4级核心算法强化题单（示例）',
      mode: 'detailed',
      origin: 'sample',
      targetRate: 0.8,
      updatedAt: nowIso,
      problems: gesp4Problems,
      detailedRecords: gesp4Recs,
      summaryRecords: [],
    },
    {
      id: 'sample_exam_cspj',
      levelName: 'CSP-J',
      name: 'CSP-J 复赛真题与专题集训（示例）',
      mode: 'detailed',
      origin: 'sample',
      targetRate: 0.75,
      updatedAt: nowIso,
      problems: cspjProblems,
      detailedRecords: cspjRecs,
      summaryRecords: [],
    },
  ];

  return {
    completionSources: [
      {
        id: 'sample_comp_1',
        name: '信奥C++提高班_秋季完课数据（示例）',
        fileName: '信奥C++提高班_秋季完课数据.xlsx',
        importedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
        records: completionRecords,
      },
    ],
    ojSources: [
      {
        id: `htoj_${DEFAULT_HTOJ_TID}`,
        name: `核桃OJ 集训题单 #${DEFAULT_HTOJ_TID}（示例）`,
        tid: DEFAULT_HTOJ_TID,
        sourceUrl: DEFAULT_HTOJ_URL,
        origin: 'sample',
        updatedAt: new Date().toISOString(),
        problems: PROBLEMS,
        records: ojRecords,
      },
    ],
    followUps,
    reasons,
    reasonTags,
    followMeta,
    ojNotes,
    examSheets,
    examProfiles,
  };
}
