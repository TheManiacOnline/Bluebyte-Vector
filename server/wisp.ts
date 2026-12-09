// SPDX-License-Identifier: GPL-2.0-only
import dns from "dns";
import type http from "http";
import net from "net";
import dgram from "dgram";
import { WebSocketServer, WebSocket, type RawData } from "ws";

const PACKET_CONNECT = 0x01;
const PACKET_DATA = 0x02;
const PACKET_CONTINUE = 0x03;
const PACKET_CLOSE = 0x04;

const STREAM_TCP = 0x01;
const STREAM_UDP = 0x02;

const CLOSE_UNSPECIFIED = 0x01;
const CLOSE_VOLUNTARY = 0x02;
const CLOSE_NETWORK_ERROR = 0x03;
const CLOSE_INVALID_INFO = 0x41; // 65
const CLOSE_UNREACHABLE = 0x42; // 66
const CLOSE_TIMED_OUT = 0x43; // 67
const CLOSE_REFUSED = 0x44; // 68
const CLOSE_BLOCKED = 0x48; // 72

const INITIAL_CREDIT = 128;
const MAX_DATA_CHUNK = 60000;
const MAX_UDP_PAYLOAD = 65507;
const MAX_PENDING_BYTES = 2 * 1024 * 1024;
const WS_HIGH_WATER = 4 * 1024 * 1024;
const MAX_STREAMS_PER_CLIENT = 128;
const DNS_TIMEOUT_MS = 6000;

interface StreamEntry {
  type: number;
  sock: net.Socket | null;
  udp: dgram.Socket | null;
  udpConnected: boolean;
  pendingWrites: Buffer[];
  pendingBytes: number;
  packetsSinceAck: number;
  waitingDrain: boolean;
  closed: boolean;
  connectTimer: ReturnType<typeof setTimeout> | null;
  resumeTimer: ReturnType<typeof setTimeout> | null;
}

function isBlockedIpv4Tuple(a: number, b: number, c: number, d: number): boolean {
  if (
    !Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(c) || !Number.isInteger(d) ||
    a < 0 || a > 255 || b < 0 || b > 255 || c < 0 || c > 255 || d < 0 || d > 255
  ) {
    return true;
  }
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local / metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4) return true;
  return isBlockedIpv4Tuple(parts[0], parts[1], parts[2], parts[3]);
}

