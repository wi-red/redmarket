import { formatPrice, type ProductDetail, shortDay } from "@/lib/catalog";

const STROKES = ["stroke-s1", "stroke-s2", "stroke-s3", "stroke-s4", "stroke-s5", "stroke-s6"];
const FILLS = ["fill-s1", "fill-s2", "fill-s3", "fill-s4", "fill-s5", "fill-s6"];
const DASHES = ["", "6 3", "2 3", "8 3 2 3", "", "6 3"];
const WIDTH = 640;
const HEIGHT = 260;
const PAD = { left: 84, right: 16, top: 12, bottom: 32 };
const DAY = 86_400_000;

type History = ProductDetail["history"];

export function PriceChart({
  history,
  merchants,
  currency,
}: {
  history: History;
  merchants: Record<string, string>;
  currency: string;
}) {
  const points = history
    .map((point) => ({ ...point, time: Date.parse(`${point.day}T00:00:00Z`) }))
    .filter((point) => Number.isFinite(point.time));
  if (points.length === 0) {
    return <p className="text-sm text-muted">Historique en cours de constitution.</p>;
  }

  const slugs = [...new Set(points.map((point) => point.merchant))];
  const minTime = Math.min(...points.map((p) => p.time));
  const maxTime = Math.max(...points.map((p) => p.time));
  const minPrice = Math.min(...points.map((p) => p.priceCents));
  const maxPrice = Math.max(...points.map((p) => p.priceCents));
  const spread = Math.max(maxPrice - minPrice, 1);
  const lowY = minPrice - spread * 0.1;
  const highY = maxPrice + spread * 0.1;
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (time: number) =>
    PAD.left + (maxTime === minTime ? plotW / 2 : ((time - minTime) / (maxTime - minTime)) * plotW);
  const y = (cents: number) => PAD.top + (1 - (cents - lowY) / (highY - lowY)) * plotH;
  const nameOf = (slug: string) => merchants[slug] ?? slug;
  const ticks = [minPrice, Math.round((minPrice + maxPrice) / 2), maxPrice];
  const days = [...new Set(points.map((p) => p.day))].sort();
  const spanDays = Math.round((maxTime - minTime) / DAY) + 1;

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto border border-line bg-paper">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Historique des prix sur ${spanDays} jour${spanDays > 1 ? "s" : ""}, ${slugs.length} marchand${slugs.length > 1 ? "s" : ""}`}
          className="h-auto w-full min-w-[540px] bg-paper"
          data-testid="price-chart"
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={WIDTH - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
                className="stroke-line"
                strokeWidth="1"
              />
              <text
                x={PAD.left - 8}
                y={y(tick) + 4}
                textAnchor="end"
                fontSize="14"
                className="fill-muted"
              >
                {formatPrice(tick, currency)}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={HEIGHT - 10} fontSize="14" className="fill-muted">
            {shortDay(days[0] ?? "")}
          </text>
          <text
            x={WIDTH - PAD.right}
            y={HEIGHT - 10}
            textAnchor="end"
            fontSize="14"
            className="fill-muted"
          >
            {shortDay(days[days.length - 1] ?? "")}
          </text>
          {slugs.map((slug, index) => {
            const own = points.filter((p) => p.merchant === slug).sort((a, b) => a.time - b.time);
            const path = own.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.time)} ${y(p.priceCents)}`);
            return (
              <g key={slug}>
                {own.length > 1 ? (
                  <path
                    d={path.join(" ")}
                    fill="none"
                    className={STROKES[index % STROKES.length]}
                    strokeWidth="2.5"
                    strokeDasharray={DASHES[index % DASHES.length]}
                  />
                ) : null}
                {own.map((p) => (
                  <circle
                    key={p.day}
                    cx={x(p.time)}
                    cy={y(p.priceCents)}
                    r="4"
                    className={FILLS[index % FILLS.length]}
                  >
                    <title>{`${nameOf(slug)} · ${shortDay(p.day)} · ${formatPrice(p.priceCents, currency)}`}</title>
                  </circle>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="flex flex-wrap gap-x-6 gap-y-2 text-ink" aria-label="Légende">
        {slugs.map((slug, index) => (
          <li key={slug} className="flex items-center gap-2">
            <svg width="28" height="10" aria-hidden="true">
              <line
                x1="0"
                x2="28"
                y1="5"
                y2="5"
                className={STROKES[index % STROKES.length]}
                strokeWidth="2.5"
                strokeDasharray={DASHES[index % DASHES.length]}
              />
            </svg>
            {nameOf(slug)}
            <span className="font-semibold tnum">
              {formatPrice(
                points.filter((p) => p.merchant === slug).sort((a, b) => b.time - a.time)[0]
                  ?.priceCents ?? 0,
                currency,
              )}
            </span>
          </li>
        ))}
      </ul>
      <details className="text-ink">
        <summary className="min-h-9 cursor-pointer py-1.5 font-semibold">Voir les valeurs</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-muted">
                <th className="py-1 pr-4 font-medium">Jour</th>
                <th className="py-1 pr-4 font-medium">Marchand</th>
                <th className="py-1 font-medium">Prix</th>
              </tr>
            </thead>
            <tbody>
              {[...points]
                .sort((a, b) => b.time - a.time || a.merchant.localeCompare(b.merchant))
                .map((p) => (
                  <tr key={`${p.day}-${p.merchant}`}>
                    <td className="py-0.5 pr-4">{shortDay(p.day)}</td>
                    <td className="py-0.5 pr-4">{nameOf(p.merchant)}</td>
                    <td className="py-0.5">{formatPrice(p.priceCents, currency)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
