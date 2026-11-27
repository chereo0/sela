"use client";

import type { CSSProperties, ReactNode } from "react";
import { formatPrice } from "@/lib/config";
import { SEED_AD_TYPES } from "@/lib/seed";
import { clamp01, cutHit, easeInOut, easeOut, easeOutExpo, seg } from "./timeline";

const GRADIENT: CSSProperties = {
  backgroundImage: "linear-gradient(90deg,#22d3ee,#a78bfa 55%,#f472b6)",
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
};
const SHADOW = "0 6px 30px rgba(0,0,0,.85), 0 2px 6px rgba(0,0,0,.6)";
const price = (id: string) => formatPrice(SEED_AD_TYPES.find((t) => t.id === id)?.pricePerDay ?? 0).toUpperCase();

/** Animated line: rises in with blur, exits upward. */
function Line({
  t,
  at,
  out,
  children,
  style,
  from = 34,
}: {
  t: number;
  at: number;
  out: number;
  children: ReactNode;
  style?: CSSProperties;
  from?: number;
}) {
  const i = easeOutExpo(seg(t, at, at + 0.7));
  const o = easeInOut(seg(t, out, out + 0.35));
  const k = i * (1 - o);
  if (k <= 0.001) return null;
  return (
    <div
      style={{
        opacity: k,
        transform: `translateY(${(1 - i) * from - o * 22}px) scale(${1 + (1 - i) * 0.08})`,
        // drop-shadow (not text-shadow) so gradient-filled text stays crisp
        filter: `blur(${(1 - i) * 10 + o * 8}px) drop-shadow(0 4px 16px rgba(0,0,0,.8))`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Logo({ t, at, out, size = 84 }: { t: number; at: number; out: number; size?: number }) {
  const spacing = 0.28 + (1 - easeOut(seg(t, at, at + 1.6))) * 0.5;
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
              transform: `translateY(${(1 - p) * 46}px) scale(${1.5 - p * 0.5 + o * 0.08})`,
              filter: `blur(${(1 - p) * 14 + o * 10}px)`,
              textShadow: `0 0 ${30 * p}px rgba(34,211,238,.55), ${SHADOW}`,
            }}
          >
            {ch}
          </span>
        );
      })}
    </div>
  );
}

function Bar({ t, at, out, width = 190 }: { t: number; at: number; out: number; width?: number }) {
  const w = easeOutExpo(seg(t, at, at + 0.9)) * (1 - seg(t, out, out + 0.3));
  return (
    <div
      style={{
        width: width * w,
        height: 4,
        margin: "18px auto",
        borderRadius: 4,
        background: "linear-gradient(90deg,#22d3ee,#a78bfa,#f472b6)",
        boxShadow: "0 0 18px rgba(34,211,238,.8)",
      }}
    />
  );
}

/** Lower-third label for each ad type during the quick-cut sequence. */
function TypeCard({ t, at, out, index, name, priceText }: { t: number; at: number; out: number; index: string; name: string; priceText: string }) {
  const i = easeOutExpo(seg(t, at + 0.05, at + 0.6));
  const o = seg(t, out - 0.12, out);
  const k = i * (1 - o);
  if (k <= 0.001) return null;
  return (
    <div style={{ position: "absolute", left: 30, right: 30, bottom: 120, opacity: k, transform: `translateX(${(1 - i) * -60}px)` }}>
      <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.3em", color: "#67e8f9", textShadow: SHADOW }}>{index} / 04</div>
      <div
        style={{
          fontSize: 44,
          fontWeight: 900,
          lineHeight: 1,
          marginTop: 6,
          textShadow: SHADOW,
          clipPath: `inset(0 ${(1 - i) * 100}% 0 0)`,
        }}
      >
        {name}
      </div>
      <div
        style={{
          display: "inline-block",
          marginTop: 12,
          padding: "8px 14px",
          borderRadius: 999,
          fontSize: 16,
          fontWeight: 800,
          color: "#05060a",
          background: "linear-gradient(90deg,#22d3ee,#a78bfa)",
          boxShadow: "0 8px 30px rgba(34,211,238,.35)",
        }}
      >
        {priceText} / DAY
      </div>
    </div>
  );
}

