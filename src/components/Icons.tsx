// SPDX-License-Identifier: GPL-2.0-only
import {
  Activity,
  AppWindow,
  Box,
  Cpu,
  FolderOpen,
  Globe,
  HardDrive,
  Info,
  LayoutGrid,
  Monitor,
  Package,
  Settings,
  Terminal,
} from "lucide-react";
import type { WindowKind } from "../os/wm";

export function VectorMark({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.5 5.5L10.4 19.5H13.6L20.5 5.5H16.8L12 15.6L7.2 5.5H3.5Z"
        fill="currentColor"
      />
      <path d="M9.8 5.5L12 10.2L14.2 5.5H9.8Z" fill="currentColor" opacity="0.55" />
    </svg>
  );
}

export function AppKindIcon({
  kind,
  appId,
  className = "w-5 h-5",
}: {
  kind?: WindowKind;
  appId?: string;
  className?: string;
}) {
  if (kind === "terminal" || appId === "terminal" || appId === "neovim" || appId === "tmux") {
    return <Terminal className={className} />;
  }
  if (kind === "display" || appId === "display" || appId === "kmscube" || appId === "vkcube") {
    return <Monitor className={className} />;
  }
  if (kind === "browser" || appId === "browser" || appId === "nginx") {
    return <Globe className={className} />;
  }
  if (kind === "files" || appId === "files") {
    return <FolderOpen className={className} />;
  }
  if (kind === "system-info" || appId === "system-info" || appId === "btop") {
    return <Activity className={className} />;
  }
  if (kind === "settings" || appId === "settings") {
    return <Settings className={className} />;
  }
  if (kind === "installer" || appId === "installer") {
    return <Package className={className} />;
  }
  if (kind === "about" || appId === "about") {
    return <Info className={className} />;
  }
  if (kind === "wayland") {
    return <AppWindow className={className} />;
  }
  if (appId === "fetch") {
    return <VectorMark className={className} />;
  }
  if (appId === "python3" || appId === "nodejs" || appId === "git") {
    return <Box className={className} />;
  }
  if (appId === "sqlite3") {
    return <HardDrive className={className} />;
  }
  if (appId === "launcher") {
    return <LayoutGrid className={className} />;
  }
  return <Cpu className={className} />;
}
