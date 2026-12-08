export const ADVOCATE_PROFILE = {
  fullName: 'Mr. Dinesh Chandra Dwivedi',
  displayTitle: 'D. C. Dwivedi, Advocate',
  fatherName: 'Parmanand Dwivedi',
  barCouncilReg: '5471/2008',
  enrolmentDate: '05-11-2008',
  rollNumber: '10545',
  aorNumber: 'A/D0646/2013',
  officialPhone: '9935761632',
  officialPhoneE164: '+919935761632',
  officialPhoneDisplay: '+91 9935761632',
} as const;

/**
 * Single Source of Truth for Chamber & Office Addresses.
 * Updating `CHAMBER_ADDRESSES.officeChamber` updates every page, map target,
 * consultation option, top bar, footer, and SEO metadata automatically.
 */
export const CHAMBER_ADDRESSES = {
  highCourtChamber: {
    key: 'high_court' as const,
    name: 'Chamber No. 4, High Court Allahabad',
    shortName: 'Chamber No. 4',
    streetAddress: 'Chamber No. 4, High Court of Judicature at Allahabad',
    city: 'Prayagraj',
    state: 'Uttar Pradesh',
    stateCode: 'UP',
    pinCode: '211001',
    hours: '10:00 AM – 4:30 PM (Court Working Days)',
    mapQuery: 'High Court of Judicature at Allahabad, Prayagraj, Uttar Pradesh',
  },
  officeChamber: {
    key: 'office_chamber' as const,
    name: 'C-309 Manas Vihar Apartment, Naini, Prayagraj',
    shortName: 'Naini Chamber (C-309 Manas Vihar)',
    areaTitle: 'Naini Chamber & Residence Office',
    streetAddress: 'C-309 Manas Vihar Apartment, Naini',
    city: 'Prayagraj',
    state: 'Uttar Pradesh',
    stateCode: 'UP',
    pinCode: '211008',
    hours: '6:00 PM – 9:00 PM (By Prior Appointment)',
    mapQuery: 'Manas Vihar Apartment, Naini, Prayagraj, Uttar Pradesh 211008',
  },
} as const;

export interface PracticeAreaDefinition {
  index: string;
  code: string;
  title: string;
  detail: string;
  highlights: string[];
}

