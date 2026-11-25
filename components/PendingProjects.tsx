import React, { useState, useEffect } from 'react';
import { Search, ChevronRight, Download, X, FileText, FilePlus, Wallet, Anchor, Clock, DollarSign, Printer, Edit2, Trash2, Plus, Save, TrendingUp, FileCheck } from 'lucide-react';
import { Project, Invoice, Payment, Expense, ExpenseCategory } from '../types';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface PendingProjectsProps {
  projects: Project[];
  invoices: Invoice[];
  payments: Payment[];
  onAddPayment?: (projectId: string, invoiceId?: string) => void;
  onAddExpense?: (projectId: string, expense: { category: ExpenseCategory, amount: number, note: string }) => void;
  onChangeOrder?: (projectId: string, amount: number) => void;
  onGenerateNewInvoice?: (project: Project) => void;
  onUpdateExpense?: (projectId: string, expenseId: string, expense: { category: ExpenseCategory, amount: number, note: string, date?: string }) => void;
  onDeleteExpense?: (projectId: string, expenseId: string) => void;
  onMoveToActive?: (projectId: string) => void;
}

const getProjectAddress = (p: Project | null): string => {
  if (!p) return '';
  if (p.pm_data) {
    try {
      const pm = typeof p.pm_data === 'string' ? JSON.parse(p.pm_data) : p.pm_data;
      if (pm && typeof pm === 'object') {
        const addr = pm.address;
        if (typeof addr === 'string' && addr.trim()) return addr.trim();
        if (typeof addr === 'object' && addr) {
          const formatted = addr.formatted || addr.street;
          if (typeof formatted === 'string' && formatted.trim()) return formatted.trim();
        }
      }
    } catch (e) {}
  }
  return p.name || '';
};

const isSignedContract = (p: Project | null): boolean => {
  if (!p) return false;
  // Exclude completed projects
  if (p.status === 'Finished') return false;
  // Exclude draft projects
  if (p.status === 'Draft') return false;
  // Exclude projects already in active execution
  if (p.status === 'In Progress' || p.status === 'Active') return false;
  // Must have numeric contract value greater than 0 (no $0 / draft contracts)
  if (!p.totalAmount || p.totalAmount <= 0) return false;

  return true;
};

