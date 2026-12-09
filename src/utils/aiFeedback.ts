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
    return '咱们平时学的 GESP 考级和后面要打的 CSP-J/S、蓝桥杯这些白名单赛事，各地重点中学在科技特长生和综合评价里都很认，早点拿到高等级证书会非常有优势。';
  }
  for (const [key, text] of Object.entries(policies)) {
    if (p.includes(key) || key.includes(p)) {
      return text;
    }
  }
  return `结合咱们${p}这边重点中学科技特长生的选拔方向，像 CCF CSP-J/S、GESP 等级认证和白名单信息学赛事的成绩都是很有分量的敲门砖。`;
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
    if (ctx.ojStudent.ac_rate >= 0.8) return '偏轻松，消化得很快';
    if (ctx.ojStudent.ac_rate >= 0.5) return '适中，正处于稳步爬坡期';
    if (ctx.ojStudent.attempt > 0) return '有一定挑战，部分题目还需要再啃一啃';
  }
  return '常规进阶节奏';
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
    `【当前时期】${periodDef.label}（${periodDef.desc}）`,
    `【学员】${student.student_name}（${student.class_id}）`,
  ];

  if (personalProfile) {
    const pParts = [
      personalProfile.schoolGrade && `学校年级：${personalProfile.schoolGrade}`,
      personalProfile.province && `所在省份：${personalProfile.province}`,
      personalProfile.academicScore && `校内成绩：${personalProfile.academicScore}`,
      personalProfile.pastExamHistory && `过往考级：${personalProfile.pastExamHistory}`,
      personalProfile.noiAwards && `信奥赛获奖：${personalProfile.noiAwards}`,
      personalProfile.recentDifficulty && `最近学习难度：${personalProfile.recentDifficulty}`,
      personalProfile.focusContent && `老师重点强调：${personalProfile.focusContent}`,
    ].filter(Boolean);
    if (pParts.length) lines.push(`【个人背景】${pParts.join('；')}`);
  }

  lines.push(
    `【课程完课加工数据】已上 ${student.total_courses} 节、完课 ${student.completed_courses} 节（完课率 ${(student.completion_rate * 100).toFixed(0)}%），最近一次状态为「${student.latest_status}」`
  );
  if (reasonTags?.length) lines.push(`【未完课原因】${reasonTags.join('、')}`);
  if (courseRemark) lines.push(`【老师平时记录】${courseRemark}`);

  if (ojStudent) {
    lines.push(
      `【OJ 练习加工数据】累计尝试 ${ojStudent.attempt} 题，已完全通过 ${ojStudent.solved} 题（通过率 ${(ojStudent.ac_rate * 100).toFixed(0)}%），其中有 ${ojStudent.partial} 题拿到部分分、${ojStudent.zero} 题暂未得分`
    );
    if (ojStudent.cheat_count > 0) lines.push(`【需要私下提醒】有 ${ojStudent.cheat_count} 题提交与参考代码高度雷同，需强调独立思考`);
  }

  if (assessments.length > 0) {
    const assessLines = assessments
      .slice(0, 4)
      .map(
        (a) =>
          `${a.assessmentName}${a.date ? `(${a.date})` : ''}：${a.score || '已参加'}${
            a.difficulty ? `，难度${a.difficulty}` : ''
          }${a.keyTopics ? `，考察${a.keyTopics}` : ''}${a.comment ? `，当时评价：${a.comment}` : ''}`
      );
    lines.push(`【近期考核情况】${assessLines.join('；')}`);
  }

  if (examStudent && examStudent.allMatchedLevels.length > 0) {
    const levelSummary = examStudent.levelProgresses
      .map((lp) => `${lp.levelName}（已完成 ${(lp.acRate * 100).toFixed(0)}%，目标 ${(lp.targetRate * 100).toFixed(0)}%）`)
      .join('；');
    lines.push(`【备考赛级进度】当前处于${examStudent.prepStatus}，${levelSummary}`);
  }

  lines.push(`【当地升学政策素材】${resolveProvincePolicy(personalProfile?.province, provincePolicies)}`);
  return lines.join('\n');
}

