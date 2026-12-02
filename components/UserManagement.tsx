import React, { useState, useRef } from 'react';
import {
  Users, UserPlus, Shield, Mail, Trash2, X, Save, Key, Lock, Database,
  Download, Upload, Sliders, Check, Eye, EyeOff, Calculator, Edit3,
  Anchor, ShieldCheck, RefreshCw
} from 'lucide-react';
import {
  User, Project, Payment, Invoice, View, UserPermissions, UserPermissionsMap,
  ALL_VIEWS, FULL_ADMIN_PERMISSIONS, getEffectiveUserPermissions
} from '../types';

interface UserManagementProps {
  users: User[];
  projects: Project[];
  payments: Payment[];
  invoices: Invoice[];
  userPermissionsMap: UserPermissionsMap;
  onAddUser: (user: Omit<User, 'id' | 'createdAt'>, permissions?: UserPermissions) => void;
  onUpdateUserPermissions: (user: User, newRole: 'Admin' | 'Editor' | 'Viewer', permissions: UserPermissions) => Promise<void> | void;
  onDeleteUser: (userId: string) => void;
  onImportData: (data: any) => void;
  onRefreshLocal: () => void;
}

const VIEW_LABELS: { id: View; label: string; isFinancial?: boolean }[] = [
  { id: 'Schedule', label: 'Schedule / Leads' },
  { id: 'Quotes', label: 'AI Estimator (Cotizaciones)' },
  { id: 'Home', label: 'Dashboard (Datos)', isFinancial: true },
  { id: 'Active Projects', label: 'Active Projects', isFinancial: true },
  { id: 'Sign Contracts', label: 'Sign Contracts', isFinancial: true },
  { id: 'Completed Projects', label: 'Completed Projects', isFinancial: true },
  { id: 'Invoices', label: 'Invoices (Facturas)', isFinancial: true },
  { id: 'Payments Made', label: 'Payment History', isFinancial: true },
  { id: 'New Contract', label: 'New Contract', isFinancial: true },
  { id: 'Project Search', label: 'Project Control', isFinancial: true },
  { id: 'User Management', label: 'User Settings' }
];

const FINANCIAL_VIEWS: View[] = [
  'Home', 'Invoices', 'Payments Made', 'Active Projects', 'Sign Contracts',
  'Completed Projects', 'New Contract', 'Project Search'
];

