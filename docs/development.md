# OpenSwitch development and troubleshooting

[User guide](../README.md) · [Build an installer and publish the site](publishing.md)

A native Windows desktop application written in Rust and TypeScript. Tauri hosts a local React frontend with shadcn/ui components and Outfit. The app bundles Outfit and Geist locally and uses system fonts for additional scripts.

## Manual testing on Windows

After a local build, double-click **OpenSwitch.cmd** in the repository root. It starts the existing debug build without a development server. The launcher keeps profiles, temporary files and the embedded browser data under `.local` on this drive. Opening the executable directly uses the Windows default locations instead.

1. Open **Applications** to check detected installations. Choose **New profile** under **Profiles**, select an installed app and review the executable.
2. Create two profiles with different names. Start both, stop the first and check that the second stays open.
3. Close the window and reopen it from the system tray. Use **Quit OpenSwitch** to stop all managed profiles and exit. Save any open work first.

If you launch OpenSwitch twice, **Close this window** leaves the first copy and its profiles running. **Quit other copy** stops its managed profiles and opens the workspace in the new window. Save your work first. If the first copy is an older build, quit it from the system tray and the new window will continue automatically.

### Applications and profile details

**Applications** lists detected installations. For Antigravity, Kimi Code and ZCode, OpenSwitch checks standard installation folders, Windows App Paths and registered installer locations. If both Antigravity Desktop and Antigravity IDE are installed, select the executable you want when creating the profile. Use **Browse** for portable copies.

In **Profiles**, click an application heading to collapse or expand all its profiles. Select a profile to open the details panel and use **×** to close it. **Additional info** shows the executable path and its approval status. If the file changed or is unavailable, choose **Review** on the stopped profile and check the executable before approving it.

To update a stopped profile, choose **Edit**. Switch between **Profile details**, **Application**, **Environment variables**, and **Network** in the sidebar. Your edits stay in the window as you switch tabs. Choose **Save** to keep the profile stopped or **Save & Launch** to start it with the new settings.

When no profiles are running, **Overview** shows the last profile you started that still exists in your recent activity. Select **Last opened** to start it again. If its executable has changed or is missing, the shortcut opens **Review**.

### System tray

Right-click the tray icon to create or start a profile. **Start** keeps the manager in the tray. **Running profiles** shows active profiles and their monitored usage. Select one to see its details, or use **Stop** to choose a profile and confirm before stopping it. The menu hides groups with no available profiles.

Toggle **Do not disturb** to silence reset alerts. Change the usage periods and profile name visibility in **Settings**.

### Separate ChatGPT accounts

For the Windows ChatGPT desktop app detected as **Codex** (`ChatGPT.exe`), create one OpenSwitch profile per account. Start each from OpenSwitch and sign in to the intended account. If the sign-in page remembers another account, choose a different account there. Opening ChatGPT from the Start menu uses the regular Windows session.

OpenSwitch keeps each profile's account files in `home\.codex` and browser data in `user-data`. If a profile previously showed the regular session, it may ask you to sign in once after the fix. Existing private logins are retained. If Windows cannot start ChatGPT with standard permissions, quit OpenSwitch and reopen it without **Run as administrator**.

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

The suite starts two profiles per application in separate Windows jobs and checks for user data in both folders. It stops the first profile, verifies the second process survived, stops it and requests deletion of both test profiles. The Chrome test also exercises same-origin local storage and reloads in two desktop browsers started minimized. The tests use no account credentials and do not cover authenticated provider workflows. The Antigravity adapter checks for the bundled language server on Desktop and uses a separate extensions directory for each IDE profile.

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
