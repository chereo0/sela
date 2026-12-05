"use client";

import { useProgress } from "@react-three/drei";
import { Footprints, LayoutDashboard, Menu, Move3d, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { hallCentre, PORTALS, portalById, yawToward } from "@/lib/connections";
import { HALL_MAPS, HALLS, onStage, stageFor, VENUE_ID } from "@/lib/halls";
import type { CameraView, VenueSpot } from "@/lib/venue";
import { HALL_VIEWS, VENUE_SPOTS } from "@/lib/venue-catalog";
import { AdminSpotPanel } from "./AdminSpotPanel";
import { CartDrawer } from "./CartDrawer";
import { HallMap } from "./HallMap";
import { NavPad } from "./NavPad";
import type { Teleport, WalkTarget } from "./Controls";
import { useLiveSpots } from "./liveSpots";
import { SpotCard } from "./SpotCard";
import type { SpotView } from "./spotView";
import { type CameraMode, type SpotLabel, VenueScene } from "./VenueScene";
import { type SpotScale, type SurfaceInfo, sanitizeName } from "./VenueModel";
import { type SpotFilters, VenueSidebar } from "./VenueSidebar";

const CART_KEY = "sela-cart";
const NO_FILTERS: SpotFilters = { location: "all", format: "all", zone: null };

/** every model surface name → the spot it belongs to (names sanitized like the 3D loader does) */
const SURFACE_TO_SPOT = new Map(VENUE_SPOTS.flatMap((s) => s.surfaces.map((n) => [sanitizeName(n), s.id] as const)));

function loadCart(): string[] {
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveCart(ids: string[]) {
  try {
    window.localStorage.setItem(CART_KEY, JSON.stringify(ids));
  } catch {
    /* storage unavailable — cart stays in memory */
  }
}

const toView = (v: CameraView): SpotView => ({ camera: new THREE.Vector3(...v.position), target: new THREE.Vector3(...v.target) });

export function VenueApp() {
  const [stageId, setStageId] = useState<string>(VENUE_ID);
  const stage = useMemo(() => stageFor(stageId) ?? stageFor(VENUE_ID)!, [stageId]);
  const hallId = stage.id === VENUE_ID ? null : stage.id;

  const [mode, setMode] = useState<CameraMode>("orbit");
  const [filters, setFilters] = useState<SpotFilters>(NO_FILTERS);
  const [multiSelect, setMultiSelect] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [cart, setCart] = useState<string[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cutaway, setCutaway] = useState(true);
  const [flight, setFlight] = useState<{ view: SpotView | null; id: number }>({ view: null, id: 0 });
  const [walkTarget, setWalkTarget] = useState<WalkTarget | null>(null);
  const [teleport, setTeleport] = useState<Teleport | null>(null);
  const [flash, setFlash] = useState(false);
  const [arrival, setArrival] = useState<{ name: string; id: number } | null>(null);
  const [surfaces, setSurfaces] = useState<Map<string, SurfaceInfo>>(new Map());
  const [mapOpen, setMapOpen] = useState(false);
  const { active: loading, progress } = useProgress();
  // live sizes, prices and booking state from the database (and who is looking: admins can edit)
  const { spots: live, viewer, reload } = useLiveSpots();
  const isAdmin = viewer?.role === "ADMIN";
  const [preview, setPreview] = useState<{ id: string; width: number; height: number } | null>(null);
  // the halls are showing; the rest of the site may still be streaming in
  const [firstView, setFirstView] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the saved cart once
    setCart(loadCart());
  }, []);
  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "";
  }, [hovered]);

  // the 3D catalog with the database's current size, price and availability on top
  const catalog = useMemo<VenueSpot[]>(
    () =>
      VENUE_SPOTS.map((s) => {
        const l = live.get(s.id);
        if (!l) return s;
        return { ...s, width: l.width, height: l.height, sqm: l.area, price: l.price, status: l.status === "AVAILABLE" ? "available" : "booked" };
      }),
    [live],
  );

  // spots on this stage, positioned for it
  const stageSpots = useMemo(
    () =>
      catalog.filter((s) => !hallId || s.hallId === hallId).map((s) => ({
        ...s,
        position: onStage(s.position, stage),
        anchor: s.anchor ? { position: onStage(s.anchor.position, stage), target: onStage(s.anchor.target, stage) } : null,
      })),
    [catalog, hallId, stage],
  );
  // the hall map works in site coordinates (unshifted), like the map models
  const mapSpots = useMemo(() => catalog.filter((s) => !hallId || s.hallId === hallId), [catalog, hallId]);
  const mapConfig = useMemo(() => {
    const ids = hallId ? [hallId] : HALLS.map((h) => h.id);
    const maps = ids.map((id) => HALL_MAPS[id]).filter(Boolean);
    return { urls: maps.map((m) => m.url), hidden: maps.flatMap((m) => m.hidden), angle: hallId ? (HALL_MAPS[hallId]?.angleDeg ?? null) : null };
  }, [hallId]);
  const spotById = useMemo(() => new Map(stageSpots.map((s) => [s.id, s])), [stageSpots]);
  const zones = useMemo(() => {
    if (!hallId) return [];
    const order = Object.keys(HALL_VIEWS[hallId]?.zones ?? {});
    const present = [...new Set(stageSpots.map((s) => s.zone).filter((z): z is string => Boolean(z)))];
    return present.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  }, [stageSpots, hallId]);

  const listed = useMemo(
    () =>
      stageSpots.filter(
        (s) =>
          s.status === "available" &&
          (filters.location === "all" || s.environment === filters.location) &&
          (filters.format === "all" || s.format === filters.format) &&
          (!filters.zone || s.zone === filters.zone),
      ),
    [stageSpots, filters],
  );

  const inCart = useMemo(() => new Set(cart), [cart]);
  const filtering = filters.location !== "all" || filters.format !== "all" || filters.zone !== null;
  const highlight = useMemo(
    () => ({
      hovered,
      selected: new Set([...selected, ...(focusedId ? [focusedId] : [])]),
      visible: new Set(listed.map((s) => s.id)),
      filtering,
      inCart,
      status: new Map(
        [...live.values()].filter((l) => l.status !== "AVAILABLE").map((l) => [l.spotId, l.status as "RESERVED" | "BOOKED" | "UNAVAILABLE"]),
      ),
    }),
    [hovered, selected, focusedId, listed, filtering, inCart, live],
  );

  // admin-set sizes (and the size being typed in the admin panel) drawn by scaling the real meshes
  const spotScale = useMemo<SpotScale>(() => {
    const out: SpotScale = new Map();
    for (const l of live.values()) if (l.baseWidth > 0 && l.baseHeight > 0) out.set(l.spotId, [l.width / l.baseWidth, l.height / l.baseHeight]);
    const l = preview && live.get(preview.id);
    if (preview && l) out.set(preview.id, [preview.width / l.baseWidth, preview.height / l.baseHeight]);
    return out;
  }, [live, preview]);

  // the advertiser's name floating over each booked spot
  const labels = useMemo<SpotLabel[]>(() => {
    const out: SpotLabel[] = [];
    for (const l of live.values()) {
      if (l.status !== "BOOKED") continue;
      const name = l.companyName ?? (l.booking?.status === "CONFIRMED" ? l.booking.companyName : null);
      const info = surfaces.get(l.spotId);
      if (!name || !info) continue;
      const scaleY = spotScale.get(l.spotId)?.[1] ?? 1;
      out.push({ id: l.spotId, text: name, position: [info.centre.x, info.centre.y + (info.size * scaleY) / 2 + 0.6, info.centre.z] });
    }
    return out;
  }, [live, surfaces, spotScale]);

  const previewSize = useCallback(
    (size: { width: number; height: number } | null) => setPreview(size && focusedId ? { id: focusedId, ...size } : null),
    [focusedId],
  );

  const focused = focusedId ? spotById.get(focusedId) ?? null : null;
  const cartSpots = useMemo(() => {
    const all = new Map(catalog.map((s) => [s.id, s]));
    return cart.map((id) => all.get(id)).filter((s): s is VenueSpot => Boolean(s));
  }, [cart, catalog]);

  const fly = (view: SpotView | null) => setFlight((f) => ({ view, id: f.id + 1 }));

  /** camera view for a spot: the venue team's own anchor, or one computed from the real object */
  const viewForSpot = useCallback(
    (spot: VenueSpot): SpotView => {
      if (spot.anchor) return toView(spot.anchor);
      const info = surfaces.get(spot.id);
      if (info) {
        const dist = Math.max(info.size * 1.4, 5) + 2;
        const n = info.normal.clone().setY(0);
        if (n.lengthSq() < 1e-4) n.set(0, 0, 1);
        n.normalize();
        // look at the side that faces into the venue (towards the stage centre)
        const toCentre = new THREE.Vector3(stage.explore.target[0] - info.centre.x, 0, stage.explore.target[2] - info.centre.z);
        // indoor spots are always seen from inside the hall (a thin band's logo side can face the
        // wall); others from their logo side, or the side towards the venue if they have none
        if ((spot.environment === "indoor" || !info.facing) && n.dot(toCentre) < 0) n.negate();
        const cam = info.centre.clone().addScaledVector(n, dist);
        // high spots (hanging screens, top bands): look up at them from below, like a visitor,
        // instead of from their own height up among the ceiling ducts
        cam.y = info.centre.y > 5 ? Math.max(2, info.centre.y - dist * 0.5) : Math.max(info.centre.y, 2) + 1.2;
        return { camera: cam, target: info.centre.clone() };
      }
      const p = new THREE.Vector3(...spot.position);
      return { camera: p.clone().add(new THREE.Vector3(0, 6, 14)), target: p };
    },
    [surfaces, stage],
  );

  const focusSpot = (id: string) => {
    const spot = spotById.get(id);
    if (!spot) return;
    setFocusedId(id);
    setMenuOpen(false);
    fly(viewForSpot(spot));
  };

  const onSpotClick = (id: string) => {
    if (multiSelect) {
      toggle(id);
      return;
    }
    focusSpot(id);
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (spotById.get(id)?.status === "available") next.add(id);
      return next;
    });

  const addToCart = (ids: string[]) => {
    setCart((prev) => {
      const next = [...new Set([...prev, ...ids])];
      saveCart(next);
      return next;
    });
  };

  const changeFilters = (f: SpotFilters) => {
    const prev = filters;
    setFilters(f);
    if (!hallId) return;
    const views = HALL_VIEWS[hallId];
    if (f.zone && f.zone !== prev.zone) {
      const z = views?.zones[f.zone];
      const v = (f.location === "outdoor" ? z?.outdoor : z?.indoor) ?? z?.indoor ?? z?.outdoor;
      if (v) {
        setCutaway(f.location !== "outdoor");
        fly(toView({ position: onStage(v.position, stage), target: onStage(v.target, stage) }));
      }
    } else if (f.location !== prev.location && f.location !== "all" && views) {
      const v = f.location === "indoor" ? views.indoor : views.outdoor;
      setCutaway(f.location === "indoor");
      fly(toView({ position: onStage(v.position, stage), target: onStage(v.target, stage) }));
    }
  };

  /** the pad's middle button: back to the last view (explore) or the hall's start point (walk) */
  const recenter = () => {
    if (mode === "orbit") {
      const ex = stage.explore;
      fly(flight.view ?? { camera: new THREE.Vector3(...ex.camera), target: new THREE.Vector3(...ex.target) });
    } else {
      const [x, z, yaw] = stage.walkStart;
      setWalkTarget(null);
      setTeleport((t) => ({ x, z, yaw, openView: true, id: (t?.id ?? 0) + 1 }));
    }
  };

  const switchStage = (id: string) => {
    if (id === stageId) return;
    setStageId(id);
    setFirstView(false);
    setFilters(NO_FILTERS);
    setSelected(new Set());
    setFocusedId(null);
    setHovered(null);
    setWalkTarget(null);
    setSurfaces(new Map());
    setCutaway(true);
    setFlight((f) => ({ view: null, id: f.id + 1 }));
    setMenuOpen(false);
    setMapOpen(false);
  };

  // walk through a doorway into another hall (combined view)
  const enterPortal = (id: string) => {
    const portal = portalById(id);
    if (!portal) return;
    setFocusedId(null);
    const cross = () => {
      setFlash(true);
      window.setTimeout(() => {
        const yaw = yawToward(portal.arrival, portal.faceToward ?? hallCentre(portal.to));
        setTeleport((t) => ({ x: portal.arrival[0], z: portal.arrival[1], yaw, openView: !portal.faceToward, id: (t?.id ?? 0) + 1 }));
        setArrival({ name: HALLS.find((h) => h.id === portal.to)?.name ?? portal.to, id: Date.now() });
      }, 320);
      window.setTimeout(() => setFlash(false), 650);
    };
    if (mode === "orbit") {
      setMode("walk");
      window.setTimeout(cross, 350);
    } else {
      setWalkTarget((t) => ({ point: portal.position, id: (t?.id ?? 0) + 1 }));
      window.setTimeout(cross, 900);
    }
  };

  // development-only hook so automated tests can walk through each portal
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as { __selaPortal?: (id: string) => void }).__selaPortal = enterPortal;
    // and preview a spot at another size, like the admin panel does: __selaResize(id, width, height)
    (window as unknown as { __selaResize?: (id: string, width: number, height: number) => void }).__selaResize = (id, width, height) =>
      setPreview({ id, width, height });
  });

  const tabs = [{ id: VENUE_ID, name: "All halls" }, ...HALLS.map((h) => ({ id: h.id, name: h.name }))];

  return (
    <div className="fixed inset-0 flex flex-col bg-[#05060a] text-white">
      {/* top bar */}
      <header className="relative z-30 flex h-14 shrink-0 items-center gap-3 border-b border-white/10 bg-[#0b0d14] px-3 md:px-4">
        <button onClick={() => setMenuOpen(true)} className="rounded-lg p-2 text-white/70 hover:bg-white/10 md:hidden" aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </button>
        <span className="rounded-lg bg-white px-2.5 py-1 text-sm font-black tracking-[0.2em] text-black">SELA</span>
        <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => switchStage(t.id)}
              className={`relative whitespace-nowrap px-3 py-4 text-sm font-semibold transition ${
                t.id === stageId ? "text-[#fcb331]" : "text-white/60 hover:text-white"
              }`}
            >
              {t.name}
              {t.id === stageId && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#fcb331]" />}
            </button>
          ))}
        </nav>
        <div className="hidden rounded-xl border border-white/10 bg-white/5 p-1 sm:flex">
          <ModeButton active={mode === "orbit"} onClick={() => setMode("orbit")} icon={<Move3d className="h-4 w-4" />} label="Explore" />
          <ModeButton
            active={mode === "walk"}
            onClick={() => {
              setMode("walk");
              setWalkTarget(null);
              setFlight((f) => ({ view: null, id: f.id + 1 }));
            }}
            icon={<Footprints className="h-4 w-4" />}
            label="Walk"
          />
        </div>
        <button onClick={() => setCartOpen(true)} className="relative rounded-xl border border-white/10 bg-white/5 p-2.5 hover:bg-white/10" aria-label="Open cart">
          <ShoppingCart className="h-4 w-4" />
          {cart.length > 0 && (
            <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#fcb331] px-1 text-[10px] font-bold text-black">{cart.length}</span>
          )}
        </button>
        {isAdmin && (
          <Link
            href="/admin"
            className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white hover:bg-sky-400"
          >
            <LayoutDashboard className="h-4 w-4" />
            <span className="hidden md:inline">Go to dashboard</span>
          </Link>
        )}
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* sidebar: fixed on desktop, drawer on mobile */}
        <div
          className={`absolute inset-y-0 left-0 z-30 w-[340px] max-w-[88vw] transition-transform md:static md:z-auto md:translate-x-0 ${
            menuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <VenueSidebar
            spots={stageSpots}
            listed={listed}
            filters={filters}
            onFilters={changeFilters}
            zones={zones}
            multiSelect={multiSelect}
            onMultiSelect={setMultiSelect}
            selected={selected}
            onToggle={toggle}
            onSelectAll={() => setSelected(new Set(listed.map((s) => s.id)))}
            onClearSelection={() => setSelected(new Set())}
            onFocus={focusSpot}
            focusedId={focusedId}
            onAddToCart={() => {
              addToCart([...selected]);
              setSelected(new Set());
              setCartOpen(true);
            }}
            inCart={inCart}
            onClose={() => setMenuOpen(false)}
          />
        </div>
        {menuOpen && <div className="absolute inset-0 z-20 bg-black/50 md:hidden" onClick={() => setMenuOpen(false)} />}

        <main className="relative min-w-0 flex-1">
          <VenueScene
            stage={stage}
            onFirstView={setFirstView}
            surfaceToSpot={SURFACE_TO_SPOT}
            highlight={highlight}
            mode={mode}
            view={flight.view}
            flightId={flight.id}
            walkTarget={walkTarget}
            cutaway={mode === "orbit" && cutaway}
            onHover={setHovered}
            onSpotClick={onSpotClick}
            onWalkTo={(point) => setWalkTarget((t) => ({ point, id: (t?.id ?? 0) + 1 }))}
            onSurfaces={setSurfaces}
            spotScale={spotScale}
            labels={labels}
            onHallSelect={switchStage}
            portals={stage.id === VENUE_ID ? PORTALS : []}
            onPortal={enterPortal}
            teleport={teleport}
          />

          {/* mobile mode switch */}
          <div className="absolute left-3 top-3 flex rounded-xl border border-white/10 bg-black/60 p-1 backdrop-blur sm:hidden">
            <ModeButton active={mode === "orbit"} onClick={() => setMode("orbit")} icon={<Move3d className="h-4 w-4" />} label="Explore" />
            <ModeButton active={mode === "walk"} onClick={() => setMode("walk")} icon={<Footprints className="h-4 w-4" />} label="Walk" />
          </div>

          {multiSelect && (
            <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-[#fcb331]/40 bg-black/70 px-4 py-1.5 text-xs font-medium text-[#fcb331] backdrop-blur">
              Multi-select on — click ad spaces in the view to pick them
            </div>
          )}

          {!focused && (
            <div className="pointer-events-none absolute bottom-[140px] left-1/2 hidden w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-full border border-white/10 bg-black/60 px-4 py-2 text-center text-xs text-white/70 backdrop-blur sm:block">
              {mode === "orbit"
                ? "Drag to look around · scroll to zoom · click an ad space for details"
                : "Drag to look · W A S D or arrows to move (Shift to run) · click the floor to walk there"}
            </div>
          )}

          {/* camera pad */}
          <div className={`absolute bottom-6 left-1/2 z-10 -translate-x-1/2 ${focused ? "max-md:hidden" : ""}`}>
            <NavPad onRecenter={recenter} canLift={mode === "orbit"} />
          </div>

          {/* hall map: small in the corner, or expanded over the view */}
          <div
            className={
              mapOpen
                ? "absolute inset-0 z-20 flex items-center justify-center bg-black/50 p-4"
                : `absolute bottom-20 right-4 z-10 hidden md:block ${focused ? "md:hidden" : ""}`
            }
            onClick={mapOpen ? (e) => e.target === e.currentTarget && setMapOpen(false) : undefined}
          >
            <HallMap
              title={hallId ? stage.name : "All halls"}
              mapUrls={mapConfig.urls}
              hidden={mapConfig.hidden}
              angleDeg={mapConfig.angle}
              spots={mapSpots}
              activeId={focusedId}
              picked={new Set([...selected, ...cart])}
              reveal={multiSelect}
              activeZone={filters.zone}
              expanded={mapOpen}
              onExpand={() => setMapOpen(true)}
              onCollapse={() => setMapOpen(false)}
              onSpotClick={(id) => {
                setMapOpen(false);
                onSpotClick(id);
              }}
            />
          </div>

          {focused && (
            <div className="absolute inset-x-3 bottom-3 flex max-h-[70vh] flex-col md:inset-x-auto md:bottom-auto md:right-4 md:top-4 md:max-h-[calc(100%-2rem)] md:w-[360px]">
              {isAdmin && live.get(focused.id) ? (
                <AdminSpotPanel
                  key={focused.id}
                  spot={focused}
                  live={live.get(focused.id)!}
                  onPreview={previewSize}
                  onSaved={() => void reload()}
                  onClose={() => setFocusedId(null)}
                />
              ) : (
                <SpotCard
                  key={focused.id}
                  spot={focused}
                  inCart={inCart.has(focused.id)}
                  onAddToCart={() => addToCart([focused.id])}
                  onClose={() => setFocusedId(null)}
                />
              )}
            </div>
          )}

          <div className="pointer-events-none absolute inset-0 bg-white transition-opacity duration-300" style={{ opacity: flash ? 0.92 : 0 }} />
          {arrival && (
            <div key={arrival.id} className="pointer-events-none absolute inset-x-0 top-[22%] text-center animate-[arrive_2.4s_ease-out_forwards]">
              <p className="text-xs font-semibold uppercase tracking-[0.4em] text-[#fcb331]">Welcome to</p>
              <p className="mt-1 text-5xl font-black tracking-tight text-white drop-shadow-[0_6px_24px_rgba(0,0,0,.6)]">{arrival.name}</p>
            </div>
          )}

          {loading && firstView && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-white/10 bg-black/70 px-4 py-1.5 text-xs text-white/75 backdrop-blur">
              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10">
                <span className="block h-full rounded-full bg-[#fcb331] transition-all" style={{ width: `${progress}%` }} />
              </span>
              Adding the surroundings… {Math.round(progress)}%
            </div>
          )}

          {!firstView && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#05060a]/60">
              <div className="w-72 rounded-2xl border border-white/10 bg-black/80 p-5 text-center backdrop-blur">
                <p className="text-sm font-semibold tracking-wide">Loading {stage.name}…</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-[#fcb331] transition-all" style={{ width: `${progress}%` }} />
                </div>
                <p className="mt-2 font-mono text-xs text-white/50">{Math.round(progress)}%</p>
              </div>
            </div>
          )}
        </main>
      </div>

      {cartOpen && (
        <CartDrawer
          spots={cartSpots}
          onRemove={(id) =>
            setCart((prev) => {
              const next = prev.filter((x) => x !== id);
              saveCart(next);
              return next;
            })
          }
          onClear={() => {
            setCart([]);
            saveCart([]);
          }}
          onFocus={(s) => {
            setCartOpen(false);
            if (hallId && s.hallId !== hallId) switchStage(s.hallId);
            else focusSpot(s.id);
          }}
          onClose={() => setCartOpen(false)}
        />
      )}
    </div>
  );
}

function ModeButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition ${active ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
    >
      {icon}
      {label}
    </button>
  );
}
