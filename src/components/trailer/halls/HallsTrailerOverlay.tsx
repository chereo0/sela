"use client";

import type { CSSProperties, ReactNode } from "react";
import { formatPrice } from "@/lib/config";
import { HALL_SPOTS } from "@/lib/hall-spots";
import { SEED_AD_TYPES } from "@/lib/seed";
import { clamp01, easeInOut, easeOut, easeOutExpo, seg } from "../timeline";
import { cutHit, HALL_INFO, type HallId } from "./timeline";

const FONT = "var(--font-geist-sans), 'Segoe UI', Arial, sans-serif";
const GRADIENT: CSSProperties = {
  backgroundImage: "linear-gradient(90deg,#22d3ee,#a78bfa 55%,#f472b6)",
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
};
const DROP = "drop-shadow(0 6px 22px rgba(0,0,0,.75))";
const SPOT_COUNT = HALL_SPOTS.length;
const FORMAT_COUNT = new Set(HALL_SPOTS.map((s) => s.typeId)).size;
const price = (id: string) => formatPrice(SEED_AD_TYPES.find((t) => t.id === id)?.pricePerDay ?? 0).toUpperCase();

/** Fades/slides a block in at `at` and out at `out`. */
function Reveal({ t, at, out, children, style, from = 40, dir = "y" }: { t: number; at: number; out: number; children: ReactNode; style?: CSSProperties; from?: number; dir?: "x" | "y" }) {
  const i = easeOutExpo(seg(t, at, at + 0.75));
  const o = easeInOut(seg(t, out, out + 0.35));
  const k = i * (1 - o);
  if (k <= 0.001) return null;
  const d = (1 - i) * from - o * 20;
  return (
    <div
      style={{
        opacity: k,
        transform: dir === "y" ? `translateY(${d}px)` : `translateX(${-d}px)`,
        filter: `blur(${(1 - i) * 10 + o * 8}px) ${DROP}`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Logo({ t, at, out, size }: { t: number; at: number; out: number; size: number }) {
  const spacing = 0.3 + (1 - easeOut(seg(t, at, at + 1.6))) * 0.45;
  const o = easeInOut(seg(t, out, out + 0.4));
  return (
    <div style={{ display: "flex", justifyContent: "center", fontSize: size, fontWeight: 900, letterSpacing: `${spacing}em`, marginRight: `-${spacing}em` }}>
      {"SELA".split("").map((ch, i) => {
        const p = easeOutExpo(seg(t, at + i * 0.11, at + i * 0.11 + 0.8));
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: p * (1 - o),
              transform: `translateY(${(1 - p) * 60}px) scale(${1.5 - p * 0.5 + o * 0.08})`,
              filter: `blur(${(1 - p) * 16 + o * 10}px)`,
              textShadow: `0 0 ${40 * p}px rgba(34,211,238,.6), 0 8px 30px rgba(0,0,0,.7)`,
            }}
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
}

function Bar({ t, at, out, width }: { t: number; at: number; out: number; width: number }) {
  const w = easeOutExpo(seg(t, at, at + 0.9)) * (1 - seg(t, out, out + 0.3));
  return <div style={{ width: width * w, height: 5, margin: "26px auto", borderRadius: 4, background: "linear-gradient(90deg,#22d3ee,#a78bfa,#f472b6)", boxShadow: "0 0 22px rgba(34,211,238,.8)" }} />;
}

/** Lower-left hall title card. */
function HallCard({ t, at, out, hall, index, tagline }: { t: number; at: number; out: number; hall: HallId; index: string; tagline: string }) {
  const [w, , d] = HALL_INFO[hall].size;
  const spots = HALL_SPOTS.filter((s) => s.hallId === hall).length;
  const i = easeOutExpo(seg(t, at, at + 0.8));
  const o = seg(t, out - 0.25, out);
  const k = i * (1 - o);
  if (k <= 0.001) return null;
  return (
    <div style={{ position: "absolute", left: 90, bottom: 110, opacity: k, transform: `translateX(${(1 - i) * -80}px)`, filter: DROP }}>
      <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "0.4em", color: "#67e8f9" }}>HALL {index}</div>
      <div style={{ fontSize: 92, fontWeight: 900, lineHeight: 1, marginTop: 8, clipPath: `inset(0 ${(1 - i) * 100}% 0 0)` }}>{tagline}</div>
      <div style={{ display: "flex", gap: 14, marginTop: 22 }}>
        {[`${Math.round(w)} × ${Math.round(d)} m`, `${spots} AD SPACES`, "WALKABLE IN 3D"].map((chip, ci) => (
          <span
            key={chip}
            style={{
              opacity: easeOut(seg(t, at + 0.35 + ci * 0.12, at + 0.8 + ci * 0.12)),
              padding: "10px 18px",
              borderRadius: 999,
              fontSize: 20,
              fontWeight: 800,
              letterSpacing: "0.06em",
              color: ci === 0 ? "#05060a" : "#e2e8f0",
              background: ci === 0 ? "linear-gradient(90deg,#22d3ee,#a78bfa)" : "rgba(15,23,42,.72)",
              border: ci === 0 ? "none" : "1px solid rgba(255,255,255,.18)",
            }}
          >
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}

function TypeCard({ t, at, out, index, name, priceText }: { t: number; at: number; out: number; index: string; name: string; priceText: string }) {
  const i = easeOutExpo(seg(t, at + 0.05, at + 0.6));
  const o = seg(t, out - 0.12, out);
  const k = i * (1 - o);
  if (k <= 0.001) return null;
  return (
    <div style={{ position: "absolute", left: 90, bottom: 110, opacity: k, transform: `translateX(${(1 - i) * -70}px)`, filter: DROP }}>
      <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: "0.35em", color: "#67e8f9" }}>AD FORMAT {index}</div>
      <div style={{ fontSize: 84, fontWeight: 900, lineHeight: 1, marginTop: 8, clipPath: `inset(0 ${(1 - i) * 100}% 0 0)` }}>{name}</div>
      <div style={{ display: "inline-block", marginTop: 18, padding: "10px 18px", borderRadius: 999, fontSize: 22, fontWeight: 800, color: "#05060a", background: "linear-gradient(90deg,#22d3ee,#a78bfa)" }}>
        {priceText} / DAY
      </div>
    </div>
  );
}

function Counter({ t, at, value, label }: { t: number; at: number; value: number; label: string }) {
  const p = easeOut(seg(t, at, at + 1.2));
  return (
    <div style={{ textAlign: "center", opacity: seg(t, at - 0.1, at + 0.3), transform: `translateY(${(1 - p) * 30}px)` }}>
      <div style={{ fontSize: 150, fontWeight: 900, lineHeight: 1, ...GRADIENT }}>{Math.round(value * p)}</div>
      <div style={{ marginTop: 10, fontSize: 24, fontWeight: 800, letterSpacing: "0.35em", color: "#e2e8f0" }}>{label}</div>
    </div>
  );
}

const ROADMAP: { text: string; done: boolean }[] = [
  { text: "3D venue & walkthrough — all 3 halls", done: true },
  { text: "Confirmed ad inventory & pricing", done: false },
  { text: "Video ad screens", done: false },
  { text: "Online booking & payments", done: false },
];

export function HallsTrailerOverlay({ t }: { t: number }) {
  const flash = cutHit(t);
  const fadeIn = 1 - seg(t, 0, 0.5);
  const fadeOut = seg(t, 41.3, 42);
  const band = (a: number, b: number) => easeOut(seg(t, a, a + 0.5)) * (1 - seg(t, b, b + 0.4));
  const leftShade = Math.max(band(3.6, 5.8), band(11.6, 15.7), band(20.4, 24.7), band(30.5, 33.9), band(6.3, 10.6), band(16.2, 19.7));
  const centreDim = Math.max(band(0.4, 3.3), band(34.2, 41.6));
  const bottomShade = band(27.6, 30.2);
  const counterK = band(23, 24.8);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden text-white" style={{ fontFamily: FONT }}>
      {/* readability shades */}
      <div style={{ position: "absolute", inset: 0, opacity: leftShade, background: "linear-gradient(90deg, rgba(3,6,12,.82) 0%, rgba(3,6,12,.45) 38%, rgba(3,6,12,0) 62%)" }} />
      <div style={{ position: "absolute", inset: 0, opacity: centreDim, background: "radial-gradient(ellipse at 50% 50%, rgba(3,6,12,.85) 0%, rgba(3,6,12,.6) 45%, rgba(3,6,12,.25) 85%)" }} />
      <div style={{ position: "absolute", inset: "auto 0 0 0", height: "45%", opacity: bottomShade, background: "linear-gradient(to top, rgba(3,6,12,.9), rgba(3,6,12,0))" }} />

      {/* intro */}
      {t < 3.8 && (
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "center" }}>
          <Logo t={t} at={0.5} out={3.1} size={170} />
          <Bar t={t} at={1.2} out={3.0} width={300} />
          <Reveal t={t} at={1.5} out={3.0} style={{ fontSize: 28, fontWeight: 700, letterSpacing: "0.45em" }}>
            VIRTUAL VENUE · PROGRESS PREVIEW
          </Reveal>
        </div>
      )}

      {/* halls */}
      <HallCard t={t} at={3.7} out={6.0} hall="hall1" index="01" tagline="Main hall & VIP" />
      <div style={{ position: "absolute", left: 90, bottom: 110 }}>
        <Reveal t={t} at={6.5} out={10.6} dir="x" style={{ fontSize: 92, fontWeight: 900, lineHeight: 1 }}>
          WALK EVERY AISLE
        </Reveal>
        <Reveal t={t} at={6.9} out={10.6} dir="x" style={{ marginTop: 16, fontSize: 26, fontWeight: 600, color: "#cbd5e1" }}>
          Real-scale walkthrough, built from the venue&apos;s design files
        </Reveal>
      </div>
      <HallCard t={t} at={11.7} out={16.0} hall="hall2" index="02" tagline="The concourse" />
      <div style={{ position: "absolute", left: 90, bottom: 110 }}>
        <Reveal t={t} at={16.4} out={19.7} dir="x" style={{ fontSize: 92, fontWeight: 900, lineHeight: 1, ...GRADIENT }}>
          TRUE TO SCALE
        </Reveal>
        <Reveal t={t} at={16.8} out={19.7} dir="x" style={{ marginTop: 16, fontSize: 26, fontWeight: 600, color: "#cbd5e1" }}>
          Every wall, column and skylight — exactly where it stands
        </Reveal>
      </div>
      <HallCard t={t} at={20.5} out={23} hall="hall3" index="03" tagline="The column hall" />

      {/* ad spaces counter */}
      {counterK > 0.001 && (
        <div style={{ position: "absolute", left: 90, bottom: 110, opacity: counterK, filter: DROP }}>
          <div style={{ fontSize: 170, fontWeight: 900, lineHeight: 0.9, ...GRADIENT }}>{Math.round(SPOT_COUNT * easeOut(seg(t, 23, 24.2)))}</div>
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: "0.3em", marginTop: 12 }}>AD SPACES MAPPED</div>
        </div>
      )}

      {/* brand */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 100, textAlign: "center" }}>
        <Reveal t={t} at={27.8} out={30.1} style={{ fontSize: 96, fontWeight: 900, lineHeight: 1 }}>
          YOUR BRAND.
        </Reveal>
        <Reveal t={t} at={28.15} out={30.15} style={{ fontSize: 96, fontWeight: 900, lineHeight: 1, ...GRADIENT }}>
          ON THEIR WALLS.
        </Reveal>
      </div>

      {/* ad formats */}
      <TypeCard t={t} at={30.5} out={31.65} index="01" name="COLUMN WRAPS" priceText={price("column")} />
      <TypeCard t={t} at={31.65} out={32.8} index="02" name="HANGING BANNERS" priceText={price("hanging")} />
      <TypeCard t={t} at={32.8} out={34} index="03" name="FLOOR GRAPHICS" priceText={price("floor")} />

      {/* finale: stats → what's next → coming soon */}
      {t > 34 && (
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          {t < 37.6 && (
            <div style={{ display: "flex", gap: 140, opacity: 1 - seg(t, 37.1, 37.5), transform: `scale(${1 - seg(t, 37.1, 37.5) * 0.05})` }}>
              <Counter t={t} at={34.3} value={3} label="HALLS" />
              <Counter t={t} at={34.6} value={SPOT_COUNT} label="AD SPACES" />
              <Counter t={t} at={34.9} value={FORMAT_COUNT} label="AD FORMATS" />
            </div>
          )}
          {t >= 37.4 && t < 40.6 && (
            <div style={{ textAlign: "left", opacity: 1 - seg(t, 40.1, 40.5) }}>
              <Reveal t={t} at={37.5} out={40.1} style={{ fontSize: 26, fontWeight: 800, letterSpacing: "0.45em", color: "#67e8f9", marginBottom: 26 }}>
                WHAT&apos;S NEXT
              </Reveal>
              {ROADMAP.map((r, i) => (
                <Reveal key={r.text} t={t} at={37.8 + i * 0.32} out={40.1} dir="x" style={{ display: "flex", alignItems: "center", gap: 22, fontSize: 44, fontWeight: 800, marginTop: 14 }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      width: 52,
                      height: 52,
                      borderRadius: 999,
                      fontSize: 28,
                      color: r.done ? "#05060a" : "#67e8f9",
                      background: r.done ? "linear-gradient(90deg,#22d3ee,#a78bfa)" : "transparent",
                      border: r.done ? "none" : "2px solid rgba(103,232,249,.7)",
                      boxShadow: r.done ? "0 0 24px rgba(34,211,238,.7)" : "none",
                    }}
                  >
                    {r.done ? "✓" : i + 1}
                  </span>
                  <span style={{ color: r.done ? "#fff" : "#cbd5e1" }}>{r.text}</span>
                  {r.done && <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: "0.2em", color: "#05060a", background: "#34d399", borderRadius: 8, padding: "4px 10px" }}>LIVE</span>}
                </Reveal>
              ))}
            </div>
          )}
          {t >= 40.3 && (
            <div>
              <Logo t={t} at={40.35} out={41.4} size={150} />
              <Bar t={t} at={40.6} out={41.4} width={260} />
              <Reveal t={t} at={40.8} out={41.4} style={{ fontSize: 34, fontWeight: 800, letterSpacing: "0.5em", ...GRADIENT }}>
                COMING SOON
              </Reveal>
            </div>
          )}
        </div>
      )}

      {/* flash + fades */}
      <div style={{ position: "absolute", inset: 0, background: "#e0f7ff", opacity: clamp01(flash * 0.5) }} />
      <div style={{ position: "absolute", inset: 0, background: "#000", opacity: clamp01(Math.max(fadeIn, fadeOut)) }} />
    </div>
  );
}