export const PRACTICE_AREAS: PracticeAreaDefinition[] = [
  {
    index: '01',
    code: 'WRIT-B · DDC & LAND',
    title: 'Writ-B: Land Disputes, Consolidation & DDC Cases',
    detail:
      'High Court Writ-B challenges against orders of the Deputy Director of Consolidation (DDC), Settlement Officer of Consolidation (SOC), Consolidation Officer (CO), and Board of Revenue under the U.P. Consolidation of Holdings Act, U.P. Revenue Code 2006, and U.P. ZA & LR Act.',
    highlights: [
      'DDC / SOC / CO Consolidation Revisions',
      'Board of Revenue & Mutation Appeals',
      'Chak Allotment & Title Declarations',
      'Gaon Sabha & Agricultural Land Disputes',
    ],
  },
  {
    index: '02',
    code: 'WRIT-C · CIVIL & RENT',
    title: 'Writ-C: Rent Control, DRT, Electricity & Civil Writs',
    detail:
      'Article 226 miscellaneous civil writs covering Rent Control & Eviction (U.P. Act 13 of 1972 & Urban Premises Tenancy Act), DRT / SARFAESI bank auctions, UPPCL electricity theft & billing disputes, university/college affiliation & exams, police protection, municipal/PDA demolition & tender writs.',
    highlights: [
      'Rent Control Release, Eviction & Rent Fixation',
      'DRT / SARFAESI Possession & Auction Challenges',
      'Electricity (UPPCL) Disconnection & Assessments',
      'University, Police Protection & Municipal Writs',
    ],
  },
  {
    index: '03',
    code: 'PIL · DIVISION BENCH',
    title: 'PIL Matters (Public Interest Litigation)',
    detail:
      'Civil & Criminal Public Interest Litigations under Chapter XXII Rule 1(3-A) of the Allahabad High Court Rules before Hon’ble Division Benches concerning encroachment on public utility / Gaon Sabha land & ponds, civic amenities, environment protection, and statutory public accountability.',
    highlights: [
      'Gaon Sabha / Public Utility Land Encroachment',
      'Civic Infrastructure, Waterbodies & Environment',
      'Statutory Misfeasance & Public Duty Enforcement',
      'Division Bench Article 226 PIL Drafting',
    ],
  },
  {
    index: '04',
    code: 'COMPANY & NCLT',
    title: 'Company Matters, NCLT & Commercial Disputes',
    detail:
      'Original Company Petitions & Applications before the Company Judge, NCLT / NCLAT insolvency (IBC) & oppression-mismanagement matters, winding-up/restoration, Commercial Court appeals, Arbitration (Sec. 9, 11 & 34), and cheque dishonour (NI Act).',
    highlights: [
      'Company Petitions & Company Applications',
      'NCLT / NCLAT Insolvency & Corporate Disputes',
      'Arbitration & Commercial Court Appeals',
      'Banking, Recovery & NI Act Sec. 138 Matters',
    ],
  },
  {
    index: '05',
    code: 'TRIBUNALS · CAT / AFT / RERA',
    title: 'Tribunals Matters (CAT, DRT, AFT, UPPST & RERA)',
    detail:
      'Specialized advocacy before Central Administrative Tribunal (CAT Allahabad), Debt Recovery Tribunal (DRT & DRAT), Armed Forces Tribunal (AFT), U.P. Public Services Tribunal (UPPST), UP-RERA, GST / Income Tax Appellate Tribunals, and Consumer Commissions.',
    highlights: [
      'CAT & U.P. Public Services Tribunal (UPPST)',
      'DRT / DRAT Securitization & Recovery',
      'Armed Forces Tribunal (AFT) & UP-RERA',
      'GST / Tax Tribunals & Consumer Commissions',
    ],
  },
  {
    index: '06',
    code: 'WRIT-A · SERVICE',
    title: 'Writ-A: Service, Education & Departmental Matters',
    detail:
      'Representation for government servants, Basic/Secondary/Higher Education teachers, and police personnel in transfer, suspension, dismissal, disciplinary inquiries, seniority, promotion, and pensionary benefit disputes.',
    highlights: [
      'Suspension, Termination & Inquiry Challenges',
      'Basic & Higher Education Teacher Service',
      'Police, PAC & Departmental Service Writs',
      'Promotion, Seniority & Retiral Dues',
    ],
  },
  {
    index: '07',
    code: 'CRIMINAL · BAIL & 482',
    title: 'Criminal Appeals, Bail & U/S 482 CrPC / BNSS',
    detail:
      'Regular and anticipatory bail applications, Section 482 CrPC / Section 528 BNSS quashing petitions, criminal revisions, Gangsters Act / Special Act defence, and High Court criminal appeals.',
    highlights: [
      'Regular & Anticipatory Bail Applications',
      'FIR & Charge-Sheet Quashing (482 / BNSS)',
      'Criminal Appeals, Revisions & Stay of Arrest',
      'NDPS, Gangsters & Special Court Matters',
    ],
  },
  {
    index: '08',
    code: 'CIVIL & FAMILY',
    title: 'Civil Litigation, First & Second Appeals & Matrimonial',
    detail:
      'Title and injunction suits, First & Second Appeals (Sections 96 & 100 CPC), civil revisions, Article 227 supervisory petitions, partition, specific performance, and Family Court matrimonial appeals.',
    highlights: [
      'First & Second Appeals (CPC Sec. 96 & 100)',
      'Article 227 Civil Supervisory Petitions',
      'Injunction, Partition & Specific Performance',
      'Matrimonial, Maintenance & Guardianship',
    ],
  },
];
