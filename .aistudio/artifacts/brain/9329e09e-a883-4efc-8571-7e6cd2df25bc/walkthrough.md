# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Internal Network Access Bypass | `server/wisp.ts` | 73 | Alternative IPv6 formats (such as IPv4-mapped, IPv4-compatible, NAT64, and 6to4 addresses) could slip past private-network IP checks on the WebSocket relay, and any website origin could connect to `/wisp/`. | High | Fixed | Added canonical 128-bit IPv6 word parsing covering all embedded IPv4 and reserved ranges, added a 6-second DNS lookup timeout, and enforced matching `Host`/`Origin` headers on WebSocket upgrades. |
| Cross-Origin Browser Messaging | `src/os/preview.ts` | 130 | Preview message handlers accepted `postMessage` events without verifying `ev.origin === window.location.origin` and sent replies using a wildcard `"*"` target origin without port/payload bounds. | Medium | Fixed | Enforced strict same-origin checks on incoming messages, targeted `window.location.origin` on replies, and validated TCP ports (`1`–`65535`) plus an 8 MiB payload cap. |
| Service Worker Script Injection | `public/vm-sw.js` | 70 | The `vmId` segment from `/vm/<id>/` and `/__vm/fetch/<id>/` was interpolated into an injected `<script>` tag inside guest HTML responses without strict character filtering. | Medium | Fixed | Restricted `vmId` in both request handlers to `/^[a-zA-Z0-9_-]{1,64}$/` and bounded TCP ports to `1`–`65535`. |
| Unchecked Proxy Redirects & Stalls | `server.ts` | 61 | Upstream package and root image proxies followed HTTP redirects automatically (`redirect: "follow"`) and lacked initial-header timeouts or decoded backslash/traversal rejection. | Medium | Fixed | Switched to manual redirect handling (max 5 hops, `https:`-only, allowlisted CDN domains, private IP rejection), added a 20-second header timeout, and blocked raw and percent-encoded traversal/backslash/control characters. |
| Edge Proxy Redirect Forwarding | `api/apt.js` | 126 | Edge proxy routes followed upstream redirects without checking destination hostnames or protocol upgrades, and omitted `X-Content-Type-Options: nosniff`. | Medium | Fixed | Enforced manual `https:`-only allowlisted redirects (max 5 hops), 20-second header timeouts, decoded path validation, and `nosniff` response headers across both `api/apt.js` and `api/distro.js`. |
| Outdated Package Advisories | `package.json` | 14 | Older Express 4, Vite 6, `esbuild`, and `postcss` transitive dependencies carried 22 known package advisories. | High | Fixed | Upgraded Express (`5.3.0`), Vite (`8.4.2`), `@vitejs/plugin-react` (`6.3.1`), `@tailwindcss/vite` (`4.3.5`), and `esbuild` (`0.28.2`); `bun audit` now reports 0 vulnerabilities across 209 packages. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Response & Isolation Headers | `server.ts` | Disables `x-powered-by`, sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` on all routes, and applies `COOP`/`COEP` headers for `SharedArrayBuffer` isolation. |
| Wisp Packet Bounds & Error Guard | `server/wisp.ts` | Limits concurrent streams (`128`), pending write buffers (`2 MiB`), and UDP datagrams (`65507` bytes), and wraps WebSocket message parsing in `try/catch`. |
| Preview Bridge Isolation | `public/vm-ws.js` | Verifies both `ev.origin === window.location.origin` and `ev.source === window.parent`, and sends messages strictly to `window.location.origin`. |
| Guest File Browser Commands | `src/components/FilesView.tsx` | Strips `\0` null bytes and escapes single quotes before passing guest directory or file paths to `/bin/sh -c`. |

---

## PoC Verification

### 1. Non-Canonical IPv6 Address Bypass on Wisp Relay

#### Summary
| Field | Value |
|---|---|
| Issue Type | Internal Network Access Bypass |
| Impact | High |
| Affected File | `server/wisp.ts:117` |
| Test Scenario | WebSocket `PACKET_CONNECT` frames targeting `0:0:0:0:0:ffff:127.0.0.1:80`, `::ffff:7f00:1:80`, `::127.0.0.1:80`, `169.254.169.254:80`, and `2002:7f00:0001:::80`, plus a cross-origin handshake (`Origin: https://evil.example`). |

#### How It Was Fixed
The relay expands every IPv6 literal or resolved address into canonical 8-word (128-bit) form, extracts embedded IPv4 bytes from IPv4-mapped (`::ffff:0:0/96`), IPv4-compatible (`::/96`), IPv4-translated (`::ffff:0:0:0/96`), NAT64 (`64:ff9b::/96`), and 6to4 (`2002::/16`) prefixes, and rejects cross-origin WebSocket upgrades whose `Origin` host does not match `Host` or `X-Forwarded-Host`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | A cross-origin upgrade arrives at `httpServer.on("upgrade")` in `server/wisp.ts:277` with `Origin: https://evil.example`. | **Blocked** (socket destroyed before handshake) |
| 2 | A same-origin client sends `PACKET_CONNECT` (`0x01`) for `0:0:0:0:0:ffff:127.0.0.1` on port `80` (`server/wisp.ts:376`). | Enters `resolveSafeTarget(host)` |
| 3 | `parseIpv6Words()` expands trailing dotted IPv4 and checks `allZeroExceptLast && w[5] === 0xffff` (`server/wisp.ts:130`), passing `(127, 0, 0, 1)` to `isBlockedIpv4Tuple()`. | Returns `{ ip: "", blocked: true }` |
| 4 | Caller executes `closeWithReason(streamId, CLOSE_BLOCKED)` (`server/wisp.ts:416`). | **Handled Safely** (returns close code `72`, verified live for all 7 blocked hosts while `example.com:80` and `1.1.1.1:53` succeed) |

