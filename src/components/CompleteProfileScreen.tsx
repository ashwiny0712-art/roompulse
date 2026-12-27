import React, { useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { ArrowRight, Eye, GraduationCap, LogOut, Wrench } from 'lucide-react';
import { formatUserFacingError } from '../lib/firebase';
import { createSelfUserProfile } from '../lib/firestoreService';
import type { PublicUser } from '../../shared/types';
import { BrandLogo } from './BrandLogo';

interface CompleteProfileScreenProps {
  firebaseUser: FirebaseUser;
  defaultRole?: 'student' | 'faculty' | 'staff';
  onProfileCreated: (profile: PublicUser) => void;
  onSignOut: () => void;
}

type SelfRole = 'student' | 'faculty' | 'staff';

const ROLE_OPTIONS: Array<{
  id: SelfRole;
  label: string;
  hint: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'student',
    label: 'Student',
    hint: 'View & alerts',
    detail: 'View whether classes and labs are available, occupied, or booked, and receive live updates from faculty.',
    icon: Eye,
  },
  {
    id: 'faculty',
    label: 'Faculty',
    hint: 'Availability & schedule',
    detail: 'Authorized to change class and lab availability with details and time windows, manage teaching schedules, and approve bookings.',
    icon: GraduationCap,
  },
  {
    id: 'staff',
    label: 'Lab & Facility Staff',
    hint: 'Reassign & health',
    detail: 'Reassign room sessions and resolve facility health issues. Only faculty can change class and lab availability.',
    icon: Wrench,
  },
];

export const CompleteProfileScreen: React.FC<CompleteProfileScreenProps> = ({
  firebaseUser,
  defaultRole = 'student',
  onProfileCreated,
  onSignOut,
}) => {
  const [role, setRole] = useState<SelfRole>(defaultRole);
  const [name, setName] = useState(firebaseUser.displayName || '');
  const [department, setDepartment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedOption = ROLE_OPTIONS.find((r) => r.id === role)!;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Enter your display name (at least 2 characters).');
      return;
    }
    setBusy(true);
    try {
      const profile = await createSelfUserProfile(firebaseUser, {
        role,
        name: name.trim(),
        department: department.trim(),
      });
      onProfileCreated(profile);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to save your campus profile.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-4 py-8 sm:px-6">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="lg" />
          <p className="mt-3 text-xs font-semibold tracking-wider text-[#0077B6]">
            RoomPulse · First-Time Setup
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-bold text-[#0B2545] sm:text-3xl">
            Complete your campus profile
          </h1>
          <p className="mt-1.5 text-sm text-[#4A5B70]">
            Signed in as <span className="font-medium text-[#0B2545]">{firebaseUser.email}</span>
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="mt-3 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#33465C] hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Switch account</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          <div className="text-center">
            <p className="text-sm font-medium text-[#0B2545]">Choose your campus role</p>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3" role="group" aria-label="Choose role">
              {ROLE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRole(opt.id)}
                    aria-pressed={active}
                    className={`flex min-h-[84px] flex-col items-center justify-center rounded-xl border p-3.5 text-center transition-colors ${
                      active
                        ? 'border-[#0B2545] bg-[#0B2545] text-white'
                        : 'border-slate-200 bg-white text-[#0B2545] hover:border-[#0077B6]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${active ? 'text-sky-300' : 'text-[#0077B6]'}`}
                      aria-hidden="true"
                    />
                    <div className="mt-2">
                      <div className="text-sm font-semibold leading-tight">{opt.label}</div>
                      <div className={`text-[11px] ${active ? 'text-slate-200' : 'text-[#4A5B70]'}`}>
                        {opt.hint}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#4A5B70]">{selectedOption.detail}</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-name" className="block text-sm font-medium text-[#0B2545]">
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={role === 'student' ? 'Aarav Mehta' : 'Prof. Meera Kulkarni'}
                className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="profile-dept" className="block text-sm font-medium text-[#0B2545]">
                {role === 'student' ? 'Branch / Division' : 'Department'}
              </label>
              <input
                id="profile-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder={role === 'student' ? 'SE Comps A' : role === 'faculty' ? 'Computer Engineering' : 'Labs & Facilities'}
                className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-[#0B2545] focus:border-[#0077B6] focus:outline-none"
              />
            </div>
          </div>

          <p className="text-center text-xs text-[#4A5B70]">
            Administrator access is assigned strictly by the campus administrator after account setup.
          </p>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0B2545] px-5 text-sm font-medium text-white transition-colors hover:bg-[#133661] disabled:opacity-60"
          >
            <span>{busy ? 'Creating your profile...' : `Continue as ${selectedOption.label}`}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
};
