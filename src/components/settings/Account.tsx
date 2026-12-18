import { RefreshCw, Trash2, Upload, UserRound } from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import { isNative, request } from '@/lib/bridge';
import { loadUsage, shortDate, type Usage } from '@/lib/usage';
import { cn } from '@/lib/utils';
import { refreshOverview } from '@/state/actions';
import { useAppState } from '@/state/store';
import { Card, Row } from './parts';
import { actionClass, iconButton, planText, type Fail } from './helpers';

/** Your name, photo and plan. */
export function AccountSection({ fail, goToUsage }: { fail: Fail; goToUsage: () => void }) {
  const { overview } = useAppState();
  const [profileName, setProfileName] = useState(() => overview?.user?.name ?? '');
  const [profileAvatar, setProfileAvatar] = useState(() => overview?.user?.avatar ?? '');
  const [profileStatus, setProfileStatus] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [usage, setUsage] = useState<Usage | null | undefined>(undefined);
  useEffect(() => { if (isNative) void loadUsage().then(setUsage); }, []);
  const { usageNote } = planText(usage);
  async function saveUserProfile(nameValue = profileName, avatarValue = profileAvatar) {
    setSavingProfile(true); setProfileStatus('');
    try {
      await request('profile:save', { name: nameValue, avatar: avatarValue });
      await refreshOverview();
      setProfileStatus('Profile saved.');
    } catch (reason) { fail(reason, 'Could not save profile.'); }
    finally { setSavingProfile(false); }
  }

  async function syncUserProfile() {
    setSavingProfile(true); setProfileStatus('');
    try {
      const result = await request<{ user: { name?: string; avatar?: string } }>('profile:sync');
      setProfileName(result.user?.name ?? '');
      setProfileAvatar(result.user?.avatar ?? '');
      await refreshOverview();
      setProfileStatus('Synced from Command Code.');
    } catch (reason) { fail(reason, 'Could not sync profile.'); }
    finally { setSavingProfile(false); }
  }

  function handleAvatarPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 380_000) { fail(null, 'Choose an image smaller than 380 KB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') { setProfileAvatar(reader.result); void saveUserProfile(profileName, reader.result); }
    };
    reader.readAsDataURL(file);
  }

  return (<>
      <Card title="Profile">
        <Row label="Name and photo" description="Shown in the sidebar and greetings. Starts from your Command Code account.">
          <div className="flex flex-wrap items-center gap-2">
            {profileAvatar ? <img src={profileAvatar} alt="" className="size-8 rounded-full object-cover ring-1 ring-white/15" />
              : <span className="grid size-8 place-items-center rounded-full bg-white/[0.06] text-mutedtext ring-1 ring-white/10"><UserRound className="size-4" /></span>}
            <input type="text" value={profileName} maxLength={80} placeholder="Your name" aria-label="Display name"
              onChange={event => setProfileName(event.target.value)}
              className="w-36 rounded-lg border border-white/15 bg-black/20 px-2.5 py-1.5 text-xs text-text outline-none focus:border-accent" />
            <button type="button" disabled={savingProfile} className={actionClass} onClick={() => void saveUserProfile()}>Save</button>
            <label aria-label="Upload photo" title="Upload photo" className={cn(iconButton, 'cursor-pointer border border-white/15')}>
              <Upload className="size-3.5" />
              <input type="file" accept="image/*" className="hidden" onChange={handleAvatarPick} />
            </label>
            {profileAvatar && (
              <button type="button" aria-label="Remove photo" title="Remove photo" disabled={savingProfile} className={cn(iconButton, 'border border-white/15')}
                onClick={() => { setProfileAvatar(''); void saveUserProfile(profileName, ''); }}>
                <Trash2 className="size-3.5" />
              </button>
            )}
            <button type="button" aria-label="Sync from Command Code" title="Sync from Command Code" disabled={savingProfile} className={cn(iconButton, 'border border-white/15')}
              onClick={() => void syncUserProfile()}>
              <RefreshCw className="size-3.5" />
            </button>
          </div>
        </Row>
        {profileStatus && <p role="status" className="pb-3 text-xs text-mutedtext">{profileStatus}</p>}
      </Card>
      <Card title="Plan">
        <Row label={usage?.plan ? `${usage.plan} plan` : 'Plan'} description={usageNote || (usage?.renewsAt ? `Renews ${shortDate(usage.renewsAt)}.` : usage?.endsAt ? `Ends ${shortDate(usage.endsAt)}.` : 'Billed through Command Code.')}>
          <button type="button" className={actionClass} onClick={goToUsage}>See usage</button>
        </Row>
      </Card>
    </>);
}
