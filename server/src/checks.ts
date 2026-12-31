import type { AssetContent, AssetKind, ChannelType, CheckIssue } from './types.js';

export const CHANNEL_LIMITS: Record<
  ChannelType,
  { headlineMax?: number; descriptionMax?: number; bodyMax?: number }
> = {
  google_search: { headlineMax: 30, descriptionMax: 90 },
  meta: { headlineMax: 40, descriptionMax: 125 },
  linkedin: { headlineMax: 70, descriptionMax: 150 },
  retargeting: { headlineMax: 40, descriptionMax: 100 },
  organic: { headlineMax: 80, descriptionMax: 280 },
  email: { headlineMax: 60, descriptionMax: 150 },
};

const FORBIDDEN_PROMISE_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  {
    regex: /\bguarantee[ds]?\s+(admission|acceptance|a\s+spot|entry|job|placement|employment|salary|scholarship|degree|outcome)/i,
    reason: 'Text must not guarantee admission, placement, or outcomes.',
  },
  {
    regex: /\b100%\s*(job|placement|employment|acceptance|admission|success|scholarship|graduation)/i,
    reason: 'Text must not promise 100% admission or career outcomes.',
  },
  {
    regex: /\b(assured|certain|automatic)\s+(admission|acceptance|placement|job|scholarship)/i,
    reason: 'Text must not imply assured or automatic admission/outcomes.',
  },
  {
    regex: /\bwill\s+(definitely|certainly|surely)\s+(get\s+in|be\s+admitted|land\s+a\s+job|get\s+hired)/i,
    reason: 'Text must not promise admission or hiring outcomes.',
  },
  {
    regex: /\bpromised?\s+(admission|placement|job|outcomes?)/i,
    reason: 'Text must not promise admission or outcomes.',
  },
];

function collectText(content: AssetContent): string {
  const parts: string[] = [];
  if (typeof content.headline === 'string') parts.push(content.headline);
  if (typeof content.subheadline === 'string') parts.push(content.subheadline);
  if (typeof content.description === 'string') parts.push(content.description);
  if (typeof content.body === 'string') parts.push(content.body);
  if (typeof content.cta === 'string') parts.push(content.cta);
  if (Array.isArray(content.highlights)) {
    for (const h of content.highlights) {
      if (typeof h === 'string') parts.push(h);
    }
  }
  return parts.join(' ');
}

export function runAssetChecks(
  kind: AssetKind,
  channel: ChannelType | null,
  content: AssetContent
): CheckIssue[] {
  const issues: CheckIssue[] = [];

  // 1. Channel character limits for ad copy
  if (kind === 'ad_copy' && channel && CHANNEL_LIMITS[channel]) {
    const limits = CHANNEL_LIMITS[channel];
    if (
      limits.headlineMax !== undefined &&
      typeof content.headline === 'string' &&
      content.headline.length > limits.headlineMax
    ) {
      issues.push({
        code: 'HEADLINE_TOO_LONG',
        severity: 'error',
        field: 'headline',
        message: `${channel.replace('_', ' ')} headline is ${content.headline.length} characters (max ${limits.headlineMax}).`,
      });
    }
    if (
      limits.descriptionMax !== undefined &&
      typeof content.description === 'string' &&
      content.description.length > limits.descriptionMax
    ) {
      issues.push({
        code: 'DESCRIPTION_TOO_LONG',
        severity: 'error',
        field: 'description',
        message: `${channel.replace('_', ' ')} description is ${content.description.length} characters (max ${limits.descriptionMax}).`,
      });
    }
  }

  // 2. Forbidden promises of admission or outcomes across all assets
  const fullText = collectText(content);
  for (const rule of FORBIDDEN_PROMISE_PATTERNS) {
    if (rule.regex.test(fullText)) {
      issues.push({
        code: 'FORBIDDEN_PROMISE',
        severity: 'error',
        message: rule.reason,
      });
      break;
    }
  }

  // 3. Registration form must include an email-consent field
  if (kind === 'registration_form') {
    const fields = Array.isArray(content.fields) ? content.fields : [];
    const hasEmailConsent = fields.some(
      (f) =>
        f.type === 'checkbox' &&
        /consent|opt[-_ ]?in|email/i.test(`${f.name} ${f.label}`)
    );
    if (!hasEmailConsent) {
      issues.push({
        code: 'MISSING_EMAIL_CONSENT',
        severity: 'error',
        field: 'fields',
        message: 'Registration form must include an email-consent checkbox field.',
      });
    }
  }

  return issues;
}
