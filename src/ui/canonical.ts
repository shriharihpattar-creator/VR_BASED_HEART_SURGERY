// The app's one address, for showing and copying.
/** This page's address with repeated slashes collapsed, no index.html, and exactly one trailing slash. */
export function canonicalUrl(loc: { origin: string; pathname: string } = location): string {
  const path = (loc.pathname.replace(/\/{2,}/g, '/').replace(/index\.html$/, '').replace(/\/+$/, '') + '/');
  return loc.origin + path;
}