export function TrailerOverlay({ t }: { t: number }) {
  const flash = cutHit(t);
  const fadeIn = 1 - seg(t, 0, 0.5);
  const fadeOut = seg(t, 29.25, 30);
  const ctaPulse = 1 + Math.max(0, Math.sin((t - 28) * 5)) * 0.05;
  const cta = easeOutExpo(seg(t, 28.1, 28.7)) * (1 - seg(t, 29.25, 29.9));
  // soft dark bands behind text so it reads over bright screens
  const band = (a: number, b: number) => easeOut(seg(t, a, a + 0.5)) * (1 - seg(t, b, b + 0.4));
  const topBand = Math.max(band(5.4, 9.1), band(21, 24.4));
  const bottomBand = band(17.5, 20.1);
  const centerDim = band(26.2, 29.4);

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden text-white"
      style={{ fontFamily: "var(--font-geist-sans), 'Segoe UI', Arial, sans-serif" }}
    >
      <div style={{ position: "absolute", inset: "0 0 auto 0", height: "38%", opacity: topBand, background: "linear-gradient(to bottom, rgba(2,3,6,.85), rgba(2,3,6,0))" }} />
      <div style={{ position: "absolute", inset: "auto 0 0 0", height: "42%", opacity: bottomBand, background: "linear-gradient(to top, rgba(2,3,6,.9), rgba(2,3,6,0))" }} />
      <div style={{ position: "absolute", inset: 0, opacity: centerDim, background: "radial-gradient(ellipse at 50% 50%, rgba(2,3,6,.82) 0%, rgba(2,3,6,.55) 45%, rgba(2,3,6,.15) 80%)" }} />
      {/* 1 · title */}
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "center" }}>
        {t < 5.2 && (
          <>
            <Logo t={t} at={2.55} out={4.55} />
            <Bar t={t} at={3.2} out={4.5} />
            <Line t={t} at={3.45} out={4.5} style={{ fontSize: 17, fontWeight: 700, letterSpacing: "0.38em" }}>
              THE EXHIBITION, REIMAGINED
            </Line>
          </>
        )}
      </div>

      {/* 2 · crane */}
      <div style={{ position: "absolute", top: 120, left: 0, right: 0, textAlign: "center" }}>
        <Line t={t} at={5.55} out={9.0} style={{ fontSize: 40, fontWeight: 900, lineHeight: 1.05 }}>
          EVERY AD SPACE.
        </Line>
        <Line t={t} at={5.85} out={9.05} style={{ fontSize: 40, fontWeight: 900, lineHeight: 1.05, ...GRADIENT }}>
          MAPPED IN 3D.
        </Line>
      </div>

      {/* 3 · ad types */}
      <TypeCard t={t} at={9.5} out={10.9} index="01" name="LED SCREENS" priceText={price("led")} />
      <TypeCard t={t} at={10.9} out={12.3} index="02" name="HANGING BANNERS" priceText={price("hanging")} />
      <TypeCard t={t} at={12.3} out={13.7} index="03" name="POSTER STANDS" priceText={price("poster")} />
      <TypeCard t={t} at={13.7} out={15.0} index="04" name="FLOOR GRAPHICS" priceText={price("floor")} />

      {/* 4 · brand */}
      <div style={{ position: "absolute", bottom: 150, left: 0, right: 0, textAlign: "center" }}>
        <Line t={t} at={17.8} out={20.1} style={{ fontSize: 46, fontWeight: 900, lineHeight: 1.02 }}>
          YOUR BRAND.
        </Line>
        <Line t={t} at={18.15} out={20.15} style={{ fontSize: 46, fontWeight: 900, lineHeight: 1.02, ...GRADIENT }}>
          CENTER STAGE.
        </Line>
        <Line t={t} at={18.6} out={20.1} style={{ marginTop: 12, fontSize: 15, fontWeight: 700, letterSpacing: "0.3em", color: "#cbd5e1" }}>
          PREVIEW YOUR DESIGN LIVE
        </Line>
      </div>

      {/* 5 · walk */}
      <div style={{ position: "absolute", top: 120, left: 0, right: 0, textAlign: "center" }}>
        <Line t={t} at={21.1} out={24.35} style={{ fontSize: 42, fontWeight: 900, lineHeight: 1.04 }}>
          WALK IT
        </Line>
        <Line t={t} at={21.45} out={24.4} style={{ fontSize: 42, fontWeight: 900, lineHeight: 1.04, ...GRADIENT }}>
          BEFORE YOU BOOK IT.
        </Line>
      </div>

      {/* 6 · finale */}
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "center" }}>
        {t > 25.5 && (
          <>
            <Line t={t} at={26.5} out={29.3} style={{ fontSize: 22, fontWeight: 800, letterSpacing: "0.32em", color: "#e2e8f0" }}>
              BOOK YOUR
            </Line>
            <Line t={t} at={26.8} out={29.3} style={{ fontSize: 56, fontWeight: 900, lineHeight: 1, ...GRADIENT }}>
              AD SPACE
            </Line>
            <div style={{ height: 34 }} />
            <Logo t={t} at={27.3} out={29.3} size={58} />
            <Bar t={t} at={27.8} out={29.3} width={150} />
            {cta > 0.001 && (
              <div
                style={{
                  alignSelf: "center",
                  marginTop: 8,
                  padding: "14px 30px",
                  borderRadius: 999,
                  fontSize: 19,
                  fontWeight: 800,
                  color: "#05060a",
                  background: "linear-gradient(90deg,#22d3ee,#a78bfa)",
                  boxShadow: "0 10px 40px rgba(34,211,238,.45)",
                  opacity: cta,
                  transform: `translateY(${(1 - cta) * 24}px) scale(${ctaPulse})`,
                }}
              >
                Link in bio →
              </div>
            )}
          </>
        )}
      </div>

      {/* cut flash + fades */}
      <div style={{ position: "absolute", inset: 0, background: "#e0f7ff", opacity: clamp01(flash * 0.55) }} />
      <div style={{ position: "absolute", inset: 0, background: "#000", opacity: clamp01(Math.max(fadeIn, fadeOut)) }} />
    </div>
  );
}
