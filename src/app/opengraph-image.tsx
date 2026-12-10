import { ImageResponse } from "next/og";

export const alt = "Velpo: San Francisco startups hiring now";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Static social card: the brand over an abstract SF street grid with pins. */
export default function OgImage() {
  const pins = [
    [690, 250, 34], [760, 320, 22], [640, 360, 18], [820, 230, 26], [880, 400, 16], [720, 430, 28], [600, 280, 14],
  ] as const;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#e7ecee", position: "relative" }}>
        {Array.from({ length: 14 }, (_, i) => (
          <div key={`v${i}`} style={{ position: "absolute", left: 520 + i * 52, top: 0, width: 3, height: 630, background: "#f7f9fa", transform: "rotate(-8deg)" }} />
        ))}
        {Array.from({ length: 10 }, (_, i) => (
          <div key={`h${i}`} style={{ position: "absolute", left: 480, top: 40 + i * 62, width: 760, height: 3, background: "#f7f9fa", transform: "rotate(-8deg)" }} />
        ))}
        {pins.map(([x, y, r], i) => (
          <div key={i} style={{ position: "absolute", left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r, background: "#e5481f", border: "4px solid #ffffff" }} />
        ))}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 72px", width: 560, height: "100%", background: "#f7f9fa" }}>
          <div style={{ fontSize: 96, fontWeight: 800, color: "#14233a", letterSpacing: -3 }}>Velpo</div>
          <div style={{ fontSize: 38, color: "#14233a", marginTop: 12, lineHeight: 1.2 }}>San Francisco startups, their valuations and open jobs</div>
          <div style={{ fontSize: 24, color: "#5b6b7c", marginTop: 28 }}>Every figure links to its source</div>
        </div>
      </div>
    ),
    size,
  );
}
