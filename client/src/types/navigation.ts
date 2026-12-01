export type PublicRoute = 'login' | 'register';

export type MainRoute =
  | 'dashboard'
  | 'raspberry'
  | 'anilist'
  | 'files'
  | 'media'
  | 'backup'
  | 'debug';

export interface MainNavItem {
  id: MainRoute;
  label: string;
}