#### Conclusion
**Fix Verified** - All loopback, link-local, metadata, and 6to4/IPv4-mapped IPv6 variants are blocked with `CLOSE_BLOCKED` (`72`), while public TCP and UDP DNS forwarding operate normally.

---

### 2. Cross-Origin Preview Messaging & Port/Payload Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin Browser Messaging |
| Impact | Medium |
| Affected File | `src/os/preview.ts:130` |
| Test Scenario | Sending a spoofed `vm-ws-connect` message from an untrusted origin or with an invalid port (`99999`) or oversized payload (`> 8 MiB`). |

#### How It Was Fixed
`src/os/preview.ts` rejects any `message` event whose `ev.origin` does not equal `window.location.origin`, targets `window.location.origin` instead of `"*"` when posting responses, and validates integer TCP ports (`1`–`65535`) and `<= 8 MiB` payloads.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Window `message` listener receives `ev` at `src/os/preview.ts:130`. | Enters origin guard |
| 2 | `if (ev.origin !== window.location.origin) return;` (`src/os/preview.ts:131`) checks the sender origin. | **Blocked** for cross-origin senders |
| 3 | Same-origin `vm-ws-connect` validates `Number.isInteger(port) && port >= 1 && port <= 65535` (`src/os/preview.ts:140`); `vm-ws-send` verifies `Uint8Array`/`string`/`ArrayBuffer` and `bytes.byteLength <= 8 * 1024 * 1024` (`src/os/preview.ts:181`). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Cross-origin frames cannot trigger guest loopback socket connections or intercept responses, and invalid ports or oversized payloads are dropped before touching the guest VM.

---

### 3. Service Worker `vmId` Attribute Injection Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | HTML Attribute Injection |
| Impact | Medium |
| Affected File | `public/vm-sw.js:70` |
| Test Scenario | Requesting `/vm/bad"onload="x/8080/index.html` or `/__vm/fetch/bad"x/8080` to break out of the `data-vm` attribute in injected HTML. |

#### How It Was Fixed
Both `fetch` and `handleControl` validate `vmId` against `/^[a-zA-Z0-9_-]{1,64}$/` and validate `port` as an integer in `1`–`65535` before forwarding requests or injecting `<script src="/vm-ws.js" data-vm="...">`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request URL `/vm/bad"onload="x/8080/index.html` enters the Service Worker `fetch` handler (`public/vm-sw.js:54`). | `vmId` extracted as `bad"onload="x` |
| 2 | Guard `if (!/^[a-zA-Z0-9_-]{1,64}$/.test(vmId) ...)` (`public/vm-sw.js:70`) evaluates `false`. | **Blocked** (early return; HTML injection unreachable) |

#### Conclusion
**Fix Verified** - Only alphanumeric, underscore, and hyphen VM identifiers up to 64 characters can reach HTML injection or guest forwarding.

---

### 4. Package Proxy Path Traversal & Redirect Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Path Traversal & Unvalidated Redirects |
| Impact | Medium |
| Affected File | `server.ts:317` |
| Test Scenario | Requests to `/api/apt/deb.debian.org/%2e%2e/etc/passwd`, `/api/apt/deb.debian.org//evil.com/test`, `/api/apt/deb.debian.org/foo%5Cbar`, and `/api/apt/169.254.169.254/latest/meta-data`. |

#### How It Was Fixed
Upstream mirror hosts are restricted to an explicit allowlist map (`deb.debian.org`, `security.debian.org`, `dl-cdn.alpinelinux.org`), decoded and raw paths are checked for `..`, `//`, `\`, and control characters alongside a strict `parsed.origin === upstreamBase` verification, and upstream redirects use manual hops validated against allowlisted HTTPS CDN suffixes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Requests arrive at `app.use("/api/apt/:host")` (`server.ts:297`). | Enters host & path checks |
| 2 | `169.254.169.254` fails `ALLOWED_APT_HOSTS.get(host)` (`server.ts:311`) -> HTTP `403`. | **Blocked (`403`)** |
| 3 | `//evil.com/test`, `%2e%2e`, and `%5C` fail `subPath`/`decodedSubPath` validation (`server.ts:326-339`). | **Blocked (`400` / `403`)** |
| 4 | Legitimate mirror requests run `fetchWithSafeRedirectsAndTimeout` (`server.ts:61`), rejecting non-HTTPS or non-allowlisted redirect hops. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Traversal, protocol-relative URLs, non-allowlisted mirrors, and off-domain upstream redirects are blocked in both the Bun server and Vercel Edge proxies.
