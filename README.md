# HAILTIGHT — roofing concept (Dallas–Fort Worth)

A concept site for a fictional North Texas roofing company. Not a real business.

- **Trace** your roof on a real Esri satellite photo of a Plano, TX block (z19, 6×6 tiles).
- **Shape**: the outline becomes a 3D house with a hip roof (pitch 3/12–12/12, one or two stories); area, squares and facets are measured from the geometry.
- **Material**: five roofs with procedural textures; the new roof sweeps on from eave to ridge.
- **Storm test**: instanced hailstones from pea to baseball, impacts checked against each roof facet, dents and cracks left where the stone beats the material's rating, synthesized hail and thunder.
- **Heat**: thermal-camera view of the block on July 15, sun position for Plano, roof temperature from solar reflectance.
- Line-by-line **quote** with financing and an insurance-deductible view; **drone inspection** booking (nothing is sent).

EN / ES. Vanilla HTML/CSS/JS + Three.js 0.170 (unpkg import map). Photos generated with ChatGPT.

Run locally: `python -m http.server 8799` and open http://127.0.0.1:8799/ (`?demo=sample` traces the sample roof).

Satellite imagery: Esri, Maxar, Earthstar Geographics.
