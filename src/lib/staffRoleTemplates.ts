import type { StaffPermission, StaffRole } from '../types/nyvora';

export type AssignableStaffRole = Exclude<StaffRole, 'owner'>;

export interface TeamConditionChecklistItem {
  key:
    | 'understand_duties'
    | 'serve_customers_with_care'
    | 'remain_professional'
    | 'follow_policies'
    | 'no_misuse_access'
    | 'responsive_working_hours'
    | 'protect_user_company_data';
  label: string;
  description: string;
}

export const TEAM_CONDITION_CHECKLIST: TeamConditionChecklistItem[] = [
  {
    key: 'understand_duties',
    label: 'I understand my assigned role and daily duties',
    description: 'I have read my job description, KPIs, and working schedule.',
  },
  {
    key: 'serve_customers_with_care',
    label: 'I will serve Nyvora customers with patience, accuracy, and care',
    description: 'I will treat players respectfully and resolve issues honestly.',
  },
  {
    key: 'remain_professional',
    label: 'I will remain professional at all times',
    description: 'No abusive language, favoritism, or unauthorized side-dealing.',
  },
  {
    key: 'follow_policies',
    label: 'I will follow all Nyvora platform policies and compliance rules',
    description: 'I will follow regional compliance, KYC, and draw-fairness standards.',
  },
  {
    key: 'no_misuse_access',
    label: 'I will never misuse permissions, tools, or company accounts',
    description: 'All actions are logged to an immutable audit trail reviewed by the Owner.',
  },
  {
    key: 'responsive_working_hours',
    label: 'I will remain responsive during my agreed working hours',
    description: 'I will keep my work status updated and complete assigned tasks on time.',
  },
  {
    key: 'protect_user_company_data',
    label: 'I will strictly protect user PII, KYC docs, and company secrets',
    description: 'I will not export, screenshot, or share confidential player or internal records.',
  },
];

export interface StaffRoleTemplate {
  role: AssignableStaffRole;
  label: string;
  shortLabel: string;
  badgeEmoji: string;
  badgeClass: string;
  defaultSchedule: string;
  defaultSalaryNgn: number;
  suggestedSalaryNgn: number;
  defaultJobDescription: string;
  jobDescription: string;
  defaultDuties: string[];
  defaultPermissions: StaffPermission[];
  teamConditions: string;
}

