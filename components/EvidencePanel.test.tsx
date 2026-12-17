// @vitest-environment jsdom
/**
 * 依据折叠面板组件单元测试（components/EvidencePanel，《需求规格说明书》§2.4.3「查看依据」）
 * 覆盖：默认折叠、defaultOpen 展开、点击标题展开/收起、自定义标题。
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import EvidencePanel from "./EvidencePanel";

afterEach(cleanup);

describe("EvidencePanel（依据折叠面板）", () => {
  it("默认折叠：仅显示标题，内容不展开", () => {
    render(
      <EvidencePanel title="查看依据">
        <p>古籍原文内容</p>
      </EvidencePanel>,
    );

    expect(screen.getByText("查看依据")).toBeInTheDocument();
    const details = document.querySelector("details");
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
  });

  it("defaultOpen 时默认展开并显示内容", () => {
    render(
      <EvidencePanel title="查看依据" defaultOpen>
        <p>古籍原文内容</p>
      </EvidencePanel>,
    );

    expect(document.querySelector("details")!.open).toBe(true);
    expect(screen.getByText("古籍原文内容")).toBeInTheDocument();
  });

  it("点击标题可展开/收起", () => {
    render(
      <EvidencePanel title="查看依据">
        <p>古籍原文内容</p>
      </EvidencePanel>,
    );

    const summary = screen.getByText("查看依据");
    fireEvent.click(summary);
    expect(document.querySelector("details")!.open).toBe(true);

    fireEvent.click(summary);
    expect(document.querySelector("details")!.open).toBe(false);
  });

  it("渲染自定义标题", () => {
    render(
      <EvidencePanel title="引用古籍">
        <p>内容</p>
      </EvidencePanel>,
    );

    expect(screen.getByText("引用古籍")).toBeInTheDocument();
  });
});