# Bignal CSS Glass Tuner (`glass-optics-lab`)

Standalone lightweight pure-CSS tuner for Bignal's 3-tier z-elevation glassmorphism tokens (`body-signal/src/index.css`).

- Controls only the 4 core CSS properties (Blur, Surface Opacity, 3D Slab Rim Thickness, Elevation Shadow) + Ambient Orb strength.
- Zero runtime `<style>`/`<svg>` injection, zero `backdrop-filter: url(#...)`, real-time WCAG AA contrast indicator.
- Local dev loopback button (`/__lab/apply-css`) updates only the `/* @glass-tokens:start..end */` marker block in `body-signal/src/index.css`.

```bash
npm run dev    # http://127.0.0.1:5174
npm run test
npm run build
```
