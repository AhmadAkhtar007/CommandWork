// Official connectors offered on the Connectors page, and how other screens name them.
export type Category = 'Google Workspace' | 'Docs & knowledge' | 'Projects & tasks' | 'Communication' | 'Scheduling & automation' | 'Sales & finance' | 'Newsletters' | 'Design' | 'Websites & hosting';
type CatalogEntry = { name: string; label: string; description: string; category: Category; url: string; domain: string; note?: string };

// Official connectors only, run by each company, chosen for knowledge work. Google's need a one-time setup (see GoogleSetup).
export const catalog: CatalogEntry[] = [
  { name: 'gmail', label: 'Gmail', description: 'Search, read and draft emails.', category: 'Google Workspace', url: '', domain: 'mail.google.com' },
  { name: 'google_drive', label: 'Google Drive', description: 'Find and read your files.', category: 'Google Workspace', url: '', domain: 'drive.google.com' },
  { name: 'google_docs', label: 'Google Docs', description: 'Read, write and edit documents.', category: 'Google Workspace', url: '', domain: 'docs.google.com' },
  { name: 'google_sheets', label: 'Google Sheets', description: 'Read and update spreadsheets.', category: 'Google Workspace', url: '', domain: 'sheets.google.com' },
  { name: 'google_slides', label: 'Google Slides', description: 'Read and edit presentations.', category: 'Google Workspace', url: '', domain: 'slides.google.com' },
  { name: 'google_calendar', label: 'Google Calendar', description: 'Check availability and manage events.', category: 'Google Workspace', url: '', domain: 'calendar.google.com' },
  { name: 'google_chat', label: 'Google Chat', description: 'Read spaces and messages.', category: 'Google Workspace', url: '', domain: 'chat.google.com' },
  { name: 'google_tasks', label: 'Google Tasks', description: 'See and update your to-do lists.', category: 'Google Workspace', url: '', domain: 'tasks.google.com' },
  { name: 'notion', label: 'Notion', description: 'Pages, notes and team wikis.', category: 'Docs & knowledge', url: 'https://mcp.notion.com/mcp', domain: 'notion.so' },
  { name: 'airtable', label: 'Airtable', description: 'Read and update bases and records.', category: 'Docs & knowledge', url: 'https://mcp.airtable.com/mcp', domain: 'airtable.com' },
  { name: 'box', label: 'Box', description: 'Search and read company files.', category: 'Docs & knowledge', url: 'https://mcp.box.com', domain: 'box.com', note: 'A Box admin must turn it on first.' },
  { name: 'asana', label: 'Asana', description: 'Tasks, projects and status reports.', category: 'Projects & tasks', url: 'https://mcp.asana.com/v2/mcp', domain: 'asana.com' },
  { name: 'atlassian', label: 'Jira & Confluence', description: 'Issues, sprints and team pages.', category: 'Projects & tasks', url: 'https://mcp.atlassian.com/v2/mcp', domain: 'atlassian.com' },
  { name: 'clickup', label: 'ClickUp', description: 'Tasks, docs and workspaces.', category: 'Projects & tasks', url: 'https://mcp.clickup.com/mcp', domain: 'clickup.com' },
  { name: 'linear', label: 'Linear', description: 'Issues, projects and roadmaps.', category: 'Projects & tasks', url: 'https://mcp.linear.app/mcp', domain: 'linear.app' },
  { name: 'slack', label: 'Slack', description: 'Read channels and post updates.', category: 'Communication', url: 'https://mcp.slack.com/mcp', domain: 'slack.com' },
  { name: 'calendly', label: 'Calendly', description: 'Find open times and book meetings.', category: 'Scheduling & automation', url: 'https://mcp.calendly.com', domain: 'calendly.com' },
  { name: 'zapier', label: 'Zapier', description: 'Run actions in thousands of other apps.', category: 'Scheduling & automation', url: 'https://mcp.zapier.com/api/v1/connect', domain: 'zapier.com' },
  { name: 'hubspot', label: 'HubSpot', description: 'Contacts, deals and companies.', category: 'Sales & finance', url: 'https://mcp.hubspot.com', domain: 'hubspot.com' },
  { name: 'stripe', label: 'Stripe', description: 'Payments, customers and invoices.', category: 'Sales & finance', url: 'https://mcp.stripe.com', domain: 'stripe.com' },
  { name: 'kit', label: 'Kit', description: 'Subscribers, tags and broadcasts.', category: 'Newsletters', url: 'https://app.kit.com/mcp', domain: 'kit.com', note: 'Creator plans and up.' },
  { name: 'beehiiv', label: 'beehiiv', description: 'Posts, subscribers and stats.', category: 'Newsletters', url: 'https://mcp.beehiiv.com/mcp', domain: 'beehiiv.com', note: 'Read only on the free plan.' },
  { name: 'canva', label: 'Canva', description: 'Create and edit designs.', category: 'Design', url: 'https://mcp.canva.com/mcp', domain: 'canva.com' },
  { name: 'figma', label: 'Figma', description: 'Read designs and their details.', category: 'Design', url: 'https://mcp.figma.com/mcp', domain: 'figma.com' },
  { name: 'framer', label: 'Framer', description: 'Edit pages, CMS content and SEO.', category: 'Websites & hosting', url: 'https://mcp.framer.com/mcp', domain: 'framer.com' },
  { name: 'webflow', label: 'Webflow', description: 'Update sites and CMS collections.', category: 'Websites & hosting', url: 'https://mcp.webflow.com/mcp', domain: 'webflow.com' },
  { name: 'wix', label: 'Wix', description: 'Manage sites, bookings and store data.', category: 'Websites & hosting', url: 'https://mcp.wix.com/mcp', domain: 'wix.com' },
  { name: 'hostinger', label: 'Hostinger', description: 'Domains, DNS, hosting and WordPress.', category: 'Websites & hosting', url: 'https://mcp.hostinger.com', domain: 'hostinger.com' },
  { name: 'vercel', label: 'Vercel', description: 'Projects, deployments and logs.', category: 'Websites & hosting', url: 'https://mcp.vercel.com', domain: 'vercel.com' },
  { name: 'railway', label: 'Railway', description: 'Services, deployments and variables.', category: 'Websites & hosting', url: 'https://mcp.railway.com', domain: 'railway.com' },
];
export const CATEGORIES: Category[] = ['Google Workspace', 'Docs & knowledge', 'Projects & tasks', 'Communication', 'Scheduling & automation', 'Sales & finance', 'Newsletters', 'Design', 'Websites & hosting'];
export const GOOGLE_SETUP = 'https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=desktop&isAgent=true';

/** Name and icon domain for a connector, for places outside this page (e.g. approvals). */
export function connectorInfo(name: string) {
  const entry = catalog.find(item => item.name === name.toLowerCase());
  return { label: entry?.label ?? name.replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase()), domain: entry?.domain };
}

