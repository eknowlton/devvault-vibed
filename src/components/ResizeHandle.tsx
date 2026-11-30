import React, { useCallback, useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

interface ResizeHandleProps {
  minWidth?: number;
  minHeight?: number;
}

export const ResizeHandle: React.FC<ResizeHandleProps> = ({
  minWidth = 700,
  minHeight = 480,
}) => {
  const isDraggingRef = useRef(false);
  const startPosRef = useRef({ x: 0, y: 0 });
  const startBoundsRef = useRef({ x: 0, y: 0, width: 1280, height: 840 });
  const rafIdRef = useRef<number | null>(null);

  const startResize = useCallback(
    async (e: any) => {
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

        const initial = startBoundsRef.current;
        const targetWidth = Math.max(minWidth, Math.round(initial.width + deltaX));
        const targetHeight = Math.max(minHeight, Math.round(initial.height + deltaY));

        if (rafIdRef.current) {
          cancelAnimationFrame(rafIdRef.current);
        }

        rafIdRef.current = requestAnimationFrame(() => {
          if (window.electronAPI?.setWindowBounds) {
            window.electronAPI.setWindowBounds({
              x: initial.x,
              y: initial.y,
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
    <View
      style={styles.cornerBottomRight}
      // @ts-ignore
      onMouseDown={startResize}
      // @ts-ignore
      dataSet={{ resizeHandle: 'true', clickable: 'true' }}
      accessibilityLabel="Drag to Resize Window"
      accessibilityRole="button"
    >
      <View style={[styles.gripLine, styles.line1]} />
      <View style={[styles.gripLine, styles.line2]} />
    </View>
  );
};

const styles = StyleSheet.create({
  cornerBottomRight: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 14,
    height: 14,
    zIndex: 9999,
    // @ts-ignore
    cursor: 'se-resize !important',
    userSelect: 'none',
  },
  gripLine: {
    position: 'absolute',
    backgroundColor: 'rgba(139, 148, 158, 0.35)',
    borderRadius: 1,
    transform: [{ rotate: '-45deg' }],
  },
  line1: {
    bottom: 3,
    right: 2,
    width: 5,
    height: 1,
  },
  line2: {
    bottom: 6,
    right: 3,
    width: 9,
    height: 1,
  },
});
