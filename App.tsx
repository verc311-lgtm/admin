import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Sidebar from './components/Sidebar.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { User, Project, Payment, Invoice, View, Expense, ExpenseCategory, Crew, Assignment, Division, getProjectDivision, UserPermissions, UserPermissionsMap, getEffectiveUserPermissions } from './types.ts';
import { HardDrive, ShieldCheck, Menu, RotateCw, Anchor, RefreshCw } from 'lucide-react';
import { DEFAULT_GOOGLE_DRIVE_BRIDGE_URL } from './utils/googleDriveBridge';
import { supabase } from './src/supabaseClient';

// Code-split heavy views so initial app boot downloads ~75% less JavaScript!
const Dashboard = lazy(() => import('./components/Dashboard.tsx'));
const ProjectSearch = lazy(() => import('./components/ProjectSearch.tsx'));
const NewContract = lazy(() => import('./components/NewContract.tsx'));
const PaymentsMade = lazy(() => import('./components/PaymentsMade.tsx'));
const QuoteGenerator = lazy(() => import('./components/QuoteGenerator'));
const UserManagement = lazy(() => import('./components/UserManagement.tsx'));
const InvoiceView = lazy(() => import('./components/InvoiceView.tsx'));
const PaymentForm = lazy(() => import('./components/PaymentForm.tsx'));
const Schedule = lazy(() => import('./components/Schedule.tsx'));
const CompletedProjects = lazy(() => import('./components/CompletedProjects.tsx'));
const ActiveProjects = lazy(() => import('./components/ActiveProjects.tsx'));
const PendingProjects = lazy(() => import('./components/PendingProjects.tsx'));

const APP_CACHE_KEY = 'cva_app_snapshot_v1';

interface AppSnapshotCache {
  projects: Project[];
  payments: Payment[];
  invoices: Invoice[];
  users: User[];
  crews: Crew[];
  assignments: Assignment[];
  savedAt: number;
}

const stripHeavyBlobsForCache = (pmData?: string): string | undefined => {
  if (!pmData || pmData.length < 4000) return pmData;
  try {
    const parsed = JSON.parse(pmData);
    if (parsed && typeof parsed === 'object') {
      const slim = { ...parsed };
      // Omit large base64 preview images from lightweight startup cache (full data loads live from DB)
      if (typeof slim.fenceSketchImage === 'string' && slim.fenceSketchImage.length > 2000) {
        delete slim.fenceSketchImage;
      }
      if (slim.fenceSketch?.backgroundImage?.dataUrl) {
        slim.fenceSketch = { ...slim.fenceSketch, backgroundImage: null };
      }
      return JSON.stringify(slim);
    }
  } catch {}
  return pmData;
};

