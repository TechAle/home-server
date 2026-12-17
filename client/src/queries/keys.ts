export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  computer: {
    info: ['computer', 'info'] as const,
    resources: ['computer', 'resources'] as const,
  },
  anilist: {
    status: ['anilist', 'status'] as const,
    toWatch: ['anilist', 'to-watch'] as const,
  },
  foundry: {
    status: ['foundry', 'status'] as const,
  },
  notifications: {
    status: ['notifications', 'status'] as const,
  },
  skills: {
    catalog: ['skills', 'catalog'] as const,
  },
};
