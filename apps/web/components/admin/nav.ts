import { BellRinging, Calendar, ChartBar, ClockCounterClockwise, Envelope, Flag, Globe, Handshake, ListChecks, ShieldCheck, ShoppingBag, SquaresFour, Target, Trophy, Users } from '@phosphor-icons/react/ssr';
import type { Icon as PhosphorIcon } from '@phosphor-icons/react';

/** The admin's sections. The order here is the order in the sidebar. */
export type AdminTab =
  | 'overview' | 'website' | 'people' | 'activity'
  | 'moderation' | 'redemptions' | 'races'
  | 'partners' | 'store' | 'challenges' | 'reports' | 'campaigns'
  | 'events' | 'waitlist' | 'broadcasts';

export interface NavItem { id: AdminTab; label: string; Icon: PhosphorIcon }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Studio',
    items: [
      { id: 'overview', label: 'Overview', Icon: SquaresFour },
      { id: 'website',  label: 'Website',  Icon: Globe },
      { id: 'people',   label: 'People',   Icon: Users },
      { id: 'activity', label: 'Activity', Icon: ClockCounterClockwise },
    ],
  },
  {
    label: 'Review',
    items: [
      { id: 'moderation', label: 'Moderation', Icon: Flag },
      { id: 'redemptions', label: 'Redemptions', Icon: ShieldCheck },
      { id: 'races',      label: 'Races',      Icon: Trophy },
    ],
  },
  {
    label: 'Store',
    items: [
      { id: 'partners',  label: 'Partners',   Icon: Handshake },
      { id: 'store',     label: 'PACE Store', Icon: ShoppingBag },
      { id: 'challenges', label: 'Challenges', Icon: Target },
      { id: 'reports',   label: 'Reports',    Icon: ChartBar },
      { id: 'campaigns', label: 'Campaigns',  Icon: BellRinging },
    ],
  },
  {
    label: 'Content',
    items: [
      { id: 'events',     label: 'Events',     Icon: Calendar },
      { id: 'waitlist',   label: 'Waitlist',   Icon: ListChecks },
      { id: 'broadcasts', label: 'Broadcasts', Icon: Envelope },
    ],
  },
];

export const DEFAULT_TAB: AdminTab = 'overview';

const IDS = NAV_GROUPS.flatMap(g => g.items.map(i => i.id));
export function asTab(value: string | null | undefined): AdminTab | null {
  return IDS.find(id => id === value) ?? null;
}
