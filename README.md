# BlueByte V (Vector)

[![License: GPL v2](https://img.shields.io/badge/License-GPL_v2-00ffcc.svg)](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html)
[![Kernel: pithings/unkernel Linux 7.x](https://img.shields.io/badge/Kernel-pithings%2Funkernel%200.3.0-3b82f6.svg)](https://github.com/pithings/unkernel/)
[![Distro: Alpine 3.24 / Debian 13 Trixie](https://img.shields.io/badge/Distro-Alpine%203.24%20%7C%20Debian%2013-3b82f6.svg)](https://alpinelinux.org/)
[![Deploy: Vercel](https://img.shields.io/badge/Deploy-Vercel-000000.svg)](https://vercel.com/)

**BlueByte V (Vector)** is a React 19 + WebAssembly Linux workstation powered by **`pithings/unkernel@0.3.0`** (`unkernel.dev`), booting a real **Linux 7.x** kernel with **Alpine Linux 3.24** (default) or **Debian 13 (Trixie)** inside the browser — featuring a floating snapping window manager, `@wterm/dom` multi-tab PTY terminal, `wland` Wayland desktop compositor, `virtio-gpu` 3D `virgl`/WebGPU display, live guest `localhost` browser preview via Service Worker, `apk`/`apt` package management, Tailscale mesh & Exit Node support, OPFS storage, and portable `.kwsnap` VM snapshots.

---

## Requirements

- **Bun 1.1+** (local runtime for development, bundling, and production serving)
- **WebAssembly JSPI-capable browser**: **Google Chrome**, **Chromium**, or **Microsoft Edge** (v137+ recommended; JSPI is required by `unkernel.wasm`).
- **Secure Context**: Must be opened via `http://localhost:3000` (or `https://`) so `SharedArrayBuffer` and `crossOriginIsolated` (`COOP`/`COEP`) are enabled.

---

## Running Locally (Development & Production)

### Development
```bash
bun install
bun run dev
```
Open **`http://localhost:3000`** in Chrome/Edge.

### Production Build & Serve
```bash
bun install
bun run build
bun run start
```
Open **`http://localhost:3000`**.

> **Important:** Do **NOT** run `vite preview` directly, as it omits `/api/distro/*`, `/api/apt/*`, `/wisp/`, and `COOP`/`COEP` headers. Always run `bun run start` or `bun run preview` (both run `bun dist/server.js`) after `bun run build`.

---

## Guest Networking, `apk` / `apt`, and Tailscale

BlueByte V (Vector) routes guest Linux networking through three complementary paths:

1. **Package Management (`/api/apt/*` & `/api/distro/*`)**
   - Alpine `apk` (`dl-cdn.alpinelinux.org`) and Debian `apt` (`deb.debian.org`, `security.debian.org`) are proxied over same-origin HTTP on both `bun run dev` / `bun run start` and Vercel Edge.
   - Example: `sudo apk update && sudo apk add curl git htop`

2. **General TCP / UDP / DNS (`/wisp/` WebSocket Relay)**
   - Outbound TCP (`curl`, `git clone`, `ssh`) and UDP DNS work automatically when running locally (`bun run dev` or `bun run start`) via the built-in `/wisp/` WebSocket-to-TCP relay on port 3000.
   - **Vercel Note:** Vercel Edge functions do not host persistent `/wisp/` WebSockets. On Vercel deployments, configure an external `wss://` Wisp relay in **Settings → Network** (or build with `VITE_WISP_URL=wss://...`) OR use a Tailscale Exit Node.
   - **Note on `ping`:** The Wisp WebSocket relay only proxies TCP and UDP sockets — raw ICMP `ping` packets are not supported by browsers/Wisp. Test connectivity with `curl -I https://example.com` or `sudo apk update` instead of `ping`.

3. **Tailscale Mesh & Exit Node**
   - Connecting a Tailscale auth key in **Settings → Network** joins your tailnet (`100.x.y.z` MagicDNS & `bb-sshd` SSH).
   - Connecting to Tailscale alone **only routes `100.x.y.z` tailnet peers**. To route general internet traffic through your tailnet, select or enter a **Tailscale Exit Node** IP or hostname in **Settings → Network → Tailscale Exit Node** and click **Save & Reconnect** (or **Update Exit Node**).

---

## Features

- **Desktop Shell & Appearance**: Draggable, 8-edge resizable snapping window manager, Dock, searchable App Launcher (`Cmd/Ctrl/Alt + Space`), TopBar CPU/memory/network/port telemetry, and **Hyprland** wallpapers (`Void Waves`, `Cyber Aurora`, `Arctic Prism`) plus **custom desktop wallpaper upload or URL** in **Settings → Desktop & Appearance**.
- **Terminal (`Alt + Enter`) & `areofyl/fetch`**: Opens directly into a clean `user@unkernel` PTY shell (with `tty-0` kernel console hidden in the background) and automatically runs `fetch` with the **Blue V** logo. Pre-provisions `gcc`, C headers (`musl-dev` / `libc6-dev`), and `python3`.
- **Wayland (`wland`) & `virtio-gpu` (`Alt + D`)**: Seamless Wayland windows via `vsock:1023` + `kwshm`, plus `virtio-gpu` (`virgl` / WebGPU) and `/dev/fb0` display.
- **Guest Localhost Preview (`/vm-sw.js`) & Host Files (`/mnt/bluebyte`)**: Preview any server running inside Linux via `/vm/<port>/...` and share host files at `/mnt/bluebyte` over 9p.
- **Persistence & Hardware Passthrough**: OPFS/IndexedDB `/data` disk, `.kwsnap` RAM+disk snapshots, Web Serial, Web Bluetooth LE, and WebUSB.

---

## Keyboard Shortcuts

| Key Binding | Action |
| :--- | :--- |
| `Cmd / Ctrl / Alt + Space` | Toggle **App Launcher** |
| `Alt + Enter` | Open **Terminal** & spawn a new `user@unkernel` PTY tab |
| `Alt + K` | Open **System Monitor** (`overview`, processes, `dmesg`, errors) |
| `Alt + D` | Open **Display** (`virtio-gpu` / `/dev/fb0`) |

---

## Deploying to Vercel

`vercel.json` and `/api/*.js` are pre-configured:
```bash
bun run build
vercel --prod
```

---

## Credits & License

- Kernel & WebAssembly runtime: [`pithings/unkernel`](https://github.com/pithings/unkernel) (`MIT AND GPL-2.0-only`)
- Browser Wayland compositor: [`pithings/wland`](https://github.com/pithings/wland) (`MPL-2.0 AND MIT`)
- Terminal emulator: [`vercel-labs/wterm`](https://github.com/vercel-labs/wterm) (`Apache-2.0`)
- System fetch utility: [`areofyl/fetch`](https://github.com/areofyl/fetch) (upstream `ISC`; BlueByte V (Vector) modifications & distribution under `GPL-2.0-only`)
- Typography: [GNU FreeFont](https://www.gnu.org/software/freefont/) (`FreeSans` & `FreeMono`, `GPL-3.0-or-later WITH Font-exception-2.0`)
- **BlueByte V (Vector)** source code and integrated distribution are licensed under the **GNU General Public License v2.0 (`GPL-2.0-only`)**. See [LICENSE](LICENSE) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
