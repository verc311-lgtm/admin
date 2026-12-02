
import React from 'react';
import { User, Division, UserPermissions, View, FULL_ADMIN_PERMISSIONS } from '../types';
import {
  Home,
  Calculator,
  FileText,
  ArrowUpCircle,
  Search,
  Plus,
  Fish,
  Users,
  LogOut,
  ExternalLink,
  X,
  CalendarDays,
  CheckCircle,
  TrendingUp,
  Clock,
  FileCheck,
  ShieldCheck,
  Anchor
} from 'lucide-react';

interface SidebarProps {
  activeView: string;
  onViewChange: (view: any) => void;
  onLogout: () => void;
  userName: string;
  isOpen: boolean;
  onClose: () => void;
  currentUser?: User | null;
  userPermissions?: UserPermissions;
  currentDivision: Division;
  onDivisionChange: (division: Division) => void;
}

const FINANCIAL_VIEWS: View[] = [
  'Home', 'Invoices', 'Payments Made', 'Active Projects', 'Sign Contracts',
  'Completed Projects', 'New Contract', 'Project Search'
];

const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onViewChange,
  onLogout,
  userName,
  isOpen,
  onClose,
  currentUser,
  userPermissions,
  currentDivision,
  onDivisionChange
}) => {
  const perms = userPermissions || FULL_ADMIN_PERMISSIONS;
  const canAccessView = (viewId: View): boolean => {
    if (!perms.allowedViews.includes(viewId)) return false;
    if (viewId === 'Quotes' && !perms.canCreateQuotes) return false;
    if (FINANCIAL_VIEWS.includes(viewId) && !perms.canViewFinancials) return false;
    return true;
  };

  const menuItems = ([
    { id: 'Home' as View, label: 'Dashboard', icon: Home },
    { id: 'Quotes' as View, label: 'AI Estimator', icon: Calculator },
    { id: 'Invoices' as View, label: 'Invoices', icon: FileText },
    { id: 'Payments Made' as View, label: 'Payment History', icon: ArrowUpCircle },
    { id: 'Active Projects' as View, label: 'Active Projects', icon: TrendingUp },
    { id: 'Sign Contracts' as View, label: 'Sign Contracts', icon: FileCheck },
    { id: 'Completed Projects' as View, label: 'Completed Projects', icon: CheckCircle },
    { id: 'Schedule' as View, label: 'Schedule', icon: CalendarDays },
  ]).filter(item => canAccessView(item.id));

  const adminActions = ([
    { id: 'New Contract' as View, label: 'New Contract', icon: Plus },
    { id: 'Project Search' as View, label: 'Project Control', icon: Search },
    { id: 'User Management' as View, label: 'User Settings', icon: Users },
  ]).filter(item => canAccessView(item.id));

  const canMarine = perms.allowedDivisions.includes('marine');
  const canFencing = perms.allowedDivisions.includes('fencing');

  const getInitials = (name: string) => {
    return (name || 'A').split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
  };

  const isFencing = currentDivision === 'fencing';

  return (
    <>
      {/* Mobile Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden backdrop-blur-sm"
          onClick={onClose}
        />
      )}

      <div className={`w-64 bg-[#0a192f] h-screen flex flex-col text-white fixed left-0 top-0 shadow-2xl border-r border-cyan-900/30 overflow-y-auto z-50 print:hidden transition-transform duration-300 ease-in-out ${isOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}>
        <div className="p-6 flex items-center justify-between border-b border-cyan-900/30">
          <div className="flex items-center gap-3">
            <div className={`p-1.5 rounded-lg ${isFencing ? 'bg-gradient-to-br from-emerald-400 to-teal-500' : 'bg-cyan-500'}`}>
              {isFencing ? (
                <ShieldCheck className="w-5 h-5 text-[#0a192f]" />
              ) : (
                <Fish className="w-5 h-5 text-[#0a192f]" />
              )}
            </div>
            <div className="flex flex-col">
              <span className={`font-bold text-sm tracking-tight leading-none uppercase ${isFencing ? 'text-emerald-400' : 'text-cyan-400'}`}>
                COASTAL VA
              </span>
              <span className="text-[10px] font-medium text-gray-400 tracking-widest uppercase">
                {isFencing ? 'Fencing' : 'Marine Construction'}
              </span>
            </div>
          </div>
          <button onClick={onClose} className="md:hidden text-white/50 hover:text-white">
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Company Switcher in Sidebar */}
        <div className="p-3 border-b border-cyan-900/30 bg-black/20">
          <div className="text-[9px] font-black uppercase text-gray-400 tracking-[0.2em] px-2 mb-2 flex justify-between items-center">
            <span>Company Division</span>
            <span className={`text-[8px] font-extrabold px-1.5 py-0.2 rounded ${isFencing ? 'bg-emerald-500/20 text-emerald-300' : 'bg-cyan-500/20 text-cyan-300'}`}>
              Active
            </span>
          </div>
          <div className={`grid ${canMarine && canFencing ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 bg-black/40 p-1.5 rounded-2xl border border-white/10`}>
            {canMarine && (
              <button
                type="button"
                onClick={() => onDivisionChange('marine')}
                className={`py-2 px-1 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                  currentDivision === 'marine'
                    ? 'bg-cyan-500 text-[#0a192f] shadow-lg shadow-cyan-500/20 font-black scale-[1.02]'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Anchor className="w-3.5 h-3.5" />
                <span>Marine</span>
              </button>
            )}
            {canFencing && (
              <button
                type="button"
                onClick={() => onDivisionChange('fencing')}
                className={`py-2 px-1 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                  currentDivision === 'fencing'
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-lg shadow-emerald-500/20 font-black scale-[1.02]'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Fencing</span>
              </button>
            )}
          </div>
        </div>

        <div className="px-6 py-8 flex flex-col items-center">
          <div className="w-16 h-16 bg-gradient-to-br from-cyan-400 to-blue-600 rounded-2xl flex items-center justify-center text-xl font-bold mb-4 shadow-xl shadow-cyan-500/20 ring-2 ring-cyan-400/30">
            {getInitials(userName)}
          </div>
          <h3 className="text-lg font-semibold text-white">{userName}</h3>
          <p className="text-xs text-cyan-400/70 font-medium uppercase tracking-widest">{currentUser?.role || 'Administrator'}</p>
        </div>

        <nav className="flex-1 px-4 space-y-1">
          <div className="text-[10px] font-bold text-gray-500 uppercase tracking-[0.2em] px-4 mb-2">Main Menu</div>
          {menuItems.map((item) => {
            const isActive = activeView === item.id || (item.id === 'Sign Contracts' && activeView === 'Pending Projects');
            return (
              <button
                key={item.id}
                onClick={() => { onViewChange(item.id); onClose(); }}
                className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all duration-300 ${isActive
                  ? 'bg-cyan-600 text-white shadow-lg shadow-cyan-600/20'
                  : 'text-gray-400 hover:bg-white/5 hover:text-cyan-400'
                  }`}
              >
                <item.icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-gray-400'}`} />
                <span className="font-medium text-sm">{item.label}</span>
              </button>
            );
          })}

          {adminActions.length > 0 && (
            <div className="pt-8 pb-2">
              <div className="text-[10px] font-bold text-gray-500 uppercase tracking-[0.2em] px-4 mb-2">Administration</div>
              {adminActions.map((item) => (
                <button
                  key={item.id}
                  onClick={() => { onViewChange(item.id); onClose(); }}
                  className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all duration-300 ${activeView === item.id
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20'
                    : 'text-gray-400 hover:bg-white/5 hover:text-blue-400'
                    }`}
                >
                  <item.icon className={`w-5 h-5 ${activeView === item.id ? 'text-white' : 'text-gray-400'}`} />
                  <span className="font-medium text-sm">{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </nav>

        <div className="p-4 mt-auto border-t border-cyan-900/30 bg-black/10">
          <div className="mb-4 px-4 text-center space-y-1">
            <a href="https://covamarineconstruction.com" target="_blank" rel="noopener noreferrer" className="text-[9px] font-black text-cyan-500 hover:text-cyan-300 uppercase tracking-widest flex items-center justify-center gap-1 transition-colors">
              covamarineconstruction.com <ExternalLink className="w-2 h-2" />
            </a>
            <div className="text-[8px] font-bold text-gray-500 uppercase tracking-widest">
              Build Version v2.10
            </div>
          </div>
          <button
            className="w-full flex items-center gap-4 px-4 py-3 rounded-xl text-gray-500 hover:bg-red-500/10 hover:text-red-400 transition-colors"
            onClick={onLogout}
          >
            <LogOut className="w-5 h-5" />
            <span className="font-medium text-sm">Logout</span>
          </button>
        </div>
      </div>
    </>
  );
};

export default Sidebar;
