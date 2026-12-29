import React, { useState, useEffect, useRef } from 'react';
import { Bot, FileText, FileCheck, Loader2, Settings, Plus, Trash2, Check, Layers, MessageSquare, Edit3, X, RotateCcw, DollarSign, Save, Sparkles, Camera, ImagePlus, ShieldCheck, Award, Anchor, FolderOpen, Search, ArrowRight, CheckCircle2, Clock, Link2, Bold, Heading, Eye } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { PricingItem, DEFAULT_CATALOG, getDefaultCatalog, calculateInteractivePrice } from '../utils/pricingCalculator';
import { supabase } from '../src/supabaseClient';
import { Project, getProjectDivision } from '../types';
import {
    SavedProposalSummary,
    SavedProposalFull,
    SavedProposalStatus,
    listSavedProposals,
    loadSavedProposalById,
    readLocalProposalById,
    saveProposalRecord,
    deleteProposalRecord,
    generateProposalNumber
} from '../utils/savedProposals';

const DEFAULT_PROJECT_TYPES = ["Pier / Dock", "Floating Dock", "Bulkhead", "Boat Lift", "Rip-Rap / Erosion Control", "Fence", "Other / Custom Project"];

interface ExclusionItem {
    id: string;
    text: string;
    enabled: boolean;
}

const getDefaultExclusionsForDivision = (div: 'marine' | 'fencing'): ExclusionItem[] =>
    div === 'fencing'
        ? [
            { id: 'ex_f_1', text: 'Permits, Property Surveys, and HOA Approvals', enabled: true },
            { id: 'ex_f_2', text: 'Underground Utilities and Obstructions', enabled: true },
            { id: 'ex_f_3', text: 'Site Preparation and Landscaping', enabled: true },
            { id: 'ex_f_4', text: 'Existing Fence Removal and Disposal', enabled: true },
            { id: 'ex_f_5', text: 'Unforeseen Site Conditions and Additional Work', enabled: true }
        ]
        : [
            { id: 'ex_m_1', text: 'Permits, regulatory filings, and engineering drawings (unless specifically noted)', enabled: true },
            { id: 'ex_m_2', text: 'Geotechnical soil testing or environmental surveys', enabled: true },
            { id: 'ex_m_3', text: 'Hidden subsurface or underwater obstructions', enabled: true },
            { id: 'ex_m_4', text: 'Electrical service connection / high-voltage utility tie-ins beyond specified scope', enabled: true }
        ];

const parseExclusionsFromScope = (scope: string): ExclusionItem[] | null => {
    const match = scope.match(/(?:^|\n)\s*\*{0,2}(?:STANDARD|PROJECT)\s+EXCLUSIONS:\*{0,2}\s*\n([\s\S]*)$/i);
    if (!match) return null;
    const lines = match[1]
        .split('\n')
        .map(l => l.replace(/^[-•*\d.)\s]+/, '').replace(/\*\*/g, '').trim())
        .filter(l => l.length > 0 && !/^PAYMENT TERMS:/i.test(l));
    if (lines.length === 0) return null;
    return lines.map((text, idx) => ({
        id: `ex_parsed_${idx}_${Date.now()}`,
        text,
        enabled: true
    }));
};

const applyExclusionsToScopeText = (scope: string, items: ExclusionItem[]): string => {
    const active = items.filter(e => e.enabled && e.text.trim().length > 0);
    const exclRegex = /\n*\s*\*{0,2}(?:STANDARD|PROJECT)\s+EXCLUSIONS:\*{0,2}\s*\n[\s\S]*$/i;
    const baseScope = scope.replace(exclRegex, '').trimEnd();
    if (active.length === 0) return baseScope;
    const block = `STANDARD EXCLUSIONS:\n${active.map(e => `- ${e.text.trim()}`).join('\n')}`;
    return baseScope ? `${baseScope}\n\n${block}` : block;
};

const formatUSD = (val: number, forceDecimals = false): string => {
    const n = Number(val) || 0;
    return n.toLocaleString(
        'en-US',
        forceDecimals
            ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
            : { minimumFractionDigits: 0, maximumFractionDigits: 2 }
    );
};

const formatEditableCurrency = (rawStr: string): { display: string; numeric: number } => {
    const cleaned = rawStr.replace(/[^0-9.]/g, '');
    if (!cleaned) return { display: '', numeric: 0 };
    const parts = cleaned.split('.');
    const intPart = parts[0] || '';
    const hasDot = parts.length > 1;
    const decPart = hasDot ? parts.slice(1).join('').slice(0, 2) : '';
    const formattedInt = intPart ? parseInt(intPart, 10).toLocaleString('en-US') : '0';
    const display = hasDot ? `${formattedInt}.${decPart}` : formattedInt;
    const numeric = parseFloat(hasDot ? `${intPart || '0'}.${decPart}` : (intPart || '0')) || 0;
    return { display, numeric };
};

interface AttachedPhoto {
    id: string;
    dataUrl: string;
    name: string;
    caption: string;
}

interface QuoteSection {
    id: string;
    type: string;
    dimensions: string;
    selectedItems: string[];
    deckingType?: string;
    description?: string;
    price: number;
    customMaterialPrice?: number;
    customLaborPrice?: number;
}

export interface LinkedProjectContext {
    id: string;
    clientName: string;
    address: string;
    projectType?: string;
    division: 'marine' | 'fencing';
}

export interface CADProposalImportPayload {
    nonce: number;
    projectTitle: string;
    sections: QuoteSection[];
    aiSpecialNotes: string;
    estimatedTotal: number;
    sketchPhotoUrl?: string;
}

export interface ChangeOrderContext {
    nextCoNumber: string;
    originalContractAmount: number;
    approvedCOsTotal: number;
    editingCO?: {
        id: string;
        number: string;
        title?: string;
        description: string;
        scopeOfWork?: string;
        sections?: QuoteSection[];
        price: number;
        additionalDays: number;
        status: 'Pending' | 'Approved' | 'Declined';
        division?: 'marine' | 'fencing';
    } | null;
}

export interface SavedChangeOrderDraft {
    id?: string;
    number: string;
    title: string;
    description: string;
    scopeOfWork: string;
    sections: QuoteSection[];
    price: number;
    additionalDays: number;
    division: 'marine' | 'fencing';
}

interface QuoteGeneratorProps {
    activeDivision?: 'marine' | 'fencing' | 'all';
    onDivisionChange?: (division: 'marine' | 'fencing') => void;
    embeddedMode?: boolean;
    linkedProject?: LinkedProjectContext | null;
    allProjects?: Project[];
    initialProposalId?: string | null;
    fallbackProposal?: Partial<SavedProposalFull> | null;
    openRequestNonce?: number;
    cadImportPayload?: CADProposalImportPayload | null;
    changeOrderContext?: ChangeOrderContext | null;
    onSaveChangeOrder?: (draft: SavedChangeOrderDraft) => Promise<void> | void;
    onProposalSaved?: (saved: SavedProposalFull) => Promise<void> | void;
    onConvertToContract?: (saved: SavedProposalFull) => Promise<void> | void;
}

const mapProjectTypeToEstimatorType = (rawType?: string, division?: 'marine' | 'fencing'): string => {
    if (division === 'fencing') return 'Fence';
    const lower = (rawType || '').toLowerCase();
    if (lower.includes('fence')) return 'Fence';
    if (lower.includes('bulkhead') || lower.includes('seawall') || lower.includes('retaining')) return 'Bulkhead';
    if (lower.includes('lift')) return 'Boat Lift';
    if (lower.includes('rip')) return 'Rip-Rap / Erosion Control';
    if (lower.includes('floating')) return 'Floating Dock';
    return DEFAULT_PROJECT_TYPES[0];
};

