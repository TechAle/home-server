/** Types for the portfolio skills ratings. */

export interface SkillRecord {
  /** Lowercased key shared by the stacks/languages tables. */
  slug: string;
  /** Display name as it appears in the project files. */
  name: string;
  /** 1..5 in 0.5 steps, or null when not rated. */
  score: number | null;
  favourite: boolean;
}

/** Public JSON: object keyed by slug, ready for the portfolio. */
export type SkillsCatalog = Record<
  string,
  { name: string; score: number | null; favourite: boolean }
>;
