"""Build the files of mes.fm/911-3d (2026-12-20, /edits bab03e8c099b) from the owner's 3D model files.

Source: OneDrive "MES 911Truth/3D Model/LiDAR/Trade Files.zip" (unzip "Munson3D prints/*" and "Updated3DModelFromLiDAR/*" into
~/.cache/mes-911-3d/raw/Trade Files/) and the print photos in "3D Model/LiDAR/MES Model/All Angles" (= tinyurl.com/WTC3D).
Six STL models: two "before" (beforeclip.stl 2018, Munson 3D "Before Monochromatic" 2016) and four "after" (AfterBase.stl 2017,
Munson 3D "After Monochromatic" 2016, WTCZoom.stl + FullCoverage.stl made from the October 1, 2001 LiDAR in 2024).
The original STLs (up to 292 MB) are not in the repo.

Steps (scripts in 911_3d_src/, venv: python3 -m venv ~/.cache/mes-911-3d/venv; pip install numpy trimesh fast-simplification pillow matplotlib;
gltfpack 1.3.0 from npm, path set in build.py):
  1. prep.py               STL -> merged vertex / face arrays (~/.cache/mes-911-3d/out)
  2. reg.py <ids>          coarse registration of each model into beforeclip's frame (building-footprint masks, FFT cross-correlation,
                           scale / rotation search); refine.py <ids> = finer search + overlay pictures. Result kept in
                           911_3d_src/registration.json (copy it to out/final_lidar-zoom.json to rebuild without registering again).
  3. build.py [ids]        metres (scale from the Twin Towers' 63.4 m width), ground = 0, origin between the towers; web GLB
                           (decimated, gltfpack -cc meshopt) -> mes.fm/911-3d/models/, print 3MF (+ STL for the small ones, 200 mm
                           across, a before / after pair shares one scale) -> mes.fm/911-3d/print/. Update pr / tris / scale in
                           tool_apps_src/911-3d/lib.js from its output, then node tool_apps_src/911-3d-tests.js.
  4. photos.py, art.py     photos -> mes.fm/911-3d/photos/pNN.jpg + -t.jpg (EXIF dropped); logo / share / hub tile.
Then build_tool_apps.py --only=911-3d --apply.
"""
import sys
print(__doc__); sys.exit(0)
