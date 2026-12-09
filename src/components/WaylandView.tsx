// SPDX-License-Identifier: GPL-2.0-only
import { useEffect, useRef } from "react";
import {
  mountWaylandSurfaceHost,
  notifyWaylandWindowResized,
} from "../os/wayland";

export function WaylandView({
  waylandKey,
  width,
  height,
}: {
  waylandKey: string;
  width: number;
  height: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    mountWaylandSurfaceHost(waylandKey, el);
    return () => {
      mountWaylandSurfaceHost(waylandKey, null);
    };
  }, [waylandKey]);

  useEffect(() => {
    notifyWaylandWindowResized(waylandKey, width, Math.max(120, height - 36));
  }, [waylandKey, width, height]);

  return (
    <div
      ref={hostRef}
      className="relative h-full w-full overflow-hidden bg-black"
    />
  );
}
