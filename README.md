# OpenSwitch

A native Windows desktop application written in Rust and TypeScript. Tauri hosts a local React frontend with shadcn/ui components and Geist. All fonts and UI assets are bundled.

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

## Git workflow

Start a branch from main for each feature. Keep implementation and tests together. Run the full verification suite before merging with `git merge --no-ff`. No upstream repository is required.
