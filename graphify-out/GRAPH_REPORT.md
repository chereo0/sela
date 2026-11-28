# Graph Report - sela  (2026-11-28)

## Corpus Check
- 88 files · ~122,421 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 19 file(s) not represented in the graph (top: .glb 13, (none) 2, .hdr 2)

## Summary
- 620 nodes · 1264 edges · 32 communities (25 shown, 7 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 26 edges (avg confidence: 0.83)
- Token cost: 1,062,811 input · 0 output

## Community Hubs (Navigation)
- Video Trailers
- 3D Spot Meshes & Booking API
- Venue App UI Panels
- Blender Pipeline Scripts
- Ad Surface Logo Fitting
- Camera Controls & Walking
- Catalog Build Scripts
- Dev Dependencies
- TypeScript Config
- Admin Dashboard & Next Config
- Hall Map
- Venue Lighting
- README Architecture Notes
- Placeholder Demo Hall
- Trailer Player
- Camera Nav Pad
- Runtime Dependencies
- Map & Pad Screenshot
- Expanded Map Screenshot
- Hall Collision World
- Venue Upgrade Screenshots
- ESLint Config
- Facade Comparison Image
- npm Scripts
- Next.js Agent Rules
- PostCSS Config
- Next.js Logo
- Sela Logo
- Window Icon
- File Icon
- Globe Icon
- Vercel Logo

## God Nodes (most connected - your core abstractions)
1. `seg()` - 27 edges
2. `react` - 20 edges
3. `three` - 19 edges
4. `VenueApp()` - 18 edges
5. `compilerOptions` - 16 edges
6. `HallsTrailerOverlay()` - 14 edges
7. `HallsTrailerScene()` - 14 edges
8. `SceneContent()` - 14 edges
9. `TrailerOverlay()` - 13 edges
10. `easeOutExpo()` - 13 edges

## Surprising Connections (you probably didn't know these)
- `AdminDashboard()` --calls--> `formatPrice()`  [EXTRACTED]
  src/app/admin/AdminDashboard.tsx → src/lib/config.ts
- `AdminPage()` --calls--> `AdminDashboard()`  [EXTRACTED]
  src/app/admin/page.tsx → src/app/admin/AdminDashboard.tsx
- `PATCH()` --calls--> `updateAdTypePrice()`  [EXTRACTED]
  src/app/api/ad-types/[id]/route.ts → src/lib/db.ts
- `PATCH()` --calls--> `updateBookingStatus()`  [EXTRACTED]
  src/app/api/bookings/[id]/route.ts → src/lib/db.ts
- `POST()` --calls--> `createBooking()`  [EXTRACTED]
  src/app/api/bookings/route.ts → src/lib/db.ts

## Import Cycles
- 2-file cycle: `src/lib/hall-list.ts -> src/lib/halls.ts -> src/lib/hall-list.ts`

## Hyperedges (group relationships)
- **Blender model to 3D venue pipeline** — readme_ad_spot_naming_convention, readme_venue_glb, readme_venue_model_url, readme_seed_data, readme_3d_scene_controls [INFERRED 0.85]
- **Booking data flow (admin, API, storage, seed)** — readme_admin_dashboard, readme_api_routes, readme_json_file_storage, readme_seed_data [INFERRED 0.75]
- **Ad space booking flow: filter -> select in view/list -> add to cart** — sela_map_and_pad_filter_sidebar, sela_map_and_pad_multi_select, sela_map_and_pad_ad_space_list, sela_map_and_pad_cart [INFERRED 0.85]
- **Ad space booking flow: filter -> select (list/3D/map) -> cart** — sela_map_expanded_filter_sidebar, sela_map_expanded_available_spaces_list, sela_map_expanded_multi_select, sela_map_expanded_cart [INFERRED 0.85]
- **Browse-select-book ad space flow** — sela_venuehive_upgrade_filter_sidebar, sela_venuehive_upgrade_3d_venue_viewport, sela_venuehive_upgrade_ad_space_detail_card, sela_venuehive_upgrade_cart [INFERRED 0.85]

## Communities (32 total, 7 thin omitted)

### Community 0 - "Video Trailers"
Cohesion: 0.06
Nodes (74): HallsTrailerPage(), metadata, Bar(), Counter(), GRADIENT, HallCard(), HallsTrailerOverlay(), Logo() (+66 more)

### Community 1 - "3D Spot Meshes & Booking API"
Cohesion: 0.05
Nodes (61): @react-three/fiber, three, PATCH(), PATCH(), STATUSES, dynamic, FIELDS, GET() (+53 more)

### Community 2 - "Venue App UI Panels"
Cohesion: 0.06
Nodes (64): lucide-react@^0.544.0, lucide-react, Home(), CartDrawer(), CartDrawerProps, HallMapProps, PortalMesh(), SpotCard() (+56 more)

### Community 3 - "Blender Pipeline Scripts"
Cohesion: 0.05
Nodes (12): arrays(), reversed_loops(), add(), cast(), clearance(), count(), depth_score(), to_web() (+4 more)

### Community 4 - "Ad Surface Logo Fitting"
Cohesion: 0.09
Nodes (37): AdOverlay, Basis, basis(), centreOf(), dressAdSurface(), fitLogoUVs(), fitRect(), Hole (+29 more)

### Community 5 - "Camera Controls & Walking"
Cohesion: 0.16
Nodes (25): angleDiff(), findPortalId(), findSpotId(), findUserData(), isTyping(), moveOrbit(), OrbitRig(), Teleport (+17 more)

### Community 6 - "Catalog Build Scripts"
Cohesion: 0.08
Nodes (20): files, halls, META, spots, version, FIXES, groups, HALL_IDS (+12 more)

### Community 7 - "Dev Dependencies"
Cohesion: 0.15
Nodes (18): devDependencies, tailwindcss@^4, @tailwindcss/postcss@^4, @types/node@^20, @types/react@^19, @types/react-dom@^19, @types/three@^0.180.0, typescript@^5 (+10 more)

### Community 8 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 9 - "Admin Dashboard & Next Config"
Cohesion: 0.14
Nodes (10): nextConfig, next@16.3.5, next, AdminDashboard(), Stat(), STATUS_STYLES, AdminPage(), metadata (+2 more)

### Community 10 - "Hall Map"
Cohesion: 0.20
Nodes (15): BIG, Bounds, Box, cache, drawMap(), HallMap(), Legend(), loose() (+7 more)

### Community 11 - "Venue Lighting"
Cohesion: 0.22
Nodes (14): @react-three/postprocessing@^3.0.4, @react-three/postprocessing, applySplitEnv(), configureRenderer(), HorizonHaze(), isExterior(), makeHaze(), placeSun() (+6 more)

### Community 12 - "README Architecture Notes"
Cohesion: 0.15
Nodes (14): 3D scene with walk + orbit controls (src/components/venue), Admin dashboard (/admin, prices + booking requests), Admin login for /admin and admin API, API: spots / bookings / prices (src/app/api), Before going live checklist, JSON file storage (src/lib/db.ts, data/db.json), Online payment (Moyasar / Tap / Stripe) and email notifications, Plugging in the Blender model (+6 more)

### Community 13 - "Placeholder Demo Hall"
Cohesion: 0.15
Nodes (11): Booth, BOOTH, BoothMesh(), BOOTHS, BRAND_COLORS, HALL, makeFasciaTexture(), OBSTACLES (+3 more)

### Community 14 - "Trailer Player"
Cohesion: 0.21
Nodes (11): react-dom@19.2.8, react-dom, metadata, TrailerPage(), DURATION, playhead, nextFrame(), TrailerPlayer() (+3 more)

### Community 15 - "Camera Nav Pad"
Cohesion: 0.30
Nodes (10): clearNav(), NavAxis, NavInput, navInput, setNav(), Arrow(), Chevron(), Hold() (+2 more)

### Community 16 - "Runtime Dependencies"
Cohesion: 0.18
Nodes (11): dependencies, postprocessing@^6.37.8, react@19.2.8, @react-three/drei@^10.7.6, @react-three/fiber@^9.3.0, server-only@^0.0.1, three@^0.180.0, postprocessing (+3 more)

### Community 17 - "Map & Pad Screenshot"
Cohesion: 0.27
Nodes (11): 3D Exhibition Venue Viewport (Hall 1 with Sela-branded walls), Available Ad Spaces List (59, e.g. Left Screen 01 double-sided 4x2 m), Camera Control Pad (rotate, pan, zoom), Cart / Add to Cart, Dashboard Button, Explore / Walk Camera Mode Toggle, Ad Space Filter Sidebar (Location, Format, Zone), Hall Navigation Tabs (All halls / Hall 1-3) (+3 more)

### Community 18 - "Expanded Map Screenshot"
Cohesion: 0.24
Nodes (11): 3D Exhibition Hall Background View, Available Ad Spaces List (Mid Screen, Entrance Screens), On-screen Camera Control Pad, Cart and Add to Cart Flow, Explore / Walk Camera Modes, Ad Space Filter Sidebar (Location, Format, Zone), Hall 1 Expanded Floor Map Overlay (U-shaped plan), Hall Tabs Navigation (All halls / Hall 1-3) (+3 more)

### Community 19 - "Hall Collision World"
Cohesion: 0.24
Nodes (8): three-mesh-bvh@^0.9.1, three-mesh-bvh, WalkWorld, DOWN, HallModel(), HallModelProps, prepare(), setRoofVisible()

### Community 20 - "Venue Upgrade Screenshots"
Cohesion: 0.29
Nodes (10): 3D Exhibition Venue Viewport (sela-branded halls, aerial and interior views), Ad Space Detail Card (Hall, Location, Type, Size, Area, Material, Facing, Price), Available Ad Space List (e.g. H3-OUT-CY-GB-HOR codes, Center Screens), Cart / Add to Cart, Dashboard Button, Explore / Walk Camera Modes, Ad Space Filter Sidebar (Location / Format / Zone), Hall Tabs Navigation (All halls / Hall 1 / Hall 2 / Hall 3) (+2 more)

### Community 21 - "ESLint Config"
Cohesion: 0.33
Nodes (5): eslintConfig, eslint@^9, eslint-config-next@16.3.5, eslint, eslint-config-next

### Community 22 - "Facade Comparison Image"
Cohesion: 0.53
Nodes (6): A-Frame Entrance Gateway with Stairs, Facade Ad/Signage Panels (pink and blue placeholders), Blender File Hall 1 Front Facade, Facade Comparison (Blender vs Venue Hive), Sela Brand Signage, Venue Hive Website Facade Render

### Community 23 - "npm Scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, lint, start

### Community 24 - "Next.js Agent Rules"
Cohesion: 0.50
Nodes (4): next dev generate-agent-files.js, Next.js Agent Rules (This is NOT the Next.js you know), node_modules/next/dist/docs guides, CLAUDE.md @AGENTS.md include

## Knowledge Gaps
- **20 isolated node(s):** `node_modules/next/dist/docs guides`, `next dev generate-agent-files.js`, `CLAUDE.md @AGENTS.md include`, `Sela - Virtual Venue Ad Booking`, `Online payment (Moyasar / Tap / Stripe) and email notifications` (+15 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 201 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `3D Spot Meshes & Booking API` to `Video Trailers`, `Venue App UI Panels`, `Ad Surface Logo Fitting`, `Camera Controls & Walking`, `Dev Dependencies`, `Hall Map`, `Venue Lighting`, `Placeholder Demo Hall`, `Runtime Dependencies`, `Hall Collision World`?**
  _High betweenness centrality (0.102) - this node is a cross-community bridge._
- **What connects `node_modules/next/dist/docs guides`, `next dev generate-agent-files.js`, `CLAUDE.md @AGENTS.md include` to the rest of the system?**
  _20 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Video Trailers` be split into smaller, more focused modules?**
  _Cohesion score 0.05994710549515134 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Runtime Dependencies` to `Video Trailers`, `3D Spot Meshes & Booking API`, `Venue App UI Panels`, `Ad Surface Logo Fitting`, `Camera Controls & Walking`, `Dev Dependencies`, `Admin Dashboard & Next Config`, `Hall Map`, `Venue Lighting`, `Placeholder Demo Hall`, `Trailer Player`, `Camera Nav Pad`, `Hall Collision World`?**
  _High betweenness centrality (0.089) - this node is a cross-community bridge._
- **Should `3D Spot Meshes & Booking API` be split into smaller, more focused modules?**
  _Cohesion score 0.05194805194805195 - nodes in this community are weakly interconnected._
- **Why does `next` connect `Admin Dashboard & Next Config` to `Video Trailers`, `Venue App UI Panels`, `Trailer Player`, `Dev Dependencies`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Should `Venue App UI Panels` be split into smaller, more focused modules?**
  _Cohesion score 0.05964912280701754 - nodes in this community are weakly interconnected._