const QuoteGenerator: React.FC<QuoteGeneratorProps> = ({
    activeDivision,
    onDivisionChange,
    embeddedMode = false,
    linkedProject = null,
    allProjects = [],
    initialProposalId = null,
    fallbackProposal = null,
    openRequestNonce = 0,
    cadImportPayload = null,
    changeOrderContext = null,
    onSaveChangeOrder,
    onProposalSaved,
    onConvertToContract
}) => {
    const isChangeOrderMode = Boolean(changeOrderContext);
    const [apiKey, setApiKey] = useState(localStorage.getItem('openai_api_key') || '');
    const [showSettings, setShowSettings] = useState(false);

    // Dynamic Division State (Marine vs Fencing - synced with system or linked project)
    const [selectedDivision, setSelectedDivision] = useState<'marine' | 'fencing'>(() => {
        if (linkedProject?.division) return linkedProject.division;
        return activeDivision === 'fencing' ? 'fencing' : 'marine';
    });

    // Document Type: Proposal vs Contract (applies to active division)
    const [docType, setDocType] = useState<'proposal' | 'contract'>('proposal');

    // Dynamic Project Types State
    const [projectTypes, setProjectTypes] = useState<string[]>(() => {
        try {
            const saved = localStorage.getItem('cva_project_types');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
        } catch (e) {
            console.error('Error loading project types:', e);
        }
        return DEFAULT_PROJECT_TYPES;
    });

    const [showNewTypeModal, setShowNewTypeModal] = useState(false);
    const [newTypeName, setNewTypeName] = useState('');

    // Dynamic Pricing & Materials Catalog State
    const [catalog, setCatalog] = useState<Record<string, PricingItem[]>>(() => {
        try {
            const saved = localStorage.getItem('cva_pricing_catalog');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
                    return parsed;
                }
            }
        } catch (e) {
            console.error('Error loading local catalog:', e);
        }
        return getDefaultCatalog();
    });

    const [showCatalogModal, setShowCatalogModal] = useState(false);
    const [catalogActiveType, setCatalogActiveType] = useState<string>("Bulkhead");
    const [catalogSaveSuccess, setCatalogSaveSuccess] = useState(false);
    const [isSavingCatalog, setIsSavingCatalog] = useState(false);

    // New item form state
    const [newItemLabel, setNewItemLabel] = useState('');
    const [newItemPrice, setNewItemPrice] = useState('');
    const [newItemUnit, setNewItemUnit] = useState('lf');
    const [newItemCategory, setNewItemCategory] = useState<'material' | 'labor' | 'fee' | 'decking'>('material');
    const [newItemIsDefault, setNewItemIsDefault] = useState(false);

    const [clientName, setClientName] = useState(linkedProject?.clientName || '');
    const [clientAddress, setClientAddress] = useState(linkedProject?.address || '');
    const [projectTitle, setProjectTitle] = useState('');

    const [sections, setSections] = useState<QuoteSection[]>([]);
    const [currentType, setCurrentType] = useState(() =>
        linkedProject
            ? mapProjectTypeToEstimatorType(linkedProject.projectType, linkedProject.division)
            : activeDivision === 'fencing'
                ? 'Fence'
                : DEFAULT_PROJECT_TYPES[0]
    );
    const [currentDimensions, setCurrentDimensions] = useState('');
    const [currentSelectedItems, setCurrentSelectedItems] = useState<string[]>([]);
    const [currentDescription, setCurrentDescription] = useState('');
    const [customMaterialPrice, setCustomMaterialPrice] = useState('');
    const [customLaborPrice, setCustomLaborPrice] = useState('');

    const [otherWorkCost, setOtherWorkCost] = useState('');
    const [otherWorkDescription, setOtherWorkDescription] = useState('');

    const [isGenerating, setIsGenerating] = useState(false);
    const [isPolishing, setIsPolishing] = useState(false);
    const [aiTone, setAiTone] = useState<'executive' | 'engineering' | 'concise'>('executive');
    const [aiSpecialNotes, setAiSpecialNotes] = useState('');
    const [exclusionItems, setExclusionItems] = useState<ExclusionItem[]>(() =>
        getDefaultExclusionsForDivision(linkedProject?.division || (activeDivision === 'fencing' ? 'fencing' : 'marine'))
    );
    const [showExclusionsEditor, setShowExclusionsEditor] = useState(false);
    const [newExclusionText, setNewExclusionText] = useState('');
    const [scopeOfWork, setScopeOfWork] = useState('');
    const [aiEstimatedTotal, setAiEstimatedTotal] = useState<number>(0);
    const [finalPriceInput, setFinalPriceInput] = useState<string>('');
    const [downPaymentEnabled, setDownPaymentEnabled] = useState<boolean>(false);
    const [downPaymentPercent, setDownPaymentPercent] = useState<number>(10);
    const [coAdditionalDays, setCoAdditionalDays] = useState<number>(0);
    const [errorMsg, setErrorMsg] = useState('');

    // Keep formatted Final Price text box (with commas, e.g. 11,814) synced whenever aiEstimatedTotal changes programmatically
    useEffect(() => {
        const parsedCurrent = parseFloat(finalPriceInput.replace(/,/g, '')) || 0;
        if (Math.abs(parsedCurrent - aiEstimatedTotal) > 0.001 || (aiEstimatedTotal > 0 && !finalPriceInput)) {
            setFinalPriceInput(aiEstimatedTotal > 0 ? formatUSD(aiEstimatedTotal) : '');
        }
    }, [aiEstimatedTotal]);

    // Manual mode: user types scope directly without AI
    const [manualMode, setManualMode] = useState(false);
    const [showProjectSummary, setShowProjectSummary] = useState(true);
    const [scopePreviewMode, setScopePreviewMode] = useState(false);
    const scopeTextareaRef = useRef<HTMLTextAreaElement | null>(null);

    // Attached Photos State
    const [attachedPhotos, setAttachedPhotos] = useState<AttachedPhoto[]>([]);
    const [isProcessingPhotos, setIsProcessingPhotos] = useState(false);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    // Saved Proposals / Cloud Persistence State
    const [activeProposalId, setActiveProposalId] = useState<string | null>(initialProposalId || null);
    const [activeProposalNumber, setActiveProposalNumber] = useState<string>('');
    const [activeProposalStatus, setActiveProposalStatus] = useState<SavedProposalStatus>('Draft');
    const [activeProposalCreatedAt, setActiveProposalCreatedAt] = useState<string>('');
    const [selectedProjectId, setSelectedProjectId] = useState<string>(linkedProject?.id || '');
    const [savedProposals, setSavedProposals] = useState<SavedProposalSummary[]>([]);
    const [isLoadingSaved, setIsLoadingSaved] = useState(false);
    const [isSavingProposal, setIsSavingProposal] = useState(false);
    const [showSavedDrawer, setShowSavedDrawer] = useState(false);
    const [savedSearch, setSavedSearch] = useState('');
    const [savedFilter, setSavedFilter] = useState<'all' | 'project' | 'proposal' | 'contract'>(
        linkedProject?.id ? 'project' : 'all'
    );
    const [saveToast, setSaveToast] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);
    const hydratedProjectKeyRef = useRef<string>('');
    const lastAppliedCadNonceRef = useRef<number>(0);

    // Sync when system activeDivision changes from props (only when not locked to an embedded linkedProject)
    useEffect(() => {
        if (linkedProject) return;
        if (activeDivision === 'fencing' || activeDivision === 'marine') {
            setSelectedDivision(activeDivision);
            if (activeDivision === 'fencing') {
                setCurrentType('Fence');
            } else if (currentType === 'Fence') {
                setCurrentType(DEFAULT_PROJECT_TYPES[0]);
            }
        }
    }, [activeDivision, linkedProject]);

    // Handle user switching division within AI Estimator
    const handleDivisionChange = (div: 'marine' | 'fencing') => {
        setSelectedDivision(div);
        if (onDivisionChange) {
            onDivisionChange(div);
        }
        if (div === 'fencing') {
            setCurrentType('Fence');
            if (scopeOfWork && scopeOfWork.trim().length > 0) {
                let updated = scopeOfWork
                    .replace(/Coastal VA Marine Construction LLC/gi, 'Coastal VA Fencing')
                    .replace(/Coastal VA Marine Construction/gi, 'Coastal VA Fencing')
                    .replace(/\(?Commonwealth of Virginia (?:DPOR )?Class A Contractor Lic #2705188660,?\s*100% Fully Licensed & Insured\)?/gi, '(100% Fully Insured)')
                    .replace(/\(?VA Class A Lic #2705188660 • 100% Fully Insured\)?/gi, '(100% Fully Insured)')
                    .replace(/Class A Lic #2705188660/gi, '100% Fully Insured')
                    .replace(/Lic #2705188660/gi, '');
                setScopeOfWork(updated);
            }
            if (!scopeOfWork || !scopeOfWork.trim()) {
                setExclusionItems(getDefaultExclusionsForDivision('fencing'));
            }
        } else {
            if (currentType === 'Fence') {
                setCurrentType(DEFAULT_PROJECT_TYPES[0]);
            }
            if (!scopeOfWork || !scopeOfWork.trim()) {
                setExclusionItems(getDefaultExclusionsForDivision('marine'));
            }
        }
    };

    const updateExclusionsAndSyncScope = (nextItems: ExclusionItem[]) => {
        setExclusionItems(nextItems);
        if (scopeOfWork && scopeOfWork.trim().length > 0) {
            setScopeOfWork(prev => applyExclusionsToScopeText(prev, nextItems));
        }
    };

    const handleAddCustomExclusion = () => {
        const text = newExclusionText.trim();
        if (!text) return;
        const next = [...exclusionItems, { id: `ex_custom_${Date.now()}`, text, enabled: true }];
        updateExclusionsAndSyncScope(next);
        setNewExclusionText('');
    };

    // Handle switching document type (Proposal vs Contract) and auto-updating scope wording
    const handleDocTypeChange = (newDocType: 'proposal' | 'contract') => {
        setDocType(newDocType);
        if (scopeOfWork && scopeOfWork.trim().length > 0) {
            let updated = scopeOfWork;
            if (newDocType === 'contract') {
                updated = updated
                    .replace(/^PROJECT:\s*(.+?)(?:\s+PROPOSAL)(.*?)$/im, 'PROJECT: $1 CONTRACT & AGREEMENT$2')
                    .replace(/^SCOPE OF WORK:/im, 'CONTRACT AGREEMENT & SCOPE OF WORK:')
                    .replace(/(?:^|\n)\s*(?:OPTION\s+(\d+)|\b(\d+))\s*[-.:]\s*/gim, (match, p1, p2) => `\nSECTION ${p1 || p2} - `)
                    .replace(/(?:is pleased to present|hereby presents|presents)\s+(?:this\s+)?proposal\s+(?:for)?/gi, 'enters into this agreement and contract for ')
                    .replace(/is pleased to present this proposal/gi, 'enters into this contract agreement')
                    .replace(/this proposal/gi, 'this contract agreement')
                    .replace(/our proposal/gi, 'our contract agreement');
                if (projectTitle && projectTitle.toUpperCase().includes('PROPOSAL')) {
                    setProjectTitle(projectTitle.replace(/PROPOSAL/gi, 'CONTRACT & AGREEMENT'));
                }
            } else {
                updated = updated
                    .replace(/^PROJECT:\s*(.+?)(?:\s+CONTRACT\s*&\s*AGREEMENT|\s+CONTRACT)(.*?)$/im, 'PROJECT: $1 PROPOSAL$2')
                    .replace(/^CONTRACT AGREEMENT & SCOPE OF WORK:/im, 'SCOPE OF WORK:')
                    .replace(/(?:^|\n)\s*SECTION\s+(\d+)\s*[-.:]\s*/gim, (match, p1) => `\n${p1} - `)
                    .replace(/enters into this agreement and contract for\s*/gi, 'is pleased to present this proposal for ')
                    .replace(/enters into this contract agreement/gi, 'is pleased to present this proposal')
                    .replace(/this contract agreement/gi, 'this proposal')
                    .replace(/our contract agreement/gi, 'our proposal');
                if (projectTitle && projectTitle.toUpperCase().includes('CONTRACT')) {
                    setProjectTitle(projectTitle.replace(/CONTRACT(?:\s*&\s*AGREEMENT)?/gi, 'PROPOSAL'));
                }
            }
            setScopeOfWork(updated);
        }
    };

    // Pure helper to convert proposal text/title into formal Contract wording synchronously
    const transformTextToContract = (rawScope: string, rawTitle: string) => {
        let nextScope = rawScope || '';
        if (nextScope.trim().length > 0) {
            nextScope = nextScope
                .replace(/^PROJECT:\s*(.+?)(?:\s+PROPOSAL)(.*?)$/im, 'PROJECT: $1 CONTRACT & AGREEMENT$2')
                .replace(/^SCOPE OF WORK:/im, 'CONTRACT AGREEMENT & SCOPE OF WORK:')
                .replace(/(?:^|\n)\s*(?:OPTION\s+(\d+)|\b(\d+))\s*[-.:]\s*/gim, (_m, p1, p2) => `\nSECTION ${p1 || p2} - `)
                .replace(/(?:is pleased to present|hereby presents|presents)\s+(?:this\s+)?proposal\s+(?:for)?/gi, 'enters into this agreement and contract for ')
                .replace(/is pleased to present this proposal/gi, 'enters into this contract agreement')
                .replace(/this proposal/gi, 'this contract agreement')
                .replace(/our proposal/gi, 'our contract agreement');
        }
        let nextTitle = rawTitle || '';
        if (nextTitle && nextTitle.toUpperCase().includes('PROPOSAL')) {
            nextTitle = nextTitle.replace(/PROPOSAL/gi, 'CONTRACT & AGREEMENT');
        }
        return { nextScope, nextTitle };
    };

    const showToast = (type: 'success' | 'info' | 'error', text: string) => {
        setSaveToast({ type, text });
        setTimeout(() => {
            setSaveToast(prev => (prev?.text === text ? null : prev));
        }, 4500);
    };

    const applyLoadedProposal = (full: SavedProposalFull) => {
        setActiveProposalId(full.id);
        setActiveProposalNumber(full.proposalNumber);
        setActiveProposalStatus(full.status || (full.docType === 'contract' ? 'Contract' : 'Draft'));
        setActiveProposalCreatedAt(full.createdAt || '');
        setSelectedProjectId(full.projectId || linkedProject?.id || '');
        setClientName(full.clientName || linkedProject?.clientName || '');
        setClientAddress(full.clientAddress || linkedProject?.address || '');
        setProjectTitle(full.projectTitle || '');
        setSelectedDivision(full.division || 'marine');
        setDocType(full.docType || 'proposal');
        setSections(Array.isArray(full.sections) ? full.sections : []);
        const loadedScope = full.scopeOfWork || '';
        setScopeOfWork(loadedScope);
        const parsedExcl = parseExclusionsFromScope(loadedScope);
        if (parsedExcl) {
            setExclusionItems(parsedExcl);
        } else {
            setExclusionItems(getDefaultExclusionsForDivision(full.division || selectedDivision));
        }
        setAiEstimatedTotal(Number(full.aiEstimatedTotal || full.totalPrice) || 0);
        setOtherWorkCost(full.otherWorkCost || '');
        setOtherWorkDescription(full.otherWorkDescription || '');
        setShowProjectSummary(full.showProjectSummary !== false);
        setManualMode(Boolean(full.manualMode));
        setDownPaymentEnabled(Boolean(full.downPaymentEnabled));
        setDownPaymentPercent(
            typeof full.downPaymentPercent === 'number' && full.downPaymentPercent > 0
                ? full.downPaymentPercent
                : 10
        );
        setAttachedPhotos(Array.isArray(full.attachedPhotos) ? full.attachedPhotos : []);
        setErrorMsg('');
    };

    // Load saved proposals index on mount and hydrate linked project INSTANTLY (local/fallback first, then cloud sync)
    useEffect(() => {
        const key = `${linkedProject?.id || 'standalone'}__${initialProposalId || ''}__${openRequestNonce}`;
        let cancelled = false;

        const buildFallbackFull = (): SavedProposalFull | null => {
            if (!fallbackProposal) return null;
            const hasContent = Boolean(
                fallbackProposal.proposalNumber ||
                (fallbackProposal.scopeOfWork && fallbackProposal.scopeOfWork.trim().length > 0) ||
                (fallbackProposal.totalPrice && fallbackProposal.totalPrice > 0) ||
                (Array.isArray(fallbackProposal.sections) && fallbackProposal.sections.length > 0)
            );
            if (!hasContent) return null;
            const now = new Date().toISOString();
            return {
                id: fallbackProposal.id || initialProposalId || `prop_${linkedProject?.id || Date.now()}`,
                proposalNumber: fallbackProposal.proposalNumber || 'PROP-DRAFT',
                projectId: fallbackProposal.projectId || linkedProject?.id,
                clientName: fallbackProposal.clientName || linkedProject?.clientName || '',
                clientAddress: fallbackProposal.clientAddress || linkedProject?.address || '',
                projectTitle: fallbackProposal.projectTitle || '',
                division: fallbackProposal.division || linkedProject?.division || 'marine',
                docType: fallbackProposal.docType || 'proposal',
                status: fallbackProposal.status || (fallbackProposal.docType === 'contract' ? 'Contract' : 'Draft'),
                totalPrice: Number(fallbackProposal.totalPrice || fallbackProposal.aiEstimatedTotal) || 0,
                sectionsCount: Array.isArray(fallbackProposal.sections) ? fallbackProposal.sections.length : 0,
                createdAt: fallbackProposal.createdAt || now,
                updatedAt: fallbackProposal.updatedAt || now,
                sections: Array.isArray(fallbackProposal.sections) ? fallbackProposal.sections : [],
                scopeOfWork: fallbackProposal.scopeOfWork || '',
                aiEstimatedTotal: Number(fallbackProposal.aiEstimatedTotal || fallbackProposal.totalPrice) || 0,
                otherWorkCost: fallbackProposal.otherWorkCost || '',
                otherWorkDescription: fallbackProposal.otherWorkDescription || '',
                showProjectSummary: fallbackProposal.showProjectSummary !== false,
                manualMode: Boolean(fallbackProposal.manualMode),
                attachedPhotos: Array.isArray(fallbackProposal.attachedPhotos) ? fallbackProposal.attachedPhotos : []
            };
        };

        const hydrate = async () => {
            // In Change Order mode, hydrate strictly from changeOrderContext (never overwrite with base proposal!)
            if (isChangeOrderMode && changeOrderContext) {
                if (linkedProject) {
                    setSelectedProjectId(linkedProject.id);
                    setClientName(linkedProject.clientName || '');
                    setClientAddress(linkedProject.address || '');
                    setSelectedDivision(changeOrderContext.editingCO?.division || linkedProject.division || 'marine');
                    setCurrentType(mapProjectTypeToEstimatorType(linkedProject.projectType, changeOrderContext.editingCO?.division || linkedProject.division));
                }
                const editCO = changeOrderContext.editingCO;
                if (editCO) {
                    setProjectTitle(editCO.title || `${editCO.number} — Change Order`);
                    setSections(Array.isArray(editCO.sections) ? editCO.sections : []);
                    setScopeOfWork(editCO.scopeOfWork || editCO.description || '');
                    const p = Number(editCO.price) || 0;
                    setAiEstimatedTotal(p);
                    setFinalPriceInput(p > 0 ? formatUSD(p) : '');
                    setCoAdditionalDays(Number(editCO.additionalDays) || 0);
                } else {
                    setProjectTitle('');
                    setSections([]);
                    setScopeOfWork('');
                    setAiEstimatedTotal(0);
                    setFinalPriceInput('');
                    setCoAdditionalDays(0);
                }
                setDocType('proposal');
                setManualMode(false);
                return;
            }

            const hasPendingCadImport = Boolean(
                cadImportPayload &&
                cadImportPayload.nonce > 0 &&
                cadImportPayload.nonce !== lastAppliedCadNonceRef.current
            );
            const shouldHydrateForm = hydratedProjectKeyRef.current !== key && !hasPendingCadImport;
            hydratedProjectKeyRef.current = key;

            let hydratedSomething = hasPendingCadImport;

            // STEP 1 (0 ms INSTANT): Hydrate immediately from local cache or project pm_data fallback
            // so clicking "Open Proposal" ALWAYS opens the created proposal instantly, even if cloud is slow!
            if (shouldHydrateForm) {
                if (linkedProject?.id) {
                    setSelectedProjectId(linkedProject.id);
                    setSavedFilter('project');
                }
                const localHit = initialProposalId ? readLocalProposalById(initialProposalId) : null;
                if (localHit) {
                    applyLoadedProposal(localHit);
                    hydratedSomething = true;
                } else {
                    const fb = buildFallbackFull();
                    if (fb) {
                        applyLoadedProposal(fb);
                        hydratedSomething = true;
                    }
                }
            }

            // STEP 2 (PARALLEL CLOUD SYNC): Fetch index & full cloud record in parallel
            setIsLoadingSaved(true);
            const [allList, cloudById] = await Promise.all([
                listSavedProposals(),
                shouldHydrateForm && initialProposalId ? loadSavedProposalById(initialProposalId) : Promise.resolve(null)
            ]);
            if (cancelled) return;
            setSavedProposals(allList);
            setIsLoadingSaved(false);

            if (!shouldHydrateForm) return;

            if (cloudById) {
                applyLoadedProposal(cloudById);
                return;
            }

            if (linkedProject?.id) {
                const projectQuotes = allList.filter(p => p.projectId === linkedProject.id);
                if (projectQuotes.length > 0) {
                    const latest = await loadSavedProposalById(projectQuotes[0].id);
                    if (!cancelled && latest) {
                        applyLoadedProposal(latest);
                        return;
                    }
                }
                // Only reset to blank if we found NO saved proposal in local cache, project fallback, OR cloud!
                if (!hydratedSomething) {
                    setActiveProposalId(null);
                    setActiveProposalNumber('');
                    setActiveProposalStatus('Draft');
                    setActiveProposalCreatedAt('');
                    setClientName(linkedProject.clientName || '');
                    setClientAddress(linkedProject.address || '');
                    setSelectedDivision(linkedProject.division || 'marine');
                    setCurrentType(mapProjectTypeToEstimatorType(linkedProject.projectType, linkedProject.division));
                    setDocType('proposal');
                    setSections([]);
                    setScopeOfWork('');
                    setAiEstimatedTotal(0);
                    setOtherWorkCost('');
                    setOtherWorkDescription('');
                    setAttachedPhotos([]);
                    setProjectTitle('');
                }
            }
        };

        hydrate();
        return () => { cancelled = true; };
    }, [linkedProject?.id, initialProposalId, openRequestNonce, isChangeOrderMode, changeOrderContext?.editingCO?.id, changeOrderContext?.nextCoNumber]);

    // Apply incoming CAD Sketch -> Formal Fencing Proposal payload immediately!
    useEffect(() => {
        if (!cadImportPayload || !cadImportPayload.nonce) return;
        if (cadImportPayload.nonce === lastAppliedCadNonceRef.current) return;
        lastAppliedCadNonceRef.current = cadImportPayload.nonce;

        setSelectedDivision('fencing');
        setCurrentType('Fence');
        setDocType('proposal');
        setManualMode(false);
        setActiveProposalId(null);
        setActiveProposalNumber('');
        setActiveProposalStatus('Draft');
        setActiveProposalCreatedAt('');
        if (linkedProject) {
            setSelectedProjectId(linkedProject.id);
            setClientName(linkedProject.clientName || '');
            setClientAddress(linkedProject.address || '');
        }
        setProjectTitle(cadImportPayload.projectTitle || 'Residential Fencing Installation Proposal');
        setSections(Array.isArray(cadImportPayload.sections) ? cadImportPayload.sections : []);
        setAiSpecialNotes(cadImportPayload.aiSpecialNotes || '');
        setScopeOfWork('');
        setOtherWorkCost('');
        setOtherWorkDescription('');
        setShowProjectSummary(true);
        // Smart default exclusions for CAD import: auto-uncheck "Existing Fence Removal" if demo IS included in the CAD sketch!
        const cadHasDemo = (cadImportPayload.sections || []).some(s =>
            (s.selectedItems || []).includes('demolition_fence') || /demo/i.test(s.description || '')
        );
        setExclusionItems(
            getDefaultExclusionsForDivision('fencing').map(item =>
                cadHasDemo && /existing fence removal/i.test(item.text) ? { ...item, enabled: false } : item
            )
        );
        const est = Number(cadImportPayload.estimatedTotal) || 0;
        setAiEstimatedTotal(est);
        setFinalPriceInput(est > 0 ? formatUSD(est) : '');
        setErrorMsg('');

        if (cadImportPayload.sketchPhotoUrl) {
            setAttachedPhotos([{
                id: `cad_blueprint_${cadImportPayload.nonce}`,
                dataUrl: cadImportPayload.sketchPhotoUrl,
                name: 'Fencing CAD Layout Blueprint.jpg',
                caption: 'Fencing CAD Layout Blueprint'
            }]);
        }

        showToast(
            'success',
            `CAD Sketch imported (${cadImportPayload.sections.length} sections • $${formatUSD(est)}) — Click "Generate Fencing Proposal with AI"!`
        );
    }, [cadImportPayload?.nonce]);

    const handleLoadSavedProposal = async (id: string) => {
        setIsLoadingSaved(true);
        const full = await loadSavedProposalById(id);
        setIsLoadingSaved(false);
        if (!full) {
            showToast('error', 'Could not load saved proposal details.');
            return;
        }
        applyLoadedProposal(full);
        setShowSavedDrawer(false);
        showToast('info', `Loaded ${full.proposalNumber} (${full.clientName || 'Draft'})`);
    };

    const handleStartNewProposal = () => {
        setActiveProposalId(null);
        setActiveProposalNumber('');
        setActiveProposalStatus('Draft');
        setActiveProposalCreatedAt('');
        setDocType('proposal');
        setSections([]);
        setScopeOfWork('');
        setAiEstimatedTotal(0);
        setOtherWorkCost('');
        setOtherWorkDescription('');
        setAttachedPhotos([]);
        setProjectTitle('');
        setManualMode(false);
        setDownPaymentEnabled(false);
        setDownPaymentPercent(10);
        setErrorMsg('');
        if (linkedProject) {
            setSelectedProjectId(linkedProject.id);
            setClientName(linkedProject.clientName || '');
            setClientAddress(linkedProject.address || '');
            setSelectedDivision(linkedProject.division || 'marine');
            setCurrentType(mapProjectTypeToEstimatorType(linkedProject.projectType, linkedProject.division));
        } else {
            setSelectedProjectId('');
            setClientName('');
            setClientAddress('');
        }
        setShowSavedDrawer(false);
        showToast('info', 'Started a new proposal draft. Previous proposals remain safely saved.');
    };

    const handleSaveChangeOrderDraft = async () => {
        if (!changeOrderContext || !onSaveChangeOrder) return;
        const effectivePrice = aiEstimatedTotal > 0 ? aiEstimatedTotal : grandTotal;
        const effectiveTitle = (projectTitle || '').trim()
            || (sections.length > 0 ? `Change Order: ${sections.map(s => s.type).join(' + ')}` : `Change Order ${changeOrderContext.editingCO?.number || changeOrderContext.nextCoNumber}`);
        const summaryDesc = (aiSpecialNotes || '').trim()
            || (sections.length > 0
                ? sections.map(s => `${s.type}${s.dimensions ? ` (${s.dimensions})` : ''}${s.description ? ` — ${s.description}` : ''}`).join('; ')
                : (scopeOfWork || '').split('\n').find(l => l.trim().length > 8)?.replace(/^[-•*\s]+/, '').trim() || effectiveTitle);

        if (!scopeOfWork.trim() && sections.length === 0 && !summaryDesc.trim()) {
            showToast('error', 'Agrega al menos una sección o genera el texto del Change Order antes de guardar.');
            return;
        }

        setIsSavingProposal(true);
        try {
            await onSaveChangeOrder({
                id: changeOrderContext.editingCO?.id,
                number: changeOrderContext.editingCO?.number || changeOrderContext.nextCoNumber,
                title: effectiveTitle,
                description: summaryDesc,
                scopeOfWork: scopeOfWork.trim() || summaryDesc,
                sections,
                price: Number(effectivePrice) || 0,
                additionalDays: Number(coAdditionalDays) || 0,
                division: selectedDivision
            });
            showToast('success', `${changeOrderContext.editingCO?.number || changeOrderContext.nextCoNumber} guardado como Pendiente de Aprobación.`);
        } finally {
            setIsSavingProposal(false);
        }
    };

    const handleSaveCurrentProposal = async (overrides?: {
        docType?: 'proposal' | 'contract';
        status?: SavedProposalStatus;
        scopeOverride?: string;
        titleOverride?: string;
        triggerConvertCallback?: boolean;
    }): Promise<SavedProposalFull | null> => {
        const calcSectionsTotal = (Array.isArray(sections) ? sections : []).reduce((sum, s) => sum + (Number(s.price) || 0), 0);
        const calcAdj = parseFloat(otherWorkCost) || 0;
        const calcGrand = calcSectionsTotal + calcAdj;
        const effectiveTotal = aiEstimatedTotal > 0 ? aiEstimatedTotal : calcGrand;

        const targetDocType = overrides?.docType || docType;
        const targetScope = overrides?.scopeOverride !== undefined ? overrides.scopeOverride : scopeOfWork;
        const targetTitle = overrides?.titleOverride !== undefined ? overrides.titleOverride : projectTitle;

        if (!clientName.trim() && sections.length === 0 && !targetScope.trim()) {
            setErrorMsg('Please enter a Client Name, add at least one section, or write a scope before saving.');
            return null;
        }

        setIsSavingProposal(true);
        setErrorMsg('');

        const existingIndex = await listSavedProposals();
        const id = activeProposalId || `prop_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        let propNum = activeProposalNumber || generateProposalNumber(targetDocType, existingIndex);
        if (targetDocType === 'contract' && propNum.startsWith('PROP-')) {
            propNum = propNum.replace(/^PROP-/, 'CONT-');
        }

        const nextStatus: SavedProposalStatus =
            overrides?.status ||
            (targetDocType === 'contract' ? 'Contract' : (activeProposalStatus === 'Contract' ? 'Draft' : activeProposalStatus || 'Draft'));

        const now = new Date().toISOString();
        const fullRecord: SavedProposalFull = {
            id,
            proposalNumber: propNum,
            projectId: linkedProject?.id || selectedProjectId || undefined,
            clientName: clientName.trim() || linkedProject?.clientName || 'Unnamed Client',
            clientAddress: clientAddress.trim() || linkedProject?.address || '',
            projectTitle: targetTitle.trim() || `${selectedDivision === 'fencing' ? 'Fencing' : 'Marine'} ${targetDocType === 'contract' ? 'Contract' : 'Proposal'}`,
            division: selectedDivision,
            docType: targetDocType,
            status: nextStatus,
            totalPrice: effectiveTotal,
            sectionsCount: sections.length,
            createdAt: activeProposalCreatedAt || now,
            updatedAt: now,
            sections: Array.isArray(sections) ? sections : [],
            scopeOfWork: targetScope,
            aiEstimatedTotal: effectiveTotal,
            otherWorkCost,
            otherWorkDescription,
            showProjectSummary,
            manualMode,
            downPaymentEnabled,
            downPaymentPercent,
            attachedPhotos
        };

        const res = await saveProposalRecord(fullRecord);
        setActiveProposalId(res.record.id);
        setActiveProposalNumber(res.record.proposalNumber);
        setActiveProposalStatus(res.record.status);
        setActiveProposalCreatedAt(res.record.createdAt);
        setSavedProposals(res.index);
        setIsSavingProposal(false);

        if (overrides?.triggerConvertCallback && onConvertToContract) {
            await onConvertToContract(res.record);
        } else if (onProposalSaved) {
            await onProposalSaved(res.record);
        }

        if (res.success) {
            showToast(
                'success',
                overrides?.triggerConvertCallback
                    ? `Converted to Contract ${res.record.proposalNumber} ($${formatUSD(effectiveTotal)}) & saved!`
                    : `Saved ${res.record.proposalNumber} ($${formatUSD(effectiveTotal)}) to Cloud!`
            );
        } else {
            showToast('info', `Saved locally (${res.record.proposalNumber}). Cloud sync warning: ${res.error || 'offline'}`);
        }
        return res.record;
    };

    const handleConvertActiveToContract = async () => {
        const { nextScope, nextTitle } = transformTextToContract(scopeOfWork, projectTitle);
        setDocType('contract');
        setScopeOfWork(nextScope);
        setProjectTitle(nextTitle);
        await handleSaveCurrentProposal({
            docType: 'contract',
            status: 'Contract',
            scopeOverride: nextScope,
            titleOverride: nextTitle,
            triggerConvertCallback: true
        });
    };

    const handleConvertSavedCardToContract = async (summary: SavedProposalSummary) => {
        setIsLoadingSaved(true);
        const full = await loadSavedProposalById(summary.id);
        setIsLoadingSaved(false);
        if (!full) {
            showToast('error', 'Could not load proposal to convert.');
            return;
        }
        const { nextScope, nextTitle } = transformTextToContract(full.scopeOfWork, full.projectTitle);
        const updatedRecord: SavedProposalFull = {
            ...full,
            docType: 'contract',
            status: 'Contract',
            proposalNumber: full.proposalNumber.replace(/^PROP-/, 'CONT-'),
            scopeOfWork: nextScope,
            projectTitle: nextTitle || full.projectTitle
        };
        const res = await saveProposalRecord(updatedRecord);
        setSavedProposals(res.index);
        applyLoadedProposal(res.record);
        setShowSavedDrawer(false);
        if (onConvertToContract) {
            await onConvertToContract(res.record);
        }
        showToast('success', `Converted ${res.record.proposalNumber} to Formal Contract! Ready to Export Contract PDF.`);
    };

    const handleDeleteSavedProposal = async (id: string, propNum: string) => {
        if (!window.confirm(`Delete saved proposal ${propNum}? This cannot be undone.`)) return;
        const res = await deleteProposalRecord(id);
        setSavedProposals(res.index);
        if (activeProposalId === id) {
            setActiveProposalId(null);
            setActiveProposalNumber('');
            setActiveProposalStatus('Draft');
        }
        showToast('info', `Deleted ${propNum}.`);
    };

    const handleLinkProjectSelect = (projId: string) => {
        setSelectedProjectId(projId);
        if (!projId) return;
        const proj = allProjects.find(p => p.id === projId);
        if (!proj) return;
        let addr = '';
        let pType = '';
        try {
            const pm = proj.pm_data ? JSON.parse(proj.pm_data) : {};
            addr = pm.address || '';
            pType = pm.projectType || '';
        } catch {}
        const div = getProjectDivision(proj);
        setClientName(proj.client || '');
        if (addr) setClientAddress(addr);
        handleDivisionChange(div);
        if (pType) setCurrentType(mapProjectTypeToEstimatorType(pType, div));
    };

    // Number to English Words Helper for Contract Documents
    const numberToEnglishWords = (amount: number): string => {
        if (isNaN(amount) || amount === 0) return "Zero 00/100 Dollars";
        const num = Math.floor(Math.abs(amount));
        const cents = Math.round((Math.abs(amount) - num) * 100);
        const centsStr = cents < 10 ? `0${cents}` : `${cents}`;

        const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
        const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

        const convertChunk = (n: number): string => {
            let chunk = "";
            if (n >= 100) {
                chunk += ones[Math.floor(n / 100)] + " Hundred ";
                n %= 100;
            }
            if (n >= 20) {
                chunk += tens[Math.floor(n / 10)];
                if (n % 10 > 0) {
                    chunk += "-" + ones[n % 10];
                }
                chunk += " ";
            } else if (n > 0) {
                chunk += ones[n] + " ";
            }
            return chunk.trim();
        };

        let words = "";
        let temp = num;
        let scaleIndex = 0;
        const scales = ["", "Thousand", "Million", "Billion"];

        while (temp > 0) {
            const chunk = temp % 1000;
            if (chunk > 0) {
                const chunkWords = convertChunk(chunk);
                const scale = scales[scaleIndex];
                words = (scale ? `${chunkWords} ${scale} ` : `${chunkWords} `) + words;
            }
            temp = Math.floor(temp / 1000);
            scaleIndex++;
        }

        words = words.trim();
        if (!words) words = "Zero";
        return `${words} ${centsStr}/100 Dollars`;
    };

    // Fetch remote catalog and project types from Supabase on mount
    useEffect(() => {
        const fetchCatalogFromDB = async () => {
            try {
                const { data } = await supabase.from('cva_settings').select('value').eq('key', 'ai_estimator_pricing_catalog').single();
                if (data && data.value) {
                    const parsed = JSON.parse(data.value);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
                        setCatalog(parsed);
                        localStorage.setItem('cva_pricing_catalog', data.value);
                    }
                }

                const { data: typesData } = await supabase.from('cva_settings').select('value').eq('key', 'ai_estimator_project_types').single();
                if (typesData && typesData.value) {
                    const parsedTypes = JSON.parse(typesData.value);
                    if (Array.isArray(parsedTypes) && parsedTypes.length > 0) {
                        setProjectTypes(parsedTypes);
                        localStorage.setItem('cva_project_types', typesData.value);
                    }
                }
            } catch (err) {
                // Settings key might not exist yet; ignore and keep local
            }
        };
        fetchCatalogFromDB();
    }, []);

    useEffect(() => {
        const items = getItemsForType(currentType);
        const defaults = Array.isArray(items) ? items.filter(i => i && i.isDefault).map(i => i.id) : [];
        setCurrentSelectedItems(defaults);
        if (currentType !== "Other / Custom Project") {
            setCustomMaterialPrice('');
            setCustomLaborPrice('');
        }
    }, [currentType, catalog]);

    const getItemsForType = (type: string): PricingItem[] => {
        if (!catalog || typeof catalog !== 'object') return [];
        const items = catalog[type];
        return Array.isArray(items) ? items : [];
    };

    const calculateSectionPrice = (type: string, dims: string, items: string[] = [], decking?: string, customMat?: string, customLab?: string) => {
        const qty = parseFloat(dims) || 0;
        if (type === "Other / Custom Project") {
            return (qty * (parseFloat(customMat || '0') || 0)) + (qty * (parseFloat(customLab || '0') || 0));
        }
        let calcType: 'dock' | 'riprap' | 'floating_dock' | 'bulkhead' | 'boat_lift' = 'dock';
        if (type === 'Floating Dock') calcType = 'floating_dock';
        else if (type === 'Bulkhead') calcType = 'bulkhead';
        else if (type === 'Boat Lift') calcType = 'boat_lift';
        else if (type === 'Rip-Rap / Erosion Control') calcType = 'riprap';
        const effectiveQty = (calcType === 'boat_lift' && qty === 0) ? 1 : qty;
        
        const catalogItems = getItemsForType(type);
        const safeItems = Array.isArray(items) ? items : [];
        return calculateInteractivePrice(calcType, effectiveQty, safeItems, decking, 0, catalogItems);
    };

    const handleSaveKey = () => {
        localStorage.setItem('openai_api_key', apiKey);
        setShowSettings(false);
    };

    // Catalog item modifications
    const handleUpdateCatalogItem = (sectionType: string, itemId: string, field: keyof PricingItem, value: any) => {
        setCatalog(prev => {
            const list = prev[sectionType] || [];
            const updated = list.map(item => {
                if (item.id === itemId) {
                    return {
                        ...item,
                        [field]: field === 'price' ? (parseFloat(value) || 0) : value
                    };
                }
                return item;
            });
            return { ...prev, [sectionType]: updated };
        });
    };

    const handleAddCatalogItem = (e: React.FormEvent) => {
        e.preventDefault();
        if (!newItemLabel.trim()) {
            alert('Please enter a name for the material or option.');
            return;
        }
        const priceNum = parseFloat(newItemPrice) || 0;
        const newItem: PricingItem = {
            id: 'custom_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
            label: newItemLabel.trim(),
            price: priceNum,
            unit: newItemUnit,
            category: newItemCategory,
            isDefault: newItemIsDefault
        };

        setCatalog(prev => {
            const currentList = prev[catalogActiveType] || [];
            return {
                ...prev,
                [catalogActiveType]: [...currentList, newItem]
            };
        });

        // Reset add form
        setNewItemLabel('');
        setNewItemPrice('');
        setNewItemIsDefault(false);
    };

    const handleDeleteCatalogItem = (sectionType: string, itemId: string) => {
        if (!window.confirm('Are you sure you want to remove this item from the catalog?')) return;
        setCatalog(prev => {
            const list = prev[sectionType] || [];
            return {
                ...prev,
                [sectionType]: list.filter(i => i.id !== itemId)
            };
        });
        setCurrentSelectedItems(prev => prev.filter(id => id !== itemId));
    };

    const handleAddSectionType = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = newTypeName.trim();
        if (!trimmed) return;

        if (projectTypes.map(t => t.toLowerCase()).includes(trimmed.toLowerCase())) {
            alert('Este tipo de sección ya existe.');
            return;
        }

        const updatedTypes = [...projectTypes];
        const otherIndex = updatedTypes.indexOf("Other / Custom Project");
        if (otherIndex !== -1) {
            updatedTypes.splice(otherIndex, 0, trimmed);
        } else {
            updatedTypes.push(trimmed);
        }

        const updatedCatalog = {
            ...catalog,
            [trimmed]: catalog[trimmed] || []
        };

        setProjectTypes(updatedTypes);
        setCatalog(updatedCatalog);
        setCatalogActiveType(trimmed);
        setCurrentType(trimmed);
        setNewTypeName('');
        setShowNewTypeModal(false);

        await saveCatalogToCloud(updatedCatalog, updatedTypes);
    };

    const handleDeleteSectionType = async (typeToDelete: string) => {
        if (DEFAULT_PROJECT_TYPES.includes(typeToDelete)) {
            alert('No se pueden eliminar los tipos de sección base predeterminados.');
            return;
        }

        if (!window.confirm(`¿Está seguro de eliminar el tipo de trabajo "${typeToDelete}" y todas sus opciones configuradas?`)) {
            return;
        }

        const updatedTypes = projectTypes.filter(t => t !== typeToDelete);
        const updatedCatalog = { ...catalog };
        delete updatedCatalog[typeToDelete];

        setProjectTypes(updatedTypes);
        setCatalog(updatedCatalog);

        const nextActive = updatedTypes[0] || "Pier / Dock";
        setCatalogActiveType(nextActive);
        if (currentType === typeToDelete) {
            setCurrentType(nextActive);
        }

        await saveCatalogToCloud(updatedCatalog, updatedTypes);
    };

    const handleResetCatalogDefaults = async () => {
        if (!window.confirm('¿Desea restablecer todos los tipos de sección, precios y materiales a los valores de fábrica originales de Coastal VA?')) return;
        const defaultCat = getDefaultCatalog();
        setCatalog(defaultCat);
        setProjectTypes(DEFAULT_PROJECT_TYPES);
        setCatalogActiveType("Bulkhead");
        setCurrentType(DEFAULT_PROJECT_TYPES[0]);
        localStorage.removeItem('cva_pricing_catalog');
        localStorage.removeItem('cva_project_types');
        await saveCatalogToCloud(defaultCat, DEFAULT_PROJECT_TYPES);
    };

    const saveCatalogToCloud = async (catToSave = catalog, typesToSave = projectTypes) => {
        setIsSavingCatalog(true);
        try {
            localStorage.setItem('cva_pricing_catalog', JSON.stringify(catToSave));
            localStorage.setItem('cva_project_types', JSON.stringify(typesToSave));
            await supabase.from('cva_settings').upsert([
                { key: 'ai_estimator_pricing_catalog', value: JSON.stringify(catToSave) },
                { key: 'ai_estimator_project_types', value: JSON.stringify(typesToSave) }
            ]);
            setCatalogSaveSuccess(true);
            setTimeout(() => setCatalogSaveSuccess(false), 3000);
        } catch (err) {
            console.error('Error saving catalog to Supabase:', err);
        } finally {
            setIsSavingCatalog(false);
        }
    };

    const toggleCurrentItem = (id: string) => {
        setCurrentSelectedItems(prev => {
            const list = Array.isArray(prev) ? prev : [];
            return list.includes(id) ? list.filter(i => i !== id) : [...list, id];
        });
    };

    const addSection = () => {
        const price = calculateSectionPrice(currentType, currentDimensions, currentSelectedItems, undefined, customMaterialPrice, customLaborPrice);
        setSections([...(Array.isArray(sections) ? sections : []), {
            id: Date.now().toString(), type: currentType, dimensions: currentDimensions,
            selectedItems: Array.isArray(currentSelectedItems) ? currentSelectedItems : [],
            description: currentDescription, price: Number(price) || 0,
            customMaterialPrice: parseFloat(customMaterialPrice) || undefined,
            customLaborPrice: parseFloat(customLaborPrice) || undefined
        }]);
        if (currentType.toLowerCase().includes('fence') && selectedDivision !== 'fencing') {
            handleDivisionChange('fencing');
        }
        setCurrentDimensions('');
        setCurrentDescription('');
        setCustomMaterialPrice('');
        setCustomLaborPrice('');
        const items = getItemsForType(currentType);
        const defaults = Array.isArray(items) ? items.filter(i => i && i.isDefault).map(i => i.id) : [];
        setCurrentSelectedItems(defaults);
    };

    const removeSection = (id: string) => setSections((Array.isArray(sections) ? sections : []).filter(s => s.id !== id));

    const sectionsTotal = (Array.isArray(sections) ? sections : []).reduce((sum, s) => sum + (Number(s.price) || 0), 0);
    const adjustments = parseFloat(otherWorkCost) || 0;
    const grandTotal = sectionsTotal + adjustments;

    // Process image file via HTML5 canvas to cap max dimension at 1280px and compress as JPEG
    const processImageFile = (file: File): Promise<AttachedPhoto> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const maxDim = 960;
                    let w = img.width;
                    let h = img.height;
                    if (w > maxDim || h > maxDim) {
                        if (w > h) {
                            h = Math.round((h * maxDim) / w);
                            w = maxDim;
                        } else {
                            w = Math.round((w * maxDim) / h);
                            h = maxDim;
                        }
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) {
                        resolve({
                            id: Math.random().toString(36).substring(2, 9),
                            dataUrl: e.target?.result as string,
                            name: file.name,
                            caption: ''
                        });
                        return;
                    }
                    ctx.drawImage(img, 0, 0, w, h);
                    const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.72);
                    resolve({
                        id: Math.random().toString(36).substring(2, 9),
                        dataUrl: compressedDataUrl,
                        name: file.name,
                        caption: ''
                    });
                };
                img.onerror = () => reject(new Error('Failed to load image'));
                img.src = e.target?.result as string;
            };
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsDataURL(file);
        });
    };

    const handlePhotoFiles = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        setIsProcessingPhotos(true);
        try {
            const validFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
            const processed = await Promise.all(validFiles.map(processImageFile));
            setAttachedPhotos(prev => [...prev, ...processed]);
        } catch (err) {
            console.error('Error processing photos:', err);
        } finally {
            setIsProcessingPhotos(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const removePhoto = (id: string) => {
        setAttachedPhotos(prev => prev.filter(p => p.id !== id));
    };

    const updatePhotoCaption = (id: string, caption: string) => {
        setAttachedPhotos(prev => prev.map(p => p.id === id ? { ...p, caption } : p));
    };

    // Activate manual mode: prefills textarea with a blank template and lets user write from scratch
    const activateManualMode = () => {
        setManualMode(true);
        setAiEstimatedTotal(grandTotal);
        if (!scopeOfWork) {
            const isContr = docType === 'contract';
            const isFencingDoc = selectedDivision === 'fencing';
            setScopeOfWork(
                (projectTitle.trim() ? `PROJECT: ${projectTitle.trim().toUpperCase()}\n\n` : '') +
                (isContr 
                    ? (isFencingDoc
                        ? `CONTRACT AGREEMENT & SCOPE OF WORK:\nThis Fencing Construction Agreement is entered into between Coastal VA Fencing (100% Fully Insured) and ${clientName || 'Client'}. All fencing installation, materials, and workmanship specified below shall be performed in a professional manner according to standard fencing practices and specifications.\n\n`
                        : `CONTRACT AGREEMENT & SCOPE OF WORK:\nThis Construction Agreement is entered into between Coastal VA Marine Construction LLC (Commonwealth of Virginia DPOR Class A Contractor Lic #2705188660, 100% Fully Licensed & Insured) and ${clientName || 'Client'}. All marine construction and installation work specified below shall be performed in a professional manner according to standard marine practices and engineering specifications.\n\n`
                    )
                    : (isFencingDoc
                        ? `SCOPE OF WORK:\nCoastal VA Fencing (100% Fully Insured) is pleased to present this proposal for professional fencing installation services.\n\n`
                        : `SCOPE OF WORK:\nCoastal VA Marine Construction (Commonwealth of Virginia Class A Contractor Lic #2705188660, 100% Fully Licensed & Insured) is pleased to present this proposal for marine construction and installation services.\n\n`
                    )
                ) +
                sections.map((s, i) => `${isContr ? `SECTION ${i + 1}` : `${i + 1}`} - ${s.type.toUpperCase()}:\n- Quantity / Dimensions: ${s.dimensions} ${s.type.toLowerCase().includes('dock') ? 'SQF' : (s.type.toLowerCase().includes('bulkhead') || s.type.toLowerCase().includes('rip-rap') || s.type.toLowerCase().includes('fence')) ? 'Linear Feet' : 'Units'}\n- Description / Materials: ${s.description || 'Standard installation'}\n- Fasteners & Hardware: Heavy-duty exterior corrosion-resistant hardware\n`).join('\n') +
                (isFencingDoc
                    ? `\nSTANDARD EXCLUSIONS:\n- Permits, Property Surveys, and HOA Approvals\n- Underground Utilities and Obstructions\n- Site Preparation and Landscaping\n- Existing Fence Removal and Disposal\n- Unforeseen Site Conditions and Additional Work`
                    : `\nSTANDARD EXCLUSIONS:\n- Permits, regulatory filings, and engineering drawings (unless specifically noted)\n- Geotechnical soil testing or environmental surveys\n- Hidden subsurface or underwater obstructions\n- Electrical service connection / high-voltage utility tie-ins beyond rough-in`
                )
            );
        }
    };

    // Helper to build robust fallback bullets for a section if AI omits it
    const buildFallbackSection = (s: QuoteSection, idx: number, isContractMode?: boolean): string => {
        const isContr = isContractMode ?? (docType === 'contract');
        const items = getItemsForType(s.type).filter(i => s.selectedItems.includes(i.id)).map(i => i.label);
        const unitLabel = s.type.toLowerCase().includes('dock') ? 'SQF' : (s.type.toLowerCase().includes('bulkhead') || s.type.toLowerCase().includes('rip-rap') || s.type.toLowerCase().includes('handrail') || s.type.toLowerCase().includes('fence')) ? 'Linear Feet' : 'Units';
        const bullets: string[] = [];

        if (s.description && s.description.trim()) {
            bullets.push(`Furnish and install according to custom specifications: ${s.description.trim()}.`);
        } else if (items.length > 0) {
            bullets.push(`Supply and complete installation of specified components: ${items.join(', ')}.`);
        } else {
            bullets.push(`Complete installation and craftsmanship of ${s.type} covering approximately ${s.dimensions} ${unitLabel}.`);
        }

        if (items.length > 0 && s.description) {
            bullets.push(`Incorporate selected materials and components: ${items.join(', ')}.`);
        }

        const lower = s.type.toLowerCase();
        if (lower.includes('fence')) {
            bullets.push(`Post holes augered and excavated to specified depth, with all support posts plumbed and securely set in concrete footings.`);
            bullets.push(`Framework, rails, and fencing components installed with uniform alignment, level grade transition, and exterior corrosion-resistant hardware.`);
            bullets.push(`Gates and access hardware adjusted for smooth operation with heavy-duty hinges and secure latch mechanisms.`);
            bullets.push(`Precision alignment, clean finished sightlines, and complete site cleanup upon completion.`);
        } else if (lower.includes('pwc') || lower.includes('floating')) {
            bullets.push(`Anchor securely utilizing heavy-duty marine-grade pile mounting brackets, guide piles or stiff arms, and corrosion-resistant fasteners.`);
            bullets.push(`Calibrate flotation, roller alignment, and ensure smooth vessel drive-on/launch docking functionality.`);
        } else if (lower.includes('aluminum') || lower.includes('walk') || lower.includes('gangway')) {
            bullets.push(`Fabricated from heavy-duty marine-grade aluminum alloy with integrated non-skid ribbed surface and reinforced transition brackets.`);
            bullets.push(`Secured to existing dock framing using marine 316 stainless steel through-bolts and high-strength mounting hardware.`);
        } else if (lower.includes('dock') || lower.includes('pier')) {
            bullets.push(`Substructure framing with heavy-duty marine-treated timbers and stringers secured with hot-dipped galvanized through-bolts.`);
            bullets.push(`Decking installed with uniform spacing and high-strength marine-grade corrosion-resistant deck screws.`);
        } else if (lower.includes('bulkhead')) {
            bullets.push(`Heavy-duty marine sheet piling and timber support piles driven to engineer-specified penetration depth.`);
            bullets.push(`Installation of heavy timber walers, galvanized tieback rods anchored to deadmen, and non-woven geotextile filter fabric with backfill.`);
        } else if (lower.includes('lift')) {
            bullets.push(`High-capacity marine boat lift system installed on heavy-duty timber or steel support piles.`);
            bullets.push(`Marine-duty motors, grooved cable winders, stainless steel cables, and heavy-duty bunk brackets positioned to hull specifications.`);
        } else if (lower.includes('rip-rap') || lower.includes('erosion')) {
            bullets.push(`Excavation and shoreline grading with commercial-grade non-woven geotextile filter cloth and rip-rap stone armor layer.`);
        } else {
            bullets.push(`All framing, structural joints, and hardware engineered for marine environment using corrosion-resistant fasteners.`);
            bullets.push(`Precision alignment, clean finished detailing, and rigorous final inspection adhering to coastal marine building standards.`);
        }

        const prefix = isContr ? `SECTION ${idx + 1}` : `${idx + 1}`;
        return `${prefix} - ${s.type.toUpperCase()}:\n` + bullets.map(b => `- ${b}`).join('\n');
    };

    const handleGenerateQuote = async () => {
        setErrorMsg('');
        if (!apiKey) { setErrorMsg("Please enter OpenAI API Key."); setShowSettings(true); return; }

        let activeSections = [...sections];
        if (currentDimensions && parseFloat(currentDimensions) > 0) {
            if (window.confirm(`Did you mean to include the current "${currentType}" section in the proposal?`)) {
                const price = calculateSectionPrice(currentType, currentDimensions, currentSelectedItems, undefined, customMaterialPrice, customLaborPrice);
                activeSections.push({
                    id: Date.now().toString(), type: currentType, dimensions: currentDimensions,
                    selectedItems: currentSelectedItems,
                    description: currentDescription, price,
                    customMaterialPrice: parseFloat(customMaterialPrice) || undefined,
                    customLaborPrice: parseFloat(customLaborPrice) || undefined
                });
                setSections(activeSections);
                setCurrentDimensions(''); setCurrentDescription('');
                setCustomMaterialPrice(''); setCustomLaborPrice('');
            }
        }
        if (activeSections.length === 0 && aiSpecialNotes.trim().length < 5 && !otherWorkDescription.trim()) {
            setErrorMsg("Please add at least one section OR type your project instructions/context for the AI.");
            return;
        }

        setIsGenerating(true);
        const total = activeSections.reduce((s, x) => s + x.price, 0) + adjustments;
        if (total > 0 || aiEstimatedTotal === 0) {
            setAiEstimatedTotal(total);
        }

        try {
            let projectDesc = "";
            activeSections.forEach((s, idx) => {
                const items = getItemsForType(s.type).filter(i => s.selectedItems.includes(i.id)).map(i => i.label);
                const lowerType = s.type.toLowerCase();
                const unitText = lowerType.includes('dock') || lowerType.includes('pier')
                    ? 'SQF (Square Feet)'
                    : (lowerType.includes('bulkhead') || lowerType.includes('rip-rap') || lowerType.includes('handrail') || lowerType.includes('fence'))
                        ? 'Linear Feet (LF)'
                        : 'Units';
                projectDesc += `\n--- COMPONENT ${idx + 1}: ${s.type.toUpperCase()} ---\n`;
                projectDesc += `Work Category: ${s.type}\n`;
                projectDesc += `Dimensions / Quantity: ${s.dimensions} ${unitText}\n`;
                if (s.description && s.description.trim()) {
                    projectDesc += `Estimator Field Notes & Custom Specs: "${s.description.trim()}"\n`;
                }
                if (items.length > 0) {
                    projectDesc += `EXACT Selected Materials & Options (USE ONLY THESE): ${items.join(', ')}\n`;
                }
            });
            if (adjustments > 0 || (otherWorkDescription && otherWorkDescription.trim())) {
                projectDesc += `\n--- ADDITIONAL WORK / SPECIAL SCOPE ITEM ---\n`;
                projectDesc += `Description: ${otherWorkDescription.trim() || 'Additional marine project work / site adjustment'}\n`;
            }
            if (aiSpecialNotes.trim()) {
                projectDesc += `\n--- SPECIAL ESTIMATOR INSTRUCTIONS (MAY BE IN SPANISH OR ENGLISH — TRANSLATE & INTEGRATE COHERENTLY INTO ENGLISH) ---\n`;
                projectDesc += `${aiSpecialNotes.trim()}\n`;
            }
            if (isChangeOrderMode && changeOrderContext) {
                const coNum = changeOrderContext.editingCO?.number || changeOrderContext.nextCoNumber;
                projectDesc = `*** DOCUMENT PURPOSE: FORMAL CONSTRUCTION CHANGE ORDER (${coNum}) — ADDITION/MODIFICATION TO EXISTING CONTRACT ***\nOriginal Contract Amount: $${formatUSD(changeOrderContext.originalContractAmount)} | Additional Construction Days: ${coAdditionalDays}\nDraft a crisp, formal Change Order scope describing ONLY the added/modified work below so it attaches cleanly to the Original Contract.\n` + projectDesc;
            }

            const userSelectedExclusions = exclusionItems
                .filter(e => e.enabled && e.text.trim().length > 0)
                .map(e => e.text.trim());

            const isContractDoc = docType === 'contract';
            const isFencingDoc = selectedDivision === 'fencing';
            let systemPrompt = '';
            let prompt = '';
            if (isFencingDoc) {
                const fencingStyleDirective = aiTone === 'engineering'
                    ? 'WRITING STYLE — TECHNICAL SPECIFICATIONS: Use detailed fencing construction terminology (post depth 24–30" in concrete footings, pressure-treated #1 pine or commercial-grade vinyl/aluminum specs, stainless/galvanized structural fasteners, heavy-duty gate hardware & truss kits). Provide 4 detailed technical bullets per section.'
                    : aiTone === 'concise'
                        ? 'WRITING STYLE — CONCISE & DIRECT: Keep every sentence crisp, clear, and direct with zero fluff. Provide 3 high-impact bullets per section.'
                        : 'WRITING STYLE — EXECUTIVE PRO (POLISHED CLIENT-READY): Write like a premier residential & commercial fencing contractor. Cohesive, authoritative, clear, and tailored strictly to the estimator instructions. Provide 3–4 polished bullets per section.';
                const fencingExclusionsList = userSelectedExclusions;
                systemPrompt = 'You are a senior residential and commercial fencing estimator for Coastal VA Fencing (100% Fully Insured — NEVER mention any Virginia Class A license or license numbers). Follow all Special Estimator Instructions (translating any Spanish seamlessly into fluent professional English), avoid contradictions (never exclude demolition if demolition is included in the scope), and output strictly valid JSON in polished English.';
                if (isContractDoc) {
                    prompt = `You are a professional residential and commercial fencing estimator and contract administrator preparing a comprehensive, highly formal and legally binding FENCING INSTALLATION CONTRACT & AGREEMENT for "Coastal VA Fencing", a premier 100% Fully Insured fencing installation contractor.

${fencingStyleDirective}

Document Type: Legally Binding Fencing Installation Contract & Agreement
Company Name: Coastal VA Fencing (100% Fully Insured — DO NOT mention any Class A license or license numbers)
Project Title: ${projectTitle.trim() ? projectTitle.trim() : 'Fencing Installation Contract & Agreement'}
Client Name: ${clientName || 'Valued Client'}
Project Address: ${clientAddress || 'Client Site Location'}

PROJECT OPTIONS, MATERIALS & ESTIMATOR INSTRUCTIONS:
${projectDesc}

CRITICAL INSTRUCTIONS (MUST BE 100% IN ENGLISH):
1. TITLE:
   - If user specified a Title ("${projectTitle.trim()}"), use it.
   - Otherwise generate an accurate, formal, descriptive title in English matching the exact fence materials/work described (e.g. "Residential Privacy Fencing & Gate Installation Contract & Agreement").

2. MANDATORY ITEMIZED SPECIFICATIONS BREAKDOWN:
   - Carefully incorporate EVERY SINGLE section listed above (${activeSections.length} section(s)) AND every specific detail from the Estimator's Special Instructions (if instructions were written in Spanish, translate accurately into professional English fencing terminology; if no preset sections were selected, organize the Estimator's text cleanly into logical numbered fencing sections such as Demolition, New Fence Installation, Gates, etc.).
   - For EACH item, provide 3 to 4 comprehensive, technical bullet points in English detailing:
     * Post hole excavation, augering to specified depth below frost line, plumb post alignment, and setting securely in high-strength concrete footings.
     * Exact material specifications (Wood, Vinyl, Chain Link, Aluminum, or Custom Fence as specified), heights (e.g. 4ft, 6ft, 8ft), rails, pickets, framework, colors/finishes, and exterior-grade corrosion-resistant fasteners.
     * Gate construction, heavy-duty hinges, latches, drop rods, and sag-prevention hardware (if gates are mentioned).
     * Level line adjustments, property contour following, debris haul-away (if demo is included), and meticulous post-installation cleanup.

3. CONTRACT AGREEMENT & SCOPE INTRODUCTION:
   - Provide a 2 to 3 sentence formal introductory statement in English from "Coastal VA Fencing" (100% Fully Insured) confirming the binding contract agreement to perform all specified fencing work in a professional manner according to industry standards and dedicated customer satisfaction.
   - DO NOT mention any Class A license or license numbers.

4. MANDATORY EXCLUSIONS (${fencingExclusionsList.length} ITEMS — ZERO CONTRADICTIONS):
   - Include these exact exclusions in English:
${fencingExclusionsList.map((ex, i) => `     ${i + 1}. ${ex}`).join('\n')}

5. FORMATTING RULES (STRICT):
   - ALL OUTPUT MUST BE 100% IN ENGLISH.
   - Output PLAIN TEXT ONLY within the JSON fields. NO markdown bolding (**), NO asterisks (*), NO markdown hashes (#).
   - DO NOT mention dollar amounts or prices in the scope bullet text.

Return ONLY a valid JSON object matching this schema:
{
  "title": "Descriptive Project Title in English",
  "introduction": "Professional 2-3 sentence introductory overview from Coastal VA Fencing in English.",
  "sections": [
    {
      "name": "SECTION TITLE (e.g. WOOD PRIVACY FENCE 6FT)",
      "bullets": [
        "Comprehensive bullet detailing post holes, concrete footings, and structural posts in English...",
        "Comprehensive bullet detailing rails, pickets, fasteners, and materials in English...",
        "Comprehensive bullet detailing gates, hardware, alignment, and site cleanup in English..."
      ]
    }
  ],
  "exclusions": ${JSON.stringify(fencingExclusionsList)}
}`;
                } else {
                    prompt = `You are a professional residential and commercial fencing estimator and project manager preparing a comprehensive, highly formal FENCING PROPOSAL for "Coastal VA Fencing", a premier 100% Fully Insured fencing installation contractor.

${fencingStyleDirective}

Document Type: Formal Fencing Proposal
Company Name: Coastal VA Fencing (100% Fully Insured — DO NOT mention any Class A license or license numbers)
Project Title: ${projectTitle.trim() ? projectTitle.trim() : 'Fencing Installation Proposal'}
Client Name: ${clientName || 'Valued Client'}
Project Address: ${clientAddress || 'Client Site Location'}

PROJECT OPTIONS, MATERIALS & ESTIMATOR INSTRUCTIONS:
${projectDesc}

CRITICAL INSTRUCTIONS (MUST BE 100% IN ENGLISH):
1. TITLE:
   - If user specified a Title ("${projectTitle.trim()}"), use it.
   - Otherwise generate an accurate, formal, descriptive title in English matching the exact fence work described (e.g. "Residential Privacy & Security Fencing Installation").

2. MANDATORY ITEMIZED SPECIFICATIONS BREAKDOWN:
   - Carefully incorporate EVERY SINGLE section listed above (${activeSections.length} section(s)) AND every specific detail from the Estimator's Special Instructions (if instructions were written in Spanish, translate accurately into professional English fencing terminology; if no preset sections were selected, organize the Estimator's text cleanly into logical numbered fencing sections such as Demolition, New Fence Installation, Gates, etc.).
   - For EACH item, provide 3 to 4 comprehensive, technical bullet points in English detailing:
     * Post hole excavation, augering to specified depth below frost line, plumb post alignment, and setting securely in high-strength concrete footings.
     * Exact material specifications (Wood, Vinyl, Chain Link, Aluminum, or Custom Fence as specified), heights (e.g. 4ft, 6ft, 8ft), rails, pickets, framework, colors/finishes, and exterior-grade corrosion-resistant fasteners.
     * Gate construction, heavy-duty hinges, latches, drop rods, and sag-prevention hardware (if gates are mentioned).
     * Level line adjustments, property contour following, debris haul-away (if demo is included), and meticulous post-installation cleanup.

3. SCOPE OF WORK INTRODUCTION:
   - Provide a 2 to 3 sentence formal introductory statement in English from "Coastal VA Fencing" (100% Fully Insured) summarizing the project scope, quality workmanship, and dedicated customer satisfaction.
   - DO NOT mention any Class A license or license numbers.

4. MANDATORY EXCLUSIONS (${fencingExclusionsList.length} ITEMS — ZERO CONTRADICTIONS):
   - Include these exact exclusions in English:
${fencingExclusionsList.map((ex, i) => `     ${i + 1}. ${ex}`).join('\n')}

5. FORMATTING RULES (STRICT):
   - ALL OUTPUT MUST BE 100% IN ENGLISH.
   - Output PLAIN TEXT ONLY within the JSON fields. NO markdown bolding (**), NO asterisks (*), NO markdown hashes (#).
   - DO NOT mention dollar amounts or prices in the scope bullet text.

Return ONLY a valid JSON object matching this schema:
{
  "title": "Descriptive Project Title in English",
  "introduction": "Professional 2-3 sentence introductory overview from Coastal VA Fencing in English.",
  "sections": [
    {
      "name": "OPTION TITLE (e.g. WOOD PRIVACY FENCE 6FT)",
      "bullets": [
        "Comprehensive bullet detailing post holes, concrete footings, and structural posts in English...",
        "Comprehensive bullet detailing rails, pickets, fasteners, and materials in English...",
        "Comprehensive bullet detailing gates, hardware, alignment, and site cleanup in English..."
      ]
    }
  ],
  "exclusions": ${JSON.stringify(fencingExclusionsList)}
}`;
                }
            } else {
                const toneGuidance = aiTone === 'engineering'
                    ? 'WRITING STYLE — DEEP TECHNICAL ENGINEERING: Use authoritative marine-engineering terminology (e.g., CCA marine-grade timber retention, piling penetration & cut-off elevations, hot-dipped galvanized or 316 stainless steel fasteners, lateral stability, tidal alignment). Provide 4 to 5 richly detailed technical bullets per component.'
                    : aiTone === 'concise'
                        ? 'WRITING STYLE — CONCISE & DIRECT: Keep every sentence crisp, executive, and direct with zero fluff. Provide 3 tight, high-impact bullets per component.'
                        : 'WRITING STYLE — EXECUTIVE PRO (SOPHISTICATED CLIENT-READY): Write like a premier \$100K+ coastal marine construction firm presenting to discerning waterfront property owners. Polished, cohesive, authoritative, and crystal clear. Provide 4 well-crafted bullets per component.';

                systemPrompt = `You are the Principal Marine Construction Estimator & Coastal Project Director at "Coastal VA Marine Construction LLC" (Commonwealth of Virginia DPOR Class A Contractor, License #2705188660, Classifications: DRY, MCC; 100% Fully Licensed & Insured, serving Hampton Roads, Virginia Beach, Norfolk & Chesapeake, VA).

YOUR CORE STANDARDS FOR COHERENCE & SOPHISTICATION:
1. STRICT FACTUAL GROUNDING (ZERO HALLUCINATION): Only describe work, materials, decking, pilings, lifts, hardware, or structures that are explicitly present in the user's input components and notes. NEVER invent unrequested materials (for example: do NOT mention WearDeck if Yellow Pine was selected; do NOT mention rip-rap or vinyl bulkhead sheeting on a pure pier or boat lift job).
2. SEAMLESS TRANSLATION & ELEVATION: Any field notes or instructions written in Spanish, Spanglish, or informal shorthand MUST be accurately translated and elevated into polished, executive American Marine Construction English with zero details dropped.
3. UNIFIED COHESIVE PROJECT FLOW: Treat all components as ONE unified waterfront project with a logical construction sequence (site mobilization -> demolition/prep if included -> shoreline stabilization if included -> pilings & structural framing -> decking/dock -> boat lift/accessories -> final inspection & cleanup). Avoid repeating the same boilerplate sentences across multiple sections.
4. NON-CONTRADICTORY EXCLUSIONS: Carefully review what IS included in the project before writing exclusions. NEVER exclude an item that IS included in the scope (e.g., if demolition, rip-rap, electrical, or handrail IS part of the scope or notes, do NOT list it under exclusions!).
5. STRICT FORMATTING: Output 100% English plain text inside valid JSON. Never include markdown asterisks (** or *), hash symbols (#), backticks, or dollar prices anywhere inside the scope text.`;

                prompt = `Prepare a highly sophisticated, technically coherent ${isContractDoc ? 'MARINE CONSTRUCTION CONTRACT & AGREEMENT' : 'EXECUTIVE MARINE CONSTRUCTION PROPOSAL'} based on the exact project parameters below.

DOCUMENT TYPE: ${isContractDoc ? 'Legally Binding Marine Construction Contract & Agreement' : 'Formal Executive Marine Construction Proposal'}
CLIENT: ${clientName || 'Valued Waterfront Property Owner'}
PROJECT SITE: ${clientAddress || 'Waterfront Property Location'}
USER-SPECIFIED TITLE: ${projectTitle.trim() ? `"${projectTitle.trim()}" (Use or polish slightly while preserving meaning)` : 'None — generate a sharp, executive, project-specific title reflecting the exact work below'}
${toneGuidance}

EXACT PROJECT SCOPE INPUTS (${activeSections.length} PRIMARY COMPONENT${activeSections.length === 1 ? '' : 'S'}):
${projectDesc}

REQUIRED JSON STRUCTURE & RULES:
1. "title": Executive title in English matching the exact work being performed.
2. "introduction": A cohesive 2-3 sentence executive overview uniting the client/site, the exact combination of work being delivered, and Coastal VA Marine Construction's standing as a Virginia DPOR Class A licensed (#2705188660) & 100% fully insured marine contractor.
3. "mobilization": 2-3 tailored bullets for site mobilization, layout/elevation verification, and coastal jobsite protection appropriate ONLY to this scope (do not reference heavy barge mobilization for minor repairs unless relevant).
4. "sections": MUST contain an entry for EVERY SINGLE primary component listed above (${activeSections.length} items${(adjustments > 0 || (otherWorkDescription && otherWorkDescription.trim())) ? ', plus 1 dedicated section for the Additional Work item' : ''}). Every selected material, dimension, and estimator note MUST appear coherently inside its matching section with ZERO cross-section material confusion or repetition.
5. "qualityAndCleanup": 2-3 crisp bullets covering structural/fastener inspection, alignment checks, marine debris removal, and clean final site turnover.
6. "inclusions": 3-4 concise bullets summarizing what is included (specified marine-grade materials, corrosion-resistant structural hardware, skilled Class A marine craftsmanship, mobilization, and post-construction cleanup).
7. "exclusions": 4-6 coherent, project-aware marine exclusions (e.g., permits/engineering unless noted, unforeseen subsurface/underwater obstructions, utility tie-ins beyond specified scope, landscaping/site restoration, and written Change Order requirement for out-of-scope additions) — STRICTLY verified to never contradict any included work!

Return ONLY a valid JSON object matching this exact schema:
{
  "title": "Executive Project Title in English",
  "introduction": "Cohesive 2-3 sentence executive overview in English.",
  "mobilization": [
    "Mobilization and site preparation bullet tailored to this project...",
    "Layout, elevation verification, and jobsite protection bullet..."
  ],
  "sections": [
    {
      "name": "CONCISE TECHNICAL SECTION TITLE",
      "bullets": [
        "Detailed, strictly grounded specification bullet 1...",
        "Detailed, strictly grounded specification bullet 2...",
        "Detailed, strictly grounded specification bullet 3...",
        "Detailed, strictly grounded specification bullet 4..."
      ]
    }
  ],
  "qualityAndCleanup": [
    "Final structural inspection and alignment verification bullet...",
    "Marine debris removal and clean project turnover bullet..."
  ],
  "inclusions": [
    "All specified marine-grade materials, structural components, and corrosion-resistant hardware.",
    "Skilled Virginia Class A marine construction labor, equipment mobilization, and project supervision.",
    "Complete construction debris removal and final jobsite cleanup."
  ],
  "exclusions": [
    "Permits, regulatory agency filings, and sealed engineering drawings unless explicitly specified.",
    "Hidden subsurface or underwater obstructions, submerged rock, or unforeseen geotechnical conditions.",
    "Electrical utility service connections or high-voltage tie-ins beyond the specified scope.",
    "Landscaping, irrigation, or shoreline vegetation restoration outside the immediate work zone.",
    "Any additional work or field modifications outside the agreed scope shall require a written Change Order approved prior to execution."
  ]
}`;
            };

            const res = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
                body: JSON.stringify({
                    model: "gpt-4o",
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: prompt }
                    ],
                    temperature: isFencingDoc ? 0.2 : 0.15,
                    response_format: { type: "json_object" }
                })
            });
            const data = await res.json();
            if (data.error) throw new Error(data.error.message);
            const content = data.choices[0].message.content;
            
            let parsed: any = {};
            try {
                const firstBrace = content.indexOf('{');
                const lastBrace = content.lastIndexOf('}');
                if (firstBrace !== -1 && lastBrace !== -1) {
                    parsed = JSON.parse(content.substring(firstBrace, lastBrace + 1));
                } else {
                    parsed = JSON.parse(content);
                }
            } catch (pErr) {
                console.warn("Could not parse JSON directly from OpenAI response:", pErr);
            }

            const resolvedTitle = projectTitle.trim() || parsed.title || '';
            if (!projectTitle.trim() && parsed.title) {
                setProjectTitle(parsed.title);
            }

            // Assemble the comprehensive Scope of Work
            const stripMd = (txt: string) =>
                String(txt || '').replace(/\*\*/g, '').replace(/__/g, '').replace(/`/g, '').trim();

            let fullScope = "";
            if (resolvedTitle) {
                const cleanTitle = stripMd(resolvedTitle).replace(/^PROJECT:\s*/i, '').trim();
                fullScope += `PROJECT: ${cleanTitle.toUpperCase()}\n\n`;
            }

            // Introduction / Scope of Work header
            const intro = stripMd(parsed.introduction || parsed.intro || (typeof parsed.scopeOfWork === 'string' && !parsed.scopeOfWork.toUpperCase().includes('OPTION') && !parsed.scopeOfWork.toUpperCase().includes('SECTION') && !parsed.scopeOfWork.match(/\b\d+\s*-\s*[A-Z]/) ? parsed.scopeOfWork : '') || '');
            if (isContractDoc) {
                if (isFencingDoc) {
                    fullScope += `CONTRACT AGREEMENT & SCOPE OF WORK:\n${intro || 'This Fencing Construction Agreement and Contract is entered into between Coastal VA Fencing (100% Fully Insured) and the Client. All fencing installation, materials, and workmanship described herein shall be performed in a professional manner according to standard fencing practices and specifications.'}\n\n`;
                } else {
                    fullScope += `CONTRACT AGREEMENT & SCOPE OF WORK:\n${intro || 'This Construction Agreement and Contract is entered into between Coastal VA Marine Construction LLC (Commonwealth of Virginia DPOR Class A Contractor Lic #2705188660, 100% Fully Licensed & Insured) and the Client. All marine construction, materials, and installations described herein shall be performed in a professional manner according to standard marine practices and engineering specifications.'}\n\n`;
                }
            } else if (isFencingDoc) {
                fullScope += `SCOPE OF WORK:\n${intro || 'Coastal VA Fencing (100% Fully Insured) is pleased to present this comprehensive proposal for professional fencing installation services. All work will be executed with premium-grade fencing materials, proven craftsmanship, and dedicated property care.'}\n\n`;
            } else {
                fullScope += `SCOPE OF WORK:\n${intro || 'Coastal VA Marine Construction (Commonwealth of Virginia DPOR Class A Contractor Lic #2705188660, 100% Fully Licensed & Insured) is pleased to present this comprehensive executive proposal. All work will be executed with marine-grade materials, proven structural craftsmanship, and strict adherence to coastal building standards.'}\n\n`;
            }

            // Marine Executive Section: Site Preparation & Mobilization (when provided)
            if (!isFencingDoc && Array.isArray(parsed.mobilization) && parsed.mobilization.length > 0) {
                const mobBullets = parsed.mobilization
                    .map((b: string) => stripMd(b).replace(/^[-*•\d\.)\s]+/, '').trim())
                    .filter((b: string) => b.length > 0);
                if (mobBullets.length > 0) {
                    fullScope += `SITE PREPARATION & MOBILIZATION:\n`;
                    mobBullets.forEach((b: string) => { fullScope += `- ${b}\n`; });
                    fullScope += '\n';
                }
            }

            // Render Sections / Options
            let renderedSectionsCount = 0;
            if (Array.isArray(parsed.sections) && parsed.sections.length > 0) {
                parsed.sections.forEach((sec: any, idx: number) => {
                    const fallbackName = activeSections[idx] ? activeSections[idx].type : (isContractDoc ? `SECTION ${idx + 1}` : `${idx + 1}`);
                    const rawName = stripMd(sec.name || sec.title || sec.heading || fallbackName);
                    const cleanName = rawName.replace(/^(OPTION|SECTION|COMPONENT|\d+)\s*[-:.]*\s*/i, '').trim();

                    let bullets: string[] = [];
                    if (Array.isArray(sec.bullets)) bullets = sec.bullets;
                    else if (typeof sec.bullets === 'string') bullets = sec.bullets.split('\n');
                    else if (Array.isArray(sec.details)) bullets = sec.details;
                    else if (typeof sec.details === 'string') bullets = sec.details.split('\n');

                    const cleanBullets = bullets
                        .map((b: string) => stripMd(b).replace(/^[-*•\d\.)\s]+/, '').trim())
                        .filter((b: string) => b.length > 0);

                    if (cleanBullets.length > 0) {
                        const headingPrefix = isContractDoc ? `SECTION ${idx + 1} - ` : `${idx + 1} - `;
                        fullScope += `${headingPrefix}${cleanName.toUpperCase()}:\n`;
                        cleanBullets.forEach(b => {
                            fullScope += `- ${b}\n`;
                        });
                        fullScope += '\n';
                        renderedSectionsCount++;
                    } else if (activeSections[idx]) {
                        fullScope += buildFallbackSection(activeSections[idx], idx, isContractDoc) + '\n\n';
                        renderedSectionsCount++;
                    }
                });
            }

            // Marine Executive Sections: Quality Assurance & Final Cleanup + Project Inclusions
            if (!isFencingDoc && Array.isArray(parsed.qualityAndCleanup) && parsed.qualityAndCleanup.length > 0) {
                const qaBullets = parsed.qualityAndCleanup
                    .map((b: string) => stripMd(b).replace(/^[-*•\d\.)\s]+/, '').trim())
                    .filter((b: string) => b.length > 0);
                if (qaBullets.length > 0) {
                    fullScope += `QUALITY ASSURANCE & FINAL CLEANUP:\n`;
                    qaBullets.forEach((b: string) => { fullScope += `- ${b}\n`; });
                    fullScope += '\n';
                }
            }

            if (!isFencingDoc && Array.isArray(parsed.inclusions) && parsed.inclusions.length > 0) {
                const incBullets = parsed.inclusions
                    .map((b: string) => stripMd(b).replace(/^[-*•\d\.)\s]+/, '').trim())
                    .filter((b: string) => b.length > 0);
                if (incBullets.length > 0) {
                    fullScope += `PROJECT INCLUSIONS:\n`;
                    incBullets.forEach((b: string) => { fullScope += `- ${b}\n`; });
                    fullScope += '\n';
                }
            }

            // If parsed.sections didn't render or was missing sections completely:
            if (renderedSectionsCount === 0) {
                if (typeof parsed.scopeOfWork === 'string' && /(OPTION|SECTION|\b\d+\s*[-:])\s+/i.test(parsed.scopeOfWork)) {
                    // OpenAI returned plain text with sections in scopeOfWork
                    fullScope = parsed.scopeOfWork.trim();
                    if (!isContractDoc) {
                        fullScope = fullScope.replace(/\b(?:OPTION|SECTION)\s+(\d+)\s*[-:]*\s*/gi, '$1 - ');
                    } else {
                        fullScope = fullScope.replace(/\bOPTION\s+(\d+)\s*[-:]*\s*/gi, 'SECTION $1 - ');
                    }
                    if (resolvedTitle && !fullScope.toUpperCase().startsWith('PROJECT:')) {
                        fullScope = `PROJECT: ${resolvedTitle.toUpperCase()}\n\n` + fullScope;
                    }
                } else {
                    // Fallback to activeSections
                    activeSections.forEach((s, idx) => {
                        fullScope += buildFallbackSection(s, idx, isContractDoc) + '\n\n';
                    });
                }
            }

            // Standard Exclusions — ALWAYS respect the user's edited exclusion list!
            if (!fullScope.includes("STANDARD EXCLUSIONS:") && userSelectedExclusions.length > 0) {
                fullScope += `STANDARD EXCLUSIONS:\n`;
                if (isFencingDoc) {
                    userSelectedExclusions.forEach((e: string) => {
                        fullScope += `- ${e}\n`;
                    });
                } else {
                    if (Array.isArray(parsed.exclusions) && parsed.exclusions.length > 0) {
                        parsed.exclusions.forEach((e: string) => {
                            const clean = e.replace(/^[-*•\d\.)\s]+/, '').trim();
                            if (clean) fullScope += `- ${clean}\n`;
                        });
                    } else if (typeof parsed.exclusions === 'string' && parsed.exclusions.trim()) {
                        const exclLines = parsed.exclusions
                            .split('\n')
                            .map((l: string) => l.replace(/^[-*•\d\.)\s]+/, '').trim())
                            .filter((l: string) => l.length > 0);
                        exclLines.forEach((l: string) => { fullScope += `- ${l}\n`; });
                    } else {
                        userSelectedExclusions.forEach((e: string) => {
                            fullScope += `- ${e}\n`;
                        });
                    }
                }
            }

            // Normalize numbering: 1, 2, 3 in Proposal mode, or SECTION 1 in Contract mode
            if (!isContractDoc) {
                fullScope = fullScope.replace(/\b(?:OPTION|SECTION)\s+(\d+)\s*[-:]*\s*/gi, '$1 - ');
            } else {
                fullScope = fullScope.replace(/\bOPTION\s+(\d+)\s*[-:]*\s*/gi, 'SECTION $1 - ');
            }
            setScopeOfWork(fullScope.trim());
        } catch (err: any) {
            setErrorMsg("Error: " + err.message);
        } finally {
            setIsGenerating(false);
        }
    };

    // One-Click Executive Polish & Coherence Check for any existing/edited proposal text
    const handlePolishScopeWithAI = async () => {
        if (!scopeOfWork.trim()) return;
        setErrorMsg('');
        if (!apiKey) { setErrorMsg("Please enter OpenAI API Key."); setShowSettings(true); return; }

        setIsPolishing(true);
        try {
            const isFencingDoc = selectedDivision === 'fencing';
            const isContractDoc = docType === 'contract';
            const sectionsContext = sections.map((s, i) => {
                const items = getItemsForType(s.type).filter(it => s.selectedItems.includes(it.id)).map(it => it.label);
                return `${i + 1}. ${s.type} (${s.dimensions}): ${items.join(', ')}${s.description ? ` — ${s.description}` : ''}`;
            }).join('\n');

            const sysMsg = isFencingDoc
                ? 'You are a Senior Proposal Editor for Coastal VA Fencing (100% Fully Insured — NEVER mention any license number). Polish the scope into crisp, coherent, executive English plain text without markdown symbols or dollar amounts.'
                : 'You are the Principal Marine Proposal Editor for Coastal VA Marine Construction LLC (VA DPOR Class A Lic #2705188660, Classifications: DRY, MCC, 100% Fully Licensed & Insured). Your job is to elevate the proposal into a sophisticated, cohesive, technically accurate executive document in plain English. Eliminate repetition, fix any Spanish/Spanglish or awkward phrasing, ensure all technical specs match the listed project sections with zero contradictions (never exclude anything that is included!), keep clear uppercase headings and clean "- " bullets, and output PLAIN TEXT ONLY with NO markdown (** or #) and NO dollar figures.';

            const userMsg = `DOCUMENT TYPE: ${isContractDoc ? 'Contract & Agreement' : 'Executive Proposal'}
CLIENT: ${clientName || 'Valued Client'}
SITE: ${clientAddress || 'Project Site'}
TONE: ${aiTone === 'engineering' ? 'Deep Technical Marine Engineering' : aiTone === 'concise' ? 'Concise & Direct Executive' : 'Sophisticated Executive Pro'}
${sectionsContext ? `\nACTUAL PROJECT SECTIONS:\n${sectionsContext}` : ''}
${aiSpecialNotes.trim() ? `\nADDITIONAL ESTIMATOR INSTRUCTIONS (INTEGRATE COHERENTLY):\n${aiSpecialNotes.trim()}` : ''}

CURRENT SCOPE DRAFT TO POLISH & MAKE COHERENT:
${scopeOfWork}

Return ONLY the polished plain-text document ready for PDF export.`;

            const res = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
                body: JSON.stringify({
                    model: "gpt-4o",
                    messages: [
                        { role: "system", content: sysMsg },
                        { role: "user", content: userMsg }
                    ],
                    temperature: 0.15
                })
            });
            const data = await res.json();
            if (data.error) throw new Error(data.error.message);
            const polished = String(data.choices?.[0]?.message?.content || '')
                .replace(/\*\*/g, '')
                .replace(/__/g, '')
                .replace(/```[a-z]*\n?/gi, '')
                .replace(/```/g, '')
                .trim();

            if (polished.length > 20) {
                setScopeOfWork(polished);
                showToast('success', 'Proposal polished & refined for executive coherence!');
            }
        } catch (err: any) {
            setErrorMsg('Polish error: ' + (err?.message || 'Failed to polish scope'));
        } finally {
            setIsPolishing(false);
        }
    };

    // ── BOLD & TITLE FORMATTING HELPERS (Works in Editor, Tap-to-Bold Preview, AND PDF Export!) ──
    const TITLE_LINE_REGEX = /^(PROJECT:|SCOPE OF WORK:|CONTRACT AGREEMENT & SCOPE OF WORK:|EXECUTIVE OVERVIEW:|SITE PREPARATION & MOBILIZATION:|QUALITY ASSURANCE & FINAL CLEANUP:|PROJECT INCLUSIONS:|PROJECT EXCLUSIONS:|STANDARD EXCLUSIONS:|PAYMENT TERMS:|OPTION\s+\d+|SECTION\s+\d+|\d+\s*[-.:]\s+[A-Z])/i;

    const isLineTitleCandidate = (rawLine: string): boolean => {
        const clean = rawLine.trim().replace(/^\*\*(.*)\*\*$/, '$1').trim();
        if (!clean || clean.startsWith('- ') || clean.startsWith('• ')) return false;
        if (TITLE_LINE_REGEX.test(clean)) return true;
        if (clean.endsWith(':') && clean.length <= 90) return true;
        if (clean.length >= 4 && clean.length <= 75 && clean === clean.toUpperCase() && /[A-Z]/.test(clean)) return true;
        return false;
    };

    // Toggle **bold** on selected text inside textarea (or on current line if no text selected)
    const handleToggleSelectionBold = () => {
        const ta = scopeTextareaRef.current;
        if (!ta) {
            handleAutoBoldTitles();
            return;
        }
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const text = scopeOfWork || '';

        if (start !== end) {
            const selected = text.slice(start, end);
            const before = text.slice(0, start);
            const after = text.slice(end);

            let nextText = '';
            let nextStart = start;
            let nextEnd = end;

            // Unwrap if selection itself is wrapped in **...**
            if (selected.startsWith('**') && selected.endsWith('**') && selected.length > 4) {
                const unwrapped = selected.slice(2, -2);
                nextText = before + unwrapped + after;
                nextEnd = start + unwrapped.length;
            } else if (before.endsWith('**') && after.startsWith('**')) {
                // Unwrap if ** are immediately outside selection
                nextText = before.slice(0, -2) + selected + after.slice(2);
                nextStart = start - 2;
                nextEnd = end - 2;
            } else {
                nextText = `${before}**${selected}**${after}`;
                nextStart = start + 2;
                nextEnd = end + 2;
            }

            setScopeOfWork(nextText);
            setTimeout(() => {
                ta.focus();
                ta.setSelectionRange(nextStart, nextEnd);
            }, 0);
        } else {
            // No selection -> toggle bold on the ENTIRE current line!
            const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
            const rawLineEnd = text.indexOf('\n', start);
            const lineEnd = rawLineEnd === -1 ? text.length : rawLineEnd;
            const line = text.slice(lineStart, lineEnd);
            const trimmed = line.trim();
            if (!trimmed) return;

            const leadingWs = line.slice(0, line.indexOf(trimmed));
            const isAlreadyBold = trimmed.startsWith('**') && trimmed.endsWith('**') && trimmed.length > 4;
            const replaced = isAlreadyBold
                ? leadingWs + trimmed.slice(2, -2)
                : `${leadingWs}**${trimmed}**`;

            const nextText = text.slice(0, lineStart) + replaced + text.slice(lineEnd);
            setScopeOfWork(nextText);
            setTimeout(() => {
                ta.focus();
                const caret = lineStart + replaced.length;
                ta.setSelectionRange(caret, caret);
            }, 0);
        }
    };

    // One-click: Auto-mark all section titles & headings in bold (**...**)
    const handleAutoBoldTitles = () => {
        if (!scopeOfWork.trim()) return;
        let boldedCount = 0;
        const lines = scopeOfWork.split('\n').map(line => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (isLineTitleCandidate(trimmed)) {
                boldedCount++;
                if (trimmed.startsWith('**') && trimmed.endsWith('**')) return line;
                const leadingWs = line.slice(0, line.indexOf(trimmed));
                return `${leadingWs}**${trimmed}**`;
            }
            return line;
        });
        setScopeOfWork(lines.join('\n'));
        showToast('success', `${boldedCount} title(s) marked in bold! Click "Preview Bold" or Export PDF to view.`);
    };

    // Toggle bold on a specific line index directly from the Interactive Bold Preview!
    const handleToggleLineBoldByIndex = (lineIdx: number) => {
        const lines = (scopeOfWork || '').split('\n');
        if (lineIdx < 0 || lineIdx >= lines.length) return;
        const line = lines[lineIdx];
        const trimmed = line.trim();
        if (!trimmed) return;

        const leadingWs = line.slice(0, line.indexOf(trimmed));
        const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('• ');
        if (isBullet) {
            const prefix = trimmed.slice(0, 2);
            const body = trimmed.slice(2).trim();
            const alreadyBold = body.startsWith('**') && body.endsWith('**') && body.length > 4;
            lines[lineIdx] = alreadyBold
                ? `${leadingWs}${prefix}${body.slice(2, -2)}`
                : `${leadingWs}${prefix}**${body}**`;
        } else {
            const alreadyBold = trimmed.startsWith('**') && trimmed.endsWith('**') && trimmed.length > 4;
            lines[lineIdx] = alreadyBold
                ? `${leadingWs}${trimmed.slice(2, -2)}`
                : `${leadingWs}**${trimmed}**`;
        }
        setScopeOfWork(lines.join('\n'));
    };

    // Parse inline **bold** segments for React Preview & PDF rendering
    const parseInlineBoldSegments = (text: string): { text: string; bold: boolean }[] => {
        const parts: { text: string; bold: boolean }[] = [];
        const regex = /\*\*(.+?)\*\*/g;
        let lastIdx = 0;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(text)) !== null) {
            if (m.index > lastIdx) {
                parts.push({ text: text.slice(lastIdx, m.index), bold: false });
            }
            parts.push({ text: m[1], bold: true });
            lastIdx = regex.lastIndex;
        }
        if (lastIdx < text.length) {
            parts.push({ text: text.slice(lastIdx), bold: false });
        }
        return parts.length > 0 ? parts : [{ text, bold: false }];
    };

    // PDF Generation - Premium Modern Formal Design (Supports Proposal, Contract & Fencing)
    const generatePDF = (overrideDocType?: 'proposal' | 'contract' | 'fencing', overrideDivision?: 'marine' | 'fencing') => {
        const activeDocType = overrideDocType || docType;
        const activeDivisionMode = overrideDivision || selectedDivision;
        const isContract = activeDocType === 'contract';
        const isFencing = activeDivisionMode === 'fencing' || activeDocType === 'fencing';

        const doc = new jsPDF({ format: 'letter', unit: 'mm' });
        const width = doc.internal.pageSize.getWidth();
        const height = doc.internal.pageSize.getHeight();
        const margin = 18;
        let y = 0;

        const NAVY: [number, number, number] = [10, 25, 47];
        const CYAN: [number, number, number] = [0, 180, 216];
        const BLACK: [number, number, number] = [15, 23, 42];
        const BODY: [number, number, number] = [55, 65, 81];
        const LABEL: [number, number, number] = [148, 163, 184];
        const LINE: [number, number, number] = [226, 232, 240];
        const ACCENT_GREEN: [number, number, number] = [16, 185, 129];
        const accentColor: [number, number, number] = isFencing ? ACCENT_GREEN : CYAN;

        // ── Draws compact header band ──
        const drawHeader = () => {
            // Dark navy band
            doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
            doc.rect(0, 0, width, 32, 'F');
            // Accent strip at bottom of band: Emerald for Fencing, Cyan for Marine
            doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
            doc.rect(0, 32, width, 1.2, 'F');

            doc.setFont("helvetica", "bold");
            doc.setFontSize(16);
            doc.setTextColor(255, 255, 255);
            doc.text(isFencing ? "COASTAL VA FENCING" : "COASTAL VA MARINE CONSTRUCTION", margin, 15);

            // Subtitle on left & License/Insurance on right (with safe margin to prevent collision)
            const rightEdge = width - margin;
            const licenseText = isFencing ? "100% FULLY INSURED" : "VA CLASS A LIC #2705188660 • 100% FULLY INSURED";
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.5);
            const licenseWidth = doc.getTextWidth(licenseText);
            const licenseStartX = rightEdge - licenseWidth;

            // Date on right (top line)
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8);
            doc.setTextColor(148, 163, 184);
            doc.text(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), rightEdge, 15, { align: 'right' });

            // License & Insured tag under date on right (bottom line)
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.5);
            doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
            doc.text(licenseText, rightEdge, 22, { align: 'right' });

            // Document Subtitle on left (bottom line)
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8);
            doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);

            // Ensure at least 10mm clear margin between left subtitle and right license tag
            const maxSubWidth = Math.max(30, licenseStartX - margin - 10);
            const prefix = isContract 
                ? (isFencing ? "FENCING CONTRACT" : "CONTRACT") 
                : (isFencing ? "FENCING PROPOSAL" : "PROPOSAL");
            const fullSub = projectTitle.trim()
                ? `${prefix} • ${projectTitle.trim().toUpperCase()}`
                : (isContract 
                    ? (isFencing ? "FENCING INSTALLATION CONTRACT & AGREEMENT" : "CONSTRUCTION CONTRACT & AGREEMENT") 
                    : (isFencing ? "FENCING INSTALLATION PROPOSAL" : "CONSTRUCTION PROPOSAL"));

            let subText = fullSub;
            if (doc.getTextWidth(subText) > maxSubWidth) {
                while (subText.length > 0 && doc.getTextWidth(subText + "...") > maxSubWidth) {
                    subText = subText.slice(0, -1).trimEnd();
                }
                subText += "...";
            }
            doc.text(subText, margin, 22);

            // Reset
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.setFont("helvetica", "normal");
            doc.setFontSize(10);
            y = 44;
        };

        // ── Draws page footer ──
        const drawFooter = () => {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7);
            doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
            const footerText = isFencing
                ? (isContract
                    ? "Coastal VA Fencing  •  Fencing Contract & Agreement  •  100% Fully Insured  •  Chesapeake, VA"
                    : "Coastal VA Fencing  •  100% Fully Insured  •  Chesapeake, VA")
                : (isContract
                    ? "Coastal VA Marine Construction LLC  •  Construction Contract  •  VA Class A Lic #2705188660  •  100% Fully Licensed & Insured"
                    : "Coastal VA Marine Construction  •  VA Class A Lic #2705188660  •  100% Fully Licensed & Insured  •  Chesapeake, VA");
            doc.text(footerText, width / 2, height - 8, { align: 'center' });
        };

        // ════════════════════════════════════
        //  PAGE 1 - COVER & SCOPE
        // ════════════════════════════════════
        drawHeader();

        const clientInfoStartY = y;

        // ── Client Info (Left Column) ──
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
        doc.text("PREPARED FOR", margin, y);
        y += 5;

        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
        const clientLines = doc.splitTextToSize(clientName || "Valued Client", 92);
        doc.text(clientLines, margin, y);
        y += (clientLines.length * 5) + 1;

        if (clientAddress) {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8.5);
            doc.setTextColor(BODY[0], BODY[1], BODY[2]);
            const addrLines = doc.splitTextToSize(clientAddress, 92);
            doc.text(addrLines, margin, y);
            y += (addrLines.length * 4) + 1;
        }

        if (projectTitle.trim()) {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(9.5);
            doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
            const titleLines = doc.splitTextToSize(`PROJECT: ${projectTitle.trim().toUpperCase()}`, 92);
            doc.text(titleLines, margin, y + 1);
            y += (titleLines.length * 4.2) + 2;
        } else {
            y += 2;
        }

        // ── Official Credential Card (Right Column) ──
        const cardX = 118;
        const cardY = clientInfoStartY - 3;
        const cardW = width - margin - cardX; // ~80mm
        const cardH = 26;

        // Clean light background + border
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
        doc.setLineWidth(0.4);
        doc.roundedRect(cardX, cardY, cardW, cardH, 2, 2, 'FD');

        // Top indicator bar inside card: Emerald for Fencing, Cyan for Marine
        doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
        doc.roundedRect(cardX, cardY, cardW, 1.2, 1, 1, 'F');

        if (isFencing) {
            // Header inside card
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.5);
            doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
            doc.text("100% FULLY INSURED", cardX + 4, cardY + 5.5);

            // Company line
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.5);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text("Coastal VA Fencing", cardX + 4, cardY + 10.5);

            // Services & Quality
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7);
            doc.setTextColor(BODY[0], BODY[1], BODY[2]);
            doc.text("Residential & Commercial Fencing", cardX + 4, cardY + 15);
            doc.text("Quality Materials & Professional Installation", cardX + 4, cardY + 19);

            // Insurance status
            doc.setFont("helvetica", "bold");
            doc.setFontSize(6.8);
            doc.setTextColor(ACCENT_GREEN[0], ACCENT_GREEN[1], ACCENT_GREEN[2]);
            doc.text("100% General Liability & Workers' Comp", cardX + 4, cardY + 23);
        } else {
            // Header inside card
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7);
            doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
            doc.text("LICENSED & 100% FULLY INSURED", cardX + 4, cardY + 5.5);

            // Commonwealth line
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.5);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text("Commonwealth of Virginia — DPOR", cardX + 4, cardY + 10.5);

            // License & Classifications
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7);
            doc.setTextColor(BODY[0], BODY[1], BODY[2]);
            doc.text("Class A Contractor Lic #2705188660", cardX + 4, cardY + 15);
            doc.text("Classifications: DRY, MCC (Marine)", cardX + 4, cardY + 19);

            // Insurance status
            doc.setFont("helvetica", "bold");
            doc.setFontSize(6.8);
            doc.setTextColor(ACCENT_GREEN[0], ACCENT_GREEN[1], ACCENT_GREEN[2]);
            doc.text("100% General Liability & Workers' Comp", cardX + 4, cardY + 23);
        }

        // Ensure y is below both the client info and the credential card
        y = Math.max(y, cardY + cardH + 4);

        // Thin separator across page
        doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
        doc.setLineWidth(0.3);
        doc.line(margin, y, width - margin, y);
        y += 8;

        // ── Scope of Work / Contract Scope ──
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
        const scopeHeading = isContract 
            ? (isFencing ? "FENCING CONTRACT SCOPE & SPECIFICATIONS" : "CONTRACT SCOPE OF WORK & SPECIFICATIONS") 
            : (isFencing ? "FENCING SCOPE OF WORK & SPECIFICATIONS" : "SCOPE OF WORK & SPECIFICATIONS");
        doc.text(scopeHeading, margin, y);
        y += 3;
        // Underline for section heading: Emerald for Fencing, Cyan for Marine
        doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]);
        doc.setLineWidth(0.6);
        doc.line(margin, y, margin + (isContract ? (isFencing ? 85 : 78) : (isFencing ? 74 : 60)), y);
        doc.setLineWidth(0.2);
        y += 7;

        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(BODY[0], BODY[1], BODY[2]);

        let displayScope = isContract
            ? (scopeOfWork || '')
                .replace(/^PROJECT:\s*(.+?)(?:\s+PROPOSAL)(.*?)$/im, 'PROJECT: $1 CONTRACT & AGREEMENT$2')
                .replace(/^SCOPE OF WORK:/im, 'CONTRACT AGREEMENT & SCOPE OF WORK:')
                .replace(/(?:^|\n)\s*(?:OPTION\s+(\d+)|\b(\d+))\s*[-.:]\s*/gim, (match, p1, p2) => `\nSECTION ${p1 || p2} - `)
                .replace(/(?:is pleased to present|hereby presents|presents)\s+(?:this\s+)?proposal\s+(?:for)?/gi, 'enters into this agreement and contract for ')
                .replace(/is pleased to present this proposal/gi, 'enters into this contract agreement')
                .replace(/this proposal/gi, 'this contract agreement')
                .replace(/our proposal/gi, 'our contract agreement')
            : (scopeOfWork || '')
                .replace(/^PROJECT:\s*(.+?)(?:\s+CONTRACT\s*&\s*AGREEMENT|\s+CONTRACT)(.*?)$/im, 'PROJECT: $1 PROPOSAL$2')
                .replace(/^CONTRACT AGREEMENT & SCOPE OF WORK:/im, 'SCOPE OF WORK:')
                .replace(/(?:^|\n)\s*SECTION\s+(\d+)\s*[-.:]\s*/gim, (match, p1) => `\n${p1} - `)
                .replace(/enters into this agreement and contract for\s*/gi, 'is pleased to present this proposal for ')
                .replace(/enters into this contract agreement/gi, 'is pleased to present this proposal')
                .replace(/this contract agreement/gi, 'this proposal')
                .replace(/our contract agreement/gi, 'our proposal');

        if (isFencing) {
            // Clean out any accidental marine company names or licenses if present in scopeOfWork
            // (NEVER overwrite the user's edited STANDARD EXCLUSIONS!)
            displayScope = displayScope
                .replace(/Coastal VA Marine Construction LLC/gi, 'Coastal VA Fencing')
                .replace(/Coastal VA Marine Construction/gi, 'Coastal VA Fencing')
                .replace(/\(?Commonwealth of Virginia (?:DPOR )?Class A Contractor Lic #2705188660,?\s*100% Fully Licensed & Insured\)?/gi, '(100% Fully Insured)')
                .replace(/\(?VA Class A Lic #2705188660 • 100% Fully Insured\)?/gi, '(100% Fully Insured)')
                .replace(/Class A Lic #2705188660/gi, '100% Fully Insured')
                .replace(/Lic #2705188660/gi, '');
        }
        // Render structured executive scope with full-line bold headings, inline **bold** segments, visual spacing, and bullet indentation
        const rawParagraphs = displayScope.split('\n');
        const headingRegex = /^(PROJECT:|SCOPE OF WORK:|CONTRACT AGREEMENT & SCOPE OF WORK:|EXECUTIVE OVERVIEW:|SITE PREPARATION & MOBILIZATION:|QUALITY ASSURANCE & FINAL CLEANUP:|PROJECT INCLUSIONS:|PROJECT EXCLUSIONS:|STANDARD EXCLUSIONS:|PAYMENT TERMS:|OPTION\s+\d+|SECTION\s+\d+|\d+\s*[-.:]\s+[A-Z])/i;

        for (let pIdx = 0; pIdx < rawParagraphs.length; pIdx++) {
            const rawLine = rawParagraphs[pIdx];
            const trimmed = rawLine.trim();

            if (!trimmed) {
                y += 2.2;
                continue;
            }

            const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('• ');
            const withoutBullet = isBullet ? trimmed.replace(/^[-•]\s*/, '') : trimmed;
            const isExplicitFullBold = withoutBullet.startsWith('**') && withoutBullet.endsWith('**') && withoutBullet.length > 4 && !withoutBullet.slice(2, -2).includes('**');
            const strippedForHeadingCheck = withoutBullet.replace(/\*\*/g, '').trim();
            const isAutoHeading = !isBullet && headingRegex.test(strippedForHeadingCheck);
            const isHeading = isAutoHeading || (!isBullet && isExplicitFullBold);
            const hasInlineBold = !isHeading && /\*\*.+?\*\*/.test(withoutBullet);

            if (isHeading && pIdx > 0) {
                y += 1.8;
            }

            const textX = isBullet ? margin + 3.5 : margin;
            const maxLineW = width - margin - textX;

            if (!hasInlineBold) {
                const fontStyle = (isHeading || isExplicitFullBold) ? 'bold' : 'normal';
                const fontSize = isHeading ? 9.3 : 8.6;
                const textColor = (isHeading || isExplicitFullBold) ? NAVY : BODY;
                doc.setFont("helvetica", fontStyle);
                doc.setFontSize(fontSize);
                doc.setTextColor(textColor[0], textColor[1], textColor[2]);

                const cleanText = withoutBullet.replace(/\*\*/g, '');
                const wrapped = doc.splitTextToSize(cleanText, maxLineW);

                for (let wIdx = 0; wIdx < wrapped.length; wIdx++) {
                    if (y > height - 24) {
                        drawFooter();
                        doc.addPage();
                        drawHeader();
                        doc.setFont("helvetica", fontStyle);
                        doc.setFontSize(fontSize);
                        doc.setTextColor(textColor[0], textColor[1], textColor[2]);
                    }
                    if (isBullet && wIdx === 0) {
                        doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                        doc.setFont("helvetica", "bold");
                        doc.text("•", margin + 0.8, y);
                        doc.setTextColor(textColor[0], textColor[1], textColor[2]);
                        doc.setFont("helvetica", fontStyle);
                    }
                    doc.text(wrapped[wIdx], textX, y);
                    y += isHeading ? 4.9 : 4.3;
                }
            } else {
                // Inline mixed bold & normal segments with exact word-by-word PDF wrapping
                const segments = parseInlineBoldSegments(withoutBullet);
                const tokens: { word: string; bold: boolean }[] = [];
                segments.forEach(seg => {
                    const pieces = seg.text.split(/(\s+)/).filter(p => p.length > 0);
                    pieces.forEach(p => tokens.push({ word: p, bold: seg.bold }));
                });

                const fontSize = 8.6;
                doc.setFontSize(fontSize);
                const builtLines: { word: string; bold: boolean }[][] = [];
                let curLine: { word: string; bold: boolean }[] = [];
                let curW = 0;

                for (const tok of tokens) {
                    doc.setFont("helvetica", tok.bold ? "bold" : "normal");
                    const tokW = doc.getTextWidth(tok.word);
                    if (curLine.length > 0 && curW + tokW > maxLineW && tok.word.trim().length > 0) {
                        builtLines.push(curLine);
                        curLine = tok.word.trim().length > 0 ? [tok] : [];
                        curW = tok.word.trim().length > 0 ? tokW : 0;
                    } else {
                        if (curLine.length === 0 && tok.word.trim().length === 0) continue;
                        curLine.push(tok);
                        curW += tokW;
                    }
                }
                if (curLine.length > 0) builtLines.push(curLine);

                for (let lIdx = 0; lIdx < builtLines.length; lIdx++) {
                    if (y > height - 24) {
                        drawFooter();
                        doc.addPage();
                        drawHeader();
                        doc.setFontSize(fontSize);
                    }
                    if (isBullet && lIdx === 0) {
                        doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                        doc.setFont("helvetica", "bold");
                        doc.text("•", margin + 0.8, y);
                    }
                    let cursorX = textX;
                    for (const tok of builtLines[lIdx]) {
                        doc.setFont("helvetica", tok.bold ? "bold" : "normal");
                        const c = tok.bold ? NAVY : BODY;
                        doc.setTextColor(c[0], c[1], c[2]);
                        doc.text(tok.word, cursorX, y);
                        cursorX += doc.getTextWidth(tok.word);
                    }
                    y += 4.3;
                }
            }
        }

        drawFooter();

        // ════════════════════════════════════
        //  PAGE 2 - FINANCIALS & TERMS
        // ════════════════════════════════════
        if (isContract) {
            // ── CONTRACT MODE ──
            doc.addPage();
            drawHeader();
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);

            y = 50;
            doc.setFont("helvetica", "bold");
            doc.setFontSize(12);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text(isFencing ? "FENCING CONTRACT TERMS & AGREEMENT" : "CONTRACT TERMS & AGREEMENT", width / 2, y, { align: 'center' });
            y += 4;
            doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]);
            doc.setLineWidth(0.6);
            doc.line(width / 2 - 40, y, width / 2 + 40, y);
            doc.setLineWidth(0.2);
            y += 10;

            const contractTotal = (aiEstimatedTotal > 0 ? aiEstimatedTotal : grandTotal) || 0;
            const safeDownPct = downPaymentEnabled ? Math.max(1, Math.min(90, Number(downPaymentPercent) || 10)) : 0;
            const downPaymentAmount = safeDownPct > 0 ? contractTotal * (safeDownPct / 100) : 0;
            const retainageAmount = contractTotal * 0.10;
            const wordsTotal = numberToEnglishWords(contractTotal);

            // Optional Itemized Breakdown
            if (showProjectSummary && sections.length > 0) {
                doc.setFont("helvetica", "bold");
                doc.setFontSize(8);
                doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
                doc.text("ITEMIZED WORK SPECIFICATIONS", margin, y);
                doc.text("AMOUNT", width - margin, y, { align: 'right' });
                y += 3;
                doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
                doc.line(margin, y, width - margin, y);
                y += 5;

                sections.forEach((s, idx) => {
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(9);
                    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.text(`Section ${idx + 1}: ${s.type}`, margin, y);
                    doc.text(`$${formatUSD(Number(s.price) || 0, true)}`, width - margin, y, { align: 'right' });

                    const unitLabel = s.type.toLowerCase().includes('dock') 
                        ? 'SQF' 
                        : (s.type.toLowerCase().includes('bulkhead') || s.type.toLowerCase().includes('rip-rap') || s.type.toLowerCase().includes('handrail') || s.type.toLowerCase().includes('fence')) 
                            ? 'LF' 
                            : 'Units';
                    const rawDims = (s.dimensions || '').trim();
                    let dimsStr = '';
                    if (rawDims) {
                        const lowerDims = rawDims.toLowerCase();
                        const lowerUnit = unitLabel.toLowerCase();
                        if (lowerDims.includes(lowerUnit) || lowerDims.includes('sqf') || lowerDims.includes('sq ft') || lowerDims.includes('lf') || lowerDims.includes('feet') || lowerDims.includes('unit') || lowerDims.includes('qty')) {
                            dimsStr = rawDims;
                        } else {
                            dimsStr = `${rawDims} ${unitLabel}`;
                        }
                    }
                    let detailStr = '';
                    if (s.description && s.description.trim()) {
                        detailStr = dimsStr ? `${dimsStr} — ${s.description.trim()}` : s.description.trim();
                    } else {
                        const items = getItemsForType(s.type).filter(i => s.selectedItems.includes(i.id)).map(i => i.label);
                        if (items.length > 0) {
                            detailStr = dimsStr ? `${dimsStr} — ${items.slice(0, 3).join(', ')}` : items.slice(0, 3).join(', ');
                        } else {
                            detailStr = dimsStr;
                        }
                    }

                    if (detailStr) {
                        y += 4;
                        doc.setFont("helvetica", "normal");
                        doc.setFontSize(7.5);
                        doc.setTextColor(BODY[0], BODY[1], BODY[2]);
                        const linesDesc = doc.splitTextToSize(detailStr, width - margin * 2 - 35);
                        doc.text(linesDesc, margin + 2, y);
                        y += (linesDesc.length * 3.5) + 3;
                    } else {
                        y += 6;
                    }
                });

                if (adjustments > 0) {
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(9);
                    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.text("Additional Work / Adjustments", margin, y);
                    doc.text(`$${formatUSD(adjustments, true)}`, width - margin, y, { align: 'right' });
                    y += 6;
                }

                y += 2;
                doc.setDrawColor(NAVY[0], NAVY[1], NAVY[2]);
                doc.setLineWidth(0.4);
                doc.line(margin, y, width - margin, y);
                doc.setLineWidth(0.2);
                y += 7;
            }

            // Check if there is enough space on this page for Payment Terms and the Contract Table (~130mm when down payment enabled)
            const requiredTermsHeight = safeDownPct > 0 ? 132 : 114;
            if (y + requiredTermsHeight > height - 25) {
                drawFooter();
                doc.addPage();
                drawHeader();
                y = 50;
            }

            // ── PAYMENT TERMS SECTION ──
            doc.setFont("helvetica", "bold");
            doc.setFontSize(9.5);
            doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
            doc.text("Payment Terms:", margin, y);
            y += 4.5;

            doc.setFont("helvetica", "normal");
            doc.setFontSize(8.5);
            doc.setTextColor(BODY[0], BODY[1], BODY[2]);

            if (safeDownPct > 0) {
                const dpLines = doc.splitTextToSize(
                    `1. Down Payment (${safeDownPct}%): A ${safeDownPct}% upfront down payment ($${formatUSD(downPaymentAmount, true)}) is required upon signing this contract to schedule the project and mobilize materials.`,
                    width - margin * 2
                );
                doc.setFont("helvetica", "bold");
                doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
                doc.text(dpLines, margin, y);
                y += (dpLines.length * 4.2) + 2;

                doc.setFont("helvetica", "normal");
                doc.setTextColor(BODY[0], BODY[1], BODY[2]);
                const pLines1 = doc.splitTextToSize(
                    "2. Progressive Payments: Following the initial down payment, payments will be made progressively based on the percentage of work completed. Invoices will be issued every Thursday, with payment due on Friday.",
                    width - margin * 2
                );
                doc.text(pLines1, margin, y);
                y += (pLines1.length * 4.2) + 2;

                const pLines2 = doc.splitTextToSize(
                    `3. Final Retainage (10%): A 10% retainage ($${formatUSD(retainageAmount, true)}) will be withheld until completion of a final inspection and when the Client is 100% satisfied with the work.`,
                    width - margin * 2
                );
                doc.text(pLines2, margin, y);
                y += (pLines2.length * 4.2) + 5;
            } else {
                const pLines1 = doc.splitTextToSize("Payments will be made progressively based on the percentage of work completed. Invoices will be issued every Thursday, with payment due on Friday.", width - margin * 2);
                doc.text(pLines1, margin, y);
                y += (pLines1.length * 4.2) + 2;

                const pLines2 = doc.splitTextToSize(`A 10% retainage ($${formatUSD(retainageAmount, true)}) will be withheld from all progressive payments and will be paid upon completion of a final inspection and when the Client is 100% satisfied with the work.`, width - margin * 2);
                doc.text(pLines2, margin, y);
                y += (pLines2.length * 4.2) + 6;
            }

            // ── FORMAL CONTRACT AGREEMENT TABLE (Exact layout from Image 2) ──
            const tblX = margin;
            const tblW = width - margin * 2;
            const curStartY = y;

            const row1H = 9;
            const row2H = 9;

            const legalText = "According to the specifications submitted, all work will be completed in a professional manner, by standard practices. Any alteration or deviation from the above specifications involving extra costs will be executed only upon written change orders and will become an additional charge over and above the proposed bid. According to this agreement, if either party commences legal action to enforce its rights, the prevailing party in said legal action shall be entitled to recover its reasonable attorney's fees and the costs of litigation relating to said legal action, as determined by a court of competent jurisdiction.";
            const legalLines = doc.splitTextToSize(legalText, tblW - 8);
            const row3H = (legalLines.length * 3.8) + 6;

            const retainageClauseText = safeDownPct > 0
                ? `Down Payment & Retainage Terms: A ${safeDownPct}% upfront down payment ($${formatUSD(downPaymentAmount, true)}) is due upon contract signing, followed by progressive payments based on work completed, and a final ten percent (10%) retainage ($${formatUSD(retainageAmount, true)}) withheld until final inspection and when the Client is 100% satisfied.`
                : `Retainage Terms: A ten percent (10%) retainage of the total contract price ($${formatUSD(retainageAmount, true)}) shall be withheld and will become due and payable upon final inspection and when the Client is 100% satisfied.`;
            const retainageLines = doc.splitTextToSize(retainageClauseText, tblW - 8);
            const row4H = (retainageLines.length * 3.8) + 6;

            const row5H = 20; // Signatures
            const row6H = 10; // Dates

            const totalTblH = row1H + row2H + row3H + row4H + row5H + row6H;

            // Draw outer border
            doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
            doc.setLineWidth(0.4);
            doc.rect(tblX, curStartY, tblW, totalTblH);

            let rowY = curStartY;

            // Row 1: The Client agrees to pay...
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8.5);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text(`The Client agrees to pay the total sum of $${formatUSD(contractTotal, true)} for the completion of the work described in this agreement.`, tblX + 4, rowY + 6);
            rowY += row1H;
            doc.line(tblX, rowY, tblX + tblW, rowY);

            // Row 2: Words (shaded gray background)
            doc.setFillColor(241, 245, 249);
            doc.rect(tblX, rowY, tblW, row2H, 'F');
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8.5);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text(wordsTotal, tblX + 4, rowY + 6);
            rowY += row2H;
            doc.line(tblX, rowY, tblX + tblW, rowY);

            // Row 3: Legal Clause
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.5);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text(legalLines, tblX + 4, rowY + 4.5);
            rowY += row3H;
            doc.line(tblX, rowY, tblX + tblW, rowY);

            // Row 4: Retainage Clause
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.5);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text(retainageLines, tblX + 4, rowY + 4.5);
            rowY += row4H;
            doc.line(tblX, rowY, tblX + tblW, rowY);

            // Row 5: Signatures (2 columns)
            const halfW = tblW / 2;
            doc.line(tblX + halfW, rowY, tblX + halfW, rowY + row5H + row6H);

            doc.setFont("helvetica", "bold");
            doc.setFontSize(8);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text("Signature", tblX + 4, rowY + 5.5);

            doc.text("Signature", tblX + halfW + 4, rowY + 5.5);
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.5);
            doc.setTextColor(BODY[0], BODY[1], BODY[2]);
            doc.text(isFencing ? "*Coastal VA Fencing" : "*Coastal VA Marine Construction", tblX + tblW - 6, rowY + 16, { align: 'right' });

            rowY += row5H;
            doc.line(tblX, rowY, tblX + tblW, rowY);

            // Row 6: Dates (2 columns)
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text("Date:", tblX + 4, rowY + 6.5);
            doc.text("Date:", tblX + halfW + 4, rowY + 6.5);

            y = curStartY + totalTblH + 8;
            drawFooter();
        } else {
            // ── PROPOSAL MODE ──
            doc.addPage();
            drawHeader();
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);

            // Center title
            y = 54;
            doc.setFont("helvetica", "bold");
            doc.setFontSize(12);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text("INVESTMENT SUMMARY", width / 2, y, { align: 'center' });
            y += 4;
            doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]);
            doc.setLineWidth(0.6);
            doc.line(width / 2 - 30, y, width / 2 + 30, y);
            doc.setLineWidth(0.2);
            y += 12;

            // ── Itemized breakdown (conditional) ──
            if (showProjectSummary && sections.length > 0) {
                const cbSize = 6;
                const cbX = width - margin - cbSize;
                const amountRight = cbX - 4;

                // Table header
                doc.setFont("helvetica", "bold");
                doc.setFontSize(7.5);
                doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
                doc.text("# / DESCRIPTION", margin, y);
                doc.text("AMOUNT", amountRight, y, { align: 'right' });
                y += 3;
                doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
                doc.line(margin, y, width - margin, y);
                y += 6;

                // Rows with numbered title, detailed description, amount, and checkbox
                sections.forEach((s, idx) => {
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(9.5);
                    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.text(`${idx + 1}. ${s.type}`, margin, y);

                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(9.5);
                    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.text(`$${formatUSD(Number(s.price) || 0)}`, amountRight, y, { align: 'right' });

                    // Checkbox box next to amount
                    doc.setDrawColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.setLineWidth(0.6);
                    doc.rect(cbX, y - 4.5, cbSize, cbSize);
                    doc.setLineWidth(0.2);

                    const unitLabel = s.type.toLowerCase().includes('dock') 
                        ? 'SQF' 
                        : (s.type.toLowerCase().includes('bulkhead') || s.type.toLowerCase().includes('rip-rap') || s.type.toLowerCase().includes('handrail') || s.type.toLowerCase().includes('fence')) 
                            ? 'LF' 
                            : 'Units';
                    const rawDims = (s.dimensions || '').trim();
                    let dimsStr = '';
                    if (rawDims) {
                        const lowerDims = rawDims.toLowerCase();
                        const lowerUnit = unitLabel.toLowerCase();
                        if (lowerDims.includes(lowerUnit) || lowerDims.includes('sqf') || lowerDims.includes('sq ft') || lowerDims.includes('lf') || lowerDims.includes('feet') || lowerDims.includes('unit') || lowerDims.includes('qty')) {
                            dimsStr = rawDims;
                        } else {
                            dimsStr = `${rawDims} ${unitLabel}`;
                        }
                    }
                    let detailStr = '';

                    if (s.description && s.description.trim()) {
                        detailStr = dimsStr ? `${dimsStr} — ${s.description.trim()}` : s.description.trim();
                    } else {
                        const items = getItemsForType(s.type).filter(i => s.selectedItems.includes(i.id)).map(i => i.label);
                        if (items.length > 0) {
                            detailStr = dimsStr ? `${dimsStr} — ${items.slice(0, 3).join(', ')}` : items.slice(0, 3).join(', ');
                        } else {
                            detailStr = dimsStr;
                        }
                    }

                    if (detailStr) {
                        y += 4.5;
                        doc.setFont("helvetica", "normal");
                        doc.setFontSize(8);
                        doc.setTextColor(BODY[0], BODY[1], BODY[2]);
                        const descLines = doc.splitTextToSize(detailStr, width - margin * 2 - 40);
                        doc.text(descLines, margin + 3, y);
                        y += (descLines.length * 3.8) + 4.5;
                    } else {
                        y += 7.5;
                    }
                });

                if (adjustments > 0) {
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(9.5);
                    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.text("Additional Work / Adjustments", margin, y);

                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(9.5);
                    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.text(`$${formatUSD(adjustments)}`, amountRight, y, { align: 'right' });

                    doc.setDrawColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.setLineWidth(0.6);
                    doc.rect(cbX, y - 4.5, cbSize, cbSize);
                    doc.setLineWidth(0.2);

                    if (otherWorkDescription && otherWorkDescription.trim()) {
                        y += 4.5;
                        doc.setFont("helvetica", "normal");
                        doc.setFontSize(8);
                        doc.setTextColor(BODY[0], BODY[1], BODY[2]);
                        const otherLines = doc.splitTextToSize(otherWorkDescription.trim(), width - margin * 2 - 40);
                        doc.text(otherLines, margin + 3, y);
                        y += (otherLines.length * 3.8) + 4.5;
                    } else {
                        y += 7.5;
                    }
                }

                // Solid divider line below options
                y += 2;
                doc.setDrawColor(NAVY[0], NAVY[1], NAVY[2]);
                doc.setLineWidth(0.6);
                doc.line(margin, y, width - margin, y);
                doc.setLineWidth(0.2);
                y += 18;

                // Selected Option Total line with handwritten line
                const totalLineEnd = width - margin;
                const totalLineStart = width / 2 - 2;
                const dollarX = totalLineStart - 8;
                const labelX = dollarX - 8;

                doc.setFont("helvetica", "bold");
                doc.setFontSize(11.5);
                doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                doc.text("SELECTED TOTAL", labelX, y, { align: 'right' });
                doc.text("$", dollarX, y);

                doc.setDrawColor(NAVY[0], NAVY[1], NAVY[2]);
                doc.setLineWidth(0.7);
                doc.line(totalLineStart, y + 1, totalLineEnd, y + 1);
                doc.setLineWidth(0.2);

                y += 22;
            } else {
                // ── Total Box — shown when proposal is lump sum (not itemized options) ──
                const boxW = 130;
                const boxH = 52;
                const boxX = (width - boxW) / 2;

                // Navy background
                doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
                doc.roundedRect(boxX, y, boxW, boxH, 4, 4, 'F');

                // Accent line at top
                doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.roundedRect(boxX, y, boxW, 2, 4, 4, 'F');
                // Cover bottom rounding of accent
                doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
                doc.rect(boxX, y + 1.5, boxW, 3, 'F');

                // Label
                doc.setFont("helvetica", "bold");
                doc.setFontSize(8);
                doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.text("TOTAL PROPOSED INVESTMENT", width / 2, y + 16, { align: 'center' });

                // Amount
                doc.setFont("helvetica", "bold");
                doc.setFontSize(32);
                doc.setTextColor(255, 255, 255);
                doc.text(`$${formatUSD(aiEstimatedTotal > 0 ? aiEstimatedTotal : grandTotal)}`, width / 2, y + 35, { align: 'center' });

                // Small note under amount
                doc.setFont("helvetica", "normal");
                doc.setFontSize(7);
                doc.setTextColor(148, 163, 184);
                doc.text("All materials, labor & equipment included", width / 2, y + 43, { align: 'center' });

                y += boxH + 16;
            }

            // ── Validity ──
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8);
            doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
            doc.text("This proposal is valid for 30 days from the date of issue.", width / 2, y, { align: 'center' });
            y += 6;
            doc.text("Prices are subject to change based on material availability and site conditions.", width / 2, y, { align: 'center' });
            y += 20;

            // ── Signature Block ──
            const sigLineLen = 72;
            const sigLeftX = margin + 5;
            const sigRightX = width - margin - sigLineLen - 5;

            doc.setDrawColor(NAVY[0], NAVY[1], NAVY[2]);
            doc.setLineWidth(0.4);
            doc.line(sigLeftX, y, sigLeftX + sigLineLen, y);
            doc.line(sigRightX, y, sigRightX + sigLineLen, y);
            y += 5;

            doc.setFont("helvetica", "bold");
            doc.setFontSize(7);
            doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
            doc.text("CLIENT SIGNATURE & DATE", sigLeftX, y);
            doc.text(isFencing ? "COASTAL VA FENCING & DATE" : "COASTAL VA REPRESENTATIVE & DATE", sigRightX, y);

            y += 8;
            doc.setFont("helvetica", "normal");
            doc.setFontSize(6.8);
            doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
            const disclaimerText = isFencing
                ? "Coastal VA Fencing maintains 100% Comprehensive General Liability and Workers' Compensation coverage on all fencing projects."
                : "Coastal VA Marine Construction LLC is a licensed Class A Contractor in Virginia (DPOR Lic #2705188660) and maintains 100% Comprehensive General Liability and Workers' Compensation coverage on all projects.";
            doc.text(disclaimerText, width / 2, y, { align: 'center', maxWidth: width - margin * 2 });

            drawFooter();
        }

        // ════════════════════════════════════
        //  PAGE 3+ - PROJECT SITE PHOTOS & ATTACHMENTS (if any)
        // ════════════════════════════════════
        if (attachedPhotos.length > 0) {
            const isSingle = attachedPhotos.length === 1;

            if (isSingle) {
                // Single large photo display
                doc.addPage();
                drawHeader();

                let py = 48;
                doc.setFont("helvetica", "bold");
                doc.setFontSize(12);
                doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                doc.text("PROJECT SITE PHOTOS & ATTACHMENTS", width / 2, py, { align: 'center' });
                py += 3;

                doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.setLineWidth(0.6);
                doc.line(width / 2 - 35, py, width / 2 + 35, py);
                doc.setLineWidth(0.2);
                py += 6;

                doc.setFont("helvetica", "normal");
                doc.setFontSize(8);
                doc.setTextColor(BODY[0], BODY[1], BODY[2]);
                doc.text("Visual documentation, site conditions, and reference attachments.", width / 2, py, { align: 'center' });
                py += 8;

                const photo = attachedPhotos[0];
                const cardW = 150;
                const cardH = 130;
                const imgH = 110;
                const cardX = (width - cardW) / 2;
                const cardY = py + 4;

                doc.setFillColor(255, 255, 255);
                doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
                doc.setLineWidth(0.3);
                doc.roundedRect(cardX, cardY, cardW, cardH, 2, 2, 'FD');

                const pad = 2;
                const imgX = cardX + pad;
                const imgY = cardY + pad;
                const imgW = cardW - pad * 2;
                const availableImgH = imgH - pad;

                try {
                    doc.addImage(photo.dataUrl, 'JPEG', imgX, imgY, imgW, availableImgH, undefined, 'FAST');
                } catch (imgErr) {
                    console.warn('Could not add image to PDF:', imgErr);
                }

                // Photo number badge
                doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
                doc.roundedRect(imgX + 3, imgY + 3, 20, 5, 1, 1, 'F');
                doc.setFont("helvetica", "bold");
                doc.setFontSize(6.5);
                doc.setTextColor(255, 255, 255);
                doc.text("PHOTO 1", imgX + 10, imgY + 6.5, { align: 'center' });

                // Caption divider
                doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
                doc.line(cardX, cardY + imgH, cardX + cardW, cardY + imgH);

                // Caption
                const captionText = (photo.caption && photo.caption.trim()) ? photo.caption.trim() : (photo.name || 'Photo Attachment 1');
                doc.setFont("helvetica", photo.caption ? "bold" : "normal");
                doc.setFontSize(8.5);
                doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                const capLines = doc.splitTextToSize(captionText, cardW - 10);
                doc.text(capLines.slice(0, 2), width / 2, cardY + imgH + 7, { align: 'center' });

                drawFooter();
            } else {
                // Multi-photo grid: up to 4 per page (2 columns x 2 rows)
                const photosPerPage = 4;
                const totalPhotoPages = Math.ceil(attachedPhotos.length / photosPerPage);

                for (let pageIdx = 0; pageIdx < totalPhotoPages; pageIdx++) {
                    doc.addPage();
                    drawHeader();

                    let py = 48;
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(12);
                    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                    doc.text("PROJECT SITE PHOTOS & ATTACHMENTS", width / 2, py, { align: 'center' });
                    py += 3;

                    doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]);
                    doc.setLineWidth(0.6);
                    doc.line(width / 2 - 35, py, width / 2 + 35, py);
                    doc.setLineWidth(0.2);
                    py += 6;

                    doc.setFont("helvetica", "normal");
                    doc.setFontSize(8);
                    doc.setTextColor(BODY[0], BODY[1], BODY[2]);
                    doc.text("Visual documentation, site conditions, and reference attachments.", width / 2, py, { align: 'center' });
                    py += 8;

                    const pagePhotos = attachedPhotos.slice(pageIdx * photosPerPage, (pageIdx + 1) * photosPerPage);

                    const gridGapX = 8;
                    const gridGapY = 8;
                    const colW = (width - margin * 2 - gridGapX) / 2; // ~86mm
                    const cardH = 88;
                    const imgH = 70;

                    pagePhotos.forEach((photo, idx) => {
                        const globalIdx = pageIdx * photosPerPage + idx;
                        const col = idx % 2;
                        const row = Math.floor(idx / 2);
                        const cardX = margin + col * (colW + gridGapX);
                        const cardY = py + row * (cardH + gridGapY);

                        // Card box
                        doc.setFillColor(255, 255, 255);
                        doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
                        doc.setLineWidth(0.3);
                        doc.roundedRect(cardX, cardY, colW, cardH, 2, 2, 'FD');

                        const pad = 2;
                        const imgX = cardX + pad;
                        const imgY = cardY + pad;
                        const imgW = colW - pad * 2;
                        const availableImgH = imgH - pad;

                        try {
                            doc.addImage(photo.dataUrl, 'JPEG', imgX, imgY, imgW, availableImgH, undefined, 'FAST');
                        } catch (imgErr) {
                            console.warn('Could not add image to PDF:', imgErr);
                        }

                        // Badge
                        doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
                        doc.roundedRect(imgX + 2, imgY + 2, 17, 4.5, 1, 1, 'F');
                        doc.setFont("helvetica", "bold");
                        doc.setFontSize(6);
                        doc.setTextColor(255, 255, 255);
                        doc.text(`PHOTO ${globalIdx + 1}`, imgX + 8.5, imgY + 5.2, { align: 'center' });

                        // Caption divider
                        doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
                        doc.line(cardX, cardY + imgH, cardX + colW, cardY + imgH);

                        // Caption text
                        const captionText = (photo.caption && photo.caption.trim()) ? photo.caption.trim() : (photo.name || `Photo ${globalIdx + 1}`);
                        doc.setFont("helvetica", photo.caption ? "bold" : "normal");
                        doc.setFontSize(7.5);
                        doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
                        const capLines = doc.splitTextToSize(captionText, colW - 6);
                        doc.text(capLines.slice(0, 2), cardX + colW / 2, cardY + imgH + 5.5, { align: 'center' });
                    });

                    drawFooter();
                }
            }
        }

        // Sanitize filename to avoid invalid OS characters
        const cleanFileName = (str: string): string => {
            return (str || '')
                .replace(/[\\/:*?"<>|]/g, '')
                .replace(/\s+/g, ' ')
                .trim();
        };

        // When exporting proposals -> name with Project Address (e.g. 123 Ocean Dr.pdf)
        // When exporting contracts -> name with Contract and Project Address (e.g. Contract - 123 Ocean Dr.pdf)
        // When exporting fencing -> name with Fencing and Project Address (e.g. Fencing - 123 Ocean Dr.pdf)
        let baseName = '';
        const addr = cleanFileName(clientAddress) || cleanFileName(projectTitle) || cleanFileName(clientName);
        if (isContract) {
            baseName = addr ? (isFencing ? `Contract - Fencing - ${addr}` : `Contract - ${addr}`) : (isFencing ? 'Contract - Fencing' : 'Contract');
        } else if (isFencing) {
            baseName = addr ? `Fencing - ${addr}` : 'Fencing Proposal';
        } else {
            baseName = addr || 'Proposal';
        }

        if (baseName.length > 120) {
            baseName = baseName.substring(0, 120).trim();
        }

        const pdfFileName = `${baseName}.pdf`;
        doc.save(pdfFileName);
    };

    const currentLivePrice = Number(calculateSectionPrice(currentType, currentDimensions, currentSelectedItems, undefined, customMaterialPrice, customLaborPrice)) || 0;
    const proposalReady = (scopeOfWork || '').trim().length > 0;

    const renderPhotoSection = () => (
        <div className="mt-2 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2.5">
                <label className="text-xs font-black uppercase text-slate-700 tracking-wider flex items-center gap-2">
                    <Camera className="w-4 h-4 text-cyan-600" />
                    Project Photos & Attachments
                    {attachedPhotos.length > 0 && (
                        <span className="bg-cyan-100 text-cyan-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                            {attachedPhotos.length} {attachedPhotos.length === 1 ? 'photo' : 'photos'}
                        </span>
                    )}
                </label>
                {attachedPhotos.length > 0 && (
                    <button
                        type="button"
                        onClick={() => setAttachedPhotos([])}
                        className="text-[10px] font-bold text-red-500 hover:text-red-700 uppercase tracking-wide transition-colors"
                    >
                        Clear All
                    </button>
                )}
            </div>

            <input
                type="file"
                ref={fileInputRef}
                onChange={e => handlePhotoFiles(e.target.files)}
                accept="image/*"
                multiple
                className="hidden"
            />

            <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingPhotos}
                className="w-full py-3 px-4 border-2 border-dashed border-slate-200 hover:border-cyan-400 bg-slate-50 hover:bg-cyan-50/40 rounded-xl text-xs font-bold text-slate-600 hover:text-cyan-700 transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
            >
                {isProcessingPhotos ? (
                    <>
                        <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
                        <span>Optimizing images for PDF...</span>
                    </>
                ) : (
                    <>
                        <ImagePlus className="w-4 h-4 text-cyan-600" />
                        <span>{attachedPhotos.length > 0 ? 'Add More Photos' : 'Upload Site Photos (Attached to PDF Annex)'}</span>
                    </>
                )}
            </button>

            {attachedPhotos.length > 0 && (
                <div className="grid grid-cols-2 gap-3 mt-3 max-h-64 overflow-y-auto pr-1">
                    {attachedPhotos.map((photo, pIdx) => (
                        <div key={photo.id} className="relative group bg-slate-50 rounded-xl p-2 border border-slate-200 flex flex-col gap-2">
                            <div className="relative h-24 rounded-lg overflow-hidden bg-slate-200">
                                <img
                                    src={photo.dataUrl}
                                    alt={photo.name}
                                    className="w-full h-full object-cover"
                                />
                                <button
                                    type="button"
                                    onClick={() => removePhoto(photo.id)}
                                    className="absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-1 shadow-md transition-all active:scale-90"
                                    title="Remove photo"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                                <span className="absolute bottom-1 left-1 bg-slate-900/80 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                                    #{pIdx + 1}
                                </span>
                            </div>
                            <input
                                type="text"
                                placeholder="Caption (e.g. Existing Bulkhead)"
                                value={photo.caption}
                                onChange={e => updatePhotoCaption(photo.id, e.target.value)}
                                className="w-full text-[11px] bg-white border border-slate-200 rounded-lg px-2 py-1 outline-none focus:border-cyan-500 text-slate-700 font-medium"
                            />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );

    const projectSavedProposals = linkedProject?.id
        ? savedProposals.filter(p => p.projectId === linkedProject.id)
        : [];

    const filteredSavedProposals = savedProposals.filter(p => {
        if (savedFilter === 'project' && linkedProject?.id && p.projectId !== linkedProject.id) return false;
        if (savedFilter === 'proposal' && p.docType !== 'proposal') return false;
        if (savedFilter === 'contract' && p.docType !== 'contract') return false;
        if (savedSearch.trim()) {
            const q = savedSearch.toLowerCase();
            const hay = `${p.proposalNumber} ${p.clientName} ${p.clientAddress} ${p.projectTitle} ${p.projectId || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    return (
        <div className={`${embeddedMode ? 'w-full space-y-5 pb-4' : 'max-w-7xl mx-auto space-y-6 pb-20'} animate-in fade-in`}>
            {/* Header */}
            <div className={`flex flex-wrap justify-between items-center gap-3 bg-white ${embeddedMode ? 'p-4' : 'p-6'} rounded-2xl shadow-sm border border-slate-100`}>
                <div className="flex items-center gap-3">
                    <div className={`${selectedDivision === 'fencing' ? 'bg-emerald-950 text-emerald-400' : 'bg-[#0a192f] text-cyan-400'} p-2.5 rounded-xl`}>
                        {selectedDivision === 'fencing' ? <ShieldCheck className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
                    </div>
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className={`${embeddedMode ? 'text-base md:text-lg' : 'text-xl md:text-2xl'} font-bold text-[#0a192f]`}>
                                {embeddedMode ? 'AI Proposal & Contract Estimator' : <>Proposal Generator <span className="text-cyan-600">PRO</span></>}
                            </h2>
                            {isChangeOrderMode && changeOrderContext ? (
                                <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border bg-amber-100 text-amber-900 border-amber-300">
                                    CHANGE ORDER • {changeOrderContext.editingCO?.number || changeOrderContext.nextCoNumber}
                                </span>
                            ) : activeProposalNumber ? (
                                <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                                    docType === 'contract'
                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                        : 'bg-cyan-100 text-cyan-800 border-cyan-300'
                                }`}>
                                    {activeProposalNumber} • {activeProposalStatus}
                                </span>
                            ) : (
                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">
                                    New Draft
                                </span>
                            )}
                        </div>
                        <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wider">
                            {selectedDivision === 'fencing' ? 'Coastal VA Fencing • 100% Fully Insured' : 'Coastal VA Marine • VA Class A Lic #2705188660'}
                        </p>
                    </div>
                </div>

                {/* Top Action Controls: Saved Proposals, New, Save, Convert to Contract */}
                <div className="flex flex-wrap items-center gap-2">
                    {isChangeOrderMode ? (
                        <button
                            type="button"
                            onClick={handleSaveChangeOrderDraft}
                            disabled={isSavingProposal}
                            className="bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-all active:scale-95"
                        >
                            {isSavingProposal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            <span>{changeOrderContext?.editingCO ? 'Update Change Order' : 'Save Change Order (Pending)'}</span>
                        </button>
                    ) : (
                        <>
                            <button
                                type="button"
                                onClick={() => setShowSavedDrawer(true)}
                                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border border-slate-200 transition-all active:scale-95"
                                title="Open Saved Proposals & Contracts History"
                            >
                                <FolderOpen className="w-4 h-4 text-amber-500" />
                                <span>Saved ({embeddedMode && linkedProject ? projectSavedProposals.length : savedProposals.length})</span>
                            </button>

                            <button
                                type="button"
                                onClick={handleStartNewProposal}
                                className="bg-white hover:bg-slate-50 text-slate-600 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 border border-slate-200 transition-all active:scale-95"
                                title="Start a new proposal draft"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">New</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleSaveCurrentProposal()}
                                disabled={isSavingProposal}
                                className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-cyan-600/20 transition-all active:scale-95"
                            >
                                {isSavingProposal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                                <span>{activeProposalId ? 'Update Saved' : 'Save Proposal'}</span>
                            </button>

                            {docType === 'proposal' && (
                                <button
                                    type="button"
                                    onClick={handleConvertActiveToContract}
                                    disabled={isSavingProposal || (sections.length === 0 && !scopeOfWork.trim() && !aiEstimatedTotal && !grandTotal)}
                                    className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all active:scale-95"
                                    title="Client accepted? Convert this saved proposal into a formal Contract"
                                >
                                    <FileCheck className="w-3.5 h-3.5" />
                                    <span>Convert to Contract</span>
                                </button>
                            )}
                        </>
                    )}

                    <button type="button" onClick={() => setShowSettings(!showSettings)} className="p-2 hover:bg-slate-100 rounded-lg transition-colors" title="Settings & Pricing Catalog">
                        <Settings className="w-5 h-5 text-slate-400" />
                    </button>
                </div>
            </div>

            {/* Toast Notification Banner */}
            {saveToast && (
                <div className={`px-4 py-3 rounded-2xl text-xs font-bold flex items-center justify-between gap-3 border shadow-sm animate-in fade-in ${
                    saveToast.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : saveToast.type === 'error'
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : 'bg-cyan-50 border-cyan-200 text-cyan-800'
                }`}>
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{saveToast.text}</span>
                    </div>
                    <button type="button" onClick={() => setSaveToast(null)} className="opacity-60 hover:opacity-100">
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* Project Saved Proposals Quick-Switch Strip (when embedded inside a Lead/Project) */}
            {embeddedMode && linkedProject && projectSavedProposals.length > 0 && (
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mr-1">
                        <Clock className="w-3.5 h-3.5 text-cyan-600" /> Saved for {linkedProject.clientName}:
                    </span>
                    {projectSavedProposals.map(p => {
                        const isActive = p.id === activeProposalId;
                        return (
                            <button
                                key={p.id}
                                type="button"
                                onClick={() => handleLoadSavedProposal(p.id)}
                                className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-2 border transition-all active:scale-95 ${
                                    isActive
                                        ? 'bg-[#0a192f] text-white border-[#0a192f] shadow-sm'
                                        : 'bg-white text-slate-700 border-slate-200 hover:border-cyan-400'
                                }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${p.docType === 'contract' ? 'bg-emerald-400' : 'bg-cyan-400'}`} />
                                <span>{p.proposalNumber}</span>
                                <span className={isActive ? 'text-emerald-300' : 'text-emerald-700'}>
                                    ${formatUSD(p.totalPrice || 0)}
                                </span>
                                <span className={`text-[9px] uppercase px-1.5 py-0.5 rounded ${
                                    p.docType === 'contract'
                                        ? (isActive ? 'bg-emerald-500/30 text-emerald-200' : 'bg-emerald-100 text-emerald-700')
                                        : (isActive ? 'bg-white/15 text-slate-200' : 'bg-slate-100 text-slate-500')
                                }`}>
                                    {p.docType === 'contract' ? 'Contract' : p.status}
                                </span>
                            </button>
                        );
                    })}
                    <button
                        type="button"
                        onClick={handleStartNewProposal}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-black text-cyan-700 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 flex items-center gap-1"
                    >
                        <Plus className="w-3 h-3" /> New Option
                    </button>
                </div>
            )}

            {showSettings && (
                <div className="bg-slate-800 p-6 rounded-2xl text-white animate-in slide-in-from-top duration-200 space-y-4">
                    <div className="flex justify-between items-center pb-2 border-b border-slate-700">
                        <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">Settings & Pricing Catalog</span>
                        <button onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
                    </div>
                    <div>
                        <label className="text-xs font-bold uppercase mb-2 block text-slate-400">OpenAI API Key</label>
                        <div className="flex gap-2">
                            <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} className="flex-1 bg-slate-900 border border-slate-700 px-4 py-2 rounded-lg focus:border-cyan-500 outline-none text-xs" />
                            <button onClick={handleSaveKey} className="bg-cyan-600 hover:bg-cyan-500 px-4 py-2 rounded-lg font-bold text-xs uppercase transition-colors">Save Key</button>
                        </div>
                    </div>
                    <div className="pt-2">
                        <button 
                            type="button" 
                            onClick={() => {
                                setCatalogActiveType(currentType);
                                setShowCatalogModal(true);
                                setShowSettings(false);
                            }}
                            className="w-full bg-slate-700 hover:bg-slate-600 text-cyan-300 font-bold px-4 py-3 rounded-xl text-xs flex items-center justify-center gap-2 transition-all border border-cyan-500/30 shadow-md"
                        >
                            <Edit3 className="w-4 h-4" /> Modificar Catálogo de Precios y Materiales
                        </button>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* LEFT: Builder */}
                <div className="lg:col-span-7 space-y-6">
                    {/* Client Info & Project Title */}
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 space-y-4">
                        {/* Optional Link to Lead / Project in Standalone AI Estimator */}
                        {!embeddedMode && allProjects.length > 0 && (
                            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                                <label className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-1.5 whitespace-nowrap">
                                    <Link2 className="w-3.5 h-3.5 text-cyan-600" /> Link to Lead / Project:
                                </label>
                                <select
                                    value={selectedProjectId}
                                    onChange={e => handleLinkProjectSelect(e.target.value)}
                                    className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-cyan-400"
                                >
                                    <option value="">— Standalone Quote (Not linked to a project) —</option>
                                    {allProjects.map(p => (
                                        <option key={p.id} value={p.id}>
                                            {p.id} • {p.client} ({p.pipelineStage || p.status})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Client Name</label>
                                <input value={clientName} onChange={e => setClientName(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 font-bold text-slate-700 focus:border-cyan-400 outline-none" placeholder="John Doe" />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Project Address</label>
                                <input value={clientAddress} onChange={e => setClientAddress(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 font-bold text-slate-700 focus:border-cyan-400 outline-none" placeholder="123 Ocean Dr" />
                            </div>
                        </div>

                        <div>
                            <div className="flex justify-between items-center mb-1">
                                <label className="text-[10px] font-bold uppercase text-slate-400 block">
                                    Proposal / Project Title (Título del Proyecto)
                                </label>
                                {projectTitle ? (
                                    <button
                                        type="button"
                                        onClick={() => setProjectTitle('')}
                                        className="text-[10px] text-slate-400 hover:text-rose-500 font-bold transition-colors cursor-pointer"
                                    >
                                        Limpiar
                                    </button>
                                ) : (
                                    <span className="text-[10px] text-slate-400 font-medium italic">
                                        (Opcional · La IA lo generará si está vacío)
                                    </span>
                                )}
                            </div>
                            <input
                                type="text"
                                value={projectTitle}
                                onChange={e => setProjectTitle(e.target.value)}
                                className="w-full bg-slate-50 border border-slate-200 focus:border-cyan-400 rounded-xl px-4 py-2.5 font-bold text-slate-800 outline-none placeholder:text-slate-400 text-xs transition-colors shadow-inner"
                                placeholder="e.g. Handrail, Hip Metal Roof & Boathouse Lighting Installation"
                            />
                        </div>
                    </div>

                    {/* Sections / Options List */}
                    {Array.isArray(sections) && sections.length > 0 && (
                        <div className="space-y-3">
                            <div className="flex justify-between items-center">
                                <h3 className="text-xs font-black uppercase text-slate-400 tracking-widest ml-1">Options / Sections Added</h3>
                                <button onClick={() => setSections([])} className="text-[10px] text-red-400 font-bold hover:underline">Clear All</button>
                            </div>
                            {sections.map((s, idx) => (
                                <div key={s.id || idx} className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex justify-between items-center hover:border-cyan-200 transition-all">
                                    <div className="flex gap-4 items-center">
                                        <div className="bg-cyan-50 text-cyan-700 font-black px-2.5 h-8 flex items-center justify-center rounded-lg text-xs whitespace-nowrap">
                                            #{idx + 1}
                                        </div>
                                        <div>
                                            <h4 className="font-bold text-slate-700">#{idx + 1} - {s.type}</h4>
                                            <p className="text-xs text-slate-400">{s.dimensions} units{s.description ? ` · ${s.description}` : ''}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-4">
                                        <span className="font-mono font-bold text-slate-700">${formatUSD(Number(s?.price) || 0)}</span>
                                        <button onClick={() => removeSection(s.id)} className="text-slate-300 hover:text-red-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Add Section Form */}
                    <div className="bg-slate-50 p-6 rounded-[2rem] border-2 border-dashed border-slate-200 relative">
                        <div className="absolute -top-3 left-6 bg-slate-200 text-slate-600 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">Step 1: Build Proposal</div>
                        <h3 className="flex items-center gap-2 font-black text-slate-600 uppercase tracking-widest text-sm mb-6 mt-2">
                            <Plus className="w-4 h-4 text-cyan-500" /> Add Project Section
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                            <div>
                                <div className="flex justify-between items-center mb-1">
                                    <label className="text-[10px] font-bold uppercase text-slate-400 block">Section Type</label>
                                    <button
                                        type="button"
                                        onClick={() => setShowNewTypeModal(true)}
                                        className="text-[10px] font-bold text-cyan-600 hover:text-cyan-700 flex items-center gap-1 cursor-pointer transition-colors"
                                    >
                                        <Plus className="w-3 h-3" /> + Nuevo Tipo
                                    </button>
                                </div>
                                <select 
                                    value={currentType} 
                                    onChange={e => {
                                        const val = e.target.value;
                                        setCurrentType(val);
                                        if (val.toLowerCase().includes('fence') && selectedDivision !== 'fencing') {
                                            handleDivisionChange('fencing');
                                        }
                                    }} 
                                    className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 font-bold text-slate-700 outline-none focus:border-cyan-400"
                                >
                                    {(Array.isArray(projectTypes) ? projectTypes : DEFAULT_PROJECT_TYPES).map(t => <option key={t} value={t}>{t}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Dimensions / Qty</label>
                                <input value={currentDimensions} onChange={e => setCurrentDimensions(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 font-bold text-slate-700 outline-none focus:border-cyan-400" placeholder="e.g. 100" />
                            </div>
                        </div>

                        <div className="mb-4">
                            <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                                {currentType === "Other / Custom Project" ? "Concept / Description" : "Description / Note (Optional)"}
                            </label>
                            <input value={currentDescription} onChange={e => setCurrentDescription(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 font-bold text-slate-700 outline-none focus:border-cyan-400" placeholder={selectedDivision === 'fencing' || currentType === 'Fence' ? "e.g. Back & Left Yard Privacy Fence + 12ft Double Gate" : (currentType === "Other / Custom Project" ? "e.g. Gazebo Construction" : "e.g. Main Dock on Left Side")} />
                        </div>

                        {currentType === "Other / Custom Project" ? (
                            <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4">
                                <label className="text-[10px] font-bold uppercase text-slate-400 mb-2 block">Custom Pricing (Per Unit)</label>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-[10px] font-bold uppercase text-slate-400">Material ($)</label>
                                        <input type="number" value={customMaterialPrice} onChange={e => setCustomMaterialPrice(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 font-bold text-slate-700 outline-none focus:border-cyan-400" placeholder="0.00" />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold uppercase text-slate-400">Labor ($)</label>
                                        <input type="number" value={customLaborPrice} onChange={e => setCustomLaborPrice(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 font-bold text-slate-700 outline-none focus:border-cyan-400" placeholder="0.00" />
                                    </div>
                                </div>
                                <p className="mt-2 text-xs text-slate-400 italic">Total = (Qty x Material) + (Qty x Labor)</p>
                            </div>
                        ) : (
                            <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 max-h-64 overflow-y-auto">
                                <div className="flex justify-between items-center mb-3">
                                    <label className="text-[10px] font-bold uppercase text-slate-400 block">Specifications & Materials</label>
                                    <button 
                                        type="button" 
                                        onClick={() => {
                                            setCatalogActiveType(currentType);
                                            setShowCatalogModal(true);
                                        }}
                                        className="text-[11px] font-bold text-cyan-700 bg-cyan-50 hover:bg-cyan-100 hover:border-cyan-300 border border-cyan-200 px-3 py-1 rounded-lg flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                                    >
                                        <Edit3 className="w-3.5 h-3.5 text-cyan-600" /> Modificar Precios y Opciones
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {(getItemsForType(currentType) || []).map(item => {
                                        const sel = Array.isArray(currentSelectedItems) && currentSelectedItems.includes(item.id);
                                        return (
                                            <div key={item.id} onClick={() => toggleCurrentItem(item.id)} className={`cursor-pointer p-2 rounded-lg border flex items-center gap-3 transition-all ${sel ? 'bg-cyan-50 border-cyan-200' : 'hover:bg-slate-50 border-transparent'}`}>
                                                <div className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${sel ? 'bg-cyan-500 border-cyan-500' : 'bg-white border-slate-300'}`}>
                                                    {sel && <Check className="w-3 h-3 text-white" />}
                                                </div>
                                                <div>
                                                    <p className="text-xs font-bold text-slate-700">{item.label}</p>
                                                    <p className="text-[9px] text-slate-400">${item.price}</p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="flex justify-between items-center mb-4 px-1">
                            <span className="text-xs font-bold text-slate-400 uppercase">Section Total:</span>
                            <span className="text-xl font-black text-slate-700">${formatUSD(Number(currentLivePrice) || 0)}</span>
                        </div>
                        <button onClick={addSection} className="w-full py-4 bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-white font-bold rounded-xl uppercase tracking-widest text-xs flex items-center justify-center gap-2 shadow-lg transition-all">
                            <Plus className="w-4 h-4 text-cyan-400" /> Add to Proposal
                        </button>
                    </div>

                    {/* Adjustments */}
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                        <h3 className="text-xs font-black uppercase text-slate-400 tracking-widest mb-3">Adjustments / Other</h3>
                        <div className="flex gap-4">
                            <input value={otherWorkDescription} onChange={e => setOtherWorkDescription(e.target.value)} className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 text-sm focus:border-cyan-400 outline-none" placeholder="Misc / Other Work" />
                            <div className="relative w-32">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">$</span>
                                <input type="number" value={otherWorkCost} onChange={e => setOtherWorkCost(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-6 pr-4 py-2 text-sm font-bold focus:border-cyan-400 outline-none" placeholder="0.00" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* RIGHT: Output */}
                <div className="lg:col-span-5 flex flex-col space-y-6">
                    {/* Total */}
                    <div className="bg-[#0a192f] p-8 rounded-[2rem] text-white shadow-xl relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none"></div>
                        {isChangeOrderMode && changeOrderContext ? (() => {
                            const coVal = (aiEstimatedTotal > 0 ? aiEstimatedTotal : grandTotal) || 0;
                            const revisedIfApproved = changeOrderContext.originalContractAmount + changeOrderContext.approvedCOsTotal + coVal;
                            return (
                                <div className="space-y-3">
                                    <div>
                                        <p className="text-amber-400 font-bold uppercase tracking-widest text-xs mb-1">
                                            Change Order Amount ({changeOrderContext.editingCO?.number || changeOrderContext.nextCoNumber})
                                        </p>
                                        <h2 className="text-5xl font-black tracking-tighter text-white">+${formatUSD(coVal)}</h2>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-800 text-[11px]">
                                        <div className="bg-slate-900/80 rounded-xl p-2.5 border border-slate-800">
                                            <span className="text-slate-400 font-bold uppercase text-[9px] block">Original Contract</span>
                                            <span className="font-black text-sm text-cyan-300 tabular-nums">${formatUSD(changeOrderContext.originalContractAmount)}</span>
                                        </div>
                                        <div className="bg-emerald-950/60 rounded-xl p-2.5 border border-emerald-500/30">
                                            <span className="text-emerald-300 font-bold uppercase text-[9px] block">New Revised Total</span>
                                            <span className="font-black text-sm text-emerald-300 tabular-nums">${formatUSD(revisedIfApproved)}</span>
                                        </div>
                                    </div>
                                </div>
                            );
                        })() : (
                            <>
                                <p className="text-cyan-400 font-bold uppercase tracking-widest text-xs mb-1">Total Estimated Investment</p>
                                <h2 className="text-5xl font-black tracking-tighter mb-2">${formatUSD(grandTotal)}</h2>
                                <p className="text-slate-500 text-xs italic">Includes all sections & adjustments</p>
                            </>
                        )}
                    </div>

                    {/* Step 2 Panel */}
                    <div className="bg-white p-8 rounded-[2rem] shadow-sm border border-slate-100 flex flex-col relative">
                        <div className="absolute -top-3 left-6 bg-cyan-100 text-cyan-800 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">Step 2: Scope & Export</div>

                        {/* Company Division Selector (Marine Construction vs Coastal VA Fencing) */}
                        <div className="mb-4 mt-2">
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="text-[10px] font-bold uppercase text-slate-400">
                                    Company Division (División del Sistema)
                                </label>
                                <span className={`text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider ${
                                    selectedDivision === 'fencing'
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300/60'
                                        : 'bg-cyan-100 text-cyan-800 border border-cyan-300/60'
                                }`}>
                                    {selectedDivision === 'fencing' ? 'Fencing Active' : 'Marine Active'}
                                </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
                                <button
                                    type="button"
                                    onClick={() => handleDivisionChange('marine')}
                                    className={`py-2 px-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                                        selectedDivision === 'marine'
                                            ? 'bg-[#0a192f] text-cyan-400 shadow-md scale-[1.01]'
                                            : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200/50'
                                    }`}
                                >
                                    <Anchor className="w-3.5 h-3.5" />
                                    <span>Marine</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleDivisionChange('fencing')}
                                    className={`py-2 px-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                                        selectedDivision === 'fencing'
                                            ? 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white shadow-md scale-[1.01]'
                                            : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200/50'
                                    }`}
                                >
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    <span>Fencing</span>
                                </button>
                            </div>
                        </div>

                        {/* Document Type Selector (Proposal vs Contract for active division) */}
                        <div className="mb-4">
                            <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1.5">
                                Document Type ({selectedDivision === 'fencing' ? 'Coastal VA Fencing' : 'Marine Construction'})
                            </label>
                            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
                                <button
                                    type="button"
                                    onClick={() => handleDocTypeChange('proposal')}
                                    className={`py-2.5 px-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                                        docType === 'proposal'
                                            ? 'bg-white text-slate-800 shadow-md border border-slate-200/80 scale-[1.01]'
                                            : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200/50'
                                    }`}
                                >
                                    <FileText className={`w-3.5 h-3.5 ${selectedDivision === 'fencing' ? 'text-emerald-600' : 'text-cyan-600'}`} />
                                    <span>{selectedDivision === 'fencing' ? 'Fencing Proposal' : 'Marine Proposal'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleDocTypeChange('contract')}
                                    className={`py-2.5 px-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                                        docType === 'contract'
                                            ? (selectedDivision === 'fencing'
                                                ? 'bg-gradient-to-r from-emerald-700 to-teal-800 text-white shadow-md scale-[1.01]'
                                                : 'bg-[#0a192f] text-cyan-400 shadow-md border border-slate-800 scale-[1.01]')
                                            : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200/50'
                                    }`}
                                >
                                    <FileCheck className={`w-3.5 h-3.5 ${docType === 'contract' ? (selectedDivision === 'fencing' ? 'text-emerald-300' : 'text-cyan-400') : 'text-slate-400'}`} />
                                    <span>{selectedDivision === 'fencing' ? 'Fencing Contract' : 'Marine Contract'}</span>
                                    <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${
                                        docType === 'contract'
                                            ? (selectedDivision === 'fencing' ? 'bg-white/20 text-white' : 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/30')
                                            : 'bg-slate-200 text-slate-500'
                                    }`}>
                                        10% Ret.
                                    </span>
                                </button>
                            </div>
                        </div>

                        {/* Contract Notice Banner & Upfront Down Payment Selector (Marine & Fencing) */}
                        {docType === 'contract' && (() => {
                            const isFence = selectedDivision === 'fencing';
                            const effectiveTotal = (proposalReady && aiEstimatedTotal > 0 ? aiEstimatedTotal : (grandTotal || aiEstimatedTotal)) || 0;
                            const activeDownPct = downPaymentEnabled ? Math.max(1, Math.min(90, Number(downPaymentPercent) || 10)) : 0;
                            const downAmt = effectiveTotal * (activeDownPct / 100);
                            const retainAmt = effectiveTotal * 0.10;
                            const progressivePct = Math.max(0, 90 - activeDownPct);
                            const progressiveAmt = Math.max(0, effectiveTotal - downAmt - retainAmt);

                            return (
                                <div className={`border rounded-2xl p-3.5 mb-4 text-xs shadow-sm space-y-3 ${
                                    isFence
                                        ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                                        : 'bg-cyan-50/90 border-cyan-200 text-cyan-950'
                                }`}>
                                    <div className="flex items-start gap-2.5">
                                        {isFence
                                            ? <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                            : <Anchor className="w-4 h-4 text-cyan-600 shrink-0 mt-0.5" />
                                        }
                                        <div className="space-y-0.5 flex-1">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className={`font-extrabold text-[11px] uppercase tracking-wide ${isFence ? 'text-emerald-900' : 'text-cyan-900'}`}>
                                                    {isFence ? 'Fencing Contract Mode Active' : 'Marine Contract Mode Active'}
                                                </span>
                                                <span className={`${isFence ? 'bg-emerald-600' : 'bg-cyan-600'} text-white text-[9px] font-black px-1.5 py-0.5 rounded uppercase`}>
                                                    10% Retainage
                                                </span>
                                                {downPaymentEnabled && (
                                                    <span className="bg-[#0a192f] text-amber-300 text-[9px] font-black px-1.5 py-0.5 rounded uppercase">
                                                        {activeDownPct}% Down Payment
                                                    </span>
                                                )}
                                            </div>
                                            <p className={`text-[11px] leading-snug ${isFence ? 'text-emerald-800' : 'text-cyan-800'}`}>
                                                {isFence ? (
                                                    <>Generates a formal Fencing Installation Contract & Agreement under <strong>COASTAL VA FENCING</strong> (100% Fully Insured — no license number) with {downPaymentEnabled ? <strong>{activeDownPct}% down payment (${formatUSD(downAmt, true)}), </strong> : null}progressive invoicing and 10% final retainage (${formatUSD(retainAmt, true)}).</>
                                                ) : (
                                                    <>Generates a formal Construction Contract & Agreement under <strong>Coastal VA Marine Construction LLC</strong> (VA Class A Lic #2705188660) with {downPaymentEnabled ? <strong>{activeDownPct}% down payment (${formatUSD(downAmt, true)}), </strong> : null}progressive invoicing (Thursday / Friday) and 10% final retainage (${formatUSD(retainAmt, true)}).</>
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Upfront Down Payment % Toggle Button & Quick Percentage Picker */}
                                    <div className={`pt-2.5 border-t space-y-2.5 ${isFence ? 'border-emerald-200/80' : 'border-cyan-200/80'}`}>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const next = !downPaymentEnabled;
                                                    setDownPaymentEnabled(next);
                                                    if (next && (!downPaymentPercent || downPaymentPercent <= 0)) {
                                                        setDownPaymentPercent(10);
                                                    }
                                                }}
                                                className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 shadow-xs border ${
                                                    downPaymentEnabled
                                                        ? 'bg-[#0a192f] text-amber-300 border-slate-800 shadow-md'
                                                        : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                                                }`}
                                            >
                                                <DollarSign className="w-3.5 h-3.5" />
                                                <span>
                                                    {downPaymentEnabled
                                                        ? `✓ Down Payment Activo (${activeDownPct}%)`
                                                        : '+ Agregar Pago al Frente (Down Payment %)'}
                                                </span>
                                            </button>

                                            {downPaymentEnabled && (
                                                <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-2.5 py-1">
                                                    <span className="text-[10px] font-black text-slate-400 uppercase">% Frente:</span>
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        max={90}
                                                        step={1}
                                                        value={downPaymentPercent}
                                                        onChange={e => {
                                                            const v = parseFloat(e.target.value);
                                                            setDownPaymentPercent(isNaN(v) ? 0 : Math.min(90, Math.max(0, v)));
                                                        }}
                                                        className="w-12 bg-transparent text-xs font-black text-slate-900 text-right outline-none"
                                                    />
                                                    <span className="text-xs font-black text-slate-500">%</span>
                                                </div>
                                            )}
                                        </div>

                                        {downPaymentEnabled && (
                                            <div className="space-y-2">
                                                <div className="flex flex-wrap items-center gap-1">
                                                    {[10, 15, 20, 25, 30, 50].map(pct => (
                                                        <button
                                                            key={pct}
                                                            type="button"
                                                            onClick={() => setDownPaymentPercent(pct)}
                                                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all ${
                                                                downPaymentPercent === pct
                                                                    ? (isFence ? 'bg-emerald-700 text-white shadow-xs' : 'bg-cyan-700 text-white shadow-xs')
                                                                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                                                            }`}
                                                        >
                                                            {pct}%
                                                        </button>
                                                    ))}
                                                </div>

                                                {/* Live 3-Step Contract Payment Schedule Preview */}
                                                <div className="grid grid-cols-3 gap-1.5 bg-white/90 border border-slate-200/90 rounded-xl p-2 text-[10px]">
                                                    <div className="bg-amber-50 border border-amber-200/80 rounded-lg px-2 py-1.5">
                                                        <span className="text-[9px] font-black uppercase text-amber-700 block">1. Down Payment ({activeDownPct}%)</span>
                                                        <span className="font-black text-xs text-slate-900 tabular-nums">${formatUSD(downAmt, true)}</span>
                                                    </div>
                                                    <div className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5">
                                                        <span className="text-[9px] font-black uppercase text-slate-500 block">2. Progressive ({progressivePct}%)</span>
                                                        <span className="font-black text-xs text-slate-900 tabular-nums">${formatUSD(progressiveAmt, true)}</span>
                                                    </div>
                                                    <div className="bg-emerald-50 border border-emerald-200/80 rounded-lg px-2 py-1.5">
                                                        <span className="text-[9px] font-black uppercase text-emerald-700 block">3. Final Ret. (10%)</span>
                                                        <span className="font-black text-xs text-slate-900 tabular-nums">${formatUSD(retainAmt, true)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Proposal Notice Banner - Fencing */}
                        {docType === 'proposal' && selectedDivision === 'fencing' && (
                            <div className="bg-teal-50/90 border border-teal-200 rounded-2xl p-3.5 mb-4 text-xs text-teal-950 flex items-start gap-2.5 shadow-sm">
                                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                                <div className="space-y-0.5">
                                    <div className="flex items-center gap-2">
                                        <span className="font-extrabold text-[11px] text-teal-900 uppercase tracking-wide">
                                            Coastal VA Fencing Proposal Active
                                        </span>
                                        <span className="bg-teal-600 text-white text-[9px] font-black px-1.5 py-0.2 rounded uppercase">
                                            100% Fully Insured
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-teal-800 leading-snug">
                                        Generates branded proposal under <strong>COASTAL VA FENCING</strong> (no license number) with custom standard exclusions: Permits/HOA, Utilities, Landscaping, Old Fence Removal, and Unforeseen Conditions.
                                    </p>
                                </div>
                            </div>
                        )}

                        <div className="flex justify-between items-center mb-4">
                            <h3 className="font-black text-slate-700 uppercase tracking-widest text-sm flex items-center gap-2">
                                {docType === 'contract' ? (
                                    <>
                                        <FileCheck className={`w-4 h-4 ${selectedDivision === 'fencing' ? 'text-emerald-600' : 'text-cyan-600'}`} />
                                        <span>{selectedDivision === 'fencing' ? 'Fencing Contract Scope & Terms' : 'Marine Contract Scope & Terms'}</span>
                                    </>
                                ) : (
                                    <>
                                        {selectedDivision === 'fencing' ? (
                                            <ShieldCheck className="w-4 h-4 text-teal-600" />
                                        ) : (
                                            <Bot className="w-4 h-4 text-cyan-600" />
                                        )}
                                        <span>{selectedDivision === 'fencing' ? 'Fencing Proposal Scope' : 'Marine Proposal Scope'}</span>
                                    </>
                                )}
                            </h3>
                            {proposalReady && (
                                <button 
                                    onClick={() => generatePDF(docType, selectedDivision)} 
                                    className="bg-red-500 hover:bg-red-600 active:scale-95 text-white px-3.5 py-1.5 rounded-lg font-bold text-xs uppercase flex items-center gap-1.5 shadow-lg shadow-red-500/20 transition-all"
                                >
                                    <FileText className="w-3.5 h-3.5" />
                                    <span>
                                        {docType === 'contract'
                                            ? (selectedDivision === 'fencing' ? 'Export Fencing Contract' : 'Export Marine Contract')
                                            : (selectedDivision === 'fencing' ? 'Export Fencing Proposal' : 'Export Marine Proposal')
                                        }
                                    </span>
                                </button>
                            )}
                        </div>

                        {/* Mode Toggle */}
                        <div className="flex gap-2 mb-4">
                            <button
                                onClick={() => setManualMode(false)}
                                className={`flex-1 py-2 rounded-xl text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-2 transition-all border ${!manualMode ? (selectedDivision === 'fencing' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20' : 'bg-cyan-600 text-white border-cyan-600 shadow-md shadow-cyan-600/20') : 'bg-slate-50 text-slate-500 border-slate-200 hover:border-cyan-300'}`}
                            >
                                <Bot className="w-3 h-3" /> AI Generate
                            </button>
                            <button
                                onClick={activateManualMode}
                                className={`flex-1 py-2 rounded-xl text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-2 transition-all border ${manualMode ? 'bg-slate-800 text-white border-slate-800 shadow-md' : 'bg-slate-50 text-slate-500 border-slate-200 hover:border-slate-400'}`}
                            >
                                <Edit3 className="w-3 h-3" /> Write Manually
                            </button>
                        </div>

                        {/* Sophisticated AI Controls (Style Preset + Special Notes in English or Spanish — Marine & Fencing!) */}
                        {!manualMode && (
                            <div className="mb-4 bg-slate-50/90 border border-slate-200/80 rounded-2xl p-3 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1">
                                        <Sparkles className={`w-3 h-3 ${selectedDivision === 'fencing' ? 'text-emerald-600' : 'text-cyan-600'}`} /> Proposal Style
                                    </span>
                                    <div className="flex bg-white p-0.5 rounded-xl border border-slate-200 gap-0.5">
                                        {([
                                            { id: 'executive', label: 'Executive Pro' },
                                            { id: 'engineering', label: 'Engineering' },
                                            { id: 'concise', label: 'Concise' }
                                        ] as const).map(opt => (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => setAiTone(opt.id)}
                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all ${
                                                    aiTone === opt.id
                                                        ? (selectedDivision === 'fencing' ? 'bg-emerald-700 text-white shadow-sm' : 'bg-[#0a192f] text-cyan-400 shadow-sm')
                                                        : 'text-slate-500 hover:text-slate-800'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                                        {selectedDivision === 'fencing'
                                            ? 'Instrucciones / Texto para la IA (Español o Inglés)'
                                            : 'Special AI Instructions / Context (English o Español — Optional)'}
                                    </label>
                                    <textarea
                                        rows={3}
                                        value={aiSpecialNotes}
                                        onChange={e => setAiSpecialNotes(e.target.value)}
                                        placeholder={selectedDivision === 'fencing'
                                            ? 'Ej: Demoler y retirar 206 pies de cerca vieja, instalar cerca nueva de madera 6ft con postes 4x4 en concreto, 1 puerta doble de 12ft y retiro de escombros...'
                                            : 'Ej: Incluir demolición del muelle viejo, cliente quiere WearDeck gris y barandas blancas, acceso por barcaza...'}
                                        className={`w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium outline-none resize-y placeholder:text-slate-400 ${
                                            selectedDivision === 'fencing' ? 'focus:border-emerald-500' : 'focus:border-cyan-400'
                                        }`}
                                    />
                                </div>
                            </div>
                        )}

                        {/* ── EDITABLE EXCLUSIONS MANAGER (Fencing & Marine — Syncs Live with Scope & PDF!) ── */}
                        <div className="mb-4 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                            <button
                                type="button"
                                onClick={() => setShowExclusionsEditor(prev => !prev)}
                                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-50/90 hover:bg-slate-100/80 transition-colors text-left"
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    <Edit3 className={`w-3.5 h-3.5 shrink-0 ${selectedDivision === 'fencing' ? 'text-emerald-600' : 'text-cyan-600'}`} />
                                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                                        Exclusions (Editable)
                                    </span>
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700">
                                        {exclusionItems.filter(e => e.enabled).length} activas
                                    </span>
                                </div>
                                <span className="text-[10px] font-black uppercase text-cyan-600 shrink-0">
                                    {showExclusionsEditor ? 'Ocultar ▲' : 'Editar ▼'}
                                </span>
                            </button>

                            {showExclusionsEditor && (
                                <div className="p-3 space-y-2 border-t border-slate-100 bg-white">
                                    <p className="text-[10px] text-slate-400 font-medium">
                                        Marca, desmarca, edita o agrega exclusiones. Se aplican al instante en el texto y en el PDF.
                                    </p>

                                    <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                                        {exclusionItems.map((item) => (
                                            <div key={item.id} className="flex items-center gap-1.5 bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 py-1.5">
                                                <input
                                                    type="checkbox"
                                                    checked={item.enabled}
                                                    onChange={e => {
                                                        const next = exclusionItems.map(x =>
                                                            x.id === item.id ? { ...x, enabled: e.target.checked } : x
                                                        );
                                                        updateExclusionsAndSyncScope(next);
                                                    }}
                                                    className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                                                />
                                                <input
                                                    type="text"
                                                    value={item.text}
                                                    onChange={e => {
                                                        const next = exclusionItems.map(x =>
                                                            x.id === item.id ? { ...x, text: e.target.value } : x
                                                        );
                                                        updateExclusionsAndSyncScope(next);
                                                    }}
                                                    className={`flex-1 bg-transparent text-xs font-semibold outline-none ${
                                                        item.enabled ? 'text-slate-800' : 'text-slate-400 line-through'
                                                    }`}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const next = exclusionItems.filter(x => x.id !== item.id);
                                                        updateExclusionsAndSyncScope(next);
                                                    }}
                                                    className="p-1 text-slate-300 hover:text-rose-500 shrink-0"
                                                    title="Remove exclusion"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Add New Custom Exclusion */}
                                    <div className="flex items-center gap-1.5 pt-1">
                                        <input
                                            type="text"
                                            value={newExclusionText}
                                            onChange={e => setNewExclusionText(e.target.value)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    handleAddCustomExclusion();
                                                }
                                            }}
                                            placeholder="Agregar exclusión personalizada..."
                                            className="flex-1 bg-slate-50 border border-slate-200 focus:border-cyan-400 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
                                        />
                                        <button
                                            type="button"
                                            onClick={handleAddCustomExclusion}
                                            className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shrink-0"
                                        >
                                            <Plus className="w-3 h-3" /> Add
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => updateExclusionsAndSyncScope(getDefaultExclusionsForDivision(selectedDivision))}
                                            className="bg-slate-100 hover:bg-slate-200 text-slate-600 px-2.5 py-1.5 rounded-xl text-[10px] font-bold shrink-0"
                                            title="Restaurar exclusiones por defecto"
                                        >
                                            Reset
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {proposalReady ? (
                            <div className="flex flex-col gap-4">
                                {/* Bold & Title Formatting Toolbar */}
                                <div className="bg-slate-100/90 border border-slate-200 rounded-xl p-2 flex flex-wrap items-center justify-between gap-1.5 -mb-2">
                                    <div className="flex flex-wrap items-center gap-1">
                                        <button
                                            type="button"
                                            onMouseDown={e => e.preventDefault()}
                                            onClick={handleToggleSelectionBold}
                                            disabled={scopePreviewMode}
                                            className="bg-white hover:bg-slate-900 hover:text-white disabled:opacity-40 text-slate-800 border border-slate-200 px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 shadow-xs transition-all active:scale-95"
                                            title="Select text (or place cursor on a line) and click to toggle Bold (Ctrl+B)"
                                        >
                                            <Bold className="w-3.5 h-3.5" />
                                            <span>Negrita</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleAutoBoldTitles}
                                            className="bg-white hover:bg-cyan-600 hover:text-white text-slate-700 border border-slate-200 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 shadow-xs transition-all active:scale-95"
                                            title="Automatically mark all section titles & headings in Bold for PDF"
                                        >
                                            <Heading className="w-3.5 h-3.5 text-cyan-600" />
                                            <span>Negrita Títulos</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setScopePreviewMode(p => !p)}
                                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 border transition-all active:scale-95 ${
                                                scopePreviewMode
                                                    ? 'bg-[#0a192f] text-cyan-400 border-[#0a192f] shadow-sm'
                                                    : 'bg-white hover:bg-slate-200/70 text-slate-700 border-slate-200'
                                            }`}
                                            title="Preview Bold formatting & tap any line to toggle Bold!"
                                        >
                                            {scopePreviewMode ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5 text-slate-500" />}
                                            <span>{scopePreviewMode ? 'Editar Texto' : 'Vista Previa'}</span>
                                        </button>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handlePolishScopeWithAI}
                                        disabled={isPolishing || isGenerating}
                                        className="bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 border border-indigo-200 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wide flex items-center gap-1 transition-all active:scale-95"
                                        title="Refine grammar, remove repetition, and ensure zero contradictions with AI"
                                    >
                                        {isPolishing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                                        <span>{isPolishing ? 'Polishing...' : 'Polish (AI)'}</span>
                                    </button>
                                </div>

                                {scopePreviewMode ? (
                                    <div className="w-full bg-white border-2 border-cyan-200 rounded-xl p-4 min-h-[360px] max-h-[460px] overflow-y-auto space-y-1 shadow-inner">
                                        <p className="text-[10px] font-bold text-cyan-700 bg-cyan-50 border border-cyan-100 rounded-lg px-2.5 py-1.5 mb-3">
                                            Toca cualquier título o línea abajo para ponerla o quitarla en <strong>NEGRITA</strong> (así saldrá en el PDF).
                                        </p>
                                        {(scopeOfWork || '').split('\n').map((line, lIdx) => {
                                            const trimmed = line.trim();
                                            if (!trimmed) return <div key={lIdx} className="h-2" />;
                                            const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('• ');
                                            const content = isBullet ? trimmed.replace(/^[-•]\s*/, '') : trimmed;
                                            const isFullBold = content.startsWith('**') && content.endsWith('**') && content.length > 4 && !content.slice(2, -2).includes('**');
                                            const isAutoHead = !isBullet && TITLE_LINE_REGEX.test(content.replace(/\*\*/g, '').trim());
                                            const segs = parseInlineBoldSegments(content);
                                            return (
                                                <div
                                                    key={lIdx}
                                                    onClick={() => handleToggleLineBoldByIndex(lIdx)}
                                                    className={`cursor-pointer rounded-lg px-2 py-1 transition-colors hover:bg-cyan-50/80 ${
                                                        isBullet ? 'pl-5 relative text-xs' : 'text-xs'
                                                    } ${isFullBold || isAutoHead ? 'font-black text-[#0a192f] text-[13px] pt-2' : 'text-slate-600'}`}
                                                    title="Click to toggle bold on this line"
                                                >
                                                    {isBullet && <span className="absolute left-2 text-cyan-600 font-black">•</span>}
                                                    {isFullBold
                                                        ? content.slice(2, -2)
                                                        : segs.map((s, si) => (
                                                            s.bold
                                                                ? <strong key={si} className="font-black text-[#0a192f]">{s.text}</strong>
                                                                : <span key={si}>{s.text}</span>
                                                        ))}
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <textarea
                                        ref={scopeTextareaRef}
                                        value={scopeOfWork}
                                        onChange={e => setScopeOfWork(e.target.value)}
                                        onKeyDown={e => {
                                            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                                                e.preventDefault();
                                                handleToggleSelectionBold();
                                            }
                                        }}
                                        rows={16}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600 outline-none focus:border-cyan-400 resize-none leading-relaxed font-mono shadow-inner"
                                    />
                                )}
                                <div>
                                    <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Final Price (Editable)</label>
                                    <div className="relative flex items-center bg-slate-100 border-2 border-slate-200 focus-within:border-cyan-400 focus-within:bg-white rounded-xl px-4 py-3 transition-all">
                                        <span className="font-black text-xl text-slate-400 mr-1.5 select-none">$</span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={finalPriceInput}
                                            placeholder="0"
                                            onChange={e => {
                                                const { display, numeric } = formatEditableCurrency(e.target.value);
                                                setFinalPriceInput(display);
                                                setAiEstimatedTotal(numeric);
                                            }}
                                            onBlur={() => {
                                                setFinalPriceInput(aiEstimatedTotal > 0 ? formatUSD(aiEstimatedTotal) : '');
                                            }}
                                            className="w-full bg-transparent text-slate-800 font-black text-xl outline-none tabular-nums"
                                        />
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" id="showSummary" checked={showProjectSummary} onChange={e => setShowProjectSummary(e.target.checked)} className="w-4 h-4 cursor-pointer" />
                                    <label htmlFor="showSummary" className="text-xs font-bold text-slate-400 uppercase cursor-pointer select-none">Include Itemized Summary in PDF</label>
                                </div>

                                {renderPhotoSection()}

                                <div className="space-y-2.5 pt-1">
                                    {isChangeOrderMode && changeOrderContext ? (
                                        <>
                                            <div>
                                                <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Additional Construction Days</label>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={coAdditionalDays}
                                                    onChange={e => setCoAdditionalDays(parseInt(e.target.value, 10) || 0)}
                                                    className="w-full bg-slate-100 border-2 border-slate-200 text-slate-800 rounded-xl px-4 py-2.5 font-black text-base focus:border-amber-400 outline-none"
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleSaveChangeOrderDraft}
                                                disabled={isSavingProposal}
                                                className="w-full py-3.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-slate-950 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.99]"
                                            >
                                                {isSavingProposal ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                                <span>
                                                    {changeOrderContext.editingCO
                                                        ? `Update ${changeOrderContext.editingCO.number} (Pending Approval)`
                                                        : `Save ${changeOrderContext.nextCoNumber} (Pending Approval)`}
                                                </span>
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            {/* Save Proposal + Convert to Contract Action Row */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => handleSaveCurrentProposal()}
                                                    disabled={isSavingProposal}
                                                    className="py-3 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-xl font-black text-xs uppercase flex items-center justify-center gap-1.5 shadow-md shadow-cyan-600/20 transition-all active:scale-[0.99]"
                                                >
                                                    {isSavingProposal ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                                    <span>{activeProposalId ? 'Update Saved Quote' : 'Save Proposal'}</span>
                                                </button>

                                                {docType === 'proposal' ? (
                                                    <button
                                                        type="button"
                                                        onClick={handleConvertActiveToContract}
                                                        disabled={isSavingProposal}
                                                        className="py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl font-black text-xs uppercase flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all active:scale-[0.99]"
                                                    >
                                                        <FileCheck className="w-4 h-4" />
                                                        <span>Accepted → Convert to Contract</span>
                                                    </button>
                                                ) : (
                                                    <div className="py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl font-black text-xs uppercase flex items-center justify-center gap-1.5">
                                                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                                        <span>Contract Active</span>
                                                    </div>
                                                )}
                                            </div>

                                            <button 
                                                onClick={() => generatePDF(docType, selectedDivision)} 
                                                className="w-full py-3.5 bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 active:scale-[0.99] text-white rounded-xl font-bold text-xs uppercase flex items-center justify-center gap-2 shadow-lg shadow-red-500/25 transition-all"
                                            >
                                                <FileText className="w-4 h-4" /> 
                                                <span>
                                                    {docType === 'contract'
                                                        ? (selectedDivision === 'fencing' ? 'Export Fencing Contract PDF (with 10% Retainage)' : 'Export Marine Contract PDF (with 10% Retainage)')
                                                        : (selectedDivision === 'fencing' ? 'Export Fencing Proposal PDF' : 'Export Marine Proposal PDF')
                                                    }
                                                </span>
                                            </button>
                                            <div className="flex justify-between items-center px-1 text-[11px]">
                                                <span className="text-slate-400 font-medium">Switch document:</span>
                                                <div className="flex gap-2">
                                                    {docType !== 'proposal' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDocTypeChange('proposal')}
                                                            className="text-cyan-600 hover:text-cyan-700 font-bold hover:underline cursor-pointer"
                                                        >
                                                            {selectedDivision === 'fencing' ? 'Fencing Proposal' : 'Marine Proposal'}
                                                        </button>
                                                    )}
                                                    {docType !== 'contract' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDocTypeChange('contract')}
                                                            className="text-cyan-600 hover:text-cyan-700 font-bold hover:underline cursor-pointer"
                                                        >
                                                            {selectedDivision === 'fencing' ? 'Fencing Contract' : 'Marine Contract'}
                                                        </button>
                                                    )}
                                                    <span className="text-slate-300">|</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDivisionChange(selectedDivision === 'fencing' ? 'marine' : 'fencing')}
                                                        className="text-slate-500 hover:text-slate-700 font-bold hover:underline cursor-pointer"
                                                    >
                                                        Switch to {selectedDivision === 'fencing' ? 'Marine' : 'Fencing'}
                                                    </button>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        ) : manualMode ? (
                            <div className="flex flex-col gap-4">
                                {/* Bold & Title Formatting Toolbar (Manual Mode) */}
                                <div className="bg-slate-100/90 border border-slate-200 rounded-xl p-2 flex flex-wrap items-center justify-between gap-1.5 -mb-2">
                                    <div className="flex flex-wrap items-center gap-1">
                                        <button
                                            type="button"
                                            onMouseDown={e => e.preventDefault()}
                                            onClick={handleToggleSelectionBold}
                                            className="bg-white hover:bg-slate-900 hover:text-white text-slate-800 border border-slate-200 px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 shadow-xs transition-all active:scale-95"
                                            title="Select text (or place cursor on a line) and click to toggle Bold (Ctrl+B)"
                                        >
                                            <Bold className="w-3.5 h-3.5" />
                                            <span>Negrita</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleAutoBoldTitles}
                                            className="bg-white hover:bg-cyan-600 hover:text-white text-slate-700 border border-slate-200 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 shadow-xs transition-all active:scale-95"
                                            title="Automatically mark all section titles & headings in Bold for PDF"
                                        >
                                            <Heading className="w-3.5 h-3.5 text-cyan-600" />
                                            <span>Negrita Títulos</span>
                                        </button>
                                    </div>
                                    <span className="text-[10px] font-bold text-slate-400 px-1">Usa **texto** o botón Negrita (Ctrl+B)</span>
                                </div>
                                <textarea
                                    ref={scopeTextareaRef}
                                    value={scopeOfWork}
                                    onChange={e => setScopeOfWork(e.target.value)}
                                    onKeyDown={e => {
                                        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                                            e.preventDefault();
                                            handleToggleSelectionBold();
                                        }
                                    }}
                                    rows={16}
                                    placeholder={docType === 'contract'
                                        ? (selectedDivision === 'fencing'
                                            ? "CONTRACT AGREEMENT & SCOPE OF WORK:\nThis Fencing Construction Agreement is entered into between Coastal VA Fencing (100% Fully Insured) and [Client]. All fencing installation, materials, and workmanship specified below shall be performed in a professional manner according to standard fencing practices and specifications.\n\nSECTION 1 - FENCE INSTALLATION:\n- Quantity / Dimensions: 150 Linear Feet\n- Description / Materials: Wood Fence 6ft\n- Fasteners & Hardware: Heavy-duty exterior corrosion-resistant hardware\n\nSTANDARD EXCLUSIONS:\n- Permits, Property Surveys, and HOA Approvals\n- Underground Utilities and Obstructions\n- Site Preparation and Landscaping\n- Existing Fence Removal and Disposal\n- Unforeseen Site Conditions and Additional Work"
                                            : "CONTRACT AGREEMENT & SCOPE OF WORK:\n\nSECTION 1 - PIER CONSTRUCTION:\n- Install treated wood piling, 12\" diameter\n- Frame with 2x10 stringers\n...\n\nSTANDARD EXCLUSIONS:\nPermits, Engineering..."
                                        )
                                        : (selectedDivision === 'fencing'
                                            ? "SCOPE OF WORK:\nCoastal VA Fencing (100% Fully Insured) is pleased to present this proposal for professional fencing installation services.\n\n1 - FENCE INSTALLATION:\n- Quantity / Dimensions: 150 Linear Feet\n- Description / Materials: Wood Fence 6ft\n- Fasteners & Hardware: Heavy-duty exterior corrosion-resistant hardware\n\nSTANDARD EXCLUSIONS:\n- Permits, Property Surveys, and HOA Approvals\n- Underground Utilities and Obstructions\n- Site Preparation and Landscaping\n- Existing Fence Removal and Disposal\n- Unforeseen Site Conditions and Additional Work"
                                            : "SCOPE OF WORK:\n\n1 - Pier Construction:\n- Install treated wood piling, 12\" diameter\n- Frame with 2x10 stringers\n...\n\nSTANDARD EXCLUSIONS:\nPermits, Engineering..."
                                        )
                                    }
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600 outline-none focus:border-cyan-400 resize-none leading-relaxed font-mono shadow-inner"
                                />
                                <div>
                                    <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Final Price</label>
                                    <div className="relative flex items-center bg-slate-100 border-2 border-slate-200 focus-within:border-cyan-400 focus-within:bg-white rounded-xl px-4 py-3 transition-all">
                                        <span className="font-black text-xl text-slate-400 mr-1.5 select-none">$</span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={finalPriceInput || (grandTotal > 0 ? formatUSD(grandTotal) : '')}
                                            placeholder="0"
                                            onChange={e => {
                                                const { display, numeric } = formatEditableCurrency(e.target.value);
                                                setFinalPriceInput(display);
                                                setAiEstimatedTotal(numeric);
                                            }}
                                            onBlur={() => {
                                                const effective = aiEstimatedTotal || grandTotal;
                                                setFinalPriceInput(effective > 0 ? formatUSD(effective) : '');
                                            }}
                                            className="w-full bg-transparent text-slate-800 font-black text-xl outline-none tabular-nums"
                                        />
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input type="checkbox" id="showSummary2" checked={showProjectSummary} onChange={e => setShowProjectSummary(e.target.checked)} className="w-4 h-4 cursor-pointer" />
                                    <label htmlFor="showSummary2" className="text-xs font-bold text-slate-400 uppercase cursor-pointer select-none">Include Itemized Summary in PDF</label>
                                </div>

                                {renderPhotoSection()}

                                <div className="space-y-2.5 pt-1">
                                    {isChangeOrderMode && changeOrderContext ? (
                                        <>
                                            <div>
                                                <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Additional Construction Days</label>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={coAdditionalDays}
                                                    onChange={e => setCoAdditionalDays(parseInt(e.target.value, 10) || 0)}
                                                    className="w-full bg-slate-100 border-2 border-slate-200 text-slate-800 rounded-xl px-4 py-2.5 font-black text-base focus:border-amber-400 outline-none"
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleSaveChangeOrderDraft}
                                                disabled={isSavingProposal}
                                                className="w-full py-3.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-slate-950 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.99]"
                                            >
                                                {isSavingProposal ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                                <span>
                                                    {changeOrderContext.editingCO
                                                        ? `Update ${changeOrderContext.editingCO.number} (Pending Approval)`
                                                        : `Save ${changeOrderContext.nextCoNumber} (Pending Approval)`}
                                                </span>
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => handleSaveCurrentProposal()}
                                                    disabled={isSavingProposal}
                                                    className="py-3 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-xl font-black text-xs uppercase flex items-center justify-center gap-1.5 shadow-md shadow-cyan-600/20 transition-all active:scale-[0.99]"
                                                >
                                                    {isSavingProposal ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                                    <span>{activeProposalId ? 'Update Saved Quote' : 'Save Proposal'}</span>
                                                </button>

                                                {docType === 'proposal' ? (
                                                    <button
                                                        type="button"
                                                        onClick={handleConvertActiveToContract}
                                                        disabled={isSavingProposal}
                                                        className="py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl font-black text-xs uppercase flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all active:scale-[0.99]"
                                                    >
                                                        <FileCheck className="w-4 h-4" />
                                                        <span>Accepted → Convert to Contract</span>
                                                    </button>
                                                ) : (
                                                    <div className="py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl font-black text-xs uppercase flex items-center justify-center gap-1.5">
                                                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                                        <span>Contract Active</span>
                                                    </div>
                                                )}
                                            </div>

                                            <button 
                                                onClick={() => generatePDF(docType, selectedDivision)} 
                                                disabled={scopeOfWork.trim().length < 10} 
                                                className="w-full py-3.5 bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs uppercase flex items-center justify-center gap-2 shadow-lg transition-all"
                                            >
                                                <FileText className="w-4 h-4" /> 
                                                <span>
                                                    {docType === 'contract'
                                                        ? (selectedDivision === 'fencing' ? 'Export Fencing Contract PDF (with 10% Retainage)' : 'Export Marine Contract PDF (with 10% Retainage)')
                                                        : (selectedDivision === 'fencing' ? 'Export Fencing Proposal PDF' : 'Export Marine Proposal PDF')
                                                    }
                                                </span>
                                            </button>
                                        </>
                                    )}
                                    {!isChangeOrderMode && (
                                    <div className="flex justify-between items-center px-1 text-[11px]">
                                        <span className="text-slate-400 font-medium">Switch document:</span>
                                        <div className="flex gap-2">
                                            {docType !== 'proposal' && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDocTypeChange('proposal')}
                                                    disabled={scopeOfWork.trim().length < 10}
                                                    className="text-cyan-600 hover:text-cyan-700 disabled:opacity-40 font-bold hover:underline cursor-pointer"
                                                >
                                                    {selectedDivision === 'fencing' ? 'Fencing Proposal' : 'Marine Proposal'}
                                                </button>
                                            )}
                                            {docType !== 'contract' && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDocTypeChange('contract')}
                                                    disabled={scopeOfWork.trim().length < 10}
                                                    className="text-cyan-600 hover:text-cyan-700 disabled:opacity-40 font-bold hover:underline cursor-pointer"
                                                >
                                                    {selectedDivision === 'fencing' ? 'Fencing Contract' : 'Marine Contract'}
                                                </button>
                                            )}
                                            <span className="text-slate-300">|</span>
                                            <button
                                                type="button"
                                                onClick={() => handleDivisionChange(selectedDivision === 'fencing' ? 'marine' : 'fencing')}
                                                className="text-slate-500 hover:text-slate-700 font-bold hover:underline cursor-pointer"
                                            >
                                                Switch to {selectedDivision === 'fencing' ? 'Marine' : 'Fencing'}
                                            </button>
                                        </div>
                                    </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-4">
                                <div className="flex flex-col items-center justify-center text-center py-10 border-2 border-dashed border-slate-100 rounded-2xl bg-slate-50/50">
                                    <Layers className="w-12 h-12 text-slate-200 mb-4" />
                                    <p className="text-slate-400 font-bold text-sm">
                                        Ready to generate {
                                            docType === 'contract'
                                                ? (selectedDivision === 'fencing' ? 'Fencing Contract' : 'Marine Contract')
                                                : (selectedDivision === 'fencing' ? 'Fencing Proposal' : 'Marine Proposal')
                                        }
                                    </p>
                                    <p className="text-slate-300 text-xs mt-1 px-6">Add sections then use AI or write manually</p>
                                </div>

                                {renderPhotoSection()}
                            </div>
                        )}

                        {!manualMode && (
                            <button
                                onClick={handleGenerateQuote}
                                disabled={isGenerating || (sections.length === 0 && (!currentDimensions || parseFloat(currentDimensions) === 0) && aiSpecialNotes.trim().length < 5 && !otherWorkDescription.trim())}
                                className={`w-full mt-5 py-4 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-black uppercase tracking-widest flex items-center justify-center gap-3 shadow-lg transition-all active:scale-[0.98] ${
                                    selectedDivision === 'fencing'
                                        ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20'
                                        : 'bg-cyan-600 hover:bg-cyan-500 shadow-cyan-600/20'
                                }`}
                            >
                                {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : (docType === 'contract' ? (selectedDivision === 'fencing' ? <ShieldCheck className="w-5 h-5" /> : <FileCheck className="w-5 h-5" />) : (selectedDivision === 'fencing' ? <ShieldCheck className="w-5 h-5" /> : <Bot className="w-5 h-5" />))}
                                <span>
                                    {isGenerating
                                        ? (isChangeOrderMode
                                            ? 'Drafting Change Order with AI...'
                                            : docType === 'contract'
                                                ? (selectedDivision === 'fencing' ? 'Drafting Fencing Contract...' : 'Drafting Marine Contract...')
                                                : (selectedDivision === 'fencing' ? 'Drafting Fencing Proposal...' : 'Drafting Marine Proposal...'))
                                        : (isChangeOrderMode
                                            ? 'Generate Change Order with AI'
                                            : docType === 'contract'
                                                ? (selectedDivision === 'fencing' ? 'Generate Fencing Contract with AI' : 'Generate Marine Contract with AI')
                                                : (selectedDivision === 'fencing' ? 'Generate Fencing Proposal with AI' : 'Generate Marine Proposal with AI'))
                                    }
                                </span>
                            </button>
                        )}

                        {errorMsg && <p className="text-center text-red-500 text-xs font-bold mt-4">{errorMsg}</p>}
                    </div>
                </div>
            </div>

            {/* ── MODAL: PRICING & MATERIALS CATALOG MANAGER ── */}
            {showCatalogModal && (
                <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
                        {/* Modal Header */}
                        <div className="bg-[#0a192f] p-6 text-white flex justify-between items-center border-b border-slate-800">
                            <div>
                                <div className="flex items-center gap-2">
                                    <span className="bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 p-1.5 rounded-lg">
                                        <DollarSign className="w-5 h-5" />
                                    </span>
                                    <h3 className="font-extrabold text-lg tracking-tight">Catálogo de Precios y Opciones</h3>
                                </div>
                                <p className="text-xs text-slate-400 mt-1 font-medium">
                                    Modifique los precios base por unidad o agregue nuevos materiales para cada tipo de proyecto.
                                </p>
                            </div>
                            <button 
                                onClick={() => setShowCatalogModal(false)}
                                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Section Type Tabs */}
                        <div className="bg-slate-50 border-b border-slate-200 px-6 py-3 flex items-center gap-2 overflow-x-auto">
                            {(Array.isArray(projectTypes) ? projectTypes : DEFAULT_PROJECT_TYPES).filter(t => t !== "Other / Custom Project").map(type => {
                                const isActive = catalogActiveType === type;
                                const count = (catalog && typeof catalog === 'object' && Array.isArray(catalog[type])) ? catalog[type].length : 0;
                                const isCustom = !DEFAULT_PROJECT_TYPES.includes(type);
                                return (
                                    <div key={type} className="flex items-center">
                                        <button
                                            type="button"
                                            onClick={() => setCatalogActiveType(type)}
                                            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-2 ${
                                                isActive 
                                                    ? 'bg-[#0a192f] text-cyan-400 shadow-sm' 
                                                    : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                                            }`}
                                        >
                                            <span>{type}</span>
                                            <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-extrabold ${isActive ? 'bg-cyan-900/60 text-cyan-300' : 'bg-slate-100 text-slate-500'}`}>
                                                {count}
                                            </span>
                                            {isCustom && (
                                                <span
                                                    role="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleDeleteSectionType(type);
                                                    }}
                                                    className="ml-1 text-slate-400 hover:text-red-500 p-0.5 rounded hover:bg-slate-200/50"
                                                    title={`Eliminar tipo ${type}`}
                                                >
                                                    <X className="w-3 h-3" />
                                                </span>
                                            )}
                                        </button>
                                    </div>
                                );
                            })}

                            <button
                                type="button"
                                onClick={() => setShowNewTypeModal(true)}
                                className="px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap bg-cyan-50 hover:bg-cyan-100 text-cyan-700 border border-cyan-300 flex items-center gap-1.5 transition-all shadow-sm cursor-pointer ml-1"
                            >
                                <Plus className="w-3.5 h-3.5" /> Agregar Tipo de Trabajo
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto flex-1 space-y-6">
                            {/* Section info banner */}
                            <div className="bg-cyan-50/70 border border-cyan-200/80 rounded-2xl p-4 text-xs text-cyan-900 flex justify-between items-center">
                                <div>
                                    <span className="font-bold uppercase tracking-wide text-[10px] text-cyan-700 block mb-0.5">Tipo de Sección Activa: {catalogActiveType}</span>
                                    <p className="text-slate-600 font-medium">
                                        {catalogActiveType === 'Pier / Dock' && 'Unidad principal: SQF (Pies cuadrados). Las cotizaciones aplican 10% de margen operativo.'}
                                        {catalogActiveType === 'Floating Dock' && 'Unidad principal: SQF (Pies cuadrados). Las cotizaciones aplican 10% de margen operativo.'}
                                        {catalogActiveType === 'Bulkhead' && 'Unidad principal: LF (Pies lineales). Las cotizaciones aplican 10% de margen operativo.'}
                                        {catalogActiveType === 'Boat Lift' && 'Unidad principal: Fixed (Precio fijo por elevador). Las cotizaciones aplican 10% de margen operativo.'}
                                        {catalogActiveType === 'Rip-Rap / Erosion Control' && 'Unidad principal: LF (Pies lineales). Las cotizaciones aplican 10% de margen operativo.'}
                                        {!DEFAULT_PROJECT_TYPES.includes(catalogActiveType) && 'Tipo de trabajo personalizado. Agregue abajo los materiales, mano de obra o equipos necesarios para esta sección.'}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    {!DEFAULT_PROJECT_TYPES.includes(catalogActiveType) && (
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteSectionType(catalogActiveType)}
                                            className="text-[10px] font-bold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition-colors"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" /> Eliminar Este Tipo
                                        </button>
                                    )}
                                    <span className="text-[10px] font-black uppercase tracking-wider bg-white px-3 py-1.5 rounded-lg border border-cyan-200 text-cyan-800 shadow-sm">
                                        {((catalog && typeof catalog === 'object' && Array.isArray(catalog[catalogActiveType])) ? catalog[catalogActiveType] : []).length} Opciones
                                    </span>
                                </div>
                            </div>

                            {/* Existing Materials List */}
                            <div className="space-y-3">
                                <h4 className="text-xs font-black uppercase text-slate-400 tracking-wider">
                                    Materiales y Tarifas Actuales ({catalogActiveType})
                                </h4>
                                <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden bg-white shadow-sm">
                                    {((catalog && typeof catalog === 'object' && Array.isArray(catalog[catalogActiveType])) ? catalog[catalogActiveType] : []).map((item, idx) => (
                                        <div key={item.id} className="p-3.5 hover:bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors">
                                            {/* Item Label & Default toggle */}
                                            <div className="flex items-center gap-3 flex-1">
                                                <input 
                                                    type="checkbox"
                                                    checked={item.isDefault}
                                                    onChange={e => handleUpdateCatalogItem(catalogActiveType, item.id, 'isDefault', e.target.checked)}
                                                    title="Seleccionar por defecto al añadir este tipo de sección"
                                                    className="w-4 h-4 text-cyan-600 rounded cursor-pointer flex-shrink-0"
                                                />
                                                <input 
                                                    type="text"
                                                    value={item.label}
                                                    onChange={e => handleUpdateCatalogItem(catalogActiveType, item.id, 'label', e.target.value)}
                                                    className="w-full bg-slate-50 border border-slate-200 focus:border-cyan-400 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-700 outline-none"
                                                />
                                            </div>

                                            {/* Pricing & Unit controls */}
                                            <div className="flex items-center gap-2">
                                                <div className="relative w-28">
                                                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">$</span>
                                                    <input 
                                                        type="number"
                                                        step="0.01"
                                                        value={item.price}
                                                        onChange={e => handleUpdateCatalogItem(catalogActiveType, item.id, 'price', e.target.value)}
                                                        className="w-full bg-slate-50 border border-slate-200 focus:border-cyan-400 rounded-lg pl-6 pr-2.5 py-1.5 text-xs font-black text-slate-800 outline-none"
                                                    />
                                                </div>

                                                <select
                                                    value={item.unit || 'lf'}
                                                    onChange={e => handleUpdateCatalogItem(catalogActiveType, item.id, 'unit', e.target.value)}
                                                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-600 outline-none"
                                                >
                                                    <option value="lf">/ LF</option>
                                                    <option value="sqf">/ SQF</option>
                                                    <option value="fixed">Fixed</option>
                                                    <option value="unit">Unit</option>
                                                </select>

                                                <span className="text-[10px] font-extrabold uppercase px-2 py-1 bg-slate-100 text-slate-500 rounded-md">
                                                    {item.category}
                                                </span>

                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteCatalogItem(catalogActiveType, item.id)}
                                                    className="text-slate-300 hover:text-red-500 hover:bg-red-50 p-1.5 rounded-lg transition-colors"
                                                    title="Eliminar opción"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Form to Add New Item */}
                            <form onSubmit={handleAddCatalogItem} className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl p-5 space-y-4">
                                <h4 className="text-xs font-black uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                                    <Plus className="w-4 h-4 text-cyan-600" /> Agregar Nueva Opción o Material a {catalogActiveType}
                                </h4>

                                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                    <div className="md:col-span-2">
                                        <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Nombre / Descripción del Material *</label>
                                        <input 
                                            type="text"
                                            required
                                            placeholder="ej. Heavy Duty Filter Fabric 300g"
                                            value={newItemLabel}
                                            onChange={e => setNewItemLabel(e.target.value)}
                                            className="w-full bg-white border border-slate-200 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none"
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Precio Unitario ($) *</label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">$</span>
                                            <input 
                                                type="number"
                                                step="0.01"
                                                required
                                                placeholder="0.00"
                                                value={newItemPrice}
                                                onChange={e => setNewItemPrice(e.target.value)}
                                                className="w-full bg-white border border-slate-200 focus:border-cyan-400 rounded-xl pl-6 pr-3 py-2 text-xs font-black text-slate-800 outline-none"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Unidad</label>
                                        <select
                                            value={newItemUnit}
                                            onChange={e => setNewItemUnit(e.target.value)}
                                            className="w-full bg-white border border-slate-200 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none"
                                        >
                                            <option value="lf">Linear Feet (LF)</option>
                                            <option value="sqf">Square Feet (SQF)</option>
                                            <option value="fixed">Fixed / Monto Fijo</option>
                                            <option value="unit">Por Unidad</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                    <div className="flex items-center gap-4">
                                        <div>
                                            <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Categoría</label>
                                            <select
                                                value={newItemCategory}
                                                onChange={e => setNewItemCategory(e.target.value as any)}
                                                className="bg-white border border-slate-200 focus:border-cyan-400 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none"
                                            >
                                                <option value="material">Material</option>
                                                <option value="labor">Mano de Obra (Labor)</option>
                                                <option value="fee">Cuota / Equipo (Fee)</option>
                                                <option value="decking">Decking / Tablado</option>
                                            </select>
                                        </div>

                                        <label className="flex items-center gap-2 cursor-pointer mt-4 select-none">
                                            <input 
                                                type="checkbox"
                                                checked={newItemIsDefault}
                                                onChange={e => setNewItemIsDefault(e.target.checked)}
                                                className="w-4 h-4 text-cyan-600 rounded cursor-pointer"
                                            />
                                            <span className="text-xs font-bold text-slate-600">Incluir seleccionado por defecto</span>
                                        </label>
                                    </div>

                                    <button 
                                        type="submit"
                                        className="bg-slate-800 hover:bg-slate-700 text-cyan-400 px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 shadow-sm"
                                    >
                                        <Plus className="w-4 h-4" /> Agregar Opción
                                    </button>
                                </div>
                            </form>
                        </div>

                        {/* Modal Footer */}
                        <div className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleResetCatalogDefaults}
                                    className="text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
                                >
                                    <RotateCcw className="w-3.5 h-3.5" /> Restablecer Fábrica
                                </button>
                                {catalogSaveSuccess && (
                                    <span className="text-emerald-600 text-xs font-bold flex items-center gap-1 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg animate-in fade-in">
                                        <Check className="w-4 h-4 text-emerald-500" /> ¡Guardado con éxito en la nube!
                                    </span>
                                )}
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowCatalogModal(false)}
                                    className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 px-4 py-2 rounded-xl text-xs font-bold transition-colors"
                                >
                                    Cerrar
                                </button>
                                <button
                                    type="button"
                                    disabled={isSavingCatalog}
                                    onClick={() => saveCatalogToCloud()}
                                    className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-cyan-600/20 transition-all cursor-pointer"
                                >
                                    {isSavingCatalog ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                    <span>{isSavingCatalog ? 'Guardando...' : 'Guardar y Sincronizar'}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── MODAL: ADD NEW SECTION TYPE ── */}
            {showNewTypeModal && (
                <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 border border-slate-200 animate-in fade-in zoom-in-95">
                        <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-100">
                            <h4 className="font-extrabold text-base text-[#0a192f] flex items-center gap-2">
                                <Plus className="w-5 h-5 text-cyan-600" />
                                Agregar Tipo de Trabajo / Sección
                            </h4>
                            <button onClick={() => setShowNewTypeModal(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <p className="text-xs text-slate-500 mb-4 font-medium leading-relaxed">
                            Ingrese el nombre del nuevo tipo de proyecto o sección de trabajo para el estimador (ej. Seawall, Retaining Wall, Boat Ramp, Deck Repair, Pergola).
                        </p>
                        <form onSubmit={handleAddSectionType} className="space-y-4">
                            <div>
                                <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Nombre del Tipo de Trabajo *</label>
                                <input 
                                    type="text"
                                    required
                                    autoFocus
                                    placeholder="ej. Seawall, Retaining Wall..."
                                    value={newTypeName}
                                    onChange={e => setNewTypeName(e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 focus:border-cyan-400 rounded-xl px-4 py-3 text-xs font-bold text-slate-800 outline-none shadow-inner"
                                />
                            </div>
                            <div className="flex gap-2 justify-end pt-3">
                                <button
                                    type="button"
                                    onClick={() => setShowNewTypeModal(false)}
                                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-cyan-600/20 active:scale-95 flex items-center gap-1.5"
                                >
                                    <Plus className="w-4 h-4" /> Crear Tipo
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ── MODAL: SAVED PROPOSALS & CONTRACTS HISTORY (NEVER LOSE A QUOTE!) ── */}
            {showSavedDrawer && (
                <div
                    className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[90] flex items-center justify-center p-3 md:p-6"
                    onClick={() => setShowSavedDrawer(false)}
                >
                    <div
                        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="bg-[#0a192f] text-white px-6 py-4 flex items-center justify-between border-b-2 border-cyan-500">
                            <div>
                                <div className="flex items-center gap-2.5">
                                    <FolderOpen className="w-5 h-5 text-amber-400" />
                                    <h3 className="font-black text-base uppercase tracking-wider">Saved Proposals & Contracts</h3>
                                    <span className="bg-cyan-500/20 text-cyan-300 text-[10px] font-black px-2 py-0.5 rounded-full border border-cyan-400/30">
                                        {savedProposals.length} Total
                                    </span>
                                </div>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    Load any saved proposal to edit, re-export PDF, or convert directly into a formal Contract.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowSavedDrawer(false)}
                                className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Search & Filters */}
                        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div className="relative flex-1 min-w-[220px]">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={savedSearch}
                                    onChange={e => setSavedSearch(e.target.value)}
                                    placeholder="Search by client name, address, proposal #, or title..."
                                    className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-4 py-2 text-xs font-bold text-slate-700 outline-none focus:border-cyan-400"
                                />
                            </div>
                            <div className="flex items-center gap-1.5">
                                {linkedProject?.id && (
                                    <button
                                        type="button"
                                        onClick={() => setSavedFilter('project')}
                                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all ${
                                            savedFilter === 'project' ? 'bg-[#0a192f] text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                                        }`}
                                    >
                                        This Project ({projectSavedProposals.length})
                                    </button>
                                )}
                                {(['all', 'proposal', 'contract'] as const).map(f => (
                                    <button
                                        key={f}
                                        type="button"
                                        onClick={() => setSavedFilter(f)}
                                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black capitalize transition-all ${
                                            savedFilter === f ? 'bg-cyan-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                                        }`}
                                    >
                                        {f === 'all' ? `All (${savedProposals.length})` : f === 'proposal' ? 'Proposals' : 'Contracts'}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Saved List */}
                        <div className="p-4 overflow-y-auto flex-1 space-y-3 bg-slate-50/40">
                            {isLoadingSaved ? (
                                <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
                                    <Loader2 className="w-6 h-6 animate-spin text-cyan-500" />
                                    <span className="text-xs font-bold">Loading saved proposals from cloud...</span>
                                </div>
                            ) : filteredSavedProposals.length === 0 ? (
                                <div className="py-14 text-center space-y-2">
                                    <FolderOpen className="w-10 h-10 text-slate-300 mx-auto" />
                                    <p className="text-sm font-bold text-slate-500">No saved proposals found</p>
                                    <p className="text-xs text-slate-400">
                                        Build your estimate and click <strong>Save Proposal</strong> to store it safely in the cloud.
                                    </p>
                                </div>
                            ) : (
                                filteredSavedProposals.map(item => {
                                    const isCurrent = item.id === activeProposalId;
                                    return (
                                        <div
                                            key={item.id}
                                            className={`bg-white rounded-2xl p-4 border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm ${
                                                isCurrent ? 'border-cyan-400 ring-2 ring-cyan-100' : 'border-slate-200 hover:border-slate-300'
                                            }`}
                                        >
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-mono font-black text-xs text-[#0a192f] bg-slate-100 px-2 py-0.5 rounded-lg">
                                                        {item.proposalNumber}
                                                    </span>
                                                    <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                                        item.docType === 'contract'
                                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                                            : 'bg-cyan-50 text-cyan-700 border border-cyan-200'
                                                    }`}>
                                                        {item.docType === 'contract' ? 'Contract' : `Proposal • ${item.status}`}
                                                    </span>
                                                    <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                                                        item.division === 'fencing'
                                                            ? 'bg-teal-50 text-teal-700 border border-teal-200'
                                                            : 'bg-blue-50 text-blue-700 border border-blue-200'
                                                    }`}>
                                                        {item.division === 'fencing' ? 'Fencing' : 'Marine'}
                                                    </span>
                                                    {item.projectId && (
                                                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                                                            Lead: {item.projectId}
                                                        </span>
                                                    )}
                                                    {isCurrent && (
                                                        <span className="text-[10px] font-black uppercase text-cyan-700 bg-cyan-50 px-2 py-0.5 rounded-full">
                                                            Currently Open
                                                        </span>
                                                    )}
                                                </div>
                                                <h4 className="font-extrabold text-sm text-slate-900 truncate">
                                                    {item.clientName || 'Unnamed Client'} — <span className="font-semibold text-slate-600">{item.projectTitle}</span>
                                                </h4>
                                                <p className="text-[11px] text-slate-400 font-medium truncate">
                                                    {item.clientAddress || 'No address'} • {item.sectionsCount} section(s) • Saved {new Date(item.updatedAt || item.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                                </p>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                <div className="text-right mr-2">
                                                    <span className="block text-[9px] font-black uppercase text-slate-400">Total</span>
                                                    <span className="font-black text-base text-[#0a192f] tabular-nums">
                                                        ${(item.totalPrice || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                                                    </span>
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => handleLoadSavedProposal(item.id)}
                                                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95"
                                                >
                                                    <Edit3 className="w-3.5 h-3.5 text-cyan-400" /> Load / Edit
                                                </button>

                                                {item.docType === 'proposal' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleConvertSavedCardToContract(item)}
                                                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95"
                                                        title="Convert this proposal to a formal Contract"
                                                    >
                                                        <ArrowRight className="w-3.5 h-3.5" /> Contract
                                                    </button>
                                                )}

                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteSavedProposal(item.id, item.proposalNumber)}
                                                    className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-all active:scale-95"
                                                    title="Delete Saved Proposal"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between">
                            <button
                                type="button"
                                onClick={handleStartNewProposal}
                                className="px-4 py-2 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 text-xs font-black flex items-center gap-1.5"
                            >
                                <Plus className="w-4 h-4" /> Create New Proposal
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowSavedDrawer(false)}
                                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default QuoteGenerator;