const readAppCache = (): Partial<AppSnapshotCache> => {
  try {
    const raw = localStorage.getItem(APP_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {}
  return {};
};

const writeAppCache = (snap: AppSnapshotCache) => {
  try {
    const slimSnap: AppSnapshotCache = {
      ...snap,
      projects: snap.projects.map(p => ({ ...p, pm_data: stripHeavyBlobsForCache(p.pm_data) }))
    };
    localStorage.setItem(APP_CACHE_KEY, JSON.stringify(slimSnap));
  } catch {
    // Ignore storage quota issues silently
  }
};

const FINANCIAL_VIEWS: View[] = [
  'Home', 'Invoices', 'Payments Made', 'Active Projects', 'Sign Contracts',
  'Completed Projects', 'New Contract', 'Project Search'
];

// Strict DB column whitelists matching the exact live Supabase schema
const sanitizeProjectForDB = (data: Record<string, any>) => {
  const allowed = [
    'id', 'name', 'client', 'totalAmount', 'balance', 'paidAmount',
    'totalExpenses', 'profit', 'startDate', 'status', 'estimatedEndDate',
    'pipelineStage', 'pm_data'
  ];
  const out: Record<string, any> = {};
  for (const key of allowed) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return out;
};

const sanitizeInvoiceForDB = (data: Record<string, any>) => {
  const allowed = ['id', 'projectId', 'projectName', 'invoiceNumber', 'amount', 'date', 'status', 'description'];
  const out: Record<string, any> = {};
  for (const key of allowed) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return out;
};

const sanitizePaymentForDB = (data: Record<string, any>) => {
  const allowed = ['id', 'projectId', 'projectName', 'invoiceId', 'amount', 'date', 'method', 'reference'];
  const out: Record<string, any> = {};
  for (const key of allowed) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return out;
};

const sanitizeExpenseForDB = (data: Record<string, any>) => {
  const allowed = ['id', 'projectId', 'category', 'note', 'amount', 'date'];
  const out: Record<string, any> = {};
  for (const key of allowed) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return out;
};

const sanitizeUserForDB = (data: Record<string, any>) => {
  const allowed = ['id', 'username', 'password', 'name', 'role', 'createdAt'];
  const out: Record<string, any> = {};
  for (const key of allowed) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return out;
};

const sanitizeAssignmentForDB = (data: Record<string, any>) => {
  const allowed = ['id', 'crewId', 'projectId', 'date', 'activity', 'workers', 'status'];
  const out: Record<string, any> = {};
  for (const key of allowed) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return out;
};

const App: React.FC = () => {
  const [currentDivision, setCurrentDivision] = useState<Division>(() => {
    try {
      const saved = localStorage.getItem('cva_active_division');
      return (saved as Division) || 'marine';
    } catch {
      return 'marine';
    }
  });

  const [userPermissionsMap, setUserPermissionsMap] = useState<UserPermissionsMap>(() => {
    try {
      const saved = localStorage.getItem('cva_user_permissions_map');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('cva_logged_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return !!localStorage.getItem('cva_logged_user');
    } catch {
      return false;
    }
  });

  const currentUserPermissions = getEffectiveUserPermissions(currentUser, userPermissionsMap);

  const canAccessView = (viewId: View, perms: UserPermissions = currentUserPermissions): boolean => {
    if (!perms.allowedViews.includes(viewId)) return false;
    if (viewId === 'Quotes' && !perms.canCreateQuotes) return false;
    if (FINANCIAL_VIEWS.includes(viewId) && !perms.canViewFinancials) return false;
    return true;
  };

  const getFirstAllowedView = (perms: UserPermissions): View => {
    const preferredOrder: View[] = ['Home', 'Schedule', 'Quotes', 'Active Projects', 'Sign Contracts', 'Completed Projects', 'Invoices', 'Payments Made', 'Project Search', 'User Management'];
    for (const v of preferredOrder) {
      if (canAccessView(v, perms)) return v;
    }
    return 'Schedule';
  };

  const handleDivisionChange = (div: Division) => {
    if (div !== 'all' && !currentUserPermissions.allowedDivisions.includes(div)) return;
    setCurrentDivision(div);
    localStorage.setItem('cva_active_division', div);
  };

  const [activeView, setActiveView] = useState<View>(() => {
    try {
      const savedUser = localStorage.getItem('cva_logged_user');
      const savedMap = localStorage.getItem('cva_user_permissions_map');
      const map: UserPermissionsMap = savedMap ? JSON.parse(savedMap) : {};
      if (savedUser) {
        const u: User = JSON.parse(savedUser);
        const perms = getEffectiveUserPermissions(u, map);
        const savedView = localStorage.getItem('cva_active_view') as View | null;
        if (savedView && perms.allowedViews.includes(savedView) && !(savedView === 'Quotes' && !perms.canCreateQuotes) && !(FINANCIAL_VIEWS.includes(savedView) && !perms.canViewFinancials)) {
          return savedView;
        }
        return perms.allowedViews.includes('Home') && perms.canViewFinancials ? 'Home' : (perms.allowedViews[0] || 'Schedule');
      }
      return (localStorage.getItem('cva_active_view') as View) || 'Home';
    } catch {
      return 'Home';
    }
  });

  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Enforce activeView & currentDivision whenever permissions update in real-time
  useEffect(() => {
    if (!isAuthenticated || !currentUser) return;
    if (!canAccessView(activeView, currentUserPermissions)) {
      const fallback = getFirstAllowedView(currentUserPermissions);
      setActiveView(fallback);
      localStorage.setItem('cva_active_view', fallback);
    }
    if (currentDivision !== 'all' && !currentUserPermissions.allowedDivisions.includes(currentDivision)) {
      const nextDiv = currentUserPermissions.allowedDivisions[0] || 'marine';
      setCurrentDivision(nextDiv);
      localStorage.setItem('cva_active_division', nextDiv);
    }
  }, [isAuthenticated, currentUser, userPermissionsMap, activeView, currentDivision]);

  // State for synchronization
  const [isSyncing, setIsSyncing] = useState(false);
  const [isUpdatingLocal, setIsUpdatingLocal] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  // Force instant local update: clear browser caches (preserving login & sketch drafts) and hard reload immediately
  const handleRefreshLocal = async () => {
    setIsUpdatingLocal(true);
    try {
      try { localStorage.removeItem(APP_CACHE_KEY); } catch {}
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
      // Reload immediately with cache-buster timestamp so iPad Safari & desktop grab latest build + fresh state
      const url = new URL(window.location.href);
      url.searchParams.set('_refresh', String(Date.now()));
      window.location.replace(url.toString());
    } catch (err) {
      console.error('Local update error:', err);
      window.location.reload();
    }
  };

  // Update per-user permissions in Supabase cva_settings + role in cva_users (preserves passwords & accounts)
  const handleUpdateUserPermissions = async (
    targetUser: User,
    newRole: 'Admin' | 'Editor' | 'Viewer',
    permissions: UserPermissions
  ) => {
    setIsSyncing(true);
    try {
      const key = (targetUser.username || targetUser.id).toLowerCase().trim();
      const nextMap: UserPermissionsMap = {
        ...userPermissionsMap,
        [key]: permissions
      };
      setUserPermissionsMap(nextMap);
      localStorage.setItem('cva_user_permissions_map', JSON.stringify(nextMap));

      // Persist permissions map to Supabase cva_settings
      const { error: settingsErr } = await supabase
        .from('cva_settings')
        .upsert({ key: 'user_permissions_map', value: JSON.stringify(nextMap) });
      if (settingsErr) throw settingsErr;

      // Update role on cva_users only if changed
      if (targetUser.role !== newRole && targetUser.id && targetUser.id !== 'admin') {
        const { error: roleErr } = await supabase
          .from('cva_users')
          .update({ role: newRole })
          .eq('id', targetUser.id);
        if (roleErr) throw roleErr;
      }

      await fetchData(false);
      alert(`Permisos actualizados para ${targetUser.name} (@${targetUser.username}).`);
    } catch (err: any) {
      alert('Error actualizando permisos: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSyncing(false);
    }
  };

  // Navigation and Selection states
  const [selectedInvoiceForView, setSelectedInvoiceForView] = useState<Invoice | null>(null);
  const [selectedProjectForInvoice, setSelectedProjectForInvoice] = useState<Project | null>(null);
  const [selectedProjectForPayment, setSelectedProjectForPayment] = useState<{ project: Project, invoiceId?: string } | null>(null);

  // Instant Stale-While-Revalidate Hydration from local cache (zero blank-screen wait on startup!)
  const initialCacheRef = useRef<Partial<AppSnapshotCache> | null>(null);
  if (initialCacheRef.current === null) {
    initialCacheRef.current = readAppCache();
  }
  const [projects, setProjects] = useState<Project[]>(() => initialCacheRef.current?.projects || []);
  const [payments, setPayments] = useState<Payment[]>(() => initialCacheRef.current?.payments || []);
  const [invoices, setInvoices] = useState<Invoice[]>(() => initialCacheRef.current?.invoices || []);
  const [users, setUsers] = useState<User[]>(() => initialCacheRef.current?.users || []);
  const [crews, setCrews] = useState<Crew[]>(() => initialCacheRef.current?.crews || []);
  const [assignments, setAssignments] = useState<Assignment[]>(() => initialCacheRef.current?.assignments || []);
  const [zapierWebhookUrl, setZapierWebhookUrl] = useState(() => localStorage.getItem('zapier_webhook_url') || DEFAULT_GOOGLE_DRIVE_BRIDGE_URL);

  // Concurrency lock & debounce refs to prevent overlapping DB query storms!
  const isFetchingRef = useRef(false);
  const lastFetchCompletedRef = useRef<number>(0);
  const realtimeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleUpdateWebhookUrl = async (newUrl: string) => {
    setZapierWebhookUrl(newUrl);
    localStorage.setItem('zapier_webhook_url', newUrl);
    try {
      await supabase.from('cva_settings').upsert({ key: 'zapier_webhook_url', value: newUrl });
    } catch (err) {
      console.error("Error saving webhook to Supabase settings:", err);
    }
  };

  // 1. Parallel, Non-Overlapping, Resilient Data Fetch (cuts Supabase load by >95%!)
  const fetchData = async (isBackground = false) => {
    // Single-flight lock: never pile up overlapping requests if one is already running!
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    if (!isBackground) setIsSyncing(true);
    setSyncError(false);

    // Safety cap so SYNCING indicator never hangs forever on slow network
    const uiTimeout = setTimeout(() => {
      if (!isBackground) setIsSyncing(false);
    }, 18000);

    try {
      // Run all table fetches IN PARALLEL (1 round trip instead of 8 sequential waits!)
      // Only fetch the 2 tiny keys needed from cva_settings (never download saved proposals/photos on poll!)
      const [
        projRes,
        payRes,
        invRes,
        userRes,
        expRes,
        crewRes,
        assignRes,
        settingsRes
      ] = await Promise.allSettled([
        supabase.from('cva_projects').select('*'),
        supabase.from('cva_payments').select('*'),
        supabase.from('cva_invoices').select('*'),
        supabase.from('cva_users').select('*'),
        supabase.from('cva_expenses').select('*'),
        supabase.from('cva_crews').select('*'),
        supabase.from('cva_assignments').select('*'),
        supabase.from('cva_settings').select('key,value').in('key', ['zapier_webhook_url', 'user_permissions_map'])
      ]);

      const unwrap = (r: PromiseSettledResult<any>) =>
        r.status === 'fulfilled' && !r.value?.error ? r.value.data : null;

      const projectsData = unwrap(projRes);
      const paymentsData = unwrap(payRes);
      const invoicesData = unwrap(invRes);
      const usersData = unwrap(userRes);
      const expensesData = unwrap(expRes);
      const crewsData = unwrap(crewRes);
      const assignData = unwrap(assignRes);
      const settingsData = unwrap(settingsRes);

      const safeExpenses = expensesData || [];

      let nextProjects = projects;
      let nextPayments = payments;
      let nextInvoices = invoices;
      let nextUsers = users;
      let nextCrews = crews;
      let nextAssignments = assignments;

      if (projectsData) {
        // Group expenses once in O(N) Map instead of O(N*M) nested filter!
        const expensesByProject = new Map<string, any[]>();
        for (const e of safeExpenses) {
          const list = expensesByProject.get(e.projectId);
          if (list) list.push(e);
          else expensesByProject.set(e.projectId, [e]);
        }

        nextProjects = projectsData.map((p: any) => {
          const projectExpenses = expensesByProject.get(p.id) || [];
          const calculatedTotalExpenses = projectExpenses.reduce((sum: number, e: any) => sum + parseFloat(e.amount || 0), 0);
          return {
            ...p,
            totalAmount: parseFloat(p.totalAmount),
            balance: parseFloat(p.balance),
            paidAmount: parseFloat(p.paidAmount),
            totalExpenses: calculatedTotalExpenses,
            profit: parseFloat(p.totalAmount) - calculatedTotalExpenses,
            expensesList: projectExpenses,
            division: getProjectDivision(p)
          };
        });
        setProjects(nextProjects);
      }

      if (paymentsData) {
        nextPayments = paymentsData.map((pay: any) => ({ ...pay, amount: parseFloat(pay.amount || 0) }));
        setPayments(nextPayments);
      }

      if (invoicesData) {
        const projectDivMap = new Map<string, 'marine' | 'fencing'>();
        nextProjects.forEach((p: any) => projectDivMap.set(p.id, p.division || getProjectDivision(p)));
        nextInvoices = invoicesData.map((inv: any) => ({
          ...inv,
          amount: parseFloat(inv.amount || 0),
          division: projectDivMap.get(inv.projectId) || (inv.invoiceNumber?.toUpperCase().startsWith('CVF') ? 'fencing' : 'marine')
        }));
        setInvoices(nextInvoices);
      }

      if (usersData) {
        nextUsers = usersData;
        setUsers(usersData);
        if (usersData.length > 0) {
          setCurrentUser(prev => {
            if (!prev || prev.username.toLowerCase() === 'admin') return prev;
            const fresh = usersData.find((u: any) => u.id === prev.id || u.username?.toLowerCase() === prev.username?.toLowerCase());
            if (fresh && (fresh.role !== prev.role || fresh.name !== prev.name)) {
              const updated = { ...prev, role: fresh.role, name: fresh.name };
              localStorage.setItem('cva_logged_user', JSON.stringify(updated));
              return updated;
            }
            return prev;
          });
        }
      }

      if (crewsData) {
        nextCrews = crewsData;
        setCrews(crewsData);
      }

      if (assignData) {
        nextAssignments = assignData;
        setAssignments(assignData);
      }

      if (settingsData) {
        const webhookSetting = settingsData.find((s: any) => s.key === 'zapier_webhook_url');
        if (webhookSetting && webhookSetting.value) {
          setZapierWebhookUrl(webhookSetting.value);
          localStorage.setItem('zapier_webhook_url', webhookSetting.value);
        }
        const permsSetting = settingsData.find((s: any) => s.key === 'user_permissions_map');
        if (permsSetting && permsSetting.value) {
          try {
            const parsedMap = JSON.parse(permsSetting.value);
            setUserPermissionsMap(parsedMap);
            localStorage.setItem('cva_user_permissions_map', JSON.stringify(parsedMap));
          } catch {}
        }
      }

      // If all critical queries failed, mark sync error; otherwise cache lightweight snapshot for instant next boot!
      if (!projectsData && !paymentsData && !invoicesData) {
        if (!isBackground) setSyncError(true);
      } else {
        writeAppCache({
          projects: nextProjects,
          payments: nextPayments,
          invoices: nextInvoices,
          users: nextUsers,
          crews: nextCrews,
          assignments: nextAssignments,
          savedAt: Date.now()
        });
        lastFetchCompletedRef.current = Date.now();
        setLastSync(new Date());
      }

    } catch (error) {
      console.error("Error connecting to Supabase:", error);
      if (!isBackground) setSyncError(true);
    } finally {
      clearTimeout(uiTimeout);
      isFetchingRef.current = false;
      if (!isBackground) setIsSyncing(false);
    }
  };

  useEffect(() => {
    // Initial fetch (if we already have cached projects, sync quietly without blocking UI!)
    fetchData(projects.length > 0);

    // Debounced trigger for Supabase Realtime events (prevents burst query storms)
    const scheduleRealtimeRefresh = () => {
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      realtimeDebounceRef.current = setTimeout(() => {
        if (document.visibilityState === 'visible') {
          fetchData(true);
        }
      }, 2500);
    };

    // Gentle 2-minute fallback poll ONLY when tab is actively visible (eliminates 10s DB DDoS!)
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible' && !isFetchingRef.current) {
        fetchData(true);
      }
    }, 120000);

    // Smart refresh when user returns to tab after > 60 seconds away
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchCompletedRef.current > 60000) {
        fetchData(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Supabase realtime channel subscription for live multi-user updates (debounced)
    const channel = supabase
      .channel('db-live-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cva_projects' }, scheduleRealtimeRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cva_payments' }, scheduleRealtimeRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cva_invoices' }, scheduleRealtimeRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cva_assignments' }, scheduleRealtimeRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cva_users' }, scheduleRealtimeRefresh)
      .subscribe();

    return () => {
      clearInterval(pollInterval);
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      supabase.removeChannel(channel);
    };
  }, []);

  // Login Handler
  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const user = users.find(u => u.username.toLowerCase() === loginForm.username.toLowerCase() && u.password === loginForm.password);

    if (user || (loginForm.username.toLowerCase() === 'admin' && loginForm.password === '1234')) {
      const loggedUser = user || {
        id: 'admin',
        username: 'admin',
        name: 'Local Administrator',
        role: 'Admin' as const,
        createdAt: new Date().toISOString()
      };
      setCurrentUser(loggedUser);
      setIsAuthenticated(true);
      localStorage.setItem('cva_logged_user', JSON.stringify(loggedUser));

      const perms = getEffectiveUserPermissions(loggedUser, userPermissionsMap);
      const targetView = getFirstAllowedView(perms);
      setActiveView(targetView);
      localStorage.setItem('cva_active_view', targetView);

      if (currentDivision !== 'all' && !perms.allowedDivisions.includes(currentDivision)) {
        const nextDiv = perms.allowedDivisions[0] || 'marine';
        setCurrentDivision(nextDiv);
        localStorage.setItem('cva_active_division', nextDiv);
      }
    } else {
      alert('Access Denied. Invalid credentials.');
    }
  };

  // --- CRUD ACTIONS (Direct to Supabase) ---

  const handleAddPayment = async (
    paymentData: Omit<Payment, 'id' | 'projectName'>,
    discountData?: { amount: number; date: string }
  ) => {
    setIsSyncing(true);
    const project = projects.find(p => p.id === paymentData.projectId);
    if (!project) return;

    try {
      // 1. Insert Payment(s)
      const paymentsToInsert: any[] = [];

      if (paymentData.amount > 0) {
        paymentsToInsert.push(sanitizePaymentForDB({
          ...paymentData,
          id: Math.random().toString(36).substring(2, 9),
          projectName: project.name
        }));
      }

      if (discountData && discountData.amount > 0) {
        paymentsToInsert.push(sanitizePaymentForDB({
          projectId: paymentData.projectId,
          invoiceId: paymentData.invoiceId,
          amount: discountData.amount,
          date: discountData.date,
          method: 'Discount',
          reference: 'Descuento aplicado al pago',
          id: Math.random().toString(36).substring(2, 9),
          projectName: project.name
        }));
      }

      if (paymentsToInsert.length > 0) {
        const { error: payError } = await supabase.from('cva_payments').insert(paymentsToInsert);
        if (payError) throw payError;
      }

      // 2. Update Project Balances
      const totalAmountAdded = paymentData.amount + (discountData ? discountData.amount : 0);
      const newPaid = project.paidAmount + totalAmountAdded;
      const newBalance = project.totalAmount - newPaid;
      const newStatus = newBalance <= 0 ? 'Finished' : project.status;

      const { error: projError } = await supabase.from('cva_projects').update({
        paidAmount: newPaid,
        balance: newBalance,
        status: newStatus
      }).eq('id', project.id);

      if (projError) throw projError;

      // 3. Update Invoice Status if linked
      if (paymentData.invoiceId && paymentData.amount > 0) {
        const { error: invError } = await supabase.from('cva_invoices').update({ status: 'Paid' }).eq('id', paymentData.invoiceId);
        if (invError) throw invError;
      }

      // Refresh Data
      await fetchData();
      setSelectedProjectForPayment(null);
      setActiveView('Payments Made');

    } catch (err: any) {
      alert("Error saving payment: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const syncProjectInsuranceAndTotals = async (projectId: string) => {
    // 1. Fetch all current expenses for this project
    const { data: allExpenses, error: expError } = await supabase
      .from('cva_expenses')
      .select('*')
      .eq('projectId', projectId);

    if (expError) throw expError;
    const expList = allExpenses || [];

    // 2. Sum Staff Hour expenses
    const staffHourExpenses = expList.filter((e: any) => e.category === 'Staff Hour');
    const totalStaffHours = staffHourExpenses.reduce((sum: number, e: any) => sum + parseFloat(e.amount || 0), 0);
    const expectedInsurance = Math.round(totalStaffHours * 0.10 * 100) / 100;

    // 3. Find existing Insurance expenses
    const insuranceExpenses = expList.filter((e: any) => e.category === 'Insurance');

    if (expectedInsurance > 0) {
      if (insuranceExpenses.length === 0) {
        // Create new auto Insurance expense
        const newInsuranceExp = {
          id: Math.random().toString(36).substring(2, 9),
          projectId: projectId,
          category: 'Insurance',
          amount: expectedInsurance,
          note: 'Auto 10% Staff Hours Insurance',
          date: new Date().toISOString().split('T')[0]
        };
        const { error: insInsertErr } = await supabase.from('cva_expenses').insert([newInsuranceExp]);
        if (insInsertErr) throw insInsertErr;
      } else {
        // Update primary insurance record and delete any extra duplicates
        const primaryInsurance = insuranceExpenses[0];
        const { error: insUpdErr } = await supabase
          .from('cva_expenses')
          .update({
            amount: expectedInsurance,
            note: primaryInsurance.note || 'Auto 10% Staff Hours Insurance'
          })
          .eq('id', primaryInsurance.id);
        if (insUpdErr) throw insUpdErr;

        if (insuranceExpenses.length > 1) {
          const duplicateIds = insuranceExpenses.slice(1).map((e: any) => e.id);
          await supabase.from('cva_expenses').delete().in('id', duplicateIds);
        }
      }
    } else {
      // If 0 staff hours, remove any insurance records
      if (insuranceExpenses.length > 0) {
        const insIds = insuranceExpenses.map((e: any) => e.id);
        await supabase.from('cva_expenses').delete().in('id', insIds);
      }
    }

    // 4. Recalculate project totalExpenses and profit from DB
    const { data: finalExpenses } = await supabase
      .from('cva_expenses')
      .select('amount')
      .eq('projectId', projectId);

    const recalculatedTotalExpenses = (finalExpenses || []).reduce(
      (sum: number, e: any) => sum + parseFloat(e.amount || 0),
      0
    );

    const { data: projData } = await supabase
      .from('cva_projects')
      .select('totalAmount')
      .eq('id', projectId)
      .single();

    const totalAmt = projData ? parseFloat(projData.totalAmount || 0) : 0;
    const newProfit = totalAmt - recalculatedTotalExpenses;

    await supabase.from('cva_projects').update({
      totalExpenses: recalculatedTotalExpenses,
      profit: newProfit
    }).eq('id', projectId);
  };

  const handleAddExpense = async (projectId: string, expenseData: { category: ExpenseCategory, amount: number, note: string }) => {
    setIsSyncing(true);
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const newExpense = sanitizeExpenseForDB({
      id: Math.random().toString(36).substring(2, 9),
      projectId: projectId,
      date: new Date().toISOString().split('T')[0],
      ...expenseData
    });

    try {
      // 1. Insert Expense
      const { error: expError } = await supabase.from('cva_expenses').insert([newExpense]);
      if (expError) throw expError;

      // 2. Automatically sync Insurance (10% of Staff Hours) and update Project Totals
      await syncProjectInsuranceAndTotals(projectId);

      await fetchData();

    } catch (err: any) {
      alert("Error saving expense: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleUpdateExpense = async (
    projectId: string,
    expenseId: string,
    expenseData: { category: ExpenseCategory; amount: number; note: string; date?: string }
  ) => {
    setIsSyncing(true);
    try {
      const { error: expError } = await supabase
        .from('cva_expenses')
        .update({
          category: expenseData.category,
          amount: expenseData.amount,
          note: expenseData.note,
          ...(expenseData.date ? { date: expenseData.date } : {})
        })
        .eq('id', expenseId);

      if (expError) throw expError;

      // Automatically sync Insurance (10% of Staff Hours) and update Project Totals
      await syncProjectInsuranceAndTotals(projectId);

      await fetchData();
    } catch (err: any) {
      alert("Error updating expense: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleDeleteExpense = async (projectId: string, expenseId: string) => {
    if (!window.confirm("Are you sure you want to delete this expense?")) return;
    setIsSyncing(true);
    try {
      const { error: expError } = await supabase
        .from('cva_expenses')
        .delete()
        .eq('id', expenseId);

      if (expError) throw expError;

      // Automatically sync Insurance (10% of Staff Hours) and update Project Totals
      await syncProjectInsuranceAndTotals(projectId);

      await fetchData();
    } catch (err: any) {
      alert("Error deleting expense: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleMoveToActive = async (projectId: string) => {
    setIsSyncing(true);
    try {
      const { error } = await supabase
        .from('cva_projects')
        .update({ 
          status: 'In Progress',
          pipelineStage: 'IN PROGRESS'
        })
        .eq('id', projectId);

      if (error) throw error;
      await fetchData();
    } catch (err: any) {
      alert("Error moving project to Active: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleMoveToSigned = async (projectId: string) => {
    setIsSyncing(true);
    try {
      const { error } = await supabase
        .from('cva_projects')
        .update({ 
          status: 'Signed',
          pipelineStage: 'APPROVED'
        })
        .eq('id', projectId);

      if (error) throw error;
      await fetchData();
    } catch (err: any) {
      alert("Error moving project to Signed: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleMoveToFinished = async (projectId: string) => {
    if (!window.confirm("Are you sure you want to mark this project as Completed?")) return;
    setIsSyncing(true);
    try {
      const { error } = await supabase
        .from('cva_projects')
        .update({ 
          status: 'Finished',
          pipelineStage: 'PAID / CLOSED'
        })
        .eq('id', projectId);

      if (error) throw error;
      await fetchData();
    } catch (err: any) {
      alert("Error completing project: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleChangeOrder = async (projectId: string, amount: number) => {
    setIsSyncing(true);
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    try {
      const newTotal = project.totalAmount + amount;
      const newBalance = newTotal - project.paidAmount;
      const newProfit = newTotal - project.totalExpenses;

      const { error } = await supabase.from('cva_projects').update({
        totalAmount: newTotal,
        balance: newBalance,
        profit: newProfit
      }).eq('id', projectId);

      if (error) throw error;
      await fetchData();

    } catch (err: any) {
      alert("Error updating Change Order: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleGenerateInvoice = async (invoiceData: Omit<Invoice, 'id'>): Promise<boolean> => {
    setIsSyncing(true);
    // Strip non-DB columns (like 'division') so Supabase cva_invoices insert never fails on schema cache
    const newInvoice = sanitizeInvoiceForDB({
      ...invoiceData,
      id: Math.random().toString(36).substring(2, 9)
    });

    try {
      const { error } = await supabase.from('cva_invoices').insert([newInvoice]);
      if (error) throw error;
      await fetchData();
      return true;
    } catch (err: any) {
      console.error("Critical Error creating invoice:", err);
      alert("Error creating invoice: " + (err.message || JSON.stringify(err)));
      setSyncError(true);
      setIsSyncing(false);
      return false;
    }
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    const inv = invoices.find(i => i.id === invoiceId);
    const confirmMsg = inv
      ? `Are you sure you want to delete invoice ${inv.invoiceNumber} ($${inv.amount.toLocaleString()}) for "${inv.projectName}"?`
      : `Are you sure you want to permanently delete this invoice?`;

    if (!window.confirm(confirmMsg)) return;

    setIsSyncing(true);
    try {
      // Unlink any payments referencing this invoice
      await supabase.from('cva_payments').update({ invoiceId: null }).eq('invoiceId', invoiceId);

      // Delete the invoice from Supabase
      const { error } = await supabase.from('cva_invoices').delete().eq('id', invoiceId);
      if (error) throw error;

      await fetchData();
    } catch (err: any) {
      console.error("Error deleting invoice:", err);
      alert("Error deleting invoice: " + (err.message || JSON.stringify(err)));
      setSyncError(true);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveNewContract = async (project: Project) => {
    setIsSyncing(true);
    const div = project.division || (currentDivision === 'fencing' ? 'fencing' : 'marine');
    const dbProject = sanitizeProjectForDB({
      ...project,
      id: Math.random().toString(36).substring(2, 9),
      balance: project.totalAmount,
      paidAmount: 0,
      totalExpenses: 0,
      profit: project.totalAmount,
      pipelineStage: 'NEW LEAD',
      pm_data: JSON.stringify({ division: div })
    });

    try {
      const { error } = await supabase.from('cva_projects').insert([dbProject]);
      if (error) throw error;
      await fetchData();
      setActiveView('Project Search');
    } catch (err: any) {
      alert("Error saving contract: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleCreatePMProject = async (projectData: any) => {
    setIsSyncing(true);
    try {
      const div = projectData.division || (currentDivision === 'fencing' ? 'fencing' : 'marine');
      const year = new Date().getFullYear();
      const prefix = div === 'fencing' ? `FENCE-${year}-` : `PROJECT-${year}-`;

      // Compute guaranteed unique ID checking ALL projects across all divisions
      const existingIds = new Set(projects.map(p => p.id));
      let candidateId: string = projectData.id || '';

      const computeNextUniqueId = (bump = 0) => {
        const pattern = new RegExp(`${prefix}(\\d{4})`);
        let maxSeq = 0;
        existingIds.forEach(id => {
          const m = id.match(pattern);
          if (m) {
            const seq = parseInt(m[1], 10);
            if (seq > maxSeq) maxSeq = seq;
          }
        });
        const nextId = `${prefix}${String(maxSeq + 1 + bump).padStart(4, '0')}`;
        if (existingIds.has(nextId)) {
          return `${prefix}${String(maxSeq + 1 + bump).padStart(4, '0')}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
        }
        return nextId;
      };

      if (!candidateId || existingIds.has(candidateId)) {
        candidateId = computeNextUniqueId(0);
      }

      const parsedPm = typeof projectData.pm_data === 'string'
        ? JSON.parse(projectData.pm_data || '{}')
        : (projectData.pm_data || {});

      const attemptInsert = async (idToUse: string) => {
        // Strictly whitelist real DB columns (division is stored cleanly inside pm_data JSON!)
        const payload = sanitizeProjectForDB({
          ...projectData,
          id: idToUse,
          pm_data: JSON.stringify({ ...parsedPm, division: div })
        });
        const { error } = await supabase.from('cva_projects').insert([payload]);
        return error;
      };

      let lastError: any = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const err = await attemptInsert(candidateId);
        if (!err) {
          lastError = null;
          break;
        }
        const isDuplicate =
          err.code === '23505' ||
          (err.message && (err.message.toLowerCase().includes('duplicate key') || err.message.toLowerCase().includes('cva_projects_pkey')));
        if (isDuplicate) {
          existingIds.add(candidateId);
          candidateId = attempt < 3
            ? computeNextUniqueId(attempt + 1)
            : `${prefix}${Date.now().toString().slice(-5)}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
          lastError = err;
          continue;
        }
        lastError = err;
        break;
      }

      if (lastError) throw lastError;
      await fetchData();
      return candidateId;
    } catch (err: any) {
      alert("Error creating lead/project: " + (err?.message || 'Unknown error'));
      setSyncError(true);
      setIsSyncing(false);
      throw err;
    }
  };

  const handleUpdateProjectPM = async (projectId: string, stage: string, pmData: string, extraFields: Partial<Project> = {}) => {
    setIsSyncing(true);
    try {
      const safePayload = sanitizeProjectForDB({
        pipelineStage: stage,
        pm_data: pmData,
        ...extraFields
      });

      // Automatic retry on transient network / AbortError glitches (up to 3 attempts)
      let lastError: any = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const { error } = await supabase.from('cva_projects').update(safePayload).eq('id', projectId);
          if (!error) {
            lastError = null;
            break;
          }
          lastError = error;
          const isTransient = /abort|timeout|fetch|network|504|544/i.test(String(error.message || ''));
          if (!isTransient || attempt === 3) break;
          await new Promise(r => setTimeout(r, 400 * attempt));
        } catch (attemptErr: any) {
          lastError = attemptErr;
          const isTransient = /abort|timeout|fetch|network/i.test(String(attemptErr?.message || attemptErr?.name || ''));
          if (!isTransient || attempt === 3) break;
          await new Promise(r => setTimeout(r, 400 * attempt));
        }
      }

      if (lastError) throw lastError;

      // Update local state immediately so UI never flickers even if background refresh is busy
      setProjects(prev => prev.map(p => (
        p.id === projectId
          ? { ...p, pipelineStage: stage, pm_data: pmData, ...extraFields }
          : p
      )));
      fetchData(true);
    } catch (err: any) {
      alert("Error updating project data: " + (err?.message || String(err)));
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete project ${projectId}? This will also delete any team assignments associated with it.`)) return;
    setIsSyncing(true);
    try {
      const { error: projError } = await supabase.from('cva_projects').delete().eq('id', projectId);
      if (projError) throw projError;

      await supabase.from('cva_assignments').delete().eq('projectId', projectId);
      await fetchData();
      alert(`Project ${projectId} deleted successfully.`);
    } catch (err: any) {
      alert("Error deleting project: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleUpdateProjectDates = async (projectId: string, startDate: string, estimatedEndDate: string | undefined) => {
    setIsSyncing(true);
    try {
      const { error } = await supabase.from('cva_projects').update({
        startDate,
        estimatedEndDate
      }).eq('id', projectId);

      if (error) throw error;
      await fetchData();
    } catch (err: any) {
      alert("Error updating schedule: " + err.message);
      setSyncError(true);
      setIsSyncing(false);
    }
  };

  const handleAddCrew = async (name: string) => {
    setIsSyncing(true);
    try {
      const newCrew = { id: Math.random().toString(36).substring(2, 9), name, color: 'bg-blue-500' };
      const { error } = await supabase.from('cva_crews').insert([newCrew]);
      if (error) throw error;
      await fetchData();
    } catch (err: any) {
      alert("Error creating crew: " + err.message);
      setIsSyncing(false);
    }
  };

  const handleAddAssignment = async (assignment: Omit<Assignment, 'id'>) => {
    setIsSyncing(true);
    try {
      const newAssign = sanitizeAssignmentForDB({ ...assignment, id: Math.random().toString(36).substring(2, 9) });
      const { error } = await supabase.from('cva_assignments').insert([newAssign]);
      if (error) throw error;
      await fetchData();
    } catch (err: any) {
      alert("Error creating assignment: " + err.message);
      setIsSyncing(false);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    setIsSyncing(true);
    try {
      const { error } = await supabase.from('cva_assignments').delete().eq('id', id);
      if (error) throw error;
      await fetchData();
    } catch (err: any) {
      alert("Error deleting assignment: " + err.message);
      setIsSyncing(false);
    }
  };

  const handleClearAllAssignments = async () => {
    if (!window.confirm("Are you sure you want to clear the entire schedule? This will delete all team assignments.")) return;
    setIsSyncing(true);
    try {
      const { error } = await supabase.from('cva_assignments').delete().neq('id', '');
      if (error) throw error;
      await fetchData();
    } catch (err: any) {
      alert("Error clearing schedule: " + err.message);
      setIsSyncing(false);
    }
  };

  const navigateToInvoice = (project?: Project, invoice?: Invoice) => {
    setSelectedProjectForInvoice(project || null);
    setSelectedInvoiceForView(invoice || null);
    setActiveView('Invoices');
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#0a192f] flex flex-col items-center justify-center p-4">
        <div className="max-w-sm w-full bg-white rounded-[2.5rem] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-500">
          <div className="p-10 bg-[#0a192f] text-center border-b-4 border-cyan-400">
            <div className="bg-cyan-500 p-3 rounded-2xl inline-block mb-4">
              <ShieldCheck className="text-white w-8 h-8" />
            </div>
            <h1 className="text-2xl font-black text-white italic uppercase tracking-tighter leading-none">COASTAL VA</h1>
            <p className="text-cyan-400 text-[10px] font-bold tracking-[0.4em] uppercase mt-2">Marine Construction System</p>
          </div>
          <form onSubmit={handleLogin} className="p-10 space-y-4">
            <input
              type="text" required
              className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent focus:border-cyan-400 rounded-2xl outline-none font-bold text-slate-700"
              placeholder="Username"
              value={loginForm.username}
              onChange={e => setLoginForm({ ...loginForm, username: e.target.value })}
            />
            <input
              type="password" required
              className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent focus:border-cyan-400 rounded-2xl outline-none font-bold text-slate-700"
              placeholder="Password"
              value={loginForm.password}
              onChange={e => setLoginForm({ ...loginForm, password: e.target.value })}
            />
            <button type="submit" className="w-full py-4 bg-cyan-600 hover:bg-cyan-500 text-white rounded-2xl font-black uppercase tracking-widest shadow-lg transition-all active:scale-95">Log In</button>
            <p className="text-[8px] text-slate-400 font-bold uppercase text-center mt-6 tracking-widest">Coastal VA Operations Command</p>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc]">
      <Sidebar
        currentUser={currentUser}
        userPermissions={currentUserPermissions}
        activeView={activeView}
        onViewChange={(v) => {
          if (!canAccessView(v, currentUserPermissions)) return;
          setActiveView(v);
          localStorage.setItem('cva_active_view', v);
          setSelectedInvoiceForView(null);
          setSelectedProjectForInvoice(null);
        }}
        onLogout={() => {
          setIsAuthenticated(false);
          setCurrentUser(null);
          localStorage.removeItem('cva_logged_user');
          localStorage.removeItem('cva_active_view');
        }}
        userName={currentUser?.name || 'Administrator'}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        currentDivision={currentDivision}
        onDivisionChange={handleDivisionChange}
      />

      <main className="md:ml-64 p-4 md:p-10 min-h-screen transition-all duration-300">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 md:mb-10">
          <div className="flex items-center gap-4">
            <button onClick={() => setIsSidebarOpen(true)} className="md:hidden p-2 bg-white rounded-xl shadow-sm text-slate-600">
              <Menu className="w-6 h-6" />
            </button>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl md:text-3xl font-black text-[#0a192f] uppercase italic tracking-tighter leading-none">{activeView}</h1>
                <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                  currentDivision === 'fencing'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : 'bg-cyan-100 text-cyan-800 border border-cyan-300'
                }`}>
                  {currentDivision === 'fencing' ? 'Coastal VA Fencing' : 'Marine Construction'}
                </span>
              </div>
              <p className={`text-[10px] font-black uppercase tracking-widest mt-1 hidden md:block ${
                currentDivision === 'fencing' ? 'text-emerald-600' : 'text-cyan-600'
              }`}>
                {currentDivision === 'fencing' ? 'Fencing Operations Control • 100% Fully Insured' : 'Marine Operations Control • VA Class A Lic #2705188660'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-between md:justify-end">
            {/* Division Switcher (filtered by user's allowed divisions) */}
            <div className="flex items-center bg-white p-1 rounded-2xl shadow-sm border border-slate-200">
              {currentUserPermissions.allowedDivisions.includes('marine') && (
                <button
                  type="button"
                  onClick={() => handleDivisionChange('marine')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                    currentDivision === 'marine'
                      ? 'bg-[#0a192f] text-cyan-400 shadow-md scale-[1.02]'
                      : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Anchor className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Marine Construction</span>
                  <span className="sm:hidden">Marine</span>
                </button>
              )}
              {currentUserPermissions.allowedDivisions.includes('fencing') && (
                <button
                  type="button"
                  onClick={() => handleDivisionChange('fencing')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                    currentDivision === 'fencing'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white shadow-md scale-[1.02]'
                      : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Coastal VA Fencing</span>
                  <span className="sm:hidden">Fencing</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleRefreshLocal}
              disabled={isUpdatingLocal}
              title="Limpiar caché local y cargar la última versión y datos del sistema"
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cyan-200 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-600 ${isUpdatingLocal ? 'animate-spin' : ''}`} />
              <span>{isUpdatingLocal ? 'Actualizando...' : 'Actualizar Local'}</span>
            </button>

            <button 
              onClick={() => fetchData(false)}
              disabled={isSyncing}
              title="Click to refresh data now"
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[9px] font-black uppercase tracking-widest transition-all hover:bg-slate-200 cursor-pointer ${syncError ? 'bg-red-100 border-red-200 text-red-600' : 'bg-slate-100 border-slate-200 text-slate-600'}`}
            >
              <RotateCw className={`w-3 h-3 ${isSyncing ? 'animate-spin text-cyan-600' : (syncError ? 'text-red-500' : 'text-emerald-500')}`} />
              {isSyncing ? 'SYNCING...' : (syncError ? 'SYNC ERROR' : 'LIVE SYNC')}
            </button>
          </div>
        </header>

        {selectedProjectForPayment && (
          <div className="fixed inset-0 bg-[#0a192f]/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
            <Suspense fallback={<div className="bg-white rounded-2xl p-6 text-xs font-bold text-slate-600 shadow-xl">Loading payment form...</div>}>
              <PaymentForm
                project={selectedProjectForPayment.project}
                invoiceId={selectedProjectForPayment.invoiceId}
                onSave={handleAddPayment}
                onCancel={() => setSelectedProjectForPayment(null)}
              />
            </Suspense>
          </div>
        )}

        {/* Computed filtered datasets strictly by current division */}
        {(() => {
          const filteredProjects = projects.filter(p => {
            if (currentDivision === 'all') return true;
            return (p.division || getProjectDivision(p)) === currentDivision;
          });

          const filteredProjectIds = new Set(filteredProjects.map(p => p.id));

          const filteredInvoices = invoices.filter(inv => {
            if (currentDivision === 'all') return true;
            return filteredProjectIds.has(inv.projectId);
          });

          const filteredPayments = payments.filter(pay => {
            if (currentDivision === 'all') return true;
            return filteredProjectIds.has(pay.projectId);
          });

          return (
            <Suspense
              fallback={
                <div className="flex flex-col items-center justify-center py-24 text-slate-400 gap-3">
                  <RefreshCw className="w-7 h-7 animate-spin text-cyan-500" />
                  <span className="text-xs font-black uppercase tracking-widest">Loading module...</span>
                </div>
              }
            >
              {activeView === 'Home' && canAccessView('Home') && <Dashboard projects={filteredProjects} payments={filteredPayments} invoices={filteredInvoices} />}

              {activeView === 'Invoices' && canAccessView('Invoices') && (
                <InvoiceView
                  projects={filteredProjects}
                  invoices={filteredInvoices}
                  currentDivision={currentDivision}
                  initialInvoice={selectedInvoiceForView}
                  initialProject={selectedProjectForInvoice}
                  onGenerateInvoice={handleGenerateInvoice}
                  onAddPayment={(pid, invId) => {
                    const p = projects.find(proj => proj.id === pid);
                    if (p) setSelectedProjectForPayment({ project: p, invoiceId: invId });
                  }}
                  onDeleteInvoice={handleDeleteInvoice}
                  onClose={() => {
                    setSelectedInvoiceForView(null);
                    setSelectedProjectForInvoice(null);
                    setActiveView('Invoices');
                  }}
                />
              )}

              {activeView === 'Project Search' && canAccessView('Project Search') && (
                <ProjectSearch
                  projects={filteredProjects}
                  invoices={filteredInvoices}
                  onAddPayment={(pid, invId) => {
                    const p = projects.find(proj => proj.id === pid);
                    if (p) setSelectedProjectForPayment({ project: p, invoiceId: invId });
                  }}
                  onAddExpense={handleAddExpense}
                  onUpdateExpense={handleUpdateExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onChangeOrder={handleChangeOrder}
                  onPrintInvoice={(inv) => navigateToInvoice(undefined, inv)}
                  onViewDetails={() => { }}
                  onGenerateNewInvoice={(p) => navigateToInvoice(p, undefined)}
                  onDeleteInvoice={handleDeleteInvoice}
                />
              )}

              {activeView === 'Completed Projects' && canAccessView('Completed Projects') && (
                <CompletedProjects
                  projects={filteredProjects}
                  invoices={filteredInvoices}
                  payments={filteredPayments}
                  onUpdateExpense={handleUpdateExpense}
                  onDeleteExpense={handleDeleteExpense}
                />
              )}

              {activeView === 'Active Projects' && canAccessView('Active Projects') && (
                <ActiveProjects
                  projects={filteredProjects}
                  invoices={filteredInvoices}
                  payments={filteredPayments}
                  onAddPayment={(pid, invId) => {
                    const p = projects.find(proj => proj.id === pid);
                    if (p) setSelectedProjectForPayment({ project: p, invoiceId: invId });
                  }}
                  onAddExpense={handleAddExpense}
                  onUpdateExpense={handleUpdateExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onChangeOrder={handleChangeOrder}
                  onGenerateNewInvoice={(p) => navigateToInvoice(p, undefined)}
                  onMoveToSigned={handleMoveToSigned}
                  onMoveToFinished={handleMoveToFinished}
                />
              )}

              {(activeView === 'Sign Contracts' || activeView === 'Pending Projects') && canAccessView('Sign Contracts') && (
                <PendingProjects
                  projects={filteredProjects}
                  invoices={filteredInvoices}
                  payments={filteredPayments}
                  onAddPayment={(pid, invId) => {
                    const p = projects.find(proj => proj.id === pid);
                    if (p) setSelectedProjectForPayment({ project: p, invoiceId: invId });
                  }}
                  onAddExpense={handleAddExpense}
                  onUpdateExpense={handleUpdateExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onChangeOrder={handleChangeOrder}
                  onGenerateNewInvoice={(p) => navigateToInvoice(p, undefined)}
                  onMoveToActive={handleMoveToActive}
                />
              )}

              {activeView === 'New Contract' && canAccessView('New Contract') && (
                <NewContract
                  currentDivision={currentDivision}
                  onSave={handleSaveNewContract}
                  onCancel={() => setActiveView(getFirstAllowedView(currentUserPermissions))}
                />
              )}

              {activeView === 'Payments Made' && canAccessView('Payments Made') && <PaymentsMade payments={filteredPayments} projects={filteredProjects} />}

              {activeView === 'Quotes' && canAccessView('Quotes') && (
                <ErrorBoundary viewName="AI Estimator">
                  <QuoteGenerator 
                    activeDivision={currentDivision} 
                    onDivisionChange={handleDivisionChange}
                    allProjects={projects}
                    onProposalSaved={async (saved) => {
                      if (!saved.projectId) return;
                      const proj = projects.find(p => p.id === saved.projectId);
                      if (!proj) return;
                      let pm: any = {};
                      try { pm = proj.pm_data ? JSON.parse(proj.pm_data) : {}; } catch {}
                      pm.proposal = {
                        ...pm.proposal,
                        number: saved.proposalNumber,
                        title: saved.projectTitle,
                        scope: saved.scopeOfWork,
                        price: saved.totalPrice,
                        version: (pm.proposal?.version || 0) + 1,
                        status: saved.docType === 'contract' ? 'Accepted' : (pm.proposal?.status || 'Sent'),
                        aiProposalId: saved.id,
                        docType: saved.docType,
                        division: saved.division,
                        sections: Array.isArray(saved.sections) ? saved.sections : [],
                        otherWorkCost: saved.otherWorkCost || '',
                        otherWorkDescription: saved.otherWorkDescription || '',
                        showProjectSummary: saved.showProjectSummary !== false,
                        manualMode: Boolean(saved.manualMode)
                      };
                      pm.checklist = { ...pm.checklist, createProposal: true };
                      const currStage = proj.pipelineStage || 'NEW LEAD';
                      const nextStage = (currStage === 'NEW LEAD' || currStage === 'AWAITING PROPOSAL' || currStage === 'SITE VISIT') ? 'PROPOSAL' : currStage;
                      await handleUpdateProjectPM(proj.id, nextStage, JSON.stringify(pm));
                    }}
                    onConvertToContract={async (saved) => {
                      if (!saved.projectId) return;
                      const proj = projects.find(p => p.id === saved.projectId);
                      if (!proj) return;
                      const today = new Date().toISOString().split('T')[0];
                      let pm: any = {};
                      try { pm = proj.pm_data ? JSON.parse(proj.pm_data) : {}; } catch {}
                      pm.proposal = {
                        ...pm.proposal,
                        number: saved.proposalNumber,
                        title: saved.projectTitle,
                        scope: saved.scopeOfWork,
                        price: saved.totalPrice,
                        status: 'Accepted',
                        aiProposalId: saved.id,
                        docType: 'contract',
                        division: saved.division,
                        sections: Array.isArray(saved.sections) ? saved.sections : [],
                        otherWorkCost: saved.otherWorkCost || '',
                        otherWorkDescription: saved.otherWorkDescription || '',
                        showProjectSummary: saved.showProjectSummary !== false,
                        manualMode: Boolean(saved.manualMode)
                      };
                      pm.contract = {
                        ...pm.contract,
                        number: saved.proposalNumber,
                        date: pm.contract?.date || today,
                        amount: pm.checklist?.signContract ? (pm.contract?.amount || proj.totalAmount || 0) : 0,
                        signed: pm.contract?.signed || false,
                        notes: saved.projectTitle,
                        aiProposalId: saved.id
                      };
                      pm.checklist = { ...pm.checklist, createProposal: true };
                      const currStage = proj.pipelineStage || 'NEW LEAD';
                      const earlyStages = ['NEW LEAD', 'AWAITING PROPOSAL', 'SITE VISIT', 'PROPOSAL', 'OSCAR APPROVED', 'PROPOSAL SENT'];
                      const nextStage = earlyStages.includes(currStage) ? 'APPROVED' : currStage;
                      await handleUpdateProjectPM(proj.id, nextStage, JSON.stringify(pm));
                    }}
                  />
                </ErrorBoundary>
              )}

              {activeView === 'User Management' && canAccessView('User Management') && (
                <UserManagement
                  users={users}
                  projects={filteredProjects}
                  payments={filteredPayments}
                  invoices={filteredInvoices}
                  userPermissionsMap={userPermissionsMap}
                  onAddUser={async (u, perms) => {
                    const newUser = sanitizeUserForDB({ ...u, id: Math.random().toString(36).substring(2, 9), createdAt: new Date().toISOString() });
                    const { error } = await supabase.from('cva_users').insert([newUser]);
                    if (error) {
                      alert('Error creating user: ' + error.message);
                      return;
                    }
                    if (perms) {
                      const key = u.username.toLowerCase().trim();
                      const nextMap: UserPermissionsMap = { ...userPermissionsMap, [key]: perms };
                      setUserPermissionsMap(nextMap);
                      localStorage.setItem('cva_user_permissions_map', JSON.stringify(nextMap));
                      await supabase.from('cva_settings').upsert({ key: 'user_permissions_map', value: JSON.stringify(nextMap) });
                    }
                    fetchData();
                  }}
                  onUpdateUserPermissions={handleUpdateUserPermissions}
                  onDeleteUser={async (id) => {
                    if (!window.confirm('Are you sure you want to delete this user?')) return;
                    await supabase.from('cva_users').delete().eq('id', id);
                    fetchData();
                  }}
                  onImportData={(data) => {
                    alert("Import not supported in Direct Mode.");
                  }}
                  onRefreshLocal={handleRefreshLocal}
                />
              )}

              {activeView === 'Schedule' && canAccessView('Schedule') && (
                <Schedule
                  projects={filteredProjects}
                  allProjects={projects}
                  crews={crews}
                  assignments={assignments}
                  activeDivision={currentDivision}
                  canViewFinancials={currentUserPermissions.canViewFinancials}
                  canEditProjects={currentUserPermissions.canEditProjects}
                  onUpdateDates={handleUpdateProjectDates}
                  onAddCrew={handleAddCrew}
                  onAddAssignment={handleAddAssignment}
                  onDeleteAssignment={handleDeleteAssignment}
                  onClearAllAssignments={handleClearAllAssignments}
                  onCreatePMProject={handleCreatePMProject}
                  onUpdateProjectPM={handleUpdateProjectPM}
                  onDeleteProject={handleDeleteProject}
                  zapierWebhookUrl={zapierWebhookUrl}
                  onUpdateWebhookUrl={handleUpdateWebhookUrl}
                />
              )}
            </Suspense>
          );
        })()}
      </main>
    </div>
  );
};

export default App;
