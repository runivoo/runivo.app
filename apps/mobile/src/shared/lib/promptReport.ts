import { appAlert } from '@mobile/shared/components/AppAlert';
import { AI_REPORT_REASONS, reportAiReply, reportContent, REPORT_REASONS, type ReportableContent, type ReportReason } from '../services/safetyService';

const ASKED: ReportReason[] = ['harassment', 'spam', 'inappropriate', 'other'];

/**
 * Ask why, send the report, say thanks. One flow for every kind of content so
 * the wording and behaviour are the same wherever someone taps "Report"
 * (App Store Guideline 1.2: a visible way to report objectionable content).
 */
export function promptReport(type: ReportableContent, id: string, noun: string): void {
  ask(`Report this ${noun}`, REPORT_REASONS.filter(r => ASKED.includes(r.id)), reason => reportContent(type, id, reason));
}

/** The same flow for a PaceX reply (Google Play: AI output can be reported in the app). */
export function promptReportAiReply(content: string): void {
  ask('Report this reply', AI_REPORT_REASONS, reason => reportAiReply(content, reason));
}

function ask<R extends string>(title: string, reasons: { id: R; label: string }[], report: (reason: R) => Promise<void>): void {
  const send = async (reason: R) => {
    try {
      await report(reason);
      appAlert('Thanks, we got it', 'We review every report and act within 24 hours if it breaks our rules.');
    } catch {
      appAlert("Couldn't send the report", 'Check your connection and try again.');
    }
  };
  appAlert(title, 'What is wrong with it?', [
    ...reasons.map(r => ({ text: r.label, onPress: () => { void send(r.id); } })),
    { text: 'Cancel', style: 'cancel' as const },
  ]);
}

/**
 * Props for the view that shows a PaceX reply: a long press, or the screen
 * reader's "Report" action, opens the report flow for that text.
 */
export function aiReportProps(text: string) {
  const report = () => promptReportAiReply(text);
  return {
    onLongPress: report,
    delayLongPress: 400,
    accessibilityHint: 'Long press to report this reply',
    accessibilityActions: [{ name: 'report', label: 'Report this reply' }],
    onAccessibilityAction: report,
  };
}
