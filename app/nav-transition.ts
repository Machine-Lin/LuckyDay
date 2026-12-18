/**
 * 导航滑动方向状态（纯客户端模块，仅被客户端组件引用）
 * 顶部导航点击时记录方向，页面模板挂载时读取并清除，
 * 用于在顶部导航切换时呈现左右滑动过渡。
 */
export type SlideDirection = "left" | "right" | null;

let pending: SlideDirection = null;

export function setSlideDirection(direction: Exclude<SlideDirection, null>) {
  pending = direction;
}

export function getSlideDirection(): SlideDirection {
  return pending;
}

export function clearSlideDirection() {
  pending = null;
}