"use client";

/** 八卦环绕顺序（先天八卦：乾上、坤下、离东、坎西，其余按顺时针排布） */
const TRIGRAMS = [
  { glyph: "☰", name: "乾" },
  { glyph: "☱", name: "兑" },
  { glyph: "☲", name: "离" },
  { glyph: "☳", name: "震" },
  { glyph: "☷", name: "坤" },
  { glyph: "☶", name: "艮" },
  { glyph: "☵", name: "坎" },
  { glyph: "☴", name: "巽" },
];

/** 八卦环绕半径（px），配合 128px 容器居中排布 */
const RING_RADIUS = 48;

/**
 * 太极八卦加载动画（《需求规格说明书》§2.4.3「生成中」加载态）
 * 中央太极持续旋转，周边八卦环绕，用于「确认并生成报告」的生成中状态。
 */
export default function TaijiLoader({
  label = "生成报告中…",
}: {
  label?: string;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-4 py-2"
      role="status"
      aria-label={label}
    >
      <div className="taiji-loader">
        {TRIGRAMS.map((t, i) => {
          const angle = (i * 360) / TRIGRAMS.length;
          return (
            <span
              key={t.name}
              className="taiji-trigram"
              style={{
                transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-${RING_RADIUS}px) rotate(${-angle}deg)`,
              }}
              aria-hidden="true"
            >
              {t.glyph}
            </span>
          );
        })}
        <svg className="taiji-symbol" viewBox="0 0 100 100" aria-hidden="true">
          <circle className="taiji-base" cx="50" cy="50" r="50" />
          <path
            className="taiji-dark"
            d="M50,0 A50,50 0 0,0 50,100 A25,25 0 0,0 50,50 A25,25 0 0,1 50,0 Z"
          />
          <circle className="taiji-dark-dot" cx="50" cy="25" r="6.5" />
          <circle className="taiji-light-dot" cx="50" cy="75" r="6.5" />
        </svg>
      </div>
      <p className="text-sm text-ink">{label}</p>
    </div>
  );
}