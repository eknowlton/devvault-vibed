import React, { useCallback, useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

type ResizeDirection = 'right' | 'bottom' | 'bottom-right' | 'left' | 'bottom-left';

interface ResizeHandleProps {
  minWidth?: number;
  minHeight?: number;
}

export const ResizeHandle: React.FC<ResizeHandleProps> = ({
  minWidth = 700,
  minHeight = 480,
}) => {
  const isDraggingRef = useRef(false);
  const directionRef = useRef<ResizeDirection>('bottom-right');
  const startPosRef = useRef({ x: 0, y: 0 });
  const startBoundsRef = useRef({ x: 0, y: 0, width: 1280, height: 840 });
  const rafIdRef = useRef<number | null>(null);

  const startResize = useCallback(
    async (direction: ResizeDirection, e: any) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') {
        return;
      }

      if (e.button !== 0 && typeof e.button === 'number') return; // Left click only
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();

      try {
        const bounds = window.electronAPI?.getWindowBounds
          ? await window.electronAPI.getWindowBounds()
          : null;

        if (bounds) {
          startBoundsRef.current = {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
          };
        }
      } catch {}

      isDraggingRef.current = true;
      directionRef.current = direction;
      startPosRef.current = {
        x: e.screenX ?? e.clientX ?? 0,
        y: e.screenY ?? e.clientY ?? 0,
      };

      const handlePointerMove = (moveEvent: MouseEvent) => {
        if (!isDraggingRef.current) return;
        moveEvent.preventDefault();

        const currentX = moveEvent.screenX ?? moveEvent.clientX ?? 0;
        const currentY = moveEvent.screenY ?? moveEvent.clientY ?? 0;

        const deltaX = currentX - startPosRef.current.x;
        const deltaY = currentY - startPosRef.current.y;

        const dir = directionRef.current;
        const initial = startBoundsRef.current;

        let targetWidth = initial.width;
        let targetHeight = initial.height;
        let targetX = initial.x;
        let targetY = initial.y;

        if (dir === 'right' || dir === 'bottom-right') {
          targetWidth = Math.max(minWidth, Math.round(initial.width + deltaX));
        }

        if (dir === 'bottom' || dir === 'bottom-right' || dir === 'bottom-left') {
          targetHeight = Math.max(minHeight, Math.round(initial.height + deltaY));
        }

        if (dir === 'left' || dir === 'bottom-left') {
          const proposedWidth = Math.max(minWidth, Math.round(initial.width - deltaX));
          const effectiveDelta = initial.width - proposedWidth;
          targetWidth = proposedWidth;
          targetX = Math.round(initial.x + effectiveDelta);
        }

        if (rafIdRef.current) {
          cancelAnimationFrame(rafIdRef.current);
        }

        rafIdRef.current = requestAnimationFrame(() => {
          if (window.electronAPI?.setWindowBounds) {
            window.electronAPI.setWindowBounds({
              x: targetX,
              y: targetY,
              width: targetWidth,
              height: targetHeight,
            });
          }
        });
      };

      const handlePointerUp = () => {
        isDraggingRef.current = false;
        if (rafIdRef.current) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('mousemove', handlePointerMove);
        window.removeEventListener('mouseup', handlePointerUp);
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('mousemove', handlePointerMove);
      window.addEventListener('mouseup', handlePointerUp);
    },
    [minWidth, minHeight]
  );

  useEffect(() => {
    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  if (Platform.OS !== 'web') {
    return null;
  }

  return (
    <>
      {/* Right Edge Resize Handle */}
      <View
        style={styles.edgeRight}
        // @ts-ignore
        onMouseDown={(e: any) => startResize('right', e)}
        // @ts-ignore
        dataSet={{ resizeHandle: 'true', clickable: 'true' }}
      />

      {/* Bottom Edge Resize Handle */}
      <View
        style={styles.edgeBottom}
        // @ts-ignore
        onMouseDown={(e: any) => startResize('bottom', e)}
        // @ts-ignore
        dataSet={{ resizeHandle: 'true', clickable: 'true' }}
      />

      {/* Left Edge Resize Handle */}
      <View
        style={styles.edgeLeft}
        // @ts-ignore
        onMouseDown={(e: any) => startResize('left', e)}
        // @ts-ignore
        dataSet={{ resizeHandle: 'true', clickable: 'true' }}
      />

      {/* Bottom-Left Corner Resize Handle */}
      <View
        style={styles.cornerBottomLeft}
        // @ts-ignore
        onMouseDown={(e: any) => startResize('bottom-left', e)}
        // @ts-ignore
        dataSet={{ resizeHandle: 'true', clickable: 'true' }}
      />

      {/* Bottom-Right Prominent Corner Resize Grip */}
      <View
        style={styles.cornerBottomRight}
        // @ts-ignore
        onMouseDown={(e: any) => startResize('bottom-right', e)}
        // @ts-ignore
        dataSet={{ resizeHandle: 'true', clickable: 'true' }}
        accessibilityLabel="Drag to Resize Window"
        accessibilityRole="button"
      >
        <View style={[styles.gripLine, styles.line1]} />
        <View style={[styles.gripLine, styles.line2]} />
        <View style={[styles.gripLine, styles.line3]} />
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  edgeRight: {
    position: 'absolute',
    top: 36,
    right: 0,
    bottom: 24,
    width: 6,
    zIndex: 9998,
    // @ts-ignore
    cursor: 'ew-resize !important',
  },
  edgeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 24,
    right: 24,
    height: 6,
    zIndex: 9998,
    // @ts-ignore
    cursor: 'ns-resize !important',
  },
  edgeLeft: {
    position: 'absolute',
    top: 36,
    left: 0,
    bottom: 24,
    width: 6,
    zIndex: 9998,
    // @ts-ignore
    cursor: 'ew-resize !important',
  },
  cornerBottomLeft: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 24,
    height: 24,
    zIndex: 9999,
    // @ts-ignore
    cursor: 'nesw-resize !important',
  },
  cornerBottomRight: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 24,
    height: 24,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(88, 166, 255, 0.08)',
    borderTopLeftRadius: 6,
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: 'rgba(88, 166, 255, 0.25)',
    // @ts-ignore
    cursor: 'se-resize !important',
    userSelect: 'none',
  },
  gripLine: {
    position: 'absolute',
    backgroundColor: '#58a6ff',
    borderRadius: 1,
    transform: [{ rotate: '-45deg' }],
  },
  line1: {
    bottom: 4,
    right: 4,
    width: 5,
    height: 2,
  },
  line2: {
    bottom: 8,
    right: 8,
    width: 9,
    height: 2,
  },
  line3: {
    bottom: 12,
    right: 12,
    width: 13,
    height: 2,
  },
});
