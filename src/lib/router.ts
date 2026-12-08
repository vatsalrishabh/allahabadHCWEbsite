import { useEffect, useState } from 'react';
import { ADVOCATE_PROFILE, CHAMBER_ADDRESSES } from './chamberConfig';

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
    description: `Apply online for Allahabad High Court certified copies with instant pricing, live registry tracking, and India Post delivery. Counsel by ${ADVOCATE_PROFILE.fullName}, ${CHAMBER_ADDRESSES.highCourtChamber.shortName}, Roll ${ADVOCATE_PROFILE.rollNumber}.`,
  },
  '/certified-copies': {
    title: 'Certified Copies High Court Allahabad | Apply Online & Fee Calculator',
    description: `Apply online for Allahabad High Court certified order copies with page-based pricing, India Post home delivery, or ${CHAMBER_ADDRESSES.highCourtChamber.shortName} pickup.`,
  },
  '/track-status': {
    title: 'Track Certified Copy Status Live | High Court Allahabad',
    description: `Track your Allahabad High Court certified copy application in real time from Registry filing and stamping to India Post dispatch or ${CHAMBER_ADDRESSES.highCourtChamber.shortName} pickup.`,
  },
  '/evidence-vault': {
    title: 'Secure Case Evidence Upload | Adv. Dinesh Chandra Dwivedi',
    description: `Submit case annexures, FIR copies, deeds, and lower-court orders securely to ${CHAMBER_ADDRESSES.highCourtChamber.name} with SHA-256 integrity verification.`,
  },
  '/practice': {
    title: 'Advocate Dinesh Chandra Dwivedi | High Court Allahabad Counsel',
    description: `High Court & Tribunal litigation in Writ-A, Writ-B (Land/DDC/Consolidation), Writ-C (Rent Control/DRT/Electricity/Civil), PIL, Company/NCLT, CAT/AFT/RERA, Criminal & Bail. Bar Council of U.P. ${ADVOCATE_PROFILE.barCouncilReg}, Roll ${ADVOCATE_PROFILE.rollNumber}.`,
  },
  '/workspace': {
    title: 'Litigation Drafting & Client Workspace | Adv. D. C. Dwivedi',
    description:
      'Role-protected chamber workspace for Writ and Bail drafting via Google Docs & Drive, upcoming court hearing calendars, Google Meet conferences, and Annexure review.',
  },
  '/chamber': {
    title: `${CHAMBER_ADDRESSES.highCourtChamber.shortName} & ${CHAMBER_ADDRESSES.officeChamber.shortName} | High Court Allahabad Contact`,
    description: `Visit ${CHAMBER_ADDRESSES.highCourtChamber.name} or Chamber at ${CHAMBER_ADDRESSES.officeChamber.name}. Direct phone: ${ADVOCATE_PROFILE.officialPhone}.`,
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
