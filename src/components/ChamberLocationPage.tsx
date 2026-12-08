import { Building2, Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
import { ChamberAdminDesk } from './ChamberAdminDesk';
import { ChamberMapSection } from './ChamberMapSection';
import { CHAMBER_ADDRESSES, ADVOCATE_PROFILE } from '../lib/chamberConfig';
import {
  getOfficialWhatsAppHref,
  OFFICIAL_PHONE_DISPLAY,
  OFFICIAL_TEL_HREF,
} from '../lib/contact';
import type { AppRoute } from '../lib/router';

interface ChamberLocationPageProps {
  isAdmin: boolean;
  onNavigate: (route: AppRoute) => void;
}

export function ChamberLocationPage({ isAdmin, onNavigate }: ChamberLocationPageProps) {
  return (
    <div className="bg-[#F7F8FA]">
      <section className="py-16 max-w-7xl mx-auto px-6 space-y-12">
        <div className="max-w-3xl">
          <p className="text-xs font-mono tracking-widest uppercase text-[#9A732E] mb-3">
            Prayagraj Offices & Court Chamber
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#0F172A] tracking-tight text-balance">
            {CHAMBER_ADDRESSES.highCourtChamber.name} & {CHAMBER_ADDRESSES.officeChamber.name}
          </h1>
          <p className="mt-3 text-base text-slate-600 leading-relaxed">
            In-person certified copy collections, Vakalatnama signings, and scheduled legal conferences with {ADVOCATE_PROFILE.fullName} (Enrolment: Bar Council of U.P. {ADVOCATE_PROFILE.barCouncilReg} · Roll {ADVOCATE_PROFILE.rollNumber} · {ADVOCATE_PROFILE.aorNumber}).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="bg-white border border-slate-200 p-7 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#9A732E]">
              <Building2 className="w-4 h-4 text-[#B08639]" />
              <span>Chamber in High Court</span>
            </div>
            <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
              {CHAMBER_ADDRESSES.highCourtChamber.name}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              High Court of Judicature at Allahabad, Prayagraj, Uttar Pradesh ({CHAMBER_ADDRESSES.highCourtChamber.pinCode}). Primary counter for certified copy pickups, urgent mentions, and High Court registry filings.
            </p>
            <div className="pt-2 flex items-center gap-2 text-xs text-slate-500">
              <Clock className="w-3.5 h-3.5 text-[#B08639]" />
              <span>{CHAMBER_ADDRESSES.highCourtChamber.hours}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 p-7 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#9A732E]">
              <MapPin className="w-4 h-4 text-[#B08639]" />
              <span>{CHAMBER_ADDRESSES.officeChamber.areaTitle}</span>
            </div>
            <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
              {CHAMBER_ADDRESSES.officeChamber.name}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {CHAMBER_ADDRESSES.officeChamber.streetAddress}, {CHAMBER_ADDRESSES.officeChamber.city}, {CHAMBER_ADDRESSES.officeChamber.state} ({CHAMBER_ADDRESSES.officeChamber.pinCode}). Evening client consultations, detailed brief drafting, document inspection, and conference reviews by appointment.
            </p>
            <div className="pt-2 flex items-center gap-2 text-xs text-slate-500">
              <Clock className="w-3.5 h-3.5 text-[#B08639]" />
              <span>{CHAMBER_ADDRESSES.officeChamber.hours}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 p-7 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#9A732E]">
              <Phone className="w-4 h-4 text-[#B08639]" />
              <span>Office & Mobile Telephone</span>
            </div>
            <h2 className="font-serif text-2xl font-semibold font-mono tabular-nums text-[#0F172A]">
              <a href={OFFICIAL_TEL_HREF} className="hover:text-[#9A732E] transition-colors">
                {OFFICIAL_PHONE_DISPLAY}
              </a>
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Direct chamber office and mobile line for urgent bail/stay briefings, Speed Post dispatch follow-ups, and consultation scheduling.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <a
                href={OFFICIAL_TEL_HREF}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-[#D4AF6A]" />
                Call Now
              </a>
              <a
                href={getOfficialWhatsAppHref()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={() => onNavigate('/practice')}
                className="text-xs font-medium text-[#9A732E] hover:underline cursor-pointer"
              >
                Book Online →
              </button>
            </div>
          </div>
        </div>

        <ChamberMapSection />
      </section>

      <ChamberAdminDesk isAdmin={isAdmin} />
    </div>
  );
}
