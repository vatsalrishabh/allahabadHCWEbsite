import { useEffect, useState } from 'react';

export type AppRoute =
  | '/'
  | '/certified-copies'
  | '/track-status'
  | '/evidence-vault'
  | '/practice'
  | '/workspace'
  | '/chamber';

export interface RouteSeoMeta {
  title: string;
  description: string;
}

export const ROUTE_SEO: Record<AppRoute, RouteSeoMeta> = {
  '/': {
    title: 'Advocate High Court Allahabad | Certified Copies Online',
    description:
      'Apply online for Allahabad High Court certified copies with instant pricing, live registry tracking, and India Post delivery. Counsel by Adv. Dinesh Chandra Dwivedi, Chamber 4, Roll 10545.',
  },
  '/certified-copies': {
    title: 'Certified Copies High Court Allahabad | Apply Online & Fee Calculator',
    description:
      'Apply online for Allahabad High Court certified order copies with page-based pricing, India Post home delivery, or Chamber No. 4 pickup.',
  },
  '/track-status': {
    title: 'Track Certified Copy Status Live | High Court Allahabad',
    description:
      'Track your Allahabad High Court certified copy application in real time from Registry filing and stamping to India Post dispatch or Chamber No. 4 pickup.',
  },
  '/evidence-vault': {
    title: 'Secure Case Evidence Upload | Adv. Dinesh Chandra Dwivedi',
    description:
      'Submit case annexures, FIR copies, deeds, and lower-court orders securely to Chamber No. 4, High Court Allahabad with SHA-256 integrity verification.',
  },
  '/practice': {
    title: 'Advocate Dinesh Chandra Dwivedi | High Court Allahabad Counsel',
    description:
      'All-jurisdiction High Court litigation in Writ, Criminal, Bail, Civil, Service, Family & Revenue matters. Bar Council of U.P. 5471/2008, Roll 10545, A/D0646/2013.',
  },
  '/workspace': {
    title: 'Litigation Drafting & Client Workspace | Adv. D. C. Dwivedi',
    description:
      'Role-protected chamber workspace for Writ and Bail drafting via Google Docs & Drive, upcoming court hearing calendars, Google Meet conferences, and Annexure review.',
  },
  '/chamber': {
    title: 'Chamber No. 4 & Salori Office | High Court Allahabad Contact',
    description:
      'Visit Chamber No. 4 at High Court of Judicature at Allahabad or Office at 8A/2, Salori, Allahabad. Direct phone: 9935761632.',
  },
};

export function normalizeRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (
    clean === '/' ||
    clean === '/certified-copies' ||
    clean === '/track-status' ||
    clean === '/evidence-vault' ||
    clean === '/practice' ||
    clean === '/workspace' ||
    clean === '/chamber'
  ) {
    return clean;
  }
  return '/';
}

export function navigateTo(route: AppRoute) {
  const current = normalizeRoute(window.location.pathname);
  if (current !== route) {
    window.history.pushState({}, '', route);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setMetaTag(selector: string, attrName: 'name' | 'property', attrValue: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function useAppRoute(): [AppRoute, (route: AppRoute) => void] {
  const [route, setRoute] = useState<AppRoute>(() =>
    normalizeRoute(window.location.pathname),
  );

  useEffect(() => {
    const onPopState = () => {
      setRoute(normalizeRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const seo = ROUTE_SEO[route];
    document.title = seo.title;
    setMetaTag('meta[name="description"]', 'name', 'description', seo.description);
    setMetaTag('meta[property="og:title"]', 'property', 'og:title', seo.title);
    setMetaTag('meta[property="og:description"]', 'property', 'og:description', seo.description);
    setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', seo.title);
    setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', seo.description);

    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);
  }, [route]);

  return [route, navigateTo];
}
