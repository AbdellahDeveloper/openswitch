# Publishing OpenSwitch

The source checkout includes a static website and two independent GitHub Actions workflows. The site never includes the installer, development profiles, tests or private app data. The installer workflow creates a downloadable build artifact for a maintainer to attach to a release.

## Windows x64 release

Use the [Windows build prerequisites](development.md#local-development). From the repository root, run the following in PowerShell.

```powershell
.\tools\release.ps1
```

This installs locked frontend dependencies, verifies the pinned Xray archive, runs the optimized Tauri build with the Cargo lockfile, then stages both files in the ignored `release\` folder. The default build cache is `.local\target`. To put the Rust build on a different drive, supply `-TargetDirectory C:\Build\OpenSwitch`. For a memory-constrained PC, add `-Jobs 1`.

Alternatively, choose **Actions → Windows installer → Run workflow** and download the resulting `OpenSwitch-Windows-x64` artifact. Extract the ZIP before publishing.

1. Keep the versions in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` aligned. Refresh the lockfile when changing the crate version. Run the [test suite](development.md#verification).
2. Check installation, first launch and removal on a clean x64 Windows account. Verify that **Applications** detects your apps and that tray restore and quit work. A real sign-in requires a test account.
3. The default package has no code-signing certificate. If you sign the installer separately, generate the checksum again **after signing**. A checksum does not establish publisher identity.
4. Create a GitHub release for the tested commit. Attach `OpenSwitch_<version>_x64-setup.exe` and the matching `.exe.sha256` to the same release. Include the supported architecture, signing status and any known issues in the release notes. The website links to the repository’s Releases page, including when only prereleases exist.

## Documentation and screenshots

Use Node.js 22 or newer, Bun and the checked-in lockfile. The website is static HTML with local assets and a small script for the product tour.

```powershell
bun install --frozen-lockfile
bun run docs:write
bun run docs:check
bun run site:build
bun run site:check
bun run site:preview
```

- `README.md` is the main guide. Only its language list is generated. The other files are `docs/readme/README.<code>.md`, including an English quick guide.
- The language registry and interface strings come from `src/locales`. Each line in `docs/guides.txt` contains a locale code, title, installation instructions, second-account example and tray behavior, separated by vertical bars. Update those sources and rerun `bun run docs:write`. Commit regenerated Markdown alongside the change.
- The homepage template, CSS, tour and captures live in `docs/site`. To refresh the images on Windows with Edge and PowerShell installed, run `bun run docs:capture`. Playwright uses synthetic profiles and simulated desktop responses. Review the images before committing.
- `tools/site.mjs` builds the site under `.local/site`. The preview command mounts that directory at `/openswitch/` by default, or the path from `SITE_URL`. Open the printed loopback URL including its path. The preview returns 404 for missing assets.
- Run `bun run site:test` with Edge installed to verify both players, captions, byte ranges, navigation, responsive layout and localized pages at the GitHub project path.

### One-minute trailer

The homepage and README use `docs/site/media/trailer-poster.jpg`. Run `node tools/trailer-poster.mjs` with Edge to rebuild it from the title frame at 5.95 seconds. Check the frame and the six icons when changing the cut. The poster is a static asset, so Pages needs no video renderer.

Include the final `docs/showcase/Introducing-OpenSwitch.mp4`, its `docs/showcase/youtube/English.srt` captions and the poster in the website revision. The site build copies the master once and converts the English captions into WebVTT and an HTML transcript. It leaves the rest of the showcase directory out of the site. Check the duration, sound cues, file size label and transcript against any replacement master.

Once the trailer is public, set the Pages workflow's repository variable `TRAILER_UPLOAD_DATE` to the verified first public date in `YYYY-MM-DD` format and rebuild. For a local check use the environment variable of the same name. An unset date is omitted from the trailer schema. Do not use the build date. The separate setup tour retains its own metadata.

### Rebuild the tour

The checked-in video works without any media tooling on the Pages runner. To recreate it locally, use an x64 Windows machine with Chrome installed. Run these from the root after installing the development dependencies.

```powershell
bun run build
bun run site:build
npm install --prefix .local/tour-tools --ignore-scripts --no-fund --no-audit @ffmpeg-installer/win32-x64@4.1.0 @napi-rs/canvas@0.1.80
node tools/tour/capture.mjs
node tools/tour/render.mjs
bun run site:test
```

The 44-second silent tour uses the production OpenSwitch frontend with sample Codex profiles and a simulated desktop bridge. The renderer composites the app previews, adds camera moves and captions, then exports the MP4, WebM and poster. The language sequence includes a search for Japanese, four close-ups and a 90-frame pass through all 56 locale options. The on-screen count of 54 groups regional versions of Portuguese and Traditional Chinese while keeping Simplified Chinese separate.

The video and site reuse a sample screen for each app under different profile labels. The previews come from the public [Codex](https://openai.com/codex/), [Claude Code](https://claude.com/product/claude-code), [Antigravity](https://antigravity.google/docs/overview/), [Kimi Code](https://www.kimi.com/en/help/kimi-code/desktop-interface-and-sessions) and [ZCode](https://zcode.z.ai/en) product demos. Some use macOS window controls. Chrome uses local example start pages. The third-party interfaces and marks belong to their respective owners. Check usage permissions before redistributing these assets.

## GitHub Pages

1. Push to the intended GitHub repository. The desktop app and README currently use `AbdellahDeveloper/openswitch`. If the repository name differs, update the README, `tools/guides.mjs`, `tools/site.mjs` defaults, capture example and the native repository link, then regenerate the localized files.
2. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
3. Run **Actions → GitHub Pages → Run workflow** on `main`. Later pushes to `main` affecting website inputs trigger the workflow. Only `.local/site` is uploaded. The workflow uses the Pages base URL and repository slug for links, social previews, canonical URLs, language alternates and the sitemap.
4. Check the deployment URL in the completed run. Open a localized guide, test its language switcher, follow the download link and check `sitemap.xml`. Submit that sitemap to your search console after verifying the property. For a project site, crawlers use the host’s root `/robots.txt`. A copy under the project path cannot override the host’s policy.

For a local test of a different canonical origin or custom domain, set `$env:SITE_URL` to the absolute public site URL including its project path before running `bun run site:build`. See [GitHub’s custom Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