const PendingProjects: React.FC<PendingProjectsProps> = ({ 
  projects, 
  invoices, 
  payments,
  onAddPayment,
  onAddExpense,
  onChangeOrder,
  onGenerateNewInvoice,
  onUpdateExpense,
  onDeleteExpense,
  onMoveToActive
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [detailsModal, setDetailsModal] = useState<{ show: boolean; project: Project | null }>({ show: false, project: null });

  // Edit Expense State
  const [editExpenseModal, setEditExpenseModal] = useState<{
    show: boolean;
    projectId: string;
    expenseId: string;
    category: ExpenseCategory;
    amount: number;
    note: string;
    date: string;
  }>({
    show: false,
    projectId: '',
    expenseId: '',
    category: 'Miscellaneous',
    amount: 0,
    note: '',
    date: ''
  });

  // Sync detailsModal with updated projects data
  useEffect(() => {
    if (detailsModal.show && detailsModal.project) {
      const updated = projects.find(p => p.id === detailsModal.project!.id);
      if (updated) {
        setDetailsModal(prev => ({ ...prev, project: updated }));
      }
    }
  }, [projects]);

  const handleOpenEditExpense = (projectId: string, exp: Expense) => {
    if (exp.category === 'Insurance') {
      alert("Insurance is automatically calculated as 10% of Staff Hours. To adjust Insurance, please edit your Staff Hour expenses.");
      return;
    }
    setEditExpenseModal({
      show: true,
      projectId,
      expenseId: exp.id,
      category: exp.category,
      amount: exp.amount,
      note: exp.note || '',
      date: exp.date || new Date().toISOString().split('T')[0]
    });
  };

  const handleSaveEditExpense = async () => {
    if (editExpenseModal.amount <= 0) {
      alert("Expense amount must be greater than 0");
      return;
    }
    if (onUpdateExpense) {
      await onUpdateExpense(editExpenseModal.projectId, editExpenseModal.expenseId, {
        category: editExpenseModal.category,
        amount: editExpenseModal.amount,
        note: editExpenseModal.note,
        date: editExpenseModal.date
      });
    }
    setEditExpenseModal(prev => ({ ...prev, show: false }));
  };

  const handleDeleteExpenseClick = async (projectId: string, expenseId: string) => {
    if (onDeleteExpense) {
      await onDeleteExpense(projectId, expenseId);
      if (editExpenseModal.show && editExpenseModal.expenseId === expenseId) {
        setEditExpenseModal(prev => ({ ...prev, show: false }));
      }
    }
  };

  // Pending Projects filter: Only contracts that are signed/confirmed with value > 0 (excluding $0 / drafts)
  const pendingProjectsList = projects
    .filter(isSignedContract)
    .filter(p => {
      const term = searchTerm.toLowerCase();
      const addr = getProjectAddress(p).toLowerCase();
      const name = (p.name || '').toLowerCase();
      const client = (p.client || '').toLowerCase();
      return addr.includes(term) || name.includes(term) || client.includes(term);
    });

  const getExpensesByCategory = (expenses: { category: ExpenseCategory; amount: number }[]) => {
    if (!expenses) return [];
    const grouped = expenses.reduce((acc, curr) => {
      acc[curr.category] = (acc[curr.category] || 0) + curr.amount;
      return acc;
    }, {} as Record<string, number>);
    return Object.entries(grouped).map(([category, amount]) => ({ category, amount }));
  };

  const handleGeneratePDF = (project: Project) => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(10, 25, 47);
    doc.text("COASTAL VA MARINE CONSTRUCTION", pageWidth / 2, 20, { align: 'center' });

    doc.setFontSize(12);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100);
    doc.text("Project Financial Report — Pending", pageWidth / 2, 28, { align: 'center' });

    doc.setFillColor(248, 250, 252);
    doc.rect(14, 35, pageWidth - 28, 25, 'F');

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0);
    doc.text(`Project: ${getProjectAddress(project)}`, 20, 45);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100);
    doc.text(`Client: ${project.client}`, 20, 52);
    doc.text(`Report Date: ${new Date().toLocaleDateString()}`, pageWidth - 20, 52, { align: 'right' });

    let yPos = 75;
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0);
    doc.text("Financial Summary", 14, yPos);
    yPos += 5;

    const summaryData = [
      ['Total Contract Value', `$${project.totalAmount.toLocaleString()}`],
      ['Payments Received', `$${project.paidAmount.toLocaleString()}`],
      ['Outstanding Balance', `$${project.balance.toLocaleString()}`],
      ['Total Expenses', `$${(project.totalExpenses || 0).toLocaleString()}`],
      ['Status', project.status]
    ];

    autoTable(doc, {
      startY: yPos,
      head: [['Metric', 'Value']],
      body: summaryData,
      theme: 'grid',
      headStyles: { fillColor: [217, 119, 6], textColor: 255, fontStyle: 'bold' },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 100 }, 1: { halign: 'right' } },
      margin: { left: 14, right: 14 }
    });

    const safeProj = getProjectAddress(project).replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_') || 'Project';
    doc.save(`Pending_${safeProj}.pdf`);
  };

  const handleExportListPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(10, 25, 47);
    doc.text("COASTAL VA MARINE CONSTRUCTION", pageWidth / 2, 20, { align: 'center' });

    doc.setFontSize(12);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100);
    doc.text("Pending Projects Report", pageWidth / 2, 28, { align: 'center' });
    doc.text(`Report Date: ${new Date().toLocaleDateString()}`, pageWidth / 2, 34, { align: 'center' });

    doc.setFillColor(248, 250, 252);
    doc.rect(14, 40, pageWidth - 28, 20, 'F');

    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(100);
    doc.text("Pending Contract Value", 20, 47);
    doc.text("Average Contract Value", pageWidth / 2 - 25, 47);
    doc.text("Total Pending Projects", pageWidth - 60, 47);

    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(10, 25, 47);
    doc.text(`$${totalContract.toLocaleString()}`, 20, 54);
    doc.text(`$${avgContract.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, pageWidth / 2 - 25, 54);
    doc.text(`${projectCount}`, pageWidth - 60, 54);

    const tableData = pendingProjectsList.map(project => [
      getProjectAddress(project),
      project.client,
      `$${project.totalAmount.toLocaleString()}`,
      project.startDate || '—',
      project.estimatedEndDate || '—',
      project.status
    ]);

    autoTable(doc, {
      startY: 68,
      head: [['Project', 'Client', 'Contract', 'Start Date', 'Est. End Date', 'Status']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [217, 119, 6], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 50 },
        1: { cellWidth: 40 },
        2: { halign: 'right' },
        3: { halign: 'center' },
        4: { halign: 'center' },
        5: { halign: 'center' }
      },
      margin: { left: 14, right: 14 }
    });

    doc.save(`Pending_Projects_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  // Totals
  const totalContract = pendingProjectsList.reduce((s, p) => s + p.totalAmount, 0);
  const avgContract = pendingProjectsList.length > 0 ? totalContract / pendingProjectsList.length : 0;
  const projectCount = pendingProjectsList.length;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      
      {/* Modal Edit Expense */}
      {editExpenseModal.show && (
        <div className="fixed inset-0 bg-[#0a192f]/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] w-full max-w-md p-10 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8">
              <div className="flex items-center gap-3">
                <div className="bg-orange-100 p-2.5 rounded-2xl">
                  <Edit2 className="w-5 h-5 text-orange-600" />
                </div>
                <h3 className="text-2xl font-black text-[#0a192f] uppercase italic">Edit Expense</h3>
              </div>
              <button 
                onClick={() => setEditExpenseModal(prev => ({ ...prev, show: false }))} 
                className="text-slate-300 hover:text-red-500 transition-colors cursor-pointer"
              >
                <X className="w-8 h-8" />
              </button>
            </div>

            <div className="space-y-6">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-2 block">Category</label>
                <select
                  className="w-full px-6 py-4 bg-slate-50 border-2 rounded-2xl font-bold text-slate-700 outline-none focus:border-cyan-400"
                  value={editExpenseModal.category}
                  onChange={(e) => setEditExpenseModal(prev => ({ ...prev, category: e.target.value as ExpenseCategory }))}
                >
                  {(['Staff Hour', 'Gas/Fuel', 'Tools', 'Equipment', 'Materials', 'Miscellaneous'] as ExpenseCategory[]).map(cat => <option key={cat} value={cat}>{cat}</option>)}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-2 block">Amount</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-orange-600 text-xl">$</span>
                  <input 
                    type="number" 
                    step="0.01" 
                    className="w-full pl-10 pr-6 py-5 bg-slate-50 border-2 rounded-2xl text-2xl font-black text-[#0a192f] outline-none focus:border-cyan-400" 
                    placeholder="0.00" 
                    value={editExpenseModal.amount || ''} 
                    onChange={e => setEditExpenseModal(prev => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))} 
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-2 block">Date</label>
                <input 
                  type="date" 
                  className="w-full px-6 py-4 bg-slate-50 border-2 rounded-2xl font-bold text-slate-700 outline-none focus:border-cyan-400" 
                  value={editExpenseModal.date} 
                  onChange={e => setEditExpenseModal(prev => ({ ...prev, date: e.target.value }))} 
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-2 block">Note / Description</label>
                <input 
                  type="text" 
                  className="w-full px-6 py-4 bg-slate-50 border-2 rounded-2xl font-bold text-slate-700 outline-none focus:border-cyan-400" 
                  placeholder="e.g. Employee hours, receipts, notes..." 
                  value={editExpenseModal.note} 
                  onChange={e => setEditExpenseModal(prev => ({ ...prev, note: e.target.value }))} 
                />
              </div>

              <div className="flex gap-3 pt-2">
                {onDeleteExpense && (
                  <button 
                    type="button"
                    onClick={() => handleDeleteExpenseClick(editExpenseModal.projectId, editExpenseModal.expenseId)} 
                    className="px-5 py-5 border-2 border-red-100 text-red-600 hover:bg-red-50 rounded-2xl font-black uppercase text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                    title="Delete Expense"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button 
                  type="button"
                  onClick={handleSaveEditExpense} 
                  className="flex-1 py-5 bg-[#0a192f] text-white rounded-2xl font-black uppercase shadow-xl hover:bg-slate-800 transition-all flex justify-center items-center gap-2 cursor-pointer"
                >
                  <Save className="w-5 h-5" /> Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {detailsModal.show && detailsModal.project && (() => {
        const p = detailsModal.project;
        const projectInvoices = invoices.filter(inv => inv.projectId === p.id);
        const expensesByCategory = getExpensesByCategory(p.expensesList || []);

        return (
          <div className="fixed inset-0 bg-[#0a192f]/95 backdrop-blur-md z-[100] flex items-center justify-center p-4 md:p-6">
            <div className="bg-white rounded-[2rem] md:rounded-[3rem] w-full max-w-4xl p-8 md:p-12 shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-start mb-8 md:mb-10 border-b pb-6">
                <div>
                  <h3 className="text-2xl md:text-3xl font-black text-[#0a192f] tracking-tighter uppercase italic">{getProjectAddress(p)}</h3>
                  <p className="text-amber-600 font-bold uppercase tracking-widest text-[10px] mt-1">Signed Contract — {p.client}</p>
                </div>
                <div className="flex gap-3">
                  {onMoveToActive && (
                    <button 
                      onClick={() => {
                        onMoveToActive(p.id);
                        setDetailsModal({ show: false, project: null });
                      }} 
                      className="bg-[#0a192f] hover:bg-cyan-600 text-white transition-all flex items-center gap-2 font-bold uppercase text-[10px] tracking-widest shadow-lg px-5 py-2.5 rounded-xl cursor-pointer"
                    >
                      <TrendingUp className="w-4 h-4 text-cyan-400" /> Send to Active
                    </button>
                  )}
                  <button onClick={() => handleGeneratePDF(p)} className="bg-red-600 hover:bg-red-500 text-white transition-all flex items-center gap-2 font-bold uppercase text-[10px] tracking-widest shadow-lg px-5 py-2.5 rounded-xl"><Download className="w-4 h-4" /> PDF</button>
                  <button onClick={() => setDetailsModal({ show: false, project: null })} className="text-slate-300 hover:text-red-500 transition-colors"><X className="w-8 h-8" /></button>
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
                <div className="bg-slate-50 p-5 rounded-2xl">
                  <p className="text-[9px] font-black uppercase text-slate-400 tracking-widest">Total Contract</p>
                  <p className="text-xl font-black">${p.totalAmount.toLocaleString()}</p>
                </div>
                <div className="bg-emerald-50 p-5 rounded-2xl">
                  <p className="text-[9px] font-black uppercase text-emerald-600 tracking-widest">Received</p>
                  <p className="text-xl font-black text-emerald-700">${p.paidAmount.toLocaleString()}</p>
                </div>
                <div className="bg-amber-50 p-5 rounded-2xl">
                  <p className="text-[9px] font-black uppercase text-amber-600 tracking-widest">Balance Due</p>
                  <p className="text-xl font-black text-amber-700">${p.balance.toLocaleString()}</p>
                </div>
                <div className="bg-blue-50 p-5 rounded-2xl">
                  <p className="text-[9px] font-black uppercase text-blue-600 tracking-widest">Status</p>
                  <p className="text-xl font-black text-blue-700">{p.status}</p>
                </div>
              </div>

              {/* Action Info */}
              <div className="bg-cyan-50 border border-cyan-200 rounded-2xl p-6 mb-8 text-cyan-900 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <h5 className="font-black text-xs uppercase tracking-widest mb-1 text-cyan-800">Ready for Execution?</h5>
                  <p className="text-sm text-cyan-700">Send this signed contract to Active Projects when field operations or construction begins.</p>
                </div>
                {onMoveToActive && (
                  <button 
                    onClick={() => { 
                      onMoveToActive(p.id);
                      setDetailsModal({ show: false, project: null }); 
                    }}
                    className="px-6 py-3.5 bg-[#0a192f] hover:bg-cyan-600 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center gap-2 flex-shrink-0 cursor-pointer"
                  >
                    <TrendingUp className="w-4 h-4 text-cyan-400" />
                    Send to Active Projects
                  </button>
                )}
              </div>

              {/* Invoices List */}
              <div className="mb-8">
                <div className="flex justify-between items-center mb-4">
                  <h4 className="text-lg font-black uppercase italic flex items-center gap-2"><FileText className="w-5 h-5 text-amber-600" /> Invoices Issued</h4>
                  {onGenerateNewInvoice && (
                    <button 
                      onClick={() => { 
                        setDetailsModal({ show: false, project: null }); 
                        onGenerateNewInvoice(p); 
                      }} 
                      className="bg-[#0a192f] hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all flex items-center gap-2"
                    >
                      <FilePlus className="w-3.5 h-3.5" /> Generate Invoice
                    </button>
                  )}
                </div>
                {projectInvoices.length > 0 ? (
                  <div className="bg-slate-50 rounded-2xl overflow-hidden border">
                    <table className="w-full text-left">
                      <thead className="bg-slate-100/50">
                        <tr>
                          <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Date</th>
                          <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Invoice #</th>
                          <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {projectInvoices.map(inv => (
                          <tr key={inv.id} className="hover:bg-white transition-colors">
                            <td className="px-6 py-4 text-sm font-bold text-slate-500">{inv.date}</td>
                            <td className="px-6 py-4 font-black text-[#0a192f]">{inv.invoiceNumber}</td>
                            <td className="px-6 py-4 text-right font-black text-blue-600">${inv.amount.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-slate-400 italic text-sm bg-slate-50 p-4 rounded-xl border">No invoices issued yet.</p>
                )}
              </div>

              {/* Expenses Breakdown */}
              <div className="pt-6 border-t border-slate-100">
                <div className="flex justify-between items-center mb-4">
                  <h4 className="text-lg font-black uppercase italic flex items-center gap-2"><Wallet className="w-5 h-5 text-orange-500" /> Project Expenses</h4>
                </div>

                {expensesByCategory.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                    {expensesByCategory.map(cat => (
                      <div key={cat.category} className="bg-orange-50 p-4 rounded-2xl border border-orange-100">
                        <p className="text-[8px] font-black uppercase text-orange-400 tracking-widest mb-1">
                          {cat.category === 'Insurance' ? 'Insurance (Auto 10%)' : cat.category}
                        </p>
                        <p className="text-lg font-black text-orange-600">${cat.amount.toLocaleString()}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Individual Expenses List with Edit/Delete */}
                <div className="space-y-2.5">
                  {p.expensesList && p.expensesList.length > 0 ? (
                    p.expensesList.map(exp => (
                      <div key={exp.id} className="flex justify-between items-center bg-slate-50 p-3.5 rounded-xl border border-slate-100 hover:border-slate-200 transition-all">
                        <div className="flex-1 pr-4">
                          <p className="font-bold text-xs text-[#0a192f]">{exp.category}</p>
                          <p className="text-[11px] text-slate-400">{exp.note} • {exp.date}</p>
                        </div>
                        <div className="flex items-center gap-2.5 flex-shrink-0">
                          <p className="font-black text-xs text-orange-600">-${exp.amount.toLocaleString()}</p>
                          {exp.category === 'Insurance' ? (
                            <span className="px-2.5 py-1 bg-cyan-100 text-cyan-800 rounded-lg text-[9px] font-black uppercase tracking-wider border border-cyan-200">
                              Auto 10% Staff
                            </span>
                          ) : (
                            <>
                              <button
                                onClick={() => handleOpenEditExpense(p.id, exp)}
                                className="px-2.5 py-1.5 text-slate-500 hover:text-cyan-600 hover:bg-cyan-50 rounded-lg transition-all border border-slate-200 hover:border-cyan-200 cursor-pointer flex items-center gap-1 text-[10px] font-black uppercase"
                                title="Edit Expense"
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              {onDeleteExpense && (
                                <button
                                  onClick={() => handleDeleteExpenseClick(p.id, exp.id)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all border border-slate-200 hover:border-red-200 cursor-pointer"
                                  title="Delete Expense"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate-400 italic text-xs bg-slate-50 p-4 rounded-xl border">No expenses recorded yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Header + Search */}
      <div className="bg-white p-6 md:p-8 rounded-[2.5rem] shadow-sm border flex flex-col md:flex-row items-start md:items-center gap-4 md:gap-6 sticky top-0 z-10">
        <div className="flex items-center gap-4 flex-shrink-0">
          <div className="bg-amber-100 p-3 rounded-2xl">
            <FileCheck className="w-6 h-6 text-amber-600" />
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-black text-[#0a192f] uppercase tracking-tighter italic leading-none">Sign Contracts</h2>
            <p className="text-amber-600 text-[10px] font-bold uppercase tracking-widest mt-0.5">{pendingProjectsList.length} signed contract{pendingProjectsList.length !== 1 ? 's' : ''}</p>
          </div>
        </div>
        <div className="relative flex-1 w-full flex flex-col md:flex-row gap-4 items-center">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-amber-500 w-5 h-5" />
            <input 
              type="text" 
              placeholder="Search by signed contract or client..." 
              className="w-full pl-14 pr-6 py-4 rounded-2xl bg-slate-50 outline-none font-bold text-slate-700 focus:bg-white focus:ring-4 focus:ring-amber-50 transition-all text-sm" 
              value={searchTerm} 
              onChange={(e) => setSearchTerm(e.target.value)} 
            />
          </div>
          <button 
            onClick={handleExportListPDF} 
            className="bg-red-600 hover:bg-red-500 text-white transition-all flex items-center justify-center gap-2 font-bold uppercase text-[10px] tracking-widest shadow-lg px-6 py-4 rounded-2xl h-full flex-shrink-0 w-full md:w-auto cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print List
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-[#0a192f] to-slate-800 p-6 rounded-[2rem] text-white">
          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-400 mb-2">Signed Contracts Value</p>
          <p className="text-3xl font-black">${totalContract.toLocaleString()}</p>
        </div>
        <div className="bg-gradient-to-br from-amber-500 to-amber-600 p-6 rounded-[2rem] text-white">
          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-100 mb-2">Average Contract Value</p>
          <p className="text-3xl font-black">${avgContract.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
        </div>
        <div className="bg-gradient-to-br from-blue-500 to-blue-600 p-6 rounded-[2rem] text-white">
          <p className="text-[10px] font-bold uppercase tracking-widest text-blue-100 mb-2">Total Signed Contracts</p>
          <p className="text-3xl font-black">{projectCount}</p>
        </div>
      </div>

      {/* Main Table / Cards */}
      {pendingProjectsList.length === 0 ? (
        <div className="bg-white rounded-[2.5rem] shadow-sm border p-16 text-center">
          <p className="text-slate-300 text-lg font-bold">No signed contracts found</p>
          <p className="text-slate-400 text-sm mt-2">Signed proposals and contracts ready for execution will appear here.</p>
        </div>
      ) : (
        <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-100 overflow-hidden">

          {/* Mobile Cards */}
          <div className="md:hidden p-4 space-y-3">
            {pendingProjectsList.map(project => {
              return (
                <div 
                  key={project.id} 
                  onClick={() => setDetailsModal({ show: true, project })} 
                  className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <div className="h-1 bg-amber-500" />
                  <div className="p-4">
                    <div className="flex justify-between items-start mb-3">
                      <div className="flex-1 min-w-0 pr-2">
                        <p className="font-black text-[#0a192f] uppercase italic text-sm leading-tight truncate" title={getProjectAddress(project)}>{getProjectAddress(project)}</p>
                        <p className="text-[10px] text-slate-400 font-bold uppercase mt-0.5">{project.client}</p>
                      </div>
                      <span className="bg-amber-100 text-amber-700 text-[8px] font-black uppercase px-2.5 py-1 rounded-full tracking-wider flex-shrink-0">Signed</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <div className="bg-slate-50 p-2.5 rounded-xl">
                        <p className="text-[8px] font-black text-slate-400 uppercase">Contract Value</p>
                        <p className="text-sm font-black text-slate-900">${project.totalAmount.toLocaleString()}</p>
                      </div>
                      <div className="bg-blue-50 p-2.5 rounded-xl">
                        <p className="text-[8px] font-black text-blue-600 uppercase">Start Date</p>
                        <p className="text-xs font-bold text-blue-700">{project.startDate || 'Not Set'}</p>
                      </div>
                    </div>
                    {onMoveToActive && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveToActive(project.id);
                        }}
                        className="w-full py-2.5 bg-[#0a192f] hover:bg-cyan-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 mt-2 shadow-sm cursor-pointer"
                      >
                        <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
                        Send to Active Projects
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100">
                  <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Project</th>
                  <th className="px-6 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Client</th>
                  <th className="px-6 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Contract</th>
                  <th className="px-6 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Start Date</th>
                  <th className="px-6 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Est. End Date</th>
                  <th className="px-6 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                  <th className="px-6 py-5 text-right text-[10px] font-black text-slate-400 uppercase tracking-widest">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {pendingProjectsList.map(project => {
                  return (
                    <tr key={project.id} className="hover:bg-amber-50/20 transition-colors group">
                      <td className="px-8 py-5">
                        <div className="flex items-center gap-3">
                          <div className="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0"></div>
                          <p className="text-sm font-black text-[#0a192f] uppercase italic truncate" title={getProjectAddress(project)}>{getProjectAddress(project)}</p>
                        </div>
                      </td>
                      <td className="px-6 py-5 text-sm font-bold text-slate-600">{project.client}</td>
                      <td className="px-6 py-5 text-right font-black text-slate-900">${project.totalAmount.toLocaleString()}</td>
                      <td className="px-6 py-5 text-sm font-bold text-slate-700">{project.startDate || '—'}</td>
                      <td className="px-6 py-5 text-sm font-bold text-slate-500">{project.estimatedEndDate || '—'}</td>
                      <td className="px-6 py-5">
                        <span className="px-2.5 py-1 bg-amber-100 text-amber-700 text-[10px] font-black rounded-full uppercase tracking-wider">
                          {project.status}
                        </span>
                      </td>
                      <td className="px-6 py-5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {onMoveToActive && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onMoveToActive(project.id);
                              }}
                              className="px-3.5 py-2 bg-[#0a192f] hover:bg-cyan-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-sm hover:shadow-cyan-600/30 cursor-pointer"
                              title="Send to Active Projects"
                            >
                              <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Send to Active</span>
                            </button>
                          )}
                          <button
                            onClick={() => setDetailsModal({ show: true, project })}
                            className="p-2 text-slate-300 hover:text-[#0a192f] transition-colors border rounded-lg hover:bg-slate-100 cursor-pointer"
                            title="View Details"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default PendingProjects;
