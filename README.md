# Ganesh Fine Art

Vector graphics design suite by **Ganesh Raykar** — one codebase, three targets:
browser, Windows `.exe` (Electron) and Android `.apk` (Capacitor).

## Tools
Select/transform (resize, rotate, flip), Rectangle (rounded), Ellipse, Polygon, Star, Line, Pen (Bezier-smooth curves), Freehand, Text (any font incl. Devanagari), Eyedropper, Eraser, Pan/Zoom (pinch on touch).
**Node editing (N):** drag nodes and Bezier handles, double-click a path to add a node, double-click a node to delete, marquee-select nodes, cusp / smooth / symmetric nodes, line<->curve segments, open/close path, Convert to Curves (Ctrl+Q) for rectangles, ellipses, polygons and freehand paths.
**Shaping:** Weld, Trim, Intersect, Exclude, Front-minus-Back, Back-minus-Front, Combine (Ctrl+L), Break Apart (Ctrl+K) - results are editable curves with holes.
**Blend:** interpolates position, size, rotation, fill, outline and opacity between two objects in N steps; different shapes morph into each other.
**CMYK:** C/M/Y/K percentage inputs for fill and outline colours.
Fill / gradient / outline / dash / opacity, group & ungroup, layers (show/hide/lock), z-order, align & distribute, grid & snap, page presets, undo/redo, copy/paste, autosave, image import.

## Export
PNG, JPEG, WebP, AVIF (where the device supports it, otherwise PNG), BMP, ICO, SVG, PDF, **TIFF (CMYK)**, **PDF (CMYK)**, and the native `.gfa` project file.
CMYK conversion is the standard device-independent formula (no ICC profile), and CMYK files hold the artwork as a CMYK image, not vector.
PDF is true vector in the Windows app; in browser/Android it is a high-resolution (3x) image PDF.

## Build (GitHub Actions)
1. Create a GitHub repo and push this folder to `main`.
2. Actions → "Build Windows EXE and Android APK" runs automatically. Download the installer/portable `.exe` and `Ganesh-Fine-Art.apk` from the run's Artifacts.
3. Tag a release (`git tag v1.0.0 && git push --tags`) to publish both files on the Releases page.

## Build locally
```
npm install
npm start                 # run desktop app
npm run dist:win          # on Windows: builds .exe into dist/
npx cap add android && npx capacitor-assets generate --android && npx cap sync android
cd android && ./gradlew assembleDebug   # APK in android/app/build/outputs/apk/debug
```
Logo sources are in `assets/` (`logo.svg` is the master; PNGs generated from it).
