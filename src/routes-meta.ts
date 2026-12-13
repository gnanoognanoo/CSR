export interface RouteMeta {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly ssg: boolean;
}

const DEFAULT_DESCRIPTION =
  'CSR-RIT — Community for Super Intelligence & Robotics. A student-led multidisciplinary engineering community at Rajalakshmi Institute of Technology, Chennai.';

export const ROUTE_META: readonly RouteMeta[] = [
  {
    path: '/',
    title: 'CSR-RIT — Rajalakshmi Institute of Technology',
    description: DEFAULT_DESCRIPTION,
    ssg: true,
  },
  {
    path: '/announcements',
    title: 'Announcements — CSR-RIT',
    description: 'Latest updates, opportunities, events, and community notices from CSR-RIT at Rajalakshmi Institute of Technology.',
    ssg: true,
  },
  {
    path: '/committee',
    title: 'Core Committee — CSR-RIT',
    description: 'Meet the Executive Leadership, Core Board, and Operations Council leading CSR-RIT.',
    ssg: true,
  },
  {
    path: '/projects',
    title: 'Projects — CSR-RIT',
    description: 'Explore technical projects and engineering prototypes across the seven divisions of CSR-RIT.',
    ssg: true,
  },
  {
    path: '/members',
    title: 'Member Portfolio — CSR-RIT',
    description: 'Browse student engineers, division leads, and builders across the seven technical divisions of CSR-RIT.',
    ssg: true,
  },
  {
    path: '/join',
    title: 'Join Community — CSR-RIT',
    description: 'Apply to join one of the seven technical divisions at CSR-RIT, Rajalakshmi Institute of Technology.',
    ssg: true,
  },
  {
    path: '/login',
    title: 'Sign In — CSR-RIT',
    description: 'Sign in to the CSR-RIT Member Portal and Executive Administration console.',
    ssg: true,
  },
  {
    path: '/portal',
    title: 'Member Portal — CSR-RIT',
    description: 'Manage your CSR-RIT member dossier, portfolio links, and division profile.',
    ssg: false,
  },
  {
    path: '/admin',
    title: 'Admin Portal — CSR-RIT',
    description: 'CSR-RIT Executive Administration, member roster, RBAC, and cohort admissions console.',
    ssg: false,
  },
] as const;

export const SSG_ROUTES = ROUTE_META.filter(route => route.ssg);

export function normalizeRoutePath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

export function getRouteMeta(pathname: string): RouteMeta {
  const normalized = normalizeRoutePath(pathname);
  return (
    ROUTE_META.find(route => route.path === normalized) ?? {
      path: normalized,
      title: 'CSR-RIT — Rajalakshmi Institute of Technology',
      description: DEFAULT_DESCRIPTION,
      ssg: false,
    }
  );
}
