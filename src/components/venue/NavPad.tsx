"use client";

import { useEffect } from "react";
import { clearNav, type NavAxis, setNav } from "./navInput";

/**
 * Venue Hive's camera pad: hold the arrows to move, turn and fly up/down;
 * the middle button goes back to this view.
 */
export function NavPad({ onRecenter, canLift }: { onRecenter: () => void; canLift: boolean }) {
  // release everything if the pointer leaves the window mid-press
  useEffect(() => {
    window.addEventListener("blur", clearNav);
    return () => {
      window.removeEventListener("blur", clearNav);
      clearNav();
    };
  }, []);

  return (
    <div
      className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-[rgba(8,9,16,0.88)] px-2 py-1.5 shadow-[0_4px_20px_rgba(0,0,0,0.5)] backdrop-blur-sm"
      onContextMenu={(e) => e.preventDefault()}
    >
      <Hold axis="turn" value={-1} label="Turn left" keyHint="←" size="h-8 w-8">
        <TurnIcon />
      </Hold>
      <div className="grid grid-cols-3 grid-rows-3 gap-0.5">
        <span />
        <Hold axis="forward" value={1} label="Move forward" keyHint="W">
          <Arrow rotate={0} />
        </Hold>
        <span />
        <Hold axis="strafe" value={-1} label="Move left" keyHint="A">
          <Arrow rotate={-90} />
        </Hold>
        <button
          type="button"
          aria-label="Back to this view"
          title="Back to this view"
          onClick={onRecenter}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-amber-200 active:bg-white/20"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="2.2" fill="currentColor" />
            <circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="1.3" opacity="0.55" />
          </svg>
        </button>
        <Hold axis="strafe" value={1} label="Move right" keyHint="D">
          <Arrow rotate={90} />
        </Hold>
        <span />
        <Hold axis="forward" value={-1} label="Move backward" keyHint="S">
          <Arrow rotate={180} />
        </Hold>
        <span />
      </div>
      <Hold axis="turn" value={1} label="Turn right" keyHint="→" size="h-8 w-8">
        <TurnIcon clockwise />
      </Hold>
      <span aria-hidden="true" className="mx-0.5 my-1 w-px self-stretch bg-white/10" />
      <div className="flex flex-col justify-between self-stretch">
        <Hold axis="lift" value={1} label="Move up" keyHint="E" disabled={!canLift}>
          <Chevron />
        </Hold>
        <Hold axis="lift" value={-1} label="Move down" keyHint="Q" disabled={!canLift}>
          <Chevron down />
        </Hold>
      </div>
    </div>
  );
}

function Hold({
  axis,
  value,
  label,
  keyHint,
  size = "h-7 w-7",
  disabled = false,
  children,
}: {
  axis: NavAxis;
  value: number;
  label: string;
  keyHint: string;
  size?: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const release = () => setNav(axis, 0);
  return (
    <button
      type="button"
      aria-label={label}
      title={`${label} (${keyHint})`}
      disabled={disabled}
      style={{ touchAction: "none" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setNav(axis, value);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      className={`flex items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white active:bg-white/20 disabled:opacity-30 ${size}`}
    >
      {children}
    </button>
  );
}

function Arrow({ rotate }: { rotate: number }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ transform: `rotate(${rotate}deg)` }}>
      <path d="M8 3 L13 10 H3 Z" fill="currentColor" />
    </svg>
  );
}

function TurnIcon({ clockwise = false }: { clockwise?: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ transform: clockwise ? undefined : "scaleX(-1)" }}>
      <path d="M12.5 9.5A5 5 0 1 1 9 3.3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M9 1 L11.5 3.5 L8.6 5.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Chevron({ down = false }: { down?: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ transform: down ? "rotate(180deg)" : undefined }}>
      <path d="M3.5 10.5 L8 6 L12.5 10.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 3 H11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}
