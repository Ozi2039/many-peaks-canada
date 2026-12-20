import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';

/**
 * Drag a mobile bottom sheet down with a finger to close it.
 * Attach the returned handlers to a grabber handle, not to the scrollable body.
 */
export function useSheetDrag(onClose: () => void) {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ id: number; x: number; y: number; active: boolean } | null>(null);

  const finish = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const start = startRef.current;
    if (!start || start.id !== event.pointerId) return;
    const distance = Math.max(0, event.clientY - start.y);
    startRef.current = null;
    const shouldClose =
      !cancelled && start.active && distance > Math.min(110, window.innerHeight * 0.14);
    setDragging(false);
    setDragY(0);
    if (shouldClose) onClose();
  };

  const handleProps = {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (window.innerWidth > 820 || event.pointerType === 'mouse' || !event.isPrimary) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, a, input, select, textarea')) return;
      startRef.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        active: false,
      };
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      const start = startRef.current;
      if (!start || start.id !== event.pointerId) return;
      const dy = event.clientY - start.y;
      const dx = event.clientX - start.x;
      if (!start.active) {
        if (dy > 8 && dy > Math.abs(dx)) {
          start.active = true;
          setDragging(true);
        } else if (Math.abs(dx) > 12) {
          startRef.current = null;
          return;
        } else {
          return;
        }
      }
      setDragY(Math.max(0, dy));
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => finish(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => finish(event, true),
  };

  const style: CSSProperties | undefined = dragging
    ? { transform: `translateY(${dragY}px)`, transition: 'none' }
    : undefined;

  return { handleProps, style };
}
