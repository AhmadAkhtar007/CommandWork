import { ArrowLeft, BarChart3, Bell, Brain, Palette, Database, Info, Monitor, Plug, Search, Settings2, Sparkles, UserRound } from 'lucide-react';
import { useState } from 'react';
import { isNative } from '@/lib/bridge';
import { useAppState } from '@/state/store';
import { Connectors } from './Connectors';
import type { Project } from './ProjectOverview';
import { ErrorCard } from './ErrorCard';
import { GeneralSection } from './settings/General';
import { AssistantSection } from './settings/Assistant';
import { TasteSection } from './settings/Taste';
import { MemorySection } from './settings/Memory';
import { ComputerControlSection } from './settings/ComputerControl';
import { NotificationsSection } from './settings/Notifications';
import { UsageSection } from './settings/Usage';
import { AccountSection } from './settings/Account';
import { DataSection } from './settings/Data';
import { AboutSection } from './settings/About';
import { Card, Row } from './settings/parts';

const sections = [
  { name: 'General', icon: Settings2, keywords: 'startup start last chat enter send outputs open files awake sleep text size font dictation voice language' },
  { name: 'Assistant', icon: Sparkles, keywords: 'model effort mode copilot autopilot default suggest suggestions next message' },
  { name: 'Taste', icon: Palette, keywords: 'taste preferences tone style formatting layout writing learned' },
  { name: 'Memory', icon: Brain, keywords: 'memory remember facts forget history clients business context' },
  { name: 'Computer control', icon: Monitor, keywords: 'browser desktop apps windows block blocked never touch approvals always allow revoke permissions' },
  { name: 'Connectors & Skills', icon: Plug, keywords: 'connectors skills mcp apps integrations' },
  { name: 'Notifications', icon: Bell, keywords: 'notify notification finished done approval failed alerts' },
  { name: 'Usage', icon: BarChart3, keywords: 'usage statistics stats credits limits tokens chart tasks files time plan' },
  { name: 'Account', icon: UserRound, keywords: 'profile name avatar photo sync plan billing renew' },
  { name: 'Data', icon: Database, keywords: 'files folder archived chats restore cache clear drafts storage privacy' },
  { name: 'About', icon: Info, keywords: 'version command code engine keyboard shortcuts' },
] as const;
type SectionName = (typeof sections)[number]['name'];

/** The Settings frame: search, section list and errors. Each section lives in settings/. */
export function Settings({ close, project, initialSection }: { close: () => void; project?: Project; initialSection?: string }) {
  const [section, setSection] = useState<SectionName>(() => sections.find(item => item.name === initialSection)?.name ?? 'General');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const { cwd, overview } = useAppState();
  const activeProject = project ?? overview?.projects.find(item => item.path === cwd);
  const memoryProject = overview?.projects.find(item => item.path === (activeProject?.path ?? cwd));
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = sections.filter(item => words.every(word => (item.name + ' ' + item.keywords).toLowerCase().includes(word)));
  const fail = (reason: unknown, fallback: string) => setError(reason instanceof Error ? reason.message : fallback);
  const shownSection = matches.some(item => item.name === section) ? section : matches[0]?.name;

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas text-text">
      <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-border px-4 select-none [-webkit-app-region:drag] [&_button]:[-webkit-app-region:no-drag]">
        <button autoFocus type="button" onClick={close} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text">
          <ArrowLeft className="size-4" /> Back to workbench
        </button>
      </header>

      <div className="cw-scroll flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row">
        <nav aria-label="Settings sections" className="flex shrink-0 flex-wrap gap-1 border-b border-border bg-surface p-3 lg:w-56 lg:flex-col lg:border-r lg:border-b-0">
          <label className="mb-1 flex min-w-0 items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-2.5 py-2 text-mutedtext focus-within:border-accent">
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <input aria-label="Search settings" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search settings"
              className="w-full min-w-0 bg-transparent text-xs text-text placeholder:text-faint outline-none" />
          </label>
          {!matches.length && <p role="status" className="px-2 py-1 text-xs text-mutedtext">No matching settings.</p>}
          {matches.map(({ name, icon: Icon }) => (
            <button key={name} type="button" aria-current={shownSection === name ? 'page' : undefined}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-mutedtext transition-colors hover:bg-white/[0.05] hover:text-text aria-[current=page]:bg-white/[0.09] aria-[current=page]:text-text"
              onClick={() => { setSection(name); setError(''); }}>
              <Icon className="size-4 shrink-0" /><span>{name}</span>
            </button>
          ))}
        </nav>

        {shownSection === 'Connectors & Skills' && isNative ? (
          <div className="min-w-0 flex-1">
            <Connectors />
          </div>
        ) : (
          <div className="mx-auto w-full min-w-0 max-w-3xl space-y-6 px-5 py-8 sm:px-8">
            <h1 className="text-2xl font-semibold tracking-tight">{shownSection ?? 'Settings'}</h1>
            {error && <ErrorCard message={error} onDismiss={() => setError('')} />}

            {shownSection === 'General' && <GeneralSection />}
            {shownSection === 'Assistant' && <AssistantSection />}
            {shownSection === 'Taste' && <TasteSection key={memoryProject?.id ?? 'none'} project={memoryProject?.id && memoryProject.id !== 'chats' ? memoryProject : undefined} fail={fail} />}
            {shownSection === 'Memory' && <MemorySection project={memoryProject} fail={fail} />}
            {shownSection === 'Computer control' && <ComputerControlSection fail={fail} />}
            {shownSection === 'Connectors & Skills' && (
              <Card>
                <Row label="Connectors and skills" description="Connect apps like Gmail or Notion, and add skills the assistant can use in every chat.">
                  <span className="text-xs text-faint">Desktop app only</span>
                </Row>
              </Card>
            )}
            {shownSection === 'Notifications' && <NotificationsSection />}
            {shownSection === 'Usage' && <UsageSection />}
            {shownSection === 'Account' && <AccountSection fail={fail} goToUsage={() => setSection('Usage')} />}
            {shownSection === 'Data' && <DataSection project={memoryProject} fail={fail} close={close} />}
            {shownSection === 'About' && <AboutSection />}
          </div>
        )}
      </div>
    </div>
  );
}
