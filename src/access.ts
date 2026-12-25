export function landing(role?: string) {
  switch (role) {
    case 'sales':
      return '/subscriptions';
    case 'finance':
      return '/billing';
    case 'support':
      return '/support/tickets';
    default:
      return '/';
  }
}
export function permitted(role: string | undefined, path: string) {
  return role === 'platform_owner' || path === '/security' || path === landing(role);
}
