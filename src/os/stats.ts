// SPDX-License-Identifier: GPL-2.0-only
import type { InstanceStats, KernelHandle } from "unkernel/web";
import { atom } from "./store";

export interface ProcEntry {
  pid: number;
  cpu: number;
  mem: number;
  vsz: string;
  comm: string;
}

export interface ListeningPort {
  port: number;
  addr: string;
  proto: "tcp" | "tcp6";
}

export interface SystemMetrics {
  cpuPct: number;
  memTotalMiB: number;
  memUsedMiB: number;
  memFreeMiB: number;
  memCachedMiB: number;
  load1: number;
  load5: number;
  load15: number;
  uptimeSec: number;
  rxBytes: number;
  txBytes: number;
  rxRateBps: number;
  txRateBps: number;
  diskReads: number;
  diskWrites: number;
  diskReadBytes: number;
  diskWriteBytes: number;
  diskUsedPct: number;
  diskUsedLabel: string;
  diskTotalLabel: string;
  cpus: number;
  jitBlocks: number;
  jitBytes: number;
  procs: ProcEntry[];
  ports: ListeningPort[];
  instance: InstanceStats | null;
}

export const HISTORY_LEN = 40;

export const metricsAtom = atom<SystemMetrics>({
  cpuPct: 0,
  memTotalMiB: 0,
  memUsedMiB: 0,
  memFreeMiB: 0,
  memCachedMiB: 0,
  load1: 0,
  load5: 0,
  load15: 0,
  uptimeSec: 0,
  rxBytes: 0,
  txBytes: 0,
  rxRateBps: 0,
  txRateBps: 0,
  diskReads: 0,
  diskWrites: 0,
  diskReadBytes: 0,
  diskWriteBytes: 0,
  diskUsedPct: 0,
  diskUsedLabel: "—",
  diskTotalLabel: "—",
  cpus: 1,
  jitBlocks: 0,
  jitBytes: 0,
  procs: [],
  ports: [],
  instance: null,
});

export const cpuHistoryAtom = atom<number[]>(new Array(HISTORY_LEN).fill(0));
export const memHistoryAtom = atom<number[]>(new Array(HISTORY_LEN).fill(0));
export const netHistoryAtom = atom<number[]>(new Array(HISTORY_LEN).fill(0));

let prevCpuTotal = 0;
let prevCpuIdle = 0;
let prevRx = 0;
let prevTx = 0;
let prevSampleTs = 0;
let pollTimer: number | null = null;
let inflight = false;

function pushHistory(arr: number[], val: number): number[] {
  const next = arr.slice(1);
  next.push(val);
  return next;
}

function parseHexAddr(hex: string): string {
  const clean = hex.trim();
  if (clean.length === 8) {
    const b = [
      parseInt(clean.slice(6, 8), 16),
      parseInt(clean.slice(4, 6), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(0, 2), 16),
    ];
    return b.join(".");
  }
  return "::";
}

function parseProcTcp(raw: string, proto: "tcp" | "tcp6"): ListeningPort[] {
  const out: ListeningPort[] = [];
  const lines = raw.trim().split("\n");
  for (const line of lines.slice(1)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4) continue;
    const st = parts[3];
    if (st !== "0A") continue; // TCP_LISTEN
    const [addrHex, portHex] = (parts[1] || "").split(":");
    if (!portHex) continue;
    const port = parseInt(portHex, 16);
    if (!Number.isFinite(port) || port <= 0) continue;
    out.push({
      port,
      addr: parseHexAddr(addrHex || "00000000"),
      proto,
    });
  }
  return out;
}

const PROC_PROBE_SCRIPT = [
  "echo '==STAT==' && head -n 1 /proc/stat 2>/dev/null",
  "echo '==MEM==' && cat /proc/meminfo 2>/dev/null | grep -E '^(MemTotal|MemFree|MemAvailable|Buffers|Cached):'",
  "echo '==LOAD==' && cat /proc/loadavg 2>/dev/null",
  "echo '==UP==' && cat /proc/uptime 2>/dev/null",
  "echo '==NET==' && cat /proc/net/dev 2>/dev/null",
  "echo '==TCP==' && cat /proc/net/tcp 2>/dev/null",
  "echo '==TCP6==' && cat /proc/net/tcp6 2>/dev/null",
  "echo '==DF==' && df -h /data / 2>/dev/null | tail -n 2",
  "echo '==PS==' && (ps -eo pid,pcpu,pmem,comm --sort=-pcpu 2>/dev/null || ps -o pid,comm 2>/dev/null) | head -n 14",
].join(" ; ");

