
export type Division = 'marine' | 'fencing' | 'all';

export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'Check' | 'Credit Card' | 'Zelle' | 'Discount';

export interface Payment {
  id: string;
  projectId: string;
  projectName: string;
  invoiceId?: string;
  amount: number;
  date: string;
  method: PaymentMethod;
  reference: string;
}

export interface Invoice {
  id: string;
  projectId: string;
  projectName: string;
  invoiceNumber: string;
  amount: number;
  date: string;
  status: 'Draft' | 'Sent' | 'Paid';
  description?: string;
  division?: 'marine' | 'fencing';
}

export interface UserPermissions {
  allowedViews: View[];
  allowedDivisions: ('marine' | 'fencing')[];
  canViewFinancials: boolean;
  canCreateQuotes: boolean;
  canEditProjects: boolean;
}

export type UserPermissionsMap = Record<string, UserPermissions>;

export interface User {
  id: string;
  username: string;
  password?: string;
  name: string;
  role: 'Admin' | 'Editor' | 'Viewer';
  createdAt: string;
  permissions?: UserPermissions;
}


export type ExpenseCategory = 'Staff Hour' | 'Insurance' | 'Gas/Fuel' | 'Tools' | 'Equipment' | 'Materials' | 'Miscellaneous';

export interface Expense {
  id: string;
  category: ExpenseCategory;
  note: string;
  amount: number;
  date: string;
}

export interface Project {
  id: string;
  name: string;
  client: string;
  totalAmount: number;     // Monto base + Change Orders
  originalAmount: number;  // Monto inicial sin CO
  balance: number;         // Lo que falta por cobrar
  paidAmount: number;      // Lo ya recibido
  totalExpenses: number;   // Costos de materiales/labor
  expensesList?: Expense[]; // Lista detallada de gastos
  profit: number;          // totalAmount - totalExpenses
  startDate: string;
  estimatedEndDate?: string;
  status: 'Draft' | 'Signed' | 'In Progress' | 'Active' | 'Finished';
  pipelineStage?: string;
  pm_data?: string;
  division?: 'marine' | 'fencing';
}

export const getProjectDivision = (p: any): 'marine' | 'fencing' => {
  if (!p) return 'marine';
  if (p.division === 'fencing') return 'fencing';
  if (p.division === 'marine') return 'marine';
  if (p.pm_data) {
    try {
      const pm = typeof p.pm_data === 'string' ? JSON.parse(p.pm_data) : p.pm_data;
      if (pm?.division === 'fencing') return 'fencing';
      if (pm?.division === 'marine') return 'marine';
      if (pm?.projectType && typeof pm.projectType === 'string' && pm.projectType.toLowerCase().includes('fence')) return 'fencing';
      if (pm?.title && typeof pm.title === 'string' && /fence|fencing/i.test(pm.title)) return 'fencing';
    } catch {}
  }
  if (p.name && /fence|fencing/i.test(p.name)) {
    return 'fencing';
  }
  return 'marine';
};

export interface Crew {
  id: string;
  name: string;
  color: string;
}

export interface Assignment {
  id: string;
  crewId: string;
  projectId: string;
  date: string;
  activity: string;
  workers?: string;
  status: 'Pending' | 'Completed';
}

export type View = 'Home' | 'Quotes' | 'Invoices' | 'Payments Made' | 'New Contract' | 'Project Search' | 'User Management' | 'Schedule' | 'Completed Projects' | 'Active Projects' | 'Pending Projects' | 'Sign Contracts';

export const ALL_VIEWS: View[] = [
  'Home',
  'Quotes',
  'Invoices',
  'Payments Made',
  'Active Projects',
  'Sign Contracts',
  'Completed Projects',
  'Schedule',
  'New Contract',
  'Project Search',
  'User Management'
];

export const FULL_ADMIN_PERMISSIONS: UserPermissions = {
  allowedViews: [...ALL_VIEWS],
  allowedDivisions: ['marine', 'fencing'],
  canViewFinancials: true,
  canCreateQuotes: true,
  canEditProjects: true
};

export const getDefaultPermissionsForUser = (user: User): UserPermissions => {
  const uname = (user.username || '').toLowerCase().trim();
  if (uname === 'admin') {
    return { ...FULL_ADMIN_PERMISSIONS, allowedViews: [...ALL_VIEWS], allowedDivisions: ['marine', 'fencing'] };
  }
  // Keep Alex & Kelvin/Kevin's established Schedule-only default until Admin customizes them
  if (uname === 'alex' || uname === 'kelvin' || uname === 'kevin') {
    return {
      allowedViews: ['Schedule'],
      allowedDivisions: ['marine', 'fencing'],
      canViewFinancials: false,
      canCreateQuotes: false,
      canEditProjects: true
    };
  }
  if (user.role === 'Admin') {
    return { ...FULL_ADMIN_PERMISSIONS, allowedViews: [...ALL_VIEWS], allowedDivisions: ['marine', 'fencing'] };
  }
  if (user.role === 'Editor') {
    return {
      allowedViews: ['Schedule', 'Quotes'],
      allowedDivisions: ['marine', 'fencing'],
      canViewFinancials: false,
      canCreateQuotes: true,
      canEditProjects: true
    };
  }
  // Viewer (Read Only & Restricted)
  return {
    allowedViews: ['Schedule'],
    allowedDivisions: ['marine', 'fencing'],
    canViewFinancials: false,
    canCreateQuotes: false,
    canEditProjects: false
  };
};

export const getEffectiveUserPermissions = (
  user: User | null | undefined,
  permissionsMap?: UserPermissionsMap
): UserPermissions => {
  if (!user) return FULL_ADMIN_PERMISSIONS;
  const uname = (user.username || '').toLowerCase().trim();
  if (uname === 'admin') return FULL_ADMIN_PERMISSIONS;

  const custom =
    permissionsMap?.[uname] ||
    permissionsMap?.[user.id] ||
    user.permissions;

  if (custom) {
    const allowedViews = Array.isArray(custom.allowedViews) && custom.allowedViews.length > 0
      ? [...custom.allowedViews]
      : ['Schedule'] as View[];
    // Ensure Quotes view stays in sync with canCreateQuotes
    const syncedViews: View[] = custom.canCreateQuotes
      ? (allowedViews.includes('Quotes') ? allowedViews : [...allowedViews, 'Quotes'])
      : allowedViews.filter(v => v !== 'Quotes');

    const finalViews: View[] = syncedViews.length > 0 ? syncedViews : ['Schedule'];
    const allowedDivisions: ('marine' | 'fencing')[] =
      Array.isArray(custom.allowedDivisions) && custom.allowedDivisions.length > 0
        ? custom.allowedDivisions
        : ['marine', 'fencing'];

    return {
      allowedViews: finalViews,
      allowedDivisions,
      canViewFinancials: Boolean(custom.canViewFinancials),
      canCreateQuotes: Boolean(custom.canCreateQuotes),
      canEditProjects: Boolean(custom.canEditProjects)
    };
  }

  return getDefaultPermissionsForUser(user);
};


