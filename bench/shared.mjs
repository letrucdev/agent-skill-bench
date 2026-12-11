// Values shared by the engine, the MCP server and the dashboard. No Node imports: the browser bundle uses it too.

export const Condition = /** @type {const} */ ({ With: 'with', Without: 'without' });
export const CONDITIONS = /** @type {const} */ ([Condition.With, Condition.Without]);

// Stored in status.json; the values are kept as they were so older runs still read.
export const Phase = /** @type {const} */ ({
  Queued: 'queued', Running: 'running agents', Judging: 'judging', Done: 'done', Cancelled: 'cancelled', Failed: 'failed',
});

export const Outcome = /** @type {const} */ ({ Win: 'win', Tie: 'tie', Loss: 'loss' });
export const AssertType = /** @type {const} */ ({ Contains: 'contains', Regex: 'regex', Command: 'command' });

export const DIMENSIONS = /** @type {const} */ (['correctness', 'completeness', 'instruction_following', 'quality', 'safety']);
export const JUDGE_SCALE = /** @type {const} */ ({ min: 1, max: 10 });

// Report languages: the judge writes its rationales in the run's language (named here in English), and the
// dashboard opens in it. Adding one also needs a dashboard dictionary and a translated agent prompt.
export const LANGS = /** @type {const} */ ({ en: 'English', vi: 'Vietnamese' });
export const DEFAULT_LANG = 'en';

export const RUN_DEFAULTS = /** @type {const} */ ({ trials: 3, budgetUsd: 2, judgeBudgetUsd: 1, parallel: 4, timeoutMin: 20 });
export const RUN_LIMITS = /** @type {const} */ ({
  trials: { min: 1, max: 10 }, budgetUsd: { min: 0.1, max: 50 }, parallel: { min: 1, max: 8 },
});
// Cases an agent writes for a suite it builds itself.
export const SUITE_SIZE = /** @type {const} */ ({ min: 6, max: 15 });

// Validation errors the dashboard translates; other errors are shown as they are.
export const ErrorCode = /** @type {const} */ ({
  NoSkillMd: 'no_skill_md', InvalidSkillMd: 'invalid_skill_md', SuiteOrCases: 'suite_or_cases',
  FixtureMissing: 'fixture_missing', UnknownAgent: 'unknown_agent', CustomCommandRequired: 'custom_command_required',
  UnknownRun: 'unknown_run', InvalidInput: 'invalid_input', CaseNeedsCheck: 'case_needs_check',
  InvalidRegex: 'invalid_regex', FileOutsideWorkspace: 'file_outside_workspace',
});

/** An error the caller can fix, with a code and the values its translated message needs. */
export class BenchError extends Error {
  /** @param {string} code @param {Record<string, string>} params @param {string} message */
  constructor(code, params, message) {
    super(message);
    this.code = code;
    this.params = params;
  }
}

const MS_PER_SECOND = 1000;
const PERCENT = 100;
const USD_DIGITS = 3;
// Decimal steps, matching Intl's kilobyte/megabyte/gigabyte units.
const BYTE_STEP = 1000;
const BYTE_UNITS = /** @type {const} */ (['byte', 'kilobyte', 'megabyte', 'gigabyte']);
const BYTE_DIGITS = [0, 0, 1, 2];
const MISSING = '—';

/** Number formatters for one locale; every one of them shows a dash for a missing value. */
export function formatters(locale) {
  /** @param {Intl.NumberFormatOptions} options */
  const nf = (options) => new Intl.NumberFormat(locale, options);
  /** @param {(x: number) => string} format */
  const orDash = (format) => (/** @type {number | null | undefined} */ x) => (x == null ? MISSING : format(x));
  return {
    pct: orDash((x) => nf({ style: 'percent', maximumFractionDigits: 0 }).format(x)),
    signedPct: orDash((x) => nf({ style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(x)),
    /** Percentage points of a rate difference. */
    pts: orDash((x) => `${nf({ maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(x * PERCENT)} pp`),
    num: (/** @type {number | null | undefined} */ x, digits = 0) =>
      (x == null ? MISSING : nf({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x)),
    usd: (/** @type {number | null | undefined} */ x, digits = USD_DIGITS) =>
      (x == null ? MISSING : nf({ style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x)),
    bytes: orDash((n) => {
      const i = Math.min(n > 0 ? Math.floor(Math.log(n) / Math.log(BYTE_STEP)) : 0, BYTE_UNITS.length - 1);
      return nf({ style: 'unit', unit: BYTE_UNITS[i], unitDisplay: 'short', maximumFractionDigits: BYTE_DIGITS[i] }).format(n / BYTE_STEP ** i);
    }),
    secs: orDash((ms) => nf({ style: 'unit', unit: 'second', unitDisplay: 'narrow', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ms / MS_PER_SECOND)),
  };
}
