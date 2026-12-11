import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { AppUpdateState } from '../types/server';

interface UpdateModalProps {
  visible: boolean;
  state: AppUpdateState;
  onClose: () => void;
  onCheck: () => void;
  onInstall: () => void;
  onOpenReleases: () => void;
  onOpenChangelog?: () => void;
}

function getStatusText(state: AppUpdateState) {
  switch (state.status) {
    case 'checking':
      return 'Checking GitHub Releases for a newer version...';
    case 'up-to-date':
      return "You're up to date.";
    case 'available':
      return `Version ${state.availableVersion} is available. Downloading in the background...`;
    case 'downloading':
      return `Downloading version ${state.availableVersion}...`;
    case 'downloaded':
      return `Version ${state.availableVersion} is ready to install. Restart DevVault to finish updating.`;
    case 'error':
      return `The update check failed${state.message ? `: ${state.message}` : '.'}`;
    case 'unsupported':
      return state.message || 'Automatic updates are not available for this installation.';
    default:
      return 'Check for the latest DevVault release.';
  }
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  visible,
  state,
  onClose,
  onCheck,
  onInstall,
  onOpenReleases,
  onOpenChangelog,
}) => {
  const isBusy = state.status === 'checking' || state.status === 'downloading';
  const canInstall = state.status === 'downloaded';
  const showManualDownload = !state.supported || state.status === 'error';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modal}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="cloud-download-outline" size={20} color={colors.primary} />
              <Text style={styles.title}>App Updates</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close updates">
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.body}>
            <Text style={styles.version}>Current version: {state.currentVersion || '—'}</Text>
            <Text style={styles.message}>{getStatusText(state)}</Text>

            {state.status === 'downloading' && (
              <View
                style={styles.progressTrack}
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: state.progress }}
              >
                <View style={[styles.progressFill, { width: `${state.progress}%` }]} />
              </View>
            )}

            <View style={styles.actions}>
              {canInstall ? (
                <TouchableOpacity style={styles.primaryBtn} onPress={onInstall}>
                  <Ionicons name="refresh" size={16} color={colors.textInverse} />
                  <Text style={styles.primaryBtnText}>Restart and Install</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.primaryBtn, isBusy && styles.disabledBtn]}
                  onPress={onCheck}
                  disabled={isBusy || !state.supported}
                >
                  <Ionicons name="refresh" size={16} color={colors.textInverse} />
                  <Text style={styles.primaryBtnText}>
                    {state.status === 'checking' ? 'Checking...' : 'Check for Updates'}
                  </Text>
                </TouchableOpacity>
              )}

              {showManualDownload && (
                <TouchableOpacity style={styles.secondaryBtn} onPress={onOpenReleases}>
                  <Ionicons name="open-outline" size={16} color={colors.primary} />
                  <Text style={styles.secondaryBtnText}>Open Latest Releases</Text>
                </TouchableOpacity>
              )}

              {onOpenChangelog && (
                <TouchableOpacity style={styles.secondaryBtn} onPress={onOpenChangelog}>
                  <Ionicons name="newspaper-outline" size={16} color={colors.primary} />
                  <Text style={styles.secondaryBtnText}>View Changelog</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  modal: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  header: {
    minHeight: 56,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  closeBtn: {
    padding: 6,
  },
  body: {
    padding: 20,
  },
  version: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'monospace',
    marginBottom: 12,
  },
  message: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 21,
  },
  progressTrack: {
    height: 7,
    marginTop: 16,
    backgroundColor: colors.background,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  actions: {
    gap: 10,
    marginTop: 22,
  },
  primaryBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 7,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: colors.textInverse,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  secondaryBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 7,
  },
  secondaryBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
});
