# Atma Jaya BSD – 3D Modeling Reference Pack

Version: 1.0  
Prepared: 13 December 2026  
Scope: Whole campus (campus-scale), high-detail exterior with selected public interiors  
Target: Web (Three.js / React Three Fiber), GLB/glTF

## Contents
- `references/source_register.csv` – source register with URLs, use and reliability notes.
- `references/visual_reference_board.md` – official links, map links, image/video discovery links.
- `references/visual_capture_shotlist.csv` – required views and evidence capture checklist.
- `modeling/building_inventory.csv` – documented building inventory and unknown dimensions.
- `modeling/coordinate_reference.json` – campus-level coordinate references and local coordinate convention.
- `modeling/web_3d_modeling_spec.md` – scene structure, modeling rules, confidence tags and web delivery.

## Confirmed baseline from 2024 sustainability report
- Campus land area: 200,000 m².
- Reported open space: 188,609 m² (94.30%).
- Building A: 8 floors, 30,875 m² gross floor area.
- Dormitory: 3 floors, 3,168 m² gross floor area.
- Sports hall: 2,268 m² gross floor area.
- Clinic: 206 m² gross floor area.
- Total listed building area: 36,517 m².

These are reported figures, not measured building footprints. The report's Figure 2 is identified as the BSD campus site plan and Figure 3 as buildings in the BSD campus area. The report should be acquired in its official high-resolution form for accurate tracing.

## Known conflicts / unresolved data
1. Dormitory floor count: 2024 report inventory says 3 floors; official Atma Jaya student-life page describes a 4-floor dormitory. Verify current as-built building.
2. Early campus-development descriptions refer to two 8-storey main blocks, while the 2024 inventory lists Building A as one 8-floor entry. Reconcile physical massing on site.
3. Campus coordinate in report (6°19'07.2"S, 106°39'01.2"E) differs from Mapcarta/OSM feature coordinate (-6.32022, 106.64991). They are campus-level references, not building origins. Georeference against orthophoto/site plan.
4. Exact footprints, dimensions, facade modules, floor-to-floor heights, roof elevations, basement geometry, road widths, lake outline and building-by-building positions are not established by this pack.

## Modeling policy
Do not invent precise dimensions. Tag every modeled feature as VERIFIED, OBSERVED, ESTIMATED or UNKNOWN. Keep estimated geometry editable and document assumptions.

## First production task
Acquire the official 2024 report PDF at original resolution and extract Figure 2 (site plan) and Figure 3 (building diagram). Then capture current aerial + four elevations for each major building. Fill empty coordinate/footprint columns in `building_inventory.csv` only after tracing or measurement.

## Use and licensing
This pack contains factual notes and links, not a redistribution of university drawings or third-party photographs. Check copyright, permissions and drone restrictions before reproducing imagery or collecting aerial data.
