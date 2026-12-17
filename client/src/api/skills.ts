import type {
  ProjectSyncSummary,
  SkillEntry,
  SkillsCatalog,
} from '../types/api';
import {request} from './client';

export type SkillUpdates = Record<
  string,
  Partial<Pick<SkillEntry, 'score' | 'favourite' | 'description'>>
>;

/** Every current stack/language (unrated included) for the Debug editor. */
export function fetchSkills(): Promise<SkillsCatalog> {
  return request<SkillsCatalog>('/skills/all');
}

/** Save one or more skill changes; the server returns the full catalog. */
export function updateSkills(updates: SkillUpdates): Promise<SkillsCatalog> {
  return request<SkillsCatalog>('/skills', {method: 'POST', body: updates});
}

/** Force a GitHub sync of the portfolio projects. */
export function syncProjects(): Promise<ProjectSyncSummary> {
  return request<ProjectSyncSummary>('/projects/sync', {method: 'POST'});
}
