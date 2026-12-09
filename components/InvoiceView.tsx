
import React, { useState, useEffect, useRef } from 'react';
import { FileText, ArrowLeft, Printer, Anchor, X, FileDown, Loader2, Save, CheckCircle2, Search, DollarSign, Clock, AlertCircle, Percent, RotateCcw, Trash2, ShieldCheck } from 'lucide-react';
import { Project, Invoice, Division, getProjectDivision } from '../types';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

// Helper to calculate total contract value (base + change orders)
export const getProjectContractTotal = (proj?: Project | null): number => {
  if (!proj) return 0;
  if (proj.totalAmount && proj.totalAmount > 0) return proj.totalAmount;
  const computed = (proj.balance || 0) + (proj.paidAmount || 0);
  return computed > 0 ? computed : (proj.balance || 0);
};

// Helper to format percentage (e.g. 50% or 33.3%)
export const formatPctStr = (val: number): string => {
  if (isNaN(val) || val <= 0) return '0%';
  const rounded = Math.round(val * 10) / 10;
  return rounded % 1 === 0 ? `${rounded}%` : `${rounded.toFixed(1)}%`;
};

// Helper to construct detailed scope description including payment sequence, current billing %, and remaining pending %
export const buildScopeDescription = (
  proj: Project,
  amount: number,
  allInvoices: Invoice[],
  baseWorkNote?: string
): string => {
  const isFencing = getProjectDivision(proj) === 'fencing';
  const defaultNote = isFencing ? 'Fencing installation services and progress implementation.' : 'Marine construction services and progress implementation.';
  const cleanNote = (baseWorkNote && baseWorkNote.trim()) ? baseWorkNote.trim() : defaultNote;

  const projInvoices = allInvoices
    .filter(inv => inv.projectId === proj.id)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  
  const payNum = projInvoices.length + 1;
  const isFirst = payNum === 1;

  const total = getProjectContractTotal(proj) || amount || 1;
  const pct = Math.min(100, Math.max(0, (amount / total) * 100));
  const pctStr = formatPctStr(pct);

  const remaining = Math.max(0, (proj.balance || 0) - amount);
  const remPct = Math.min(100, Math.max(0, (remaining / total) * 100));
  const remPctStr = formatPctStr(remPct);

  let payLabel = '';
  if (isFirst) {
    payLabel = remaining <= 0 ? `Single Full Payment (${pctStr} Full Contract)` : `First Payment (${pctStr} Initial Draw)`;
  } else if (remaining <= 0) {
    payLabel = `Final Payment (${pctStr} Final Draw / Completion)`;
  } else {
    payLabel = `Payment #${payNum} (${pctStr} Progress Draw)`;
  }

  const remainingLine = remaining <= 0
    ? `Remaining balance pending to collect: 0% ($0.00 - Paid in Full upon receipt).`
    : `Remaining balance pending to collect: ${remPctStr} ($${remaining.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`;

  return `${payLabel} - ${cleanNote}\n• Billed on this invoice: ${pctStr} ($${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) of total contract ($${total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})\n• ${remainingLine}`;
};

interface InvoiceViewProps {
  projects: Project[];
  invoices: Invoice[];
  initialInvoice?: Invoice | null;
  initialProject?: Project | null;
  currentDivision?: Division;
  onGenerateInvoice: (invoice: Omit<Invoice, 'id'>) => Promise<boolean> | boolean | void;
  onAddPayment: (projectId: string, invoiceId: string) => void;
  onDeleteInvoice?: (invoiceId: string) => void;
  onClose?: () => void;
}

