import {
  FEEDBACK_PERIODS,
  type AiFeedbackConfig,
  type AnchoredRosterStudent,
  type FeedbackPeriodId,
  type OjMatchedStudent,
  type StudentExamSummary,
  type StudentPersonalProfile,
} from '../types/dashboard';

export interface FeedbackContext {
  student: AnchoredRosterStudent;
  ojStudent?: OjMatchedStudent | null;
  examStudent?: StudentExamSummary | null;
  personalProfile?: StudentPersonalProfile | null;
  courseRemark?: string;
  reasonTags?: string[];
  period: FeedbackPeriodId;
  config: AiFeedbackConfig;
  existingContent?: string;
  refineInstruction?: string;
}

export const AI_PROVIDER_PRESETS = [
  { label: 'OpenAI 官方', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: '阿里云百炼（通义千问）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
];

export function feedbackKey(studentId: string, period: FeedbackPeriodId): string {
  return `${studentId}::${period}`;
}

export function buildStudentContextSummary(ctx: Omit<FeedbackContext, 'config' | 'existingContent' | 'refineInstruction'>): string {
  const { student, ojStudent, examStudent, personalProfile, courseRemark, reasonTags, period } = ctx;
  const periodDef = FEEDBACK_PERIODS.find((p) => p.id === period) || FEEDBACK_PERIODS[0];

  const lines: string[] = [
    `【当前反馈时期】${periodDef.label}（${periodDef.desc}）`,
    `【基础信息】姓名：${student.student_name}｜学号：${student.student_id}｜班级：${student.class_id}`,
  ];

  if (personalProfile) {
    const pParts = [
      personalProfile.schoolGrade && `学校年级：${personalProfile.schoolGrade}`,
      personalProfile.province && `省份：${personalProfile.province}`,
      personalProfile.academicScore && `在校成绩：${personalProfile.academicScore}`,
      personalProfile.pastExamHistory && `之前考级：${personalProfile.pastExamHistory}`,
      personalProfile.noiAwards && `信奥赛获奖：${personalProfile.noiAwards}`,
    ].filter(Boolean);
    if (pParts.length) lines.push(`【个人背景档案】${pParts.join('｜')}`);
  }

  lines.push(
    `【课程完课表现】累计 ${student.total_courses} 节，已完课 ${student.completed_courses} 节（总体完课率 ${(student.completion_rate * 100).toFixed(1)}%），最近状态：${student.latest_status}`
  );
  if (reasonTags?.length) lines.push(`【近期未完课原因标签】${reasonTags.join('、')}`);
  if (courseRemark) lines.push(`【班主任/教师备注】${courseRemark}`);

  if (ojStudent) {
    lines.push(
      `【OJ 刷题表现】已 AC ${ojStudent.solved} 题（AC 率 ${(ojStudent.ac_rate * 100).toFixed(1)}%），总尝试 ${ojStudent.attempt} 题，部分分 ${ojStudent.partial} 题，0 分 ${ojStudent.zero} 题，综合风险分 ${ojStudent.risk_score}（${ojStudent.risk_level}）`
    );
    if (ojStudent.cheat_count > 0) lines.push(`【OJ 异常提醒】存在 ${ojStudent.cheat_count} 处疑似代码雷同/AI作弊标记`);
  }

  if (examStudent && examStudent.allMatchedLevels.length > 0) {
    const levelSummary = examStudent.levelProgresses
      .map((lp) => `${lp.levelName}（AC率 ${(lp.acRate * 100).toFixed(0)}%，目标 ${(lp.targetRate * 100).toFixed(0)}%）`)
      .join('；');
    lines.push(`【比赛考级备考】备考状态：${examStudent.prepStatus}；关联等级进度：${levelSummary}`);
  }

  return lines.join('\n');
}

export function generateLocalRuleFeedback(ctx: Omit<FeedbackContext, 'config'>): string {
  const { student, ojStudent, examStudent, personalProfile, reasonTags, period, existingContent, refineInstruction } = ctx;

  if (existingContent && refineInstruction) {
    return `${existingContent.trim()}\n\n[按「${refineInstruction}」补充建议]：建议结合 ${student.student_name} 当前 ${(student.completion_rate * 100).toFixed(0)}% 的完课率与近期练习节奏，本周重点落实 1~2 道典型错题复盘，并与家长保持每周一次进度同步。`;
  }

  const name = student.student_name;
  const compPct = (student.completion_rate * 100).toFixed(0);
  const bgNote = [
    personalProfile?.schoolGrade,
    personalProfile?.province ? `(${personalProfile.province})` : '',
    personalProfile?.noiAwards ? `曾获 ${personalProfile.noiAwards}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const ojPart = ojStudent
    ? `OJ 刷题方面已完成 ${ojStudent.solved} 题（AC 率 ${(ojStudent.ac_rate * 100).toFixed(0)}%），${
        ojStudent.ac_rate >= 0.7
          ? '代码实现与通过率表现稳健'
          : ojStudent.partial > 0
            ? `有 ${ojStudent.partial} 题停留在部分分，需重点突破边界条件与复杂度优化`
            : '刷题投入度仍可进一步提升，建议每天保持 1~2 题的稳定手熟度'
      }。`
    : '当前暂未同步到近期 OJ 刷题记录，建议督促按时登录核桃OJ完成课后配套练习。';

  const examPart =
    examStudent && examStudent.allMatchedLevels.length > 0
      ? `比赛/考级目标（${examStudent.allMatchedLevels.join('、')}）当前处于「${examStudent.prepStatus}」，主目标达标率 ${(examStudent.acRate * 100).toFixed(0)}%。`
      : personalProfile?.pastExamHistory
        ? `结合此前考级经历（${personalProfile.pastExamHistory}），建议提前规划下一阶段的等级进阶目标。`
        : '';

  if (period === 'regular') {
    return [
      `【${name} · 平时课后学习反馈】`,
      `1. 课堂与完课表现：${name}${bgNote ? `（${bgNote}）` : ''}近期总体完课率为 ${compPct}%（最近状态：${student.latest_status}）。${
        reasonTags?.length ? `近期需关注原因：${reasonTags.join('、')}。` : '出勤与听课节奏整体平稳。'
      }`,
      `2. 练习与薄弱分析：${ojPart}`,
      `3. 下周行动建议：${
        student.latest_status !== '已完课'
          ? '优先安排补看缺失课程录像并完成随堂代码提交；'
          : '继续保持按时完课习惯；'
      }${ojStudent && ojStudent.partial > 0 ? '针对部分分题目逐一核对样例与边界数据，整理 1 份错题笔记。' : '每周保证 3 次以上独立上机调试，巩固核心语法与基础算法。'}`,
    ].join('\n');
  }

  if (period === 'pre_exam') {
    return [
      `【${name} · 赛前冲刺阶段反馈】`,
      `1. 备考定位：${examPart || `${name} 近期完课率 ${compPct}%，已进入考前关键巩固期。`}`,
      `2. 冲刺诊断：${ojPart}${
        personalProfile?.academicScore ? ` 兼顾校内成绩（${personalProfile.academicScore}），建议采用“周末整块模拟 + 平日碎片刷题”的节奏避免冲突。` : ''
      }`,
      `3. 赛前 7 天重点清单：`,
      `   - 限时完成 2 套对应等级真题/模拟卷，训练审题与时间分配；`,
      `   - 复盘高频失分点（输入输出格式、数组越界、初始化与数据类型溢出）；`,
      `   - 考前两天停止刷偏难新题，回归已 AC 模板题确保基础分稳拿。`,
    ].join('\n');
  }

  if (period === 'post_exam') {
    return [
      `【${name} · 考后复盘阶段反馈】`,
      `1. 阶段总结：${name} 在本轮学习与备考中完课率达 ${compPct}%，${examPart || ojPart}`,
      `2. 复盘重点：建议对照考场原题与近期 OJ 卡点，把失分归因拆分为「知识点未掌握」「思路正确但代码细节失误」「时间分配失衡」三类，逐一补齐。`,
      `3. 下一阶段规划：${
        personalProfile?.noiAwards
          ? `在现有获奖基础（${personalProfile.noiAwards}）上向更高组别或算法专题（DP/图论/数据结构）延伸。`
          : '完成本次错题重做后，可逐步开启下一级考级或 CSP-J/S 基础专题训练。'
      }`,
    ].join('\n');
  }

  return [
    `【${name} · 学期综合评估报告】`,
    `1. 综合画像：${name}${bgNote ? `（${bgNote}）` : ''}本学期累计完成 ${student.completed_courses}/${student.total_courses} 节课，总体完课率 ${compPct}%。${
      personalProfile?.academicScore ? `校内学业情况：${personalProfile.academicScore}。` : ''
    }`,
    `2. 编程能力评估：${ojPart} ${examPart}`,
    `3. 成长建议：孩子在逻辑理解与坚持度上具备良好潜力。下一阶段建议继续保持课堂高完课率，强化独立 debug 能力，结合目标省份（${
      personalProfile?.province || '所在省份'
    }）竞赛节奏制定清晰的年度考级与信奥赛里程碑。`,
  ].join('\n');
}

export async function generateStudentFeedback(ctx: FeedbackContext): Promise<{
  content: string;
  generatedBy: 'ai' | 'local';
}> {
  const { config, existingContent, refineInstruction } = ctx;
  const apiKey = config.apiKey.trim();

  if (!apiKey) {
    return {
      content: generateLocalRuleFeedback(ctx),
      generatedBy: 'local',
    };
  }

  const baseUrl = (config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = config.model.trim() || 'gpt-4o-mini';
  const contextSummary = buildStudentContextSummary(ctx);

  const systemPrompt = [
    '你是一位经验丰富的青少年编程（C++/信奥赛/GESP考级）教研老师，擅长结合学生画像给出专业、具体、有温度、可落地的学习反馈建议。',
    '要求：分条清晰、直击数据事实（不要空话套话），针对学生所属省份、年级、校内成绩、历史考级与获奖、完课率与OJ表现提出具体可执行的建议。字数控制在 250~450 字之间。',
    config.customPrompt ? `老师额外要求：${config.customPrompt}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt =
    existingContent && refineInstruction
      ? `以下是学员的客观数据背景：\n${contextSummary}\n\n以下是目前的反馈建议草稿：\n${existingContent}\n\n请按以下要求对草稿进行编辑优化：${refineInstruction}\n直接输出优化后的最终反馈正文。`
      : `请根据以下学员档案与学习数据，生成该时期的个性化学习反馈建议：\n\n${contextSummary}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 35000);

  try {
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.65,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`API 请求失败 (${resp.status})：${errText.slice(0, 160) || resp.statusText}`);
    }

    const data = (await resp.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('模型返回内容为空，请检查模型名称或接口格式');
    }
    return { content, generatedBy: 'ai' };
  } finally {
    window.clearTimeout(timer);
  }
}
