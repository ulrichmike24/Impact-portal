import type { ProfileType } from '../types/domain';

export type PrimaryAccountSpace = 'professional' | 'entrepreneur' | 'company';

export function getPrimaryAccountSpace(profileTypes?: ProfileType[]): PrimaryAccountSpace {
  if (!profileTypes || profileTypes.length === 0) {
    return 'professional';
  }
  if (profileTypes.includes('company') || profileTypes.includes('organization')) {
    return 'company';
  }
  if (profileTypes.includes('entrepreneur')) {
    return 'entrepreneur';
  }
  return 'professional';
}

export function getPrimaryDashboardPath(profileTypes?: ProfileType[]): string {
  const space = getPrimaryAccountSpace(profileTypes);
  if (space === 'company') return '/dashboard/company';
  if (space === 'entrepreneur') return '/dashboard/entrepreneur';
  return '/dashboard';
}

export function isPathInSpace(pathname: string, space: PrimaryAccountSpace): boolean {
  if (space === 'company') {
    return pathname.startsWith('/dashboard/company');
  }
  if (space === 'entrepreneur') {
    return pathname.startsWith('/dashboard/entrepreneur');
  }
  return (
    pathname.startsWith('/dashboard') &&
    !pathname.startsWith('/dashboard/entrepreneur') &&
    !pathname.startsWith('/dashboard/company')
  );
}
