import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

interface WindowHeaderProps {
  title?: string;
  activeEnvironmentName?: string;
  activeEnvironmentColor?: string;
}

export const WindowHeader: React.FC<WindowHeaderProps> = ({
  title = 'DevVault: CLI & Code Notebook',
  activeEnvironmentName,
  activeEnvironmentColor,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isHoverClose, setIsHoverClose] = useState(false);
  const [isHoverMax, setIsHoverMax] = useState(false);
  const [isHoverMin, setIsHoverMin] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }

    if (window.electronAPI?.isWindowMaximized) {
      window.electronAPI.isWindowMaximized().then(setIsMaximized).catch(() => {});
    }

    if (window.electronAPI?.onWindowMaximizedChange) {
      const unsubscribe = window.electronAPI.onWindowMaximizedChange((maximized) => {
        setIsMaximized(maximized);
      });
      return unsubscribe;
    }
  }, []);

  const handleMinimize = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.electronAPI?.minimizeWindow) {
        window.electronAPI.minimizeWindow();
      }
    }
  };

  const handleMaximize = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.electronAPI?.maximizeWindow) {
        window.electronAPI.maximizeWindow();
      }
    }
  };

  const handleClose = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.electronAPI?.closeWindow) {
        window.electronAPI.closeWindow();
      } else {
        window.close();
      }
    }
  };

  return (
    <View
      style={styles.container}
      // @ts-ignore - Electron window dragging & double click to toggle maximize
      dataSet={{ dragRegion: 'true', windowDrag: 'true' }}
      onDoubleClick={handleMaximize}
    >
      {/* Left: App Branding & Title */}
      <View style={styles.leftSection}>
        <View style={styles.appIconBadge}>
          <Ionicons name="terminal" size={13} color={colors.primary} />
        </View>
        <Text style={styles.appTitle} numberOfLines={1}>
          {title}
        </Text>
        {activeEnvironmentName && (
          <View
            style={[
              styles.envPill,
              {
                borderColor: activeEnvironmentColor
                  ? `${activeEnvironmentColor}66`
                  : colors.cardBorder,
              },
            ]}
          >
            <View
              style={[
                styles.envDot,
                { backgroundColor: activeEnvironmentColor || colors.primary },
              ]}
            />
            <Text
              style={[
                styles.envText,
                { color: activeEnvironmentColor || colors.textSecondary },
              ]}
            >
              {activeEnvironmentName}
            </Text>
          </View>
        )}
      </View>

      {/* Center: Move / Drag Handle */}
      <View
        style={styles.moveHandle}
        // @ts-ignore
        dataSet={{ dragRegion: 'true', windowDrag: 'true' }}
      >
        <Ionicons name="grid-outline" size={12} color={colors.textMuted} style={styles.moveIcon} />
        <Text style={styles.moveText}>Drag to Move</Text>
      </View>

      {/* Right: In-App Minimal Window Control Buttons */}
      <View style={styles.controlsSection}>
        {/* Minimize Button */}
        <TouchableOpacity
          style={[styles.controlBtn, isHoverMin && styles.controlBtnHover]}
          onPress={handleMinimize}
          activeOpacity={0.6}
          accessibilityLabel="Minimize Window"
          accessibilityRole="button"
          // @ts-ignore Web mouse events
          onMouseEnter={() => setIsHoverMin(true)}
          // @ts-ignore Web mouse events
          onMouseLeave={() => setIsHoverMin(false)}
          // @ts-ignore
          dataSet={{ clickable: 'true', control: 'minimize' }}
        >
          <Ionicons name="remove-outline" size={16} color={isHoverMin ? '#ffffff' : colors.textSecondary} />
        </TouchableOpacity>

        {/* Maximize / Restore Button */}
        <TouchableOpacity
          style={[styles.controlBtn, isHoverMax && styles.controlBtnHover]}
          onPress={handleMaximize}
          activeOpacity={0.6}
          accessibilityLabel={isMaximized ? 'Restore Window' : 'Maximize Window'}
          accessibilityRole="button"
          // @ts-ignore Web mouse events
          onMouseEnter={() => setIsHoverMax(true)}
          // @ts-ignore Web mouse events
          onMouseLeave={() => setIsHoverMax(false)}
          // @ts-ignore
          dataSet={{ clickable: 'true', control: 'maximize' }}
        >
          <Ionicons
            name={isMaximized ? 'copy-outline' : 'square-outline'}
            size={13}
            color={isHoverMax ? '#ffffff' : colors.textSecondary}
          />
        </TouchableOpacity>

        {/* Close Button - Prominently highlighted */}
        <TouchableOpacity
          style={[
            styles.controlBtn,
            styles.closeBtn,
            isHoverClose && styles.closeBtnHover,
          ]}
          onPress={handleClose}
          activeOpacity={0.6}
          accessibilityLabel="Close Window"
          accessibilityRole="button"
          // @ts-ignore Web mouse events
          onMouseEnter={() => setIsHoverClose(true)}
          // @ts-ignore Web mouse events
          onMouseLeave={() => setIsHoverClose(false)}
          // @ts-ignore
          dataSet={{ clickable: 'true', control: 'close' }}
        >
          <Ionicons
            name="close"
            size={17}
            color={isHoverClose ? '#ffffff' : '#f87171'}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 36,
    backgroundColor: '#070a10',
    borderBottomWidth: 1,
    borderBottomColor: '#1c2433',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    zIndex: 1000,
    // @ts-ignore Web-specific style
    userSelect: 'none',
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  appIconBadge: {
    width: 20,
    height: 20,
    borderRadius: 4,
    backgroundColor: 'rgba(88, 166, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  appTitle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  envPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 10,
    borderWidth: 1,
    marginLeft: 8,
    backgroundColor: '#0d131f',
  },
  envDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginRight: 4,
  },
  envText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  moveHandle: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    // @ts-ignore
    cursor: 'move',
  },
  moveIcon: {
    marginRight: 5,
  },
  moveText: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    letterSpacing: 0.5,
  },
  controlsSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flex: 1,
  },
  controlBtn: {
    width: 32,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    marginLeft: 4,
    // @ts-ignore
    cursor: 'pointer',
  },
  controlBtnHover: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  closeBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
  },
  closeBtnHover: {
    backgroundColor: '#ef4444',
    borderColor: '#ef4444',
  },
});
