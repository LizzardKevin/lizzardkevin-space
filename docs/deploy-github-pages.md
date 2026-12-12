# GitHub Pages deployment prep

This repo is prepared for a GitHub Project Pages deployment at:

```text
https://lizzardkevin.github.io/lizzardkevin-space/
```

This is the safest default for the existing repository name `lizzardkevin-space`. A future user-site deployment at `https://lizzardkevin.github.io/` would need a root-hosted repo named `lizzardkevin.github.io` or a separate publishing strategy, and should use Vite base `/` instead of `/lizzardkevin-space/`.

## Local build check

```bash
npm run verify:quick
npm run build:github-pages:chunks
```

`build:github-pages` runs the Vite build with `--base=/lizzardkevin-space/`, then prepares `apps/web/dist` for Pages by:

- copying `index.html` to `404.html` for SPA fallback behavior;
- writing `.nojekyll`;
- checking that built CSS does not keep root `/fonts/` URLs.

`apps/web/dist` remains a build artifact and should not be committed for the GitHub Actions strategy.

## GitHub setup

After this branch is reviewed and merged, configure the repository in GitHub:

1. Go to `Settings > Pages`.
2. Set `Build and deployment > Source` to `GitHub Actions`.
3. Push `main` or run the `Deploy GitHub Pages` workflow manually.

The workflow at `.github/workflows/github-pages.yml` installs dependencies, runs `npm run verify:quick`, builds with the Project Pages base path, uploads `apps/web/dist`, and deploys through GitHub Pages. It does not use a `gh-pages` branch and does not commit `dist`.

## Path strategy

Runtime public assets must pass through `publicAssetUrl()` before they are used in fetches, GLB loaders, image tags, or audio players. Default local and Cloudflare builds keep root-hosted paths such as `/models/space_main.glb`; the GitHub Pages build compiles `import.meta.env.BASE_URL` to `/lizzardkevin-space/`, so runtime URLs become `/lizzardkevin-space/models/space_main.glb`.

The JSON files in `apps/web/public/exhibits` intentionally keep root-style paths. The app normalizes those URLs after loading the manifest, which keeps content editing simple while supporting Project Pages.

## Asset size notes

The [asset inventory](performance/space-asset-inventory.json) records the current public, packaged and initial-load sizes. Production builds pack the gallery and its model buffers losslessly. The [public asset policy](../apps/web/vite.public-assets.ts) keeps the source GLBs, model reports and unlinked lunar analysis PDF in the repository for editing.

The printing gallery uses a short assembly loop. Opening the project gives access to the full 131.44-second film. The original silent master stays in the artist’s source archive.

GitHub Pages has a soft bandwidth limit and no custom edge caching controls. Cloudflare Pages is better for heavier media, cache rules, redirects, and future custom headers. GitHub Pages is simpler for a github.io portfolio mirror.

## Final choices before publishing

- Confirm whether the first live target is Project Pages (`/lizzardkevin-space/`) or a user site root (`/`).
- Confirm whether GitHub Actions deployment is preferred over a `gh-pages` branch.
- If repository or clone size also needs reduction, decide separately how to retain regeneration sources outside the tracked repository without breaking the asset pipeline.