const InvoiceView: React.FC<InvoiceViewProps> = ({ projects, invoices, initialInvoice, initialProject, currentDivision = 'marine', onGenerateInvoice, onAddPayment, onDeleteInvoice, onClose }) => {
  const isFencingDivision = currentDivision === 'fencing';
  const defaultBaseNote = isFencingDivision 
    ? 'Fencing installation services and progress implementation.' 
    : 'Marine construction services and progress implementation.';

  const [selectedProject, setSelectedProject] = useState<Project | null>(initialProject || null);
  const [invoiceAmount, setInvoiceAmount] = useState<number>(initialProject ? initialProject.balance : 0);
  const [invoicePercentInput, setInvoicePercentInput] = useState<string>('');
  const [workNote, setWorkNote] = useState<string>(defaultBaseNote);
  const [invoiceDescription, setInvoiceDescription] = useState<string>(defaultBaseNote);
  const [showPreview, setShowPreview] = useState(false);
  const [historicalInvoice, setHistoricalInvoice] = useState<Invoice | null>(initialInvoice || null);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [savedInvoiceNumber, setSavedInvoiceNumber] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'Pending' | 'Paid' | 'All'>('Pending');

  const invoiceRef = useRef<HTMLDivElement>(null);

  const loadedProjectIdRef = useRef<string | null>(null);
  const loadedInvoiceIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialInvoice) {
      if (loadedInvoiceIdRef.current !== initialInvoice.id) {
        loadedInvoiceIdRef.current = initialInvoice.id;
        loadedProjectIdRef.current = null;
        const project = projects.find(p => p.id === initialInvoice.projectId);
        if (project) setSelectedProject(project);
        setInvoiceAmount(initialInvoice.amount);
        const total = getProjectContractTotal(project);
        const pct = total > 0 ? Math.round(((initialInvoice.amount / total) * 100) * 10) / 10 : 0;
        setInvoicePercentInput(pct > 0 ? pct.toString() : '');
        setInvoiceDescription(initialInvoice.description || defaultBaseNote);
        setHistoricalInvoice(initialInvoice);
        setSavedInvoiceNumber(initialInvoice.invoiceNumber);
        setShowPreview(true);
        setIsSaved(true);
      }
    } else if (initialProject) {
      if (loadedProjectIdRef.current !== initialProject.id) {
        loadedProjectIdRef.current = initialProject.id;
        loadedInvoiceIdRef.current = null;
        setSelectedProject(initialProject);
        const total = getProjectContractTotal(initialProject);
        const defaultAmount = initialProject.balance;
        setInvoiceAmount(defaultAmount);
        const defaultPct = total > 0 ? Math.round(((defaultAmount / total) * 100) * 10) / 10 : 100;
        setInvoicePercentInput(defaultPct.toString());
        const isFenceProj = getProjectDivision(initialProject) === 'fencing' || isFencingDivision;
        const defaultNote = isFenceProj ? 'Fencing installation services and progress implementation.' : 'Marine construction services and progress implementation.';
        setWorkNote(defaultNote);
        setInvoiceDescription(buildScopeDescription(initialProject, defaultAmount, invoices, defaultNote));
        setSavedInvoiceNumber('');
        setShowPreview(false);
        setHistoricalInvoice(null);
        setIsSaved(false);
      }
    } else {
      loadedProjectIdRef.current = null;
      loadedInvoiceIdRef.current = null;
    }
  }, [initialInvoice?.id, initialProject?.id]);

  useEffect(() => {
    if (historicalInvoice) {
      if (loadedInvoiceIdRef.current !== historicalInvoice.id) {
        loadedInvoiceIdRef.current = historicalInvoice.id;
        const project = projects.find(p => p.id === historicalInvoice.projectId);
        if (project) {
          setSelectedProject(project);
          setInvoiceAmount(historicalInvoice.amount);
          const total = getProjectContractTotal(project);
          const pct = total > 0 ? Math.round(((historicalInvoice.amount / total) * 100) * 10) / 10 : 0;
          setInvoicePercentInput(pct > 0 ? pct.toString() : '');
          setInvoiceDescription(historicalInvoice.description || 'Marine construction services and progress implementation.');
          setSavedInvoiceNumber(historicalInvoice.invoiceNumber);
          setShowPreview(true);
          setIsSaved(true);
        }
      }
    }
  }, [historicalInvoice?.id]);

  // Keep selectedProject metadata updated in background without clearing active user inputs
  useEffect(() => {
    if (selectedProject) {
      const fresh = projects.find(p => p.id === selectedProject.id);
      if (fresh && (fresh.balance !== selectedProject.balance || fresh.totalAmount !== selectedProject.totalAmount)) {
        setSelectedProject(fresh);
      }
    }
  }, [projects]);

  const handleAmountChange = (val: number) => {
    setInvoiceAmount(val);
    if (selectedProject) {
      const total = getProjectContractTotal(selectedProject);
      if (total > 0) {
        const pct = Math.min(100, Math.max(0, (val / total) * 100));
        const rounded = Math.round(pct * 10) / 10;
        setInvoicePercentInput(rounded.toString());
      }
      setInvoiceDescription(buildScopeDescription(selectedProject, val, invoices, workNote));
    }
  };

  const handlePercentChange = (valStr: string) => {
    setInvoicePercentInput(valStr);
    const parsedPct = parseFloat(valStr);
    if (!isNaN(parsedPct) && selectedProject) {
      const total = getProjectContractTotal(selectedProject);
      const calculatedAmount = Math.round(((total * parsedPct) / 100) * 100) / 100;
      setInvoiceAmount(calculatedAmount);
      setInvoiceDescription(buildScopeDescription(selectedProject, calculatedAmount, invoices, workNote));
    } else if (valStr === '' && selectedProject) {
      setInvoiceAmount(0);
      setInvoiceDescription(buildScopeDescription(selectedProject, 0, invoices, workNote));
    }
  };

  const handleQuickPercent = (pct: number) => {
    if (!selectedProject) return;
    const total = getProjectContractTotal(selectedProject);
    let amount = 0;
    if (pct === 100) {
      amount = selectedProject.balance;
    } else {
      amount = Math.round(((total * pct) / 100) * 100) / 100;
      if (amount > selectedProject.balance) {
        amount = selectedProject.balance;
      }
    }
    setInvoiceAmount(amount);
    const actualPct = total > 0 ? Math.round(((amount / total) * 100) * 10) / 10 : pct;
    setInvoicePercentInput(actualPct.toString());
    setInvoiceDescription(buildScopeDescription(selectedProject, amount, invoices, workNote));
  };

  const handleWorkNoteChange = (note: string) => {
    setWorkNote(note);
    if (selectedProject) {
      setInvoiceDescription(buildScopeDescription(selectedProject, invoiceAmount, invoices, note));
    }
  };

  const handlePreview = (e: React.FormEvent) => {
    e.preventDefault();
    if (invoiceAmount <= 0) {
      alert("Invalid Amount. Please enter a billing amount greater than 0.");
      return;
    }
    setShowPreview(true);
  };

  const handleSaveInvoice = async (): Promise<string | undefined> => {
    if (!selectedProject || isSaved) return;

    const isFencingProject = getProjectDivision(selectedProject) === 'fencing' || currentDivision === 'fencing';
    const prefix = isFencingProject ? 'CVF' : 'CVA';

    // Sequential Invoice Number Logic
    const regex = new RegExp(`^${prefix}-(\\d+)`, 'i');
    const existingNumbers = invoices
      .map(inv => {
        const match = inv.invoiceNumber.match(regex);
        return match ? parseInt(match[1]) : 0;
      })
      .filter(num => !isNaN(num) && num > 0);

    const defaultMin = isFencingProject ? 1000 : 10000;
    const maxNum = existingNumbers.length > 0 ? Math.max(...existingNumbers) : defaultMin;
    const nextNum = maxNum + 1;
    const invNum = `${prefix}-${nextNum}`;

    const result = await onGenerateInvoice({
      projectId: selectedProject.id,
      projectName: selectedProject.name,
      invoiceNumber: invNum,
      amount: invoiceAmount,
      date: new Date().toISOString().split('T')[0],
      status: 'Sent',
      description: invoiceDescription
    });

    if (result === false) {
      return undefined;
    }

    setIsSaved(true);
    setSavedInvoiceNumber(invNum);
    return invNum;
  };

  const handleSaveInvoiceAndDownload = async () => {
    if (!selectedProject || isSaved) return;
    const invNum = await handleSaveInvoice();
    if (invNum) {
      await downloadPDF(invNum);
    }
  };
  const downloadPDF = async (forcedInvNum?: string) => {
    const isDraft = !historicalInvoice && !isSaved && !forcedInvNum;
    const invNumber = forcedInvNum || savedInvoiceNumber || historicalInvoice?.invoiceNumber || (isSaved ? 'REGISTERED' : 'DRAFT');

    setIsGeneratingPDF(true);

    try {
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();
      const project = selectedProject || projects.find(p => p.id === historicalInvoice?.projectId) || { name: 'Unknown Project', client: 'Unknown Client' } as Project;
      const isFencingProject = getProjectDivision(project) === 'fencing' || currentDivision === 'fencing';

      // Calculate invoice sequence number dynamically
      const projectInvoices = invoices
        .filter(inv => inv.projectId === project.id)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      const contractTotal = getProjectContractTotal(project) || invoiceAmount || 1;
      const billingPct = contractTotal > 0 ? Math.round((invoiceAmount / contractTotal) * 100) : 0;
      const pctBadge = billingPct > 0 ? ` (${billingPct}%)` : '';

      let invoiceIndexText = '';
      if (historicalInvoice) {
        const idx = projectInvoices.findIndex(inv => inv.id === historicalInvoice.id);
        const num = idx !== -1 ? idx + 1 : 1;
        invoiceIndexText = num === 1 ? `First Progress Payment${pctBadge}` : (num === 2 ? `Second Progress Payment${pctBadge}` : (num === 3 ? `Third Progress Payment${pctBadge}` : `${num}th Progress Payment${pctBadge}`));
      } else {
        const num = projectInvoices.length + 1;
        invoiceIndexText = num === 1 ? `First Progress Payment${pctBadge}` : (num === 2 ? `Second Progress Payment${pctBadge}` : (num === 3 ? `Third Progress Payment${pctBadge}` : `${num}th Progress Payment${pctBadge}`));
      }

      // --- NEW LOGO HEADER DESIGN ---
      // Logo Text (Navy/Bold)
      doc.setTextColor(10, 25, 47); // #0a192f
      doc.setFontSize(26);
      doc.setFont("helvetica", "bold");
      doc.text("COASTAL VA", 20, 24);

      if (isFencingProject) {
        // Sub-logo Text (Emerald/Uppercase)
        doc.setTextColor(16, 185, 129); // emerald-500
        doc.setFontSize(8);
        doc.setFont("helvetica", "bold");
        doc.text("FENCING", 20, 29);

        // Company info details below logo (Y = 36)
        doc.setTextColor(148, 163, 184); // slate-400
        doc.setFontSize(7.5);
        doc.setFont("helvetica", "bold");
        doc.text("CHESAPEAKE, VIRGINIA", 20, 36);
        doc.text("100% FULLY INSURED", 20, 40);
        doc.text("RESIDENTIAL & COMMERCIAL FENCING", 20, 44);
      } else {
        // Sub-logo Text (Cyan/Uppercase)
        doc.setTextColor(14, 165, 233); // cyan-500
        doc.setFontSize(8);
        doc.setFont("helvetica", "bold");
        doc.text("MARINE CONSTRUCTION", 20, 29);

        // Company info details below logo (Y = 36)
        doc.setTextColor(148, 163, 184); // slate-400
        doc.setFontSize(7.5);
        doc.setFont("helvetica", "bold");
        doc.text("CHESAPEAKE, VIRGINIA", 20, 36);
        doc.text("MARINE CONSTRUCTION", 20, 40);
        doc.text("WWW.COVAMARINECONSTRUCTION.COM", 20, 44);
      }

      // --- INVOICE INFO (Right aligned) ---
      doc.setTextColor(241, 245, 249); // slate-100/200 for watermarked big title
      doc.setFontSize(36);
      doc.setFont("helvetica", "bolditalic");
      doc.text("INVOICE", pageWidth - 20, 26, { align: 'right' });

      doc.setTextColor(148, 163, 184); // slate-400
      doc.setFontSize(8);
      doc.setFont("helvetica", "bold");
      doc.text("INVOICE #", pageWidth - 20, 34, { align: 'right' });

      doc.setTextColor(10, 25, 47); // Navy
      doc.setFontSize(16);
      doc.setFont("helvetica", "bolditalic");
      doc.text(invNumber, pageWidth - 20, 40, { align: 'right' });

      doc.setTextColor(148, 163, 184); // slate-400
      doc.setFontSize(8);
      doc.setFont("helvetica", "bold");
      doc.text("DATE", pageWidth - 20, 48, { align: 'right' });

      doc.setTextColor(51, 65, 85); // slate-700
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      const invoiceDateObj = historicalInvoice?.date 
        ? new Date(historicalInvoice.date.includes('T') ? historicalInvoice.date : `${historicalInvoice.date}T12:00:00`)
        : new Date();
      const dateText = invoiceDateObj.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
      doc.text(dateText, pageWidth - 20, 53, { align: 'right' });

      // --- BILL TO ACCENT SECTION ---
      // Accent block
      if (isFencingProject) {
        doc.setFillColor(16, 185, 129);
      } else {
        doc.setFillColor(14, 165, 233);
      }
      doc.rect(20, 68, 2, 22, 'F');

      doc.setTextColor(148, 163, 184); // slate-400
      doc.setFontSize(8);
      doc.setFont("helvetica", "bold");
      doc.text("BILL TO:", 26, 72);

      doc.setTextColor(10, 25, 47); // Navy
      doc.setFontSize(18);
      doc.setFont("helvetica", "bold");
      doc.text(project.client.toUpperCase(), 26, 80);

      doc.setTextColor(100);
      doc.setFontSize(9);
      doc.setFont("helvetica", "bolditalic");
      doc.text(`Project: ${project.name}`, 26, 86);

      // --- LINE ITEMS TABLE ---
      autoTable(doc, {
        startY: 98,
        head: [['BILLING PHASE', 'WORK DESCRIPTION & SCOPE DETAILS', 'TOTAL']],
        body: [
          [
            invoiceIndexText.toUpperCase(),
            `${invoiceDescription}\n\nInfrastructure installation, marine labor, and material procurement for project "${project.name}".\nProfessional execution adhering to marine engineering safety standards.`, 
            `$${invoiceAmount.toLocaleString()}`
          ]
        ],
        theme: 'plain',
        headStyles: { 
          textColor: [148, 163, 184], 
          fontSize: 8, 
          fontStyle: 'bold', 
          cellPadding: { top: 8, bottom: 8, left: 0, right: 0 },
          lineColor: [15, 23, 42], 
          lineWidth: { bottom: 2 } 
        },
        bodyStyles: {
          cellPadding: { top: 14, bottom: 14, left: 0, right: 0 },
          fontSize: 9.5,
          textColor: [71, 85, 105] // slate-600
        },
        columnStyles: {
          0: { fontStyle: 'bold', textColor: [15, 23, 42], cellWidth: 45 },
          1: { cellWidth: 'auto' },
          2: { halign: 'right', fontStyle: 'bolditalic', textColor: [10, 25, 47], cellWidth: 32, fontSize: 18 }
        },
        margin: { left: 20, right: 20 }
      });

      // --- TOTALS & NOTE ---
      const finalY = (doc as any).lastAutoTable.finalY;
      const cardY = finalY + 12;

      // Note text (Left side)
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(148, 163, 184); // slate-400
      const noteText = isFencingProject
        ? "PLEASE REFERENCE THE INVOICE NUMBER IN YOUR PAYMENT. COASTAL VA FENCING APPRECIATES YOUR BUSINESS."
        : "PLEASE REFERENCE THE INVOICE NUMBER IN YOUR PAYMENT. COASTAL VA APPRECIATES YOUR BUSINESS AND TRUST IN OUR ENGINEERING.";
      const lines = doc.splitTextToSize(noteText, 85);
      doc.text(lines, 20, cardY + 6);

      // Total Due Card (Right side)
      doc.setFillColor(248, 250, 252); // slate-50
      doc.rect(pageWidth - 85, cardY, 65, 22, 'F');
      
      doc.setDrawColor(241, 245, 249); // slate-100 border
      doc.setLineWidth(0.5);
      doc.rect(pageWidth - 85, cardY, 65, 22, 'S');

      doc.setFontSize(8);
      doc.setFont("helvetica", "bold");
      if (isFencingProject) {
        doc.setTextColor(16, 185, 129); // emerald-600
      } else {
        doc.setTextColor(14, 165, 233); // cyan-600
      }
      doc.text("TOTAL DUE", pageWidth - 80, cardY + 9);

      doc.setFontSize(20);
      doc.setFont("helvetica", "bolditalic");
      doc.setTextColor(10, 25, 47); // Navy
      doc.text(`$${invoiceAmount.toLocaleString()}`, pageWidth - 25, cardY + 16, { align: 'right' });

      // --- FOOTER ---
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.setFont("helvetica", "italic");
      const footerY = doc.internal.pageSize.getHeight() - 15;
      const footerMsg = isFencingProject
        ? "Thank you for your business. Please make checks payable to Coastal VA Fencing • 100% Fully Insured."
        : "Thank you for your business. Please make checks payable to Coastal VA Marine Construction.";
      doc.text(footerMsg, pageWidth / 2, footerY, { align: 'center' });

      const pdfName = isFencingProject
        ? `CoastalVA_Fencing_Invoice_${invNumber}.pdf`
        : `CoastalVA_Invoice_${invNumber}.pdf`;
      doc.save(pdfName);
    } catch (error) {
      alert("Error generating PDF.");
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  // Filter logic for the invoice ledger
  const pendingInvoicesList = invoices
    .filter(inv => {
      if (inv.status === 'Paid') return false;
      if (!searchTerm.trim()) return true;
      return (
        inv.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        inv.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase())
      );
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const getDaysPending = (dateStr: string): number => {
    if (!dateStr) return 0;
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`);
    if (isNaN(d.getTime())) return 0;
    return Math.max(0, Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24)));
  };

  // Build Executive Pending Receivables Summary PDF (or combined full-invoice pack)
  const buildPendingReportDoc = (includeFullInvoicePages = false): jsPDF => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'letter', unit: 'mm' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const pendingSum = pendingInvoicesList.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const todayStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    const accent: [number, number, number] = isFencingDivision ? [16, 185, 129] : [14, 165, 233];

    // Header Band
    doc.setFillColor(10, 25, 47);
    doc.rect(0, 0, pageWidth, 28, 'F');
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(0, 28, pageWidth, 1.4, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(
      isFencingDivision ? 'COASTAL VA FENCING — PENDING INVOICES' : 'COASTAL VA MARINE CONSTRUCTION — PENDING INVOICES',
      14,
      13
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(accent[0], accent[1], accent[2]);
    doc.text(
      isFencingDivision
        ? '100% FULLY INSURED  •  ACCOUNTS RECEIVABLE LEDGER'
        : 'VA CLASS A LIC #2705188660  •  100% FULLY LICENSED & INSURED  •  ACCOUNTS RECEIVABLE LEDGER',
      14,
      20
    );

    doc.setTextColor(226, 232, 240);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(todayStr, pageWidth - 14, 13, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(`${pendingInvoicesList.length} Pending Invoice(s)`, pageWidth - 14, 20, { align: 'right' });

    // KPI Summary Cards
    const cardY = 34;
    const cardH = 19;
    const gap = 4;
    const cardW = (pageWidth - 28 - gap * 2) / 3;

    // Card 1: Total Pending Receivables
    doc.setFillColor(10, 25, 47);
    doc.roundedRect(14, cardY, cardW, cardH, 2.2, 2.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(accent[0], accent[1], accent[2]);
    doc.text('TOTAL PENDING RECEIVABLES', 18, cardY + 5.5);
    doc.setFontSize(13.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`$${pendingSum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 18, cardY + 14);

    // Card 2: Pending Count
    const c2X = 14 + cardW + gap;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(c2X, cardY, cardW, cardH, 2.2, 2.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('PENDING INVOICES COUNT', c2X + 4, cardY + 5.5);
    doc.setFontSize(13.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${pendingInvoicesList.length} Invoices`, c2X + 4, cardY + 14);

    // Card 3: Division / Scope
    const c3X = 14 + (cardW + gap) * 2;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(c3X, cardY, cardW, cardH, 2.2, 2.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('REPORT SCOPE', c3X + 4, cardY + 5.5);
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      currentDivision === 'fencing' ? 'Coastal VA Fencing' : currentDivision === 'all' ? 'All Divisions' : 'Marine Construction',
      c3X + 4,
      cardY + 13.5
    );

    // Itemized Pending Table
    const rows = pendingInvoicesList.map((inv, idx) => {
      const proj = projects.find(p => p.id === inv.projectId);
      const clientLabel = proj?.client || '—';
      const age = getDaysPending(inv.date);
      return [
        String(idx + 1),
        inv.invoiceNumber,
        clientLabel,
        inv.projectName,
        inv.date || '—',
        `${age}d`,
        `$${(Number(inv.amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      ];
    });

    autoTable(doc, {
      startY: cardY + cardH + 6,
      margin: { left: 14, right: 14, bottom: 18 },
      head: [['#', 'Invoice #', 'Client', 'Project / Site', 'Date', 'Age', 'Amount Due']],
      body: rows.length > 0 ? rows : [['—', '—', 'No pending invoices found', '—', '—', '—', '$0.00']],
      foot: [[
        '',
        'TOTAL',
        `${pendingInvoicesList.length} Pending Invoice(s)`,
        '',
        '',
        '',
        `$${pendingSum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      ]],
      theme: 'striped',
      headStyles: { fillColor: [10, 25, 47], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', cellPadding: 2.6 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59], cellPadding: 2.4 },
      footStyles: { fillColor: [254, 243, 199], textColor: [120, 53, 15], fontSize: 9, fontStyle: 'bold', cellPadding: 3 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { fontStyle: 'bold', cellWidth: 25 },
        2: { cellWidth: 36 },
        3: { cellWidth: 'auto' },
        4: { halign: 'center', cellWidth: 22 },
        5: { halign: 'center', cellWidth: 13 },
        6: { halign: 'right', fontStyle: 'bold', cellWidth: 28 }
      }
    });

    // Optional Full Individual Invoice Pages (1 full invoice per page)
    if (includeFullInvoicePages && pendingInvoicesList.length > 0) {
      pendingInvoicesList.forEach(inv => {
        doc.addPage('letter', 'portrait');
        const proj = projects.find(p => p.id === inv.projectId) || { id: inv.projectId, name: inv.projectName, client: 'Valued Client', balance: inv.amount, totalAmount: inv.amount } as Project;
        const isFenceProj = getProjectDivision(proj) === 'fencing' || isFencingDivision;

        doc.setTextColor(10, 25, 47);
        doc.setFontSize(24);
        doc.setFont('helvetica', 'bold');
        doc.text('COASTAL VA', 20, 24);

        doc.setTextColor(isFenceProj ? 16 : 14, isFenceProj ? 185 : 165, isFenceProj ? 129 : 233);
        doc.setFontSize(8);
        doc.text(isFenceProj ? 'FENCING' : 'MARINE CONSTRUCTION', 20, 29);

        doc.setTextColor(148, 163, 184);
        doc.setFontSize(7.5);
        doc.text('CHESAPEAKE, VIRGINIA', 20, 36);
        doc.text(isFenceProj ? '100% FULLY INSURED' : 'VA CLASS A LIC #2705188660', 20, 40);

        doc.setTextColor(226, 232, 240);
        doc.setFontSize(34);
        doc.setFont('helvetica', 'bolditalic');
        doc.text('INVOICE', pageWidth - 20, 26, { align: 'right' });

        doc.setTextColor(148, 163, 184);
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.text('INVOICE #', pageWidth - 20, 34, { align: 'right' });
        doc.setTextColor(10, 25, 47);
        doc.setFontSize(15);
        doc.setFont('helvetica', 'bolditalic');
        doc.text(inv.invoiceNumber, pageWidth - 20, 40, { align: 'right' });

        doc.setTextColor(148, 163, 184);
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.text('DATE', pageWidth - 20, 48, { align: 'right' });
        doc.setTextColor(51, 65, 85);
        doc.setFontSize(10);
        doc.text(inv.date || todayStr, pageWidth - 20, 53, { align: 'right' });

        doc.setFillColor(isFenceProj ? 16 : 14, isFenceProj ? 185 : 165, isFenceProj ? 129 : 233);
        doc.rect(20, 66, 2, 20, 'F');
        doc.setTextColor(148, 163, 184);
        doc.setFontSize(8);
        doc.text('BILL TO:', 26, 70);
        doc.setTextColor(10, 25, 47);
        doc.setFontSize(16);
        doc.text((proj.client || 'VALUED CLIENT').toUpperCase(), 26, 78);
        doc.setTextColor(100);
        doc.setFontSize(9);
        doc.setFont('helvetica', 'bolditalic');
        doc.text(`Project: ${inv.projectName}`, 26, 84);

        autoTable(doc, {
          startY: 96,
          head: [['STATUS', 'WORK DESCRIPTION & SCOPE DETAILS', 'AMOUNT DUE']],
          body: [[
            'PENDING PAYMENT',
            inv.description || (isFenceProj ? `Fencing services for "${inv.projectName}".` : `Marine construction services for "${inv.projectName}".`),
            `$${(Number(inv.amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          ]],
          theme: 'plain',
          headStyles: { textColor: [148, 163, 184], fontSize: 8, fontStyle: 'bold', cellPadding: { top: 7, bottom: 7, left: 0, right: 0 }, lineColor: [15, 23, 42], lineWidth: { bottom: 1.5 } },
          bodyStyles: { cellPadding: { top: 12, bottom: 12, left: 0, right: 0 }, fontSize: 9.5, textColor: [71, 85, 105] },
          columnStyles: {
            0: { fontStyle: 'bold', textColor: [180, 83, 9], cellWidth: 38 },
            1: { cellWidth: 'auto' },
            2: { halign: 'right', fontStyle: 'bolditalic', textColor: [10, 25, 47], cellWidth: 36, fontSize: 15 }
          },
          margin: { left: 20, right: 20 }
        });

        const endY = ((doc as any).lastAutoTable?.finalY || 140) + 12;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(pageWidth - 85, endY, 65, 22, 'FD');
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(isFenceProj ? 16 : 14, isFenceProj ? 185 : 165, isFenceProj ? 129 : 233);
        doc.text('TOTAL DUE', pageWidth - 80, endY + 8.5);
        doc.setFontSize(17);
        doc.setFont('helvetica', 'bolditalic');
        doc.setTextColor(10, 25, 47);
        doc.text(`$${(Number(inv.amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, pageWidth - 25, endY + 16.5, { align: 'right' });
      });
    }

    // Footer & Page Numbers across all pages
    const totalPages = doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(148, 163, 184);
      doc.text(
        isFencingDivision
          ? `Coastal VA Fencing  •  100% Fully Insured  •  Page ${p} of ${totalPages}`
          : `Coastal VA Marine Construction  •  VA Class A Lic #2705188660  •  Page ${p} of ${totalPages}`,
        pageWidth / 2,
        pageHeight - 8,
        { align: 'center' }
      );
    }

    return doc;
  };

  // Direct Print Pending Invoices Report (clean print dialog with automatic PDF fallback)
  const handlePrintPendingReport = () => {
    if (pendingInvoicesList.length === 0) {
      alert('No pending invoices to print.');
      return;
    }
    const pendingSum = pendingInvoicesList.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const todayStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    const brandTitle = isFencingDivision ? 'COASTAL VA FENCING' : 'COASTAL VA MARINE CONSTRUCTION';
    const brandSub = isFencingDivision
      ? '100% FULLY INSURED • PENDING ACCOUNTS RECEIVABLE'
      : 'VA CLASS A LIC #2705188660 • 100% FULLY LICENSED & INSURED • PENDING ACCOUNTS RECEIVABLE';
    const accentHex = isFencingDivision ? '#10b981' : '#0ea5e9';

    const tableRowsHtml = pendingInvoicesList
      .map((inv, idx) => {
        const proj = projects.find(p => p.id === inv.projectId);
        const age = getDaysPending(inv.date);
        return `
          <tr>
            <td style="text-align:center;color:#64748b;">${idx + 1}</td>
            <td style="font-weight:800;color:#0a192f;">${inv.invoiceNumber}</td>
            <td style="font-weight:600;color:#1e293b;">${proj?.client || '—'}</td>
            <td style="color:#334155;">${inv.projectName}</td>
            <td style="text-align:center;color:#475569;">${inv.date || '—'}</td>
            <td style="text-align:center;color:${age > 30 ? '#dc2626' : '#64748b'};font-weight:${age > 30 ? '800' : '600'};">${age}d</td>
            <td style="text-align:right;font-weight:800;color:#0a192f;">$${(Number(inv.amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
        `;
      })
      .join('');

    const printWin = window.open('', '_blank', 'width=960,height=780');
    if (!printWin) {
      // Fallback if browser blocks popups -> download PDF directly
      const doc = buildPendingReportDoc(false);
      doc.save(`Pending_Invoices_Report_${new Date().toISOString().split('T')[0]}.pdf`);
      return;
    }

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Pending Invoices Report - ${todayStr}</title>
          <style>
            * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
            body { margin: 0; padding: 24px; color: #0f172a; background: #fff; }
            .header { background: #0a192f; color: #fff; padding: 20px 24px; border-bottom: 4px solid ${accentHex}; border-radius: 10px 10px 0 0; display: flex; justify-content: space-between; align-items: center; }
            .header h1 { margin: 0; font-size: 18px; letter-spacing: 0.04em; }
            .header p { margin: 4px 0 0; font-size: 10px; color: ${accentHex}; font-weight: 700; letter-spacing: 0.08em; }
            .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 16px 0 20px; }
            .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 16px; background: #f8fafc; }
            .kpi.dark { background: #0a192f; color: #fff; border-color: #0a192f; }
            .kpi label { display: block; font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
            .kpi.dark label { color: ${accentHex}; }
            .kpi .val { font-size: 20px; font-weight: 900; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th { background: #0a192f; color: #fff; padding: 10px 8px; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; }
            td { padding: 9px 8px; border-bottom: 1px solid #e2e8f0; }
            tr:nth-child(even) td { background: #f8fafc; }
            tfoot td { background: #fef3c7 !important; color: #78350f !important; font-weight: 900; font-size: 13px; border-top: 2px solid #f59e0b; padding: 12px 8px; }
            .footer { text-align: center; margin-top: 24px; font-size: 10px; color: #94a3b8; }
            @media print {
              body { padding: 0; }
              .no-print { display: none !important; }
              * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1>${brandTitle} — PENDING INVOICES</h1>
              <p>${brandSub}</p>
            </div>
            <div style="text-align:right;font-size:11px;">
              <div style="font-weight:800;">${todayStr}</div>
              <div style="color:#cbd5e1;margin-top:2px;">${pendingInvoicesList.length} Pending Invoice(s)</div>
            </div>
          </div>
          <div class="kpis">
            <div class="kpi dark">
              <label>Total Pending Receivables</label>
              <div class="val">$${pendingSum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            </div>
            <div class="kpi">
              <label>Pending Invoices</label>
              <div class="val">${pendingInvoicesList.length}</div>
            </div>
            <div class="kpi">
              <label>Division</label>
              <div class="val" style="font-size:15px;">${currentDivision === 'fencing' ? 'Coastal VA Fencing' : currentDivision === 'all' ? 'All Divisions' : 'Marine Construction'}</div>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="text-align:center;width:32px;">#</th>
                <th>Invoice #</th>
                <th>Client</th>
                <th>Project / Site</th>
                <th style="text-align:center;">Date</th>
                <th style="text-align:center;">Age</th>
                <th style="text-align:right;">Amount Due</th>
              </tr>
            </thead>
            <tbody>${tableRowsHtml}</tbody>
            <tfoot>
              <tr>
                <td colspan="6">TOTAL PENDING RECEIVABLES (${pendingInvoicesList.length} INVOICES)</td>
                <td style="text-align:right;">$${pendingSum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
            </tfoot>
          </table>
          <div class="footer">${brandTitle} • Generated ${todayStr}</div>
          <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const handleExportPendingPDF = (includeFullInvoices = false) => {
    if (pendingInvoicesList.length === 0) {
      alert('No pending invoices to export.');
      return;
    }
    setIsGeneratingPDF(true);
    setTimeout(() => {
      try {
        const doc = buildPendingReportDoc(includeFullInvoices);
        const dateTag = new Date().toISOString().split('T')[0];
        const prefix = isFencingDivision ? 'CoastalVA_Fencing' : 'CoastalVA_Marine';
        doc.save(
          includeFullInvoices
            ? `${prefix}_All_Pending_Invoices_Pack_${dateTag}.pdf`
            : `${prefix}_Pending_Invoices_Report_${dateTag}.pdf`
        );
      } catch (err) {
        console.error('Error generating pending report PDF:', err);
        alert('Error generating Pending Invoices PDF.');
      } finally {
        setIsGeneratingPDF(false);
      }
    }, 30);
  };

  const filteredInvoices = invoices.filter(inv => {
    const matchesSearch = inv.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesTab = activeTab === 'All' ||
      (activeTab === 'Pending' && inv.status !== 'Paid') ||
      (activeTab === 'Paid' && inv.status === 'Paid');
    return matchesSearch && matchesTab;
  }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // RENDER LEDGER VIEW
  if (!selectedProject && !historicalInvoice && !showPreview) {
    const pendingTotal = invoices.filter(i => i.status !== 'Paid').reduce((sum, i) => sum + i.amount, 0);

    return (
      <div className="space-y-8 animate-in fade-in duration-500">
        <div className="bg-white p-5 md:p-8 rounded-[2rem] md:rounded-[2.5rem] shadow-sm border border-slate-100 flex flex-col gap-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-5">
              <div className="bg-blue-50 p-4 rounded-2xl text-blue-600"><FileText className="w-8 h-8" /></div>
              <div>
                <h2 className="text-2xl font-black text-[#0a192f] uppercase tracking-tighter leading-none italic">Invoices Ledger</h2>
                <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mt-1">Pending Receivables: <span className="text-amber-600 font-black">${pendingTotal.toLocaleString()}</span></p>
              </div>
            </div>

            {/* Print / Export All Pending Invoices Controls */}
            {pendingInvoicesList.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintPendingReport}
                  className="bg-[#0a192f] hover:bg-slate-800 active:scale-95 text-white px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 shadow-md transition-all cursor-pointer"
                  title="Print complete Pending Invoices summary list"
                >
                  <Printer className="w-4 h-4 text-cyan-400" />
                  <span>Print Pending ({pendingInvoicesList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPendingPDF(false)}
                  disabled={isGeneratingPDF}
                  className="bg-amber-50 hover:bg-amber-100 active:scale-95 disabled:opacity-50 text-amber-800 border border-amber-200 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Download Pending Invoices Summary Report as PDF"
                >
                  {isGeneratingPDF ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5 text-amber-600" />}
                  <span>Pending List PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPendingPDF(true)}
                  disabled={isGeneratingPDF}
                  className="bg-cyan-50 hover:bg-cyan-100 active:scale-95 disabled:opacity-50 text-cyan-800 border border-cyan-200 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Download 1 combined PDF with summary + every single pending invoice on its own full page"
                >
                  <FileText className="w-3.5 h-3.5 text-cyan-600" />
                  <span>All Full Invoices PDF</span>
                </button>
              </div>
            )}
          </div>
          <div className="flex bg-slate-100 p-1.5 rounded-2xl self-start">
            {(['Pending', 'Paid', 'All'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 md:px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === tab ? 'bg-white text-[#0a192f] shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white p-6 rounded-[2.5rem] shadow-sm border border-slate-100 flex items-center gap-4">
          <Search className="text-slate-300 w-5 h-5 ml-4" />
          <input
            type="text"
            placeholder="Search by invoice number or project name..."
            className="flex-1 bg-transparent border-none outline-none font-bold text-slate-700 placeholder:text-slate-300"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="bg-white rounded-[2rem] md:rounded-[3rem] shadow-sm border border-slate-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left" style={{ minWidth: 600 }}>
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Invoice</th>
                  <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Project Name</th>
                  <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Date</th>
                  <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                  <th className="px-10 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Amount</th>
                  <th className="px-10 py-6"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredInvoices.length > 0 ? filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/50 transition-colors group">
                    <td className="px-10 py-8 font-black text-[#0a192f] italic tracking-tight">{inv.invoiceNumber}</td>
                    <td className="px-10 py-8">
                      <p className="font-bold text-slate-700 uppercase text-xs">{inv.projectName}</p>
                    </td>
                    <td className="px-10 py-8 text-center text-sm font-bold text-slate-500">{inv.date}</td>
                    <td className="px-10 py-8">
                      <span className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest flex items-center gap-2 w-fit ${inv.status === 'Paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {inv.status === 'Paid' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                        {inv.status === 'Paid' ? 'Paid' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-10 py-8 text-right font-black text-[#0a192f] text-xl tracking-tighter">${inv.amount.toLocaleString()}</td>
                    <td className="px-10 py-8 text-right">
                      <div className="flex justify-end items-center gap-2">
                        <button 
                          onClick={() => setHistoricalInvoice(inv)} 
                          title="View / Print Invoice"
                          className="p-3 bg-white border border-slate-200/80 rounded-xl shadow-sm text-slate-500 hover:text-cyan-600 hover:border-cyan-300 hover:bg-cyan-50/50 transition-all cursor-pointer"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        {inv.status !== 'Paid' && (
                          <button
                            onClick={() => onAddPayment(inv.projectId, inv.id)}
                            className="bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest shadow-lg shadow-cyan-600/20 transition-all cursor-pointer whitespace-nowrap"
                          >
                            Receive Payment
                          </button>
                        )}
                        {onDeleteInvoice && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteInvoice(inv.id);
                            }}
                            title="Delete Invoice"
                            className="p-3 bg-white border border-slate-200/80 rounded-xl shadow-sm text-slate-400 hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50 transition-all cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={6} className="py-32 text-center text-slate-300 uppercase tracking-widest font-black text-sm">No {activeTab.toLowerCase()} records found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // RENDER PREVIEW / CREATION VIEW
  if (showPreview && (selectedProject || historicalInvoice)) {
    const currentProject = selectedProject || projects.find(p => p.id === historicalInvoice?.projectId);
    const isFencingProject = getProjectDivision(currentProject) === 'fencing' || currentDivision === 'fencing';

    // Calculate invoice sequence number dynamically
    const projectInvoices = invoices
      .filter(inv => inv.projectId === currentProject?.id)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const contractTotal = getProjectContractTotal(currentProject) || invoiceAmount || 1;
    const billingPct = contractTotal > 0 ? Math.round((invoiceAmount / contractTotal) * 100) : 0;
    const pctBadge = billingPct > 0 ? ` (${billingPct}%)` : '';

    let invoiceIndexText = '';
    if (historicalInvoice) {
      const idx = projectInvoices.findIndex(inv => inv.id === historicalInvoice.id);
      const num = idx !== -1 ? idx + 1 : 1;
      invoiceIndexText = num === 1 ? `First Progress Payment${pctBadge}` : (num === 2 ? `Second Progress Payment${pctBadge}` : (num === 3 ? `Third Progress Payment${pctBadge}` : `${num}th Progress Payment${pctBadge}`));
    } else {
      const num = projectInvoices.length + 1;
      invoiceIndexText = num === 1 ? `First Progress Payment${pctBadge}` : (num === 2 ? `Second Progress Payment${pctBadge}` : (num === 3 ? `Third Progress Payment${pctBadge}` : `${num}th Progress Payment${pctBadge}`));
    }

    return (
      <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in duration-300">
        <div className="flex justify-between items-center print:hidden bg-white p-5 rounded-[2rem] shadow-sm border border-slate-100">
          <button onClick={() => { loadedProjectIdRef.current = null; loadedInvoiceIdRef.current = null; setShowPreview(false); if (historicalInvoice && !initialProject) setHistoricalInvoice(null); if (onClose) onClose(); }} className="flex items-center gap-2 text-slate-400 font-black uppercase text-[10px] hover:text-[#0a192f] transition-all"><ArrowLeft className="w-4 h-4" /> Back</button>
          <div className="flex items-center gap-3">
            {historicalInvoice && onDeleteInvoice && (
              <button
                type="button"
                onClick={() => {
                  onDeleteInvoice(historicalInvoice.id);
                  loadedProjectIdRef.current = null;
                  loadedInvoiceIdRef.current = null;
                  setShowPreview(false);
                  setHistoricalInvoice(null);
                  if (onClose) onClose();
                }}
                className="flex items-center gap-2 px-5 py-3 bg-rose-50 border border-rose-200 text-rose-600 rounded-2xl font-black text-[10px] uppercase hover:bg-rose-100 transition-all cursor-pointer shadow-sm"
              >
                <Trash2 className="w-4 h-4" /> Delete Invoice
              </button>
            )}
            <button onClick={() => window.print()} className="flex items-center gap-2 px-6 py-3 bg-slate-100 rounded-2xl font-black text-[10px] uppercase hover:bg-slate-200 transition-all cursor-pointer"><Printer className="w-4 h-4" /> Print</button>
            <button onClick={() => downloadPDF()} disabled={isGeneratingPDF} className="flex items-center gap-2 px-6 py-3 bg-[#0a192f] text-white rounded-2xl font-black text-[10px] uppercase hover:bg-slate-800 disabled:opacity-50 shadow-xl shadow-slate-900/10 cursor-pointer">
              {isGeneratingPDF ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} {isSaved ? 'Export PDF' : 'Save & Export PDF'}
            </button>
          </div>
        </div>

        <div ref={invoiceRef} className="bg-white p-16 rounded-sm shadow-xl border min-h-[1056px] relative overflow-hidden font-sans text-slate-900 mx-auto" style={{ width: '8.5in' }}>
          <div className="absolute top-0 left-0 w-full h-5 bg-[#0a192f]"></div>
          <div className="flex justify-between items-start mb-16 mt-10">
            <div>
              <div className="mb-6">
                <h1 className="text-4xl font-black text-[#0a192f] italic uppercase tracking-tighter leading-none">COASTAL VA</h1>
                <p className={`text-[10px] font-black uppercase tracking-widest mt-1 ${isFencingProject ? 'text-emerald-600' : 'text-cyan-600'}`}>
                  {isFencingProject ? 'Fencing' : 'Marine Construction'}
                </p>
              </div>
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-widest leading-relaxed">
                Chesapeake, Virginia<br />
                {isFencingProject ? '100% Fully Insured' : 'Marine Construction'}<br />
                {isFencingProject ? 'Residential & Commercial Fencing' : 'www.covamarineconstruction.com'}
              </div>
            </div>
            <div className="text-right">
              <h2 className="text-6xl font-black text-slate-100 uppercase italic tracking-tighter mb-4">INVOICE</h2>
              <p className="text-[10px] font-black uppercase text-slate-400">Invoice #</p>
              <p className="text-2xl font-black text-[#0a192f] italic">{historicalInvoice?.invoiceNumber || savedInvoiceNumber || (isSaved ? 'REGISTERED' : 'DRAFT')}</p>
              <p className="text-[10px] font-black uppercase text-slate-400 pt-3">Date</p>
              <p className="text-sm font-bold">
                {historicalInvoice?.date 
                  ? new Date(historicalInvoice.date.includes('T') ? historicalInvoice.date : `${historicalInvoice.date}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
                  : new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            </div>
          </div>

          <div className={`border-l-8 pl-8 py-2 mb-20 ${isFencingProject ? 'border-emerald-500' : 'border-cyan-500'}`}>
            <h3 className="text-[10px] font-black text-slate-400 uppercase mb-4 tracking-widest">Bill To:</h3>
            <p className="text-3xl font-black text-[#0a192f] uppercase leading-tight">{currentProject?.client}</p>
            <p className="text-xs font-bold text-slate-500 mt-2 italic">Project: {currentProject?.name}</p>
          </div>

          <table className="w-full mb-24 text-xs">
            <thead>
              <tr className="border-b-4 border-slate-900">
                <th className="text-left py-6 text-[10px] font-black uppercase tracking-widest text-slate-400 w-1/4">Billing Phase</th>
                <th className="text-left py-6 text-[10px] font-black uppercase tracking-widest text-slate-400 w-1/2">Work Description & Scope Details</th>
                <th className="text-right py-6 text-[10px] font-black uppercase tracking-widest text-slate-400 w-1/4">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-14 font-black text-slate-900 uppercase align-top">{invoiceIndexText}</td>
                <td className="py-14 pr-12 align-top text-slate-600">
                  <p className="font-bold text-slate-900 text-sm whitespace-pre-line mb-3">
                    {invoiceDescription}
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {isFencingProject
                      ? `Professional fencing installation, site cleanup, and material procurement for project "${currentProject?.name}". All work executed to the highest quality standards.`
                      : `Infrastructure installation, marine labor, and material procurement for project "${currentProject?.name}". Professional execution adhering to marine engineering safety standards.`}
                  </p>
                </td>
                <td className="py-14 text-right align-top">
                  <span className="text-3xl font-black italic text-[#0a192f] tracking-tighter">${invoiceAmount.toLocaleString()}</span>
                </td>
              </tr>
            </tbody>
          </table>

          <div className="flex justify-between items-end mt-auto pt-24 border-t border-slate-50">
            <div className="max-w-xs">
              <p className="text-[10px] text-slate-400 leading-relaxed uppercase font-bold">
                {isFencingProject
                  ? "Please reference the invoice number in your payment. Coastal VA Fencing appreciates your business."
                  : "Please reference the invoice number in your payment. Coastal VA appreciates your business and trust in our engineering."}
              </p>
            </div>
            <div className="w-80 bg-slate-50 p-8 rounded-[2.5rem] border-2 border-slate-100 flex flex-col gap-2">
              <div className="flex justify-between items-center">
                <span className={`text-xs font-black uppercase ${isFencingProject ? 'text-emerald-600' : 'text-cyan-600'}`}>Total Due</span>
                <span className="text-4xl font-black text-[#0a192f] italic tracking-tighter leading-none">${invoiceAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase pt-2 border-t border-slate-200">
                <span>Remaining Pending:</span>
                <span className="text-slate-700 font-black">${Math.max(0, (currentProject?.balance || 0) - invoiceAmount).toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>

        {!isSaved && (
          <div className="pb-20 print:hidden">
            <button
              onClick={handleSaveInvoiceAndDownload}
              className="w-full bg-cyan-600 text-white py-7 rounded-[2.5rem] font-black uppercase text-sm shadow-2xl hover:bg-cyan-500 transition-all flex items-center justify-center gap-3 shadow-cyan-600/20 active:scale-95"
            >
              <Save className="w-6 h-6" /> Save Invoice & Register Debt
            </button>
          </div>
        )}

        {isSaved && !initialInvoice && (
          <div className="pb-20 print:hidden flex flex-col items-center justify-center gap-3 bg-emerald-50 p-8 rounded-[2rem] border-2 border-emerald-100">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
              <p className="font-black text-emerald-700 uppercase text-xs tracking-widest">Invoice registered in ledger</p>
            </div>
            <p className="text-[10px] text-emerald-600 font-bold uppercase">Status: Pending Payment</p>
          </div>
        )}
      </div>
    );
  }

  // RENDER CREATION FORM
  const totalContractVal = getProjectContractTotal(selectedProject);
  const currentPctNum = totalContractVal > 0 ? (invoiceAmount / totalContractVal) * 100 : 0;
  const currentRemainingBal = Math.max(0, (selectedProject?.balance || 0) - invoiceAmount);
  const currentRemPctNum = totalContractVal > 0 ? (currentRemainingBal / totalContractVal) * 100 : 0;

  const currentProjectInvoices = selectedProject
    ? invoices.filter(inv => inv.projectId === selectedProject.id)
    : [];
  const paymentNumber = currentProjectInvoices.length + 1;
  const isFirstPayment = paymentNumber === 1;

  return (
    <div className="max-w-xl mx-auto pt-8 animate-in fade-in duration-500">
      <div className="bg-white rounded-[3.5rem] shadow-2xl border overflow-hidden ring-8 ring-white">
        {/* Header */}
        <div className="p-10 md:p-12 bg-[#0a192f] text-white flex justify-between items-center">
          <div>
            <h2 className="text-3xl font-black uppercase italic leading-none tracking-tighter">Draft Invoice</h2>
            <p className="text-cyan-400 text-[10px] font-black tracking-widest uppercase mt-3">{selectedProject?.name || 'Creation Tool'}</p>
          </div>
          <button onClick={() => { loadedProjectIdRef.current = null; loadedInvoiceIdRef.current = null; onClose?.(); }} className="text-white/20 hover:text-white transition-colors"><X className="w-8 h-8" /></button>
        </div>

        <form onSubmit={handlePreview} className="p-8 md:p-12 space-y-8">
          {/* Financial Overview Card */}
          <div className="p-6 bg-cyan-50/70 rounded-3xl border-2 border-cyan-100 flex flex-col gap-3">
            <div className="flex justify-between items-center">
              <div>
                <span className="text-[10px] font-black uppercase text-cyan-800 tracking-widest block">Available Balance</span>
                <span className="text-xs text-slate-500 font-medium">Pending to collect</span>
              </div>
              <span className="text-3xl font-black font-mono text-[#0a192f] italic">
                ${(selectedProject?.balance || 0).toLocaleString()}
              </span>
            </div>
            
            <div className="pt-3 border-t border-cyan-200/70 flex justify-between items-center text-xs">
              <span className="text-slate-500 font-bold uppercase text-[10px] tracking-wider">Total Contract Value:</span>
              <span className="font-black text-slate-800 font-mono text-sm">
                ${totalContractVal.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Billing Amount & Percentage Section */}
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <label className="text-[10px] font-black uppercase text-slate-400 ml-1 tracking-widest">
                Billing Amount & Draw Percentage
              </label>
              <span className="text-[9px] font-black text-cyan-700 bg-cyan-100/80 px-2.5 py-1 rounded-full uppercase tracking-wider">
                {isFirstPayment ? '★ First Payment (Draw 1)' : `Payment #${paymentNumber} (Draw ${paymentNumber})`}
              </span>
            </div>

            {/* Quick Draw / Percentage Buttons */}
            <div className="grid grid-cols-4 gap-2">
              {[25, 33.3, 50, 100].map(pct => {
                const isSelected = Math.abs(currentPctNum - pct) < 0.2;
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handleQuickPercent(pct)}
                    className={`py-2 px-1 text-center rounded-xl text-xs font-black transition-all border ${
                      isSelected
                        ? 'bg-[#0a192f] text-cyan-400 border-[#0a192f] shadow-md shadow-slate-900/10'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {pct === 100 ? '100% (Full)' : `${pct}%`}
                  </button>
                );
              })}
            </div>

            {/* Dual Inputs: Amount ($) and Percentage (%) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Dollar Amount Input */}
              <div className="relative">
                <span className="text-[9px] font-black uppercase text-slate-400 absolute left-5 top-2.5 tracking-wider">Amount ($)</span>
                <span className="absolute left-5 top-8 text-cyan-600 text-2xl font-black italic">$</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  autoFocus
                  className="w-full pl-11 pr-4 pt-7 pb-2.5 bg-slate-50 rounded-2xl border-2 border-slate-200 focus:border-cyan-400 outline-none text-2xl font-black italic text-[#0a192f] shadow-inner"
                  value={invoiceAmount || ''}
                  onChange={e => handleAmountChange(parseFloat(e.target.value) || 0)}
                />
              </div>

              {/* Percentage (%) Input - Directly editable by user */}
              <div className="relative">
                <span className="text-[9px] font-black uppercase text-slate-400 absolute left-5 top-2.5 tracking-wider">Percentage (%)</span>
                <span className="absolute left-5 top-8 text-cyan-600 text-2xl font-black italic">%</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  placeholder="0.0"
                  className="w-full pl-12 pr-4 pt-7 pb-2.5 bg-slate-50 rounded-2xl border-2 border-slate-200 focus:border-cyan-400 outline-none text-2xl font-black italic text-[#0a192f] shadow-inner"
                  value={invoicePercentInput}
                  onChange={e => handlePercentChange(e.target.value)}
                />
              </div>
            </div>

            {/* Real-time Calculation Breakdown Pill */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col gap-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-bold">This Invoice:</span>
                <span className="font-black text-[#0a192f] font-mono">
                  {formatPctStr(currentPctNum)} (${(invoiceAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-200/60">
                <span className="text-slate-500 font-bold">Remaining Pending to Collect:</span>
                <span className={`font-black font-mono ${currentRemainingBal <= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {formatPctStr(currentRemPctNum)} (${currentRemainingBal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                </span>
              </div>
            </div>
          </div>

          {/* Scope Details Section */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-[10px] font-black uppercase text-slate-400 ml-1 tracking-widest">
                Detailed Invoice Description / Scope Details *
              </label>
              <button
                type="button"
                onClick={() => {
                  if (selectedProject) {
                    setInvoiceDescription(buildScopeDescription(selectedProject, invoiceAmount, invoices, workNote));
                  }
                }}
                className="text-[10px] font-black text-cyan-600 hover:text-cyan-700 uppercase flex items-center gap-1 transition-colors"
                title="Reset or recalculate description with current amount and percentage"
              >
                <RotateCcw className="w-3 h-3" /> Auto-Generate
              </button>
            </div>

            {/* Milestone / Work note customization */}
            <div>
              <input
                type="text"
                placeholder="Custom work note (e.g. Deposit for materials, Framing complete)..."
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:border-cyan-400 outline-none text-xs font-bold text-slate-700 shadow-inner"
                value={workNote}
                onChange={e => handleWorkNoteChange(e.target.value)}
              />
            </div>

            <textarea
              rows={4}
              required
              className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:border-cyan-400 outline-none text-xs font-bold text-slate-700 shadow-inner resize-none font-mono leading-relaxed"
              placeholder="Describe what work this invoice covers..."
              value={invoiceDescription}
              onChange={e => setInvoiceDescription(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="w-full py-6 bg-cyan-600 text-white rounded-[2rem] font-black uppercase text-xs shadow-2xl hover:bg-cyan-500 transition-all active:scale-95 shadow-cyan-600/20 flex items-center justify-center gap-2"
          >
            <FileText className="w-4 h-4" /> Preview Invoice Document
          </button>
        </form>
      </div>
    </div>
  );
};

export default InvoiceView;
