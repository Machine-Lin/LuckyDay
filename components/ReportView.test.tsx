// @vitest-environment jsdom
/**
 * 报告渲染视图组件单元测试（components/ReportView，《需求规格说明书》§2.4.4 报告页）
 * 覆盖：每日运势报告头/总体/分维度/卦象/黄历/依据、AI 降级提示、专项占卜主题与四维度、空依据占位。
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import ReportView from "./ReportView";
import type { DailyFortune, DivinationReport, AiExplanation } from "@/services/types";
import type { CoinFlip } from "@/domain/liuyao";

afterEach(cleanup);

const flips: CoinFlip[] = [
  { index: 1, side: "HEADS", yinYang: "YANG", moving: true, flipTime: "2026-12-17T08:00:00.000Z" },
  { index: 2, side: "HEADS", yinYang: "YANG", moving: false, flipTime: "2026-12-17T08:00:01.000Z" },
  { index: 3, side: "HEADS", yinYang: "YANG", moving: false, flipTime: "2026-12-17T08:00:02.000Z" },
  { index: 4, side: "TAILS", yinYang: "YIN", moving: false, flipTime: "2026-12-17T08:00:03.000Z" },
  { index: 5, side: "TAILS", yinYang: "YIN", moving: false, flipTime: "2026-12-17T08:00:04.000Z" },
  { index: 6, side: "TAILS", yinYang: "YIN", moving: false, flipTime: "2026-12-17T08:00:05.000Z" },
];

const aiExplanation: AiExplanation = {
  requestId: "req-1",
  inputFingerprint: "fp-1",
  status: "SUCCESS",
  degraded: false,
  overall: {
    state: "吉",
    conclusion: "今日大吉",
    caution: "注意休息",
    action_suggestion: "宜出行",
  },
  dimensions: {
    career: { conclusion: "顺", explanation: "事业顺利", action_suggestion: "专注工作" },
    study: { conclusion: "进", explanation: "学业进步", action_suggestion: "坚持学习" },
    finance: { conclusion: "稳", explanation: "财务稳健", action_suggestion: "稳健理财" },
    relationships: { conclusion: "和", explanation: "人际和谐", action_suggestion: "多沟通" },
    travel: { conclusion: "宜", explanation: "出行顺利", action_suggestion: "注意安全" },
  },
  promptVersion: "v1",
};

const daily: DailyFortune = {
  id: 1,
  userId: 1,
  fortuneDate: "2026-12-17",
  sessionId: 1,
  profileVersion: 1,
  calculationSnapshot: {
    huangli: {
      solarDate: "2026-12-17",
      lunarDate: "冬月初九",
      ganzhi: { year: "丙午", month: "庚子", day: "辛卯" },
      solarTerms: "大雪",
      zhiShen: "天德",
      jianChu: "建",
      yi: ["祭祀", "祈福"],
      ji: ["动土", "出行"],
      chongSha: "冲鸡(酉)",
    },
    liuyao: {
      original: "乾为天",
      changing: "天风姤",
      movingLines: [1],
      flips,
    },
  },
  ruleResult: {
    fortune: {
      overall: "吉",
      career: "顺",
      study: "进",
      finance: "稳",
      relationships: "和",
      travel: "宜",
    },
    hitRules: [{ ruleId: "HEX_001", ruleName: "乾卦", domain: "LIUYAO", conclusion: "大吉" }],
    caliberNotes: ["以本卦为主（FR-408）"],
  },
  evidence: [
    {
      source: "周易",
      passageId: "K1",
      text: "元亨利贞",
      ruleId: "R1",
      plainExplanation: "大吉之象",
    },
  ],
  aiExplanation,
  aiModel: "deepseek-chat",
  promptVersion: "v1",
  inputFingerprint: "fp-1",
  reportStatus: "SUCCESS",
  isDegraded: false,
  createdAt: "2026-12-17T08:00:00.000Z",
};

const divination: DivinationReport = {
  id: 2,
  userId: 1,
  sessionId: 2,
  divinationTopic: "我该不该换工作",
  fortuneDate: "2026-12-17",
  profileVersion: 1,
  calculationSnapshot: {
    huangli: {
      solarDate: "2026-12-17",
      lunarDate: "冬月初九",
      ganzhi: { year: "丙午", month: "庚子", day: "辛卯" },
      yi: ["祭祀"],
      ji: ["动土"],
    },
    liuyao: {
      original: "乾为天",
      changing: "天风姤",
      movingLines: [1],
      flips,
    },
  },
  ruleResult: {
    fortune: {
      overall: "吉",
      career: "顺",
      study: "进",
      finance: "稳",
      relationships: "和",
      travel: "宜",
    },
    hitRules: [],
    caliberNotes: [],
  },
  evidence: [],
  aiExplanation: null,
  aiModel: null,
  promptVersion: null,
  inputFingerprint: "fp-2",
  reportStatus: "DEGRADED",
  isDegraded: true,
  createdAt: "2026-12-17T08:00:00.000Z",
};

describe("ReportView（报告渲染视图）", () => {
  it("每日运势：渲染报告头、总体、五维度、卦象与黄历", () => {
    render(<ReportView kind="daily" data={daily} />);

    expect(screen.getByText("今日运势")).toBeInTheDocument();
    expect(screen.getByText(/Daily Report/)).toBeInTheDocument();
    expect(screen.getByText("吉")).toBeInTheDocument();

    for (const label of ["事业", "学习", "财务", "人际", "出行"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    expect(screen.getByText("乾为天")).toBeInTheDocument();
    expect(screen.getByText("天风姤")).toBeInTheDocument();
    expect(screen.getByText("本卦")).toBeInTheDocument();
    expect(screen.getByText("变卦")).toBeInTheDocument();
    expect(screen.getByText("第1爻")).toBeInTheDocument();

    expect(screen.getByText("农历 冬月初九")).toBeInTheDocument();
    expect(screen.getByText("祭祀、祈福")).toBeInTheDocument();
    expect(screen.getByText("动土、出行")).toBeInTheDocument();
  });

  it("每日运势：渲染 AI 解读的总体建议/注意与分维度解释", () => {
    render(<ReportView kind="daily" data={daily} />);

    expect(screen.getByText("宜出行")).toBeInTheDocument();
    expect(screen.getByText("注意休息")).toBeInTheDocument();
    expect(screen.getByText("事业顺利")).toBeInTheDocument();
  });

  it("每日运势：渲染依据条目、命中规则与口径说明", () => {
    render(<ReportView kind="daily" data={daily} />);

    expect(screen.getByText("周易")).toBeInTheDocument();
    expect(screen.getByText("元亨利贞")).toBeInTheDocument();
    expect(screen.getByText("命中规则")).toBeInTheDocument();
    expect(screen.getByText("乾卦：大吉")).toBeInTheDocument();
    expect(screen.getByText("口径说明")).toBeInTheDocument();
    expect(screen.getByText("以本卦为主")).toBeInTheDocument();
  });

  it("AI 降级：isDegraded 时显示降级提示", () => {
    render(<ReportView kind="daily" data={{ ...daily, isDegraded: true }} />);
    expect(screen.getByText("本地解读（AI 降级）")).toBeInTheDocument();
  });

  it("专项占卜：主题作为标题，渲染四维度与围绕事项说明", () => {
    render(<ReportView kind="divination" data={divination} />);

    expect(screen.getByText("我该不该换工作")).toBeInTheDocument();
    expect(screen.getByText(/Divination Report/)).toBeInTheDocument();
    expect(screen.getByText(/围绕所问事项/)).toBeInTheDocument();

    for (const label of ["现状", "趋势", "风险", "结果"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("空依据时显示占位提示", () => {
    render(<ReportView kind="divination" data={divination} />);
    expect(screen.getByText("暂无足够依据")).toBeInTheDocument();
  });
});