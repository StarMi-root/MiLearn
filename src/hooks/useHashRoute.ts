import { useEffect, useState } from 'react';
import type { Route, RouteName } from '../types';
import { parseHash } from '../lib/format';

const ROUTES: RouteName[] = [
  'home',
  'analysis',
  'knowledge',
  'review',
  'mistakes',
  'materials',
  'favorites',
  'search',
  'themes',
  'settings',
  'exam',
];

function readRoute(): Route {
  const { route, id } = parseHash(window.location.hash);
  if (!ROUTES.includes(route as RouteName)) return { name: 'home' };
  if (route === 'exam' && !id) return { name: 'home' };
  return { name: route as RouteName, id };
}

export function pathFor(route: RouteName, id?: string): string {
  return id ? `#/${route}/${encodeURIComponent(id)}` : `#/${route}`;
}

export interface RouteState {
  route: Route;
  direction: 'forward' | 'back';
  key: number;
}

export function useHashRoute() {
  const [state, setState] = useState<RouteState>(() => ({
    route: readRoute(),
    direction: 'forward',
    key: 0,
  }));

  useEffect(() => {
    let internal = false;
    const handleHash = () => {
      setState((prev) => ({
        route: readRoute(),
        direction: internal ? 'forward' : 'back',
        key: prev.key + 1,
      }));
      internal = false;
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    const markInternal = () => {
      internal = true;
    };
    window.addEventListener('hashchange', handleHash);
    window.addEventListener('mileen:navigate', markInternal);
    return () => {
      window.removeEventListener('hashchange', handleHash);
      window.removeEventListener('mileen:navigate', markInternal);
    };
  }, []);

  const navigate = (route: RouteName, id?: string) => {
    const target = pathFor(route, id);
    if (window.location.hash === target) return;
    window.dispatchEvent(new Event('mileen:navigate'));
    window.location.hash = target;
  };

  const back = (fallback: RouteName = 'home') => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      navigate(fallback);
    }
  };

  return { ...state, navigate, back };
}
