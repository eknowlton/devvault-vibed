import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { copyToClipboard } from '../utils/clipboard';
import { openExternalUrl } from '../utils/externalLinks';
import {
  buildFeedbackCopyText,
  buildFeedbackGmailUrl,
  buildFeedbackMailtoUrl,
  FEEDBACK_DEFAULT_BODY,
  FEEDBACK_DEFAULT_SUBJECT,
  FEEDBACK_RECIPIENTS,
  FEEDBACK_RECIPIENTS_DISPLAY,
} from '../utils/feedback';

interface FeedbackModalProps {
  visible: boolean;
  appVersion?: string;
  onClose: () => void;
}

type FeedbackNotice = {
  type: 'info' | 'success' | 'error';
  text: string;
} | null;

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  visible,
  appVersion,
  onClose,
}) => {
  const [subject, setSubject] = useState(FEEDBACK_DEFAULT_SUBJECT);
  const [body, setBody] = useState(FEEDBACK_DEFAULT_BODY);
  const [notice, setNotice] = useState<FeedbackNotice>(null);
  const [copiedEmails, setCopiedEmails] = useState(false);

  const handleClose = () => {
    setNotice(null);
    setCopiedEmails(false);
    onClose();
  };

  const handleOpenEmailApp = async () => {
    const mailtoUrl = buildFeedbackMailtoUrl({ subject, body, appVersion });
    const launched = await openExternalUrl(mailtoUrl);
    if (launched) {
      setNotice({
        type: 'success',
        text: `Opening your email client to ${FEEDBACK_RECIPIENTS_DISPLAY}. If nothing opened, use Open in Gmail or Copy Draft below.`,
      });
    } else {
      setNotice({
        type: 'error',
        text: `No default email app responded. Use Open in Gmail or copy ${FEEDBACK_RECIPIENTS_DISPLAY} below.`,
      });
    }
  };

  const handleOpenGmail = async () => {
    const gmailUrl = buildFeedbackGmailUrl({ subject, body, appVersion });
    const launched = await openExternalUrl(gmailUrl);
    if (launched) {
      setNotice({
        type: 'success',
        text: `Opened Gmail compose addressed to ${FEEDBACK_RECIPIENTS_DISPLAY}.`,
      });
    } else {
      setNotice({
        type: 'error',
        text: 'Unable to open Gmail automatically. Copy the draft or email addresses below.',
      });
    }
  };

  const handleCopyEmails = async () => {
    const ok = await copyToClipboard(FEEDBACK_RECIPIENTS_DISPLAY);
    if (ok) {
      setCopiedEmails(true);
      setNotice({
        type: 'success',
        text: `Copied ${FEEDBACK_RECIPIENTS_DISPLAY} to clipboard.`,
      });
      setTimeout(() => setCopiedEmails(false), 2000);
    } else {
      setNotice({
        type: 'error',
        text: `Clipboard unavailable. Please email ${FEEDBACK_RECIPIENTS_DISPLAY}.`,
      });
    }
  };

  const handleCopyDraft = async () => {
    const draft = buildFeedbackCopyText({ subject, body, appVersion });
    const ok = await copyToClipboard(draft);
    if (ok) {
      setNotice({
        type: 'success',
        text: 'Copied full feedback message and recipients to clipboard!',
      });
    } else {
      setNotice({
        type: 'error',
        text: `Clipboard unavailable. Please email ${FEEDBACK_RECIPIENTS_DISPLAY}.`,
      });
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modal}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="mail-outline" size={20} color={colors.primary} />
              <Text style={styles.title}>Send Feedback</Text>
            </View>
            <TouchableOpacity
              onPress={handleClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close send feedback dialog"
            >
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollBody} contentContainerStyle={styles.bodyContent}>
            <Text style={styles.subtitle}>
              Send bug reports, feature ideas, or general notes directly to Ethan.
            </Text>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>RECIPIENTS</Text>
                <TouchableOpacity
                  style={styles.inlineCopyBtn}
                  onPress={() => void handleCopyEmails()}
                  accessibilityRole="button"
                  accessibilityLabel="Copy feedback email addresses"
                >
                  <Ionicons
                    name={copiedEmails ? 'checkmark' : 'copy-outline'}
                    size={13}
                    color={copiedEmails ? colors.accentGreen : colors.primary}
                  />
                  <Text
                    style={[
                      styles.inlineCopyText,
                      copiedEmails && { color: colors.accentGreen },
                    ]}
                  >
                    {copiedEmails ? 'Copied!' : 'Copy Emails'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={styles.recipientsRow}>
                {FEEDBACK_RECIPIENTS.map((email) => (
                  <View key={email} style={styles.recipientPill}>
                    <Ionicons name="at" size={12} color={colors.primary} />
                    <Text style={styles.recipientText} selectable>
                      {email}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>SUBJECT</Text>
              <TextInput
                style={styles.input}
                value={subject}
                onChangeText={setSubject}
                placeholder={FEEDBACK_DEFAULT_SUBJECT}
                placeholderTextColor={colors.textMuted}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>MESSAGE</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={body}
                onChangeText={setBody}
                multiline
                numberOfLines={6}
                textAlignVertical="top"
                placeholder="Share your feedback..."
                placeholderTextColor={colors.textMuted}
              />
              {appVersion && (
                <Text style={styles.versionHint}>
                  DevVault v{appVersion} will be included automatically when sending.
                </Text>
              )}
            </View>

            {notice && (
              <View
                style={[
                  styles.noticeBox,
                  notice.type === 'error'
                    ? styles.noticeError
                    : notice.type === 'success'
                      ? styles.noticeSuccess
                      : styles.noticeInfo,
                ]}
              >
                <Ionicons
                  name={
                    notice.type === 'error'
                      ? 'alert-circle-outline'
                      : 'checkmark-circle-outline'
                  }
                  size={16}
                  color={
                    notice.type === 'error' ? colors.danger : colors.accentGreen
                  }
                />
                <Text style={styles.noticeText}>{notice.text}</Text>
              </View>
            )}

            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => void handleOpenEmailApp()}
                accessibilityRole="button"
                accessibilityLabel="Open default email app"
              >
                <Ionicons name="send" size={15} color={colors.textInverse} />
                <Text style={styles.primaryBtnText}>Open Email App</Text>
              </TouchableOpacity>

              <View style={styles.secondaryRow}>
                <TouchableOpacity
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => void handleOpenGmail()}
                  accessibilityRole="button"
                  accessibilityLabel="Compose feedback in Gmail"
                >
                  <Ionicons name="open-outline" size={15} color={colors.primary} />
                  <Text style={styles.secondaryBtnText}>Open in Gmail</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => void handleCopyDraft()}
                  accessibilityRole="button"
                  accessibilityLabel="Copy feedback message and emails"
                >
                  <Ionicons name="copy-outline" size={15} color={colors.textPrimary} />
                  <Text style={[styles.secondaryBtnText, { color: colors.textPrimary }]}>
                    Copy Draft
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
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
    maxWidth: 520,
    maxHeight: '90%',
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
  scrollBody: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 20,
    gap: 16,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  fieldGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    fontFamily: 'monospace',
  },
  inlineCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 5,
    backgroundColor: colors.primaryGlow,
  },
  inlineCopyText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  recipientsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  recipientPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  recipientText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: 'monospace',
  },
  textArea: {
    minHeight: 120,
  },
  versionHint: {
    color: colors.textMuted,
    fontSize: 11,
    fontFamily: 'monospace',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  noticeSuccess: {
    backgroundColor: colors.accentGreenGlow,
    borderColor: 'rgba(63, 185, 80, 0.35)',
  },
  noticeError: {
    backgroundColor: 'rgba(248, 81, 73, 0.1)',
    borderColor: 'rgba(248, 81, 73, 0.35)',
  },
  noticeInfo: {
    backgroundColor: colors.primaryGlow,
    borderColor: 'rgba(88, 166, 255, 0.35)',
  },
  noticeText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 12,
    lineHeight: 18,
  },
  actions: {
    gap: 10,
    marginTop: 4,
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
  primaryBtnText: {
    color: colors.textInverse,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 7,
    backgroundColor: colors.background,
  },
  secondaryBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
});
