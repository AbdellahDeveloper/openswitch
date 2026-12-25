# Windows verification

These checks cover the Windows launch and stop lifecycle. They use new disposable profiles. The tests never request sign-in or submit an AI prompt.

| Application | Version | Installation used |
| --- | --- | --- |
| Google Chrome | 159.0.8154.58 | Windows desktop |
| Claude | 6.6395.0.0 | Microsoft Store |
| Codex | 26.1215.8310.0 | Microsoft Store |
| ZCode | 4.2.1.11467 | Extracted x64 desktop |
| Google Antigravity | 2.42.0.0 | Extracted x64 desktop |
| Google Antigravity IDE | 2.10.0 | Detected Windows user installation |
| Kimi Code | 1.7.2.0 | Extracted x64 desktop |

## What a pass means

- OpenSwitch approved the executable digest and launched the same application twice with separate profile directories.
- Each application wrote a nonempty file under each private user data root. The precreated session directory does not count.
- For ChatGPT (the Codex adapter), the live test also requires desktop state and a nonempty SQLite database in each private `CODEX_HOME`. A separate offline test changes one simulated account and restarts both profiles to check that the other account stays the same.
- Both root process IDs belonged to the expected Windows jobs after the startup interval.
- Stopping the first job removed its live receipt and left the second root process running. Stopping the second cleared its receipt.
- Explicit erasure removed both disposable profile folders. A separate test checks that disallowed directory junctions block deletion and known shell links leave their external targets intact.
- The Chrome test additionally opens the same loopback origin in two desktop profiles started minimized, writes different local storage markers and verifies each marker after a page reload. A new tab receives a third request and must return the first profile’s storage marker.

These checks do not establish account isolation on remote services. Windows credentials, registry keys, system networking, shared OS services and app-specific data outside of the managed folders may still be shared. Test accounts are necessary to verify sign-in and remote usage independently.

## Usage checks

The signed-out test uses the installed Codex helper with an empty temporary home. It verifies the account limits request produces a sign-in error. No account is connected and no conversation is started. The successful reading, reset and muted alert scenarios use simulated responses. Claude usage parsing is tested with fixtures only.

The setup and repeatable commands are in the [developer guide](development.md). No third-party desktop installations or generated profile data are included in Git.
