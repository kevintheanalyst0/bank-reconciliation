# Vendored libraries

Copied into the repo on purpose: pages never load code from a CDN at runtime (ADR-007). Both are Apache-2.0;
their license files sit next to the code. Update only with Kevin's approval.

| Library | Version | Source | File | SHA-256 |
|---|---|---|---|---|
| Apache ECharts | 6.1.0 | `npm pack echarts@6.1.0` (npm registry) | `echarts/echarts.min.js` | `b66b25aeb4df84e33199dc21694014d336d222cbd9deb0e5a7c14bd6aa0d0fd0` |
| SheetJS Community Edition | 0.20.3 | `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (official; the npm copy is stale at 0.18.5) | `sheetjs/xlsx.full.min.js` | `cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41` |

`vendor/package.json` marks this folder as CommonJS so Node tests can `require` the UMD builds.
