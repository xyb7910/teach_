import {
  DEFAULT_FEEDBACK_DIMENSIONS,
  DEFAULT_PROVINCE_POLICIES,
  FEEDBACK_PERIODS,
  type AiFeedbackConfig,
  type AnchoredRosterStudent,
  type CustomAssessmentRecord,
  type FeedbackDimensionDef,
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
  assessments?: CustomAssessmentRecord[];
  dimensions?: FeedbackDimensionDef[];
  provincePolicies?: Record<string, string>;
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

export function resolveProvincePolicy(
  province: string | undefined,
  policies: Record<string, string> = DEFAULT_PROVINCE_POLICIES
): string {
  const p = (province || '').trim();
  if (!p) {
    return '暂未录入所在省份：全国范围内 GESP 考级（1-8级）与 CSP-J/S、蓝桥杯等白名单赛事为各地信息学能力认证与科技特长生升学的重要参考。';
  }
  for (const [key, text] of Object.entries(policies)) {
    if (p.includes(key) || key.includes(p)) {
      return `【${key}地区政策参考】${text}`;
    }
  }
  return `【${p}地区政策参考】建议关注当地教育部门及重点中学官网发布的科技特长生招生简章，优先准备 CCF CSP-J/S、GESP 等级认证及教育部白名单信息学赛事。`;
}

export function inferRecentDifficulty(ctx: {
  personalProfile?: StudentPersonalProfile | null;
  ojStudent?: OjMatchedStudent | null;
  assessments?: CustomAssessmentRecord[];
}): string {
  if (ctx.personalProfile?.recentDifficulty?.trim()) {
    return ctx.personalProfile.recentDifficulty.trim();
  }
  const latestAssessDiff = ctx.assessments?.[0]?.difficulty;
  if (latestAssessDiff) return latestAssessDiff;
  if (ctx.ojStudent) {
    if (ctx.ojStudent.ac_rate >= 0.8) return '当前难度偏轻松，可适当提升挑战度';
    if (ctx.ojStudent.ac_rate >= 0.5) return '难度适中，稳步吸收中';
    if (ctx.ojStudent.attempt > 0) return '当前题目有一定挑战，需放慢节奏夯实基础';
  }
  return '常规进阶难度';
}

export function buildStudentContextSummary(
  ctx: Omit<FeedbackContext, 'config' | 'existingContent' | 'refineInstruction'>
): string {
  const {
    student,
    ojStudent,
    examStudent,
    personalProfile,
    assessments = [],
    provincePolicies = DEFAULT_PROVINCE_POLICIES,
    courseRemark,
    reasonTags,
    period,
  } = ctx;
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
      personalProfile.recentDifficulty && `最近学习难度：${personalProfile.recentDifficulty}`,
      personalProfile.focusContent && `教师重点强调内容：${personalProfile.focusContent}`,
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

  if (assessments.length > 0) {
    const assessLines = assessments
      .slice(0, 4)
      .map(
        (a) =>
          `${a.assessmentName}${a.date ? `(${a.date})` : ''}：${a.score || '已参评'}${
            a.difficulty ? `，难度[${a.difficulty}]` : ''
          }${a.keyTopics ? `，重点[${a.keyTopics}]` : ''}${a.comment ? `，评语：${a.comment}` : ''}`
      );
    lines.push(`【自定义考核记录】${assessLines.join('；')}`);
  }

  if (examStudent && examStudent.allMatchedLevels.length > 0) {
    const levelSummary = examStudent.levelProgresses
      .map((lp) => `${lp.levelName}（AC率 ${(lp.acRate * 100).toFixed(0)}%，目标 ${(lp.targetRate * 100).toFixed(0)}%）`)
      .join('；');
    lines.push(`【比赛考级备考】备考状态：${examStudent.prepStatus}；关联等级进度：${levelSummary}`);
  }

  lines.push(`【当地政策背景】${resolveProvincePolicy(personalProfile?.province, provincePolicies)}`);
  return lines.join('\n');
}

export function generateLocalRuleFeedback(ctx: Omit<FeedbackContext, 'config'>): string {
  const {
    student,
    ojStudent,
    examStudent,
    personalProfile,
    assessments = [],
    dimensions = DEFAULT_FEEDBACK_DIMENSIONS,
    provincePolicies = DEFAULT_PROVINCE_POLICIES,
    reasonTags,
    period,
    existingContent,
    refineInstruction,
  } = ctx;

  if (existingContent && refineInstruction) {
    return `${existingContent.trim()}\n\n[按「${refineInstruction}」补充建议]：建议结合 ${student.student_name} 当前 ${(student.completion_rate * 100).toFixed(0)}% 的完课率与近期练习节奏，本周重点落实 1~2 道典型错题复盘，并与家长保持每周一次进度同步。`;
  }

  const name = student.student_name;
  const periodDef = FEEDBACK_PERIODS.find((p) => p.id === period) || FEEDBACK_PERIODS[0];
  const compPct = (student.completion_rate * 100).toFixed(0);
  const activeDims = dimensions.filter((d) => d.enabled);
  const difficultyText = inferRecentDifficulty({ personalProfile, ojStudent, assessments });
  const latestAssess = assessments[0];

  const blocks: string[] = [`【${name} · ${periodDef.label}学习反馈】`];

  activeDims.forEach((dim, idx) => {
    const num = idx + 1;
    if (dim.id === 'dim_status') {
      const assessNote = latestAssess
        ? ` 最近一次考核「${latestAssess.assessmentName}」表现：${latestAssess.score || '已完成'}${
            latestAssess.comment ? `（${latestAssess.comment}）` : ''
          }。`
        : '';
      const ojNote = ojStudent
        ? `OJ 刷题完成 ${ojStudent.solved} 题（AC 率 ${(ojStudent.ac_rate * 100).toFixed(0)}%，部分分 ${ojStudent.partial} 题）。`
        : '暂未同步近期 OJ 刷题记录。';
      blocks.push(
        `${num}. 【${dim.name}】${name}近期总体完课率 ${compPct}%（最近：${student.latest_status}）${
          reasonTags?.length ? `，需关注原因：${reasonTags.join('、')}` : ''
        }。${ojNote}${assessNote}`
      );
      return;
    }

    if (dim.id === 'dim_difficulty') {
      const advice =
        ojStudent && ojStudent.ac_rate < 0.5
          ? '当前综合题难度对学生有一定门槛，建议先巩固课堂例题与基础模板题，避免盲目刷难题挫伤信心。'
          : ojStudent && ojStudent.ac_rate >= 0.8
            ? '学生对当前课程难度适应良好，可逐步增加省赛真题或提高组专题训练以保持思维张力。'
            : '当前学习难度与学生能力基本匹配，保持稳步推进即可。';
      blocks.push(`${num}. 【${dim.name}】当前评估难度为「${difficultyText}」。${advice}`);
      return;
    }

    if (dim.id === 'dim_focus') {
      const manualFocus = personalProfile?.focusContent?.trim();
      const assessTopics = assessments.map((a) => a.keyTopics).filter(Boolean).join('、');
      const parts = [
        manualFocus && `教师重点强调：${manualFocus}`,
        assessTopics && `考核涉及核心模块：${assessTopics}`,
        ojStudent && ojStudent.partial > 0 && `存在 ${ojStudent.partial} 道部分分卡点题，需重点复盘边界条件与时间复杂度`,
        student.latest_status !== '已完课' && '优先补齐缺失课程录像及随堂代码提交',
      ].filter(Boolean);
      blocks.push(
        `${num}. 【${dim.name}】${
          parts.length
            ? parts.join('；') + '。'
            : '重点夯实核心语法、模拟枚举、基本数据结构与独立 debug 能力，做到“每题必过样例再提交”。'
        }`
      );
      return;
    }

    if (dim.id === 'dim_exam_next') {
      const nextStep =
        examStudent && examStudent.allMatchedLevels.length > 0
          ? `当前主备考「${examStudent.primaryLevel || examStudent.allMatchedLevels[0]}」达标率 ${(examStudent.acRate * 100).toFixed(0)}%（状态：${examStudent.prepStatus}）。${
              examStudent.isAttained
                ? '已达到目标刷题标准，建议转入限时真题模拟并规划下一更高组别/等级！'
                : '建议先集中突破未 AC 卡点题至 80% 以上，再参加下一场正式考级/比赛。'
            }`
          : personalProfile?.pastExamHistory || personalProfile?.noiAwards
            ? `结合已有成绩（${[personalProfile.pastExamHistory, personalProfile.noiAwards].filter(Boolean).join('；')}），建议循序冲击下一级 GESP 认证或 CCF CSP-J/S 复赛奖项。`
            : '建议先完成 GESP 1-4 级阶段性检验以赛促学，逐步衔接 CSP-J 普及组竞赛路径。';
      blocks.push(`${num}. 【${dim.name}】${nextStep}`);
      return;
    }

    if (dim.id === 'dim_local_policy') {
      blocks.push(`${num}. 【${dim.name}】${resolveProvincePolicy(personalProfile?.province, provincePolicies)}`);
      return;
    }

    // 教师自定义的新维度
    blocks.push(
      `${num}. 【${dim.name}】${dim.guide}（${name}当前完课率 ${compPct}%${
        latestAssess ? `，近期考核 ${latestAssess.assessmentName}：${latestAssess.score || '已参评'}` : ''
      }）。`
    );
  });

  return blocks.join('\n');
}

export async function generateStudentFeedback(ctx: FeedbackContext): Promise<{
  content: string;
  generatedBy: 'ai' | 'local';
}> {
  const { config, existingContent, refineInstruction, dimensions = DEFAULT_FEEDBACK_DIMENSIONS } = ctx;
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
  const enabledDims = dimensions.filter((d) => d.enabled);

  const dimSpec = enabledDims
    .map((d, i) => `${i + 1}. 【${d.name}】：${d.guide}`)
    .join('\n');

  const systemPrompt = [
    '你是一位经验丰富的青少年编程（C++/信奥赛/GESP考级）教研老师，擅长结合学生画像给出专业、具体、有温度、可落地的学习反馈建议。',
    '请严格按以下启用的反馈维度逐条结构化输出（不要遗漏任何启用维度，也不要空话套话）：',
    dimSpec,
    '字数控制在 300~550 字之间。',
    config.customPrompt ? `老师额外要求：${config.customPrompt}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt =
    existingContent && refineInstruction
      ? `以下是学员的客观数据背景：\n${contextSummary}\n\n以下是目前的反馈建议草稿：\n${existingContent}\n\n请按以下要求对草稿进行编辑优化：${refineInstruction}\n直接输出优化后的最终反馈正文。`
      : `请根据以下学员档案、考核记录与学习数据，按启用维度生成该时期的个性化学习反馈建议：\n\n${contextSummary}`;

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
