export type CommandCategory = 'General' | 'Finance' | 'Trip' | 'Group' | 'AI';

export type CommandPermission = 'authenticated' | 'member' | 'admin';

export interface SyncyCommandDefinition {
  name: string;
  category: CommandCategory;
  description: string;
  icon: string;
  syntax: string;
  example: string;
  requiredArgs: string[];
  permission: CommandPermission;
  requiresAI: boolean;
  requiresConfirmation: boolean;
  active: boolean;
}

export const SYNCY_COMMANDS: SyncyCommandDefinition[] = [
  // General
  {
    name: 'help',
    category: 'General',
    description: 'Show all available Syncy slash commands and examples.',
    icon: 'HelpCircle',
    syntax: '/help [command]',
    example: '/help expense',
    requiredArgs: [],
    permission: 'authenticated',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },

  // Finance
  {
    name: 'expense',
    category: 'Finance',
    description: 'Prepare a new trip expense with confirmation preview.',
    icon: 'Receipt',
    syntax: '/expense <amount> <title> [split <N>]',
    example: '/expense 1500 hotel split 4',
    requiredArgs: ['amount', 'title'],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: true,
    active: true,
  },
  {
    name: 'balance',
    category: 'Finance',
    description: 'Show member balances and who owes whom.',
    icon: 'Scale',
    syntax: '/balance [trip name]',
    example: '/balance',
    requiredArgs: [],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'settle',
    category: 'Finance',
    description: 'Prepare a settlement payment between trip members.',
    icon: 'Handshake',
    syntax: '/settle <amount> <member name>',
    example: '/settle 500 Punna',
    requiredArgs: ['amount', 'member'],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: true,
    active: true,
  },
  {
    name: 'budget',
    category: 'Finance',
    description: 'Display trip budget, total spent, and remaining balance.',
    icon: 'Wallet',
    syntax: '/budget [trip name]',
    example: '/budget',
    requiredArgs: [],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'split',
    category: 'Finance',
    description: 'Calculate an equal split without saving to database.',
    icon: 'Calculator',
    syntax: '/split <amount> [people]',
    example: '/split 2400 4',
    requiredArgs: ['amount'],
    permission: 'authenticated',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'spending',
    category: 'Finance',
    description: 'View category-wise expenditure breakdown for the trip.',
    icon: 'PieChart',
    syntax: '/spending [trip name]',
    example: '/spending',
    requiredArgs: [],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },

  // Trip Management
  {
    name: 'trips',
    category: 'Trip',
    description: 'List your upcoming, active, and completed trips.',
    icon: 'Compass',
    syntax: '/trips',
    example: '/trips',
    requiredArgs: [],
    permission: 'authenticated',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'itinerary',
    category: 'Trip',
    description: 'Show your trip itinerary (all days, day N, or tomorrow).',
    icon: 'CalendarDays',
    syntax: '/itinerary [day N | tomorrow]',
    example: '/itinerary tomorrow',
    requiredArgs: [],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'destination',
    category: 'Trip',
    description: 'Show destination overview, dates, and quick links.',
    icon: 'MapPin',
    syntax: '/destination [trip name]',
    example: '/destination',
    requiredArgs: [],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'route',
    category: 'Trip',
    description: 'Generate a Google Maps route between two places.',
    icon: 'Navigation',
    syntax: '/route <origin> to <destination>',
    example: '/route hotel to temple',
    requiredArgs: ['origin', 'destination'],
    permission: 'authenticated',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'weather',
    category: 'Trip',
    description: 'Check live weather for a destination.',
    icon: 'CloudSun',
    syntax: '/weather [city]',
    example: '/weather Tirupati',
    requiredArgs: [],
    permission: 'authenticated',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'members',
    category: 'Trip',
    description: 'List active members and roles in the current trip.',
    icon: 'Users',
    syntax: '/members [trip name]',
    example: '/members',
    requiredArgs: [],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'vault',
    category: 'Trip',
    description: 'List uploaded travel documents in Travel Vault.',
    icon: 'FolderLock',
    syntax: '/vault [trip name]',
    example: '/vault',
    requiredArgs: [],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },

  // Group Operations
  {
    name: 'poll',
    category: 'Group',
    description: 'Post a poll to your trip Group Chat.',
    icon: 'ListChecks',
    syntax: '/poll <question> | <option 1> | <option 2>',
    example: '/poll Dinner tonight? | Biryani | Pizza',
    requiredArgs: ['question', 'options'],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'announce',
    category: 'Group',
    description: 'Send a notification announcement to all trip members.',
    icon: 'Megaphone',
    syntax: '/announce <message>',
    example: '/announce Bus leaves at 6:30 AM sharp!',
    requiredArgs: ['message'],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'checkin',
    category: 'Group',
    description: 'Share a quick check-in status with your trip group.',
    icon: 'CheckCircle2',
    syntax: '/checkin <location or note>',
    example: '/checkin Reached Tirupati railway station',
    requiredArgs: ['location'],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'where',
    category: 'Group',
    description: 'See which trip members are sharing live location.',
    icon: 'Radio',
    syntax: '/where [trip name]',
    example: '/where',
    requiredArgs: [],
    permission: 'member',
    requiresAI: false,
    requiresConfirmation: false,
    active: true,
  },

  // AI-Powered Commands
  {
    name: 'optimize',
    category: 'AI',
    description: 'Analyze itinerary and propose a better route & schedule.',
    icon: 'Sparkles',
    syntax: '/optimize [tomorrow | day N]',
    example: '/optimize tomorrow',
    requiredArgs: [],
    permission: 'member',
    requiresAI: true,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'repair',
    category: 'AI',
    description: 'Detect itinerary timing conflicts and suggest fixes.',
    icon: 'Wrench',
    syntax: '/repair [day N]',
    example: '/repair',
    requiredArgs: [],
    permission: 'member',
    requiresAI: true,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'discover',
    category: 'AI',
    description: 'Discover top attractions, food, or temples nearby.',
    icon: 'Compass',
    syntax: '/discover [place or category]',
    example: '/discover temples',
    requiredArgs: [],
    permission: 'member',
    requiresAI: true,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'forecast',
    category: 'AI',
    description: 'Estimate remaining trip expenditure from current data.',
    icon: 'TrendingUp',
    syntax: '/forecast [budget]',
    example: '/forecast budget',
    requiredArgs: [],
    permission: 'member',
    requiresAI: true,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'autopilot',
    category: 'AI',
    description: 'Review trip readiness and get proactive recommendations.',
    icon: 'Bot',
    syntax: '/autopilot',
    example: '/autopilot',
    requiredArgs: [],
    permission: 'member',
    requiresAI: true,
    requiresConfirmation: false,
    active: true,
  },
  {
    name: 'recap',
    category: 'AI',
    description: 'Generate a summary recap using actual trip data.',
    icon: 'FileText',
    syntax: '/recap [trip name]',
    example: '/recap',
    requiredArgs: [],
    permission: 'member',
    requiresAI: true,
    requiresConfirmation: false,
    active: true,
  },
];

export const ACTIVE_SYNCY_COMMANDS = SYNCY_COMMANDS.filter((c) => c.active);

export function findSyncyCommand(name: string): SyncyCommandDefinition | undefined {
  const clean = name.trim().replace(/^\//, '').toLowerCase();
  return ACTIVE_SYNCY_COMMANDS.find((c) => c.name === clean);
}

export function filterSyncyCommands(query: string): SyncyCommandDefinition[] {
  const q = query.trim().replace(/^\//, '').toLowerCase();
  if (!q) return ACTIVE_SYNCY_COMMANDS;
  return ACTIVE_SYNCY_COMMANDS.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q)
  );
}