export function generateLocalRuleFeedback(
  ctx: Omit<FeedbackContext, 'config'> & { config?: Partial<AiFeedbackConfig> }
): string {
  const {
    student,
    ojStudent,
    examStudent,
    personalProfile,
    assessments = [],
    dimensions = DEFAULT_FEEDBACK_DIMENSIONS,
    provincePolicies = DEFAULT_PROVINCE_POLICIES,
    reasonTags,
    courseRemark,
    period,
    existingContent,
    refineInstruction,
    config,
  } = ctx;

  const teacherName = config?.teacherName?.trim() || '授课老师';

  if (existingContent && refineInstruction) {
    return `${existingContent.trim()}\n\n另外再补充一点：${refineInstruction}。平时有任何问题随时在群里或私信跟我沟通。\n—— ${teacherName}`;
  }

  const name = student.student_name;
  const firstName = name.length >= 2 ? name : name;
  const activeDims = dimensions.filter((d) => d.enabled);
  const enabledIds = new Set(activeDims.map((d) => d.id));
  const latestAssess = assessments[0];
  const compRate = student.completion_rate;

  // 1. 开场白（按不同时期用真实老师口吻）
  const openerByPeriod: Record<FeedbackPeriodId, string> = {
    regular: `${firstName}家长您好，我是${teacherName}。把孩子这段时间的上课和练习情况跟您同步一下：`,
    pre_exam: `${firstName}家长您好，我是${teacherName}。临近比赛和考级了，我帮孩子把近期的备考状态梳理了一下，跟您沟通几个重点：`,
    post_exam: `${firstName}家长您好，我是${teacherName}。这轮测试刚告一段落，我结合孩子最近的课堂和做题情况做了个复盘，您参考一下：`,
    term_summary: `${firstName}家长您好，我是${teacherName}。这阶段课程学习接近尾声，我给孩子这段时间的成长做个整体回顾和后续规划：`,
  };

  const paragraphs: string[] = [openerByPeriod[period]];

  // 2. 课程完课与刷题表现（加工原始数据成老师口吻）
  if (enabledIds.has('dim_status')) {
    let courseText = '';
    if (compRate >= 0.9 && student.latest_status === '已完课') {
      courseText = `这段时间${firstName}听课非常省心，出勤和完课一直很稳，课堂内容几乎没有落下。`;
    } else if (compRate >= 0.7) {
      courseText = `最近${firstName}整体跟课还不错，大部分课程都能按时消化${
        student.latest_status !== '已完课'
          ? `，不过最新一节还有点尾巴没收住${reasonTags?.length ? `（主要是${reasonTags.join('、')}）` : ''}，记得抽空补一下`
          : ''
      }。`;
    } else {
      courseText = `近期${firstName}落下的课稍微有点多${
        reasonTags?.length ? `（我看记录主要是因为${reasonTags.join('、')}）` : ''
      }，后面新课知识点会越串越深，咱们这两天最好找个整块时间把缺的回放和练习先补上。`;
    }

    let practiceText = '';
    if (ojStudent) {
      if (ojStudent.attempt === 0) {
        practiceText = '课后在 OJ 平台上动手的题还偏少，编程最怕光听懂不动手，得督促孩子每天至少自己敲一两道题找找手感。';
      } else if (ojStudent.ac_rate >= 0.75) {
        practiceText = `课后练习做得很扎实，布置的题大多能靠自己一次写对，代码上手速度明显比前阵子快了。`;
      } else if (ojStudent.partial > 0) {
        practiceText = `课后练习都在认真写，而且有 ${ojStudent.partial} 道题其实核心思路已经摸到了，就是边界细节或者特殊情况没考虑全，差了临门一脚拿满分。`;
      } else {
        practiceText = `课后虽然有尝试提交，但真正完全写对的题还不多，主要卡在把思路翻译成代码这一步，课后需要放慢一点多调试。`;
      }
      if (ojStudent.cheat_count > 0) {
        practiceText += '另外我后台看到有极个别题目提交的代码痕迹不太像孩子自己从头写的，回头您也配合提醒一下他，宁可做慢点也要自己独立思考。';
      }
    }

    let assessText = '';
    if (latestAssess) {
      assessText = `像最近的「${latestAssess.assessmentName}」${
        latestAssess.score ? `孩子考了 ${latestAssess.score}` : '孩子也参加了'
      }${latestAssess.comment ? `，整体来看${latestAssess.comment}` : ''}。`;
    }
    const remarkText = courseRemark?.trim() ? `（之前也记录到：${courseRemark.trim()}）` : '';

    paragraphs.push([courseText, practiceText, assessText, remarkText].filter(Boolean).join(''));
  }

  // 3. 最近学习难度
  if (enabledIds.has('dim_difficulty')) {
    const diff = inferRecentDifficulty({ personalProfile, ojStudent, assessments });
    let diffAdvice = '';
    if (ojStudent && ojStudent.ac_rate < 0.5) {
      diffAdvice =
        '从做题反馈来看，最近这部分新内容对孩子来说稍微有点吃力，咱们先不急着去碰太偏太难的题，先把课堂例题和基础模板写熟，把自信心和熟练度提上来再说。';
    } else if (ojStudent && ojStudent.ac_rate >= 0.8) {
      diffAdvice =
        '孩子对目前的难度吸收得很快，常规题基本难不倒他，接下来我会适当给他加一点需要多拐一道弯的提高题，保持思维的敏锐度。';
    } else {
      diffAdvice = '整体难度和孩子目前的接受程度比较贴合，既有一定思考量又不会觉得太打击人，按现在的节奏稳着推进就行。';
    }
    paragraphs.push(`难度节奏上，最近这阶段属于「${diff}」。${diffAdvice}`);
  }

  // 4. 学习内容重点强调
  if (enabledIds.has('dim_focus')) {
    const manualFocus = personalProfile?.focusContent?.trim();
    const assessTopics = Array.from(new Set(assessments.map((a) => a.keyTopics).filter(Boolean))).join('、');
    const focusParts: string[] = [];
    if (manualFocus) focusParts.push(manualFocus);
    if (assessTopics) focusParts.push(`${assessTopics}这几个核心模块`);

    let focusLine = '';
    if (focusParts.length) {
      focusLine = `接下来学习内容上要重点抓一下${focusParts.join('，以及')}。`;
    } else {
      focusLine = '接下来学习上重点抓两点：一是审题时把数据范围看清再下笔，二是学会自己造几组边界数据测试代码，不要一报错就急着改。';
    }
    if (personalProfile?.academicScore) {
      focusLine += `孩子校内文化课基础不错（${personalProfile.academicScore}），只要周末留出固定一两小时专注刷题，效率会非常高。`;
    }
    paragraphs.push(focusLine);
  }

  // 5. 后续考级比赛建议
  if (enabledIds.has('dim_exam_next')) {
    let examLine = '';
    if (examStudent && examStudent.allMatchedLevels.length > 0) {
      const targetLv = examStudent.primaryLevel || examStudent.allMatchedLevels[0];
      if (examStudent.isAttained) {
        examLine = `考级比赛规划这边，${firstName}目前的「${targetLv}」专项练习已经达到预期标准了，接下来可以开始用整套真题卡时间做模拟，考完这一级就可以顺势往更高组别冲。`;
      } else {
        examLine = `考级比赛这边，目前重点是准备「${targetLv}」，现在专项题完成了 ${(examStudent.acRate * 100).toFixed(0)}%，考前这阵子咱们先把没通过的几道典型题啃下来，达标后再上考场会稳很多。`;
      }
    } else if (personalProfile?.pastExamHistory || personalProfile?.noiAwards) {
      const history = [personalProfile.pastExamHistory, personalProfile.noiAwards].filter(Boolean).join('、');
      examLine = `后续规划上，孩子之前已经有「${history}」的基础了，底子很好，后面可以瞄准更高一级的 GESP 认证或者今年下半年的 CSP-J/S 复赛奖项去准备。`;
    } else {
      examLine = '后续路径上，建议先让孩子从 GESP 等级考级起步，用考级来检验每一阶段的学习成果，同时为后面参加 CSP-J 普及组比赛打好底子。';
    }
    paragraphs.push(examLine);
  }

  // 6. 当地的政策与升学参考
  if (enabledIds.has('dim_local_policy')) {
    const policy = resolveProvincePolicy(personalProfile?.province, provincePolicies);
    const provLabel = personalProfile?.province ? `${personalProfile.province}` : '各地';
    const gradeLabel = personalProfile?.schoolGrade ? `（孩子现在${personalProfile.schoolGrade}，时间点刚好合适）` : '';
    paragraphs.push(`政策和升学方向也顺带跟您提一句，结合咱们${provLabel}这边的实际情况：${policy}${gradeLabel}`);
  }

  // 7. 教师新增的其他自定义维度
  const customDims = activeDims.filter((d) => !d.builtin);
  customDims.forEach((d) => {
    paragraphs.push(`另外在「${d.name}」方面，${d.guide}，这部分接下来我们课堂上也会同步盯紧。`);
  });

  // 8. 温暖自然的落款
  paragraphs.push(`有什么需要配合或者想了解孩子细节的，随时发微信给我。\n—— ${teacherName}`);

  return paragraphs.join('\n\n');
}

