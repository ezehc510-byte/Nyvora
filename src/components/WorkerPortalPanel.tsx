import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  FileCheck2,
  KeyRound,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Upload,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { getStaffRoleTemplate, TEAM_CONDITION_CHECKLIST } from '../lib/staffRoleTemplates';
import type {
  StaffPermission,
  StaffPortalOverview,
  StaffPresenceItem,
  StaffRole,
  StaffTaskItem,
  User,
} from '../types/nyvora';

interface WorkerPortalPanelProps {
  user: User;
  onRefreshUser: () => Promise<void> | void;
  onOpenAdminModule?: (moduleKey: string) => void;
  onNotify?: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type WorkerSubTab = 'overview' | 'verification' | 'payout' | 'activity';

async function compressImageToDataUrl(file: File, maxDim = 960, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const PERMISSION_TO_MODULE: Array<{
  perm: StaffPermission;
  tab: string;
  label: string;
  desc: string;
}> = [
  { perm: 'manage_cards', tab: 'games', label: 'Manage Game Cards', desc: 'Create & update assigned cards' },
  { perm: 'manage_draws', tab: 'winners', label: 'Draws & Winner Payouts', desc: 'Fulfill draws & prize deliveries' },
  { perm: 'manage_users', tab: 'users', label: 'Players & Compliance', desc: 'Moderate accounts & compliance' },
  { perm: 'manage_support', tab: 'support', label: 'Customer Support Tickets', desc: 'Respond to player support tickets' },
  { perm: 'manage_announcements', tab: 'announcements', label: 'Announcements & Posts', desc: 'Publish news & daily updates' },
  { perm: 'manage_ads', tab: 'ads', label: 'Sponsored Ads', desc: 'Manage campaigns & ad placements' },
  { perm: 'view_financials', tab: 'earnings', label: 'Financial Overview', desc: 'View permitted accounting stats' },
];

export const WorkerPortalPanel: React.FC<WorkerPortalPanelProps> = ({
  user,
  onRefreshUser,
  onOpenAdminModule,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<WorkerSubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [portal, setPortal] = useState<StaffPortalOverview | null>(null);
  const [error, setError] = useState('');

  // First-login password change gate
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  // Team conditions gate (7 explicit checkboxes)
  const [checkedKeys, setCheckedKeys] = useState<string[]>([]);
  const [acceptingTerms, setAcceptingTerms] = useState(false);

  // Presence toggle
  const [presenceStatus, setPresenceStatus] = useState<StaffPresenceItem['status']>('online');
  const [savingPresence, setSavingPresence] = useState(false);

  // Task completion notes
  const [taskNotes, setTaskNotes] = useState<Record<string, string>>({});
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);

  // KYC Verification form
  const [legalName, setLegalName] = useState('');
  const [kycCountry, setKycCountry] = useState('Nigeria');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const [govIdPhotoUrl, setGovIdPhotoUrl] = useState<string | null>(null);
  const [selfiePhotoUrl, setSelfiePhotoUrl] = useState<string | null>(null);
  const [submittingKyc, setSubmittingKyc] = useState(false);

  // Payout account form
  const [bankName, setBankName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [payoutCountry, setPayoutCountry] = useState('NG');
  const [payoutCurrency, setPayoutCurrency] = useState('NGN');
  const [paymentMethodType, setPaymentMethodType] = useState<'bank_transfer' | 'mobile_money' | 'wire' | 'crypto'>('bank_transfer');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  const notify = useCallback(
    (msg: string, tone: 'success' | 'error' | 'info' = 'info') => {
      if (onNotify) onNotify(msg, tone);
    },
    [onNotify]
  );

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ ok: true } & StaffPortalOverview>('/api/v1/staff/portal');
      setPortal(res);
      if (res.presence?.status) setPresenceStatus(res.presence.status);
      if (res.verification) {
        setLegalName(res.verification.legalName || '');
        setKycCountry(res.verification.country || 'Nigeria');
        setDateOfBirth(res.verification.dateOfBirth || '');
        setProfilePhotoUrl(res.verification.profilePhotoUrl || null);
        setGovIdPhotoUrl(res.verification.govIdPhotoUrl || null);
        setSelfiePhotoUrl(res.verification.selfiePhotoUrl || null);
      }
      if (res.payoutAccount) {
        setBankName(res.payoutAccount.bankName || '');
        setAccountName(res.payoutAccount.accountName || '');
        setAccountNumber(res.payoutAccount.accountNumber || '');
        setPayoutCountry(res.payoutAccount.country || 'NG');
        setPayoutCurrency(res.payoutAccount.currency || 'NGN');
        const payoutMethod = res.payoutAccount.paymentMethodType;
        setPaymentMethodType(
          payoutMethod === 'mobile_money' || payoutMethod === 'wire' || payoutMethod === 'crypto'
            ? payoutMethod
            : 'bank_transfer'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Worker Portal.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const roleTemplate = getStaffRoleTemplate((portal?.staffMember?.role || user.role || 'worker') as StaffRole);
  const mustChangePassword = Boolean(user.mustChangePassword || portal?.staffMember?.mustChangePassword);
  const requireTerms = user.requireTermsApproval !== false && portal?.staffMember?.requireTermsApproval !== false;
  const conditionsAccepted = Boolean(user.conditionsAccepted || portal?.staffMember?.conditionsAccepted);
  const needsTermsGate = requireTerms && !conditionsAccepted;
  const staffStatus = portal?.staffMember?.status || user.staffStatus || 'active';
  const workToolsUnlocked = !mustChangePassword && !needsTermsGate && staffStatus === 'active';

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      notify('New password must be at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('Passwords do not match.', 'error');
      return;
    }
    setChangingPass(true);
    try {
      await apiRequest('/api/v1/staff/change-password', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setNewPassword('');
      setConfirmPassword('');
      notify('Password updated! Completing onboarding...', 'success');
      await onRefreshUser();
      await loadPortal();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update password.', 'error');
    } finally {
      setChangingPass(false);
    }
  };

  const handleAcceptTerms = async () => {
    if (checkedKeys.length < TEAM_CONDITION_CHECKLIST.length) {
      notify('Please check all 7 team condition confirmations.', 'error');
      return;
    }
    setAcceptingTerms(true);
    try {
      await apiRequest('/api/v1/staff/conditions/accept', {
        method: 'POST',
        body: JSON.stringify({ acceptedChecks: checkedKeys }),
      });
      notify('Team conditions accepted! Your Worker Portal is now active.', 'success');
      await onRefreshUser();
      await loadPortal();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to accept conditions.', 'error');
    } finally {
      setAcceptingTerms(false);
    }
  };

  const handlePresenceChange = async (next: StaffPresenceItem['status']) => {
    setPresenceStatus(next);
    setSavingPresence(true);
    try {
      await apiRequest('/api/v1/staff/presence', {
        method: 'POST',
        body: JSON.stringify({
          status: next,
          currentTaskOrPage: `Worker Portal · ${subTab}`,
          staffId: portal?.staffMember?.staffId,
        }),
      });
      notify(`Status updated to ${next}.`, 'success');
    } catch {
      // ignore non-fatal
    } finally {
      setSavingPresence(false);
    }
  };

  const handleTaskUpdate = async (task: StaffTaskItem, nextStatus: StaffTaskItem['status']) => {
    setUpdatingTaskId(task.taskId);
    try {
      await apiRequest(`/api/v1/staff/tasks/${encodeURIComponent(task.taskId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          completedNotes: taskNotes[task.taskId] ?? task.completedNotes ?? '',
        }),
      });
      notify(`Task "${task.title}" marked ${nextStatus.replace(/_/g, ' ')}.`, 'success');
      await loadPortal();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleFileAttach = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setter(compressed);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to process image.', 'error');
    }
  };

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!legalName.trim() || !kycCountry.trim() || !dateOfBirth.trim()) {
      notify('Enter legal name, country, and date of birth.', 'error');
      return;
    }
    setSubmittingKyc(true);
    try {
      await apiRequest('/api/v1/staff/verification', {
        method: 'POST',
        body: JSON.stringify({
          staffId: portal?.staffMember?.staffId,
          legalName: legalName.trim(),
          country: kycCountry.trim(),
          dateOfBirth: dateOfBirth.trim(),
          profilePhotoUrl,
          govIdPhotoUrl,
          selfiePhotoUrl,
        }),
      });
      notify('Identity verification submitted for Owner review.', 'success');
      await loadPortal();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to submit verification.', 'error');
    } finally {
      setSubmittingKyc(false);
    }
  };

  const handleSubmitPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim() || !accountName.trim() || !accountNumber.trim()) {
      notify('Complete all payout account fields.', 'error');
      return;
    }
    setSubmittingPayout(true);
    try {
      await apiRequest('/api/v1/staff/payout-account', {
        method: 'POST',
        body: JSON.stringify({
          staffId: portal?.staffMember?.staffId,
          bankName: bankName.trim(),
          accountName: accountName.trim(),
          accountNumber: accountNumber.trim(),
          country: payoutCountry.trim(),
          currency: payoutCurrency.trim().toUpperCase(),
          paymentMethodType,
        }),
      });
      notify('Payout account submitted for Owner approval.', 'success');
      await loadPortal();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save payout account.', 'error');
    } finally {
      setSubmittingPayout(false);
    }
  };

  const handleAcknowledgeWarning = async (warningId: string) => {
    try {
      await apiRequest(`/api/v1/staff/warnings/${encodeURIComponent(warningId)}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      notify('Notice acknowledged.', 'success');
      await loadPortal();
    } catch {
      // ignore
    }
  };

  if (loading && !portal) {
    return (
      <div className="rounded-3xl bg-slate-900/90 border border-white/10 p-6 text-slate-200 flex items-center gap-3">
        <RefreshCw className="w-5 h-5 animate-spin text-amber-400" />
        <span className="text-sm font-medium">Loading Nyvora Worker Portal...</span>
      </div>
    );
  }

  // Gate 1: Mandatory first-login password change
  if (mustChangePassword) {
    return (
      <div className="rounded-3xl bg-slate-950 border border-amber-500/30 p-6 text-white space-y-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Change Temporary Password Required</h2>
            <p className="text-xs text-slate-300 mt-1">
              You signed in with an owner-issued temporary password. Set a private password (minimum 8 characters) before accessing Nyvora team conditions or work tools.
            </p>
          </div>
        </div>

        <form onSubmit={handlePasswordChange} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">New Private Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              required
              minLength={8}
              className="w-full rounded-xl bg-slate-900 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Confirm New Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat password"
              required
              minLength={8}
              className="w-full rounded-xl bg-slate-900 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={changingPass}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition disabled:opacity-60"
          >
            {changingPass ? 'Updating Password...' : 'Save Private Password & Continue'}
          </button>
        </form>
      </div>
    );
  }

  // Gate 2: Team Conditions & Duties Acceptance
  if (needsTermsGate) {
    const termsBody = portal?.staffMember?.teamConditions || portal?.invitation?.teamConditions || roleTemplate.teamConditions;
    const jobDesc = portal?.staffMember?.jobDescription || portal?.invitation?.jobDescription || roleTemplate.jobDescription;
    const duties = portal?.staffMember?.workDuties || portal?.invitation?.workDuties || roleTemplate.defaultDuties;
    const schedule = portal?.staffMember?.workSchedule || portal?.invitation?.workSchedule || roleTemplate.defaultSchedule;
    const salary = portal?.staffMember?.salaryNgn ?? portal?.invitation?.salaryNgn ?? roleTemplate.suggestedSalaryNgn;
    const salaryCurr = portal?.staffMember?.salaryCurrency || portal?.invitation?.salaryCurrency || 'NGN';

    return (
      <div className="rounded-3xl bg-slate-950 border border-emerald-500/30 p-6 text-white space-y-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              {roleTemplate.badgeEmoji} {roleTemplate.label} Onboarding
            </div>
            <h2 className="text-lg font-bold mt-0.5">Accept Nyvora Team Conditions</h2>
            <p className="text-xs text-slate-300 mt-1">
              Review your role terms, monthly compensation, and check all 7 confirmations below. Staff work tools remain locked until accepted.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-3.5 space-y-1.5">
            <div className="font-bold text-amber-300">Role & Job Description</div>
            <p className="text-slate-300 leading-relaxed">{jobDesc}</p>
            <div className="pt-1 text-slate-400">
              <strong className="text-slate-200">Schedule:</strong> {schedule}
            </div>
            <div className="text-slate-400">
              <strong className="text-slate-200">Monthly Salary:</strong> {salaryCurr} {salary.toLocaleString()} ({portal?.staffMember?.paydayRule || '28th monthly'})
            </div>
          </div>
          <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-3.5 space-y-1.5">
            <div className="font-bold text-emerald-300">Assigned Duties</div>
            <ul className="space-y-1 text-slate-300 list-disc pl-4">
              {duties.map((d, idx) => (
                <li key={idx}>{d}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-3.5">
          <div className="text-xs font-bold text-slate-200 mb-1">Owner Team Terms</div>
          <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">{termsBody}</p>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-200">
            Required Confirmations ({checkedKeys.length}/{TEAM_CONDITION_CHECKLIST.length})
          </div>
          {TEAM_CONDITION_CHECKLIST.map((item) => {
            const checked = checkedKeys.includes(item.key);
            return (
              <label
                key={item.key}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                  checked
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-white'
                    : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setCheckedKeys((prev) =>
                      prev.includes(item.key) ? prev.filter((k) => k !== item.key) : [...prev, item.key]
                    )
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>{item.label}</span>
              </label>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleAcceptTerms}
          disabled={acceptingTerms || checkedKeys.length < TEAM_CONDITION_CHECKLIST.length}
          className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition disabled:opacity-50"
        >
          {acceptingTerms ? 'Recording Acceptance...' : 'Accept Team Conditions & Unlock Worker Portal'}
        </button>
      </div>
    );
  }

  const staff = portal?.staffMember;
  const verif = portal?.verification;
  const payout = portal?.payoutAccount;
  const tasks = portal?.tasks || [];
  const warnings = portal?.warnings || [];
  const grantedPerms = new Set(staff?.permissions || user.permissions || []);
  const availableModules = PERMISSION_TO_MODULE.filter((m) => grantedPerms.has(m.perm));
  const salaryDisplay = `${staff?.salaryCurrency || 'NGN'} ${(staff?.salaryNgn ?? 0).toLocaleString()}`;
  const isKycVerified = verif?.status === 'verified';
  const isPayoutApproved = payout?.status === 'approved';
  const isPayEligible = workToolsUnlocked && isKycVerified && isPayoutApproved;

  return (
    <div className="space-y-4 text-white">
      {error && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Header + Presence Control */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/90 border border-white/15 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg">{roleTemplate.badgeEmoji}</span>
              <h2 className="text-base font-bold">{staff?.fullName || user.username}</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/25 border border-indigo-400/30 text-indigo-200">
                {roleTemplate.label}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {user.email} · {staff?.workSchedule || roleTemplate.defaultSchedule}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={presenceStatus}
              disabled={savingPresence}
              onChange={(e) => handlePresenceChange(e.target.value as StaffPresenceItem['status'])}
              className="rounded-xl bg-slate-950 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <option value="online">🟢 Online</option>
              <option value="away">🟡 Away</option>
              <option value="offline">⚪ Offline</option>
            </select>
            <button
              type="button"
              onClick={() => void loadPortal()}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300"
              title="Refresh Worker Portal"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Status Pills Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-2">
            <div className="text-slate-400">Work Status</div>
            <div className={`font-bold mt-0.5 ${staffStatus === 'active' ? 'text-emerald-300' : 'text-amber-300'}`}>
              {staffStatus.toUpperCase()}
            </div>
          </div>
          <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-2">
            <div className="text-slate-400">KYC Verification</div>
            <div className={`font-bold mt-0.5 ${isKycVerified ? 'text-emerald-300' : verif?.status === 'rejected' ? 'text-rose-300' : 'text-amber-300'}`}>
              {(verif?.status || 'not_submitted').replace(/_/g, ' ').toUpperCase()}
            </div>
          </div>
          <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-2">
            <div className="text-slate-400">Payout Account</div>
            <div className={`font-bold mt-0.5 ${isPayoutApproved ? 'text-emerald-300' : payout?.status === 'rejected' ? 'text-rose-300' : 'text-amber-300'}`}>
              {(payout?.status || 'not_submitted').replace(/_/g, ' ').toUpperCase()}
            </div>
          </div>
          <div className="rounded-xl bg-black/30 border border-white/10 px-3 py-2">
            <div className="text-slate-400">Monthly Salary</div>
            <div className="font-bold mt-0.5 text-white">{salaryDisplay}</div>
          </div>
        </div>

        {staffStatus !== 'active' && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-400/30 p-3 text-xs text-amber-200 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Your account status is <strong>{staffStatus}</strong>. Operational work modules stay locked until the Owner activates your account. You can still submit your KYC verification and payout account below.
            </span>
          </div>
        )}
      </div>

      {/* Warnings Banner */}
      {warnings.filter((w) => !w.acknowledgedAt).length > 0 && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-400/40 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-rose-200">
            <AlertTriangle className="w-4 h-4" />
            Owner Notice / Compliance Warning
          </div>
          {warnings
            .filter((w) => !w.acknowledgedAt)
            .map((w) => (
              <div key={w.warningId} className="flex flex-wrap items-center justify-between gap-2 bg-black/30 rounded-xl p-2.5 text-xs">
                <div>
                  <span className="uppercase font-bold text-rose-300 mr-2">[{w.severity}]</span>
                  <span className="text-slate-100">{w.reason}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleAcknowledgeWarning(w.warningId)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/30 hover:bg-rose-500/40 text-rose-100 font-semibold"
                >
                  Acknowledge
                </button>
              </div>
            ))}
        </div>
      )}

      {/* Sub-tab Navigation */}
      <div className="flex flex-wrap gap-1.5 bg-slate-900/90 border border-white/10 p-1.5 rounded-2xl">
        {[
          { key: 'overview', label: 'Duties & Tasks', icon: Briefcase },
          { key: 'verification', label: 'ID Verification', icon: UserCheck },
          { key: 'payout', label: 'Payout & Salary', icon: DollarSign },
          { key: 'activity', label: 'Activity Log', icon: Clock },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key as WorkerSubTab)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition ${
                active ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview, Permitted Modules & Tasks */}
      {subTab === 'overview' && (
        <div className="space-y-4">
          {workToolsUnlocked && availableModules.length > 0 && onOpenAdminModule && (
            <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-3">
              <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                Authorized Work Modules
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {availableModules.map((mod) => (
                  <button
                    key={mod.tab}
                    type="button"
                    onClick={() => onOpenAdminModule(mod.tab)}
                    className="text-left rounded-2xl bg-slate-950/80 hover:bg-indigo-950/60 border border-white/10 hover:border-amber-400/40 p-3 transition"
                  >
                    <div className="text-xs font-bold text-white">{mod.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{mod.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Duties & Accepted Terms Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <ClipboardList className="w-4 h-4" />
                Your Assigned Duties
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {staff?.jobDescription || roleTemplate.jobDescription}
              </p>
              <ul className="list-disc pl-4 space-y-1 text-xs text-slate-300 pt-1">
                {(staff?.workDuties || roleTemplate.defaultDuties).map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
                <FileCheck2 className="w-4 h-4" />
                Accepted Team Terms
              </div>
              <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                {staff?.teamConditions || roleTemplate.teamConditions}
              </p>
              {staff?.conditionsAcceptedAt && (
                <div className="text-[11px] text-emerald-300 pt-1 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Accepted on {new Date(staff.conditionsAcceptedAt).toLocaleString()}
                </div>
              )}
            </div>
          </div>

          {/* Assigned Tasks */}
          <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-3">
            <div className="text-xs font-bold text-white">Assigned Tasks ({tasks.length})</div>
            {tasks.length === 0 ? (
              <p className="text-xs text-slate-400">No active tasks assigned by the owner yet.</p>
            ) : (
              <div className="space-y-2.5">
                {tasks.map((t) => (
                  <div key={t.taskId} className="rounded-2xl bg-slate-950/80 border border-white/10 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-white">{t.title}</span>
                        <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-slate-200 uppercase">
                          {t.priority}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-amber-300 uppercase">
                        {t.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {t.description && <p className="text-xs text-slate-300">{t.description}</p>}
                    {t.deadline && (
                      <div className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> Due: {t.deadline}
                      </div>
                    )}
                    {t.status !== 'completed' && t.status !== 'reviewed' && (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={taskNotes[t.taskId] ?? ''}
                          onChange={(e) => setTaskNotes((p) => ({ ...p, [t.taskId]: e.target.value }))}
                          placeholder="Optional completion note..."
                          className="w-full rounded-xl bg-slate-900 border border-white/10 px-3 py-1.5 text-xs text-white"
                        />
                        <div className="flex gap-2">
                          {t.status === 'pending' && (
                            <button
                              type="button"
                              disabled={updatingTaskId === t.taskId}
                              onClick={() => handleTaskUpdate(t, 'in_progress')}
                              className="px-3 py-1.5 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-200 text-xs font-bold"
                            >
                              Start Task
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={updatingTaskId === t.taskId}
                            onClick={() => handleTaskUpdate(t, 'completed')}
                            className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
                          >
                            Mark Completed
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Direct Messages from Owner */}
          <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <MessageSquare className="w-4 h-4" />
              Owner Messages ({portal?.ownerMessages?.length || 0})
            </div>
            {!portal?.ownerMessages?.length ? (
              <p className="text-xs text-slate-400">No direct messages from the owner yet.</p>
            ) : (
              <div className="space-y-2">
                {portal.ownerMessages.slice(0, 8).map((m) => (
                  <div key={m.messageId} className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 text-xs">
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span className="font-semibold text-amber-300">{m.senderUsername || 'Owner'}</span>
                      <span>{new Date(m.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="text-slate-200">{m.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Identity Verification (KYC) */}
      {subTab === 'verification' && (
        <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <BadgeCheck className="w-4 h-4 text-emerald-400" />
                Staff Identity Verification (Private to Owner)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Salary payout eligibility requires owner verification of your legal identity and ID document.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                isKycVerified
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : verif?.status === 'rejected'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {(verif?.status || 'not_submitted').replace(/_/g, ' ').toUpperCase()}
            </span>
          </div>

          {verif?.reviewerNote && (
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/30 p-3 text-xs text-amber-100">
              <strong>Owner Review Note:</strong> {verif.reviewerNote}
            </div>
          )}

          <form onSubmit={handleSubmitKyc} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Full Legal Name</label>
                <input
                  type="text"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  required
                  placeholder="As shown on ID"
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Country of Residence</label>
                <input
                  type="text"
                  value={kycCountry}
                  onChange={(e) => setKycCountry(e.target.value)}
                  required
                  placeholder="Nigeria / Ghana / UK..."
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  required
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 space-y-2">
                <div className="text-xs font-semibold text-slate-200">Profile Photo</div>
                {profilePhotoUrl && (
                  <img src={profilePhotoUrl} alt="Profile" className="w-full h-24 object-cover rounded-xl" />
                )}
                <label className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Profile
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleFileAttach(e, setProfilePhotoUrl)} />
                </label>
              </div>

              <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 space-y-2">
                <div className="text-xs font-semibold text-slate-200">Government ID Photo</div>
                {govIdPhotoUrl && (
                  <img src={govIdPhotoUrl} alt="Gov ID" className="w-full h-24 object-cover rounded-xl" />
                )}
                <label className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Gov ID
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleFileAttach(e, setGovIdPhotoUrl)} />
                </label>
              </div>

              <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 space-y-2">
                <div className="text-xs font-semibold text-slate-200">Verification Selfie (Optional)</div>
                {selfiePhotoUrl && (
                  <img src={selfiePhotoUrl} alt="Selfie" className="w-full h-24 object-cover rounded-xl" />
                )}
                <label className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Selfie
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleFileAttach(e, setSelfiePhotoUrl)} />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingKyc}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition disabled:opacity-50"
            >
              {submittingKyc ? 'Uploading & Submitting...' : 'Submit Identity Verification'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: Payout Account & Monthly Payroll */}
      {subTab === 'payout' && (
        <div className="space-y-4">
          {/* Payout Eligibility Banner */}
          <div className={`rounded-2xl border p-3.5 text-xs ${isPayEligible ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-100' : 'bg-amber-500/15 border-amber-400/35 text-amber-100'}`}>
            <div className="font-bold mb-1">
              {isPayEligible ? '✅ Eligible for Monthly Payroll' : '⏳ Salary Payout Gate Requirements'}
            </div>
            <div className="flex flex-wrap gap-3 text-[11px]">
              <span>{workToolsUnlocked ? '✅' : '⬜'} Active & Conditions Accepted</span>
              <span>{isKycVerified ? '✅' : '⬜'} Identity Verified</span>
              <span>{isPayoutApproved ? '✅' : '⬜'} Payout Account Approved</span>
            </div>
          </div>

          <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Building2 className="w-4 h-4 text-amber-400" />
                Salary Payout Account
              </h3>
              <span className="text-[11px] font-bold uppercase text-amber-300">
                {(payout?.status || 'not_submitted').replace(/_/g, ' ')}
              </span>
            </div>

            {payout?.reviewerNote && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-400/30 p-2.5 text-xs text-amber-100">
                Owner Note: {payout.reviewerNote}
              </div>
            )}

            <form onSubmit={handleSubmitPayout} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Bank / Provider Name</label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  required
                  placeholder="e.g. GTBank / Access Bank"
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Account Holder Name</label>
                <input
                  type="text"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  required
                  placeholder="Must match legal verification name"
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Account / Wallet Number</label>
                <input
                  type="text"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  required
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Payment Method Type</label>
                <select
                  value={paymentMethodType}
                  onChange={(e) => setPaymentMethodType(e.target.value as typeof paymentMethodType)}
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="mobile_money">Mobile Money</option>
                  <option value="wire">International Wire</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Payout Country Code</label>
                <input
                  type="text"
                  value={payoutCountry}
                  onChange={(e) => setPayoutCountry(e.target.value.toUpperCase())}
                  maxLength={8}
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Payout Currency</label>
                <input
                  type="text"
                  value={payoutCurrency}
                  onChange={(e) => setPayoutCurrency(e.target.value.toUpperCase())}
                  maxLength={8}
                  className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submittingPayout}
                  className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition disabled:opacity-50"
                >
                  {submittingPayout ? 'Submitting...' : 'Save Payout Account for Owner Review'}
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-2.5">
            <h3 className="text-sm font-bold">Monthly Salary & Payroll History</h3>
            <p className="text-xs text-slate-400">
              Base Monthly Rate: <strong className="text-white">{salaryDisplay}</strong> · Payday: {staff?.paydayRule || '28th of every month'} · First-Month Rule: {staff?.firstMonthRule || 'prorate'}
            </p>
            {!portal?.payrollRecords?.length ? (
              <p className="text-xs text-slate-400">No monthly payroll cycles generated yet.</p>
            ) : (
              <div className="space-y-2">
                {portal.payrollRecords.map((rec) => (
                  <div key={rec.payrollId} className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-white">Cycle {rec.cycleMonth}</div>
                      <div className="text-[11px] text-slate-400">{rec.eligibilityReason || rec.notes}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-emerald-300">
                        {rec.currency} {rec.proratedAmountNgn.toLocaleString()}
                      </div>
                      <div className="text-[10px] uppercase font-bold text-amber-300">{rec.status.replace(/_/g, ' ')}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Activity History */}
      {subTab === 'activity' && (
        <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 space-y-2.5">
          <h3 className="text-sm font-bold">Your Recent Work Activity</h3>
          {!portal?.recentActivity?.length ? (
            <p className="text-xs text-slate-400">No activity recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {portal.recentActivity.map((act) => (
                <div key={act.activityId} className="rounded-xl bg-slate-950/70 border border-white/10 p-2.5 flex justify-between gap-3 text-xs">
                  <div>
                    <span className="font-bold text-indigo-300 mr-2">{act.actionType}</span>
                    <span className="text-slate-200">{act.summary}</span>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {new Date(act.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
