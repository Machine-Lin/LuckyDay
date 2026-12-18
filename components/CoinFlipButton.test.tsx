// @vitest-environment jsdom
/**
 * 单次投币组件单元测试（components/CoinFlipButton，《需求规格说明书》§2.4.2 投币按钮）
 * 覆盖：MANUAL 手动切换与落定、RANDOM 随机投掷延迟落定（FR-207）、禁用态防重复提交。
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import CoinFlipButton, {
  COIN_SHAKE_MS,
  COIN_STAGGER_MS,
  COIN_SETTLE_MS,
} from "./CoinFlipButton";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CoinFlipButton（投币按钮）", () => {
  it("MANUAL 模式：三枚硬币初始全为正，落定提交老阳（阳爻·动爻）", () => {
    const onFlip = vi.fn();
    render(<CoinFlipButton index={1} mode="MANUAL" onFlip={onFlip} />);

    fireEvent.click(screen.getByRole("button", { name: "落定" }));

    expect(onFlip).toHaveBeenCalledTimes(1);
    const flip = onFlip.mock.calls[0][0];
    expect(flip.index).toBe(1);
    expect(flip.side).toBe("HEADS");
    expect(flip.yinYang).toBe("YANG");
    expect(flip.moving).toBe(true);
    expect(flip.flipTime).toBeTruthy();
  });

  it("MANUAL 模式：点击硬币切换正反，落定按多数面记爻（2 正 1 反 = 少阳）", () => {
    const onFlip = vi.fn();
    render(<CoinFlipButton index={2} mode="MANUAL" onFlip={onFlip} />);

    // 初始三枚硬币均为「正面」，点击第一枚切换为「反面」
    const firstCoin = screen.getAllByRole("button", { name: "正面" })[0];
    fireEvent.click(firstCoin);
    expect(firstCoin).toHaveAttribute("aria-label", "反面");

    fireEvent.click(screen.getByRole("button", { name: "落定" }));

    const flip = onFlip.mock.calls[0][0];
    expect(flip.index).toBe(2);
    expect(flip.side).toBe("HEADS");
    expect(flip.yinYang).toBe("YANG");
    expect(flip.moving).toBe(false);
  });

  it("RANDOM 模式：点击「投第 N 爻」随机抛掷，三枚硬币依次摇动后落定（FR-207）", () => {
    vi.useFakeTimers();
    // 恒返回 0.9 → 三枚皆「反面」→ 老阴（阴爻·动爻）
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    const onFlip = vi.fn();
    render(<CoinFlipButton index={3} mode="RANDOM" onFlip={onFlip} />);

    fireEvent.click(screen.getByRole("button", { name: "投第 3 爻" }));
    expect(onFlip).not.toHaveBeenCalled(); // 摇动尚未结束

    const total = 2 * COIN_STAGGER_MS + COIN_SHAKE_MS + COIN_SETTLE_MS;
    vi.advanceTimersByTime(total);
    expect(onFlip).toHaveBeenCalledTimes(1);
    const flip = onFlip.mock.calls[0][0];
    expect(flip.index).toBe(3);
    expect(flip.side).toBe("TAILS");
    expect(flip.yinYang).toBe("YIN");
    expect(flip.moving).toBe(true);
  });

  it("RANDOM 模式：硬币切换按钮禁用，仅允许随机投掷", () => {
    render(<CoinFlipButton index={1} mode="RANDOM" onFlip={vi.fn()} />);

    expect(screen.getByRole("button", { name: "投第 1 爻" })).toBeEnabled();
    // 随机模式下三枚硬币不可手动切换
    const coins = screen.getAllByRole("button", { name: /^(正面|反面)$/ });
    for (const c of coins) {
      expect(c).toBeDisabled();
    }
  });

  it("disabled 时：落定/投币按钮均禁用，点击不提交", () => {
    const onFlip = vi.fn();
    render(<CoinFlipButton index={1} mode="MANUAL" disabled onFlip={onFlip} />);

    const commitBtn = screen.getByRole("button", { name: "落定" });
    expect(commitBtn).toBeDisabled();
    fireEvent.click(commitBtn);
    expect(onFlip).not.toHaveBeenCalled();
  });
});