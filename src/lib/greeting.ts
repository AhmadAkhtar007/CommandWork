// New-chat greeting: a first line fitted to the time and day, a second line from a small pool.
// "{name}" becomes ", Name", or nothing when the name is unknown.
type Slot = 'morning' | 'afternoon' | 'evening' | 'night';

const TITLES: Record<Slot, string[]> = {
  morning: ['Good morning{name}', 'Morning{name}'],
  afternoon: ['Good afternoon{name}', 'Afternoon{name}'],
  evening: ['Good evening{name}', 'Evening{name}'],
  night: ['Still up{name}?', 'Burning the midnight oil{name}?'],
};
const ANYTIME = ['Where do we start?', 'What are we making today?', 'What can I take off your plate?'];
const SUBTITLES: Record<Slot, string[]> = {
  morning: [...ANYTIME, "What's first on the list?"],
  afternoon: [...ANYTIME, "What's next?"],
  evening: [...ANYTIME, 'Wrapping something up?'],
  night: [...ANYTIME, 'Quick one, or a long one?'],
};

function slotOf(hour: number): Slot {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

function titlesFor(date: Date): string[] {
  const slot = slotOf(date.getHours());
  const day = date.getDay();
  const titles = [...TITLES[slot]];
  if (slot === 'night') return titles;
  if (day === 1 && slot === 'morning') titles.push('Fresh week{name}');
  if (day === 5 && slot === 'afternoon') titles.push('Happy Friday{name}');
  if (day === 0 || day === 6) titles.push(`Happy ${day === 0 ? 'Sunday' : 'Saturday'}{name}`);
  return titles;
}

export type Greeting = { title: string; subtitle: string };

/** Picks a pair at random, never repeating the previous pair's lines when there is a choice. */
export function pickGreeting(date: Date, previous?: Greeting, random = Math.random): Greeting {
  const pick = (pool: string[], last?: string) => {
    const options = pool.length > 1 ? pool.filter(line => line !== last) : pool;
    return options[Math.floor(random() * options.length)];
  };
  return {
    title: pick(titlesFor(date), previous?.title),
    subtitle: pick(SUBTITLES[slotOf(date.getHours())], previous?.subtitle),
  };
}

export const withName = (title: string, name?: string) => title.replace('{name}', name ? `, ${name}` : '');
