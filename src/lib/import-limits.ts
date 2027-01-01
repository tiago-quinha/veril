/** Longest statement the AI reads in one go. Longer files are refused rather than cut short. */
export const MAX_STATEMENT_CHARS = 100_000
export const STATEMENT_TOO_LONG = "This file is too long to read in one go. Split it into shorter periods and import each one."
