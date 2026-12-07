# Visual diff and generated-asset acceptance policy

The visual-docs workflow emits a per-run HTML gallery and JSON report. Each changed raster/vector image includes before/after renders, a red pixel heatmap, an annotated overlay with connected-region bounding boxes, SHA-256 hashes, dimensions and changed-pixel counts/ratios. The report records source SHA, baseline SHA, workflow ref, browser and viewport provenance.

## Decisions
- GREEN: complete expected inventory and byte-identical image output only.
- AMBER: changed/new image, changed dimensions or any uncertain visual state. Human review.
- RED: missing expected image, malformed image, failed capture/journey, unexpected path/mode, invalid provenance, or failed CI/security check.

Pixel metrics and bounding boxes are review evidence, not semantic approval. No small-diff threshold may auto-approve text, data, control, component or layout changes. A per-repo rendering-noise budget may be considered only after repeated identical captures in a pinned Docker environment and stable DOM/journey assertions.

## Security
Capture runs repository code with contents:read only and checkout persist-credentials:false. It uploads the generated patch and visual evidence as artifacts. A separate trusted job validates and applies only the generated-output allowlist. It does not execute repository code or artifact content. Validate both old and new file modes, patch size, and paths before opening the PR.

Only GREEN generated-only PRs may enable GitHub auto-merge after required branch protection, CI, risk-guard and security checks pass. Never bypass branch protection.
