import { useEffect, useState } from 'react';

export type Route =
  | { view: 'forest'; letter?: string }
  | { view: 'tree'; bi: string; root?: string; verb?: string }
  | { view: 'about' }
  | { view: 'space'; x?: string; y?: string; z?: string; f?: string };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  if (parts[0] === 'tree' && parts[1]) {
    return { view: 'tree', bi: parts[1], root: parts[2], verb: parts[3] };
  }
  if (parts[0] === 'letter' && parts[1]) return { view: 'forest', letter: parts[1] };
  if (parts[0] === 'about') return { view: 'about' };
  if (parts[0] === 'space') {
    const letter = (p?: string) => (p && p !== '-' ? p : undefined);
    return { view: 'space', x: letter(parts[1]), y: letter(parts[2]), z: letter(parts[3]), f: parts[4] };
  }
  return { view: 'forest' };
}

export function hrefTree(bi: string, root?: string, verb?: string): string {
  const parts = ['tree', bi];
  if (root) parts.push(root);
  if (root && verb) parts.push(verb);
  return '#/' + parts.map(encodeURIComponent).join('/');
}

/**
 * The letter space, with a letter chosen on any of its three axes (first, second,
 * third radical) and, after them, the key of a field of meaning to light up.
 */
export function hrefSpace(x?: string, y?: string, z?: string, field?: string): string {
  const parts = [x, y, z].map((l) => (l ? encodeURIComponent(l) : '-'));
  if (field) parts.push(encodeURIComponent(field));
  // «-» only holds the place of a letter that something follows
  else while (parts.length > 0 && parts[parts.length - 1] === '-') parts.pop();
  return '#/space' + parts.map((p) => '/' + p).join('');
}

export function navigate(href: string) {
  if (location.hash !== href) location.hash = href;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
