<p align="center">
  <img src="public/mark.svg" width="82" height="82" alt="">
</p>

<h1 align="center">OpenSwitch</h1>

<p align="center">
  <strong>Run multiple accounts side by side on Windows.</strong><br>
  OpenSwitch is an open-source profile manager for Windows x64. Keep sign-ins, app data and settings separate.
</p>

<p align="center">
  <a href="https://github.com/AbdellahDeveloper/openswitch/releases"><strong>Download for Windows x64</strong></a> ·
  <a href="https://abdellahdeveloper.github.io/openswitch/">Website</a> ·
  <a href="#your-first-two-profiles">Quick start</a> ·
  <a href="#languages">56 localized guides</a> ·
  <a href="docs/development.md">Developer guide</a>
</p>

[![Watch Introducing OpenSwitch — six Windows apps and separate profiles in one minute](docs/site/media/trailer-poster.jpg)](https://abdellahdeveloper.github.io/openswitch/#trailer)

[Watch the 60-second trailer](https://abdellahdeveloper.github.io/openswitch/#trailer) · [Direct MP4](https://abdellahdeveloper.github.io/openswitch/media/introducing-openswitch.mp4) · [44-second setup tour](https://abdellahdeveloper.github.io/openswitch/#tour)

OpenSwitch is a desktop profile manager for **Codex, Claude, Google Chrome, Google Antigravity, Kimi Code and ZCode**. Use one installation of each app. Open a work account, start a personal one beside it, and stop either session independently from the Windows tray.

## Install

1. Use an **x64 Windows PC** with the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Install the desktop apps you want to manage separately.
2. Open [GitHub Releases](https://github.com/AbdellahDeveloper/openswitch/releases). Under **Assets**, download the file ending in `_x64-setup.exe`. If no release has been posted yet, [build from source](#build-from-source).
3. Run the installer and launch **OpenSwitch** with your normal Windows permissions. Change the display language or theme in **Settings → Appearance**.

<details>
<summary>Check a downloaded installer against its published SHA-256</summary>

Download the matching `.sha256` file to the same directory. From that folder in PowerShell, adjust the version to match your download.

```powershell
$file = 'OpenSwitch_0.1.0_x64-setup.exe'
(Get-FileHash -Algorithm SHA256 $file).Hash -eq ((Get-Content "$file.sha256" -Raw) -split '\s+')[0]
```

Expect `True`. A checksum verifies that the files match. The current local build has no publisher signature.

</details>

## Your first two profiles

Say you use one Codex account at work and another at home.

1. Open **Applications** and select **Add profile** under **Codex**. You can also use **Profiles → New profile**. Check the executable before continuing.
2. Name the profile **Work**, pick a color and leave **Network** on **System default**. Review the details, choose **Create profile**, then **Start**.
3. Sign in inside the app. Repeat with a profile named **Personal** and your second account. If the sign-in page suggests the previous account, choose a different one there.
4. Leave both open. After saving your work, select **Stop** beside one profile. The other keeps running.

![Creating and launching a Codex profile named Freelance in OpenSwitch](docs/site/media/setup.gif)

[View the sample workspace](docs/site/media/profiles.png) · [View the app picker](docs/site/media/apps.png) · [View profile details](docs/site/media/create.png)

**Already signed in through the Start menu?** Windows may show the ChatGPT executable (`ChatGPT.exe`) as **Codex** in OpenSwitch. Start the profile from OpenSwitch to use its `home\.codex` account files and `user-data` folder. The Start menu opens the regular Windows session.

**Skydive in Microsoft Store Codex** needs Windows package identity. Keep the installed `ChatGPT.exe` selected. OpenSwitch uses the package’s `chatgpt-desktop.exe` execution alias and checks that it starts the approved executable. If the alias is unavailable, check **App execution aliases** in Windows Settings. Restart the profile after updating OpenSwitch.

Store Codex uses your Windows `USERPROFILE` to find the registered Skydive launcher. Windows known folders and Start menu shortcuts can therefore be shared. OpenSwitch still gives each profile its own `HOME`, `CODEX_HOME`, `APPDATA`, `LOCALAPPDATA` and Electron user data.

## Supported apps

| App | What you can do |
| --- | --- |
| <img src="public/apps/Codex.png" width="22" alt=""> **Codex** | Keep separate account homes. Monitor remaining allowance for a signed-in profile. |
| <img src="public/apps/Claude.png" width="22" alt=""> **Claude** | Run desktop profiles with separate user data. Live usage monitoring is unavailable. |
| <img src="public/apps/Chrome.png" width="22" alt=""> **Google Chrome** | Keep browser storage separate and send links to a matching profile. |
| <img src="public/apps/Antigravity.png" width="22" alt=""> **Google Antigravity** | Choose Desktop or IDE if both are installed. IDE profiles get separate extension folders. |
| <img src="public/apps/KimiCode.png" width="22" alt=""> **Kimi Code** | Use a separate Kimi Code home and environment for each project. |
| <img src="public/apps/ZCode.png" width="22" alt=""> **ZCode** | Keep desktop user data and session directories separate. |

OpenSwitch checks common install locations, Windows App Paths and registered installer locations for Antigravity, Kimi Code and ZCode. Use **Browse** for portable copies. [See tested versions and verification scope](docs/verification.md).

## Everyday workflows

### Open links in the right Chrome account

Create one desktop Chrome profile with the **same name and network route** as your source profile. Start both. In the source profile, choose **Open link in Chrome** and enter an HTTP or HTTPS address. Windows keeps its default browser. Chrome may save the address in history.

### Check remaining Codex usage

Sign in to the running Codex profile and select **Monitor usage**. Review the local helper path and fingerprint before approving it for this run. OpenSwitch checks every minute and keeps readings in memory. Use **Settings → Usage and alerts** to choose the tray periods, shorten profile names or mute reset alerts.

| Browser pairing | Tray and alert preferences |
| --- | --- |
| [![Opening a link in Chrome Work](docs/site/media/chrome.png)](docs/site/media/chrome.png) | [![Dark mode and usage settings](docs/site/media/settings.png)](docs/site/media/settings.png) |

### Keep sessions running in the tray

Closing the window hides OpenSwitch. Right-click its tray icon to start a profile, inspect a running one or stop it. **Quit OpenSwitch** stops all managed profiles and their child processes. Save open work first.

### Change an app, environment or route

Stop the profile, select **Edit**, then choose **Save** or **Save & Launch**. You can import a `.env` file. Launch arguments are stored in plain text, so keep secrets out of them. After an app update, use **Review** to verify the changed executable before approving it.

Network options include Windows defaults, HTTP, HTTPS and SOCKS5 proxies without credentials, and saved VLESS connections using the bundled Xray engine. Proxy checks contact `api.ipify.org`. Xray listens locally without authentication and makes recurring health checks. Apps can ignore proxy settings.

## Where your data lives

- Installed builds use `%LOCALAPPDATA%\OpenSwitch\Windows`. Select **Additional info** to see a profile’s folder, executable and approval status.
- Removing a profile keeps its data folder by default. **Permanently delete the data folder** also erases its files.
- Profiles share your Windows user permissions. Registry keys, Windows credentials, system services and files outside managed directories may be shared. Use separate Windows accounts when you need an operating-system security boundary.

## Languages

Choose your language below. Each guide uses the labels you’ll see in the app.

<!-- languages -->
[English](docs/readme/README.en.md) · [简体中文](docs/readme/README.zh-CN.md) · [繁體中文（台灣）](docs/readme/README.zh-TW.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md) · [Español](docs/readme/README.es.md) · [Português (Brasil)](docs/readme/README.pt-BR.md) · [Français](docs/readme/README.fr.md) · [Deutsch](docs/readme/README.de.md) · [Русский](docs/readme/README.ru.md) · [العربية](docs/readme/README.ar.md) · [हिन्दी](docs/readme/README.hi.md) · [Italiano](docs/readme/README.it.md) · [Nederlands](docs/readme/README.nl.md) · [Polski](docs/readme/README.pl.md) · [Українська](docs/readme/README.uk.md) · [Türkçe](docs/readme/README.tr.md) · [Português (Portugal)](docs/readme/README.pt-PT.md) · [Svenska](docs/readme/README.sv.md) · [Norsk bokmål](docs/readme/README.nb.md) · [Dansk](docs/readme/README.da.md) · [Suomi](docs/readme/README.fi.md) · [Čeština](docs/readme/README.cs.md) · [Română](docs/readme/README.ro.md) · [Magyar](docs/readme/README.hu.md) · [Ελληνικά](docs/readme/README.el.md) · [Български](docs/readme/README.bg.md) · [Српски](docs/readme/README.sr.md) · [Hrvatski](docs/readme/README.hr.md) · [Slovenčina](docs/readme/README.sk.md) · [Català](docs/readme/README.ca.md) · [Bahasa Indonesia](docs/readme/README.id.md) · [Tiếng Việt](docs/readme/README.vi.md) · [ไทย](docs/readme/README.th.md) · [Bahasa Melayu](docs/readme/README.ms.md) · [Filipino](docs/readme/README.fil.md) · [বাংলা](docs/readme/README.bn.md) · [اردو](docs/readme/README.ur.md) · [தமிழ்](docs/readme/README.ta.md) · [తెలుగు](docs/readme/README.te.md) · [मराठी](docs/readme/README.mr.md) · [ગુજરાતી](docs/readme/README.gu.md) · [ಕನ್ನಡ](docs/readme/README.kn.md) · [മലയാളം](docs/readme/README.ml.md) · [नेपाली](docs/readme/README.ne.md) · [繁體中文（香港）](docs/readme/README.zh-HK.md) · [فارسی](docs/readme/README.fa.md) · [עברית](docs/readme/README.he.md) · [Azərbaycanca](docs/readme/README.az.md) · [Қазақша](docs/readme/README.kk.md) · [Oʻzbekcha](docs/readme/README.uz.md) · [ქართული](docs/readme/README.ka.md) · [Հայերեն](docs/readme/README.hy.md) · [Kiswahili](docs/readme/README.sw.md) · [Afrikaans](docs/readme/README.af.md) · [አማርኛ](docs/readme/README.am.md)
<!-- /languages -->

## Build from source

Install Bun, stable Rust, WebView2 and a matching Windows linker. Use Visual C++ with the Windows SDK for MSVC, or MSYS2 UCRT64 with Windows GNU Rust. Run these commands from the repository root in PowerShell.

```powershell
.\tools\dev.ps1 setup
.\tools\dev.ps1 test
.\tools\dev.ps1 dev
```

For a standalone debug build, run `.\tools\dev.ps1 build` and double-click **OpenSwitch.cmd**. This development launcher stores profiles under `.local`. Use `.\tools\release.ps1` to package a Windows x64 installer and checksum.

[Development and troubleshooting](docs/development.md) · [Packaging and GitHub Pages](docs/publishing.md) · [Windows verification](docs/verification.md) · [Report an issue](https://github.com/AbdellahDeveloper/openswitch/issues)

---

## License

OpenSwitch is available under the [MIT License](LICENSE). Copyright © 2026 Abdellah El Idrissi.

[Application icons](docs/app-icons.md) belong to their respective owners. [Xray source and license](src-tauri/tools/SOURCE.txt) · [Font and UI notices](public/notices)