function parseIpv6Words(raw: string): number[] | null {
  const noZone = raw.split("%")[0].trim().toLowerCase();
  if (!noZone) return null;

  // Handle trailing dotted IPv4 embedded in IPv6 (e.g. ::ffff:127.0.0.1, ::127.0.0.1, 64:ff9b::10.0.0.1)
  let work = noZone;
  const lastColon = work.lastIndexOf(":");
  if (lastColon !== -1 && work.includes(".")) {
    const v4Part = work.slice(lastColon + 1);
    const v4 = v4Part.split(".").map((n) => Number(n));
    if (v4.length !== 4 || v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    work = `${work.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const dbl = work.split("::");
  if (dbl.length > 2) return null;

  const parseSide = (s: string) => {
    if (!s) return [];
    const tokens = s.split(":");
    const nums: number[] = [];
    for (const t of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(t)) return null;
      nums.push(parseInt(t, 16));
    }
    return nums;
  };

  if (dbl.length === 1) {
    const words = parseSide(dbl[0]);
    return words && words.length === 8 ? words : null;
  }

  const left = parseSide(dbl[0]);
  const right = parseSide(dbl[1]);
  if (!left || !right || left.length + right.length >= 8) return null;
  const zeros = new Array<number>(8 - left.length - right.length).fill(0);
  return [...left, ...zeros, ...right];
}

export function isBlockedIp(rawIp: string): boolean {
  const lower = rawIp.split("%")[0].trim().toLowerCase();
  if (net.isIPv4(lower)) {
    return isBlockedIpv4(lower);
  }
  if (net.isIPv6(lower)) {
    const w = parseIpv6Words(lower);
    if (!w) return true;

    const allZeroExceptLast = w[0] === 0 && w[1] === 0 && w[2] === 0 && w[3] === 0 && w[4] === 0;
    // Unspecified ::/128 or Loopback ::1/128
    if (allZeroExceptLast && w[5] === 0 && w[6] === 0 && (w[7] === 0 || w[7] === 1)) return true;
    // IPv4-compatible ::/96 and IPv4-mapped ::ffff:0:0/96 (covers 0:0:0:0:0:ffff:127.0.0.1, ::ffff:7f00:1, ::127.0.0.1)
    if (allZeroExceptLast && (w[5] === 0 || w[5] === 0xffff)) {
      return isBlockedIpv4Tuple(w[6] >> 8, w[6] & 0xff, w[7] >> 8, w[7] & 0xff);
    }
    // IPv4-translated ::ffff:0:0:0/96
    if (w[0] === 0 && w[1] === 0 && w[2] === 0 && w[3] === 0 && w[4] === 0xffff && w[5] === 0) {
      return isBlockedIpv4Tuple(w[6] >> 8, w[6] & 0xff, w[7] >> 8, w[7] & 0xff);
    }
    // NAT64 well-known 64:ff9b::/96 & local 64:ff9b:1::/48
    if (w[0] === 0x0064 && w[1] === 0xff9b) {
      return isBlockedIpv4Tuple(w[6] >> 8, w[6] & 0xff, w[7] >> 8, w[7] & 0xff);
    }
    // 6to4 2002::/16 (embeds IPv4 in w[1], w[2])
    if (w[0] === 0x2002) {
      return isBlockedIpv4Tuple(w[1] >> 8, w[1] & 0xff, w[2] >> 8, w[2] & 0xff);
    }
    // Teredo 2001:0000::/32
    if (w[0] === 0x2001 && w[1] === 0x0000) return true;
    // Discard 100::/64
    if (w[0] === 0x0100 && w[1] === 0 && w[2] === 0 && w[3] === 0) return true;
    // Documentation 2001:db8::/32
    if (w[0] === 0x2001 && w[1] === 0x0db8) return true;
    // ULA fc00::/7
    if ((w[0] & 0xfe00) === 0xfc00) return true;
    // Link-local fe80::/10
    if ((w[0] & 0xffc0) === 0xfe80) return true;
    // Multicast ff00::/8
    if ((w[0] & 0xff00) === 0xff00) return true;

    return false;
  }
  return true;
}

export function isBlockedHostOrIp(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, "").trim().toLowerCase();
  if (!clean || clean === "localhost" || clean.endsWith(".localhost") || clean.endsWith(".local")) {
    return true;
  }
  if (net.isIP(clean) !== 0) {
    return isBlockedIp(clean);
  }
  return false;
}

async function dnsLookupWithTimeout(host: string, family?: 4 | 6): Promise<dns.LookupAddress[]> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        resolve([]);
      }
    }, DNS_TIMEOUT_MS);
    const opts = family ? { family, all: true as const } : { all: true as const };
    dns.lookup(host, opts, (err, addresses) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (err || !Array.isArray(addresses)) {
        resolve([]);
      } else {
        resolve(addresses);
      }
    });
  });
}

async function resolveSafeTarget(host: string): Promise<{ ip: string; blocked?: boolean }> {
  const cleanHost = host.replace(/^\[|\]$/g, "").trim();
  if (!cleanHost || cleanHost.length > 255 || /[\s\0\\/@]/.test(cleanHost)) {
    return { ip: "", blocked: false };
  }
  if (cleanHost.toLowerCase() === "localhost" || cleanHost.toLowerCase().endsWith(".localhost")) {
    return { ip: "", blocked: true };
  }
  const ipVer = net.isIP(cleanHost);
  if (ipVer !== 0) {
    if (isBlockedIp(cleanHost)) return { ip: "", blocked: true };
    return { ip: cleanHost };
  }

  let addrs = await dnsLookupWithTimeout(cleanHost, 4);
  if (addrs.length === 0) {
    addrs = await dnsLookupWithTimeout(cleanHost);
  }
  if (addrs.length === 0) {
    return { ip: "", blocked: false };
  }

  for (const a of addrs) {
    if (isBlockedIp(a.address)) {
      return { ip: "", blocked: true };
    }
  }
  return { ip: addrs[0].address };
}

function makePacket(type: number, streamId: number, payload?: Buffer): Buffer {
  const len = 5 + (payload ? payload.length : 0);
  const frame = Buffer.allocUnsafe(len);
  frame[0] = type;
  frame.writeUInt32LE(streamId >>> 0, 1);
  if (payload && payload.length > 0) {
    payload.copy(frame, 5);
  }
  return frame;
}

function sendContinue(ws: WebSocket, streamId: number, credit: number) {
  if (ws.readyState !== WebSocket.OPEN) return;
  const payload = Buffer.allocUnsafe(4);
  payload.writeUInt32LE(credit >>> 0, 0);
  ws.send(makePacket(PACKET_CONTINUE, streamId, payload));
}

function sendClose(ws: WebSocket, streamId: number, reason: number) {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(makePacket(PACKET_CLOSE, streamId, Buffer.from([reason & 0xff])));
}

function mapNetErrorReason(err: NodeJS.ErrnoException | null | undefined): number {
  const code = err?.code;
  if (code === "ECONNREFUSED") return CLOSE_REFUSED;
  if (code === "ETIMEDOUT") return CLOSE_TIMED_OUT;
  if (code === "ENOTFOUND" || code === "EHOSTUNREACH" || code === "ENETUNREACH") {
    return CLOSE_UNREACHABLE;
  }
  return CLOSE_NETWORK_ERROR;
}

function rawDataToBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
}

export function attachWispServer(
  httpServer: http.Server,
  mountPath = "/wisp",
  opts: { passThroughPaths?: string[] } = {},
) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024 * 1024,
  });
  const passThrough = new Set(opts.passThroughPaths ?? []);

  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || "/", "http://localhost");
      const pathname = reqUrl.pathname.replace(/\/+$/, "") || "/";
      if (pathname === mountPath) {
        const origin = req.headers.origin;
        const host = req.headers.host;
        const fwdHost = req.headers["x-forwarded-host"];
        const fwdHeader = req.headers.forwarded;
        const normalizeHost = (h: string) => h.trim().toLowerCase().replace(/:(80|443)$/, "");
        if (origin) {
          try {
            const parsedOrigin = new URL(origin);
            const originHost = normalizeHost(parsedOrigin.host);
            let forwardedHostMatch: string | undefined;
            if (typeof fwdHeader === "string") {
              const m = fwdHeader.match(/host=([^;,\s]+)/i);
              if (m?.[1]) forwardedHostMatch = m[1].replace(/^"|"$/g, "");
            }
            const allowedHosts = new Set(
              [
                host,
                typeof fwdHost === "string" ? fwdHost.split(",")[0] : undefined,
                forwardedHostMatch,
              ]
                .filter((h): h is string => Boolean(h))
                .map(normalizeHost),
            );
            if (!originHost || (allowedHosts.size > 0 && !allowedHosts.has(originHost))) {
              socket.destroy();
              return;
            }
          } catch {
            socket.destroy();
            return;
          }
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
        return;
      }
      if (passThrough.has(pathname)) {
        return;
      }
    } catch {
      // ignore malformed upgrade URL
    }
    socket.destroy();
  });

  wss.on("connection", (ws: WebSocket) => {
    const streams = new Map<number, StreamEntry>();

    sendContinue(ws, 0, INITIAL_CREDIT);

    function destroyEntry(streamId: number, entry: StreamEntry) {
      if (entry.closed) return;
      entry.closed = true;
      streams.delete(streamId);
      if (entry.connectTimer) {
        clearTimeout(entry.connectTimer);
        entry.connectTimer = null;
      }
      if (entry.resumeTimer) {
        clearTimeout(entry.resumeTimer);
        entry.resumeTimer = null;
      }
      entry.pendingWrites.length = 0;
      if (entry.sock) {
        entry.sock.destroy();
        entry.sock = null;
      }
      if (entry.udp) {
        try {
          entry.udp.close();
        } catch {}
        entry.udp = null;
      }
    }

    function closeWithReason(streamId: number, reason: number) {
      const entry = streams.get(streamId);
      if (!entry || entry.closed) return;
      destroyEntry(streamId, entry);
      sendClose(ws, streamId, reason);
    }

    function writeTcpChunk(streamId: number, entry: StreamEntry, chunk: Buffer) {
      if (!entry.sock || entry.closed) return;
      const ok = entry.sock.write(chunk);
      if (ok) {
        entry.packetsSinceAck++;
        if (entry.packetsSinceAck >= 16) {
          entry.packetsSinceAck = 0;
          sendContinue(ws, streamId, INITIAL_CREDIT);
        }
      } else {
        entry.waitingDrain = true;
      }
    }

    ws.on("message", async (raw) => {
      try {
        const buf = rawDataToBuffer(raw);
        if (buf.length < 5) return;

        const pktType = buf[0];
        const streamId = buf.readUInt32LE(1);
        const payload = buf.subarray(5);

        if (pktType === PACKET_CONNECT) {
          if (
            payload.length < 4 ||
            streamId === 0 ||
            streams.has(streamId) ||
            streams.size >= MAX_STREAMS_PER_CLIENT
          ) {
            sendClose(ws, streamId, CLOSE_INVALID_INFO);
            return;
          }
          const streamType = payload[0];
          const port = payload.readUInt16LE(1);
          const host = payload.subarray(3).toString("utf8").trim();

          if ((streamType !== STREAM_TCP && streamType !== STREAM_UDP) || port < 1 || port > 65535 || !host) {
            sendClose(ws, streamId, CLOSE_INVALID_INFO);
            return;
          }

          const entry: StreamEntry = {
            type: streamType,
            sock: null,
            udp: null,
            udpConnected: false,
            pendingWrites: [],
            pendingBytes: 0,
            packetsSinceAck: 0,
            waitingDrain: false,
            closed: false,
            connectTimer: null,
            resumeTimer: null,
          };
          streams.set(streamId, entry);

          const resolved = await resolveSafeTarget(host);
          if (entry.closed || ws.readyState !== WebSocket.OPEN) {
            destroyEntry(streamId, entry);
            return;
          }
          if (!resolved.ip) {
            closeWithReason(streamId, resolved.blocked ? CLOSE_BLOCKED : CLOSE_UNREACHABLE);
            return;
          }

          if (streamType === STREAM_TCP) {
            const sock = net.connect({ host: resolved.ip, port });
            sock.setNoDelay(true);
            entry.sock = sock;
            let closeReason = CLOSE_VOLUNTARY;

            entry.connectTimer = setTimeout(() => {
              closeReason = CLOSE_TIMED_OUT;
              sock.destroy(Object.assign(new Error("connect timeout"), { code: "ETIMEDOUT" }));
            }, 15000);

            sock.on("connect", () => {
              if (entry.connectTimer) {
                clearTimeout(entry.connectTimer);
                entry.connectTimer = null;
              }
              if (entry.closed) {
                sock.destroy();
                return;
              }
              if (entry.pendingWrites.length > 0) {
                const queued = entry.pendingWrites.splice(0);
                entry.pendingBytes = 0;
                for (const chunk of queued) {
                  writeTcpChunk(streamId, entry, chunk);
                }
              }
            });

            sock.on("data", (chunk: Buffer) => {
              if (entry.closed || ws.readyState !== WebSocket.OPEN) return;
              for (let off = 0; off < chunk.length; off += MAX_DATA_CHUNK) {
                const slice = chunk.subarray(off, Math.min(off + MAX_DATA_CHUNK, chunk.length));
                ws.send(makePacket(PACKET_DATA, streamId, slice));
              }
              if (ws.bufferedAmount > WS_HIGH_WATER && !entry.resumeTimer) {
                sock.pause();
                const checkResume = () => {
                  entry.resumeTimer = null;
                  if (entry.closed || !entry.sock) return;
                  if (ws.bufferedAmount < WS_HIGH_WATER / 4) {
                    entry.sock.resume();
                  } else {
                    entry.resumeTimer = setTimeout(checkResume, 15);
                  }
                };
                entry.resumeTimer = setTimeout(checkResume, 15);
              }
            });

            sock.on("drain", () => {
              if (entry.closed) return;
              if (entry.waitingDrain) {
                entry.waitingDrain = false;
                entry.packetsSinceAck = 0;
                sendContinue(ws, streamId, INITIAL_CREDIT);
              }
            });

            sock.on("error", (err: NodeJS.ErrnoException) => {
              closeReason = mapNetErrorReason(err);
            });

            sock.on("close", (hadError: boolean) => {
              if (entry.closed) return;
              const reason = hadError && closeReason === CLOSE_VOLUNTARY ? CLOSE_NETWORK_ERROR : closeReason;
              closeWithReason(streamId, reason);
            });
          } else {
            const udpSock = dgram.createSocket(net.isIPv6(resolved.ip) ? "udp6" : "udp4");
            entry.udp = udpSock;

            udpSock.on("message", (msg: Buffer) => {
              if (entry.closed || ws.readyState !== WebSocket.OPEN) return;
              ws.send(makePacket(PACKET_DATA, streamId, msg));
            });

            udpSock.on("error", (err: NodeJS.ErrnoException) => {
              closeWithReason(streamId, mapNetErrorReason(err));
            });

            udpSock.on("close", () => {
              if (!entry.closed) {
                closeWithReason(streamId, CLOSE_VOLUNTARY);
              }
            });

            try {
              udpSock.connect(port, resolved.ip, () => {
                if (entry.closed) return;
                entry.udpConnected = true;
                if (entry.pendingWrites.length > 0) {
                  const queued = entry.pendingWrites.splice(0);
                  entry.pendingBytes = 0;
                  for (const d of queued) {
                    try {
                      udpSock.send(d);
                    } catch {}
                  }
                }
              });
            } catch (err) {
              closeWithReason(streamId, mapNetErrorReason(err as NodeJS.ErrnoException));
            }
          }
          return;
        }

        if (pktType === PACKET_DATA) {
          const entry = streams.get(streamId);
          if (!entry || entry.closed) return;

          if (entry.type === STREAM_TCP) {
            if (entry.sock) {
              writeTcpChunk(streamId, entry, Buffer.from(payload));
            } else {
              if (entry.pendingBytes + payload.length > MAX_PENDING_BYTES) {
                closeWithReason(streamId, CLOSE_UNSPECIFIED);
                return;
              }
              entry.pendingWrites.push(Buffer.from(payload));
              entry.pendingBytes += payload.length;
            }
          } else if (entry.type === STREAM_UDP) {
            if (payload.length > MAX_UDP_PAYLOAD) {
              closeWithReason(streamId, CLOSE_INVALID_INFO);
              return;
            }
            if (entry.udp && entry.udpConnected) {
              try {
                entry.udp.send(payload);
              } catch {}
            } else if (entry.pendingWrites.length < 64) {
              entry.pendingWrites.push(Buffer.from(payload));
            }
          }
          return;
        }

        if (pktType === PACKET_CLOSE) {
          const entry = streams.get(streamId);
          if (!entry || entry.closed) return;
          entry.closed = true;
          streams.delete(streamId);
          if (entry.connectTimer) {
            clearTimeout(entry.connectTimer);
            entry.connectTimer = null;
          }
          if (entry.resumeTimer) {
            clearTimeout(entry.resumeTimer);
            entry.resumeTimer = null;
          }
          entry.pendingWrites.length = 0;
          if (entry.sock) {
            const s = entry.sock;
            entry.sock = null;
            s.end();
            setTimeout(() => {
              if (!s.destroyed) s.destroy();
            }, 1500);
          }
          if (entry.udp) {
            try {
              entry.udp.close();
            } catch {}
            entry.udp = null;
          }
        }
      } catch {
        // Ignore unexpected malformed Wisp packet without crashing server
      }
    });

    ws.on("close", () => {
      for (const [id, entry] of [...streams.entries()]) {
        destroyEntry(id, entry);
      }
    });

    ws.on("error", () => {
      for (const [id, entry] of [...streams.entries()]) {
        destroyEntry(id, entry);
      }
    });
  });

  return wss;
}
