import { useState, type PointerEvent as ReactPointerEvent } from 'react';

function loadWidth(storageKey: string, defaultWidth: number, minWidth: number): number {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return Math.max(minWidth, parsed);
    }
  } catch {
    // Storage unavailable: fall back to the default.
  }
  return defaultWidth;
}

function saveWidth(storageKey: string, width: number) {
  try {
    localStorage.setItem(storageKey, String(Math.round(width)));
  } catch {
    // Persistence is best-effort.
  }
}

/**
 * Drag-to-resize width for a sidebar, persisted to localStorage.
 *
 * `direction` is 1 for a handle on the sidebar's right edge (drag right
 * widens) and -1 for a handle on its left edge (drag left widens).
 */
export function useResizableWidth(
  storageKey: string,
  defaultWidth: number,
  minWidth: number,
  maxWidth: number,
): [number, (direction: 1 | -1) => (e: ReactPointerEvent) => void] {
  const [width, setWidth] = useState(() => loadWidth(storageKey, defaultWidth, minWidth));

  const makePointerDown = (direction: 1 | -1) => (e: ReactPointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    let latestWidth = startWidth;

    const onMove = (ev: PointerEvent) => {
      const next = startWidth + direction * (ev.clientX - startX);
      latestWidth = Math.min(maxWidth, Math.max(minWidth, next));
      setWidth(latestWidth);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      saveWidth(storageKey, latestWidth);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  };

  return [width, makePointerDown];
}
