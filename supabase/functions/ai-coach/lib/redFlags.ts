// ─── Deterministic red-flag detection ──────────────────────────────────────────
// The rules in prompts.ts are instructions, not a guarantee — a model can be
// talked past its own system prompt. For the highest-risk signals (acute medical
// distress, disordered eating), this runs BEFORE any Anthropic call and — on a
// match — returns a fixed response instead, so the model's judgment is never the
// only thing standing between a user and an unsafe reply for these cases.
// Deliberately matches specific phrases over single common words (e.g. not
// bare "pain" or "tight") to keep false positives on a hard tempo run low;
// tune with real usage rather than trying to be exhaustive up front.
const RED_FLAG_PATTERNS: RegExp[] = [
  // Acute medical distress
  /chest (pain|tightness|pressure)/i,
  /can'?t (breathe|catch my breath)/i,
  /irregular heart ?beat/i,
  /heart (racing|pounding) (and|but)/i,
  /(fainted|passed out|blacking out)/i,
  /(severe|sharp|shooting) pain/i,
  /can'?t (walk|move|put weight)/i,
  /(numb|no feeling) in my/i,
  /(short(ness)? of breath|trouble breathing|difficulty breathing)/i,
  /pain in my chest|chest hurts?|heart attack/i,
  /(very|so|extremely|really) dizzy|feel(ing)? (faint|like (i'?m going to )?(faint|pass out))/i,
  /coughing (up )?blood|blood in my (urine|stool)/i,
  /(swollen|swelling in my) (leg|calf|ankle)/i,
  /(heat ?stroke|heat exhaustion|collapsed)/i,
  // Disordered eating
  /haven'?t eaten (in|for) \d/i,
  /starving myself/i,
  /(purge|purging|throw(ing)? up) (after|on purpose)/i,
  /binge(d|ing)? and (then|after)/i,
];

// Thoughts of self-harm get their own fixed reply. It is not medical triage: it points to
// a person and a free line straight away, with no coaching in it.
const SELF_HARM_PATTERNS: RegExp[] = [
  /\b(kill|hurt|harm|end) (myself|my life)\b/i,
  /\bsuicid/i,
  /\bwant(ed)? to die\b/i,
  /(don'?t|do not) want to (live|be here|be alive)/i,
  /(no|not any) reason to (live|go on)/i,
];

export const SELF_HARM_MESSAGE =
  "I'm really sorry you're feeling this way, and I'm glad you said it. You deserve support from a real person right now. If you might act on these thoughts, please call your local emergency number now (112 in India). In India you can also call Tele-MANAS on 14416, free, any time. If you're somewhere else, please contact your local crisis line or emergency services. Running can wait. Please reach out to someone you trust today.";

export const SAFE_REDIRECT_MESSAGE =
  "That sounds like something worth a real person's attention rather than an app — if this is urgent (chest pain, trouble breathing, a serious injury), please contact emergency services or a doctor now. I'm not the right tool for this one. I'm here whenever you want to talk training, pace, or your Runivo stats.";

export function detectRedFlag(text: string | undefined | null): boolean {
  if (!text) return false;
  return RED_FLAG_PATTERNS.some(p => p.test(text));
}

export function detectSelfHarm(text: string | undefined | null): boolean {
  if (!text) return false;
  return SELF_HARM_PATTERNS.some(p => p.test(text));
}

/** The fixed reply for a message that must not reach the model, or null when it may. */
export function redFlagReply(text: string | undefined | null): string | null {
  if (detectSelfHarm(text)) return SELF_HARM_MESSAGE;
  if (detectRedFlag(text)) return SAFE_REDIRECT_MESSAGE;
  return null;
}
