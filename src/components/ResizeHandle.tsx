import React, { useCallback, useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

interface ResizeHandleProps {
  minWidth?: number;
  minHeight?: number;
}

export const ResizeHandle: React.FC<ResizeHandleProps> = ({
  minWidth = 920,
  minHeight = 600,
}) => {
  const isDraggingRef = useRef(false);
  const startPosRef = useRef({ x: 0, y: 0 });
  const startBoundsRef = useRef({ width: 1280, height: 840 });
  const rafIdRef = useRef<number | null>(null);

  const handleMouseDown = useCallback(
    async (e: any) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.electronAPI) {
        return;
      }

      if (e.button !== 0) return; // Left click only
      e.preventDefault();
      e.stopPropagation();

      try {
        const bounds = window.electronAPI.getWindowBounds
          ? await window.electronAPI.getWindowBounds()
          : null;

        if (bounds) {
          startBoundsRef.current = {
            width: bounds.width,
            height: bounds.height,
          };
        }
      } catch {}

      isDraggingRef.current = true;
      startPosRef.current = {
        x: e.screenX || e.clientX,
        y: e.screenY || e.clientY,
      };

      const handleMouseMove = (moveEvent: MouseEvent) => {
        if (!isDraggingRef.current) return;
        moveEvent.preventDefault();

        const currentX = moveEvent.screenX || moveEvent.clientX;
        const currentY = moveEvent.screenY || moveEvent.clientY;

        const deltaX = currentX - startPosRef.current.x;
        const deltaY = currentY - startPosRef.current.y;

        const targetWidth = Math.max(minWidth, Math.round(startBoundsRef.current.width + deltaX));
        const targetHeight = Math.max(minHeight, Math.round(startBoundsRef.current.height + deltaY));

        if (rafIdRef.current) {
          cancelAnimationFrame(rafIdRef.current);
        }

        rafIdRef.current = requestAnimationFrame(() => {
          if (window.electronAPI?.setWindowBounds) {
            window.electronAPI.setWindowBounds({
              width: targetWidth,
              height: targetHeight,
            });
          }
        });
      };

      const handleMouseUp = () => {
        isDraggingRef.current = false;
        if (rafIdRef.current) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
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
      style={styles.container}
      // @ts-ignore - Web DOM event binding
      onMouseDown={handleMouseDown}
      // @ts-ignore
      dataSet={{ clickable: 'true', resizeHandle: 'true' }}
      accessibilityLabel="Drag to Resize Window"
      accessibilityRole="button"
    >
      {/* 3 Diagonal Grip Lines */}
      <View style={[styles.gripLine, styles.line1]} />
      <View style={[styles.gripLine, styles.line2]} />
      <View style={[styles.gripLine, styles.line3]} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 18,
    height: 18,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    // @ts-ignore Web-specific styles
    cursor: 'se-resize !important',
    userSelect: 'none',
  },
  gripLine: {
    position: 'absolute',
    backgroundColor: 'rgba(139, 148, 158, 0.45)',
    borderRadius: 1,
    transform: [{ rotate: '-45deg' }],
  },
  line1: {
    bottom: 3,
    right: 3,
    width: 4,
    height: 1.5,
  },
  line2: {
    bottom: 6,
    right: 6,
    width: 7,
    height: 1.5,
  },
  line3: {
    bottom: 9,
    right: 9,
    width: 10,
    height: 1.5,
  },
});
