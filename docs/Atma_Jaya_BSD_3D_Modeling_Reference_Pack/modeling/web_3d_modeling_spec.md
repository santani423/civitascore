# Web 3D Modeling Specification

## Target
High-detail campus-scale model for browser rendering using Blender authoring + glTF/GLB delivery + Three.js / React Three Fiber.

## Coordinate convention
- Metric units; 1 Blender unit = 1 meter.
- Local X = east, Y = north, Z = up.
- Establish origin only after site plan/orthophoto georeferencing.
- Keep geospatial coordinates and local scene coordinates in separate metadata.

## Scene hierarchy
CampusRoot/
  Terrain/
  Roads/
  PedestrianNetwork/
  Parking/
  Water/
  Landscape/
  Buildings/
    Building_A/
      Basement/
      Floor_00 ... Floor_08/
      Facade/
      Roof/
      Interiors_Public/
    Dormitory/
    Sports_Hall/
    Clinic/
  SiteFurniture/
  Signage/

## Modeling rules
- Separate each building as its own GLB or named root collection.
- Use modular facade bays and repeated window modules.
- Use instancing for trees, bollards, lights, chairs and repeated props.
- Model silhouettes and rooflines before small facade details.
- Use trim sheets / atlases for repeated facade materials.
- Keep public-facing interiors selectively modeled; avoid fully furnishing unseen rooms.
- Store source evidence and confidence metadata per asset.

## Evidence confidence tags
- VERIFIED: explicitly documented dimensions or facts.
- OBSERVED: visible in dated photo/video, but not dimensionally measured.
- ESTIMATED: inferred dimensions/proportions; must be validated.
- UNKNOWN: do not fabricate; leave placeholder or request evidence.

## Web delivery
- GLB/glTF; PBR materials.
- KTX2 textures where supported.
- Meshopt or Draco compression; test target browsers/devices.
- LOD0 close-up, LOD1 medium, LOD2 campus overview; billboard/impostor only for distant vegetation if needed.
- Progressive loading by campus zone/building.
- Use instancing and frustum culling.
- Avoid one giant mesh for the entire campus.
- Provide collision proxies separately from render meshes.
- Test mobile GPU memory and draw-call budget early.

## Suggested quality gates
1. Site plan alignment and building footprints approved.
2. Building massing checked against aerial and four elevations.
3. Height/floor count checked against current evidence.
4. Material palette checked against recent photographs.
5. GLB visual regression checked in target browser.
6. Mobile performance profiled on representative Android device.