export async function sampleKernelStats(vm: KernelHandle | null): Promise<void> {
  if (!vm || inflight) return;
  inflight = true;
  try {
    const inst = vm.stats();
    const res = await vm.exec("/bin/sh", ["-c", PROC_PROBE_SCRIPT], { timeout: 2500 }).catch(() => null);
    const prev = metricsAtom.get();
    const now = performance.now();
    const dtSec = prevSampleTs > 0 ? Math.max(0.25, (now - prevSampleTs) / 1000) : 2;
    prevSampleTs = now;

    let cpuPct = prev.cpuPct;
    let memTotalMiB = vm.memoryMiB ? Math.round(vm.memoryMiB) : prev.memTotalMiB;
    let memFreeMiB = prev.memFreeMiB;
    let memCachedMiB = prev.memCachedMiB;
    let memUsedMiB = prev.memUsedMiB;
    let load1 = prev.load1;
    let load5 = prev.load5;
    let load15 = prev.load15;
    let uptimeSec = Math.round((inst.uptimeMs || 0) / 1000);
    let rxBytes = inst.net?.rx ?? prev.rxBytes;
    let txBytes = inst.net?.tx ?? prev.txBytes;
    let diskUsedPct = prev.diskUsedPct;
    let diskUsedLabel = prev.diskUsedLabel;
    let diskTotalLabel = prev.diskTotalLabel;
    const procs: ProcEntry[] = [];
    const ports: ListeningPort[] = [];

    if (res && res.stdout) {
      const sections: Record<string, string> = {};
      let currentKey = "";
      for (const line of res.stdout.split("\n")) {
        const m = line.match(/^==([A-Z0-9]+)==$/);
        if (m) {
          currentKey = m[1];
          sections[currentKey] = "";
        } else if (currentKey) {
          sections[currentKey] += (sections[currentKey] ? "\n" : "") + line;
        }
      }

      if (sections.STAT) {
        const parts = sections.STAT.trim().split(/\s+/).slice(1).map(Number);
        if (parts.length >= 4 && parts.every((n) => !Number.isNaN(n))) {
          const idle = (parts[3] || 0) + (parts[4] || 0);
          const total = parts.reduce((a, b) => a + b, 0);
          if (prevCpuTotal > 0 && total > prevCpuTotal) {
            const dTotal = total - prevCpuTotal;
            const dIdle = Math.max(0, idle - prevCpuIdle);
            cpuPct = Math.max(0, Math.min(100, Math.round(((dTotal - dIdle) / dTotal) * 1000) / 10));
          }
          prevCpuTotal = total;
          prevCpuIdle = idle;
        }
      }

      if (sections.MEM) {
        const kb: Record<string, number> = {};
        for (const l of sections.MEM.split("\n")) {
          const m = l.match(/^(\w+):\s+(\d+)/);
          if (m) kb[m[1]] = Number(m[2]);
        }
        if (kb.MemTotal) {
          memTotalMiB = Math.round(kb.MemTotal / 1024);
          const avail = kb.MemAvailable ?? (kb.MemFree || 0) + (kb.Buffers || 0) + (kb.Cached || 0);
          memFreeMiB = Math.round(avail / 1024);
          memCachedMiB = Math.round(((kb.Buffers || 0) + (kb.Cached || 0)) / 1024);
          memUsedMiB = Math.max(0, memTotalMiB - memFreeMiB);
        }
      }

      if (sections.LOAD) {
        const lp = sections.LOAD.trim().split(/\s+/);
        load1 = Number(lp[0]) || 0;
        load5 = Number(lp[1]) || 0;
        load15 = Number(lp[2]) || 0;
      }

      if (sections.UP) {
        const u = parseFloat(sections.UP.trim().split(/\s+/)[0] || "0");
        if (Number.isFinite(u) && u > 0) uptimeSec = Math.round(u);
      }

      if (sections.NET) {
        let sumRx = 0;
        let sumTx = 0;
        for (const l of sections.NET.split("\n").slice(2)) {
          const colon = l.indexOf(":");
          if (colon < 0) continue;
          const iface = l.slice(0, colon).trim();
          if (iface === "lo") continue;
          const nums = l.slice(colon + 1).trim().split(/\s+/).map(Number);
          if (nums.length >= 9) {
            sumRx += nums[0] || 0;
            sumTx += nums[8] || 0;
          }
        }
        if (sumRx > 0 || sumTx > 0) {
          rxBytes = sumRx;
          txBytes = sumTx;
        }
      }

      if (sections.TCP) ports.push(...parseProcTcp(sections.TCP, "tcp"));
      if (sections.TCP6) ports.push(...parseProcTcp(sections.TCP6, "tcp6"));

      if (sections.DF) {
        for (const l of sections.DF.split("\n")) {
          const parts = l.trim().split(/\s+/);
          if (parts.length >= 6 && (parts[5] === "/data" || parts[5] === "/")) {
            diskTotalLabel = parts[1];
            diskUsedLabel = parts[2];
            diskUsedPct = parseInt(parts[4] || "0", 10) || 0;
            if (parts[5] === "/data") break;
          }
        }
      }

      if (sections.PS) {
        const lines = sections.PS.trim().split("\n");
        for (const l of lines.slice(1)) {
          const p = l.trim().split(/\s+/);
          if (p.length >= 4 && !Number.isNaN(Number(p[0]))) {
            procs.push({
              pid: Number(p[0]),
              cpu: Number(p[1]) || 0,
              mem: Number(p[2]) || 0,
              vsz: "",
              comm: p.slice(3).join(" "),
            });
          } else if (p.length >= 2 && !Number.isNaN(Number(p[0]))) {
            procs.push({
              pid: Number(p[0]),
              cpu: 0,
              mem: 0,
              vsz: "",
              comm: p.slice(1).join(" "),
            });
          }
        }
      }
    }

    const rxRateBps = prevRx > 0 && rxBytes >= prevRx ? Math.round((rxBytes - prevRx) / dtSec) : 0;
    const txRateBps = prevTx > 0 && txBytes >= prevTx ? Math.round((txBytes - prevTx) / dtSec) : 0;
    prevRx = rxBytes;
    prevTx = txBytes;

    // Deduplicate listening ports
    const seenPort = new Set<number>();
    const uniquePorts = ports.filter((p) => {
      if (seenPort.has(p.port)) return false;
      seenPort.add(p.port);
      return true;
    });

    const memPct = memTotalMiB > 0 ? Math.round((memUsedMiB / memTotalMiB) * 100) : 0;

    metricsAtom.set({
      cpuPct,
      memTotalMiB,
      memUsedMiB,
      memFreeMiB,
      memCachedMiB,
      load1,
      load5,
      load15,
      uptimeSec,
      rxBytes,
      txBytes,
      rxRateBps,
      txRateBps,
      diskReads: inst.block?.reads ?? 0,
      diskWrites: inst.block?.writes ?? 0,
      diskReadBytes: inst.block?.bytesRead ?? 0,
      diskWriteBytes: inst.block?.bytesWritten ?? 0,
      diskUsedPct,
      diskUsedLabel,
      diskTotalLabel,
      cpus: inst.cpus || 1,
      jitBlocks: inst.jit?.live ?? inst.jit?.compiled ?? 0,
      jitBytes: inst.jit?.bytes ?? 0,
      procs,
      ports: uniquePorts,
      instance: inst,
    });

    cpuHistoryAtom.update((h) => pushHistory(h, Math.round(cpuPct)));
    memHistoryAtom.update((h) => pushHistory(h, memPct));
    netHistoryAtom.update((h) => pushHistory(h, Math.round((rxRateBps + txRateBps) / 1024)));
  } finally {
    inflight = false;
  }
}

export function startStatsPolling(getVm: () => KernelHandle | null): void {
  stopStatsPolling();
  prevCpuTotal = 0;
  prevCpuIdle = 0;
  prevRx = 0;
  prevTx = 0;
  prevSampleTs = 0;
  void sampleKernelStats(getVm());
  pollTimer = window.setInterval(() => {
    void sampleKernelStats(getVm());
  }, 2000);
}

export function stopStatsPolling(): void {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}
