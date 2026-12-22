# OpenSwitch

A native Windows desktop application written in Rust and TypeScript. Tauri hosts a local React frontend with shadcn/ui components and Geist. All fonts and UI assets are bundled.

## Manual testing on Windows

After a local build, double-click **OpenSwitch.cmd** in the repository root. It starts the existing debug build without a development server. The launcher keeps profiles, temporary files and the embedded browser data under `.local` on this drive. Opening the executable directly uses the Windows default locations instead.

1. Open **Applications** to check detected installations. Choose **New profile** under **Profiles**, select an installed app and review the executable.
2. Create two profiles with different names. Start both, stop the first and check that the second stays open.
3. Close the window and reopen it from the system tray. Use **Quit OpenSwitch** to stop all managed profiles and exit. Save any open work first.

## Local development

Install Bun, stable Rust, the Windows linker for the selected toolchain and WebView2. The Windows GNU path uses MSYS2 UCRT64 and Windows GNU Rust. The default toolchain can also be MSVC on a build machine with Visual C++ tools and the Windows SDK.

Run these commands from the repository root in PowerShell.

```powershell
.\tools\dev.ps1 setup
.\tools\dev.ps1 test
.\tools\dev.ps1 dev
```

The helper sets temporary paths, the Bun install cache, Cargo home, the Cargo target directory, WebView2 storage and development data under `.local`. Run `.\tools\dev.ps1 build` to create `.local\target\debug\openswitch.exe`. Run `.\tools\dev.ps1 check` for the noninteractive checks. The full test suite needs a Windows desktop and Edge. One Cargo job is used to limit peak memory. The system manages its own paging file separately.

## Verification

- TypeScript strict checking and production frontend bundling run first.
- Rust formatting, native compilation and tests run against the checked-in lockfile.
- Bun unit tests validate client rules and configuration.
- Playwright runs against the built frontend using Edge in a temporary context.
- A synthetic process tree writes three process IDs under a generated fixture directory and exits on a marker. The native smoke test launches only this project's executable with an isolated WebView2 directory and checks a real IPC round trip.
- CI uses a Windows runner. Development data and test output are excluded from Git.

## Live application checks

Run `tools/test-apps.ps1` after setup. Supply an absolute executable path or the word `discover` per application. Only the requested applications are opened. Each application can contact its own services during startup. Run the tests on a disposable account if you need a clean Windows environment.

```powershell
.\tools\test-apps.ps1 -Chrome discover -Codex discover -Claude discover -ZCode discover -KimiCode discover -Antigravity discover
```

The suite starts two profiles per application in separate Windows jobs and checks for user data in both folders. It stops the first profile, verifies the second process survived, stops it and requests deletion of both test profiles. The Chrome test also exercises same-origin local storage and reloads in two desktop browsers started minimized. The tests use no account credentials and do not cover authenticated provider workflows. The Antigravity adapter targets the desktop application with the bundled language server.

Ordinary tests use locally compiled process trees for all six launch recipes. Live tests are explicitly marked as ignored in that suite.

## Browser pairing

Give the source profile and one desktop Chrome profile the same name and network route. Start both. Select the source and choose **Open link in Chrome**. Cooperating tools can also invoke the profile’s `BROWSER` executable with a single HTTP or HTTPS address. The manager must be running. It checks membership in the source Windows job and refuses an ambiguous match, a changed executable or an inactive route. Windows default browser settings are unchanged.

Chrome may store the URL in history. The operating system can expose command line arguments to tools with sufficient access. OpenSwitch does not write link text to the activity log. A successful handoff means Chrome accepted the request. It does not verify completion of a sign-in.

## Usage monitoring

After starting a Codex profile and signing in there, choose **Monitor usage**. Verify the local helper path and fingerprint before approving. OpenSwitch requests the remaining allowance every minute for that run. Disable monitoring in the profile inspector. A new run requires approval again. The tray period, displayed name length, sound and Do not disturb options are under **Settings**. Readings stay in memory. Claude usage has no live provider configured.

To check the signed-out response using a detected Codex installation, run the following in the same PowerShell session after the development checks have set the build paths.

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml -j1 --test usage -- --ignored
```

## Git workflow

Start a branch from main for each feature. Keep implementation and tests together. Run the full verification suite before merging with `git merge --no-ff`. No upstream repository is required.