export async function generateStudentFeedback(ctx: FeedbackContext): Promise<{
  content: string;
  generatedBy: 'ai' | 'local';
}> {
  const { config, existingContent, refineInstruction, dimensions = DEFAULT_FEEDBACK_DIMENSIONS } = ctx;
  const apiKey = config.apiKey.trim();
  const teacherName = config.teacherName?.trim() || '授课老师';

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
    .map((d) => `- ${d.name}：${d.guide}`)
    .join('\n');

  const systemPrompt = [
    `你是青少年编程（C++/信奥赛/GESP考级）的授课老师「${teacherName}」，现在要以你自己的口吻在微信上给学生家长发一段真诚、接地气、专业且有温度的学习反馈。`,
    '【极其重要的写作要求（务必遵守，彻底去掉 AI 味）】：',
    `1. 开头用「${ctx.student.student_name}家长您好，我是${teacherName}……」自然切入，结尾自然落款「—— ${teacherName}」。`,
    '2. 绝对不要使用“1. 【xxx】”“首先/其次/最后”“综合来看”“在……方面具备良好潜力”“建议如下”等机械 AI 腔和清单编号！请写成 3~5 段自然流畅的真人沟通文字。',
    '3. 对后台原始数据进行消化加工后再表达：不要生硬报“完课率75%、AC率50%、部分分3题”，而是转化成老师的观察和人话（例如“有几道题其实核心思路已经想出来了，只是边界细节差了一点没拿满分”）。',
    '4. 请把以下启用的教研维度自然融入段落中，不要遗漏：',
    dimSpec,
    '5. 总字数控制在 280~480 字左右，像真人老师认真思考后发出的微信长消息。',
    config.customPrompt ? `6. 老师额外风格要求：${config.customPrompt}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt =
    existingContent && refineInstruction
      ? `以下是学员的客观情况素材：\n${contextSummary}\n\n以下是目前的反馈草稿：\n${existingContent}\n\n请以「${teacherName}」的口吻，按以下要求修改润色（保持真人老师口吻，去掉AI感）：${refineInstruction}\n直接输出修改后的反馈正文。`
      : `请以「${teacherName}」的口吻，根据以下学员素材写一段发给家长的学习反馈：\n\n${contextSummary}`;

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
        temperature: 0.72,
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