const UserManagement: React.FC<UserManagementProps> = ({
  users,
  projects,
  payments,
  invoices,
  userPermissionsMap,
  onAddUser,
  onUpdateUserPermissions,
  onDeleteUser,
  onImportData,
  onRefreshLocal
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [formData, setFormData] = useState<{
    name: string;
    username: string;
    password: string;
    role: 'Admin' | 'Editor' | 'Viewer';
  }>({
    name: '',
    username: '',
    password: '',
    role: 'Editor'
  });
  const [newUserPerms, setNewUserPerms] = useState<UserPermissions>({
    allowedViews: ['Schedule', 'Quotes'],
    allowedDivisions: ['marine', 'fencing'],
    canViewFinancials: false,
    canCreateQuotes: true,
    canEditProjects: true
  });

  // Edit Permissions Modal State
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editRole, setEditRole] = useState<'Admin' | 'Editor' | 'Viewer'>('Editor');
  const [editPerms, setEditPerms] = useState<UserPermissions>(FULL_ADMIN_PERMISSIONS);
  const [isSavingPerms, setIsSavingPerms] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const openEditPermissions = (user: User) => {
    const currentPerms = getEffectiveUserPermissions(user, userPermissionsMap);
    setEditingUser(user);
    setEditRole(user.role);
    setEditPerms(JSON.parse(JSON.stringify(currentPerms)));
  };

  const applyPreset = (
    preset: 'admin' | 'sales_quoter' | 'field_only' | 'readonly',
    setter: React.Dispatch<React.SetStateAction<UserPermissions>>,
    roleSetter?: React.Dispatch<React.SetStateAction<'Admin' | 'Editor' | 'Viewer'>>
  ) => {
    if (preset === 'admin') {
      setter({ ...FULL_ADMIN_PERMISSIONS, allowedViews: [...ALL_VIEWS], allowedDivisions: ['marine', 'fencing'] });
      roleSetter?.('Admin');
    } else if (preset === 'sales_quoter') {
      setter({
        allowedViews: ['Schedule', 'Quotes'],
        allowedDivisions: ['marine', 'fencing'],
        canViewFinancials: false,
        canCreateQuotes: true,
        canEditProjects: true
      });
      roleSetter?.('Editor');
    } else if (preset === 'field_only') {
      setter({
        allowedViews: ['Schedule'],
        allowedDivisions: ['marine', 'fencing'],
        canViewFinancials: false,
        canCreateQuotes: false,
        canEditProjects: true
      });
      roleSetter?.('Editor');
    } else {
      setter({
        allowedViews: ['Schedule'],
        allowedDivisions: ['marine', 'fencing'],
        canViewFinancials: false,
        canCreateQuotes: false,
        canEditProjects: false
      });
      roleSetter?.('Viewer');
    }
  };

  const toggleViewInPerms = (
    viewId: View,
    setter: React.Dispatch<React.SetStateAction<UserPermissions>>
  ) => {
    setter(prev => {
      const exists = prev.allowedViews.includes(viewId);
      const nextViews = exists
        ? prev.allowedViews.filter(v => v !== viewId)
        : [...prev.allowedViews, viewId];
      const safeViews = nextViews.length > 0 ? nextViews : ['Schedule' as View];
      return {
        ...prev,
        allowedViews: safeViews,
        canCreateQuotes: viewId === 'Quotes' ? !exists : safeViews.includes('Quotes')
      };
    });
  };

  const toggleDivisionInPerms = (
    div: 'marine' | 'fencing',
    setter: React.Dispatch<React.SetStateAction<UserPermissions>>
  ) => {
    setter(prev => {
      const exists = prev.allowedDivisions.includes(div);
      if (exists && prev.allowedDivisions.length === 1) return prev; // Keep at least one division
      return {
        ...prev,
        allowedDivisions: exists
          ? prev.allowedDivisions.filter(d => d !== div)
          : [...prev.allowedDivisions, div]
      };
    });
  };

  const toggleFinancialsInPerms = (
    setter: React.Dispatch<React.SetStateAction<UserPermissions>>
  ) => {
    setter(prev => {
      const nextVal = !prev.canViewFinancials;
      let nextViews = [...prev.allowedViews];
      if (!nextVal) {
        // Turning OFF financials removes financial dashboards/invoices/payments automatically
        nextViews = nextViews.filter(v => !FINANCIAL_VIEWS.includes(v));
        if (nextViews.length === 0) nextViews = ['Schedule'];
      }
      return {
        ...prev,
        canViewFinancials: nextVal,
        allowedViews: nextViews
      };
    });
  };

  const toggleQuotesInPerms = (
    setter: React.Dispatch<React.SetStateAction<UserPermissions>>
  ) => {
    setter(prev => {
      const nextVal = !prev.canCreateQuotes;
      const nextViews: View[] = nextVal
        ? (prev.allowedViews.includes('Quotes') ? prev.allowedViews : [...prev.allowedViews, 'Quotes'])
        : prev.allowedViews.filter(v => v !== 'Quotes');
      return {
        ...prev,
        canCreateQuotes: nextVal,
        allowedViews: nextViews.length > 0 ? nextViews : ['Schedule']
      };
    });
  };

  const handleSaveEditedPermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setIsSavingPerms(true);
    try {
      await onUpdateUserPermissions(editingUser, editRole, editPerms);
      setEditingUser(null);
    } finally {
      setIsSavingPerms(false);
    }
  };

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.username || !formData.password) {
      alert("All fields are required.");
      return;
    }
    if (formData.password.length < 4) {
      alert("Password must be at least 4 characters.");
      return;
    }
    onAddUser(formData, newUserPerms);
    setFormData({ name: '', username: '', password: '', role: 'Editor' });
    applyPreset('sales_quoter', setNewUserPerms);
    setShowAddModal(false);
  };

  const handleExport = () => {
    const database = {
      projects,
      payments,
      invoices,
      users,
      userPermissionsMap,
      exportDate: new Date().toISOString(),
      version: "7.0"
    };

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(database));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `CoastalVA_DB_${new Date().toLocaleDateString().replace(/\//g, '-')}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        onImportData(json);
      } catch (err) {
        alert("Invalid file format. Please upload a valid CoastalVA JSON backup.");
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Reusable Permissions Editor Body
  const renderPermissionsControls = (
    perms: UserPermissions,
    setter: React.Dispatch<React.SetStateAction<UserPermissions>>,
    roleSetter?: React.Dispatch<React.SetStateAction<'Admin' | 'Editor' | 'Viewer'>>
  ) => (
    <div className="space-y-5">
      {/* 1-Click Presets */}
      <div className="space-y-2">
        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
          Perfiles Rápidos (1 Clic)
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => applyPreset('field_only', setter, roleSetter)}
            className="p-2.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-left transition-all"
          >
            <span className="text-[11px] font-black text-slate-800 block">Solo Campo (Schedule)</span>
            <span className="text-[10px] text-slate-500">Sin datos financieros ni cotizar</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('sales_quoter', setter, roleSetter)}
            className="p-2.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-cyan-50 hover:border-cyan-300 text-left transition-all"
          >
            <span className="text-[11px] font-black text-slate-800 block">Cotizador / Ventas</span>
            <span className="text-[10px] text-slate-500">Schedule + AI Estimator (Sin datos)</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('readonly', setter, roleSetter)}
            className="p-2.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-left transition-all"
          >
            <span className="text-[11px] font-black text-slate-800 block">Solo Lectura (Viewer)</span>
            <span className="text-[10px] text-slate-500">Solo ver Schedule, sin editar</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('admin', setter, roleSetter)}
            className="p-2.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-left transition-all"
          >
            <span className="text-[11px] font-black text-slate-800 block">Admin Total</span>
            <span className="text-[10px] text-slate-500">Acceso completo a todo</span>
          </button>
        </div>
      </div>

      {/* Main Restrictions Switches */}
      <div className="space-y-2">
        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
          Restricciones de Datos y Cotización
        </label>
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => toggleFinancialsInPerms(setter)}
            className={`w-full flex items-center justify-between p-3 rounded-2xl border text-left transition-all ${
              perms.canViewFinancials
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-rose-50/70 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-3">
              {perms.canViewFinancials ? <Eye className="w-4 h-4 text-emerald-600" /> : <EyeOff className="w-4 h-4 text-rose-500" />}
              <div>
                <span className="font-black text-xs block">Ver Datos Financieros</span>
                <span className="text-[10px] opacity-80">Precios, balances, ganancias, gastos, Dashboard y Facturas</span>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${perms.canViewFinancials ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>
              {perms.canViewFinancials ? 'Permitido' : 'Restringido'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleQuotesInPerms(setter)}
            className={`w-full flex items-center justify-between p-3 rounded-2xl border text-left transition-all ${
              perms.canCreateQuotes
                ? 'bg-cyan-50 border-cyan-300 text-cyan-950'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-3">
              <Calculator className={`w-4 h-4 ${perms.canCreateQuotes ? 'text-cyan-600' : 'text-slate-400'}`} />
              <div>
                <span className="font-black text-xs block">Realizar Cotizaciones (AI Estimator)</span>
                <span className="text-[10px] opacity-80">Permite crear Proposals y Contracts en el cotizador</span>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${perms.canCreateQuotes ? 'bg-cyan-600 text-white' : 'bg-slate-300 text-slate-700'}`}>
              {perms.canCreateQuotes ? 'Permitido' : 'Bloqueado'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setter(prev => ({ ...prev, canEditProjects: !prev.canEditProjects }))}
            className={`w-full flex items-center justify-between p-3 rounded-2xl border text-left transition-all ${
              perms.canEditProjects
                ? 'bg-blue-50 border-blue-200 text-blue-950'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-3">
              <Edit3 className={`w-4 h-4 ${perms.canEditProjects ? 'text-blue-600' : 'text-amber-600'}`} />
              <div>
                <span className="font-black text-xs block">Crear / Editar Leads y Croquis</span>
                <span className="text-[10px] opacity-80">Si está desactivado, el usuario solo puede consultar</span>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${perms.canEditProjects ? 'bg-blue-600 text-white' : 'bg-amber-500 text-white'}`}>
              {perms.canEditProjects ? 'Permitido' : 'Solo Lectura'}
            </span>
          </button>
        </div>
      </div>

      {/* Allowed Divisions */}
      <div className="space-y-2">
        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
          Divisiones Permitidas
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => toggleDivisionInPerms('marine', setter)}
            className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-2 transition-all ${
              perms.allowedDivisions.includes('marine')
                ? 'bg-[#0a192f] text-cyan-400 border-slate-800 shadow-sm'
                : 'bg-slate-50 text-slate-400 border-slate-200'
            }`}
          >
            <Anchor className="w-4 h-4" /> Marine Construction
          </button>
          <button
            type="button"
            onClick={() => toggleDivisionInPerms('fencing', setter)}
            className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-2 transition-all ${
              perms.allowedDivisions.includes('fencing')
                ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                : 'bg-slate-50 text-slate-400 border-slate-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4" /> Coastal VA Fencing
          </button>
        </div>
      </div>

      {/* Allowed Menu Views */}
      <div className="space-y-2">
        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
          Secciones del Menú Visibles
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {VIEW_LABELS.map(v => {
            const checked = perms.allowedViews.includes(v.id);
            const disabledByFin = v.isFinancial && !perms.canViewFinancials;
            return (
              <button
                key={v.id}
                type="button"
                disabled={disabledByFin}
                onClick={() => toggleViewInPerms(v.id, setter)}
                className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 transition-all ${
                  disabledByFin
                    ? 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                    : checked
                      ? 'bg-cyan-50 text-cyan-900 border-cyan-300'
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">{v.label}</span>
                {checked && !disabledByFin ? (
                  <Check className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                ) : (
                  <Lock className="w-3 h-3 text-slate-300 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* ── EDIT USER PERMISSIONS MODAL ── */}
      {editingUser && (
        <div className="fixed inset-0 bg-[#0a192f]/85 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-[#0a192f] text-white px-7 py-5 flex justify-between items-center border-b border-cyan-500/30">
              <div>
                <div className="flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-lg font-black uppercase italic tracking-tight">
                    Permisos: {editingUser.name}
                  </h3>
                </div>
                <p className="text-cyan-400/80 text-[10px] font-bold uppercase tracking-widest mt-0.5">
                  Usuario: @{editingUser.username} (No modifica contraseña ni cuenta)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-xl transition-all"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedPermissions} className="p-6 overflow-y-auto space-y-5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                  Rol del Usuario
                </label>
                <select
                  value={editRole}
                  onChange={e => setEditRole(e.target.value as 'Admin' | 'Editor' | 'Viewer')}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl focus:border-cyan-400 outline-none font-black text-sm text-slate-700"
                >
                  <option value="Admin">Admin (Administrador)</option>
                  <option value="Editor">Editor (Operaciones / Ventas)</option>
                  <option value="Viewer">Viewer (Solo Lectura)</option>
                </select>
              </div>

              {renderPermissionsControls(editPerms, setEditPerms, setEditRole)}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl font-bold text-xs uppercase"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingPerms}
                  className="px-6 py-3 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg flex items-center gap-2"
                >
                  <Save className="w-4 h-4" /> {isSavingPerms ? 'Guardando...' : 'Actualizar Permisos'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── ADD USER MODAL ── */}
      {showAddModal && (
        <div className="fixed inset-0 bg-[#0a192f]/85 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-[#0a192f] text-white px-7 py-5 flex justify-between items-center border-b border-cyan-500/30">
              <div>
                <h3 className="text-xl font-black uppercase italic">Add Operator</h3>
                <p className="text-cyan-400 font-black text-[10px] uppercase tracking-widest mt-0.5">
                  Security Credentials & Permissions
                </p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-white/10">
                <X className="w-6 h-6" />
              </button>
            </div>
            <form onSubmit={handleSubmitAdd} className="p-6 overflow-y-auto space-y-5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Full Name</label>
                <div className="relative">
                  <Users className="absolute left-4 top-1/2 -translate-y-1/2 text-cyan-600 w-5 h-5" />
                  <input
                    type="text"
                    required
                    className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-cyan-400 outline-none font-bold text-sm text-slate-700"
                    placeholder="e.g. John Doe"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">User ID</label>
                  <input
                    type="text"
                    required
                    className="w-full px-4 py-3.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-cyan-400 outline-none font-bold text-sm text-slate-700"
                    placeholder="jdoe"
                    value={formData.username}
                    onChange={e => setFormData({ ...formData, username: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Password</label>
                  <input
                    type="password"
                    required
                    className="w-full px-4 py-3.5 bg-slate-50 border border-slate-200 rounded-2xl focus:border-cyan-400 outline-none font-bold text-sm text-slate-700"
                    placeholder="••••"
                    value={formData.password}
                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                  />
                </div>
              </div>

              {renderPermissionsControls(newUserPerms, setNewUserPerms, (role) => setFormData(prev => ({ ...prev, role: typeof role === 'function' ? role(prev.role) : role })))}

              <button
                type="submit"
                className="w-full py-4 bg-cyan-600 hover:bg-cyan-500 text-white rounded-2xl font-black uppercase tracking-widest shadow-xl transition-all active:scale-95 flex items-center justify-center gap-2 text-xs"
              >
                <Save className="w-5 h-5" /> CREATE USER WITH PERMISSIONS
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Database & Local Update Section */}
      <div className="bg-[#0a192f] p-6 md:p-10 rounded-[2rem] md:rounded-[3rem] shadow-2xl flex flex-col md:flex-row justify-between items-center gap-6 relative overflow-hidden ring-4 md:ring-8 ring-white">
        <div className="absolute top-0 left-0 p-10 opacity-5 pointer-events-none">
          <Database className="w-40 h-40 text-cyan-400" />
        </div>
        <div className="relative z-10">
          <h2 className="text-2xl md:text-3xl font-black text-white uppercase tracking-tighter italic leading-tight">
            Database & Local Sync
          </h2>
          <p className="text-cyan-400/70 text-[10px] font-bold uppercase tracking-[0.25em] mt-2">
            Export backup or force a full local update & cache refresh
          </p>
        </div>
        <div className="flex flex-wrap gap-3 relative z-10">
          <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".json" className="hidden" />
          <button
            onClick={onRefreshLocal}
            className="flex items-center gap-2.5 px-6 py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black rounded-2xl text-[11px] uppercase tracking-widest transition-all shadow-xl active:scale-95"
          >
            <RefreshCw className="w-4 h-4" /> Actualizar Local
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-2.5 px-6 py-3.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 font-black rounded-2xl text-[10px] uppercase tracking-widest transition-all shadow-xl"
          >
            <Download className="w-4 h-4 text-cyan-400" /> Export Backup
          </button>
          <button
            onClick={handleImportClick}
            className="flex items-center gap-2.5 px-6 py-3.5 bg-cyan-600 hover:bg-cyan-500 text-white font-black rounded-2xl text-[10px] uppercase tracking-widest transition-all shadow-xl"
          >
            <Upload className="w-4 h-4" /> Import Backup
          </button>
        </div>
      </div>

      {/* Administrative Access Header */}
      <div className="bg-white p-5 md:p-8 rounded-[2rem] shadow-sm border border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-5">
          <div className="bg-blue-50 p-4 rounded-2xl text-blue-600"><Users className="w-8 h-8" /></div>
          <div>
            <h2 className="text-2xl font-black text-[#0a192f] uppercase tracking-tighter italic">
              Usuarios y Permisos
            </h2>
            <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mt-1">
              Controla acceso a datos financieros, cotizaciones y divisiones por usuario
            </p>
          </div>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-3 px-7 py-4 bg-[#0a192f] hover:bg-slate-800 text-white font-black rounded-2xl text-xs uppercase shadow-xl active:scale-95 transition-all"
        >
          <UserPlus className="w-5 h-5 text-cyan-400" /> ADD USER
        </button>
      </div>

      {/* User Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-7">
        {users.map(user => {
          const perms = getEffectiveUserPermissions(user, userPermissionsMap);
          const isSuperAdmin = user.username.toLowerCase() === 'admin';
          return (
            <div
              key={user.id}
              className="bg-white p-6 md:p-8 rounded-[2.25rem] shadow-sm border border-slate-100 relative group hover:shadow-xl transition-all duration-300 flex flex-col justify-between gap-5"
            >
              <div>
                {!isSuperAdmin && (
                  <button
                    onClick={() => onDeleteUser(user.id)}
                    className="absolute top-6 right-6 p-2 text-slate-300 hover:text-red-500 hover:bg-rose-50 rounded-xl transition-all"
                    title="Delete User"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}

                <div className="flex items-center gap-4 mb-5">
                  <div className={`w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 ${
                    user.role === 'Admin' ? 'bg-cyan-50 text-cyan-600' : 'bg-slate-100 text-slate-500'
                  }`}>
                    <Shield className="w-8 h-8" />
                  </div>
                  <div className="min-w-0 pr-6">
                    <h3 className="text-xl font-black text-[#0a192f] tracking-tight uppercase italic truncate">
                      {user.name}
                    </h3>
                    <p className="text-xs font-black text-cyan-600 uppercase tracking-widest">
                      {user.role} • @{user.username}
                    </p>
                  </div>
                </div>

                {/* Permission Summary Badges */}
                <div className="space-y-2.5 pt-4 border-t border-slate-100">
                  <div className="flex flex-wrap gap-1.5">
                    <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 ${
                      perms.canViewFinancials ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                    }`}>
                      {perms.canViewFinancials ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      {perms.canViewFinancials ? 'Ve Datos' : 'Sin Datos'}
                    </span>

                    <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 ${
                      perms.canCreateQuotes ? 'bg-cyan-50 text-cyan-700 border border-cyan-200' : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}>
                      <Calculator className="w-3 h-3" />
                      {perms.canCreateQuotes ? 'Cotiza (AI)' : 'No Cotiza'}
                    </span>

                    <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                      perms.canEditProjects ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}>
                      {perms.canEditProjects ? 'Edita' : 'Solo Lectura'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                    {perms.allowedDivisions.includes('marine') && (
                      <span className="bg-slate-900 text-cyan-400 px-2 py-0.5 rounded-md">Marine</span>
                    )}
                    {perms.allowedDivisions.includes('fencing') && (
                      <span className="bg-emerald-600 text-white px-2 py-0.5 rounded-md">Fencing</span>
                    )}
                    <span className="text-slate-400 px-1 py-0.5">
                      {perms.allowedViews.length} vista{perms.allowedViews.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Edit Permissions Button (Always Visible, Touch-Friendly) */}
              {!isSuperAdmin ? (
                <button
                  type="button"
                  onClick={() => openEditPermissions(user)}
                  className="w-full py-3 px-4 bg-[#0a192f] hover:bg-cyan-600 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95 shadow-md"
                >
                  <Sliders className="w-4 h-4 text-cyan-400" /> Actualizar Permisos
                </button>
              ) : (
                <div className="w-full py-3 px-4 bg-slate-50 text-slate-400 rounded-2xl text-[10px] font-black uppercase tracking-wider text-center border border-slate-100">
                  Super Admin (Acceso Total)
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default UserManagement;
