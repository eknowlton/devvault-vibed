export const FEEDBACK_RECIPIENTS = ['eknowlton@gmail.com', 'ethan@01a.in'] as const;
export const FEEDBACK_RECIPIENTS_DISPLAY = FEEDBACK_RECIPIENTS.join(', ');
export const FEEDBACK_MAILTO_RECIPIENTS = FEEDBACK_RECIPIENTS.join(',');
export const FEEDBACK_DEFAULT_SUBJECT = 'DevVault feedback';
export const FEEDBACK_DEFAULT_BODY = 'Hi Ethan,\n\nI have some feedback about DevVault:\n\n';

export interface FeedbackDraftOptions {
  subject?: string;
  body?: string;
  appVersion?: string;
}

export function formatFeedbackBody(body: string, appVersion?: string): string {
  const trimmed = body.trim();
  const base = trimmed.length > 0 ? body : FEEDBACK_DEFAULT_BODY;
  if (!appVersion) {
    return base;
  }
  const versionTag = `DevVault v${appVersion}`;
  if (base.includes(versionTag)) {
    return base;
  }
  const separator = base.endsWith('\n') ? '\n' : '\n\n';
  return `${base}${separator}---\nApp: ${versionTag}`;
}

export function buildFeedbackMailtoUrl(options: FeedbackDraftOptions = {}): string {
  const subject = (options.subject ?? FEEDBACK_DEFAULT_SUBJECT).trim() || FEEDBACK_DEFAULT_SUBJECT;
  const body = formatFeedbackBody(options.body ?? FEEDBACK_DEFAULT_BODY, options.appVersion);
  return `mailto:${FEEDBACK_MAILTO_RECIPIENTS}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildFeedbackGmailUrl(options: FeedbackDraftOptions = {}): string {
  const subject = (options.subject ?? FEEDBACK_DEFAULT_SUBJECT).trim() || FEEDBACK_DEFAULT_SUBJECT;
  const body = formatFeedbackBody(options.body ?? FEEDBACK_DEFAULT_BODY, options.appVersion);
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    FEEDBACK_MAILTO_RECIPIENTS
  )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildFeedbackCopyText(options: FeedbackDraftOptions = {}): string {
  const subject = (options.subject ?? FEEDBACK_DEFAULT_SUBJECT).trim() || FEEDBACK_DEFAULT_SUBJECT;
  const body = formatFeedbackBody(options.body ?? FEEDBACK_DEFAULT_BODY, options.appVersion);
  return `To: ${FEEDBACK_RECIPIENTS_DISPLAY}\nSubject: ${subject}\n\n${body}`;
}
