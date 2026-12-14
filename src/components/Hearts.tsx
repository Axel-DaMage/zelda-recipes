import { useTranslation } from "react-i18next";

const Heart = ({ fill, half }: { fill: string; half?: boolean }) => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
    <defs>
      <linearGradient id={`h-${fill.slice(1)}${half ? "-h" : ""}`}>
        {half ? (
          <>
            <stop offset="50%" stopColor={fill} />
            <stop offset="50%" stopColor="rgba(255,255,255,0.15)" />
          </>
        ) : (
          <stop offset="100%" stopColor={fill} />
        )}
      </linearGradient>
    </defs>
    <path
      d="M12 21s-7.5-4.7-9.7-9C.7 8.9 2.4 5 6 5c2.2 0 3.7 1.2 6 3.4C14.3 6.2 15.8 5 18 5c3.6 0 5.3 3.9 3.7 7-2.2 4.3-9.7 9-9.7 9z"
      fill={`url(#h-${fill.slice(1)}${half ? "-h" : ""})`}
      stroke={fill}
      strokeWidth="1.4"
    />
  </svg>
);

/** Renders hearts like the in-game recipe card: row of heart icons,
 *  yellow for hearty/extra hearts, "+n" suffix beyond 10 shown. */
export function Hearts({ value, hearty }: { value: number; hearty?: boolean }) {
  const { t } = useTranslation();
  const fill = hearty ? "#ffd94d" : "#ff5a5a";
  const shown = Math.min(value, 10);
  const full = Math.floor(shown);
  const half = shown % 1 >= 0.5;
  const extra = value - shown;
  return (
    <span
      className="hearts-row"
      role="img"
      title={`${value} ♥`}
      aria-label={t("a11y.hearts", { count: value })}
    >
      {Array.from({ length: full }, (_, i) => (
        <Heart key={i} fill={fill} />
      ))}
      {half && <Heart fill={fill} half />}
      {extra > 0 && <span className="hearts-more">+{extra}</span>}
    </span>
  );
}
