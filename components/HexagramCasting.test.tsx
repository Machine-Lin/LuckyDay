// @vitest-environment jsdom
/**
 * 六次投币步骤引导组件单元测试（components/HexagramCasting，《需求规格说明书》§2.4.1 起卦页）
 * 覆盖：手动规则提示、六爻渲染、已投币爻展示与重投（FR-207）、未投币爻渲染投币按钮、禁用态。
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import HexagramCasting from "./HexagramCasting";
import type { CoinFlip } from "@/domain/liuyao";

afterEach(cleanup);

const flip: CoinFlip = {
  index: 1,
  side: "HEADS",
  yinYang: "YANG",
  moving: true,
  flipTime: "2026-12-17T08:00:00.000Z",
};

const emptyFlips: (CoinFlip | null)[] = [null, null, null, null, null, null];

describe("HexagramCasting（六次投币步骤引导）", () => {
  it("MANUAL 模式渲染手动投币规则提示", () => {
    render(
      <HexagramCasting flips={emptyFlips} mode="MANUAL" onFlip={vi.fn()} onRetry={vi.fn()} />,
    );
    expect(screen.getByText("手动投币规则")).toBeInTheDocument();
  });

  it("RANDOM 模式不渲染手动规则提示", () => {
    render(
      <HexagramCasting flips={emptyFlips} mode="RANDOM" onFlip={vi.fn()} onRetry={vi.fn()} />,
    );
    expect(screen.queryByText("手动投币规则")).not.toBeInTheDocument();
  });

  it("渲染第 1~6 爻（自下而上）", () => {
    render(
      <HexagramCasting flips={emptyFlips} mode="RANDOM" onFlip={vi.fn()} onRetry={vi.fn()} />,
    );
    for (let i = 1; i <= 6; i++) {
      expect(screen.getByText(`第 ${i} 爻`)).toBeInTheDocument();
    }
  });

  it("已投币的爻显示阴阳/动爻/多数面，点击重投回调（FR-207）", () => {
    const onRetry = vi.fn();
    const flips: (CoinFlip | null)[] = [flip, null, null, null, null, null];
    render(
      <HexagramCasting flips={flips} mode="RANDOM" onFlip={vi.fn()} onRetry={onRetry} />,
    );

    expect(screen.getByText(/阳爻（—）/)).toBeInTheDocument();
    expect(screen.getByText("动爻")).toBeInTheDocument();
    expect(screen.getByText("多数正")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "重投" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith(1);
  });

  it("未投币的爻渲染投币按钮", () => {
    render(
      <HexagramCasting flips={emptyFlips} mode="RANDOM" onFlip={vi.fn()} onRetry={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "投第 1 爻" })).toBeInTheDocument();
  });

  it("disabled 时隐藏重投按钮", () => {
    const flips: (CoinFlip | null)[] = [flip, null, null, null, null, null];
    render(
      <HexagramCasting flips={flips} mode="RANDOM" disabled onFlip={vi.fn()} onRetry={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "重投" })).not.toBeInTheDocument();
  });
});