export const STAFF_ROLE_TEMPLATES: Record<AssignableStaffRole, StaffRoleTemplate> = {
  admin: {
    role: 'admin',
    label: 'Administrator',
    shortLabel: 'Admin',
    badgeEmoji: '🛡️',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    defaultSchedule: 'Mon–Sat · 08:30–17:30 WAT (On-call escalations)',
    defaultSalaryNgn: 250000,
    suggestedSalaryNgn: 250000,
    defaultJobDescription:
      'Oversees daily platform operations across game cards, customer support escalations, user safety moderation, announcements, and campaign execution under Owner supervision.',
    jobDescription:
      'Oversees daily platform operations across game cards, customer support escalations, user safety moderation, announcements, and campaign execution under Owner supervision.',
    defaultDuties: [
      'Audit active game cards, ticket queues, and winner fulfillment timelines daily',
      'Escalate financial discrepancies or suspected fraud immediately to the Owner',
      'Coordinate moderator and customer support coverage across shifts',
      'Publish approved platform announcements and verify operational readiness',
    ],
    defaultPermissions: [
      'view_overview',
      'manage_cards',
      'manage_pricing',
      'manage_draws',
      'manage_announcements',
      'manage_users',
      'manage_support',
      'manage_modules',
      'view_financials',
      'manage_ads',
      'view_audit',
    ],
    teamConditions: `NYVORA ADMINISTRATOR AGREEMENT & OPERATIONAL CONDITIONS
1. Fiduciary & Operational Stewardship: As a Nyvora Administrator, you hold elevated access across cards, draws, user accounts, and support queues. Every action you take is permanently logged and auditable by the Platform Owner.
2. Separation of Owner Treasury Duties: Administrators may NEVER attempt to alter platform treasury payouts, self-escalate to Owner, modify staff payroll approvals, or grant unauthorized permissions to third parties.
3. Incident Escalation SLA: Any suspicious account behavior, duplicate-slot anomaly, or payment mismatch must be logged and escalated to the Owner within 15 minutes of discovery.
4. Zero Conflict of Interest: Administrators and their immediate household accounts may not manipulate game draws, leak unreleased card configurations, or exploit internal pricing rules.
5. Confidentiality & Security: Session credentials must remain private, password changes enforced on first login, and no user PII may leave the Nyvora Control Center.`,
  },

  moderator: {
    role: 'moderator',
    label: 'Moderator',
    shortLabel: 'Moderator',
    badgeEmoji: '⚖️',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    defaultSchedule: 'Mon–Sat · 09:00–18:00 WAT (Shift rotation)',
    defaultSalaryNgn: 140000,
    suggestedSalaryNgn: 140000,
    defaultJobDescription:
      'Maintains fair play, healthy card chatrooms, community conduct, and user-submitted advertisement moderation across Nyvora.',
    jobDescription:
      'Maintains fair play, healthy card chatrooms, community conduct, and user-submitted advertisement moderation across Nyvora.',
    defaultDuties: [
      'Review flagged chatroom messages, harassment, or spam in active card rooms',
      'Moderate user-submitted ads against Nyvora safety and compliance standards',
      'Investigate multi-account or suspicious activity flags and document evidence',
      'Apply temporary warnings or escalate ban recommendations with clear reasons',
    ],
    defaultPermissions: [
      'view_overview',
      'manage_users',
      'manage_support',
      'manage_announcements',
      'manage_ads',
    ],
    teamConditions: `NYVORA COMMUNITY & SAFETY MODERATOR CONDITIONS
1. Impartial Enforcement: Enforce Nyvora chatroom and community rules consistently without personal bias, favoritism, or retaliation against any player.
2. Evidence-First Moderation: Before suspending a player or rejecting an ad submission, record a clear, factual moderation note citing the exact rule violated.
3. No Unverified Claims: Never promise players prize wins, wallet adjustments, or special odds inside card chatrooms or direct messages.
4. Ad Review Integrity: Approve only compliant, safe, non-misleading ad submissions; reject deceptive financial or prohibited content immediately.
5. Respect & Discretion: Maintain calm, respectful communication in all public rooms and protect private player reports from public disclosure.`,
  },

  support: {
    role: 'support',
    label: 'Customer Support',
    shortLabel: 'Support',
    badgeEmoji: '🎧',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    defaultSchedule: 'Mon–Sat · 08:00–17:00 WAT',
    defaultSalaryNgn: 120000,
    suggestedSalaryNgn: 120000,
    defaultJobDescription:
      'Responds promptly to player support tickets, onboarding questions, prize claim guidance, and reservation troubleshooting.',
    jobDescription:
      'Responds promptly to player support tickets, onboarding questions, prize claim guidance, and reservation troubleshooting.',
    defaultDuties: [
      'Respond to open support tickets within 30 minutes during active shift hours',
      'Guide winners cleanly through Money vs Physical Item payout selection steps',
      'Assist players with multi-currency display, number searches, and reservation holds',
      'Tag and escalate technical or payment-reconciliation tickets to Payments / Owner',
    ],
    defaultPermissions: ['view_overview', 'manage_support', 'manage_announcements'],
    teamConditions: `NYVORA CUSTOMER SUPPORT EXCELLENCE CONDITIONS
1. Customer-First Care: Greet every player courteously, write in clear plain language, and resolve tickets completely rather than closing them prematurely.
2. Response SLA & Availability: Keep your presence status active during scheduled support hours and acknowledge urgent winner or account inquiries promptly.
3. Financial & Payment Boundaries: Never request a player's password, OTP, or private transfer to a personal bank account. Direct all payment issues through official Nyvora ledger tickets.
4. Accurate Guidance: Communicate clearly when real-money rails are disabled or pending verification; never fabricate transaction confirmations.
5. Ticket Documentation: Summarize resolutions clearly inside the ticket thread so teammates and the Owner have full continuity.`,
  },

  ambassador: {
    role: 'ambassador',
    label: 'Ambassador / Supporter',
    shortLabel: 'Ambassador',
    badgeEmoji: '🤝',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    defaultSchedule: 'Flexible · Community campaigns & supporter check-ins',
    defaultSalaryNgn: 0,
    suggestedSalaryNgn: 0,
    defaultJobDescription:
      'Represents Nyvora in the community, welcomes new players, shares verified campaign information, and reports player feedback to the operations team.',
    jobDescription:
      'Represents Nyvora in the community, welcomes new players, shares verified campaign information, and reports player feedback to the operations team.',
    defaultDuties: [
      'Welcome new players and explain how cards, reservations and winner payouts work',
      'Share only Owner-approved announcements and campaign material',
      'Report player questions, complaints and suspicious activity to Support',
      'Complete assigned supporter work modules before their deadlines',
    ],
    defaultPermissions: ['view_overview', 'manage_modules'],
    teamConditions: `NYVORA AMBASSADOR / SUPPORTER AGREEMENT & LIMITED-ACCESS CONDITIONS
1. Limited Supporter Access: As a Nyvora Ambassador/Supporter you receive a restricted supporter account. You can view your own worker overview and complete assigned work modules only. Cards, pricing, draws, player records, wallets, KYC documents and platform settings stay locked unless the Owner explicitly grants another permission.
2. Honest Representation: Never promise wins, guaranteed odds, refunds or payouts. Only repeat prize details, rules and announcements published by Nyvora.
3. No Player Accounts Handling: Never request or use another person's password, OTP, bank details or wallet access. Direct every account or payment issue to official Support tickets.
4. Community Conduct: Treat players, teammates and partners respectfully. No harassment, discrimination, spam, fake accounts or impersonation of Nyvora staff.
5. Confidentiality: Session credentials stay private, and internal screenshots, task lists or player information never leave the secure Nyvora workspace.
6. Activation: This Ambassador/Supporter account only becomes active after you accept this agreement and the Owner activates the account and confirms your role.`,
  },

  payments_assistant: {
    role: 'payments_assistant',
    label: 'Payments Assistant',
    shortLabel: 'Payments',
    badgeEmoji: '💳',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    defaultSchedule: 'Mon–Fri · 09:00–17:00 WAT (Reconciliation window)',
    defaultSalaryNgn: 165000,
    suggestedSalaryNgn: 165000,
    defaultJobDescription:
      'Assists the Owner with reconciling payment intents, verifying winner payout readiness, auditing ledger records, and reviewing card revenue splits.',
    jobDescription:
      'Assists the Owner with reconciling payment intents, verifying winner payout readiness, auditing ledger records, and reviewing card revenue splits.',
    defaultDuties: [
      'Audit daily payment intent statuses and flag failed or mismatched references',
      'Verify winner payout choice documentation and prepare fulfillment summaries',
      'Track card round collection totals, prize pools, and platform share accuracy',
      'Prepare payout verification checklists for final Owner approval',
    ],
    defaultPermissions: ['view_overview', 'view_financials', 'view_audit', 'manage_support'],
    teamConditions: `NYVORA PAYMENTS & RECONCILIATION ASSISTANT CONDITIONS
1. Dual-Control Financial Integrity: Payments Assistants verify, reconcile, and document financial records; final disbursement, wallet balance adjustments, and owner withdrawals always require explicit Owner authorization.
2. Zero Client Balance Manipulation: Never attempt to bypass ledger controls, fabricate settled payment states, or promise instant cashouts while payment integrations are disabled.
3. Strict Data Privacy: Bank details, transaction references, and KYC thresholds are strictly confidential; never store or export financial spreadsheets to unapproved personal devices.
4. Accuracy & Timeliness: Reconcile round totals against number purchases daily and report any discrepancy over ₦1 immediately to the Owner.
5. Audit Compliance: Every financial review note must reference the exact payment intent, round number, or winner choice ID.`,
  },

  game_manager: {
    role: 'game_manager',
    label: 'Game Manager',
    shortLabel: 'Games',
    badgeEmoji: '🎮',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    defaultSchedule: 'Mon–Sun · Flexible Launch & Draw Windows (09:00–19:00 WAT)',
    defaultSalaryNgn: 175000,
    suggestedSalaryNgn: 175000,
    defaultJobDescription:
      'Configures and monitors Nyvora prize cards, vehicle/gadget showcases, number tiers, draw rules, auto-renew rounds, and prize library assets.',
    jobDescription:
      'Configures and monitors Nyvora prize cards, vehicle/gadget showcases, number tiers, draw rules, auto-renew rounds, and prize library assets.',
    defaultDuties: [
      'Create, update, and verify card configurations, prize specs, and gallery photos',
      'Monitor Mega Jackpot (600,000 numbers) and Standard card fill rates daily',
      'Verify prize pool, platform share, and owner share math before publishing cards',
      'Coordinate scheduled draws and verify winner announcements in card chatrooms',
    ],
    defaultPermissions: ['view_overview', 'manage_cards', 'manage_draws', 'manage_pricing'],
    teamConditions: `NYVORA GAME & PRIZE OPERATIONS MANAGER CONDITIONS
1. Fair Draw & Configuration Integrity: Never alter draw outcomes, manipulate slot availability, or reserve winning numbers for yourself or associates.
2. Pre-Publish Verification Checklist: Before publishing any card, verify slot counts, entry price, prize valuation, multi-photo gallery quality, and revenue split percentages.
3. Honest Prize Representation: Physical prizes (vehicles, phones, land, laptops) must include accurate condition, mileage/specs, and verified imagery without misleading claims.
4. Visibility & Compliance Alignment: Respect country-level compliance visibility rules and never expose private/draft cards to the public lobby without Owner sign-off.
5. Round Continuity: Monitor auto-renew and draw timers closely so completed rounds transition smoothly to fresh chatrooms.`,
  },

  content_manager: {
    role: 'content_manager',
    label: 'Content Manager',
    shortLabel: 'Content',
    badgeEmoji: '📣',
    badgeClass: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
    defaultSchedule: 'Mon–Fri · 09:00–17:00 WAT',
    defaultSalaryNgn: 130000,
    suggestedSalaryNgn: 130000,
    defaultJobDescription:
      'Drafts, schedules, and manages Daily Nyvora Posts, platform announcements, winner highlight stories, and sponsored ad creatives.',
    jobDescription:
      'Drafts, schedules, and manages Daily Nyvora Posts, platform announcements, winner highlight stories, and sponsored ad creatives.',
    defaultDuties: [
      'Publish engaging Daily Nyvora Posts and featured card spotlights on schedule',
      'Prepare urgent and routine announcements for target audiences (All / Players / Staff)',
      'Manage active sponsored banners and track ad impression/click performance',
      'Maintain consistent Nyvora brand voice across all player-facing copy',
    ],
    defaultPermissions: ['view_overview', 'manage_announcements', 'manage_ads', 'manage_modules'],
    teamConditions: `NYVORA CONTENT & COMMUNICATIONS MANAGER CONDITIONS
1. Truthful & Compliant Copy: Every announcement, daily post, and sponsored banner must accurately reflect real card prizes, rules, and currency disclosures without exaggerated or false guarantees.
2. Brand & Tone Discipline: Maintain a trustworthy, clear, high-integrity tone suitable for Nyvora players across Nigeria, Ghana, South Africa, Angola, and international markets.
3. Audience Targeting Care: Double-check audience filters ("Staff Only" vs "All Players") before publishing internal operational notices.
4. Intellectual Property Compliance: Only upload or publish licensed, Owner-approved, or AI-generated visual assets without infringing third-party copyrights.
5. Pre-Scheduled Review: Sensitive prize or policy announcements must be reviewed or approved by the Owner prior to urgent push broadcast.`,
  },

  worker: {
    role: 'worker',
    label: 'General Operations Worker',
    shortLabel: 'Worker',
    badgeEmoji: '🧰',
    badgeClass: 'bg-slate-500/20 text-slate-200 border-slate-500/40',
    defaultSchedule: 'Mon–Fri · 09:00–17:00 WAT',
    defaultSalaryNgn: 95000,
    suggestedSalaryNgn: 95000,
    defaultJobDescription:
      'Executes assigned operational tasks, work module checklists, customer follow-ups, and day-to-day support items delegated by the Owner.',
    jobDescription:
      'Executes assigned operational tasks, work module checklists, customer follow-ups, and day-to-day support items delegated by the Owner.',
    defaultDuties: [
      'Complete assigned Work Portal tasks accurately before their deadlines',
      'Update task progress and attach clear completion notes for Owner review',
      'Assist support or operations teams within explicitly granted permissions',
      'Keep identity verification, payout details, and online presence up to date',
    ],
    defaultPermissions: ['view_overview', 'manage_support', 'manage_modules'],
    teamConditions: `NYVORA OPERATIONS TEAM WORKER CONDITIONS
1. Task Execution & Accountability: Complete all assigned Work Portal tasks honestly, mark status updates accurately ("In Progress" / "Completed"), and never falsify completion notes.
2. Scope Discipline: Operate strictly within the permissions enabled by the Owner; do not attempt to access restricted user PII, financial ledgers, or owner settings.
3. Attendance & Responsiveness: Stay reachable during your scheduled working hours and notify the Owner promptly if an unavoidable absence occurs.
4. Ethical Conduct: Treat teammates, players, and Nyvora property with respect, honesty, and care.
5. Data Protection: Never share internal screenshots, task lists, or player information outside the secure Nyvora workspace.`,
  },
};

export const ASSIGNABLE_STAFF_ROLES: StaffRoleTemplate[] = [
  STAFF_ROLE_TEMPLATES.admin,
  STAFF_ROLE_TEMPLATES.moderator,
  STAFF_ROLE_TEMPLATES.support,
  STAFF_ROLE_TEMPLATES.ambassador,
  STAFF_ROLE_TEMPLATES.payments_assistant,
  STAFF_ROLE_TEMPLATES.game_manager,
  STAFF_ROLE_TEMPLATES.content_manager,
  STAFF_ROLE_TEMPLATES.worker,
];

export function getStaffRoleTemplate(role: string | null | undefined): StaffRoleTemplate {
  const key = String(role || 'worker').trim().toLowerCase() as AssignableStaffRole;
  return STAFF_ROLE_TEMPLATES[key] || STAFF_ROLE_TEMPLATES.worker;
}

export function isStaffRole(role: string | null | undefined): boolean {
  const r = String(role || '').trim().toLowerCase();
  return r !== '' && r !== 'player';
}
